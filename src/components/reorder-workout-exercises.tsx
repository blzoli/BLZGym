import { SymbolView } from 'expo-symbols';
import { useEffect, useLayoutEffect, useRef, useState, type ComponentRef, type PropsWithChildren } from 'react';
import { Animated, Platform, StyleSheet, View, type LayoutChangeEvent, type LayoutRectangle, type ScrollView as NativeScrollView } from 'react-native';
import { GestureDetector, ScrollView, usePanGesture, type NativeGesture } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, ExerciseLabel, ScreenHeading } from '@/components/workout-ui';
import { appColors as colors, listGap, workoutAccent } from '@/constants/theme';
import type { StoredWorkoutExercise } from '@/database';
import { useAndroidBack } from '@/hooks/use-android-back';

const handleSize = 48;
const scrollEdge = 64;
const maxScrollStep = 18;
const contentPadding = 20;

type RowLayout = Pick<LayoutRectangle, 'y' | 'height'>;
type DropPosition = RowLayout & { from: number; to: number };
type Drag = {
  templatePosition: number;
  translation: Animated.Value;
  from: number;
  to: number;
  rows: RowLayout[];
  startY: number;
  startScroll: number;
  fingerInViewport: number;
  movement: number;
};

function dropPosition({ from, to, rows }: Drag): DropPosition {
  const { height } = rows[from];
  const target = rows[to];
  return { from, to, height, y: to > from ? target.y + target.height - height : target.y };
}

function rowShift(index: number, { from, to, height }: DropPosition) {
  if (index > from && index <= to) return -(height + listGap);
  if (index >= to && index < from) return height + listGap;
  return 0;
}

export default function ReorderWorkoutExercises({ initialExercises, onCancel, onDone }: {
  initialExercises: StoredWorkoutExercise[];
  onCancel: () => void;
  onDone: (exercises: StoredWorkoutExercise[]) => void;
}) {
  // Keep the transform bound to the same row when it changes from sliding to dragging.
  const [exercises, setExercises] = useState(() => initialExercises.map((exercise) => ({
    exercise, translation: new Animated.Value(0),
  })));
  const [drop, setDrop] = useState<DropPosition | null>(null);
  const [scrollGesture, setScrollGesture] = useState<NativeGesture>();
  const scrollView = useRef<ComponentRef<typeof NativeScrollView>>(null);
  const viewport = useRef({ offset: 0, height: 0, contentHeight: 0 });
  const rowHeights = useRef(new Map<number, number>());
  const drag = useRef<Drag | null>(null);
  const frame = useRef(0);

  useAndroidBack(true, onCancel);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  function moveExercise(from: number, to: number) {
    if (from === to || to < 0 || to >= exercises.length) return;
    setExercises((current) => {
      const reordered = [...current];
      const [moved] = reordered.splice(from, 1);
      reordered.splice(to, 0, moved);
      return reordered;
    });
  }

  function updateDrag() {
    const active = drag.current;
    if (!active) return;
    const offset = active.movement + viewport.current.offset - active.startScroll;
    const source = active.rows[active.from];
    const center = source.y + source.height / 2 + offset;
    const to = active.rows.reduce((index, row, position) => center > row.y + row.height / 2 ? position + 1 : index, 0);
    // Exclude the dragged row when counting how many rows its center has passed.
    const destination = to > active.from ? to - 1 : to;
    active.translation.setValue(offset);
    if (destination !== active.to) {
      active.to = destination;
      setDrop(dropPosition(active));
    }
  }

  function scrollDuringDrag() {
    const active = drag.current;
    if (!active) return;
    const { offset, height, contentHeight } = viewport.current;
    const edge = Math.min(scrollEdge, height / 4);
    const finger = active.fingerInViewport + active.movement;
    const distance = Math.min(finger - edge, 0) + Math.max(finger - (height - edge), 0);
    if (edge > 0 && distance !== 0) {
      const step = Math.sign(distance) * Math.max(2, Math.min(maxScrollStep, Math.abs(distance) / edge * maxScrollStep));
      const next = Math.max(0, Math.min(offset + step, contentHeight - height));
      if (next !== offset) scrollView.current?.scrollTo({ y: next, animated: false });
    }
    frame.current = requestAnimationFrame(scrollDuringDrag);
  }

  function startDrag(templatePosition: number, absoluteY: number, handleY: number) {
    if (drag.current) return;
    const from = exercises.findIndex(({ exercise }) => exercise.templatePosition === templatePosition);
    if (from === -1) return;
    const rows: RowLayout[] = [];
    // Measure heights once and assemble positions in the current order on each drag.
    let y = listGap;
    for (const { exercise } of exercises) {
      const height = rowHeights.current.get(exercise.templatePosition);
      if (height === undefined) return;
      rows.push({ y, height });
      y += height + listGap;
    }
    const startScroll = viewport.current.offset;
    const row = rows[from];
    const { translation } = exercises[from];
    translation.setValue(0);
    drag.current = {
      templatePosition, translation, from, to: from, rows, startY: absoluteY, startScroll, movement: 0,
      fingerInViewport: row.y + (row.height - handleSize) / 2 + handleY - startScroll,
    };
    setDrop(dropPosition(drag.current));
    frame.current = requestAnimationFrame(scrollDuringDrag);
  }

  function moveDrag(templatePosition: number, absoluteY: number) {
    if (drag.current?.templatePosition !== templatePosition) return;
    drag.current.movement = absoluteY - drag.current.startY;
    updateDrag();
  }

  function finishDrag(templatePosition: number, absoluteY: number, canceled: boolean) {
    const active = drag.current;
    if (active?.templatePosition !== templatePosition) return;
    if (!canceled) moveDrag(templatePosition, absoluteY);
    drag.current = null;
    cancelAnimationFrame(frame.current);
    setDrop(null);
    if (!canceled) moveExercise(active.from, active.to);
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
      <View style={[styles.body, styles.header]}>
        <ScreenHeading title="Reorder exercises" action={<Button title="Cancel" mode="text" onPress={onCancel} />} />
      </View>
      <ScrollView
        ref={scrollView}
        onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER={setScrollGesture}
        onLayout={({ nativeEvent }) => { viewport.current.height = nativeEvent.layout.height; }}
        onContentSizeChange={(_, height) => { viewport.current.contentHeight = height; }}
        onScroll={({ nativeEvent }) => {
          viewport.current.offset = nativeEvent.contentOffset.y;
          updateDrag();
        }}
        scrollEventThrottle={16}
        overScrollMode="never">
        <View style={[styles.body, styles.list]}>
          {drop && <View pointerEvents="none" style={[styles.destination, { top: drop.y, height: drop.height }]} />}
          {exercises.map(({ exercise: { name, templatePosition }, translation }, index) => (
            <ReorderRow
              key={templatePosition}
              shift={drop ? rowShift(index, drop) : null}
              dragging={drop?.from === index}
              translation={translation}
              onLayout={({ nativeEvent }) => rowHeights.current.set(templatePosition, nativeEvent.layout.height)}>
              <View style={styles.name}><ExerciseLabel name={name} /></View>
              <DragHandle
                name={name}
                index={index}
                count={exercises.length}
                scrollGesture={scrollGesture}
                onStart={(absoluteY, y) => startDrag(templatePosition, absoluteY, y)}
                onMove={(absoluteY) => moveDrag(templatePosition, absoluteY)}
                onFinish={(absoluteY, canceled) => finishDrag(templatePosition, absoluteY, canceled)}
                onMoveRow={(direction) => { if (!drag.current) moveExercise(index, index + direction); }}
              />
            </ReorderRow>
          ))}
        </View>
      </ScrollView>
      <View style={[styles.body, styles.footer]}>
        <Button title="Done" mode="contained" onPress={() => {
          if (!drag.current) onDone(exercises.map(({ exercise }) => exercise));
        }} />
      </View>
    </SafeAreaView>
  );
}

function ReorderRow({ shift, dragging, translation, onLayout, children }: PropsWithChildren<{
  shift: number | null;
  dragging: boolean;
  translation: Animated.Value;
  onLayout: (event: LayoutChangeEvent) => void;
}>) {
  const previousShift = useRef(0);
  useLayoutEffect(() => {
    if (dragging) return;
    if (shift === null) {
      translation.setValue(0);
      previousShift.current = 0;
      return;
    }
    if (shift === previousShift.current) return;
    previousShift.current = shift;
    const slide = Animated.timing(translation, { toValue: shift, duration: 150, useNativeDriver: Platform.OS !== 'web', isInteraction: false });
    slide.start();
    return () => slide.stop();
  }, [dragging, shift, translation]);

  return (
    <Animated.View
      onLayout={onLayout}
      style={[
        styles.row,
        dragging && styles.dragging,
        { transform: [{ translateY: translation }] },
      ]}>
      {children}
    </Animated.View>
  );
}

function DragHandle({ name, index, count, scrollGesture, onStart, onMove, onFinish, onMoveRow }: {
  name: string;
  index: number;
  count: number;
  scrollGesture?: NativeGesture;
  onStart: (absoluteY: number, y: number) => void;
  onMove: (absoluteY: number) => void;
  onFinish: (absoluteY: number, canceled: boolean) => void;
  onMoveRow: (direction: -1 | 1) => void;
}) {
  const gesture = usePanGesture({
    block: scrollGesture,
    runOnJS: true,
    activeOffsetY: [-5, 5],
    maxPointers: 1,
    onActivate: ({ absoluteY, y }) => onStart(absoluteY, y),
    onUpdate: ({ absoluteY }) => onMove(absoluteY),
    onDeactivate: ({ absoluteY, canceled }) => onFinish(absoluteY, canceled),
  });

  return (
    <GestureDetector gesture={gesture} touchAction="none">
      <View
        testID={`reorder-handle-${index}`}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={name}
        accessibilityValue={{ text: `Position ${index + 1} of ${count}` }}
        accessibilityActions={[
          ...(index > 0 ? [{ name: 'moveUp', label: 'Move up' }] : []),
          ...(index < count - 1 ? [{ name: 'moveDown', label: 'Move down' }] : []),
        ]}
        onAccessibilityAction={({ nativeEvent }) => {
          if (nativeEvent.actionName === 'moveUp') onMoveRow(-1);
          if (nativeEvent.actionName === 'moveDown') onMoveRow(1);
        }}
        style={styles.handle}>
        <SymbolView
          name={{ ios: 'line.3.horizontal', android: 'drag_handle', web: 'drag_handle' }}
          tintColor={colors.textSecondary}
          size={26}
          accessible={false}
          importantForAccessibility="no"
        />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  body: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: contentPadding },
  header: { paddingTop: 20, paddingBottom: listGap },
  footer: { paddingVertical: listGap },
  list: { gap: listGap, paddingVertical: listGap },
  row: {
    minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: listGap,
    paddingLeft: 16, paddingRight: 4, paddingVertical: 4, borderRadius: 16, borderWidth: 1,
    borderColor: colors.backgroundSelected, backgroundColor: colors.backgroundElement, zIndex: 0,
  },
  name: { flex: 1 },
  destination: {
    position: 'absolute', left: contentPadding, right: contentPadding, borderRadius: 16,
    borderWidth: 1, borderColor: workoutAccent, borderStyle: 'dashed',
  },
  dragging: { zIndex: 1, borderColor: workoutAccent, backgroundColor: colors.backgroundSelected },
  handle: { width: handleSize, height: handleSize, alignItems: 'center', justifyContent: 'center' },
});

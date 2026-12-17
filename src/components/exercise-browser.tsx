import type { SQLiteDatabase } from 'expo-sqlite';
import { memo, useCallback, useDeferredValue, useMemo, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View, type ListRenderItem } from 'react-native';
import { TouchableRipple } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';

import CustomExerciseForm from '@/components/custom-exercise-form';
import ExerciseMuscleDiagram from '@/components/exercise-muscle-diagram';
import { Button, DropdownChevron, ExerciseLabel, Field, Label, Panel, ScreenHeading } from '@/components/workout-ui';
import { appColors as colors, cardGap, listGap, panelGap, panelPaddingHorizontal, panelPaddingVertical, screenPadding, workoutAccent } from '@/constants/theme';
import { getSavedExercises, type SavedExercise } from '@/database';
import { getExerciseCatalog, getMuscleGroups, isBundledExercise, searchExercises, type ExerciseEntry, type ExerciseSearchMode } from '@/exercise-catalog';
import { useCachedList } from '@/hooks/use-cached-list';
import { useAndroidBack } from '@/hooks/use-android-back';

type Props = { onSelect?: (name: string) => void; onClose: () => void; title?: string; allowCreate?: boolean };
type Creation = { initialExercise: SavedExercise; variation?: boolean; editing?: boolean; entryId?: string };

const searchModes: Record<ExerciseSearchMode, string> = {
  name: 'Name',
  muscle: 'Target muscle',
  both: 'Both',
};
const searchModeOptions = Object.keys(searchModes) as ExerciseSearchMode[];
const exercisePreviews = new WeakMap<SQLiteDatabase, SavedExercise[]>();

export default function ExerciseBrowser({ onSelect, onClose, title = 'Add exercise', allowCreate = true }: Props) {
  const [query, setQuery] = useState('');
  const [searchMode, setSearchMode] = useState<ExerciseSearchMode>('both');
  const [customOnly, setCustomOnly] = useState(false);
  const [showSearchModes, setShowSearchModes] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const { items: savedExercises, error: loadError, refresh: refreshExercises } = useCachedList(getSavedExercises, exercisePreviews);
  const [creation, setCreation] = useState<Creation | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const saving = useRef(false);

  function goBack() {
    if (saving.current) return;
    if (creation) setCreation(null);
    else if (showSearchModes) setShowSearchModes(false);
    else if (expandedId !== null) setExpandedId(null);
    else onClose();
  }
  const choosing = onSelect !== undefined;
  useAndroidBack(!choosing, goBack);

  const exercises = useMemo(() => getExerciseCatalog(savedExercises), [savedExercises]);
  // Keep typing responsive while the virtualized catalog updates its results.
  const deferredQuery = useDeferredValue(query);
  const results = useMemo(
    () => searchExercises(
      customOnly ? exercises.filter(({ name }) => !isBundledExercise(name)) : exercises,
      deferredQuery,
      searchMode,
    ),
    [customOnly, exercises, deferredQuery, searchMode],
  );
  const activateExercise = useCallback((item: ExerciseEntry) => {
    if (onSelect) {
      onSelect(item.name);
    } else {
      setExpandedId((current) => current === item.id ? null : item.id);
    }
  }, [onSelect]);
  const copyExercise = useCallback((item: ExerciseEntry) => {
    setCreation({
      initialExercise: { ...item, name: `${item.name} (variation)`, nickname: undefined, muscleGroups: getMuscleGroups(item) },
      variation: true,
    });
  }, []);
  const editExercise = useCallback((item: ExerciseEntry) => {
    setCreation({ initialExercise: item, editing: true, entryId: item.id });
  }, []);
  const renderItem = useCallback<ListRenderItem<ExerciseEntry>>(({ item }) => (
    <ExerciseRow
      item={item}
      expanded={item.id === expandedId}
      choosing={choosing}
      onPress={activateExercise}
      onCopy={copyExercise}
      onEdit={editExercise}
    />
  ), [activateExercise, choosing, copyExercise, editExercise, expandedId]);

  async function finishCreating(name: string) {
    await refreshExercises();
    setCreation(null);
    if (!creation?.editing) {
      setQuery(name);
      if (searchMode === 'muscle') setSearchMode('both');
    }
    if (onSelect) {
      onSelect(name);
    } else {
      setExpandedId(creation?.entryId ?? `custom:${name}`);
    }
  }

  const content = creation ? (
    <CustomExerciseForm {...creation} choosing={choosing} onCancel={() => setCreation(null)} onSaved={finishCreating} saving={saving} />
  ) : (
    <SafeAreaView
      edges={choosing ? ['top', 'left', 'right', 'bottom'] : ['top', 'left', 'right']}
      style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={styles.headingInset}>
            {choosing ? (
              <View style={styles.titleRow}>
                <Label heading>{title}</Label>
                <Button mode="text" title="Close" onPress={onClose} />
              </View>
            ) : (
              <ScreenHeading title="Exercises" action={
                <View style={styles.titleRow}>
                  <Button mode="text" title="Back" onPress={onClose} />
                  <TouchableRipple
                    accessibilityRole="button"
                    accessibilityLabel="Create custom exercise"
                    onPress={() => setCreation({ initialExercise: { name: query } })}
                    style={styles.addButton}>
                    <Text style={[styles.addIcon, { color: workoutAccent }]}>+</Text>
                  </TouchableRipple>
                </View>
              } />
            )}
          </View>
          <View style={[styles.searchBar, {
            backgroundColor: colors.backgroundElement,
            borderColor: searchFocused || showSearchModes ? workoutAccent : colors.backgroundSelected,
          }]}>
            <View style={styles.searchRow}>
              <Field
                accessibilityLabel="Search exercises"
                placeholder="Search exercises"
                value={query}
                onChangeText={setQuery}
                onFocus={() => { setSearchFocused(true); setShowSearchModes(false); }}
                onBlur={() => setSearchFocused(false)}
                autoCorrect={false}
                returnKeyType="search"
                joined
                style={styles.searchField}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Search mode, ${searchModes[searchMode]}`}
                accessibilityState={{ expanded: showSearchModes }}
                onPress={() => setShowSearchModes((open) => !open)}
                style={[styles.searchToggle, {
                  borderLeftColor: colors.backgroundSelected,
                  backgroundColor: showSearchModes ? colors.backgroundSelected : colors.backgroundElement,
                }]}>
                <Label>{searchModes[searchMode]}</Label>
                <DropdownChevron expanded={showSearchModes} />
              </Pressable>
            </View>
            {showSearchModes && (
              <View accessibilityRole="menu" style={[styles.searchMenu, { borderTopColor: colors.backgroundSelected }]}>
                {searchModeOptions.map((mode) => (
                  <Pressable
                    key={mode}
                    accessibilityRole="menuitem"
                    accessibilityState={{ selected: mode === searchMode }}
                    onPress={() => { setSearchMode(mode); setShowSearchModes(false); }}
                    style={[
                      styles.searchOption,
                      { backgroundColor: mode === searchMode ? colors.backgroundSelected : colors.background },
                    ]}>
                    <Label>{searchModes[mode]}</Label>
                  </Pressable>
                ))}
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: customOnly }}
                  accessibilityLabel="Custom exercises only"
                  onPress={() => { setCustomOnly((checked) => !checked); setShowSearchModes(false); }}
                  style={[styles.searchOption, styles.customFilter]}>
                  <Label>Custom exercises only</Label>
                  <View style={[styles.filterCheck, customOnly && styles.filterChecked]}>
                    {customOnly && <Text style={styles.filterTick}>✓</Text>}
                  </View>
                </Pressable>
              </View>
            )}
          </View>
          {choosing && allowCreate && <Button title="Create custom exercise" onPress={() => setCreation({ initialExercise: { name: query } })} />}
          {loadError && <Label>Could not load saved exercises.</Label>}
        </View>
        <FlatList
          data={results}
          keyExtractor={exerciseKey}
          keyboardShouldPersistTaps="handled"
          ItemSeparatorComponent={ExerciseSeparator}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={customOnly ? EmptyCustomResults : EmptyResults}
          renderItem={renderItem}
        />
      </View>
    </SafeAreaView>
  );
  return choosing ? <Modal animationType="slide" onRequestClose={goBack}>{content}</Modal> : content;
}

function exerciseKey(item: ExerciseEntry) {
  return item.id;
}

function EmptyResults() {
  return <Label>No exercises match your search.</Label>;
}

function EmptyCustomResults() {
  return <Label>No custom exercises match your search.</Label>;
}

function ExerciseSeparator() {
  return <View style={styles.separator} />;
}

type ExerciseRowProps = {
  item: ExerciseEntry;
  expanded: boolean;
  choosing: boolean;
  onPress: (item: ExerciseEntry) => void;
  onCopy: (item: ExerciseEntry) => void;
  onEdit: (item: ExerciseEntry) => void;
};

const ExerciseRow = memo(function ExerciseRow({ item, expanded, choosing, onPress, onCopy, onEdit }: ExerciseRowProps) {
  const groups = expanded ? getMuscleGroups(item) : [];
  const nickname = item.nickname ? `Nickname: ${item.nickname}` : '';
  return (
    <Panel flush>
      <TouchableRipple
        accessibilityRole="button"
        accessibilityLabel={choosing ? [`Add ${item.name}`, nickname, item.target ?? 'custom exercise'].filter(Boolean).join(', ') : undefined}
        accessibilityState={choosing ? undefined : { expanded }}
        onPress={() => onPress(item)}
        style={styles.row}>
        <View style={styles.rowContent}>
          <ExerciseLabel name={item.name} />
          {nickname !== '' && <Label>{nickname}</Label>}
          <Text style={{ color: colors.textSecondary }}>
            {[item.target, item.equipment].filter(Boolean).join(' · ') || 'Custom exercise'}
          </Text>
        </View>
      </TouchableRipple>
      {!choosing && expanded && (
        <View style={styles.details}>
          <Button title={isBundledExercise(item.name) ? 'Edit nickname' : 'Edit exercise'} onPress={() => onEdit(item)} />
          <Button title="Copy as variation" onPress={() => onCopy(item)} />
          {groups.length > 0 && <Label>Muscle groups · {groups.join(', ')}</Label>}
          {item.bodyPart && <Label>Body area · {item.bodyPart}</Label>}
          {!!item.secondaryMuscles?.length && <Label>Also works · {item.secondaryMuscles.join(', ')}</Label>}
          <ExerciseMuscleDiagram exercise={item} />
          {item.steps?.map((step, index) => (
            <Panel key={index} inset><Label>{index + 1}. {step}</Label></Panel>
          ))}
        </View>
      )}
    </Panel>
  );
});

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1, alignSelf: 'center', width: '100%', maxWidth: 640, paddingHorizontal: screenPadding },
  header: { gap: listGap, paddingTop: screenPadding, paddingBottom: panelGap },
  headingInset: { paddingHorizontal: panelPaddingHorizontal - screenPadding },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  addButton: { width: 48, height: 48, borderRadius: 24, justifyContent: 'center', alignItems: 'center' },
  addIcon: { fontSize: 28 },
  searchBar: { borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  searchRow: { flexDirection: 'row', alignItems: 'stretch' },
  searchField: { flex: 1, minWidth: 0, backgroundColor: 'transparent' },
  searchToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 14, borderLeftWidth: 1 },
  searchMenu: { borderTopWidth: 1, gap: listGap, padding: listGap / 2 },
  searchOption: { minHeight: 48, borderRadius: 12, justifyContent: 'center', paddingHorizontal: 14 },
  customFilter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, backgroundColor: colors.background },
  filterCheck: { width: 22, height: 22, borderRadius: 5, borderWidth: 1, borderColor: workoutAccent, alignItems: 'center', justifyContent: 'center' },
  filterChecked: { backgroundColor: workoutAccent },
  filterTick: { color: '#123421', fontWeight: '700' },
  listContent: { paddingBottom: screenPadding },
  separator: { height: cardGap },
  row: { minHeight: 64, justifyContent: 'center', borderRadius: 24 },
  rowContent: { gap: panelGap, paddingHorizontal: panelPaddingHorizontal, paddingVertical: panelPaddingVertical },
  details: { gap: panelGap, paddingBottom: panelPaddingVertical, paddingHorizontal: panelPaddingHorizontal },
});

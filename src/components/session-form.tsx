import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { SymbolView } from 'expo-symbols';
import { useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Button as PaperButton, Text, TouchableRipple } from 'react-native-paper';

import ExerciseBrowser from '@/components/exercise-browser';
import FormRatingScale from '@/components/form-rating-scale';
import { useSessionFeedback } from '@/components/session-feedback';
import { Button, DropdownChevron, ExerciseLabel, Field, Label, Panel, Screen } from '@/components/workout-ui';
import { appColors as colors, insetPanelPaddingHorizontal, listGap, panelGap, panelPaddingHorizontal, screenPadding, subComponentBorderRadius } from '@/constants/theme';
import { maxBackupFieldLength } from '@/data-limits';
import { getSavedExercises, saveDiscardedSession, saveSession, type DiscardedSession, type DraftExerciseInput, type SavedExercise, type SessionExercise, type StoredWorkoutExercise, type Workout } from '@/database';
import { useAndroidBack } from '@/hooks/use-android-back';
import { useCachedList } from '@/hooks/use-cached-list';
import { useWeightUnit } from '@/hooks/use-weight-unit';
import { describePreviousSets, type getPreviousExercises } from '@/session-progress';
import { formatWeightInput, parseWeightInKilograms, weightUnitNames, type WeightUnit } from '@/weight-units';

const exercisePreviews = new WeakMap<SQLiteDatabase, SavedExercise[]>();
const blankSet = { id: 0, reps: '', weight: null };
const setFieldGap = listGap / 2;
const removeSetWidth = 44;

type DraftSet = DraftExerciseInput['sets'][number] & {
  id: number;
  weightInput?: { text: string; unit: WeightUnit };
};
type DraftExercise = Omit<DraftExerciseInput, 'sets'> & {
  sets: DraftSet[];
  latest?: SessionExercise;
  sameWorkout?: SessionExercise;
};

type SessionFormProps = {
  workout: Workout & { forkedFromName?: string | null };
  template: StoredWorkoutExercise[];
  startedAt: string;
  previous: Awaited<ReturnType<typeof getPreviousExercises>>;
  discarded?: DiscardedSession;
  onClose: () => void | Promise<void>;
};

export default function SessionForm({ workout, template, startedAt, previous, discarded, onClose }: SessionFormProps) {
  const db = useSQLiteContext();
  const feedback = useSessionFeedback();
  const { unit, busy: unitBusy } = useWeightUnit();
  const { fontScale } = useWindowDimensions();
  const [setFieldsWidth, setSetFieldsWidth] = useState(0);
  const repsWidth = Math.min(64 * fontScale, 130);
  const minWeightWidth = Math.min(115 * fontScale, 200);
  const stackSetFields = setFieldsWidth < minWeightWidth + repsWidth + removeSetWidth + 2 * setFieldGap;
  const { items: savedExercises } = useCachedList(getSavedExercises, exercisePreviews);
  const nicknames = useMemo(() => new Map(savedExercises.map(({ name, nickname }) => [name.toLowerCase(), nickname])), [savedExercises]);
  const [exerciseMenu, setExerciseMenu] = useState<number | null>(null);
  const [picker, setPicker] = useState<{ replaceIndex?: number } | null>(null);
  const nextSetId = useRef(discarded?.exercises.reduce((max, { sets }) => Math.max(max, sets.length), 1) ?? 1);
  const pending = useRef(false);
  const confirmingDiscard = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [autosaveFailed, setAutosaveFailed] = useState(false);
  const [draft, setDraft] = useState(() => {
    const templateByPosition = new Map(template.map((exercise) => [exercise.templatePosition, exercise]));
    const initial: DraftExerciseInput[] = discarded?.exercises ?? template.map((exercise) => ({
      ...exercise, comment: '', sets: [blankSet],
    }));
    const exercises: DraftExercise[] = initial.map(({ name, sets, ...details }, index) => {
      const candidate = details.templatePosition === undefined ? index : details.templatePosition;
      const linked = candidate === null ? undefined : templateByPosition.get(candidate);
      const templatePosition = linked?.name === name ? candidate : null;
      return {
        ...details,
        templatePosition,
        name,
        doubleWeight: templatePosition === null ? details.doubleWeight : linked?.doubleWeight,
        setupInstructions: templatePosition === null ? details.setupInstructions : linked?.setupInstructions,
        sets: sets.map((set, id) => ({
          ...set,
          id,
          ...(typeof set.weight === 'string' ? editSetWeight(set.weight, 'kg') : {}),
        })),
        latest: previous.latest.get(name),
        sameWorkout: previous.sameWorkout.get(name),
      };
    });
    return { exercises, satisfaction: discarded?.satisfaction ?? null };
  });
  const { exercises, satisfaction } = draft;
  const latestDraft = useRef(draft);
  const initialDraft = useRef(draft);
  const draftId = useRef(discarded?.id ?? null);
  const writes = useRef(Promise.resolve());

  async function persistDraft({ exercises, satisfaction }: typeof draft) {
    draftId.current = await saveDiscardedSession(db, {
      workoutId: workout.id, startedAt, satisfaction,
      exercises: exercises.map(({ name, comment, sets, doubleWeight, recommendedSets, recommendedReps, setupInstructions, templatePosition }) => ({
        name, comment, doubleWeight, recommendedSets, recommendedReps, setupInstructions, templatePosition,
        sets: sets.map(({ reps, weight, form }) => ({ reps, weight, form })),
      })),
    }, draftId.current);
  }

  function recordEdit(next: typeof draft) {
    if (pending.current) return;
    latestDraft.current = next;
    setDraft(next);
    // Queue writes at the edit itself. Android can kill the process without
    // delivering an exit event, and slower writes must never replace newer ones.
    writes.current = writes.current.then(async () => {
      try {
        await persistDraft(next);
        setAutosaveFailed(false);
      } catch {
        setAutosaveFailed(true);
      }
    });
  }

  function updateExercise(index: number, update: (exercise: DraftExercise) => DraftExercise) {
    const current = latestDraft.current;
    recordEdit({
      ...current,
      exercises: current.exercises.map((exercise, position) => position === index ? update(exercise) : exercise),
    });
  }

  function updateSet(index: number, id: number, values: Partial<Omit<DraftSet, 'id'>>) {
    updateExercise(index, (exercise) => ({
      ...exercise,
      sets: exercise.sets.map((set) => set.id === id ? { ...set, ...values } : set),
    }));
  }

  function copyWeights(index: number, previous: SessionExercise) {
    const weights = weightsToCopy(latestDraft.current.exercises[index].sets, previous);
    if (weights.every((weight) => weight === null)) return;
    updateExercise(index, (exercise) => ({
      ...exercise,
      sets: exercise.sets.map((set, position) => {
        const weight = weights[position];
        return weight === null ? set : { ...set, weight, weightInput: undefined };
      }),
    }));
  }

  function selectExercise(name: string) {
    if (!picker || pending.current || confirmingDiscard.current) return;
    const { replaceIndex } = picker;
    const exercise: DraftExercise = {
      name, comment: '', doubleWeight: false, templatePosition: null, sets: [blankSet],
      latest: previous.latest.get(name), sameWorkout: previous.sameWorkout.get(name),
    };
    setPicker(null);
    const current = latestDraft.current;
    if (replaceIndex === undefined) {
      recordEdit({ ...current, exercises: [...current.exercises, exercise] });
      return;
    }
    const original = current.exercises[replaceIndex];
    if (!original || original.name === name) return;
    const replace = () => updateExercise(replaceIndex, () => exercise);
    const hasEntries = original.comment.trim() !== '' || original.sets.some(({ reps, weight, form }) =>
      reps.trim() !== '' || (weight !== null && weight !== '') || form != null);
    if (!hasEntries) {
      replace();
      return;
    }
    Alert.alert('Replace exercise?', 'Replacing this exercise will clear its sets, weights, form ratings, and comment.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Replace', style: 'destructive', onPress: replace },
    ], { cancelable: true });
  }

  async function submit() {
    if (pending.current || unitBusy) return;
    const { exercises, satisfaction } = latestDraft.current;
    const sessionExercises = exercises.map(({ name, comment, sets, doubleWeight, templatePosition }) => ({
      name,
      comment,
      doubleWeight,
      templatePosition,
      sets: resolveSetWeights(sets).map(({ reps, weight, form }) => ({
        reps: /^\d+$/.test(reps.trim()) ? Number(reps) : NaN,
        weight: typeof weight === 'number' ? weight : weight === '' ? null : NaN,
        form,
      })),
    }));
    if (sessionExercises.some(({ sets }) => sets.some(({ reps }) => !Number.isSafeInteger(reps)))) {
      setError('Enter a whole number of reps for each set, or remove the empty set.');
      return;
    }
    if (sessionExercises.some(({ sets }) => sets.some(({ weight }) => weight !== null && !Number.isFinite(weight)))) {
      setError('Enter a non-negative weight, or leave it blank.');
      return;
    }
    if (sessionExercises.every(({ sets }) => sets.length === 0)) {
      setError('Add at least one set before saving.');
      return;
    }

    await finish(
      () => saveSession(db, workout, startedAt, sessionExercises, satisfaction, draftId.current),
      'Could not save the session. Try again.',
      'Session saved',
    );
  }

  useAndroidBack(picker === null, () => {
    if (exerciseMenu !== null) setExerciseMenu(null);
    else requestDiscard();
  });

  function requestDiscard() {
    if (pending.current || confirmingDiscard.current) return;
    confirmingDiscard.current = true;
    const dismiss = () => { confirmingDiscard.current = false; };
    Alert.alert('Discard session?', 'Are you sure? You can resume this draft from Settings for 30 days.', [
      { text: 'Keep editing', style: 'cancel', onPress: dismiss },
      { text: 'Discard', style: 'destructive', onPress: () => { dismiss(); void discard(); } },
    ], { cancelable: true, onDismiss: dismiss });
  }

  function discard() {
    return finish(
      async () => {
        if (draftId.current !== null || latestDraft.current !== initialDraft.current) {
          await persistDraft(latestDraft.current);
        }
      },
      'Could not store the discarded draft. Try again.',
      'Session discarded',
    );
  }

  async function finish(write: () => Promise<void>, failureMessage: string, message: 'Session saved' | 'Session discarded') {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await writes.current;
      await write();
    } catch {
      setError(failureMessage);
      pending.current = false;
      setBusy(false);
      return;
    }
    feedback(message);
    await onClose();
  }

  return (
    <Screen title={workout.name}>
      {workout.forkedFromName && (
        <Text variant="bodySmall" style={styles.forkedFrom}>Forked from {workout.forkedFromName}</Text>
      )}
      {exercises.map((exercise, index) => {
        const name = nicknames.get(exercise.name.toLowerCase()) || exercise.name;
        const menuOpen = exerciseMenu === index;
        return (
          <Panel key={`${index}:${exercise.name}`} style={styles.exerciseCard} smallPadding>
            <View style={styles.exerciseHeadingClip}>
              <TouchableRipple
                accessibilityRole="button"
                accessibilityLabel={`Options for ${name}`}
                accessibilityState={{ expanded: menuOpen, disabled: busy }}
                disabled={busy}
                onPress={() => setExerciseMenu(menuOpen ? null : index)}
                style={styles.exerciseHeading}>
                <>
                  <View style={styles.exerciseName}>
                    {name === exercise.name
                      ? <ExerciseLabel name={name} heading variant="titleMedium" />
                      : <Label heading variant="titleLarge">{name}</Label>}
                  </View>
                  <DropdownChevron expanded={menuOpen} />
                </>
              </TouchableRipple>
            </View>
            
            {menuOpen && exercise.recommendedSets && <Label>Recommended sets · {exercise.recommendedSets}</Label>}
            {menuOpen && exercise.recommendedReps && <Label>Recommended reps · {exercise.recommendedReps}</Label>}
            {menuOpen && exercise.setupInstructions && <Label>Machine setup:{'\n'}{exercise.setupInstructions}</Label>}
            {menuOpen && (
              <>
              <PreviousResult
                title="Last session (this workout)"
                previous={exercise.sameWorkout}
                disabled={busy}
                currentSets={exercise.sets}
                unit={unit}
                onCopy={(previous) => copyWeights(index, previous)}
              />
              {exercise.latest && exercise.latest !== exercise.sameWorkout && (
                <PreviousResult
                  title="Last session (any workout)"
                  previous={exercise.latest}
                  disabled={busy}
                  currentSets={exercise.sets}
                  unit={unit}
                  onCopy={(previous) => copyWeights(index, previous)}
                />
              )}
              </>
            )}
            {resolveSetWeights(exercise.sets).map((set, position) => {
              const weightText = displaySetWeight(set, unit);
              return (
                <Panel style= {styles.setPanel} key={set.id} inset>
                  <View style={styles.setHeading}>
                    <View style={styles.setHeadingLabel}>
                      <Label>Set {position + 1}</Label>
                    </View>
                    <FormRatingScale value={set.form} onChange={(form) => updateSet(index, set.id, { form })} disabled={busy} />
                  </View>
                  <View
                    style={[styles.setFields, stackSetFields && styles.stackedSetFields]}
                    onLayout={({ nativeEvent }) => setSetFieldsWidth(nativeEvent.layout.width)}>
                    <View style={[styles.weightControl, !stackSetFields && styles.inlineWeightControl]}>
                      <Field
                        accessibilityLabel={`${name}, set ${position + 1} weight in ${weightUnitNames[unit]}`}
                        placeholder="Weight"
                        keyboardType="decimal-pad"
                        value={weightText}
                        contentStyle={weightText === '' ? styles.centeredHint : undefined}
                        style={styles.weightField}
                        editable={!busy && !unitBusy}
                        onChangeText={(text) => updateSet(index, set.id, editSetWeight(text, unit))}
                      />
                      <Label>{unit}</Label>
                    </View>
                    <View style={styles.repControls}>
                      <Field
                        accessibilityLabel={`${name}, set ${position + 1} reps`}
                        placeholder="Reps"
                        contentStyle={[styles.repsContent, set.reps === '' && styles.centeredHint]}
                        keyboardType="number-pad"
                        value={set.reps}
                        style={{ width: repsWidth }}
                        editable={!busy}
                        onChangeText={(reps) => updateSet(index, set.id, { reps })}
                      />
                      <TouchableRipple
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${name} set ${position + 1}`}
                        accessibilityState={{ disabled: busy }}
                        disabled={busy}
                        onPress={() => updateExercise(index, (item) => ({
                          ...item, sets: item.sets.filter((entry) => entry.id !== set.id),
                        }))}
                        style={styles.removeSet}>
                        <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} tintColor="#FF8D89" size={23} />
                      </TouchableRipple>
                    </View>
                  </View>
                </Panel>
              );
            })}
            <Button style={styles.addSetButton} title="Add set" disabled={busy} onPress={() => {
              const id = nextSetId.current++;
              updateExercise(index, (item) => ({ ...item, sets: [...item.sets, { id, reps: '', weight: null }] }));
            }} />
            {menuOpen && (
            <Field
              accessibilityLabel={`${name} comment`}
              maxLength={maxBackupFieldLength}
              placeholder="Comment (optional)"
              value={exercise.comment}
              contentStyle={exercise.comment === '' ? styles.commentPlaceholder : undefined}
              editable={!busy}
              multiline
              onChangeText={(comment) => updateExercise(index, (item) => ({ ...item, comment }))}
            /> )}
            {menuOpen && <Button mode="text" title="Replace exercise" disabled={busy} onPress={() => {
              setExerciseMenu(null);
              setPicker({ replaceIndex: index });
            }} />}
          </Panel>
        );
      })}
      <Button title="Add one-off exercise" disabled={busy} onPress={() => { setExerciseMenu(null); setPicker({}); }} />
      <Panel>
        <Label>Workout satisfaction (optional)</Label>
        <View accessibilityRole="radiogroup" style={styles.ratingScale}>
          {Array.from({ length: 10 }, (_, index) => index + 1).map((score) => (
            <Pressable
              key={score}
              accessibilityRole="radio"
              accessibilityLabel={`Satisfaction ${score} out of 10`}
              accessibilityState={{ checked: satisfaction === score, disabled: busy }}
              disabled={busy}
              onPress={() => {
                const current = latestDraft.current;
                recordEdit({ ...current, satisfaction: current.satisfaction === score ? null : score });
              }}
              style={[styles.ratingScore, satisfaction === score && styles.ratingSelected]}>
              <Label>{score}</Label>
            </Pressable>
          ))}
        </View>
        {satisfaction !== null && <Button mode="text" title="Clear rating" disabled={busy} onPress={() => {
          recordEdit({ ...latestDraft.current, satisfaction: null });
        }} />}
      </Panel>
      {autosaveFailed && <Label>Could not save your recovery draft. Keep the app open and try another edit or save the session.</Label>}
      {error !== '' && <Label>{error}</Label>}
      <Button mode="contained" title={busy ? 'Saving…' : 'Save session'} disabled={busy || unitBusy} onPress={submit} />
      <Button mode="text" title="Discard session" disabled={busy} onPress={requestDiscard} />
      {picker && <ExerciseBrowser
        title={picker.replaceIndex === undefined ? 'Add one-off exercise' : 'Replace exercise'}
        allowCreate={false}
        onSelect={selectExercise}
        onClose={() => setPicker(null)}
      />}
    </Screen>
  );
}

function resolveSetWeights(sets: DraftSet[]) {
  // A null draft weight inherits the previous set. An empty string is an explicit blank.
  let previous: Pick<DraftSet, 'weight' | 'weightInput'> = { weight: '' };
  return sets.map((set) => {
    if (set.weight !== null) previous = { weight: set.weight, weightInput: set.weightInput };
    return { ...set, ...previous };
  });
}

function editSetWeight(text: string, unit: WeightUnit): Pick<DraftSet, 'weight' | 'weightInput'> {
  const kilograms = parseWeightInKilograms(text, unit);
  return {
    weight: kilograms === null ? '' : Number.isFinite(kilograms) ? kilograms : text,
    weightInput: { text, unit },
  };
}

function displaySetWeight({ weight, weightInput }: DraftSet, unit: WeightUnit) {
  if (weightInput?.unit === unit) return weightInput.text;
  return typeof weight === 'number' ? formatWeightInput(weight, unit) : weight ?? '';
}

function weightsToCopy(currentSets: DraftSet[], previous?: SessionExercise) {
  // Match by position and treat an inherited weight already shown in the field as filled.
  return resolveSetWeights(currentSets).map(({ weight }, position) =>
    weight === '' ? previous?.sets[position]?.weight ?? null : null);
}

function PreviousResult({ title, previous, disabled, currentSets, onCopy, unit }: {
  title: string;
  previous?: SessionExercise;
  disabled: boolean;
  currentSets: DraftSet[];
  unit: WeightUnit;
  onCopy: (previous: SessionExercise) => void;
}) {
  const sets = previous?.sets ?? [];
  const weights = weightsToCopy(currentSets, previous).filter((weight) => weight !== null);
  const displayedWeights = (new Set(weights).size === 1 ? weights.slice(0, 1) : weights)
    .map((weight) => formatWeightInput(weight, unit));
  const copyLabel = `Copy weight: ${displayedWeights.join(' / ')} ${unit}`;
  return (
    <View style={styles.copyRow}>
      <View style={styles.copySummary}>
        <Text variant="labelMedium">{title}</Text>
        <Text variant="bodySmall" style={{ color: colors.textSecondary }}>
          {sets.length ? describePreviousSets(sets, unit).join('\n') : 'No previous reps'}
        </Text>
        {!!previous?.comment && (
          <Text variant="bodySmall" style={{ color: colors.textSecondary }}>Comment: {previous.comment}</Text>
        )}
      </View>
      {previous && weights.length > 0 && (
        <PaperButton
          compact
          mode="text"
          contentStyle={styles.copyButtonContent}
          labelStyle={styles.copyButtonLabel}
          accessibilityLabel={`${copyLabel} from ${title.toLowerCase()}`}
          disabled={disabled}
          onPress={() => onCopy(previous)}>
          {copyLabel}
        </PaperButton>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  addSetButton: { borderRadius: subComponentBorderRadius },
  setPanel: { borderRadius: subComponentBorderRadius, paddingHorizontal: panelGap },
  setHeadingLabel: { flex: 1, alignItems: 'flex-start', marginLeft: panelGap },
  forkedFrom: { color: colors.textSecondary, marginHorizontal: panelPaddingHorizontal - screenPadding },
  exerciseCard: { padding: panelGap },
  setHeading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  ratingScale: { alignSelf: 'center', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, maxWidth: 252 },
  ratingScore: { width: 44, height: 44, borderRadius: subComponentBorderRadius, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  ratingSelected: { backgroundColor: colors.backgroundSelected, borderColor: colors.text, borderWidth: 1 },
  // Clip Android's native ripple drawable at the parent view.
  exerciseHeadingClip: { borderRadius: subComponentBorderRadius, overflow: 'hidden' },
  exerciseHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, minHeight: 44, paddingHorizontal: panelPaddingHorizontal - screenPadding },
  exerciseName: { flexShrink: 1 },
  setFields: { flexDirection: 'row', alignItems: 'center', gap: setFieldGap },
  stackedSetFields: { flexDirection: 'column', alignItems: 'stretch' },
  weightControl: { flexDirection: 'row', alignItems: 'center', gap: setFieldGap },
  inlineWeightControl: { flex: 1 },
  repControls: { flexDirection: 'row', alignItems: 'center', gap: setFieldGap },
  weightField: { flex: 1 },
  repsContent: { paddingHorizontal: 10 },
  centeredHint: { textAlign: 'center' },
  commentPlaceholder: { textAlign: 'center', textAlignVertical: 'center' },
  removeSet: { width: removeSetWidth, height: removeSetWidth, borderRadius: subComponentBorderRadius, alignItems: 'center', justifyContent: 'center' },
  copyRow: {
    alignItems: 'flex-start',
    gap: 2,
    borderRadius: subComponentBorderRadius,
    borderWidth: 1,
    backgroundColor: colors.background,
    borderColor: colors.backgroundSelected,
    paddingHorizontal: insetPanelPaddingHorizontal,
    paddingVertical: 4,
  },
  copySummary: { gap: 2 },
  copyButtonContent: { minHeight: 40 },
  copyButtonLabel: { marginHorizontal: 4, marginVertical: 6 },
});

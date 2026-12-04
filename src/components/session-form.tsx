import { useSQLiteContext } from 'expo-sqlite';
import { SymbolView } from 'expo-symbols';
import { useRef, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Button as PaperButton, Text, TextInput, TouchableRipple } from 'react-native-paper';

import { Button, ExerciseLabel, Field, Label, Panel, Screen } from '@/components/workout-ui';
import { appColors as colors, listGap } from '@/constants/theme';
import { saveDiscardedSession, saveSession, type DiscardedSession, type DraftExerciseInput, type FormRating, type SessionExercise, type Workout, type WorkoutExercise } from '@/database';
import { useAndroidBack } from '@/hooks/use-android-back';
import type { getPreviousExercises } from '@/session-progress';

type DraftSet = DraftExerciseInput['sets'][number] & { id: number };
type DraftExercise = Omit<DraftExerciseInput, 'sets'> & {
  sets: DraftSet[];
  latest?: SessionExercise;
  sameWorkout?: SessionExercise;
};

type SessionFormProps = {
  workout: Workout & { forkedFromName?: string | null };
  template?: WorkoutExercise[];
  startedAt: string;
  previous: ReturnType<typeof getPreviousExercises>;
  discarded?: DiscardedSession;
  onClose: () => void | Promise<void>;
};

export default function SessionForm({ workout, template = [], startedAt, previous, discarded, onClose }: SessionFormProps) {
  const db = useSQLiteContext();
  const nextSetId = useRef(discarded?.exercises.reduce((max, { sets }) => Math.max(max, sets.length), 0) ?? 1);
  const pending = useRef(false);
  const confirmingDiscard = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [autosaveFailed, setAutosaveFailed] = useState(false);
  const [draft, setDraft] = useState(() => {
    const initial: DraftExerciseInput[] = discarded?.exercises ?? template.map((exercise) => ({
      ...exercise, comment: '', sets: [{ reps: '', weight: null }],
    }));
    const exercises: DraftExercise[] = initial.map(({ name, sets, ...details }) => ({
      ...details,
      name,
      sets: sets.map((set, id) => ({ ...set, id })),
      latest: previous.latest.get(name),
      sameWorkout: previous.sameWorkout.get(name),
    }));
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
      exercises: exercises.map(({ name, comment, sets, doubleWeight, recommendedSets, recommendedReps }) => ({
        name, comment, doubleWeight, recommendedSets, recommendedReps,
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
        return weight === null ? set : { ...set, weight: String(weight) };
      }),
    }));
  }

  async function submit() {
    if (pending.current) return;
    const { exercises, satisfaction } = latestDraft.current;
    const sessionExercises = exercises.map(({ name, comment, sets, doubleWeight }) => ({
      name,
      comment,
      doubleWeight,
      sets: resolveSetWeights(sets).map(({ reps, weight, form }) => ({
        reps: /^\d+$/.test(reps.trim()) ? Number(reps) : NaN,
        weight: parseWeight(weight),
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
    );
  }

  useAndroidBack(true, requestDiscard);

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
    );
  }

  async function finish(write: () => Promise<void>, failureMessage: string) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await writes.current;
      await write();
      await onClose();
    } catch {
      setError(failureMessage);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <Screen title={workout.name}>
      {workout.forkedFromName && (
        <Text variant="bodySmall" style={{ color: colors.textSecondary }}>Forked from {workout.forkedFromName}</Text>
      )}
      {exercises.map((exercise, index) => (
        <Panel key={index}>
          <ExerciseLabel name={exercise.name} heading />
          {exercise.recommendedSets && <Label>Recommended sets · {exercise.recommendedSets}</Label>}
          {exercise.recommendedReps && <Label>Recommended reps · {exercise.recommendedReps}</Label>}
          <PreviousResult
            title="Last session (this workout)"
            previous={exercise.sameWorkout}
            disabled={busy}
            currentSets={exercise.sets}
            onCopy={(previous) => copyWeights(index, previous)}
          />
          {exercise.latest && exercise.latest !== exercise.sameWorkout && (
            <PreviousResult
              title="Last session (any workout)"
              previous={exercise.latest}
              disabled={busy}
              currentSets={exercise.sets}
              onCopy={(previous) => copyWeights(index, previous)}
            />
          )}
          {resolveSetWeights(exercise.sets).map((set, position) => (
            <Panel key={set.id} inset>
              <View style={styles.setHeading}>
                <Label>Set {position + 1}</Label>
                <FormRatingPicker value={set.form} onChange={(form) => updateSet(index, set.id, { form })} disabled={busy} />
              </View>
              <View style={styles.setFields}>
                <Field
                  accessibilityLabel={`${exercise.name}, set ${position + 1} weight`}
                  placeholder="Weight"
                  keyboardType="decimal-pad"
                  value={set.weight}
                  right={<TextInput.Affix text="kg" />}
                  style={styles.setField}
                  editable={!busy}
                  onChangeText={(weight) => updateSet(index, set.id, { weight })}
                />
                <Field
                  accessibilityLabel={`${exercise.name}, set ${position + 1} reps`}
                  placeholder="Reps"
                  keyboardType="number-pad"
                  value={set.reps}
                  style={styles.setField}
                  editable={!busy}
                  onChangeText={(reps) => updateSet(index, set.id, { reps })}
                />
                <TouchableRipple
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${exercise.name} set ${position + 1}`}
                  accessibilityState={{ disabled: busy }}
                  disabled={busy}
                  onPress={() => updateExercise(index, (item) => ({
                    ...item, sets: item.sets.filter((entry) => entry.id !== set.id),
                  }))}
                  style={styles.removeSet}>
                  <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} tintColor="#FF8D89" size={23} />
                </TouchableRipple>
              </View>
            </Panel>
          ))}
          <Field
            accessibilityLabel={`${exercise.name} comment`}
            placeholder="Comment (optional)"
            value={exercise.comment}
            contentStyle={exercise.comment === '' ? styles.commentPlaceholder : undefined}
            editable={!busy}
            multiline
            onChangeText={(comment) => updateExercise(index, (item) => ({ ...item, comment }))}
          />
          <Button title="Add set" disabled={busy} onPress={() => {
            const id = nextSetId.current++;
            updateExercise(index, (item) => ({ ...item, sets: [...item.sets, { id, reps: '', weight: null }] }));
          }} />
        </Panel>
      ))}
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
      <Button mode="contained" title={busy ? 'Saving…' : 'Save session'} disabled={busy} onPress={submit} />
      <Button mode="text" title="Discard session" disabled={busy} onPress={requestDiscard} />
    </Screen>
  );
}

const formOptions = [
  { value: 1, symbol: 'sentiment_very_dissatisfied', emoji: '😣', label: 'Very poor' },
  { value: 2, symbol: 'sentiment_dissatisfied', emoji: '🙁', label: 'Poor' },
  { value: 3, symbol: 'sentiment_neutral', emoji: '😐', label: 'Okay' },
  { value: 4, symbol: 'sentiment_satisfied', emoji: '🙂', label: 'Good' },
  { value: 5, symbol: 'sentiment_very_satisfied', emoji: '😄', label: 'Excellent' },
] as const;

function FormRatingPicker({ value, onChange, disabled }: {
  value?: FormRating | null;
  onChange: (value: FormRating | null) => void;
  disabled: boolean;
}) {
  return (
    <View accessibilityRole="radiogroup" style={styles.formPicker}>
      <Text variant="labelMedium">Form:</Text>
      {formOptions.map((option) => (
        <Pressable
          key={option.value}
          accessibilityRole="radio"
          accessibilityLabel={`Form ${option.value} out of 5, ${option.label}`}
          accessibilityState={{ checked: value === option.value, disabled }}
          disabled={disabled}
          onPress={() => onChange(value === option.value ? null : option.value)}
          style={[styles.formOption, value === option.value && styles.ratingSelected]}>
          {Platform.OS === 'android' ? (
            <SymbolView name={{ android: option.symbol }} tintColor={colors.text} size={19} />
          ) : <Text>{option.emoji}</Text>}
        </Pressable>
      ))}
    </View>
  );
}

function resolveSetWeights(sets: DraftSet[]) {
  // A null draft weight inherits the previous set. An empty string is an explicit blank.
  let previousWeight = '';
  return sets.map((set) => {
    previousWeight = set.weight ?? previousWeight;
    return { ...set, weight: previousWeight };
  });
}

function parseWeight(input: string) {
  // Decimal keyboards can enter either a point or a comma, depending on locale.
  const value = input.trim().replace(',', '.');
  if (!value) return null;
  return /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) ? Number(value) : NaN;
}

function weightsToCopy(currentSets: DraftSet[], previous?: SessionExercise) {
  // Match by position and treat an inherited weight already shown in the field as filled.
  return resolveSetWeights(currentSets).map(({ weight }, position) =>
    weight.trim() === '' ? previous?.sets[position]?.weight ?? null : null);
}

function PreviousResult({ title, previous, disabled, currentSets, onCopy }: {
  title: string;
  previous?: SessionExercise;
  disabled: boolean;
  currentSets: DraftSet[];
  onCopy: (previous: SessionExercise) => void;
}) {
  const sets = previous?.sets ?? [];
  const weights = weightsToCopy(currentSets, previous).filter((weight) => weight !== null);
  const copyLabel = `Copy weight: ${new Set(weights).size === 1 ? weights[0] : weights.join(' / ')} kg`;
  return (
    <View style={[styles.copyRow, { backgroundColor: colors.background, borderColor: colors.backgroundSelected }]}>
      <View style={styles.copySummary}>
        <Text variant="labelMedium">{title}</Text>
        <Text variant="bodySmall" style={{ color: colors.textSecondary }}>
          {sets.length ? `Last reps · ${sets.map(({ reps }) => reps).join(', ')}` : 'No previous reps'}
        </Text>
        {!!previous?.comment && (
          <Text variant="bodySmall" style={{ color: colors.textSecondary }}>{previous.comment}</Text>
        )}
      </View>
      {previous && weights.length > 0 && (
        <PaperButton
          compact
          mode="text"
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
  setHeading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  formPicker: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  formOption: { width: 30, height: 40, borderWidth: 1, borderColor: 'transparent', borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  ratingScale: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, maxWidth: 252 },
  ratingScore: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  ratingSelected: { backgroundColor: colors.backgroundSelected, borderColor: colors.text, borderWidth: 1 },
  setFields: { flexDirection: 'row', alignItems: 'center', gap: listGap },
  setField: { flex: 1 },
  commentPlaceholder: { textAlign: 'center', textAlignVertical: 'center' },
  removeSet: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  copyRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6 },
  copySummary: { flex: 1, gap: 2 },
});

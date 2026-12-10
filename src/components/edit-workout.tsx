import { useSQLiteContext } from 'expo-sqlite';
import { Keyboard, Pressable, StyleSheet, View } from 'react-native';
import { useEffect, useRef, useState } from 'react';

import ReorderWorkoutExercises from '@/components/reorder-workout-exercises';
import WorkoutRecommendationFields from '@/components/workout-recommendation-fields';
import { Button, DoubleWeightField, DropdownChevron, ExerciseLabel, Field, Label, Panel, Screen } from '@/components/workout-ui';
import { getSavedExercises, getWorkoutExercises, updateWorkoutDetails, WorkoutTemplateChangedError, type StoredWorkoutExercise, type Workout } from '@/database';
import { useAndroidBack } from '@/hooks/use-android-back';

export default function EditWorkout({ workout, onClose, onSaved, editNicknames = false, reorderExercises = false }: {
  workout: Workout;
  editNicknames?: boolean;
  reorderExercises?: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const db = useSQLiteContext();
  const writing = useRef(false);
  const [name, setName] = useState(workout.name);
  const [template, setTemplate] = useState<StoredWorkoutExercise[] | null>(null);
  const originalOrder = useRef<number[]>([]);
  const [reordering, setReordering] = useState(false);
  const [nicknames, setNicknames] = useState(new Map<string, string>());
  const [nicknameChanges, setNicknameChanges] = useState(new Map<string, string>());
  const [nicknameMenu, setNicknameMenu] = useState<{ index: number; editing: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const workoutId = workout.id;

  useEffect(() => {
    let active = true;
    void Promise.all([
      getWorkoutExercises(db, workoutId),
      editNicknames ? getSavedExercises(db) : [],
    ]).then(([exercises, savedExercises]) => {
      if (!active) return;
      originalOrder.current = exercises.map(({ templatePosition }) => templatePosition);
      setTemplate(exercises);
      setNicknames(new Map(savedExercises.map(({ name, nickname }) => [name, nickname ?? ''])));
    }).catch(() => {
      if (active) setError('Could not open the workout. Try again.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [db, editNicknames, workoutId]);

  useAndroidBack(!reordering, () => {
    if (writing.current) return;
    if (nicknameMenu !== null) setNicknameMenu(null);
    else onClose();
  });

  async function submit() {
    if (template === null || writing.current) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter a workout name.');
      return;
    }
    writing.current = true;
    setBusy(true);
    setError('');
    try {
      const orderChanged = template.some(({ templatePosition }, index) => templatePosition !== originalOrder.current[index]);
      await updateWorkoutDetails(db, workoutId, trimmed, template, nicknameChanges, orderChanged ? originalOrder.current : undefined);
      await onSaved();
    } catch (error) {
      setError(error instanceof WorkoutTemplateChangedError
        ? 'The workout changed. Reopen it and try again.'
        : 'Could not save workout details. Try again.');
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  if (reordering && template) {
    return (
      <ReorderWorkoutExercises
        initialExercises={template}
        onCancel={() => setReordering(false)}
        onDone={(exercises) => { setTemplate(exercises); setReordering(false); }}
      />
    );
  }

  return (
    <Screen title="Edit workout" headerAction={<Button mode="text" title="Cancel" disabled={busy} onPress={onClose} />}>
      <Field label="Workout name" value={name} editable={!busy} onChangeText={setName} />
      {loading && <Label>Loading workout exercises…</Label>}
      {reorderExercises && template && template.length > 1 && (
        <Button title="Reorder exercises" disabled={busy} onPress={() => {
          Keyboard.dismiss();
          setNicknameMenu(null);
          setReordering(true);
        }} />
      )}
      {template?.map((exercise, index) => {
        const expanded = nicknameMenu?.index === index;
        const nickname = nicknameChanges.get(exercise.name) ?? nicknames.get(exercise.name) ?? '';
        return (
          <Panel key={exercise.templatePosition}>
            {editNicknames ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Options for ${exercise.name}`}
                accessibilityState={{ expanded, disabled: busy }}
                disabled={busy}
                onPress={() => setNicknameMenu(expanded ? null : { index, editing: false })}
                style={styles.exerciseHeading}>
                <View style={styles.exerciseName}><ExerciseLabel name={exercise.name} /></View>
                <DropdownChevron expanded={expanded} />
              </Pressable>
            ) : <ExerciseLabel name={exercise.name} />}
            {expanded && (nicknameMenu.editing ? (
              <Field
                label="Nickname"
                accessibilityLabel={`Nickname for ${exercise.name}`}
                value={nickname}
                editable={!busy}
                onChangeText={(value) => setNicknameChanges((current) => new Map(current).set(exercise.name, value))}
              />
            ) : (
              <Button mode="text" title={nickname.trim() ? 'Replace nickname' : 'Give nickname'} disabled={busy}
                onPress={() => setNicknameMenu({ index, editing: true })} />
            ))}
            <DoubleWeightField
              name={exercise.name}
              label="Double recorded weights"
              checked={exercise.doubleWeight}
              disabled={busy}
              onPress={() => setTemplate((current) =>
                current?.map((item, position) => position === index ? { ...item, doubleWeight: !item.doubleWeight } : item) ?? null)}
            />
            <WorkoutRecommendationFields
              value={exercise}
              label={exercise.name}
              disabled={busy}
              onChange={(change) => setTemplate((current) =>
                current?.map((item, position) => position === index ? { ...item, ...change } : item) ?? null)}
            />
          </Panel>
        );
      })}
      {error !== '' && <Label>{error}</Label>}
      <Button mode="contained" title="Save workout details" disabled={busy || template === null} onPress={submit} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  exerciseHeading: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  exerciseName: { flexShrink: 1 },
});

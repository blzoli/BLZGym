import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';

import WorkoutRecommendationFields from '@/components/workout-recommendation-fields';
import { Button, ExerciseLabel, Field, Label, Panel, Screen } from '@/components/workout-ui';
import { getWorkoutExercises, updateWorkoutDetails, type Workout, type WorkoutExercise } from '@/database';
import { useAndroidBack } from '@/hooks/use-android-back';

export default function EditWorkout({ workout, onClose, onSaved }: {
  workout: Workout;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const db = useSQLiteContext();
  const writing = useRef(false);
  const [name, setName] = useState(workout.name);
  const [template, setTemplate] = useState<WorkoutExercise[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const workoutId = workout.id;

  useEffect(() => {
    let active = true;
    void getWorkoutExercises(db, workoutId).then((exercises) => {
      if (active) setTemplate(exercises);
    }).catch(() => {
      if (active) setError('Could not open the workout. Try again.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [db, workoutId]);

  useAndroidBack(true, () => { if (!writing.current) onClose(); });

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
      await updateWorkoutDetails(db, workoutId, trimmed, template);
      await onSaved();
    } catch {
      setError('Could not save workout details. Try again.');
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  return (
    <Screen title="Edit workout" headerAction={<Button mode="text" title="Cancel" disabled={busy} onPress={onClose} />}>
      <Field label="Workout name" value={name} editable={!busy} onChangeText={setName} />
      {loading && <Label>Loading workout exercises…</Label>}
      {template?.map((exercise, index) => (
        <Panel key={index}>
          <ExerciseLabel name={exercise.name} />
          <WorkoutRecommendationFields
            value={exercise}
            label={exercise.name}
            disabled={busy}
            onChange={(change) => setTemplate((current) =>
              current?.map((item, position) => position === index ? { ...item, ...change } : item) ?? null)}
          />
        </Panel>
      ))}
      {error !== '' && <Label>{error}</Label>}
      <Button mode="contained" title="Save workout details" disabled={busy || template === null} onPress={submit} />
    </Screen>
  );
}

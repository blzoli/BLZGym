import { useSQLiteContext } from 'expo-sqlite';
import { useRef, useState } from 'react';

import MakeWorkout from '@/components/make-workout';
import EditWorkout from '@/components/edit-workout';
import { Button, Label, NavigationRow, Screen } from '@/components/workout-ui';
import { getWorkoutExercises, type SplitWorkout, type WorkoutExercise } from '@/database';
import { useAndroidBack } from '@/hooks/use-android-back';
import { useWorkouts } from '@/hooks/use-workouts';

export default function ManageWorkouts({ onClose }: { onClose: () => void }) {
  const db = useSQLiteContext();
  const pending = useRef(false);
  const [opening, setOpening] = useState(false);
  const [forkError, setForkError] = useState(false);
  const [fork, setFork] = useState<{ source: SplitWorkout; initialExercises: WorkoutExercise[] } | null>(null);
  const { items, loading, error, refresh } = useWorkouts();
  const [selected, setSelected] = useState<SplitWorkout | null>(null);
  useAndroidBack(selected === null && fork === null, () => { if (!pending.current) onClose(); });

  async function openFork(source: SplitWorkout) {
    if (pending.current) return;
    pending.current = true;
    setOpening(true);
    setForkError(false);
    try {
      setFork({ source, initialExercises: await getWorkoutExercises(db, source.id) });
    } catch {
      setForkError(true);
    } finally {
      pending.current = false;
      setOpening(false);
    }
  }

  if (fork) {
    return <MakeWorkout {...fork} onClose={() => setFork(null)} onSaved={async () => { await refresh(); setFork(null); }} />;
  }

  if (selected) {
    return (
      <EditWorkout
        workout={selected}
        editNicknames
        reorderExercises
        onClose={() => setSelected(null)}
        onSaved={async () => { await refresh(); setSelected(null); }}
      />
    );
  }

  return (
    <Screen title="Manage workouts" headerAction={<Button mode="text" title="Back" disabled={opening} onPress={onClose} />}>
      {loading && <Label>Loading workouts…</Label>}
      {error && <Label>Could not refresh workouts.</Label>}
      {forkError && <Label>Could not open the workout to fork. Try again.</Label>}
      {!loading && !error && items.length === 0 && <Label>No workouts yet.</Label>}
      {items.map((workout) => (
        <NavigationRow
          key={workout.id}
          title={workout.name}
          onPress={() => { if (!pending.current) setSelected(workout); }}
          action={<Button mode="text" title="Fork" accessibilityLabel={`Fork ${workout.name}`} disabled={opening} onPress={() => openFork(workout)} />}
        />
      ))}
    </Screen>
  );
}

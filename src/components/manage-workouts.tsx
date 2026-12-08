import { useState } from 'react';

import EditWorkout from '@/components/edit-workout';
import { Button, Label, NavigationRow, Screen } from '@/components/workout-ui';
import type { SplitWorkout } from '@/database';
import { useAndroidBack } from '@/hooks/use-android-back';
import { useWorkouts } from '@/hooks/use-workouts';

export default function ManageWorkouts({ onClose }: { onClose: () => void }) {
  const { items, loading, error, refresh } = useWorkouts();
  const [selected, setSelected] = useState<SplitWorkout | null>(null);
  useAndroidBack(selected === null, onClose);

  if (selected) {
    return (
      <EditWorkout
        workout={selected}
        onClose={() => setSelected(null)}
        onSaved={async () => { await refresh(); setSelected(null); }}
      />
    );
  }

  return (
    <Screen title="Manage workouts" headerAction={<Button mode="text" title="Back" onPress={onClose} />}>
      {loading && <Label>Loading workouts…</Label>}
      {error && <Label>Could not refresh workouts.</Label>}
      {!loading && !error && items.length === 0 && <Label>No workouts yet.</Label>}
      {items.map((workout) => (
        <NavigationRow key={workout.id} title={workout.name} onPress={() => setSelected(workout)} />
      ))}
    </Screen>
  );
}

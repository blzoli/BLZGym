import type { SQLiteDatabase } from 'expo-sqlite';
import { useState } from 'react';

import EditWorkout from '@/components/edit-workout';
import { Button, Label, NavigationRow, Screen } from '@/components/workout-ui';
import { getWorkouts, type SplitWorkout } from '@/database';
import { useAndroidBack } from '@/hooks/use-android-back';
import { useCachedList } from '@/hooks/use-cached-list';

const previews = new WeakMap<SQLiteDatabase, SplitWorkout[]>();

export default function ManageWorkouts({ onClose }: { onClose: () => void }) {
  const { items, loading, error, refresh } = useCachedList(getWorkouts, previews);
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

import { useState } from 'react';

import ExerciseBrowser from '@/components/exercise-browser';
import MakeWorkout from '@/components/make-workout';
import { NavigationRow, Screen } from '@/components/workout-ui';

export default function Manage() {
  const [creating, setCreating] = useState(false);
  const [browsing, setBrowsing] = useState(false);

  if (creating) {
    return (
      <MakeWorkout
        onClose={() => setCreating(false)}
        onSaved={() => setCreating(false)}
      />
    );
  }

  if (browsing) {
    return <ExerciseBrowser onClose={() => setBrowsing(false)} />;
  }

  return (
    <Screen title="Manage">
      <NavigationRow title="Make workout" onPress={() => setCreating(true)} />
      <NavigationRow title="Manage and search exercises" onPress={() => setBrowsing(true)} />
    </Screen>
  );
}

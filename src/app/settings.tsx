import { useState } from 'react';

import DiscardedWorkouts from '@/components/discarded-workouts';
import { Button, Screen } from '@/components/workout-ui';

export default function Settings() {
  const [showDiscarded, setShowDiscarded] = useState(false);
  if (showDiscarded) {
    return <DiscardedWorkouts onBack={() => setShowDiscarded(false)} />;
  }
  return (
    <Screen title="Settings">
      <Button title="Discarded workouts" onPress={() => setShowDiscarded(true)} />
    </Screen>
  );
}

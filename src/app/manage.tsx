import { useState } from 'react';

import ExerciseBrowser from '@/components/exercise-browser';
import MakeWorkout from '@/components/make-workout';
import ManageWorkouts from '@/components/manage-workouts';
import { NavigationRow, Screen } from '@/components/workout-ui';

export default function Manage() {
  const [section, setSection] = useState<'menu' | 'create' | 'exercises' | 'workouts'>('menu');
  const close = () => setSection('menu');

  if (section === 'create') {
    return (
      <MakeWorkout
        onClose={close}
        onSaved={close}
      />
    );
  }

  if (section === 'exercises') {
    return <ExerciseBrowser onClose={close} />;
  }
  if (section === 'workouts') return <ManageWorkouts onClose={close} />;

  return (
    <Screen title="Manage">
      <NavigationRow title="Make workout" onPress={() => setSection('create')} />
      <NavigationRow title="Manage and search exercises" onPress={() => setSection('exercises')} />
      <NavigationRow title="Manage workouts" onPress={() => setSection('workouts')} />
    </Screen>
  );
}

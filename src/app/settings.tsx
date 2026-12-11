import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { SegmentedButtons } from 'react-native-paper';

import DataBackup from '@/components/data-backup';
import DiscardedWorkouts from '@/components/discarded-workouts';
import { AutoLinkProgressPhotos } from '@/components/progress-photos';
import { Label, NavigationRow, Panel, Screen } from '@/components/workout-ui';
import { setBodyDiagram, type BodyDiagram } from '@/database';
import { useBodyDiagram } from '@/hooks/use-body-diagram';
import { useWeightUnit } from '@/hooks/use-weight-unit';
import type { WeightUnit } from '@/weight-units';

export default function Settings() {
  const [showDiscarded, setShowDiscarded] = useState(false);
  const db = useSQLiteContext();
  const { diagram, loading, error, refresh } = useBodyDiagram();
  const weightUnit = useWeightUnit();
  const [pending, setPending] = useState<BodyDiagram>();
  const [saveError, setSaveError] = useState(false);

  async function changeDiagram(diagram: BodyDiagram) {
    setPending(diagram);
    setSaveError(false);
    try {
      await setBodyDiagram(db, diagram);
      await refresh();
    } catch {
      setSaveError(true);
    } finally {
      setPending(undefined);
    }
  }

  if (showDiscarded) {
    return <DiscardedWorkouts onBack={() => setShowDiscarded(false)} />;
  }
  return (
    <Screen title="Settings">
      <Panel>
        <Label heading>Body diagram</Label>
        <SegmentedButtons<BodyDiagram>
          value={pending ?? diagram}
          onValueChange={changeDiagram}
          buttons={[
            { value: 'male', label: 'Male', disabled: loading || pending !== undefined },
            { value: 'female', label: 'Female', disabled: loading || pending !== undefined },
          ]}
        />
        {error && <Label>Could not load the diagram preference.</Label>}
        {saveError && <Label>Could not save the diagram preference.</Label>}
      </Panel>
      <Panel>
        <Label heading>Weight unit</Label>
        <SegmentedButtons<WeightUnit>
          value={weightUnit.unit}
          onValueChange={(unit) => { void weightUnit.changeUnit(unit); }}
          buttons={[
            { value: 'kg', label: 'kg', accessibilityLabel: 'Kilograms', disabled: weightUnit.busy },
            { value: 'lbs', label: 'lbs', accessibilityLabel: 'Pounds', disabled: weightUnit.busy },
          ]}
        />
        {weightUnit.error && <Label>{weightUnit.error}</Label>}
      </Panel>
      <AutoLinkProgressPhotos />
      <DataBackup />
      <NavigationRow title="Discarded sessions" onPress={() => setShowDiscarded(true)} />
    </Screen>
  );
}

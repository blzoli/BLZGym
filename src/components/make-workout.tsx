import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { TouchableRipple } from 'react-native-paper';

import ExerciseBrowser from '@/components/exercise-browser';
import WorkoutColorPicker, { defaultWorkoutColor } from '@/components/workout-color-picker';
import WorkoutRecommendationFields from '@/components/workout-recommendation-fields';
import { Button, ExerciseLabel, Field, Label, Panel, RemoveButton, Screen } from '@/components/workout-ui';
import { saveWorkout, type SplitWorkout, type WorkoutExercise } from '@/database';
import { listGap, workoutAccent } from '@/constants/theme';
import { useAndroidBack } from '@/hooks/use-android-back';

type Props = {
  onClose: () => void;
  onSaved: () => void | Promise<void>;
  source?: SplitWorkout;
  initialExercises?: WorkoutExercise[];
};

export default function MakeWorkout({ onClose, onSaved, source, initialExercises = [] }: Props) {
  const db = useSQLiteContext();
  const nextId = useRef(initialExercises.length);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(source ? `${source.name} (fork)` : '');
  const [color, setColor] = useState(source?.color ?? defaultWorkoutColor);
  const [exercises, setExercises] = useState(() => initialExercises.map((exercise, id) => ({ ...exercise, id })));
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState('');
  useAndroidBack(!pickerOpen, () => { if (!saving.current) onClose(); });

  const addExercise = useCallback((exerciseName: string) => {
    const id = nextId.current++;
    setExercises((current) => [...current, { id, name: exerciseName, doubleWeight: false }]);
    setPickerOpen(false);
    setError('');
  }, []);

  async function submit() {
    if (saving.current) return;
    const workoutName = name.trim();
    if (!workoutName || exercises.length === 0) {
      setError('Enter a workout name and add at least one exercise.');
      return;
    }
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      await saveWorkout(db, workoutName, exercises, color, source?.id);
      await onSaved();
    } catch {
      setError('Could not save the workout. Try again.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <Screen title={source ? 'Fork workout' : 'Make workout'} headerAction={<Button mode="text" title="Cancel" disabled={busy} onPress={onClose} />}>
      {source && <Label>Saving will move {source.name} to Archive.</Label>}
      <Label>Workout name</Label>
      <Field accessibilityLabel="Workout name" placeholder="e.g. Upper body" value={name} onChangeText={setName} editable={!busy} />
      <Label>Workout color</Label>
      <WorkoutColorPicker value={color} onChange={setColor} disabled={busy} />
      {exercises.map((exercise, index) => (
        <Panel key={exercise.id}>
          <ExerciseLabel name={exercise.name} />
          <WorkoutRecommendationFields
            value={exercise}
            label={exercise.name}
            disabled={busy}
            onChange={(change) => setExercises((current) => current.map((item) =>
              item.id === exercise.id ? { ...item, ...change } : item))}
          />
          <TouchableRipple
            accessibilityLabel={`Double weight count for ${exercise.name}`}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: exercise.doubleWeight, disabled: busy }}
            disabled={busy}
            onPress={() => setExercises((current) => current.map((item) =>
              item.id === exercise.id ? { ...item, doubleWeight: !item.doubleWeight } : item))}>
            <View style={styles.checkboxRow}>
              <View style={styles.checkbox}><Text style={styles.checkmark}>{exercise.doubleWeight ? '✓' : ''}</Text></View>
              <Label>Double weight count</Label>
            </View>
          </TouchableRipple>
          {!busy && (
            <RemoveButton label={`Remove ${exercise.name}, exercise ${index + 1}`} onPress={() => setExercises((current) => current.filter((item) => item.id !== exercise.id))} />
          )}
        </Panel>
      ))}
      <Button title="Add exercise" disabled={busy} onPress={() => setPickerOpen(true)} />
      {pickerOpen && (
        <ExerciseBrowser onSelect={addExercise} onClose={() => setPickerOpen(false)} />
      )}
      {error !== '' && <Text accessibilityRole="alert" style={{ color: '#d34b4b' }}>{error}</Text>}
      <Button mode="contained" title={busy ? 'Saving…' : source ? 'Save fork' : 'Save workout'} disabled={busy} onPress={submit} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  checkboxRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: listGap },
  checkbox: { width: 22, height: 22, borderWidth: 1, borderColor: workoutAccent, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  checkmark: { color: workoutAccent, fontWeight: '700' },
});

import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { SymbolView } from 'expo-symbols';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Dialog, Portal, SegmentedButtons, Text, TouchableRipple } from 'react-native-paper';

import MakeWorkout from '@/components/make-workout';
import SessionForm from '@/components/session-form';
import WorkoutColorPicker, { defaultWorkoutColor } from '@/components/workout-color-picker';
import { Button, Field, Label, Panel, Screen } from '@/components/workout-ui';
import { listGap, workoutAccent } from '@/constants/theme';
import { getSessions, getWorkoutExercises, getWorkouts, renameWorkout, setWorkoutActive, setWorkoutColor, type SplitWorkout, type WorkoutExercise } from '@/database';
import { useAndroidBack } from '@/hooks/use-android-back';
import { useCachedList } from '@/hooks/use-cached-list';
import { getPreviousExercises } from '@/session-progress';

// This tab owns navigation between the workout list, creation, and in-session form.
type WorkoutView =
  | { type: 'list' | 'create' }
  | { type: 'fork'; workout: SplitWorkout; template: WorkoutExercise[] }
  | { type: 'session'; workout: SplitWorkout; template: WorkoutExercise[]; startedAt: string; previous: ReturnType<typeof getPreviousExercises> };

const workoutPreviews = new WeakMap<SQLiteDatabase, SplitWorkout[]>();

export default function SelectWorkout() {
  const db = useSQLiteContext();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const { items: workouts, complete, loading, error: loadError, refresh: refreshWorkouts } = useCachedList(getWorkouts, workoutPreviews);
  const [section, setSection] = useState('active');
  const [editing, setEditing] = useState(false);
  const [colorWorkout, setColorWorkout] = useState<SplitWorkout | null>(null);
  const [renameDraft, setRenameDraft] = useState<{ id: number; name: string } | null>(null);
  const [renameError, setRenameError] = useState('');
  const [view, setView] = useState<WorkoutView>({ type: 'list' });
  const [error, setError] = useState('');
  const visibleWorkouts = workouts.filter((workout) => Boolean(workout.active) === (section === 'active'));

  // Workouts is the root tab. Consume Back even when there is no menu left to close.
  useAndroidBack(view.type === 'list', () => {
    if (pending.current) return;
    if (colorWorkout) setColorWorkout(null);
    else if (renameDraft) setRenameDraft(null);
    else if (editing) setEditing(false);
    else if (section === 'archive') setSection('active');
  });

  async function finishCreating() {
    setError('');
    await refreshWorkouts();
    // A fork takes the original's place in Active. Standalone templates start in Archive.
    setSection(view.type === 'fork' ? 'active' : 'archive');
    setView({ type: 'list' });
  }

  async function openWorkout(workout: SplitWorkout, mode: 'session' | 'fork') {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const templateRequest = getWorkoutExercises(db, workout.id);
      if (mode === 'fork') {
        setView({ type: 'fork', workout, template: await templateRequest });
        return;
      }
      const [template, history] = await Promise.all([templateRequest, getSessions(db)]);
      const previous = getPreviousExercises(history, template.map(({ name }) => name), workout.id);
      setView({ type: 'session', workout, template, previous, startedAt: new Date().toISOString() });
    } catch {
      setError('Could not open the workout. Try again.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function toggleActive(workout: SplitWorkout) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await setWorkoutActive(db, workout.id, !workout.active);
      await refreshWorkouts();
    } catch {
      setError('Could not update your active split.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function updateColor(color: string) {
    if (!colorWorkout || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await setWorkoutColor(db, colorWorkout.id, color);
      await refreshWorkouts();
      setColorWorkout(null);
    } catch {
      setError('Could not update the workout color.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function submitRename() {
    if (!renameDraft || pending.current) return;
    const name = renameDraft.name.trim();
    if (!name) {
      setRenameError('Enter a workout name.');
      return;
    }
    pending.current = true;
    setBusy(true);
    setRenameError('');
    try {
      await renameWorkout(db, renameDraft.id, name);
      await refreshWorkouts();
      setRenameDraft(null);
    } catch {
      setRenameError('Could not rename the workout. Try again.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  if (view.type === 'session') {
    return <SessionForm {...view} onClose={() => setView({ type: 'list' })} />;
  }

  if (view.type === 'create' || view.type === 'fork') {
    return (
      <MakeWorkout
        source={view.type === 'fork' ? view.workout : undefined}
        initialExercises={view.type === 'fork' ? view.template : undefined}
        onClose={() => setView({ type: 'list' })}
        onSaved={finishCreating}
      />
    );
  }

  return (
    <Screen
      title="Workouts"
      headerAction={
        <TouchableRipple
          accessibilityRole="button"
          accessibilityLabel={editing ? 'Done editing workouts' : 'Edit workouts'}
          accessibilityState={{ expanded: editing }}
          onPress={() => setEditing((current) => !current)}
          style={styles.checkbox}>
          <SymbolView
            name={{
              ios: editing ? 'checkmark' : 'slider.horizontal.3',
              android: editing ? 'check' : 'tune',
              web: editing ? 'check' : 'tune',
            }}
            tintColor={workoutAccent}
            size={22}
            accessible={false}
            importantForAccessibility="no"
          />
        </TouchableRipple>
      }>
      <SegmentedButtons
        value={section}
        onValueChange={setSection}
        buttons={[
          { value: 'active', label: 'Active' },
          { value: 'archive', label: 'Archive' },
        ]}
      />
      {loading && <Label>Loading workouts…</Label>}
      {loadError && <Label>Could not refresh saved workouts.</Label>}
      {error !== '' && <Label>{error}</Label>}
      {!loading && !loadError && workouts.length === 0 && !editing && <Label>Use the manage tab to make your first workout.</Label>}
      {complete && workouts.length > 0 && visibleWorkouts.length === 0 && (
        <Label>{section === 'active' ? 'No active workouts. Manage your Archive to add one to your split.' : 'No archived workouts.'}</Label>
      )}
      {editing && <Button title="Make workout" disabled={busy} onPress={() => setView({ type: 'create' })} />}
      {editing && visibleWorkouts.length > 0 && <Label>Check a workout to include it in your active split.</Label>}
      <View style={styles.workoutGrid}>
        {visibleWorkouts.map((workout) => (
          <View key={workout.id} style={styles.workoutCell}>
            <Panel flush style={styles.workoutTile} borderColor={workout.active ? workoutAccent : 'transparent'}>
              <TouchableRipple
                accessibilityRole="button"
                accessibilityLabel={`${editing ? 'Rename' : 'Start'} ${workout.name}`}
                disabled={busy}
                onPress={() => {
                  if (editing) {
                    setRenameError('');
                    setRenameDraft({ id: workout.id, name: workout.name });
                  } else {
                    void openWorkout(workout, 'session');
                  }
                }}
                style={[styles.workoutAction, editing && styles.editingAction]}>
                <Text variant="titleMedium" style={styles.workoutName} numberOfLines={editing ? 2 : 3}>{workout.name}</Text>
              </TouchableRipple>
              {editing && (
                <TouchableRipple
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: !!workout.active, disabled: busy }}
                  accessibilityLabel={`Active split, ${workout.name}`}
                  disabled={busy}
                  onPress={() => toggleActive(workout)}
                  style={[styles.checkbox, styles.tileCheckbox]}>
                  <View style={[styles.checkmark, workout.active ? styles.checked : undefined]}>
                    {!!workout.active && <Text style={styles.tick}>✓</Text>}
                  </View>
                </TouchableRipple>
              )}
              {editing && (
                <View style={styles.forkAction}>
                  <Button
                    mode="text"
                    title="Fork"
                    accessibilityLabel={`Fork ${workout.name}`}
                    disabled={busy}
                    onPress={() => openWorkout(workout, 'fork')}
                  />
                </View>
              )}
              {editing ? (
                <TouchableRipple
                  accessibilityRole="button"
                  accessibilityLabel={`Change color, ${workout.name}`}
                  disabled={busy}
                  onPress={() => { setError(''); setColorWorkout(workout); }}
                  style={[styles.checkbox, styles.tileColor]}>
                  <View style={[styles.colorDot, { backgroundColor: workout.color ?? defaultWorkoutColor }]} />
                </TouchableRipple>
              ) : (
                <View pointerEvents="none" style={[styles.checkbox, styles.tileColor]}>
                  <View style={[styles.colorDot, { backgroundColor: workout.color ?? defaultWorkoutColor }]} />
                </View>
              )}
            </Panel>
          </View>
        ))}
      </View>
      {colorWorkout && (
        <Portal>
          <Dialog visible onDismiss={() => setColorWorkout(null)} dismissable={!busy} dismissableBackButton={!busy}>
            <Dialog.Title>Workout color</Dialog.Title>
            <Dialog.Content>
              <WorkoutColorPicker value={colorWorkout.color ?? defaultWorkoutColor} disabled={busy} onChange={updateColor} />
              {error !== '' && <Label>{error}</Label>}
            </Dialog.Content>
            <Dialog.Actions>
              <Button mode="text" title="Cancel" disabled={busy} onPress={() => setColorWorkout(null)} />
            </Dialog.Actions>
          </Dialog>
        </Portal>
      )}
      {renameDraft && (
        <Portal>
          <Dialog visible onDismiss={() => setRenameDraft(null)} dismissable={!busy} dismissableBackButton={!busy}>
            <Dialog.Title>Rename workout</Dialog.Title>
            <Dialog.Content>
              <Field
                accessibilityLabel="Workout name"
                value={renameDraft.name}
                editable={!busy}
                onChangeText={(name) => setRenameDraft((current) => current && { ...current, name })}
                onSubmitEditing={submitRename}
              />
              {renameError !== '' && <Label>{renameError}</Label>}
            </Dialog.Content>
            <Dialog.Actions>
              <Button mode="text" title="Cancel" disabled={busy} onPress={() => setRenameDraft(null)} />
              <Button mode="contained" title="Save name" disabled={busy} onPress={submitRename} />
            </Dialog.Actions>
          </Dialog>
        </Portal>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Split the gutter between cells and cancel the outer halves at the grid edges.
  workoutGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: listGap, marginHorizontal: -listGap / 2 },
  workoutCell: { width: '50%', paddingHorizontal: listGap / 2 },
  workoutTile: { width: '100%', aspectRatio: 1 },
  workoutAction: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12 },
  editingAction: { paddingVertical: 42 },
  forkAction: { position: 'absolute', bottom: 0, left: 8, right: 8 },
  workoutName: { textAlign: 'center' },
  tileCheckbox: { position: 'absolute', top: 4, left: 4 },
  tileColor: { position: 'absolute', top: 4, right: 4 },
  colorDot: { width: 13, height: 13, borderRadius: 7 },
  checkbox: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24 },
  checkmark: { width: 24, height: 24, borderRadius: 6, borderWidth: 1, borderColor: workoutAccent, alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: workoutAccent },
  tick: { color: '#123421', fontWeight: '700' },
});

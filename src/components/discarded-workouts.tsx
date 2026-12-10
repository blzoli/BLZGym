import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Text } from 'react-native-paper';

import SessionForm from '@/components/session-form';
import { Button, Label, Panel, Screen } from '@/components/workout-ui';
import { appColors } from '@/constants/theme';
import { getDiscardedSessions, getWorkoutExercises, type DiscardedSession, type StoredWorkoutExercise } from '@/database';
import { useAndroidBack } from '@/hooks/use-android-back';
import { useCachedList } from '@/hooks/use-cached-list';
import { getPreviousExercises } from '@/session-progress';

const discardedPreviews = new WeakMap<SQLiteDatabase, DiscardedSession[]>();

export default function DiscardedWorkouts({ onBack }: { onBack: () => void }) {
  const db = useSQLiteContext();
  const { items: drafts, loading, error, refresh } = useCachedList(getDiscardedSessions, discardedPreviews);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState('');
  const pending = useRef(false);
  const [resumed, setResumed] = useState<{
    draft: DiscardedSession;
    template: StoredWorkoutExercise[];
    previous: Awaited<ReturnType<typeof getPreviousExercises>>;
  } | null>(null);
  useAndroidBack(!resumed, () => { if (!pending.current) onBack(); });

  async function resume(draft: DiscardedSession) {
    if (pending.current) return;
    pending.current = true;
    setOpening(true);
    setOpenError('');
    try {
      const [previous, template] = await Promise.all([getPreviousExercises(db, draft.workoutId), getWorkoutExercises(db, draft.workoutId)]);
      setResumed({ draft, previous, template });
    } catch {
      setOpenError('Could not open this draft. Try again.');
    } finally {
      pending.current = false;
      setOpening(false);
    }
  }

  if (resumed) {
    const draft = drafts.find(({ id }) => id === resumed.draft.id) ?? resumed.draft;
    return (
      <SessionForm
        workout={{ id: draft.workoutId, name: draft.workoutName, forkedFromName: draft.forkedFromName }}
        startedAt={draft.startedAt}
        previous={resumed.previous}
        discarded={draft}
        template={resumed.template}
        onClose={async () => { await refresh(); setResumed(null); }}
      />
    );
  }

  return (
    <Screen title="Discarded sessions" headerAction={<Button mode="text" title="Back" disabled={opening} onPress={onBack} />}>
      {loading && <Label>Loading discarded sessions…</Label>}
      {error && <Label>Could not load discarded sessions.</Label>}
      {openError !== '' && <Label>{openError}</Label>}
      {!loading && !error && drafts.length === 0 && <Label>No discarded sessions.</Label>}
      {drafts.map((draft) => (
        <Panel key={draft.id}>
          <Label heading>{draft.workoutName}</Label>
          <Text style={styles.muted}>Discarded {new Date(draft.discardedAt).toLocaleString()}</Text>
          <Button title="Resume" accessibilityLabel={`Resume ${draft.workoutName}`} disabled={opening} onPress={() => resume(draft)} />
        </Panel>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({ muted: { color: appColors.textSecondary } });

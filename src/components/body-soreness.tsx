import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { labelForSlug } from 'react-native-body-parts-anatomy';
import { Text } from 'react-native-paper';

import SorenessDiagram, { SorenessSuggestionLegend } from '@/components/soreness-diagram';
import { Button, Label, Panel } from '@/components/workout-ui';
import { appColors as colors, listGap } from '@/constants/theme';
import { getBodyDiagram, getLoggedExercises, getMuscleSoreness, saveMuscleSoreness, type SorenessLevel } from '@/database';
import { useCachedList } from '@/hooks/use-cached-list';
import { emptySuggestions, isBodyGroup, loadExerciseMuscles, sorenessLevels, suggestSoreMuscles } from '@/muscle-soreness';
import { dayKey } from '@/progress-calendar';

const sorenessPreviews = new WeakMap<SQLiteDatabase, Awaited<ReturnType<typeof loadSoreness>>>();

async function loadSoreness(db: SQLiteDatabase) {
  const [records, logged, muscles, gender] = await Promise.all([
    getMuscleSoreness(db), getLoggedExercises(db), loadExerciseMuscles(db), getBodyDiagram(db),
  ]);
  return [{ records, logged, gender, muscles }];
}

export default function BodySoreness({ date }: { date: Date }) {
  const db = useSQLiteContext();
  const { items, error, loading, refresh } = useCachedList(loadSoreness, sorenessPreviews);
  const [draft, setDraft] = useState<Map<string, SorenessLevel> | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const writing = useRef(false);
  const day = dayKey(date);
  const snapshot = items[0];
  const confirmed = useMemo(() => new Map(snapshot?.records
    .filter(({ day: recordedDay, muscle }) => recordedDay === day && isBodyGroup(muscle))
    .map(({ muscle, level }) => [muscle, level])), [day, snapshot]);
  const selected = draft ?? confirmed;
  const suggested = useMemo(() => snapshot ? suggestSoreMuscles(snapshot.logged, snapshot.muscles, date) : emptySuggestions, [date, snapshot]);
  const remainingSuggestions = [...suggested.keys()].filter((group) => !selected.has(group)).sort();

  function toggleMuscle(slug: string) {
    if (!snapshot || !isBodyGroup(slug) || writing.current) return;
    setDraft((current) => {
      const selection = new Map(current ?? confirmed);
      const level = selection.get(slug);
      if (level === 3) selection.delete(slug);
      else selection.set(slug, level === 2 ? 3 : level === 1 ? 2 : 1);
      return selection;
    });
  }

  async function save() {
    if (draft === null || writing.current) return;
    writing.current = true;
    setBusy(true);
    setSaveError(false);
    try {
      await saveMuscleSoreness(db, day, draft);
      await refresh();
      setDraft(null);
    } catch {
      setSaveError(true);
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  return (
    <Panel>
      <Label heading>Muscle soreness</Label>
      <Text variant="bodyMedium" style={styles.muted}>Tap a muscle to cycle through mild, moderate, severe, and unmarked.</Text>
      <SorenessDiagram
        gender={snapshot?.gender ?? 'male'}
        suggested={suggested}
        selected={selected}
        onPress={toggleMuscle}
      />
      <View style={styles.legend}>
        {Object.values(sorenessLevels).map(({ label, color }) => (
          <Text key={label}><Text style={{ color }}>● </Text>{label}</Text>
        ))}
      </View>
      {loading && <Label>Loading soreness history…</Label>}
      {error && <Label>Could not refresh soreness history.</Label>}
      {selected.size > 0 && <Label>{[...selected].map(([group, level]) => `${labelForSlug(group)} (${sorenessLevels[level].label.toLowerCase()})`).join(', ')}</Label>}
      {remainingSuggestions.length > 0 && (
        <>
          <SorenessSuggestionLegend />
          <Text variant="bodyMedium" style={styles.muted}>
            Worked on this day or the previous two days: {remainingSuggestions.map((group) => labelForSlug(group)).join(', ')}.
          </Text>
          <Button title="Mark suggestions as mild" disabled={busy} onPress={() => {
            setDraft(new Map([...selected, ...remainingSuggestions.map((group) => [group, 1] as const)]));
          }} />
        </>
      )}
      {saveError && <Label>Could not save soreness. Try again.</Label>}
      <Button mode="contained" title={busy ? 'Saving…' : 'Save soreness'} disabled={busy || draft === null} onPress={save} />
    </Panel>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: listGap },
  muted: { color: colors.textSecondary },
});

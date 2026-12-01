import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';

import BodySoreness from '@/components/body-soreness';
import ProgressPhotos from '@/components/progress-photos';
import { Button, Field, Label, Panel } from '@/components/workout-ui';
import { appColors as colors, listGap } from '@/constants/theme';
import { getBodyWeights, saveBodyWeight, type BodyWeight } from '@/database';
import { useCachedList } from '@/hooks/use-cached-list';
import { dayKey, moveDays } from '@/progress-calendar';

const weightPreviews = new WeakMap<SQLiteDatabase, BodyWeight[][]>();

async function loadWeightHistory(db: SQLiteDatabase) {
  // Keep the whole date series so a cached lookup can carry forward the correct entry.
  return [await getBodyWeights(db)];
}

export default function ProgressBody({ date, onDateChange }: { date: Date; onDateChange: (date: Date) => void }) {
  const db = useSQLiteContext();
  const { items, loading, error, refresh } = useCachedList(loadWeightHistory, weightPreviews);
  const [weightInput, setWeightInput] = useState('');
  const [weightError, setWeightError] = useState('');
  const [saving, setSaving] = useState(false);
  const writing = useRef(false);
  const selectedDay = dayKey(date);
  const effectiveWeight = items[0]?.findLast(({ day }) => day <= selectedDay);

  function selectDay(next: Date) {
    onDateChange(next);
    setWeightError('');
    setWeightInput('');
  }

  async function submitWeight() {
    if (writing.current) return;
    const value = weightInput.trim().replace(',', '.');
    const weight = /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) ? Number(value) : NaN;
    if (!Number.isFinite(weight) || weight <= 0) {
      setWeightError('Enter a bodyweight greater than zero.');
      return;
    }
    writing.current = true;
    setSaving(true);
    setWeightError('');
    try {
      await saveBodyWeight(db, selectedDay, weight);
      await refresh();
      setWeightInput('');
    } catch {
      setWeightError('Could not save bodyweight. Try again.');
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }

  return (
    <>
      <Panel>
        <Label heading>Bodyweight</Label>
        <View style={styles.dateRow}>
          <Button title="‹" accessibilityLabel="Previous bodyweight day" disabled={saving} onPress={() => selectDay(moveDays(date, -1))} />
          <Text variant="titleMedium" style={styles.date}>{date.toLocaleDateString(undefined, { dateStyle: 'medium' })}</Text>
          <Button title="›" accessibilityLabel="Next bodyweight day" disabled={saving} onPress={() => selectDay(moveDays(date, 1))} />
        </View>
        {selectedDay !== dayKey(new Date()) && (
          <Button mode="text" title="Today" disabled={saving} onPress={() => selectDay(new Date())} />
        )}
        {loading && <Label>Loading bodyweight…</Label>}
        {error && <Label>Could not refresh bodyweight.</Label>}
        {effectiveWeight && (
          <Text variant="bodyMedium" style={styles.muted}>
            {effectiveWeight.weight.toLocaleString()} kg {effectiveWeight.day === selectedDay ? 'logged for this day' : 'carried forward'}
          </Text>
        )}
        <Field
          accessibilityLabel="Bodyweight in kilograms"
          placeholder="Weight in kg"
          keyboardType="decimal-pad"
          value={weightInput}
          editable={!saving}
          onChangeText={setWeightInput}
          onSubmitEditing={submitWeight}
        />
        {weightError !== '' && <Label>{weightError}</Label>}
        <Button mode="contained" title={saving ? 'Saving…' : 'Save bodyweight'} onPress={submitWeight} disabled={saving} />
      </Panel>
      <ProgressPhotos day={selectedDay} />
      <BodySoreness key={selectedDay} date={date} />
    </>
  );
}

const styles = StyleSheet.create({
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: listGap },
  date: { flex: 1, textAlign: 'center' },
  muted: { color: colors.textSecondary },
});

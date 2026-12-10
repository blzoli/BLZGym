import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';

import BodySoreness from '@/components/body-soreness';
import ProgressPhotos from '@/components/progress-photos';
import { Button, Field, Label, Panel } from '@/components/workout-ui';
import { appColors as colors, listGap } from '@/constants/theme';
import { getBodyWeights, saveBodyWeight, type BodyWeight } from '@/database';
import { isBodyWeightKg, maxBodyWeightKg } from '@/data-limits';
import { useCachedList } from '@/hooks/use-cached-list';
import { useWeightUnit } from '@/hooks/use-weight-unit';
import { dayKey, moveDays } from '@/progress-calendar';
import { describeWeight, formatWeightInput, parseWeightInKilograms, weightUnitNames, type WeightUnit } from '@/weight-units';

const weightPreviews = new WeakMap<SQLiteDatabase, BodyWeight[][]>();

async function loadWeightHistory(db: SQLiteDatabase) {
  // Keep the whole date series so a cached lookup can carry forward the correct entry.
  return [await getBodyWeights(db)];
}

export default function ProgressBody({ date, onDateChange }: { date: Date; onDateChange: (date: Date) => void }) {
  const db = useSQLiteContext();
  const { unit, busy: unitBusy } = useWeightUnit();
  const { items, loading, error, refresh } = useCachedList(loadWeightHistory, weightPreviews);
  const [weightInput, setWeightInput] = useState<{ text: string; unit: WeightUnit } | null>(null);
  const [weightError, setWeightError] = useState('');
  const [saving, setSaving] = useState(false);
  const writing = useRef(false);
  const selectedDay = dayKey(date);
  const effectiveWeight = items[0]?.findLast(({ day }) => day <= selectedDay);
  const kilograms = weightInput ? parseWeightInKilograms(weightInput.text, weightInput.unit) : null;
  const displayedInput = weightInput && weightInput.unit !== unit && kilograms !== null && Number.isFinite(kilograms)
    ? formatWeightInput(kilograms, unit) : weightInput?.text ?? '';

  function selectDay(next: Date) {
    onDateChange(next);
    setWeightError('');
    setWeightInput(null);
  }

  async function submitWeight() {
    if (writing.current || unitBusy) return;
    if (kilograms === null || !isBodyWeightKg(kilograms)) {
      setWeightError(`Enter a bodyweight between 0 and ${describeWeight(maxBodyWeightKg, unit)}.`);
      return;
    }
    writing.current = true;
    setSaving(true);
    setWeightError('');
    try {
      await saveBodyWeight(db, selectedDay, kilograms);
      await refresh();
      setWeightInput(null);
    } catch {
      setWeightError('Could not save bodyweight. Try again.');
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }

  return (
    <>
      <BodySoreness key={selectedDay} date={date} />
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
            {describeWeight(effectiveWeight.weight, unit)} {effectiveWeight.day === selectedDay ? 'logged for this day' : 'carried forward'}
          </Text>
        )}
        <Field
          accessibilityLabel={`Bodyweight in ${weightUnitNames[unit]}`}
          placeholder={`Weight in ${unit}`}
          keyboardType="decimal-pad"
          value={displayedInput}
          editable={!saving && !unitBusy}
          onChangeText={(text) => setWeightInput({ text, unit })}
          onSubmitEditing={submitWeight}
        />
        {weightError !== '' && <Label>{weightError}</Label>}
        <Button mode="contained" title={saving ? 'Saving…' : 'Save bodyweight'} onPress={submitWeight} disabled={saving || unitBusy} />
      </Panel>
      <ProgressPhotos day={selectedDay} />
    </>
  );
}

const styles = StyleSheet.create({
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: listGap },
  date: { flex: 1, textAlign: 'center' },
  muted: { color: colors.textSecondary },
});

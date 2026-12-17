import type { SQLiteDatabase } from 'expo-sqlite';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, TouchableRipple } from 'react-native-paper';

import { DropdownChevron, ExerciseLabel, Field, Label, Panel } from '@/components/workout-ui';
import { getSessions } from '@/database';
import { useCachedList } from '@/hooks/use-cached-list';
import { useAndroidBack } from '@/hooks/use-android-back';
import { appColors as colors, cardGap, panelGap, panelPaddingHorizontal, panelPaddingVertical } from '@/constants/theme';
import { useWeightUnit } from '@/hooks/use-weight-unit';
import { describeWeight, formatWeightNumber } from '@/weight-units';
import { getExerciseProgress, type ExerciseProgress } from '@/session-progress';

const statisticsPreviews = new WeakMap<SQLiteDatabase, [string, ExerciseProgress[]][]>();

async function loadStatistics(db: SQLiteDatabase) {
  const progress = getExerciseProgress(await getSessions(db));
  return [...progress].sort(([a], [b]) => a.localeCompare(b));
}

export default function ExerciseStatistics({ menuOpen }: { menuOpen: boolean }) {
  const { items: exercises, loading, error, complete } = useCachedList(loadStatistics, statisticsPreviews);
  const [expandedName, setExpandedName] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const search = query.trim().toLowerCase();
  const matches = exercises.filter(([name]) => name.toLowerCase().includes(search));
  useAndroidBack(!menuOpen && expandedName !== null, () => setExpandedName(null));

  return (
    <>
      <Label heading>Statistics</Label>
      <Field accessibilityLabel="Find a logged exercise" placeholder="Find a logged exercise" value={query} onChangeText={setQuery} />
      {loading && <Label>Loading statistics…</Label>}
      {error && <Label>Could not load statistics.</Label>}
      {!loading && !error && exercises.length === 0 && <Label>Log exercise sets to see your progress here.</Label>}
      {complete && exercises.length > 0 && matches.length === 0 && <Label>No logged exercises match your search.</Label>}
      <View style={styles.list}>
        {matches.map(([name, series]) => (
          <ExerciseStats
            key={name}
            name={name}
            series={series}
            expanded={expandedName === name}
            onPress={() => setExpandedName((current) => current === name ? null : name)}
          />
        ))}
      </View>
    </>
  );
}

function ExerciseStats({ name, series, expanded, onPress }: {
  name: string;
  series: ExerciseProgress[];
  expanded: boolean;
  onPress: () => void;
}) {
  const { unit } = useWeightUnit();
  const first = series[0];
  const latest = series[series.length - 1];
  // Older sessions without a weight still contribute to rep statistics.
  const weights = series.flatMap(({ heaviestWeight }) => heaviestWeight === null ? [] : [heaviestWeight]);
  const latestWeight = weights.at(-1);
  const bestWeight = weights.reduce((best, weight) => Math.max(best, weight), 0);
  const summaryColor = { color: colors.textSecondary };

  return (
    <Panel flush>
      <TouchableRipple accessibilityRole="button" accessibilityState={{ expanded }} onPress={onPress} style={styles.touchable}>
        <View style={styles.row}>
          <View style={[styles.summary, styles.rowSummary]}>
            <ExerciseLabel name={name} />
            {latestWeight !== undefined && (
              <Text variant="titleSmall">Latest logged weight {describeWeight(latestWeight, unit)}</Text>
            )}
            <Text variant="bodySmall" style={summaryColor}>
              {series.length} {series.length === 1 ? 'session' : 'sessions'} · Latest {latest.totalReps} total reps · Best set {latest.bestSet}
            </Text>
          </View>
          <DropdownChevron expanded={expanded} />
        </View>
      </TouchableRipple>
      {expanded && (
        <View style={styles.details}>
          {latestWeight !== undefined && (
            <>
              <Label>Heaviest set · {describeWeight(bestWeight, unit)}</Label>
              {weights.length > 1 && (
                <Label>Weight since first weighted session · {latestWeight > weights[0] ? '+' : ''}{formatWeightNumber(latestWeight - weights[0], unit)} {unit}</Label>
              )}
            </>
          )}
          <Label>Personal best · {series.reduce((best, point) => Math.max(best, point.totalReps), 0)} total reps · {series.reduce((best, point) => Math.max(best, point.bestSet), 0)} in one set</Label>
          {series.length > 1 && (
            <Label>Since first session · {formatChange(latest.totalReps - first.totalReps)} total reps · {formatChange(latest.bestSet - first.bestSet)} best-set reps</Label>
          )}
          <Text variant="labelLarge" style={summaryColor}>
            {series.length > 12 ? 'Last 12 sessions, newest first' : 'Sessions, newest first'}
          </Text>
          {series.slice(-12).reverse().map((point) => (
            <Panel key={point.sessionId} inset>
              <Label>{new Date(point.date).toLocaleDateString()}</Label>
              {point.heaviestWeight !== null && <Label>Heaviest set · {describeWeight(point.heaviestWeight, unit)}</Label>}
              {point.estimated1RM !== null && <Label>Estimated 1RM · {describeWeight(point.estimated1RM, unit)}</Label>}
              <Text variant="bodyMedium" style={summaryColor}>
                {point.totalReps} total reps · {point.sets} {point.sets === 1 ? 'set' : 'sets'} · Best set {point.bestSet}
              </Text>
            </Panel>
          ))}
        </View>
      )}
    </Panel>
  );
}

function formatChange(value: number) {
  return value > 0 ? `+${formatNumber(value)}` : formatNumber(value);
}

function formatNumber(value: number) {
  return value.toLocaleString(undefined, { maximumFractionDigits: 3 });
}

const styles = StyleSheet.create({
  list: { gap: cardGap },
  touchable: { borderRadius: 24 },
  row: {
    minHeight: 84, flexDirection: 'row', alignItems: 'center', gap: panelGap,
    paddingHorizontal: panelPaddingHorizontal, paddingVertical: panelPaddingVertical,
  },
  summary: { flexShrink: 1, gap: 4 },
  rowSummary: { flex: 1 },
  details: { gap: panelGap, paddingHorizontal: panelPaddingHorizontal, paddingBottom: panelPaddingVertical },
});

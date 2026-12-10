import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg';

import { Button, Field, Label, Panel } from '@/components/workout-ui';
import { appColors as colors, listGap, workoutAccent } from '@/constants/theme';
import type { BodyWeight } from '@/database';
import { isBodyWeightKg } from '@/data-limits';
import { useWeightUnit } from '@/hooks/use-weight-unit';
import { describeWeight, formatWeightNumber, weightUnitNames, type WeightUnit } from '@/weight-units';
import { dayKey } from '@/progress-calendar';

const height = 180;
const left = 58;
const right = 20;
const top = 20;
const bottom = 140;
const dayMs = 86_400_000;
const pointTargetSize = 28;

type DateRange = { from: string; to: string };

function recentRange(today = new Date()): DateRange {
  const year = today.getFullYear();
  const month = today.getMonth() - 3;
  const lastDay = new Date(year, month + 1, 0).getDate();
  const start = new Date(year, month, Math.min(today.getDate(), lastDay));
  return { from: dayKey(start), to: dayKey(today) };
}

function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export default function BodyweightChart({ weights }: { weights: BodyWeight[] }) {
  const { unit } = useWeightUnit();
  const [width, setWidth] = useState(0);
  const [range, setRange] = useState<DateRange | null>(() => recentRange());
  const [draft, setDraft] = useState<DateRange | null>(null);
  const [error, setError] = useState('');
  const validWeights = weights.filter(({ day, weight }) => isBodyWeightKg(weight) && isDate(day));
  const first = validWeights[0];
  const last = validWeights.at(-1);
  const visible = range ? validWeights.filter(({ day }) => day >= range.from && day <= range.to) : validWeights;
  const latest = visible.at(-1);
  const available = width > left + right;

  function applyRange() {
    if (!draft) return;
    const from = draft.from.trim();
    const to = draft.to.trim();
    if (!isDate(from) || !isDate(to)) {
      setError('Enter both dates in YYYY-MM-DD format.');
    } else if (from > to) {
      setError('The start date must be on or before the end date.');
    } else {
      setRange({ from, to });
      setDraft(null);
      setError('');
    }
  }

  return (
    <Panel>
      <Label heading>Bodyweight history</Label>
      {!last ? <Label>No bodyweight recorded yet.</Label> : (
        <>
          <View style={styles.actions}>
            <Button title="Select date range" onPress={() => {
              setDraft(range ?? { from: first.day, to: last.day });
              setError('');
            }} />
            {range && <Button mode="text" title="All dates" onPress={() => {
              setRange(null);
              setDraft(null);
              setError('');
            }} />}
          </View>
          {draft && (
            <>
              <Label>Enter dates as YYYY-MM-DD.</Label>
              <View style={styles.actions}>
                <Field label="From" accessibilityLabel="Start date" style={styles.dateInput} value={draft.from} onChangeText={(from) => setDraft({ ...draft, from })} />
                <Field label="To" accessibilityLabel="End date" style={styles.dateInput} value={draft.to} onChangeText={(to) => setDraft({ ...draft, to })} />
              </View>
              {error !== '' && <Label>{error}</Label>}
              <View style={styles.actions}>
                <Button title="Apply range" onPress={applyRange} />
                <Button mode="text" title="Cancel" onPress={() => setDraft(null)} />
              </View>
            </>
          )}
          {range && <Label>{dateLabel(range.from)} – {dateLabel(range.to)}</Label>}
          {latest ? (
            <View onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
              {available && (
                <WeightPlot
                  key={range ? `${range.from}/${range.to}` : 'all'}
                  weights={visible}
                  unit={unit}
                  width={width}
                  first={range?.from ?? first.day}
                  last={range?.to ?? last.day}
                />
              )}
              <Label>Latest {describeWeight(latest.weight, unit)}</Label>
            </View>
          ) : <Label>No bodyweight recorded in this range.</Label>}
        </>
      )}
    </Panel>
  );
}

function dateLabel(day: string) {
  return new Date(day).toLocaleDateString(undefined, {
    month: 'short', day: 'numeric', year: '2-digit', timeZone: 'UTC',
  });
}

function WeightPlot({ weights, width, first, last, unit }: { weights: BodyWeight[]; width: number; first: string; last: string; unit: WeightUnit }) {
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const start = Date.parse(first);
  const duration = (Date.parse(last) - start) / dayMs;
  const { min, max } = weights.reduce(
    (range, { weight }) => ({ min: Math.min(range.min, weight), max: Math.max(range.max, weight) }),
    { min: Infinity, max: -Infinity },
  );
  const step = Math.max(0.5, Math.ceil((max - min) / 2) / 2);
  const low = Math.max(0, Math.floor(min / step) * step - step);
  const high = Math.ceil(max / step) * step + step;
  const x = (day: string) => duration === 0 ? (left + width - right) / 2
    : left + (Date.parse(day) - start) / dayMs / duration * (width - left - right);
  const y = (weight: number) => bottom - (weight - low) / (high - low) * (bottom - top);
  const points = weights.map(({ day, weight }) => ({ day, weight, x: x(day), y: y(weight) }));
  const selected = points.find(({ day }) => day === selectedDay);

  return (
    <View accessibilityLabel={`Bodyweight in ${weightUnitNames[unit]} by date`}>
      <Svg width={width} height={height} accessible={false} pointerEvents="none">
        <SvgText x={left - 8} y={10} textAnchor="end" fill={colors.textSecondary} fontSize={11}>{unit}</SvgText>
        {[high, (high + low) / 2, low].map((tick) => (
          <SvgText key={tick} x={left - 8} y={y(tick) + 4} textAnchor="end" fill={colors.textSecondary} fontSize={11}>
            {formatWeightNumber(tick, unit, 2)}
          </SvgText>
        ))}
        <Line x1={left} y1={top} x2={left} y2={bottom} stroke={colors.textSecondary} />
        <Line x1={left} y1={bottom} x2={width - right} y2={bottom} stroke={colors.textSecondary} />
        {points.length > 1 && <Polyline points={points.map((point) => `${point.x},${point.y}`).join(' ')} fill="none" stroke={workoutAccent} strokeWidth={2} />}
        {points.map((point) => <Circle key={point.day} cx={point.x} cy={point.y} r={point.day === selectedDay ? 6 : 3} fill={workoutAccent} />)}
        <SvgText x={left} y={162} fill={colors.textSecondary} fontSize={11}>{dateLabel(first)}</SvgText>
        {duration > 0 && <SvgText x={width - right} y={162} textAnchor="end" fill={colors.textSecondary} fontSize={11}>{dateLabel(last)}</SvgText>}
      </Svg>
      {points.map((point) => (
        <Pressable
          key={point.day}
          accessibilityRole="button"
          accessibilityLabel={`${formatWeightNumber(point.weight, unit)} ${weightUnitNames[unit]}, ${dateLabel(point.day)}`}
          accessibilityState={{ selected: point.day === selectedDay }}
          onPress={() => setSelectedDay((current) => current === point.day ? null : point.day)}
          style={[styles.pointTarget, { left: point.x - pointTargetSize / 2, top: point.y - pointTargetSize / 2 }]}
        />
      ))}
      {selected && (
        <View pointerEvents="none" style={styles.tooltip}>
          <Text variant="labelMedium" accessibilityLiveRegion="polite">
            {describeWeight(selected.weight, unit)} · {new Date(selected.day).toLocaleDateString(undefined, { dateStyle: 'medium', timeZone: 'UTC' })}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: listGap },
  dateInput: { flex: 1, minWidth: 112 },
  pointTarget: { position: 'absolute', width: pointTargetSize, height: pointTargetSize },
  tooltip: {
    position: 'absolute', top: 0, right: 0, paddingHorizontal: 10, paddingVertical: 5,
    backgroundColor: colors.background, borderColor: workoutAccent, borderWidth: 1, borderRadius: 8,
  },
});

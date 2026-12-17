import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, TouchableRipple } from 'react-native-paper';

import FormRatingScale from '@/components/form-rating-scale';
import { DropdownChevron, ExerciseLabel, Label, Panel } from '@/components/workout-ui';
import { appColors, insetPanelPaddingHorizontal, insetPanelPaddingVertical, panelGap } from '@/constants/theme';
import { dayKey, describeRecordedWeight } from '@/progress-calendar';
import type { SessionExercise } from '@/database';
import { useWeightUnit } from '@/hooks/use-weight-unit';
import { formatWeightNumber, type WeightUnit } from '@/weight-units';
import { describeSet } from '@/session-progress';
import { ratingColor, trendMarkers, type SessionRecord, type SessionTrend } from '@/workout-progress';

export function TrendMarker({ trend, showLabel = false }: { trend: SessionTrend; showLabel?: boolean }) {
  const { glyph, color, label } = trendMarkers[trend];
  return (
    <Text
      variant={showLabel ? 'bodyMedium' : 'labelLarge'}
      style={{ color, fontWeight: '700' }}
      accessibilityLabel={label}>
      {glyph}{showLabel ? ` ${label}` : ''}
    </Text>
  );
}

export default function SessionDetails({ session, showBodyweight = true }: { session: SessionRecord; showBodyweight?: boolean }) {
  const { unit } = useWeightUnit();
  const [expanded, setExpanded] = useState(false);
  return (
    <View style={styles.details}>
      <TouchableRipple
        accessibilityRole="button"
        accessibilityLabel={session.trend ? `${trendMarkers[session.trend].label}, exercise progress` : 'Exercise progress'}
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((open) => !open)}
        style={styles.progressToggle}>
        <View style={styles.progressToggleHeading}>
          <View style={styles.headingLabel}>
            {session.trend ? <TrendMarker trend={session.trend} showLabel /> : <Label>No earlier comparable session</Label>}
          </View>
          <DropdownChevron expanded={expanded} />
        </View>
      </TouchableRipple>
      {expanded && (
        <Panel inset>
          <Text variant="titleSmall">Exercise progress</Text>
          {session.exerciseComparisons.map(({ name, result }) => (
            <View key={name} style={styles.comparison}>
              <ExerciseLabel name={name} />
              {'trend' in result ? (
                <View style={styles.progressHeading}>
                  <TrendMarker trend={result.trend} showLabel />
                  <Text style={styles.muted}>
                    {formatWeightNumber(result.before, result.metric === 'estimated1RM' ? unit : 'kg', 2)} → {formatWeightNumber(result.after, result.metric === 'estimated1RM' ? unit : 'kg', 2)}{' '}
                    {{ estimated1RM: `${unit} estimated 1RM`, formAdjustedReps: 'form-adjusted reps', reps: 'reps', sets: 'sets' }[result.metric]}
                  </Text>
                </View>
              ) : <Text style={styles.muted}>{result.reason}</Text>}
            </View>
          ))}
        </Panel>
      )}
      {session.satisfaction !== null && (
        <Text style={{ color: ratingColor(session.satisfaction) }}>Satisfaction {session.satisfaction}/10</Text>
      )}
      {showBodyweight && session.bodyWeight !== null && session.bodyWeightDay && (
        <Label>Bodyweight {describeRecordedWeight(session.bodyWeight, session.bodyWeightDay, dayKey(new Date(session.startedAt)), unit)}</Label>
      )}
      {session.exercises.map((exercise, index) => (
        <ExerciseDetails key={`${session.id}:${index}`} exercise={exercise} unit={unit} />
      ))}
    </View>
  );
}

function ExerciseDetails({ exercise, unit }: { exercise: SessionExercise; unit: WeightUnit }) {
  const [expanded, setExpanded] = useState(false);
  const [pressed, setPressed] = useState(false);
  return (
    <Panel inset flush style={pressed ? styles.exercisePressed : undefined}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={exercise.name}
        accessibilityState={{ expanded }}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        onPress={() => setExpanded((open) => !open)}
        style={styles.exerciseHeading}>
        <View style={styles.headingLabel}><ExerciseLabel name={exercise.name} /></View>
        <DropdownChevron expanded={expanded} />
      </Pressable>
      {expanded && (
        <View style={styles.exerciseContent}>
          {exercise.sets.length === 0 && <Label>No sets logged</Label>}
          {exercise.sets.map((set, index) => (
            <View key={index} style={styles.setRow}>
              <Label>{describeSet(set, unit)}</Label>
              <FormRatingScale value={set.form} />
            </View>
          ))}
          {exercise.comment !== '' && <Label>Comment: {exercise.comment}</Label>}
        </View>
      )}
    </Panel>
  );
}

const styles = StyleSheet.create({
  exerciseHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: panelGap,
    minHeight: 44,
    paddingHorizontal: insetPanelPaddingHorizontal,
    paddingVertical: insetPanelPaddingVertical,
  },
  headingLabel: { flexShrink: 1 },
  exercisePressed: { backgroundColor: appColors.backgroundPressed },
  exerciseContent: { gap: panelGap, paddingHorizontal: insetPanelPaddingHorizontal, paddingBottom: insetPanelPaddingVertical },
  setRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 8, rowGap: 2 },
  details: { gap: panelGap },
  progressToggle: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 4 },
  progressToggleHeading: { flexDirection: 'row', alignItems: 'center', gap: panelGap },
  progressHeading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  comparison: { gap: 4 },
  muted: { color: appColors.textSecondary },
});

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, TouchableRipple } from 'react-native-paper';

import { DropdownChevron, ExerciseLabel, Label, Panel } from '@/components/workout-ui';
import { appColors, listGap } from '@/constants/theme';
import { dayKey, describeRecordedWeight } from '@/progress-calendar';
import { describeSets } from '@/session-progress';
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
  const [expanded, setExpanded] = useState(false);
  return (
    <View style={styles.details}>
      <TouchableRipple
        accessibilityRole="button"
        accessibilityLabel={session.trend ? `${trendMarkers[session.trend].label}, exercise progress` : 'Exercise progress'}
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((open) => !open)}
        style={styles.progressToggle}>
        <View style={styles.progressHeading}>
          {session.trend ? <TrendMarker trend={session.trend} showLabel /> : <Label>No earlier comparable session</Label>}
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
                    {result.before.toLocaleString(undefined, { maximumFractionDigits: 2 })} → {result.after.toLocaleString(undefined, { maximumFractionDigits: 2 })}{' '}
                    {{ estimated1RM: 'kg estimated 1RM', formAdjustedReps: 'form-adjusted reps', reps: 'reps' }[result.metric]}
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
        <Label>Bodyweight {describeRecordedWeight(session.bodyWeight, session.bodyWeightDay, dayKey(new Date(session.startedAt)))}</Label>
      )}
      {session.exercises.map((exercise, index) => (
        <Panel key={index} inset>
          <ExerciseLabel name={exercise.name} />
          {exercise.doubleWeight && <Label>Logged weight counts twice</Label>}
          <Label>{describeSets(exercise.sets).join(' · ') || 'No sets logged'}</Label>
          {exercise.comment !== '' && <Label>{exercise.comment}</Label>}
        </Panel>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  details: { gap: listGap },
  progressToggle: { alignSelf: 'flex-start', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 4 },
  progressHeading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  comparison: { gap: 4 },
  muted: { color: appColors.textSecondary },
});

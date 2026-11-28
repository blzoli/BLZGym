import { useState } from 'react';
import type { SQLiteDatabase } from 'expo-sqlite';
import { StyleSheet, View } from 'react-native';
import { Text, TouchableRipple } from 'react-native-paper';

import { ExerciseLabel, Label, Panel, Screen } from '@/components/workout-ui';
import { getSessions, type Session } from '@/database';
import { useCachedList } from '@/hooks/use-cached-list';
import { appColors as colors, listGap } from '@/constants/theme';
import { describeSets } from '@/session-progress';

const historyPreviews = new WeakMap<SQLiteDatabase, Session[]>();

export default function History() {
  const { items: sessions, loading, error } = useCachedList(getSessions, historyPreviews);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  return (
    <Screen title="Session history">
      {loading && <Label>Loading sessions…</Label>}
      {error && <Label>Could not load session history.</Label>}
      {!loading && !error && sessions.length === 0 && <Label>Completed sessions will appear here.</Label>}
      {sessions.map((session) => {
        const expanded = expandedId === session.id;
        return (
          <Panel key={session.id} flush>
            <TouchableRipple
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              onPress={() => setExpandedId(expanded ? null : session.id)}>
              <View style={styles.row}>
                <View style={styles.summary}>
                  <Label heading>{session.name}</Label>
                  <Text style={{ color: colors.textSecondary }}>{new Date(session.startedAt).toLocaleString()}</Text>
                </View>
                <Text accessible={false} style={{ color: colors.textSecondary }}>{expanded ? '▴' : '▾'}</Text>
              </View>
            </TouchableRipple>
            {expanded && (
              <View style={styles.details}>
                {session.exercises.map((exercise, index) => (
                  <Panel key={index} inset>
                    <ExerciseLabel name={exercise.name} />
                    <Label>{describeSets(exercise.sets).join(' · ') || 'No sets logged'}</Label>
                    {exercise.comment !== '' && <Label>{exercise.comment}</Label>}
                  </Panel>
                ))}
              </View>
            )}
          </Panel>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 84, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 20 },
  summary: { flex: 1, gap: 4 },
  details: { gap: listGap, paddingHorizontal: 20, paddingBottom: 20 },
});

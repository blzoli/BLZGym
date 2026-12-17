import { useState } from 'react';
import type { SQLiteDatabase } from 'expo-sqlite';
import { StyleSheet, View } from 'react-native';
import { Text, TouchableRipple } from 'react-native-paper';

import SessionDetails, { TrendMarker } from '@/components/session-details';
import { DropdownChevron, Label, Panel } from '@/components/workout-ui';
import { getSessions } from '@/database';
import { useCachedList } from '@/hooks/use-cached-list';
import { appColors as colors, panelGap, panelPaddingHorizontal, panelPaddingVertical } from '@/constants/theme';
import { getSessionRecords, type SessionRecord } from '@/workout-progress';

const historyPreviews = new WeakMap<SQLiteDatabase, SessionRecord[]>();

async function loadHistory(db: SQLiteDatabase) {
  return getSessionRecords(await getSessions(db));
}

export default function SessionHistory() {
  const { items: sessions, loading, error } = useCachedList(loadHistory, historyPreviews);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  return (
    <>
      <Label heading>Session history</Label>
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
                {session.trend && <TrendMarker trend={session.trend} />}
                <DropdownChevron expanded={expanded} />
              </View>
            </TouchableRipple>
            {expanded && (
              <View style={styles.details}>
                <SessionDetails session={session} />
              </View>
            )}
          </Panel>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 84, flexDirection: 'row', alignItems: 'center', gap: panelGap,
    paddingHorizontal: panelPaddingHorizontal, paddingVertical: panelPaddingVertical,
  },
  summary: { flex: 1, gap: 4 },
  details: { paddingHorizontal: panelPaddingHorizontal, paddingBottom: panelPaddingVertical },
});

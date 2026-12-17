import { StyleSheet, View } from 'react-native';
import { Text, TouchableRipple } from 'react-native-paper';

import SessionDetails, { TrendMarker } from '@/components/session-details';
import { DropdownChevron, Label, Panel } from '@/components/workout-ui';
import { appColors as colors, panelGap, panelPaddingHorizontal, panelPaddingVertical } from '@/constants/theme';
import type { SessionRecord } from '@/workout-progress';

export default function SessionList({ sessions, expandedId, onExpandedIdChange, showBodyweight }: {
  sessions: readonly SessionRecord[];
  expandedId: number | null;
  onExpandedIdChange: (id: number | null) => void;
  showBodyweight?: boolean;
}) {
  return (
    <>
      {sessions.map((session) => {
        const expanded = expandedId === session.id;
        return (
          <Panel key={session.id} flush>
            <TouchableRipple
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              onPress={() => onExpandedIdChange(expanded ? null : session.id)}>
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
                <SessionDetails session={session} showBodyweight={showBodyweight} />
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

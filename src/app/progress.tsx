import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, TouchableRipple } from 'react-native-paper';

import ExerciseStatistics from '@/components/exercise-statistics';
import ProgressBody from '@/components/progress-body';
import ProgressCalendar from '@/components/progress-calendar-view';
import SessionHistory from '@/components/session-history';
import { DropdownChevron, Label, Panel, Screen } from '@/components/workout-ui';
import { appColors as colors, listGap, workoutAccent } from '@/constants/theme';
import { useAndroidBack } from '@/hooks/use-android-back';
import type { CalendarView } from '@/progress-calendar';

const sections = [
  { key: 'body', label: 'Body' },
  { key: 'calendar', label: 'Calendar' },
  { key: 'history', label: 'Session history' },
  { key: 'statistics', label: 'Statistics' },
] as const;

type Section = typeof sections[number]['key'];

export default function Progress() {
  const [{ section, menuOpen }, setSelection] = useState<{ section: Section; menuOpen: boolean }>({
    section: 'body', menuOpen: false,
  });
  const [date, setDate] = useState(() => new Date());
  const [view, setView] = useState<CalendarView>('day');
  const selectedLabel = sections.find(({ key }) => key === section)?.label;
  useAndroidBack(menuOpen || section !== 'body', () => {
    setSelection({ section: menuOpen ? section : 'body', menuOpen: false });
  });

  return (
    <Screen title={
      <TouchableRipple
        accessibilityRole="button"
        accessibilityLabel="Progress views"
        accessibilityValue={{ text: selectedLabel }}
        accessibilityState={{ expanded: menuOpen }}
        style={styles.toggle}
        onPress={() => setSelection((current) => ({ ...current, menuOpen: !current.menuOpen }))}>
        <View style={styles.title}>
          <Label heading>Progress</Label>
          <DropdownChevron expanded={menuOpen} />
        </View>
      </TouchableRipple>
    }>
      {menuOpen && (
        <Panel flush borderColor={workoutAccent}>
          <View accessibilityRole="menu" style={styles.menu}>
            {sections.map(({ key, label }) => (
              <TouchableRipple
                key={key}
                accessibilityRole="menuitem"
                accessibilityLabel={label}
                accessibilityState={{ selected: section === key }}
                onPress={() => setSelection({ section: key, menuOpen: false })}
                style={[styles.menuOption, section === key && styles.selectedOption]}>
                <View style={styles.menuOptionContent}>
                  <Label>{label}</Label>
                  {section === key && <Text style={styles.check}>{'\u2713'}</Text>}
                </View>
              </TouchableRipple>
            ))}
          </View>
        </Panel>
      )}
      <View style={styles.content}>
        {section === 'body' && <ProgressBody date={date} onDateChange={setDate} />}
        {section === 'calendar' && <ProgressCalendar date={date} onDateChange={setDate} view={view} onViewChange={setView} />}
        {section === 'history' && <SessionHistory />}
        {section === 'statistics' && <ExerciseStatistics menuOpen={menuOpen} />}
        {menuOpen && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close progress views"
            style={StyleSheet.absoluteFill}
            onPress={() => setSelection({ section, menuOpen: false })}
          />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  toggle: { alignSelf: 'flex-start', borderRadius: 12 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  content: { gap: listGap },
  menu: { gap: listGap, padding: listGap },
  menuOption: { backgroundColor: colors.background, borderRadius: 14 },
  selectedOption: { backgroundColor: colors.backgroundSelected },
  menuOptionContent: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14 },
  check: { color: workoutAccent, fontWeight: '700' },
});

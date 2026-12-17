import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useMemo, useState } from 'react';
import { Alert, Modal, Platform, Pressable, StyleSheet, ToastAndroid, View } from 'react-native';
import { SegmentedButtons, Text } from 'react-native-paper';
import { labelForSlug } from 'react-native-body-parts-anatomy';

import BodyweightChart from '@/components/bodyweight-chart';
import { ProgressPhotoList } from '@/components/progress-photos';
import SessionDetails, { TrendMarker } from '@/components/session-details';
import SorenessDiagram, { SorenessSuggestionLegend } from '@/components/soreness-diagram';
import { Button, Label, Panel, Screen } from '@/components/workout-ui';
import { appColors as colors, listGap, panelGap, panelPaddingHorizontal, panelPaddingVertical, workoutAccent } from '@/constants/theme';
import { getBodyWeights, getProgressPhotos, getSessions, unlinkProgressPhoto, type ProgressPhoto } from '@/database';
import { useCachedList } from '@/hooks/use-cached-list';
import { emptySuggestions, loadSorenessData, sorenessLevels, suggestSoreMuscles } from '@/muscle-soreness';
import { useWeightUnit } from '@/hooks/use-weight-unit';
import { dayKey, describeRecordedWeight, groupSessionPeriods, groupSessionsByDay, monthCalendarDays, moveMonth, summarizeSessions, type CalendarView, type SummaryPeriod } from '@/progress-calendar';
import { getSessionRecords, ratingColor, trendMarkers, type SessionRecord, type SessionTrend } from '@/workout-progress';

const calendarPreviews = new WeakMap<SQLiteDatabase, Awaited<ReturnType<typeof loadCalendar>>>();
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const emptySessions: SessionRecord[] = [];
const emptyPhotos: ProgressPhoto[] = [];
const trendTypes = Object.keys(trendMarkers) as SessionTrend[];
const periodsPerPage = 6;

async function loadCalendar(db: SQLiteDatabase) {
  // A cached calendar needs every session to keep day and period totals accurate.
  const [sessions, weights, soreness, photos] = await Promise.all([
    getSessions(db), getBodyWeights(db), loadSorenessData(db), getProgressPhotos(db),
  ]);
  return [{ sessions: getSessionRecords(sessions), weights, photos, ...soreness }];
}

export default function ProgressCalendar({ date, onDateChange, view, onViewChange }: {
  date: Date;
  onDateChange: (date: Date) => void;
  view: CalendarView;
  onViewChange: (view: CalendarView) => void;
}) {
  const db = useSQLiteContext();
  const { items, loading, error, refresh } = useCachedList(loadCalendar, calendarPreviews);
  const snapshot = items[0];
  const sessions = snapshot?.sessions ?? emptySessions;
  const photos = snapshot?.photos ?? emptyPhotos;
  const photoDays = useMemo(() => new Set(photos.map(({ day }) => day)), [photos]);
  const sessionsByDay = useMemo(() => groupSessionsByDay(sessions), [sessions]);
  const periods = useMemo(() => view === 'day' ? [] : groupSessionPeriods(sessions, view, [...photoDays]), [sessions, view, photoDays]);
  const [pages, setPages] = useState<Record<SummaryPeriod, number>>({ week: 0, month: 0 });
  const lastPage = Math.max(0, Math.ceil(periods.length / periodsPerPage) - 1);
  const page = view === 'day' ? 0 : Math.min(pages[view], lastPage);
  const pageStart = page * periodsPerPage;
  const pageEnd = Math.min(pageStart + periodsPerPage, periods.length);
  const visiblePeriods = periods.slice(pageStart, pageEnd);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [showPeriodPhotos, setShowPeriodPhotos] = useState(false);
  const [openGroup, setOpenGroup] = useState<{ period: CalendarView; key: string } | null>(null);
  const [unlinking, setUnlinking] = useState(false);
  const selectedDay = dayKey(date);
  const days = monthCalendarDays(date);
  const daySessions = sessionsByDay.get(selectedDay) ?? emptySessions;
  const openPeriod = openGroup?.period !== 'day'
    ? periods.find(({ start }) => dayKey(start) === openGroup?.key)
    : undefined;
  const openSessions = (openGroup?.period === 'day' ? sessionsByDay.get(openGroup.key) : openPeriod?.sessions) ?? emptySessions;
  const firstMonth = openPeriod && dayKey(openPeriod.start).slice(0, 7);
  const lastMonth = openPeriod && dayKey(openPeriod.end).slice(0, 7);
  const selectedSession = openSessions.length === 1 ? openSessions[0] : openSessions.find((session) => session.id === sessionId);
  const detailDay = openGroup?.period === 'day' ? openGroup.key
    : selectedSession ? dayKey(new Date(selectedSession.startedAt)) : null;
  const today = dayKey(new Date());

  function selectDay(day: Date, showDetails = false) {
    onDateChange(day);
    setSessionId(null);
    setShowPeriodPhotos(false);
    setOpenGroup(showDetails ? { period: 'day', key: dayKey(day) } : null);
  }

  function changePage(direction: number) {
    if (view === 'day') return;
    setPages((current) => ({ ...current, [view]: Math.min(lastPage, Math.max(0, page + direction)) }));
  }

  async function unlinkPhoto(photo: ProgressPhoto) {
    setUnlinking(true);
    try {
      const { changes } = await unlinkProgressPhoto(db, photo);
      await refresh();
      if (changes > 0 && Platform.OS === 'android') {
        ToastAndroid.show('Photo unlinked.', ToastAndroid.SHORT);
      }
    } catch {
      Alert.alert('Could not unlink the photo', 'Try again.');
    } finally {
      setUnlinking(false);
    }
  }

  function confirmUnlink(photo: ProgressPhoto) {
    Alert.alert('Unlink this photo?', 'This removes the link from BLZGym. The photo stays on your device.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Unlink', style: 'destructive', onPress: () => void unlinkPhoto(photo) },
    ], { cancelable: true });
  }

  return (
    <>
      <SegmentedButtons<CalendarView>
        value={view}
        onValueChange={onViewChange}
        buttons={[
          { value: 'day', label: 'Day' },
          { value: 'week', label: 'Week' },
          { value: 'month', label: 'Month' },
        ]}
      />
      {view === 'day' && <Panel>
        <View style={styles.navigation}>
          <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => selectDay(moveMonth(date, -1))} style={styles.arrow}>
            <Label>{'\u2039'}</Label>
          </Pressable>
          <Text variant="titleMedium" style={styles.period}>{monthLabel(date)}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => selectDay(moveMonth(date, 1))} style={styles.arrow}>
            <Label>{'\u203A'}</Label>
          </Pressable>
        </View>
        <View style={styles.calendar}>
          {weekdays.map((day) => (
            <Text key={day} variant="labelSmall" style={styles.weekday}>{day}</Text>
          ))}
        </View>
        <View style={styles.calendar}>
          {days.map((day, index) => {
            if (!day) return <View key={`blank-${index}`} style={styles.calendarCell} />;
            const key = dayKey(day);
            const summary = summarizeSessions(sessionsByDay.get(key) ?? emptySessions);
            const rating = ratingColor(summary.rating);
            const trends = trendTypes.filter((trend) => summary.trends[trend] > 0);
            return (
              <View key={key} style={styles.calendarCell}>
                <Pressable
                  testID={`calendar-day-${key}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: key === selectedDay }}
                  accessibilityLabel={[
                    day.toLocaleDateString(undefined, { dateStyle: 'full' }),
                    `${summary.count} ${summary.count === 1 ? 'workout' : 'workouts'}`,
                    photoDays.has(key) ? 'Progress photos' : '',
                    summary.rating === null ? '' : `average satisfaction ${formatRating(summary.rating)} out of 10`,
                    trends.join(', '),
                  ].filter(Boolean).join(', ')}
                  onPress={() => selectDay(day, true)}
                  style={[
                    styles.dateButton,
                    summary.count > 0 && styles.loggedDay,
                    key === selectedDay && styles.selectedDay,
                  ]}>
                  <Text variant="labelLarge">{day.getDate()}</Text>
                  {photoDays.has(key) && <Text variant="labelSmall" style={{ color: workoutAccent }}>●</Text>}
                  {summary.count > 0 && (
                    <Text variant="labelSmall" style={{ color: rating ?? colors.textSecondary, fontWeight: '700' }}>
                      {summary.rating === null ? `${summary.count}x` : formatRating(summary.rating)}
                    </Text>
                  )}
                  {trends.length > 0 && (
                    <View style={styles.trends}>
                      {trends.map((trend) => <TrendMarker key={trend} trend={trend} />)}
                    </View>
                  )}
                </Pressable>
              </View>
            );
          })}
        </View>
        <View style={styles.legend}>
          <Text variant="labelSmall" style={{ color: ratingColor(5) }}>1-5 red</Text>
          <Text variant="labelSmall" style={{ color: ratingColor(7) }}>6-7 yellow</Text>
          <Text variant="labelSmall" style={{ color: ratingColor(10) }}>8-10 green</Text>
        </View>
        {selectedDay !== today && <Button mode="text" title="Today" onPress={() => selectDay(new Date())} />}
      </Panel>}

      {loading && <Label>Loading workouts…</Label>}
      {error && <Label>Could not refresh progress.</Label>}

      {view !== 'day' && periods.length > 0 && (
        <View style={styles.navigation}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Older ${view}s`}
            accessibilityState={{ disabled: page === lastPage }}
            disabled={page === lastPage}
            onPress={() => changePage(1)}
            style={[styles.arrow, page === lastPage && styles.disabledArrow]}>
            <Label>{'\u2039'}</Label>
          </Pressable>
          <Text variant="titleMedium" style={styles.period}>
            {view === 'week' ? 'Weeks' : 'Months'} {pageStart + 1}–{pageEnd} of {periods.length}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Newer ${view}s`}
            accessibilityState={{ disabled: page === 0 }}
            disabled={page === 0}
            onPress={() => changePage(-1)}
            style={[styles.arrow, page === 0 && styles.disabledArrow]}>
            <Label>{'\u203A'}</Label>
          </Pressable>
        </View>
      )}
      {view !== 'day' && visiblePeriods.map(({ start, end, summary }) => (
        <Panel key={dayKey(start)} flush>
          <Pressable
            testID={`calendar-${view}-${dayKey(start)}`}
            accessibilityRole="button"
            style={styles.summaryCard}
            onPress={() => { setSessionId(null); setShowPeriodPhotos(false); setOpenGroup({ period: view, key: dayKey(start) }); }}>
            <Label heading>{view === 'month' ? monthLabel(start) : weekLabel(start, end)}</Label>
            <Label>{summary.count} {summary.count === 1 ? 'workout' : 'workouts'}</Label>
            <Text style={{ color: ratingColor(summary.rating) ?? colors.textSecondary }}>
              {summary.rating === null ? 'No satisfaction ratings' : `Average satisfaction ${formatRating(summary.rating)}/10`}
            </Text>
            <View style={styles.summaryTrends}>
              {trendTypes.map((trend) => (
                <Text key={trend} style={{ color: trendMarkers[trend].color }}>
                  {trendMarkers[trend].glyph} {summary.trends[trend]} {trendMarkers[trend].label.toLowerCase()}
                </Text>
              ))}
            </View>
          </Pressable>
        </Panel>
      ))}

      {view === 'day' && daySessions.length > 0 && (
        <Button title={daySessions.length === 1 ? 'View workout' : 'View workouts'} onPress={() => selectDay(date, true)} />
      )}
      {snapshot && <BodyweightChart weights={snapshot.weights} />}
      {openGroup && (
        <Modal animationType="slide" onRequestClose={() => {
          if (showPeriodPhotos) setShowPeriodPhotos(false);
          else if (openSessions.length > 1 && selectedSession) setSessionId(null);
          else setOpenGroup(null);
        }}>
          <Screen
            title={selectedSession?.name ?? (openSessions.length ? 'Select workout' : openPeriod ? 'Period details' : 'Day details')}
            headerAction={<Button mode="text" title="Close" onPress={() => setOpenGroup(null)} />}>
            {openSessions.length > 1 && selectedSession && (
              <Button mode="text" title="Back to workouts" onPress={() => setSessionId(null)} />
            )}
            {openGroup.period === 'day' && !selectedSession && (
              <Label>{date.toLocaleDateString(undefined, { dateStyle: 'full' })}</Label>
            )}
            {selectedSession ? (
              <Panel>
                <Label>{new Date(selectedSession.startedAt).toLocaleString()}</Label>
                <SessionDetails session={selectedSession} showBodyweight={false} />
              </Panel>
            ) : openSessions.map((session) => (
              <Pressable
                accessibilityRole="button"
                key={session.id}
                style={styles.sessionChoice}
                onPress={() => setSessionId(session.id)}>
                <View style={styles.sessionName}>
                  <Label>{session.name}</Label>
                  <Label>{openGroup.period === 'day'
                    ? new Date(session.startedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
                    : new Date(session.startedAt).toLocaleString()}</Label>
                </View>
                {session.trend && <TrendMarker trend={session.trend} />}
              </Pressable>
            ))}
            {detailDay && snapshot && <DayMeasurements key={detailDay} day={detailDay} snapshot={snapshot} />}
            {openGroup.period === 'day' && photoDays.has(openGroup.key) && (
              <Panel>
                <Label heading>Progress photos</Label>
                <ProgressPhotoList
                  photos={photos.filter(({ day }) => day === openGroup.key)}
                  onUnlink={confirmUnlink}
                  unlinkDisabled={unlinking}
                />
              </Panel>
            )}
            {firstMonth && lastMonth && (
              <>
                <Button
                  title={showPeriodPhotos ? 'Hide progress photos' : firstMonth === lastMonth ? 'View photos for this month' : 'View photos for both months'}
                  onPress={() => setShowPeriodPhotos(!showPeriodPhotos)}
                />
                {showPeriodPhotos && (
                  <ProgressPhotoList photos={photos.filter(({ day }) => {
                    const month = day.slice(0, 7);
                    return month >= firstMonth && month <= lastMonth;
                  })} />
                )}
              </>
            )}
          </Screen>
        </Modal>
      )}
      {!loading && !error && (view === 'day' ? daySessions.length === 0 : periods.length === 0) && (
        <Label>{view === 'day' ? 'No workouts logged for this day.' : 'Log a workout to see a summary here.'}</Label>
      )}
    </>
  );
}

function DayMeasurements({ day, snapshot }: {
  day: string;
  snapshot: Awaited<ReturnType<typeof loadCalendar>>[number];
}) {
  const { unit } = useWeightUnit();
  const bodyweight = snapshot.weights.findLast((entry) => entry.day <= day);
  const muscles = snapshot.records.filter((entry) => entry.day === day);
  const estimate = muscles.length === 0
    ? suggestSoreMuscles(snapshot.logged, snapshot.muscles, new Date(`${day}T12:00:00`))
    : null;
  return (
    <>
      <Panel>
        <Label heading>Bodyweight</Label>
        <Label>{bodyweight
          ? describeRecordedWeight(bodyweight.weight, bodyweight.day, day, unit)
          : 'No bodyweight recorded by this date.'}</Label>
      </Panel>
      <Panel>
        <Label heading>Muscle soreness</Label>
        {estimate && (
          <>
            <Label>Estimate from recently worked muscles</Label>
            <SorenessDiagram gender={snapshot.gender} suggested={estimate} />
            {estimate.size > 0 ? <SorenessSuggestionLegend /> : <Label>No matching muscles in recent workouts.</Label>}
          </>
        )}
        {muscles.length > 0 && (
          <SorenessDiagram
            gender={snapshot.gender}
            suggested={emptySuggestions}
            selected={new Map(muscles.map(({ muscle, level }) => [muscle, level]))}
          />
        )}
        {muscles.map(({ muscle, level }) => (
          <Text key={muscle}>
            <Text style={{ color: sorenessLevels[level].color }}>● </Text>
            {labelForSlug(muscle)} · {sorenessLevels[level].label}
          </Text>
        ))}
      </Panel>
    </>
  );
}

function formatRating(rating: number) {
  return rating.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

function monthLabel(date: Date) {
  return date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

function weekLabel(first: Date, last: Date) {
  const crossesYear = first.getFullYear() !== last.getFullYear();
  const options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: crossesYear ? 'numeric' : undefined };
  const range = `${first.toLocaleDateString(undefined, options)} – ${last.toLocaleDateString(undefined, options)}`;
  return crossesYear ? range : `${range}, ${first.getFullYear()}`;
}

const styles = StyleSheet.create({
  navigation: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  period: { flex: 1, textAlign: 'center' },
  arrow: { width: 44, minHeight: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  disabledArrow: { opacity: 0.35 },
  calendar: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: '14.2857%', textAlign: 'center', color: colors.textSecondary },
  calendarCell: { width: '14.2857%', padding: 2 },
  dateButton: { minHeight: 62, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderColor: 'transparent', borderWidth: 1 },
  loggedDay: { backgroundColor: colors.background },
  selectedDay: { borderColor: workoutAccent },
  trends: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: listGap },
  summaryCard: { gap: panelGap, paddingHorizontal: panelPaddingHorizontal, paddingVertical: panelPaddingVertical },
  summaryTrends: { flexDirection: 'row', flexWrap: 'wrap', gap: listGap },
  sessionChoice: { flexDirection: 'row', alignItems: 'center', gap: listGap, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: 'transparent', backgroundColor: colors.background },
  sessionName: { flex: 1 },
});

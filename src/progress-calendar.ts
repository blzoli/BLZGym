import { describeWeight, type WeightUnit } from '@/weight-units';
import type { SessionRecord, SessionTrend } from '@/workout-progress';

export type CalendarView = 'day' | 'week' | 'month';
export type SummaryPeriod = Exclude<CalendarView, 'day'>;

export function dayKey(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function moveDays(date: Date, amount: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount, 12);
}

export function describeRecordedWeight(weight: number, recordedDay: string, displayedDay: string, unit: WeightUnit = 'kg') {
  const amount = describeWeight(weight, unit);
  if (recordedDay === displayedDay) return amount;
  const date = new Date(recordedDay).toLocaleDateString(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
  return `${amount} (recorded ${date})`;
}

function weekdayIndex(date: Date) {
  return (date.getDay() + 6) % 7;
}

export function moveMonth(date: Date, direction: number) {
  return new Date(date.getFullYear(), date.getMonth() + direction, 1, 12);
}

export function monthCalendarDays(date: Date): (Date | null)[] {
  const year = date.getFullYear();
  const month = date.getMonth();
  const leading = weekdayIndex(new Date(year, month, 1, 12));
  const monthLength = new Date(year, month + 1, 0, 12).getDate();
  const cells = Math.ceil((leading + monthLength) / 7) * 7;
  return Array.from({ length: cells }, (_, index) => {
    const day = index - leading + 1;
    return day < 1 || day > monthLength ? null : new Date(year, month, day, 12);
  });
}

export function groupSessionsByDay(sessions: SessionRecord[]) {
  const days = new Map<string, SessionRecord[]>();
  for (const session of sessions) {
    const key = dayKey(new Date(session.startedAt));
    const recorded = days.get(key);
    if (recorded) recorded.push(session);
    else days.set(key, [session]);
  }
  return days;
}

export type SessionSummary = {
  count: number;
  rating: number | null;
  trends: Record<SessionTrend, number>;
};

export function summarizeSessions(sessions: SessionRecord[]): SessionSummary {
  let ratingSum = 0;
  let ratedCount = 0;
  const trends = { better: 0, worse: 0, same: 0 };
  for (const { satisfaction, trend } of sessions) {
    if (satisfaction !== null) {
      ratingSum += satisfaction;
      ratedCount++;
    }
    if (trend) trends[trend]++;
  }
  return {
    count: sessions.length,
    rating: ratedCount ? ratingSum / ratedCount : null,
    trends,
  };
}

export function groupSessionPeriods(sessions: SessionRecord[], period: SummaryPeriod, photoDays: readonly string[] = []) {
  const groups = new Map<string, { start: Date; end: Date; sessions: SessionRecord[] }>();
  function groupFor(date: Date) {
    const start = period === 'week'
      ? moveDays(date, -weekdayIndex(date))
      : new Date(date.getFullYear(), date.getMonth(), 1, 12);
    const key = dayKey(start);
    const existing = groups.get(key);
    if (existing) return existing;
    const end = period === 'week' ? moveDays(start, 6) : new Date(date.getFullYear(), date.getMonth() + 1, 0, 12);
    const group = { start, end, sessions: [] as SessionRecord[] };
    groups.set(key, group);
    return group;
  }
  for (const session of sessions) groupFor(new Date(session.startedAt)).sessions.push(session);
  for (const day of photoDays) groupFor(new Date(`${day}T12:00:00`));
  return [...groups.values()]
    .sort((a, b) => b.start.getTime() - a.start.getTime())
    .map((group) => ({ ...group, summary: summarizeSessions(group.sessions) }));
}

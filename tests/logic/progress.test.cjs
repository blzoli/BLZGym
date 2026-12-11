// Verify the calculations behind session comparisons, exercise statistics, and
// the Progress calendar. Fixtures use explicit sets and calendar days so each
// expected result can be checked without rendering a screen.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { resolve } = require('node:path');
const { test } = require('node:test');
const { describePreviousSets, estimateSetStrength, formMultiplier, getExerciseProgress } = require('@/session-progress');
const { getSessionRecords, ratingColor, trendMarkers } = require('@/workout-progress');
const { dayKey, describeRecordedWeight, groupSessionPeriods, groupSessionsByDay, monthCalendarDays, moveMonth, summarizeSessions } = require('@/progress-calendar');
const { bench, row, squat, loggedExercise, session } = require('../support/fixtures.cjs');

function assertEstimate(actual, expected) {
  // Epley and form multipliers use floating-point arithmetic.
  assert.ok(Math.abs(actual - expected) < 1e-10, `Expected about ${expected} kg, got ${actual}`);
}

test('strength uses Epley, doubles per-hand weight when enabled, and applies the set form multiplier', () => {
  assert.deepEqual([1, 2, 3, 4, 5, null, undefined].map(formMultiplier), [0.9, 0.95, 1, 1.05, 1.1, 1, 1]);
  assertEstimate(estimateSetStrength({ reps: 6, weight: 20, form: 4 }, true), 50.4);
  assertEstimate(estimateSetStrength({ reps: 6, weight: 20, form: 4 }, false), 25.2);
  for (const set of [{ reps: 6, weight: null }, { reps: 6, weight: 0 }, { reps: 0, weight: 20 }]) {
    assert.equal(estimateSetStrength(set), null, `No weighted strength estimate for ${JSON.stringify(set)}`);
  }
});

test('the first fork session compares shared exercises with the predecessor, then the fork uses its own baseline', () => {
  const original = session(1, 11, '2026-03-01', [loggedExercise(bench, [{ reps: 6, weight: 40 }])]);
  const firstFork = session(2, 12, '2026-03-02', [
    loggedExercise(bench, [{ reps: 6, weight: 50 }]), loggedExercise(squat, [{ reps: 6, weight: 35 }]),
  ], { forkedFromWorkoutId: 11 });
  const secondFork = session(3, 12, '2026-03-03', [loggedExercise(bench, [{ reps: 6, weight: 45 }])], { forkedFromWorkoutId: 11 });
  const unlinked = session(4, null, '2026-03-04', original.exercises);
  const records = getSessionRecords([unlinked, secondFork, firstFork, original]);

  assert.deepEqual(records.map(({ id, trend }) => [id, trend]), [[4, null], [3, 'worse'], [2, 'better'], [1, null]]);
  assert.deepEqual(records[1].exerciseComparisons, [
    { name: bench, result: { trend: 'worse', before: 60, after: 54, metric: 'estimated1RM' } },
  ]);
  assert.deepEqual(records[2].exerciseComparisons.at(-1), { name: squat, result: { reason: 'No earlier comparable sets' } });
});

test('set count breaks a weighted tie, reps cover unweighted sets, and comparable exercises get one vote each', () => {
  const baseline = session(1, 11, '2026-03-01', [
    loggedExercise(bench, [{ reps: 6, weight: 30 }]),
    loggedExercise(row, [{ reps: 12, weight: 10, form: 5 }]),
    loggedExercise(squat, [{ reps: 8, weight: null }]),
  ]);
  const current = session(2, 11, '2026-03-02', [
    loggedExercise(bench, [{ reps: 6, weight: 30 }, { reps: 4, weight: 30 }]),
    loggedExercise(row, [{ reps: 10, weight: null, form: 3 }]),
    loggedExercise(squat, [{ reps: 8, weight: null }]),
    loggedExercise('unlogged exercise'),
  ]);
  const [record] = getSessionRecords([current, baseline]);
  assert.equal(record.trend, 'same');
  assert.deepEqual(record.exerciseComparisons, [
    { name: bench, result: { trend: 'better', before: 1, after: 2, metric: 'sets' } },
    { name: row, result: { trend: 'worse', before: 12 * 1.1, after: 10, metric: 'formAdjustedReps' } },
    { name: squat, result: { trend: 'same', before: 8, after: 8, metric: 'reps' } },
    { name: 'unlogged exercise', result: { reason: 'No sets logged' } },
  ]);
});

test('statistics combine repeated exercise rows in the same session and build an oldest-first series', () => {
  const first = session(1, 11, '2026-03-01', [loggedExercise(bench, [{ reps: 8, weight: null }])]);
  const second = session(2, 11, '2026-03-02', [
    loggedExercise(bench, [{ reps: 6, weight: 20, form: 4 }], { doubleWeight: true }),
    loggedExercise(bench, [{ reps: 7, weight: 30 }]),
    loggedExercise(squat),
  ]);
  const series = getExerciseProgress([second, first]);

  assert.deepEqual([...series.keys()], [bench]);
  const points = series.get(bench);
  assert.deepEqual(points.map(({ estimated1RM, ...point }) => point), [
    { sessionId: 1, date: first.startedAt, totalReps: 8, bestSet: 8, heaviestWeight: null, sets: 1 },
    { sessionId: 2, date: second.startedAt, totalReps: 13, bestSet: 7, heaviestWeight: 40, sets: 2 },
  ]);
  assert.equal(points[0].estimated1RM, null);
  assertEstimate(points[1].estimated1RM, 50.4);
  assert.deepEqual(describePreviousSets([{ reps: 10, weight: 20 }, { reps: 8, weight: 20 }, { reps: 6, weight: null }]), [
    '20 kg - 10-8', 'Reps only - 6',
  ]);
});

test('calendar summaries count satisfaction separately from trends and keep a photo-only period', () => {
  const feb = session(1, 11, '2026-02-28', [loggedExercise(bench, [{ reps: 8, weight: 20 }])], { satisfaction: 6 });
  const mar = session(2, 11, '2026-03-01', [loggedExercise(bench, [{ reps: 8, weight: 25 }])], { satisfaction: 10 });
  const mon = session(3, 11, '2026-03-02', [loggedExercise(bench, [{ reps: 8, weight: 25 }])]);
  const records = getSessionRecords([mon, mar, feb]);
  const summary = summarizeSessions(records);
  assert.deepEqual(summary, { count: 3, rating: 8, trends: { better: 1, worse: 0, same: 1 } });
  assert.equal(ratingColor(summary.rating), trendMarkers.better.color);
  assert.equal(ratingColor(null), undefined);
  assert.deepEqual([...groupSessionsByDay(records).keys()], ['2026-03-02', '2026-03-01', '2026-02-28']);

  const weeks = groupSessionPeriods(records, 'week', ['2026-03-12']);
  assert.deepEqual(weeks.map(({ start, end, summary }) => [dayKey(start), dayKey(end), summary.count, summary.rating]), [
    ['2026-03-09', '2026-03-15', 0, null], ['2026-03-02', '2026-03-08', 1, null], ['2026-02-23', '2026-03-01', 2, 8],
  ]);
  assert.deepEqual(groupSessionPeriods(records, 'month', ['2026-04-04']).map(({ start, summary }) => [dayKey(start), summary.count]), [
    ['2026-04-01', 0], ['2026-03-01', 2], ['2026-02-01', 1],
  ]);
});

test('the leap-year month grid pads to Monday and month navigation starts on the first day', () => {
  const leapMonth = new Date(2024, 1, 29, 12);
  const cells = monthCalendarDays(leapMonth);
  assert.equal(cells.length, 35);
  assert.deepEqual(cells.slice(0, 3), [null, null, null]);
  assert.deepEqual(cells.filter(Boolean).map(dayKey).slice(-2), ['2024-02-28', '2024-02-29']);
  assert.equal(dayKey(moveMonth(leapMonth, 1)), '2024-03-01');
  assert.equal(dayKey(moveMonth(new Date(2026, 0, 31, 12), -1)), '2025-12-01');
});

test('UTC session timestamps group by the local calendar day across midnight and a DST transition', () => {
  // Set TZ before starting Node so this test reads the same dates on Windows and CI.
  const program = `
    const assert = require('node:assert/strict');
    const {dayKey, moveDays, groupSessionsByDay} = require('@/progress-calendar');
    const records = ['2026-03-28T23:15:00Z', '2026-03-29T22:15:00Z'].map(startedAt => ({startedAt}));
    assert.deepEqual([...groupSessionsByDay(records).keys()], ['2026-03-29', '2026-03-30']);
    assert.equal(dayKey(moveDays(new Date(2026, 2, 29, 12), -1)), '2026-03-28');
  `;
  execFileSync(process.execPath, ['--require', resolve(__dirname, '../register.cjs'), '-e', program], {
    env: { ...process.env, TZ: 'Europe/Bratislava' },
  });
});

test('the displayed bodyweight includes a recording date only when carried forward', () => {
  assert.equal(describeRecordedWeight(80, '2026-03-01', '2026-03-01'), '80 kg');
  const recordingDate = new Date('2026-03-01').toLocaleDateString(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
  assert.equal(describeRecordedWeight(80, '2026-03-01', '2026-03-02'), `80 kg (recorded ${recordingDate})`);
});

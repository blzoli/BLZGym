// Exercise the SQLite entry points used by Workouts, Manage, session history,
// and draft recovery. Templates and history start from synthetic records only.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  getDiscardedSessions, getSavedExercises, getSessions, getWorkoutExercises, getWorkouts, initializeDatabase,
  saveDiscardedSession, saveSession, setWorkoutActive, setWorkoutColor, updateWorkoutDetails, WorkoutTemplateChangedError,
} = require('@/database');
const { getPreviousExercises } = require('@/session-progress');
const { bench, row, squat, createDatabase, createWorkout, loggedExercise } = require('../support/fixtures.cjs');

const morning = '2026-03-01T10:00:00.000Z';
const afternoon = '2026-03-01T17:00:00.000Z';

test('a new colored template starts in Archive, and forking replaces its active split membership', async (t) => {
  const db = await createDatabase(t);
  const original = await createWorkout(db, 'Upper', [bench], { color: '#88C8F8' });
  assert.equal(original.active, 0);
  assert.equal(original.color, '#88C8F8');

  await setWorkoutActive(db, original.id, true);
  await setWorkoutActive(db, original.id, true);
  await setWorkoutColor(db, original.id, '#F4D679');
  assert.deepEqual(await getWorkouts(db), [{ ...original, active: 1, color: '#F4D679' }]);

  const fork = await createWorkout(db, 'Upper B', [bench, row], { color: '#F4D679', forkedFrom: original.id });
  assert.deepEqual(await getWorkouts(db), [fork, { ...original, color: '#F4D679' }]);
  assert.equal(fork.active, 1);
  assert.equal(fork.forkedFromWorkoutId, original.id);
  assert.equal(fork.forkedFromName, original.name);
  assert.deepEqual((await getWorkoutExercises(db, fork.id)).map(({ name }) => name), [bench, row]);
});

test('editing and reordering a workout keeps recorded exercise order and links double weight by stable row', async (t) => {
  const db = await createDatabase(t);
  const workout = await createWorkout(db, 'Upper', [bench, row, bench]);
  const unrelated = await createWorkout(db, 'Upper', [squat]);
  const set = { reps: 8, weight: 22.75, form: 4 };
  await saveSession(db, workout, morning, [
    loggedExercise(bench, [set], { templatePosition: 0, comment: '  Smooth reps  ' }),
    loggedExercise(row, [], { templatePosition: 1 }),
    loggedExercise(bench, [set], { templatePosition: 2 }),
    loggedExercise(bench, [set], { templatePosition: null, doubleWeight: true }),
  ], 7);
  await saveSession(db, unrelated, afternoon, [loggedExercise(squat, [set], { templatePosition: 0 })]);

  const original = await getWorkoutExercises(db, workout.id);
  await updateWorkoutDetails(db, workout.id, 'Upper revised', [original[2], {
    ...original[0], doubleWeight: true, recommendedSets: '  Three ', recommendedReps: '6–8', setupInstructions: 'Seat 4',
  }, original[1]], new Map([[bench, '  Flat press ']]), [0, 1, 2]);

  const template = await getWorkoutExercises(db, workout.id);
  assert.deepEqual(template.map(({ templatePosition }) => templatePosition), [2, 0, 1]);
  assert.deepEqual(template[1], { ...original[0], doubleWeight: true, recommendedSets: 'Three', recommendedReps: '6–8', setupInstructions: 'Seat 4' });
  assert.equal((await getSavedExercises(db)).find(({ name }) => name === bench).nickname, 'Flat press');
  const [unrelatedSession, linked] = await getSessions(db);
  assert.equal(unrelatedSession.name, 'Upper', 'Same-named workouts retain their own session identity');
  assert.equal(linked.name, 'Upper revised');
  assert.equal(linked.satisfaction, 7);
  assert.deepEqual(linked.exercises.map(({ name, templatePosition, doubleWeight }) => [name, templatePosition, doubleWeight]), [
    [bench, 0, true], [row, 1, false], [bench, 2, false], [bench, null, true],
  ]);
  assert.equal(linked.exercises[0].comment, 'Smooth reps');
  assert.deepEqual(linked.exercises[0].sets, [set]);
});

test('a stale reorder is rejected and an invalid template edit rolls back a rename and earlier row changes', async (t) => {
  const db = await createDatabase(t);
  const workout = await createWorkout(db, 'Original', [bench, row]);
  const original = await getWorkoutExercises(db, workout.id);
  await updateWorkoutDetails(db, workout.id, 'First editor', [...original].reverse(), undefined, [0, 1]);
  await assert.rejects(updateWorkoutDetails(db, workout.id, 'Stale editor', original, undefined, [0, 1]), WorkoutTemplateChangedError);

  // The missing exercise row fails after the pending rename and first template update.
  await assert.rejects(updateWorkoutDetails(db, workout.id, 'Invalid edit', [
    { ...original[0], recommendedSets: '9' }, { ...original[1], name: 'Missing exercise' },
  ]), WorkoutTemplateChangedError);
  assert.equal((await getWorkouts(db))[0].name, 'First editor');
  assert.deepEqual(await getWorkoutExercises(db, workout.id), [...original].reverse());
});

test('history and set batching preserve all rows and use the newest ID to order equal timestamps', async (t) => {
  const db = await createDatabase(t);
  const workout = await createWorkout(db, 'Batch workout', [bench]);
  const sets = Array.from({ length: 129 }, (_, index) => ({ reps: index + 1, weight: index / 4, form: null }));
  await saveSession(db, workout, morning, [loggedExercise(bench, sets)]);
  for (let index = 2; index <= 34; index++) {
    await saveSession(db, workout, morning, [loggedExercise(bench, [{ reps: index, weight: null }])]);
  }
  const sessions = await getSessions(db);
  assert.deepEqual(sessions.map(({ id }) => id), Array.from({ length: 34 }, (_, index) => 34 - index));
  assert.equal(sessions[0].exercises[0].sets[0].reps, 34);
  assert.deepEqual(sessions.at(-1).exercises[0].sets, sets);
});

test('previous results keep separate latest entries for the same workout and all workouts', async (t) => {
  const db = await createDatabase(t);
  const primary = await createWorkout(db, 'Upper', [bench, row]);
  const other = await createWorkout(db, 'Full body', [bench, squat]);
  await saveSession(db, primary, morning, [
    loggedExercise(bench, [{ reps: 7, weight: 25.125, form: 5 }], { comment: 'Slow eccentric' }),
    loggedExercise(row, [], { comment: 'Seat position changed' }),
  ]);
  await saveSession(db, other, afternoon, [loggedExercise(bench, [{ reps: 6, weight: 30 }]), loggedExercise(squat)]);

  const { sameWorkout, latest } = await getPreviousExercises(db, primary.id);
  assert.equal(sameWorkout.get(bench).sets[0].weight, 25.125);
  assert.equal(sameWorkout.get(bench).comment, 'Slow eccentric');
  assert.equal(latest.get(bench).sets[0].weight, 30);
  assert.equal(latest.get(row).comment, 'Seat position changed', 'A comment-only previous exercise should still appear');
  assert.equal(latest.has(squat), false, 'An exercise with no sets or comment should not be a previous result');
});

test('draft edits update one recoverable row and a successful session save consumes exactly that draft', async (t) => {
  const db = await createDatabase(t);
  const workout = await createWorkout(db, 'Draft workout', [bench]);
  const partial = { workoutId: workout.id, startedAt: morning, satisfaction: 6, exercises: [
    loggedExercise(bench, [{ reps: '8', weight: 25.125, form: 4 }, { reps: '', weight: null }], { templatePosition: 0 }),
  ] };
  const draftId = await saveDiscardedSession(db, partial);
  const updated = { ...partial, satisfaction: 8, exercises: [
    { ...partial.exercises[0], sets: [...partial.exercises[0].sets, { reps: '7', weight: '' }] },
  ] };
  assert.equal(await saveDiscardedSession(db, updated, draftId), draftId);
  const drafts = await getDiscardedSessions(db);
  assert.deepEqual(drafts.map(({ id, satisfaction, exercises }) => ({ id, satisfaction, exercises })), [
    { id: draftId, satisfaction: 8, exercises: updated.exercises },
  ]);

  const finalExercises = [loggedExercise(bench, [{ reps: 8, weight: 25.125, form: 4 }], { templatePosition: 0 })];
  await assert.rejects(saveSession(db, workout, afternoon, finalExercises, 8, draftId), /discarded draft no longer exists/);
  assert.deepEqual(await getSessions(db), [], 'A mismatched draft must roll back the completed session');
  assert.equal((await getDiscardedSessions(db)).length, 1);

  await saveSession(db, workout, morning, finalExercises, 8, draftId);
  assert.deepEqual(await getDiscardedSessions(db), []);
  assert.equal((await getSessions(db)).length, 1);
  await assert.rejects(saveDiscardedSession(db, updated, draftId), /discarded draft no longer exists/);
});

test('a constraint failure in a later set leaves neither the session header nor partial sets', async (t) => {
  const db = await createDatabase(t);
  const workout = await createWorkout(db, 'Rollback workout', [bench, row]);
  await assert.rejects(saveSession(db, workout, morning, [
    loggedExercise(bench, [{ reps: 8, weight: 25 }]),
    loggedExercise(row, [{ reps: -1, weight: 25 }]),
  ]), /CHECK constraint failed/);
  for (const table of ['sessions', 'session_exercises', 'session_sets']) {
    assert.equal((await db.getFirstAsync(`SELECT count(*) AS count FROM ${table}`)).count, 0, `${table} should roll back`);
  }
});

test('startup expires drafts older than 30 days and preserves input at the cutoff including legacy weight text', async (t) => {
  const db = await createDatabase(t);
  const workout = await createWorkout(db, 'Expiry workout', [bench]);
  const cutoff = Date.parse('2026-02-01T12:00:00.000Z');
  t.mock.timers.enable({ apis: ['Date'], now: cutoff - 1 });
  const data = { workoutId: workout.id, startedAt: morning, satisfaction: null, exercises: [
    loggedExercise(bench, [{ reps: '9', weight: '22.50' }]),
  ] };
  await saveDiscardedSession(db, data);
  t.mock.timers.setTime(cutoff);
  const retained = await saveDiscardedSession(db, { ...data, startedAt: afternoon });
  t.mock.timers.setTime(cutoff + 30 * 24 * 60 * 60 * 1000);
  await initializeDatabase(db);

  const drafts = await getDiscardedSessions(db);
  assert.deepEqual(drafts.map(({ id, exercises }) => [id, exercises]), [[retained, data.exercises]]);
});

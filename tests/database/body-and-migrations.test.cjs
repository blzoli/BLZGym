// Verify daily Body records, settings, and photo links through the production
// queries. A small version of the older schema exercises startup migrations.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  getBodyDiagram, getBodyWeights, getMuscleSoreness, getProgressPhotos, getSessions, getWeightUnit, getWorkoutExercises,
  initializeDatabase, linkProgressPhotos, saveBodyWeight, saveMuscleSoreness, saveProgressPhoto, saveSession,
  setBodyDiagram, setWeightUnit, unlinkProgressPhoto, withDatabaseTransaction,
} = require('@/database');
const { loadSorenessData } = require('@/muscle-soreness');
const { bench, row, createDatabase, createWorkout, loggedExercise } = require('../support/fixtures.cjs');

const day = '2026-03-02';
const yesterday = '2026-03-01';
const tomorrow = '2026-03-03';

test('bodyweight replaces the same day, accepts 0–600 kg, and carries the latest prior reading into session history', async (t) => {
  const db = await createDatabase(t);
  await saveBodyWeight(db, yesterday, 0);
  await saveBodyWeight(db, yesterday, 80.125);
  await saveBodyWeight(db, tomorrow, 600);
  for (const invalid of [-1, 600.001, Infinity, NaN]) {
    await assert.rejects(saveBodyWeight(db, yesterday, invalid), /within the supported range/);
  }
  assert.deepEqual(await getBodyWeights(db), [{ day: yesterday, weight: 80.125 }, { day: tomorrow, weight: 600 }]);

  const workout = await createWorkout(db, 'Bodyweight reference', [bench]);
  const exercises = [loggedExercise(bench, [{ reps: 10, weight: 20 }])];
  await saveSession(db, workout, '2026-02-26T12:00:00.000Z', exercises);
  await saveSession(db, workout, new Date(2026, 2, 2, 12).toISOString(), exercises);
  await saveSession(db, workout, new Date(2026, 2, 3, 12).toISOString(), exercises);
  assert.deepEqual((await getSessions(db)).map(({ bodyWeight, bodyWeightDay }) => [bodyWeight, bodyWeightDay]), [
    [600, tomorrow], [80.125, yesterday], [null, null],
  ]);
});

test('soreness replaces levels for one day, retains other days, and ignores zero-rep sessions for suggestions', async (t) => {
  const db = await createDatabase(t);
  await saveMuscleSoreness(db, yesterday, new Map([['chest', 1]]));
  await saveMuscleSoreness(db, day, new Map([['triceps', 1], ['chest', 2]]));
  await saveMuscleSoreness(db, day, new Map([['chest', 3]]));
  await assert.rejects(saveMuscleSoreness(db, day, new Map([['chest', 4]])), /CHECK constraint failed/);

  const workout = await createWorkout(db, 'Soreness workout', [bench, row]);
  const startedAt = `${day}T12:00:00.000Z`;
  await saveSession(db, workout, startedAt, [
    loggedExercise(bench, [{ reps: 2, weight: null }]), loggedExercise(row, [{ reps: 0, weight: 10 }]),
  ]);
  const soreness = await loadSorenessData(db);
  assert.deepEqual(soreness.records, [{ day: yesterday, muscle: 'chest', level: 1 }, { day, muscle: 'chest', level: 3 }]);
  assert.deepEqual(soreness.logged, [{ name: bench, startedAt }]);
  await saveMuscleSoreness(db, day, new Map());
  assert.deepEqual(await getMuscleSoreness(db), [{ day: yesterday, muscle: 'chest', level: 1 }]);
});

test('body diagram and weight unit have defaults and persist independently on a new connection', async (t) => {
  const db = await createDatabase(t);
  assert.equal(await getBodyDiagram(db), 'male');
  assert.equal(await getWeightUnit(db), 'kg');
  await setBodyDiagram(db, 'female');
  await setWeightUnit(db, 'lbs');
  await withDatabaseTransaction(db, async (reader) => {
    assert.notEqual(reader, db);
    assert.equal(await getBodyDiagram(reader), 'female');
    assert.equal(await getWeightUnit(reader), 'lbs');
  }, false);
  await setWeightUnit(db, 'kg');
  assert.equal(await getWeightUnit(db), 'kg');
  assert.equal(await getBodyDiagram(db), 'female');
});

test('batch photo linking deduplicates by day and URI, relinking retains the date, and stale unlink confirmation is harmless', async (t) => {
  const db = await createDatabase(t);
  const photo = { day, uri: 'content://regression/one' };
  const earlier = { day: yesterday, uri: photo.uri };
  await saveProgressPhoto(db, day, photo.uri);
  assert.equal(await linkProgressPhotos(db, [photo, earlier, earlier]), 1);
  const [original, older] = await getProgressPhotos(db);
  assert.deepEqual({ ...original, id: undefined }, { ...photo, id: undefined });
  assert.equal(older.day, yesterday, 'Links are listed from newest day first');

  const replacement = 'content://regression/two';
  await saveProgressPhoto(db, day, replacement, original.id);
  assert.equal((await unlinkProgressPhoto(db, original)).changes, 0, 'The URI changed after the old unlink confirmation opened');
  assert.deepEqual((await getProgressPhotos(db))[0], { ...original, uri: replacement });
  assert.equal((await unlinkProgressPhoto(db, { ...original, uri: replacement })).changes, 1);
  assert.deepEqual(await getProgressPhotos(db), [older]);
});

test('migrating a populated legacy schema twice retains history and adds defaults and stable template links', async (t) => {
  const db = await createDatabase(t, { initialize: false });
  // The legacy fixture predates nullable set weight, set form, workout metadata,
  // template ordering, and named soreness levels.
  await db.execAsync(`
    CREATE TABLE workouts (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE active_workouts (workout_id INTEGER PRIMARY KEY);
    CREATE TABLE exercises (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
    CREATE TABLE workout_exercises (workout_id INTEGER, position INTEGER, exercise_id INTEGER, PRIMARY KEY (workout_id, position));
    CREATE TABLE sessions (id INTEGER PRIMARY KEY, workout_id INTEGER, name TEXT NOT NULL, started_at TEXT NOT NULL);
    CREATE TABLE session_exercises (id INTEGER PRIMARY KEY, session_id INTEGER, position INTEGER, name TEXT, comment TEXT);
    CREATE TABLE session_sets (session_exercise_id INTEGER, position INTEGER, reps INTEGER, PRIMARY KEY (session_exercise_id, position));
    CREATE TABLE body_weights (day TEXT PRIMARY KEY NOT NULL, weight REAL NOT NULL CHECK (weight > 0));
    CREATE TABLE muscle_soreness (day TEXT NOT NULL, muscle TEXT NOT NULL, PRIMARY KEY (day, muscle));
    INSERT INTO workouts VALUES (7, 'Legacy Upper');
    INSERT INTO active_workouts VALUES (7);
    INSERT INTO exercises VALUES (11, 'barbell bench press');
    INSERT INTO workout_exercises VALUES (7, 0, 11);
    INSERT INTO sessions VALUES (20, 7, 'Legacy Upper', '2026-03-02T12:00:00.000Z');
    INSERT INTO session_exercises VALUES (21, 20, 0, 'barbell bench press', 'Old comment'), (22, 20, 1, 'One-off movement', NULL);
    INSERT INTO session_sets VALUES (21, 0, 9), (22, 0, 5);
    INSERT INTO body_weights VALUES ('2026-03-01', 80.25);
    INSERT INTO muscle_soreness VALUES ('2026-03-01', 'chest');
  `);
  await initializeDatabase(db);
  const [before] = await getSessions(db);
  await initializeDatabase(db);
  assert.deepEqual(await getSessions(db), [before], 'Second startup is idempotent');
  assert.deepEqual(before.exercises, [
    loggedExercise(bench, [{ reps: 9, weight: null, form: null }], { comment: 'Old comment', templatePosition: 0, doubleWeight: false }),
    loggedExercise('One-off movement', [{ reps: 5, weight: null, form: null }], { templatePosition: null, doubleWeight: false }),
  ]);
  assert.equal(before.satisfaction, null);
  assert.deepEqual((await getWorkoutExercises(db, 7)).map(({ templatePosition }) => templatePosition), [0]);
  assert.deepEqual(await getMuscleSoreness(db), [{ day: yesterday, muscle: 'chest', level: 1 }]);
  await saveBodyWeight(db, day, 0);
  assert.deepEqual(await getBodyWeights(db), [{ day: yesterday, weight: 80.25 }, { day, weight: 0 }]);
});

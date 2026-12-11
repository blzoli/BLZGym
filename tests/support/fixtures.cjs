// Synthetic data and isolated database lifecycle shared by host regression tests.
const assert = require('node:assert/strict');
const { mkdtemp, readdir, rmdir, unlink } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { openDatabaseAsync } = require('expo-sqlite');
const { getWorkouts, initializeDatabase, saveWorkout } = require('@/database');

const bench = 'barbell bench press';
const squat = 'barbell full squat';
const row = 'cable seated row';

async function createDatabase(t, { initialize = true } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'blzgym-regression-'));
  let db;
  t.after(async () => {
    await db?.closeAsync();
    for (const name of await readdir(directory)) await unlink(join(directory, name));
    await rmdir(directory);
  });
  db = await openDatabaseAsync('fixture.sqlite', {}, directory);
  if (initialize) await initializeDatabase(db);
  return db;
}

async function createWorkout(db, name, exercises, { color = null, forkedFrom = null } = {}) {
  const template = exercises.map((exercise) => typeof exercise === 'string'
    ? { name: exercise, doubleWeight: false } : exercise);
  await saveWorkout(db, name, template, color, forkedFrom);
  const workouts = await getWorkouts(db);
  const saved = workouts.filter((workout) => workout.name === name).at(-1);
  assert.ok(saved, `Saved workout ${name} should appear in the workout list`);
  return saved;
}

function loggedExercise(name, sets = [], details = {}) {
  return { name, comment: '', sets, ...details };
}

function session(id, workoutId, day, exercises, extras = {}) {
  return {
    id, workoutId, startedAt: `${day}T12:00:00.000Z`, name: 'Regression workout',
    forkedFromWorkoutId: null, satisfaction: null, bodyWeight: null, bodyWeightDay: null,
    exercises, ...extras,
  };
}

module.exports = { bench, squat, row, createDatabase, createWorkout, loggedExercise, session };

// Exercise the streaming backup parser and SQLite import/export entry points.
// Every import uses synthetic JSON and a fresh stream for each parser pass.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readBackupRecords } = require('@/backup-format');
const { maxBackupRecordLength } = require('@/backup-json');
const { exportBackup, importBackup } = require('@/backup-storage');
const {
  getBodyWeights, getDiscardedSessions, getMuscleSoreness, getProgressPhotos, getSavedExercises, getSessions, getWeightUnit,
  getWorkoutExercises, getWorkouts, saveBodyWeight, saveCustomExercise, saveDiscardedSession, saveMuscleSoreness,
  saveProgressPhoto, saveSession, setWeightUnit, updateWorkoutDetails,
} = require('@/database');
const { bench, row, createDatabase, createWorkout, loggedExercise } = require('../support/fixtures.cjs');
const { backup, exportJson, readBackup } = require('../support/backup-fixtures.cjs');

const day = '2026-03-01';
const timestamp = `${day}T12:00:00.000Z`;
const basicWorkout = { id: 17, name: 'Upper', exercises: [bench], active: true };
const basicSession = {
  workoutId: basicWorkout.id, name: basicWorkout.name, startedAt: timestamp,
  exercises: [{ name: bench, sets: [{ reps: 8, weight: 20 }] }],
};

async function collect(value, chunkSize) {
  const records = [];
  for await (const record of readBackupRecords(readBackup(value, chunkSize)())) records.push(record);
  return records;
}

test('streaming JSON keeps escaped punctuation and Unicode even when split across one-character chunks', async () => {
  const comment = 'Brace } bracket ] slash \\ quote " – Žilina 💪';
  const fixture = backup({ sessions: [{ ...basicSession, exercises: [{ ...basicSession.exercises[0], comment }] }] });
  const [entry] = await collect(fixture, 1);
  assert.equal(entry.path, 'Backup.sessions[0]');
  assert.equal(entry.value.exercises[0].comment, comment);
  assert.deepEqual(entry.value.exercises[0].sets, [{ reps: 8, weight: 20, form: null }]);
});

test('parser rejects truncated, duplicate-key, oversized, and wrongly versioned backups', async (t) => {
  const cases = [
    ['truncated object', '{"format":"blzgym-backup","version":1', /valid backup JSON/],
    ['duplicate top-level key', '{"format":"blzgym-backup","version":1,"version":1}', /valid backup JSON/],
    ['extra text after the backup', '{"format":"blzgym-backup","version":1} {}', /valid backup JSON/],
    ['oversized entry', backup({ exercises: [{ name: 'x'.repeat(maxBackupRecordLength) }] }), /2 MiB text limit/],
    ['unsupported version', backup({ version: 2 }), /version 1 backup/],
    ['unknown format', backup({ format: 'foreign-backup' }), /version 1 backup/],
  ];
  for (const [label, fixture, expected] of cases) {
    await t.test(label, async () => { await assert.rejects(collect(fixture, 65536), expected); });
  }
});

test('parser rejects invalid dates, ratings, set values, and bodyweight and soreness limits with field paths', async (t) => {
  const cases = [
    ['rolled-over date', backup({ bodyWeights: [{ day: '2026-02-29', weight: 80 }] }), /bodyWeights\[0\]\.day: invalid calendar date/],
    ['bodyweight above 600 kg', backup({ bodyWeights: [{ day, weight: 601 }] }), /bodyWeights\[0\]\.weight:/],
    ['soreness outside 1–3', backup({ muscleSoreness: [{ day, muscle: 'chest', level: 4 }] }), /muscleSoreness\[0\]\.level:/],
    ['satisfaction outside 1–10', backup({ sessions: [{ ...basicSession, satisfaction: 11 }] }), /sessions\[0\]\.satisfaction:/],
    ['fractional reps', backup({ sessions: [{ ...basicSession, exercises: [{ name: bench, sets: [{ reps: 1.5 }] }] }] }), /sets\[0\]\.reps:/],
    ['set form outside 1–5', backup({ sessions: [{ ...basicSession, exercises: [{ name: bench, sets: [{ reps: 8, form: 0 }] }] }] }), /sets\[0\]\.form:/],
    ['more than 256 sets', backup({ sessions: [{ ...basicSession, exercises: [{ name: bench, sets: Array(257).fill({ reps: 8 }) }] }] }), /at most 256 entries/],
  ];
  for (const [label, fixture, expected] of cases) {
    await t.test(label, async () => { await assert.rejects(collect(fixture), expected); });
  }
});

test('legacy format without soreness imports optional defaults and links old session rows by position', async (t) => {
  const db = await createDatabase(t);
  await createWorkout(db, 'Existing local workout', [row]);
  const fixture = backup({
    format: 'zolgym-backup', workouts: [{ ...basicWorkout, doubleWeightPositions: [0] }],
    sessions: [{ ...basicSession, startedAt: `${day}T12:00:00Z`, exercises: [{ name: bench, sets: [{ reps: 10 }] }] }],
    bodyWeights: [{ day, weight: 80 }],
  });
  const { added } = await importBackup(db, readBackup(fixture));
  assert.deepEqual(added, { workouts: 1, sessions: 1, exercises: 0, bodyWeights: 1, muscleSoreness: 0 });
  const [workout] = (await getWorkouts(db)).filter(({ name }) => name === basicWorkout.name);
  assert.notEqual(workout.id, basicWorkout.id, 'File-local ID is translated to a SQLite ID');
  const [session] = await getSessions(db);
  assert.equal(session.workoutId, workout.id);
  assert.equal(session.startedAt, timestamp);
  assert.equal(session.satisfaction, null);
  assert.deepEqual(session.exercises, [
    { name: bench, comment: '', doubleWeight: true, templatePosition: 0, sets: [{ reps: 10, weight: null, form: null }] },
  ]);
});

test('round trip remaps reordered exercises and fork links while omitting settings, drafts, and photos', async (t) => {
  const source = await createDatabase(t);
  const destination = await createDatabase(t);
  const parent = await createWorkout(source, 'Original', [bench, row], { color: '#88C8F8' });
  const fork = await createWorkout(source, 'Edited split', [bench, row], { color: '#F4D679', forkedFrom: parent.id });
  await saveSession(source, fork, timestamp, [
    loggedExercise(bench, [{ reps: 8, weight: 21.125, form: 4 }], { templatePosition: 0, comment: 'Clean reps' }),
    loggedExercise(row, [], { templatePosition: 1 }),
  ], 9);
  const template = await getWorkoutExercises(source, fork.id);
  await updateWorkoutDetails(source, fork.id, fork.name, [template[1], { ...template[0], doubleWeight: true }], new Map([[bench, 'Test press']]), [0, 1]);
  await saveBodyWeight(source, day, 72.375);
  await saveMuscleSoreness(source, day, new Map([['chest', 3]]));
  await saveProgressPhoto(source, day, 'content://regression/omitted');
  await setWeightUnit(source, 'lbs');
  await saveDiscardedSession(source, { workoutId: fork.id, startedAt: timestamp, satisfaction: null, exercises: [] });
  await createWorkout(destination, 'Different local ID', ['Other movement']);

  const fixture = await exportJson(source);
  assert.deepEqual(Object.keys(fixture), ['format', 'version', 'workouts', 'sessions', 'exercises', 'bodyWeights', 'muscleSoreness']);
  assert.deepEqual(fixture.workouts.find(({ id }) => id === fork.id).exercises, [row, bench]);
  assert.deepEqual(fixture.sessions[0].exercises.map(({ name, templatePosition }) => [name, templatePosition]), [[bench, 1], [row, 0]]);

  await importBackup(destination, readBackup(fixture));
  const workouts = await getWorkouts(destination);
  const restored = workouts.find(({ name }) => name === fork.name);
  assert.equal(restored.active, 1);
  assert.equal(restored.color, '#F4D679');
  assert.equal(restored.forkedFromWorkoutId, workouts.find(({ name }) => name === parent.name).id);
  const [session] = await getSessions(destination);
  assert.equal(session.workoutId, restored.id);
  assert.deepEqual(session.exercises, fixture.sessions[0].exercises);
  assert.equal(session.satisfaction, 9);
  assert.equal((await getSavedExercises(destination)).find(({ name }) => name === bench).nickname, 'Test press');
  assert.deepEqual(await getBodyWeights(destination), [{ day, weight: 72.375 }]);
  assert.deepEqual(await getMuscleSoreness(destination), [{ day, muscle: 'chest', level: 3 }]);
  assert.equal(await getWeightUnit(destination), 'kg');
  assert.deepEqual(await getProgressPhotos(destination), []);
  assert.deepEqual(await getDiscardedSessions(destination), []);

  assert.deepEqual((await importBackup(destination, readBackup(fixture))).added, {
    workouts: 0, sessions: 0, exercises: 0, bodyWeights: 0, muscleSoreness: 0,
  });
});

test('import preserves existing daily data and exercise metadata while filling missing entries and nicknames', async (t) => {
  const db = await createDatabase(t);
  await saveBodyWeight(db, day, 80);
  await saveMuscleSoreness(db, day, new Map([['chest', 3]]));
  await saveCustomExercise(db, { name: bench, nickname: '', steps: ['Local instructions'] });
  await saveCustomExercise(db, { name: row, steps: ['Retain these instructions'] });
  const fixture = backup({
    bodyWeights: [{ day, weight: 95 }, { day: '2026-03-02', weight: 82 }],
    muscleSoreness: [{ day, muscle: 'chest', level: 1 }, { day, muscle: 'triceps', level: 2 }],
    exercises: [{ name: bench, nickname: 'Ignored', steps: ['Imported steps'] }, { name: row, nickname: 'New alias', steps: ['Imported steps'] }],
  });
  const { added } = await importBackup(db, readBackup(fixture));
  assert.deepEqual(added, { workouts: 0, sessions: 0, exercises: 1, bodyWeights: 1, muscleSoreness: 1 });
  assert.deepEqual(await getSavedExercises(db), [
    { name: bench, nickname: '', steps: ['Local instructions'] }, { name: row, nickname: 'New alias', steps: ['Retain these instructions'] },
  ]);
  assert.deepEqual(await getBodyWeights(db), [{ day, weight: 80 }, { day: '2026-03-02', weight: 82 }]);
  assert.deepEqual(await getMuscleSoreness(db), [{ day, muscle: 'chest', level: 3 }, { day, muscle: 'triceps', level: 2 }]);
});

test('session overlap reuses a uniquely matching edited template with its local double-weight flag and recommendations', async (t) => {
  const db = await createDatabase(t);
  const local = await createWorkout(db, basicWorkout.name, [{ name: bench, doubleWeight: true, recommendedReps: 'Local 8–10' }]);
  await saveSession(db, local, timestamp, [loggedExercise(bench, [{ reps: 8, weight: 20 }], { templatePosition: 0 })]);
  const fixture = backup({ workouts: [basicWorkout], sessions: [basicSession] });

  assert.deepEqual((await importBackup(db, readBackup(fixture))).added, {
    workouts: 0, sessions: 0, exercises: 0, bodyWeights: 0, muscleSoreness: 0,
  });
  const [exercise] = await getWorkoutExercises(db, local.id);
  assert.equal(exercise.doubleWeight, true);
  assert.equal(exercise.recommendedReps, 'Local 8–10');
});

test('bad references are rejected before writes and a late SQLite failure rolls the entire import back', async (t) => {
  const db = await createDatabase(t);
  await saveBodyWeight(db, day, 80);
  const invalidCases = [
    [backup({ workouts: [basicWorkout, basicWorkout] }), /IDs must be unique/],
    [backup({ workouts: [{ ...basicWorkout, forkedFromWorkoutId: 99 }] }), /fork references/],
    [backup({ workouts: [{ ...basicWorkout, forkedFromWorkoutId: basicWorkout.id }] }), /cannot form a cycle/],
    [backup({ workouts: [basicWorkout], sessions: [{ ...basicSession, workoutId: 99 }] }), /workoutId: expected a workout/],
    [backup({ workouts: [basicWorkout], sessions: [{ ...basicSession, exercises: [{ name: row, templatePosition: 0, sets: [] }] }] }), /templatePosition: expected a matching/],
  ];
  for (const [fixture, expected] of invalidCases) await assert.rejects(importBackup(db, readBackup(fixture)), expected);

  // Inject a late failure after the new template, session, and first day are written.
  await db.execAsync(`CREATE TRIGGER reject_test_day BEFORE INSERT ON body_weights WHEN NEW.day = '2026-03-03'
    BEGIN SELECT RAISE(ABORT, 'fixture write failure'); END;`);
  const fixture = backup({ workouts: [basicWorkout], sessions: [basicSession], bodyWeights: [
    { day: '2026-03-02', weight: 81 }, { day: '2026-03-03', weight: 82 },
  ] });
  await assert.rejects(importBackup(db, readBackup(fixture)), /fixture write failure/);
  assert.deepEqual(await getWorkouts(db), []);
  assert.deepEqual(await getSessions(db), []);
  assert.deepEqual(await getSavedExercises(db), []);
  assert.deepEqual(await getBodyWeights(db), [{ day, weight: 80 }]);
});

test('export reads one SQLite snapshot even if a separate connection writes after the first workout is streamed', async (t) => {
  const db = await createDatabase(t);
  await createWorkout(db, 'Snapshot workout', [bench]);
  await saveBodyWeight(db, day, 80);
  let text = '';
  let wrote = false;
  await exportBackup(db, async (chunk) => {
    text += chunk;
    if (!wrote && chunk.includes('Snapshot workout')) {
      wrote = true;
      await saveBodyWeight(db, day, 82);
    }
  });
  assert.equal(wrote, true);
  assert.deepEqual(JSON.parse(text).bodyWeights, [{ day, weight: 80 }]);
  assert.deepEqual(await getBodyWeights(db), [{ day, weight: 82 }]);
});

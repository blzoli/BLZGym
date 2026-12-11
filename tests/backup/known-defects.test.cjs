// Keep the confirmed backup bugs reproducible. Only their precise current
// outcomes are marked TODO. A fix or a different error makes the test fail.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { importBackup } = require('@/backup-storage');
const { getSessions, saveSession } = require('@/database');
const { bench, createDatabase, createWorkout, loggedExercise } = require('../support/fixtures.cjs');
const { backup, exportJson, readBackup } = require('../support/backup-fixtures.cjs');

const timestamp = '2026-03-01T12:00:00.000Z';

test('backup import should keep sessions linked to different rows of a repeated exercise', async (t) => {
  const db = await createDatabase(t);
  const fixture = backup({
    workouts: [{ id: 1, name: 'Repeated press', exercises: [bench, bench] }],
    sessions: [0, 1].map((templatePosition) => ({
      workoutId: 1, name: 'Repeated press', startedAt: timestamp,
      exercises: [loggedExercise(bench, [{ reps: 8, weight: 20 }], { templatePosition })],
    })),
  });
  const { added, counts } = await importBackup(db, readBackup(fixture));
  const positions = (await getSessions(db)).map(({ exercises }) => exercises[0].templatePosition).sort();
  assert.equal(counts.sessions, 2);
  // Expected both template links. Observed one imported session linked to the first row.
  if (added.sessions === 1 && positions.length === 1 && positions[0] === 0) {
    t.todo('Confirmed defect: import drops the session linked to template position 1');
    return;
  }
  assert.deepEqual({ added: added.sessions, positions }, { added: 2, positions: [0, 1] });
  assert.fail('Unexpected pass: remove the known backup deduplication marker');
});

test('a set weight accepted into a completed session should not make its exported backup unrestorable', async (t) => {
  const source = await createDatabase(t);
  const destination = await createDatabase(t);
  const workout = await createWorkout(source, 'Out-of-range load', [bench]);
  const load = Number.MAX_SAFE_INTEGER + 1;
  await saveSession(source, workout, timestamp, [loggedExercise(bench, [{ reps: 1, weight: load }])]);
  const fixture = await exportJson(source);
  assert.equal(fixture.sessions[0].exercises[0].sets[0].weight, load);

  try {
    await importBackup(destination, readBackup(fixture));
  } catch (error) {
    // Expected a restorable export. Observed the backup importer rejecting the saved load.
    assert.equal(error.message, 'Backup.sessions[0].exercises[0].sets[0].weight: number is outside the supported range');
    assert.deepEqual(await getSessions(destination), []);
    t.todo('Confirmed defect: session entry and backup import use different weight limits');
    return;
  }
  assert.equal((await getSessions(destination))[0].exercises[0].sets[0].weight, load);
  assert.fail('Unexpected pass: remove the known weight-limit marker');
});

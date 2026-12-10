import type { SQLiteDatabase } from 'expo-sqlite';

import { backupFormat, readBackupRecords, validateSessionReference, validateWorkoutReferences, type BackupSession, type BackupWorkout } from '@/backup-format';
import { getBodyWeights, getMuscleSoreness, getWorkoutExercises, getWorkouts, insertMuscleSorenessIfMissing, insertSessionExercises, insertWorkout, readSavedExercises, readSessions, setWorkoutActive, withDatabaseTransaction } from '@/database';

type LocalWorkout = {
  backup: BackupWorkout;
  templatePositions: number[];
};

async function* readWorkouts(db: SQLiteDatabase): AsyncGenerator<LocalWorkout> {
  for (const { id, name, active, color, forkedFromWorkoutId } of await getWorkouts(db)) {
    const template = await getWorkoutExercises(db, id);
    yield {
      templatePositions: template.map(({ templatePosition }) => templatePosition),
      backup: {
        id, name, active: Boolean(active), color, forkedFromWorkoutId,
        exercises: template.map(({ name }) => name),
        doubleWeightPositions: template.flatMap(({ doubleWeight }, position) => doubleWeight ? [position] : []),
        recommendations: template.map(({ recommendedSets, recommendedReps, setupInstructions }) =>
          recommendedSets || recommendedReps || setupInstructions ? { recommendedSets, recommendedReps, setupInstructions } : null),
      },
    };
  }
}

export async function exportBackup(db: SQLiteDatabase, append: (text: string) => Promise<void>) {
  async function writeArray(key: string, records: AsyncIterable<unknown> | Iterable<unknown>) {
    await append(`,\n"${key}":[`);
    let separator = '\n';
    for await (const record of records) {
      await append(separator + JSON.stringify(record));
      separator = ',\n';
    }
    await append('\n]');
  }
  async function* readBackupWorkouts(txn: SQLiteDatabase) {
    for await (const { backup } of readWorkouts(txn)) yield backup;
  }

  async function* readBackupSessions(txn: SQLiteDatabase) {
    for await (const { workoutId, name, startedAt, satisfaction, exercises } of readSessions(txn, { useDisplayPositions: true })) {
      yield { workoutId, name, startedAt, satisfaction, exercises };
    }
  }
  await withDatabaseTransaction(db, async (txn) => {
    await append(`{"format":"${backupFormat}","version":1`);
    await writeArray('workouts', readBackupWorkouts(txn));
    await writeArray('sessions', readBackupSessions(txn));
    await writeArray('exercises', readSavedExercises(txn));
    await writeArray('bodyWeights', await getBodyWeights(txn));
    await writeArray('muscleSoreness', await getMuscleSoreness(txn));
    await append('\n}\n');
  }, false);
}

function workoutKey({ name, exercises, doubleWeightPositions = [] }: Pick<BackupWorkout, 'name' | 'exercises' | 'doubleWeightPositions'>) {
  return JSON.stringify([name, exercises, doubleWeightPositions]);
}

function exerciseOrderKey({ name, exercises }: BackupWorkout) {
  return JSON.stringify([name, exercises]);
}

function sessionKey({ workoutId, name, startedAt, satisfaction, exercises }: BackupSession) {
  return JSON.stringify([
    workoutId, name, new Date(startedAt).toISOString(), satisfaction,
    exercises.map(({ name, comment, sets, doubleWeight }) => [
      name, comment, doubleWeight ?? false, sets.map(({ reps, weight, form }) => [reps, weight, form ?? null]),
    ]),
  ]);
}

export async function importBackup(db: SQLiteDatabase, read: () => AsyncIterable<string>) {
  const workouts = new Map<number, BackupWorkout>();
  const counts = { workouts: 0, sessions: 0, exercises: 0, bodyWeights: 0, muscleSoreness: 0 };
  const added = { ...counts };
  let templateSize = 0;
  for await (const { section, value } of readBackupRecords(read())) {
    counts[section]++;
    if (section !== 'workouts') continue;
    if (workouts.has(value.id)) throw new Error('Workout IDs must be unique within the backup.');
    templateSize += JSON.stringify(value).length;
    if (templateSize > 16 * 1024 * 1024) throw new Error('The workout templates exceed the 16 MiB text limit.');
    workouts.set(value.id, value);
  }
  validateWorkoutReferences(workouts);

  await withDatabaseTransaction(db, async (txn) => {
    const existing = new Map<string, number[]>();
    const localWorkouts = new Map<number, LocalWorkout>();
    const incomingKeys = new Set([...workouts.values()].map(workoutKey));
    const editedCandidates = new Set<number>();
    for await (const local of readWorkouts(txn)) {
      const workout = local.backup;
      localWorkouts.set(workout.id, local);
      const key = workoutKey(workout);
      const matches = existing.get(key) ?? [];
      matches.push(workout.id);
      existing.set(key, matches);
      if (!incomingKeys.has(key)) editedCandidates.add(workout.id);
    }

    // Validate all cross-record references before writes. An edited template
    // can match a local template only through a session at the same timestamp.
    const overlaps = new Map<number, Set<number>>();
    for await (const item of readBackupRecords(read())) {
      if (item.section !== 'sessions') continue;
      const session = item.value;
      validateSessionReference(session, item.path, workouts);
      if (session.workoutId === null || !editedCandidates.size) continue;
      const incoming = workouts.get(session.workoutId)!;
      if (existing.has(workoutKey(incoming))) continue;
      const order = exerciseOrderKey(incoming);
      for await (const local of readSessions(txn, { startedAt: session.startedAt })) {
        if (local.workoutId === null || !editedCandidates.has(local.workoutId)) continue;
        if (order !== exerciseOrderKey(localWorkouts.get(local.workoutId)!.backup)) continue;
        if (sessionKey(local) !== sessionKey(resolveImportedSession(session, local.workoutId))) continue;
        const matches = overlaps.get(incoming.id) ?? new Set<number>();
        matches.add(local.workoutId);
        overlaps.set(incoming.id, matches);
      }
    }

    // File IDs are references within this backup. They are never used as local primary keys.
    const mapped = new Map<number, number>();
    const claimed = new Set<number>();
    const matchedCounts = new Map<string, number>();
    const newWorkouts: BackupWorkout[] = [];
    for (const workout of workouts.values()) {
      const key = workoutKey(workout);
      const matches = existing.get(key);
      const position = matchedCounts.get(key) ?? 0;
      const candidates = [...(overlaps.get(workout.id) ?? [])].filter((id) => !claimed.has(id));
      const match = matches?.[position] ?? matches?.[0] ?? (candidates.length === 1 ? candidates[0] : undefined);
      matchedCounts.set(key, position + 1);
      const positions = new Set(workout.doubleWeightPositions);
      const template = workout.exercises.map((name, position) => ({
        ...workout.recommendations?.[position], name, doubleWeight: positions.has(position),
      }));
      const id = match ?? await insertWorkout(txn, workout.name, template, workout.color, null);
      mapped.set(workout.id, id);
      claimed.add(id);
      if (match === undefined) newWorkouts.push(workout);
    }
    for (const workout of newWorkouts) {
      const id = mapped.get(workout.id)!;
      localWorkouts.set(id, { backup: workout, templatePositions: workout.exercises.map((_, index) => index) });
      if (workout.forkedFromWorkoutId !== null) {
        await txn.runAsync('UPDATE workouts SET forked_from_workout_id = ? WHERE id = ?', mapped.get(workout.forkedFromWorkoutId)!, id);
      }
      if (workout.active) await setWorkoutActive(txn, id, true);
      const key = workoutKey(workout);
      if (!existing.has(key)) existing.set(key, [id]);
    }
    added.workouts = newWorkouts.length;

    function matchingWorkout(session: BackupSession) {
      return existing.get(workoutKey({
        name: session.name,
        exercises: session.exercises.map(({ name }) => name),
        doubleWeightPositions: session.exercises.flatMap(({ doubleWeight }, position) => doubleWeight ? [position] : []),
      }))?.[0] ?? null;
    }

    function resolveImportedSession(session: BackupSession, workoutId: number | null): BackupSession {
      const local = workoutId === null ? undefined : localWorkouts.get(workoutId);
      const template = local?.backup;
      return {
        ...session, workoutId,
        exercises: session.exercises.map((exercise, position) => {
          const candidate = exercise.templatePosition === undefined ? position : exercise.templatePosition;
          if (candidate === null || !local || template?.exercises[candidate] !== exercise.name) {
            return { ...exercise, templatePosition: null };
          }
          return {
            ...exercise, templatePosition: local.templatePositions[candidate],
            doubleWeight: template.doubleWeightPositions?.includes(candidate) ?? false,
          };
        }),
      };
    }

    async function addSession(session: BackupSession) {
      const workoutId = session.workoutId === null ? matchingWorkout(session) : mapped.get(session.workoutId)!;
      const normalized = resolveImportedSession(session, workoutId);
      const key = sessionKey(normalized);
      for await (const local of readSessions(txn, { startedAt: session.startedAt })) {
        // SQLite already resolves local flags against their stable template positions.
        if (key === sessionKey({ ...local, workoutId: local.workoutId ?? matchingWorkout(local) })) return;
      }
      const { lastInsertRowId } = await txn.runAsync(
        'INSERT INTO sessions (workout_id, name, started_at, satisfaction) VALUES (?, ?, ?, ?)',
        workoutId, session.name, session.startedAt, session.satisfaction,
      );
      await insertSessionExercises(txn, lastInsertRowId, normalized.exercises);
      added.sessions++;
    }

    for await (const item of readBackupRecords(read())) {
      if (item.section === 'sessions') {
        await addSession(item.value);
      } else if (item.section === 'exercises') {
        const { name, ...details } = item.value;
        const exercise = await txn.runAsync('INSERT INTO exercises (name) VALUES (?) ON CONFLICT(name) DO NOTHING', name);
        const metadata = Object.keys(details).length > 0 && await txn.runAsync(`
          INSERT INTO custom_exercise_details (exercise_id, details)
          SELECT id, ? FROM exercises WHERE name = ?
          ON CONFLICT(exercise_id) DO UPDATE SET details = json_insert(custom_exercise_details.details, '$.nickname', json_extract(excluded.details, '$.nickname'))
          WHERE json_type(custom_exercise_details.details, '$.nickname') IS NULL
            AND json_type(excluded.details, '$.nickname') = 'text'
        `, JSON.stringify(details), name);
        if (exercise.changes || (metadata && metadata.changes)) added.exercises++;
      } else if (item.section === 'bodyWeights') {
        const { day, weight } = item.value;
        const result = await txn.runAsync(
          'INSERT INTO body_weights (day, weight) VALUES (?, ?) ON CONFLICT(day) DO NOTHING', day, weight,
        );
        added.bodyWeights += result.changes;
      } else if (item.section === 'muscleSoreness') {
        const { changes } = await insertMuscleSorenessIfMissing(txn, item.value);
        added.muscleSoreness += changes;
      }
    }
  });
  return { added, counts };
}

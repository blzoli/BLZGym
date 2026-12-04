import type { SQLiteDatabase } from 'expo-sqlite';

import { backupFormat, type Backup, type BackupSession, type BackupWorkout } from '@/backup-format';
import { getBodyWeights, getSavedExercises, getSessions, getWorkoutExercises, getWorkouts, insertSessionExercises, insertWorkout, setWorkoutActive } from '@/database';

async function loadWorkouts(db: SQLiteDatabase): Promise<BackupWorkout[]> {
  const workouts = await getWorkouts(db);
  return Promise.all(workouts.map(async ({ id, name, active, color, forkedFromWorkoutId }) => {
    const template = await getWorkoutExercises(db, id);
    return {
      id, name, active: Boolean(active), color, forkedFromWorkoutId,
      exercises: template.map(({ name }) => name),
      doubleWeightPositions: template.flatMap(({ doubleWeight }, position) => doubleWeight ? [position] : []),
      recommendations: template.map(({ recommendedSets, recommendedReps }) =>
        recommendedSets || recommendedReps ? { recommendedSets, recommendedReps } : null),
    };
  }));
}

export async function exportBackup(db: SQLiteDatabase) {
  let backup!: Backup;
  await db.withExclusiveTransactionAsync(async (txn) => {
    const [workouts, history, exercises, bodyWeights] = await Promise.all([
      loadWorkouts(txn), getSessions(txn), getSavedExercises(txn), getBodyWeights(txn),
    ]);
    const sessions = history.map(({ workoutId, name, startedAt, satisfaction, exercises }) => ({
      workoutId, name, startedAt, satisfaction, exercises,
    }));
    backup = { format: backupFormat, version: 1, workouts, sessions, exercises, bodyWeights };
  });
  return backup;
}

function workoutKey({ name, exercises, doubleWeightPositions = [] }: Pick<BackupWorkout, 'name' | 'exercises' | 'doubleWeightPositions'>) {
  return JSON.stringify([name, exercises, doubleWeightPositions]);
}

function sessionKey({ workoutId, name, startedAt, satisfaction, exercises }: BackupSession) {
  return JSON.stringify([
    workoutId, name, new Date(startedAt).toISOString(), satisfaction,
    exercises.map(({ name, comment, sets, doubleWeight }) => [
      name, comment, doubleWeight ?? false, sets.map(({ reps, weight, form }) => [reps, weight, form ?? null]),
    ]),
  ]);
}

export async function importBackup(db: SQLiteDatabase, backup: Backup) {
  const added = { workouts: 0, sessions: 0, exercises: 0, bodyWeights: 0 };
  await db.withExclusiveTransactionAsync(async (txn) => {
    const existing = new Map<string, number[]>();
    for (const workout of await loadWorkouts(txn)) {
      const key = workoutKey(workout);
      const matches = existing.get(key) ?? [];
      matches.push(workout.id);
      existing.set(key, matches);
    }

    // File IDs are references within this backup. They are never used as local primary keys.
    const mapped = new Map<number, number>();
    const matchedCounts = new Map<string, number>();
    const newWorkouts: BackupWorkout[] = [];
    for (const workout of backup.workouts) {
      const key = workoutKey(workout);
      const matches = existing.get(key);
      const position = matchedCounts.get(key) ?? 0;
      const match = matches?.[position] ?? matches?.[0];
      matchedCounts.set(key, position + 1);
      const positions = new Set(workout.doubleWeightPositions);
      const template = workout.exercises.map((name, position) => ({
        ...workout.recommendations?.[position], name, doubleWeight: positions.has(position),
      }));
      const id = match ?? await insertWorkout(txn, workout.name, template, workout.color, null);
      mapped.set(workout.id, id);
      if (match === undefined) newWorkouts.push(workout);
    }
    for (const workout of newWorkouts) {
      const id = mapped.get(workout.id)!;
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

    const seen = new Set((await getSessions(txn)).map((session) => sessionKey({
      ...session, workoutId: session.workoutId ?? matchingWorkout(session),
    })));
    for (const session of backup.sessions) {
      const workoutId = session.workoutId === null ? matchingWorkout(session) : mapped.get(session.workoutId)!;
      const key = sessionKey({ ...session, workoutId });
      if (seen.has(key)) continue;
      const { lastInsertRowId } = await txn.runAsync(
        'INSERT INTO sessions (workout_id, name, started_at, satisfaction) VALUES (?, ?, ?, ?)',
        workoutId, session.name, session.startedAt, session.satisfaction,
      );
      await insertSessionExercises(txn, lastInsertRowId, session.exercises);
      seen.add(key);
      added.sessions++;
    }

    for (const { name, ...details } of backup.exercises) {
      const exercise = await txn.runAsync('INSERT INTO exercises (name) VALUES (?) ON CONFLICT(name) DO NOTHING', name);
      const metadata = Object.keys(details).length > 0 && await txn.runAsync(`
        INSERT INTO custom_exercise_details (exercise_id, details)
        SELECT id, ? FROM exercises WHERE name = ?
        ON CONFLICT(exercise_id) DO NOTHING
      `, JSON.stringify(details), name);
      if (exercise.changes || (metadata && metadata.changes)) added.exercises++;
    }
    for (const { day, weight } of backup.bodyWeights) {
      const result = await txn.runAsync(
        'INSERT INTO body_weights (day, weight) VALUES (?, ?) ON CONFLICT(day) DO NOTHING', day, weight,
      );
      added.bodyWeights += result.changes;
    }
  });
  return added;
}

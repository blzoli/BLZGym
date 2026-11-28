import type { SQLiteDatabase } from 'expo-sqlite';

// Workouts are reusable templates. Sessions store their own snapshots of names and sets.
export type Workout = { id: number; name: string };
export type SplitWorkout = Workout & { active: number; color: string | null };
export type ExerciseDetails = {
  target?: string;
  equipment?: string;
  bodyPart?: string;
  muscleGroups?: string[];
  secondaryMuscles?: string[];
  steps?: string[];
};
export type SavedExercise = ExerciseDetails & { name: string };
export type SessionSet = { reps: number; weight: number | null };
export type SessionExercise = { name: string; comment: string; sets: SessionSet[] };
export type Session = {
  id: number;
  workoutId: number | null;
  name: string;
  startedAt: string;
  exercises: SessionExercise[];
};

export async function initializeDatabase(db: SQLiteDatabase) {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  await db.execAsync(`
    BEGIN;
    CREATE TABLE IF NOT EXISTS workouts (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, color TEXT
    );
    CREATE TABLE IF NOT EXISTS active_workouts (
      workout_id INTEGER PRIMARY KEY REFERENCES workouts(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS exercises (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE
    );
    CREATE TABLE IF NOT EXISTS custom_exercise_details (
      exercise_id INTEGER PRIMARY KEY REFERENCES exercises(id) ON DELETE CASCADE,
      details TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS workout_exercises (
      workout_id INTEGER NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      exercise_id INTEGER NOT NULL REFERENCES exercises(id),
      PRIMARY KEY (workout_id, position)
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY,
      workout_id INTEGER REFERENCES workouts(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      started_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS session_exercises (
      id INTEGER PRIMARY KEY,
      session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      name TEXT NOT NULL,
      comment TEXT,
      UNIQUE (session_id, position)
    );
    CREATE TABLE IF NOT EXISTS session_sets (
      session_exercise_id INTEGER NOT NULL REFERENCES session_exercises(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      reps INTEGER NOT NULL CHECK (reps >= 0),
      weight REAL CHECK (weight >= 0),
      PRIMARY KEY (session_exercise_id, position)
    );
    COMMIT;
  `);
  // Existing databases predate weight tracking. A nullable column preserves old rep logs.
  const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(session_sets)');
  if (!columns.some(({ name }) => name === 'weight')) {
    await db.execAsync('ALTER TABLE session_sets ADD COLUMN weight REAL CHECK (weight >= 0)');
  }
  const workoutColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(workouts)');
  if (!workoutColumns.some(({ name }) => name === 'color')) {
    await db.execAsync('ALTER TABLE workouts ADD COLUMN color TEXT');
  }
}

export async function saveWorkout(db: SQLiteDatabase, name: string, exercises: string[], color: string | null = null) {
  // Save the template and its ordered exercises together.
  await db.withExclusiveTransactionAsync(async (txn) => {
    const workout = await txn.runAsync('INSERT INTO workouts (name, color) VALUES (?, ?)', name, color);
    for (const [position, exercise] of exercises.entries()) {
      await txn.runAsync('INSERT INTO exercises (name) VALUES (?) ON CONFLICT(name) DO NOTHING', exercise);
      await txn.runAsync(
        'INSERT INTO workout_exercises SELECT ?, ?, id FROM exercises WHERE name = ?',
        workout.lastInsertRowId, position, exercise,
      );
    }
  });
}

export function getWorkouts(db: SQLiteDatabase) {
  return db.getAllAsync<SplitWorkout>(`
    SELECT w.id, w.name, w.color, a.workout_id IS NOT NULL AS active
    FROM workouts w LEFT JOIN active_workouts a ON a.workout_id = w.id
    ORDER BY active DESC, w.name COLLATE NOCASE, w.id
  `);
}

export async function setWorkoutColor(db: SQLiteDatabase, id: number, color: string) {
  await db.runAsync('UPDATE workouts SET color = ? WHERE id = ?', color, id);
}

export async function setWorkoutActive(db: SQLiteDatabase, id: number, active: boolean) {
  await db.runAsync(active
    ? 'INSERT INTO active_workouts (workout_id) VALUES (?) ON CONFLICT(workout_id) DO NOTHING'
    : 'DELETE FROM active_workouts WHERE workout_id = ?', id);
}

export async function getSavedExercises(db: SQLiteDatabase): Promise<SavedExercise[]> {
  // Exercises from older versions still appear even without a details row.
  const rows = await db.getAllAsync<{ name: string; details: string | null }>(`
    SELECT e.name, d.details FROM exercises e
    LEFT JOIN custom_exercise_details d ON d.exercise_id = e.id
    ORDER BY e.name COLLATE NOCASE, e.id
  `);
  return rows.map(({ name, details }) => ({ ...(details ? JSON.parse(details) as ExerciseDetails : {}), name }));
}

export async function saveCustomExercise(
  db: SQLiteDatabase,
  { name, ...details }: SavedExercise,
  { createOnly = false } = {},
) {
  const providedDetails = Object.fromEntries(Object.entries(details).filter(([, value]) => value !== undefined));
  let savedName: string | null = null;
  await db.withExclusiveTransactionAsync(async (txn) => {
    const existing = await txn.getFirstAsync<{ id: number; name: string; details: string | null }>(`
      SELECT e.id, e.name, d.details FROM exercises e
      LEFT JOIN custom_exercise_details d ON d.exercise_id = e.id
      WHERE e.name = ? COLLATE NOCASE ORDER BY e.name = ? DESC, e.id LIMIT 1
    `, name, name);
    if (createOnly && existing) return;
    // Keep the original name used by existing workout and session records.
    savedName = existing?.name ?? name;
    const id = existing?.id ?? (await txn.runAsync('INSERT INTO exercises (name) VALUES (?)', name)).lastInsertRowId;
    const previous = existing?.details ? JSON.parse(existing.details) as ExerciseDetails : {};
    await txn.runAsync(`
      INSERT INTO custom_exercise_details (exercise_id, details) VALUES (?, ?)
      ON CONFLICT(exercise_id) DO UPDATE SET details = excluded.details
    `, id, JSON.stringify({ ...previous, ...providedDetails }));
  });
  return savedName;
}

export async function getWorkoutExercises(db: SQLiteDatabase, workoutId: number) {
  const rows = await db.getAllAsync<{ name: string }>(`
    SELECT exercises.name FROM workout_exercises
    JOIN exercises ON exercises.id = workout_exercises.exercise_id
    WHERE workout_id = ? ORDER BY position
  `, workoutId);
  return rows.map(({ name }) => name);
}

export async function saveSession(
  db: SQLiteDatabase, workout: Workout, startedAt: string, exercises: SessionExercise[],
) {
  // A failed write rolls back the session, its exercise comments, and all its sets.
  await db.withExclusiveTransactionAsync(async (txn) => {
    const session = await txn.runAsync(
      'INSERT INTO sessions (workout_id, name, started_at) VALUES (?, ?, ?)',
      workout.id, workout.name, startedAt,
    );
    for (const [position, exercise] of exercises.entries()) {
      const result = await txn.runAsync(
        'INSERT INTO session_exercises (session_id, position, name, comment) VALUES (?, ?, ?, ?)',
        session.lastInsertRowId, position, exercise.name, exercise.comment.trim() || null,
      );
      for (const [setPosition, { reps, weight }] of exercise.sets.entries()) {
        await txn.runAsync(
          'INSERT INTO session_sets (session_exercise_id, position, reps, weight) VALUES (?, ?, ?, ?)',
          result.lastInsertRowId, setPosition, reps, weight,
        );
      }
    }
  });
}

export async function getSessions(db: SQLiteDatabase): Promise<Session[]> {
  // The left join keeps comment-only and skipped exercises in the history.
  const rows = await db.getAllAsync<{
    id: number; workoutId: number | null; name: string; startedAt: string; exerciseId: number;
    exerciseName: string; comment: string | null; reps: number | null; weight: number | null;
  }>(`
    SELECT s.id, s.workout_id AS workoutId, s.name, s.started_at AS startedAt, e.id AS exerciseId,
           e.name AS exerciseName, e.comment, t.reps, t.weight
    FROM sessions s
    JOIN session_exercises e ON e.session_id = s.id
    LEFT JOIN session_sets t ON t.session_exercise_id = e.id
    ORDER BY s.started_at DESC, s.id DESC, e.position, t.position
  `);
  // Fold the joined rows into sessions without changing the SQL sort order.
  const sessions = new Map<number, Session>();
  const exercises = new Map<number, SessionExercise>();
  for (const row of rows) {
    let session = sessions.get(row.id);
    if (!session) {
      session = { id: row.id, workoutId: row.workoutId, name: row.name, startedAt: row.startedAt, exercises: [] };
      sessions.set(row.id, session);
    }
    let exercise = exercises.get(row.exerciseId);
    if (!exercise) {
      exercise = { name: row.exerciseName, comment: row.comment ?? '', sets: [] };
      exercises.set(row.exerciseId, exercise);
      session.exercises.push(exercise);
    }
    if (row.reps !== null) exercise.sets.push({ reps: row.reps, weight: row.weight });
  }
  return [...sessions.values()];
}

import type { SQLiteDatabase } from 'expo-sqlite';

import type { WeightUnit } from '@/weight-units';

// Workouts are reusable templates. Sessions store their own snapshots of names and sets.
export type Workout = { id: number; name: string };
export type SplitWorkout = Workout & { active: number; color: string | null; forkedFromName: string | null; forkedFromWorkoutId: number | null };
export type ExerciseDetails = {
  nickname?: string;
  target?: string;
  equipment?: string;
  bodyPart?: string;
  muscleGroups?: string[];
  secondaryMuscles?: string[];
  steps?: string[];
};
export type SavedExercise = ExerciseDetails & { name: string };
export type FormRating = 1 | 2 | 3 | 4 | 5;
export type WorkoutRecommendations = { recommendedSets?: string; recommendedReps?: string; setupInstructions?: string };
export type WorkoutExercise = { name: string; doubleWeight: boolean } & WorkoutRecommendations;
export type SessionSet = { reps: number; weight: number | null; form?: FormRating | null };
export type SessionExercise = { name: string; comment: string; doubleWeight?: boolean; templatePosition?: number | null; sets: SessionSet[] };
export type Session = {
  id: number;
  workoutId: number | null;
  forkedFromWorkoutId: number | null;
  name: string;
  startedAt: string;
  satisfaction: number | null;
  bodyWeight: number | null;
  bodyWeightDay: string | null;
  exercises: SessionExercise[];
};
export type BodyWeight = { day: string; weight: number };
export type ProgressPhoto = { id: number; day: string; uri: string };
export type SorenessLevel = 1 | 2 | 3;
export type MuscleSoreness = { day: string; muscle: string; level: SorenessLevel };
export type BodyDiagram = 'male' | 'female';
export type LoggedExercise = { name: string; startedAt: string };
export type DraftExerciseInput = WorkoutRecommendations & {
  templatePosition?: number | null;
  name: string;
  comment: string;
  doubleWeight?: boolean;
  // Numeric weights are kilograms. Strings retain legacy or unfinished editor input.
  sets: { reps: string; weight: number | string | null; form?: FormRating | null }[];
};
type DiscardedInput = {
  workoutId: number;
  startedAt: string;
  satisfaction: number | null;
  exercises: DraftExerciseInput[];
};
export type DiscardedSession = DiscardedInput & {
  id: number;
  workoutName: string;
  forkedFromName: string | null;
  discardedAt: string;
};

export async function initializeDatabase(db: SQLiteDatabase) {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  await db.execAsync(`
    BEGIN;
    CREATE TABLE IF NOT EXISTS workouts (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, color TEXT,
      forked_from_workout_id INTEGER REFERENCES workouts(id) ON DELETE SET NULL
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
      double_weight INTEGER NOT NULL DEFAULT 0 CHECK (double_weight IN (0, 1)),
      recommended_sets TEXT,
      recommended_reps TEXT,
      setup_instructions TEXT,
      PRIMARY KEY (workout_id, position)
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY,
      workout_id INTEGER REFERENCES workouts(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      started_at TEXT NOT NULL,
      satisfaction INTEGER CHECK (satisfaction BETWEEN 1 AND 10)
    );
    CREATE TABLE IF NOT EXISTS body_weights (
      day TEXT PRIMARY KEY NOT NULL,
      weight REAL NOT NULL CHECK (weight > 0)
    );
    CREATE TABLE IF NOT EXISTS progress_photos (
      id INTEGER PRIMARY KEY,
      day TEXT NOT NULL,
      uri TEXT NOT NULL,
      UNIQUE (day, uri)
    );
    CREATE TABLE IF NOT EXISTS muscle_soreness (
      day TEXT NOT NULL,
      muscle TEXT NOT NULL,
      level INTEGER NOT NULL DEFAULT 1 CHECK (level BETWEEN 1 AND 3),
      PRIMARY KEY (day, muscle)
    );
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS discarded_sessions (
      id INTEGER PRIMARY KEY,
      workout_id INTEGER NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
      started_at TEXT NOT NULL,
      discarded_at TEXT NOT NULL,
      draft TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS session_exercises (
      id INTEGER PRIMARY KEY,
      session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      name TEXT NOT NULL,
      comment TEXT,
      double_weight INTEGER NOT NULL DEFAULT 0 CHECK (double_weight IN (0, 1)),
      template_position INTEGER CHECK (template_position >= 0),
      UNIQUE (session_id, position)
    );
    CREATE TABLE IF NOT EXISTS session_sets (
      session_exercise_id INTEGER NOT NULL REFERENCES session_exercises(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      reps INTEGER NOT NULL CHECK (reps >= 0),
      weight REAL CHECK (weight >= 0),
      form INTEGER CHECK (form BETWEEN 1 AND 5),
      PRIMARY KEY (session_exercise_id, position)
    );
    COMMIT;
  `);
  // Previously marked muscles keep their dates and start at mild.
  const sorenessColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(muscle_soreness)');
  if (!sorenessColumns.some(({ name }) => name === 'level')) {
    await db.execAsync('ALTER TABLE muscle_soreness ADD COLUMN level INTEGER NOT NULL DEFAULT 1 CHECK (level BETWEEN 1 AND 3)');
  }
  // A nullable weight column preserves old rep logs.
  const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(session_sets)');
  if (!columns.some(({ name }) => name === 'weight')) {
    await db.execAsync('ALTER TABLE session_sets ADD COLUMN weight REAL CHECK (weight >= 0)');
  }
  if (!columns.some(({ name }) => name === 'form')) {
    await db.execAsync('ALTER TABLE session_sets ADD COLUMN form INTEGER CHECK (form BETWEEN 1 AND 5)');
  }
  for (const table of ['workout_exercises', 'session_exercises']) {
    const columns = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
    if (!columns.some(({ name }) => name === 'double_weight')) {
      await db.execAsync(`ALTER TABLE ${table} ADD COLUMN double_weight INTEGER NOT NULL DEFAULT 0 CHECK (double_weight IN (0, 1))`);
    }
  }
  const templateColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(workout_exercises)');
  if (!templateColumns.some(({ name }) => name === 'recommended_sets')) {
    await db.execAsync('ALTER TABLE workout_exercises ADD COLUMN recommended_sets TEXT');
  }
  if (!templateColumns.some(({ name }) => name === 'recommended_reps')) {
    await db.execAsync('ALTER TABLE workout_exercises ADD COLUMN recommended_reps TEXT');
  }
  if (!templateColumns.some(({ name }) => name === 'setup_instructions')) {
    await db.execAsync('ALTER TABLE workout_exercises ADD COLUMN setup_instructions TEXT');
  }
  const sessionExerciseColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(session_exercises)');
  if (!sessionExerciseColumns.some(({ name }) => name === 'template_position')) {
    await db.withExclusiveTransactionAsync(async (txn) => {
      await txn.execAsync(`
        ALTER TABLE session_exercises ADD COLUMN template_position INTEGER CHECK (template_position >= 0);
        UPDATE session_exercises AS logged SET template_position = position
        WHERE EXISTS (
          SELECT 1 FROM sessions s
          JOIN workout_exercises we ON we.workout_id = s.workout_id AND we.position = logged.position
          JOIN exercises e ON e.id = we.exercise_id AND e.name = logged.name
          WHERE s.id = logged.session_id
        );
      `);
    });
  }
  const workoutColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(workouts)');
  if (!workoutColumns.some(({ name }) => name === 'color')) {
    await db.execAsync('ALTER TABLE workouts ADD COLUMN color TEXT');
  }
  if (!workoutColumns.some(({ name }) => name === 'forked_from_workout_id')) {
    await db.execAsync('ALTER TABLE workouts ADD COLUMN forked_from_workout_id INTEGER REFERENCES workouts(id) ON DELETE SET NULL');
  }
  const sessionColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(sessions)');
  if (!sessionColumns.some(({ name }) => name === 'satisfaction')) {
    await db.execAsync('ALTER TABLE sessions ADD COLUMN satisfaction INTEGER CHECK (satisfaction BETWEEN 1 AND 10)');
  }
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  await db.runAsync('DELETE FROM discarded_sessions WHERE discarded_at < ?', cutoff);
  if (__DEV__) await seedDemoBodyWeights(db);
}

async function seedDemoBodyWeights(db: SQLiteDatabase) {
  // Anchor the sample series to the demo workouts so their details can show it.
  // The insert is atomic and only runs when no bodyweight history exists.
  await db.execAsync(`
    WITH anchor(day) AS (
      SELECT date(MAX(started_at), 'localtime')
      FROM sessions WHERE name LIKE 'Demo%'
    ),
    samples(offset, weight) AS (
      VALUES ('-42 days', 82.4), ('-35 days', 82.1), ('-28 days', 81.9),
             ('-21 days', 82.2), ('-14 days', 81.6), ('-7 days', 81.4), ('0 days', 81.2)
    )
    INSERT INTO body_weights (day, weight)
    SELECT date(anchor.day, samples.offset), samples.weight FROM anchor CROSS JOIN samples
    WHERE anchor.day IS NOT NULL AND NOT EXISTS (SELECT 1 FROM body_weights)
  `);
}

export async function saveWorkout(
  db: SQLiteDatabase, name: string, exercises: WorkoutExercise[], color: string | null = null,
  forkedFromWorkoutId: number | null = null,
) {
  // Save the template and its ordered exercises together.
  await db.withExclusiveTransactionAsync(async (txn) => {
    if (forkedFromWorkoutId !== null &&
        !await txn.getFirstAsync('SELECT id FROM workouts WHERE id = ?', forkedFromWorkoutId)) {
      throw new Error('The original workout no longer exists.');
    }
    const workoutId = await insertWorkout(txn, name, exercises, color, forkedFromWorkoutId);
    if (forkedFromWorkoutId !== null) {
      // The fork replaces its source in the active split only after the new template is saved.
      await setWorkoutActive(txn, forkedFromWorkoutId, false);
      await setWorkoutActive(txn, workoutId, true);
    }
  });
}

// Call inside a transaction when creating a workout and its exercise template.
export async function insertWorkout(
  db: SQLiteDatabase, name: string, exercises: WorkoutExercise[], color: string | null, forkedFromWorkoutId: number | null,
) {
  const { lastInsertRowId } = await db.runAsync(
    'INSERT INTO workouts (name, color, forked_from_workout_id) VALUES (?, ?, ?)',
    name, color, forkedFromWorkoutId,
  );
  for (const [position, exercise] of exercises.entries()) {
    await db.runAsync('INSERT INTO exercises (name) VALUES (?) ON CONFLICT(name) DO NOTHING', exercise.name);
    await db.runAsync(
      'INSERT INTO workout_exercises (workout_id, position, exercise_id, double_weight, recommended_sets, recommended_reps, setup_instructions) SELECT ?, ?, id, ?, ?, ?, ? FROM exercises WHERE name = ?',
      lastInsertRowId, position, Number(exercise.doubleWeight), exercise.recommendedSets?.trim() || null,
      exercise.recommendedReps?.trim() || null, exercise.setupInstructions?.trim() || null, exercise.name,
    );
  }
  return lastInsertRowId;
}

export function getWorkouts(db: SQLiteDatabase) {
  return db.getAllAsync<SplitWorkout>(`
    SELECT w.id, w.name, w.color, a.workout_id IS NOT NULL AS active, original.name AS forkedFromName,
           w.forked_from_workout_id AS forkedFromWorkoutId
    FROM workouts w
    LEFT JOIN active_workouts a ON a.workout_id = w.id
    LEFT JOIN workouts original ON original.id = w.forked_from_workout_id
    ORDER BY active DESC, w.name COLLATE NOCASE, w.id
  `);
}

export async function setWorkoutColor(db: SQLiteDatabase, id: number, color: string) {
  await db.runAsync('UPDATE workouts SET color = ? WHERE id = ?', color, id);
}

export async function updateWorkoutDetails(
  db: SQLiteDatabase, id: number, name: string, template: WorkoutExercise[],
  nicknameChanges?: ReadonlyMap<string, string>,
) {
  await db.withExclusiveTransactionAsync(async (txn) => {
    const updated = await txn.runAsync('UPDATE workouts SET name = ? WHERE id = ?', name, id);
    if (!updated.changes) throw new Error('The workout no longer exists.');
    // Update snapshots by workout ID so duplicate names and forks retain their own identity.
    await txn.runAsync('UPDATE sessions SET name = ? WHERE workout_id = ?', name, id);
    for (const [position, { name: exercise, recommendedSets, recommendedReps, setupInstructions, doubleWeight }] of template.entries()) {
      const result = await txn.runAsync(
        'UPDATE workout_exercises SET recommended_sets = ?, recommended_reps = ?, setup_instructions = ?, double_weight = ? WHERE workout_id = ? AND position = ? AND exercise_id = (SELECT id FROM exercises WHERE name = ?)',
        recommendedSets?.trim() || null, recommendedReps?.trim() || null, setupInstructions?.trim() || null, Number(doubleWeight), id, position, exercise,
      );
      if (!result.changes) throw new Error('The workout template changed. Reopen it and try again.');
    }
    const exerciseNames = new Set(template.map(({ name }) => name));
    for (const [exercise, nickname] of nicknameChanges ?? []) {
      if (!exerciseNames.has(exercise)) throw new Error('The exercise is no longer in the workout.');
      await txn.runAsync(`
        INSERT INTO custom_exercise_details (exercise_id, details)
        SELECT id, json_object('nickname', ?) FROM exercises WHERE name = ?
        ON CONFLICT(exercise_id) DO UPDATE SET details = json_patch(custom_exercise_details.details, excluded.details)
      `, nickname.trim(), exercise);
    }
  });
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
  const rows = await db.getAllAsync<{ name: string; doubleWeight: number; recommendedSets: string | null; recommendedReps: string | null; setupInstructions: string | null }>(`
    SELECT exercises.name, workout_exercises.double_weight AS doubleWeight,
           recommended_sets AS recommendedSets, recommended_reps AS recommendedReps, setup_instructions AS setupInstructions FROM workout_exercises
    JOIN exercises ON exercises.id = workout_exercises.exercise_id
    WHERE workout_id = ? ORDER BY position
  `, workoutId);
  return rows.map(({ name, doubleWeight, recommendedSets, recommendedReps, setupInstructions }) => ({
    name, doubleWeight: Boolean(doubleWeight), recommendedSets: recommendedSets ?? undefined, recommendedReps: recommendedReps ?? undefined,
    setupInstructions: setupInstructions ?? undefined,
  }));
}

export async function saveSession(
  db: SQLiteDatabase, workout: Workout, startedAt: string, exercises: SessionExercise[],
  satisfaction: number | null = null,
  discardedId: number | null = null,
) {
  // A failed write rolls back the session, its exercise comments, and all its sets.
  await db.withExclusiveTransactionAsync(async (txn) => {
    const session = await txn.runAsync(
      'INSERT INTO sessions (workout_id, name, started_at, satisfaction) SELECT id, name, ?, ? FROM workouts WHERE id = ?',
      startedAt, satisfaction, workout.id,
    );
    if (!session.changes) throw new Error('The workout no longer exists.');
    await insertSessionExercises(txn, session.lastInsertRowId, exercises.map((exercise) => ({ ...exercise, comment: exercise.comment.trim() })));
    if (discardedId !== null) {
      const removed = await txn.runAsync(
        'DELETE FROM discarded_sessions WHERE id = ? AND workout_id = ? AND started_at = ?',
        discardedId, workout.id, startedAt,
      );
      if (!removed.changes) throw new Error('The discarded draft no longer exists.');
    }
  });
}

export async function insertSessionExercises(db: SQLiteDatabase, sessionId: number, exercises: SessionExercise[]) {
  for (const [position, exercise] of exercises.entries()) {
    const result = await db.runAsync(
      'INSERT INTO session_exercises (session_id, position, name, comment, double_weight, template_position) VALUES (?, ?, ?, ?, ?, ?)',
      sessionId, position, exercise.name, exercise.comment || null, Number(exercise.doubleWeight ?? false), exercise.templatePosition ?? null,
    );
    for (const [setPosition, { reps, weight, form }] of exercise.sets.entries()) {
      await db.runAsync(
        'INSERT INTO session_sets (session_exercise_id, position, reps, weight, form) VALUES (?, ?, ?, ?, ?)',
        result.lastInsertRowId, setPosition, reps, weight, form ?? null,
      );
    }
  }
}

export async function saveDiscardedSession(
  db: SQLiteDatabase,
  { workoutId, startedAt, satisfaction, exercises }: DiscardedInput,
  id: number | null = null,
) {
  // Keep raw field text, including incomplete reps and inherited weights, for resuming.
  const updatedAt = new Date().toISOString();
  const draft = JSON.stringify({ exercises, satisfaction });
  if (id === null) {
    const result = await db.runAsync(`
      INSERT INTO discarded_sessions (workout_id, started_at, discarded_at, draft)
      VALUES (?, ?, ?, ?)
    `, workoutId, startedAt, updatedAt, draft);
    return result.lastInsertRowId;
  }
  // An old editor must never recreate a draft after it has been finalized.
  const result = await db.runAsync(`
    UPDATE discarded_sessions SET discarded_at = ?, draft = ?
    WHERE id = ? AND workout_id = ? AND started_at = ?
  `, updatedAt, draft, id, workoutId, startedAt);
  if (!result.changes) throw new Error('The discarded draft no longer exists.');
  return id;
}

export async function getDiscardedSessions(db: SQLiteDatabase): Promise<DiscardedSession[]> {
  const rows = await db.getAllAsync<Omit<DiscardedSession, 'exercises' | 'satisfaction'> & { draft: string }>(`
    SELECT d.id, d.workout_id AS workoutId, w.name AS workoutName,
           original.name AS forkedFromName, d.started_at AS startedAt, d.discarded_at AS discardedAt, d.draft
    FROM discarded_sessions d
    JOIN workouts w ON w.id = d.workout_id
    LEFT JOIN workouts original ON original.id = w.forked_from_workout_id
    ORDER BY d.discarded_at DESC, d.id DESC
  `);
  return rows.map(({ draft, ...row }) => ({ ...row, ...JSON.parse(draft) as Pick<DiscardedSession, 'exercises' | 'satisfaction'> }));
}

export function getBodyWeights(db: SQLiteDatabase) {
  return db.getAllAsync<BodyWeight>('SELECT day, weight FROM body_weights ORDER BY day');
}

export function getProgressPhotos(db: SQLiteDatabase) {
  return db.getAllAsync<ProgressPhoto>('SELECT id, day, uri FROM progress_photos ORDER BY day DESC, id DESC');
}

export async function saveProgressPhoto(db: SQLiteDatabase, day: string, uri: string, id?: number) {
  if (id !== undefined) {
    await db.runAsync('UPDATE progress_photos SET uri = ? WHERE id = ?', uri, id);
    return;
  }
  await db.runAsync('INSERT INTO progress_photos (day, uri) VALUES (?, ?) ON CONFLICT(day, uri) DO NOTHING', day, uri);
}

export function getMuscleSoreness(db: SQLiteDatabase) {
  return db.getAllAsync<MuscleSoreness>('SELECT day, muscle, level FROM muscle_soreness ORDER BY day, muscle');
}

export async function saveMuscleSoreness(db: SQLiteDatabase, day: string, muscles: ReadonlyMap<string, SorenessLevel>) {
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync('DELETE FROM muscle_soreness WHERE day = ?', day);
    for (const [muscle, level] of muscles) {
      await txn.runAsync('INSERT INTO muscle_soreness (day, muscle, level) VALUES (?, ?, ?)', day, muscle, level);
    }
  });
}

export async function getBodyDiagram(db: SQLiteDatabase): Promise<BodyDiagram> {
  const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM app_settings WHERE key = 'body_diagram'");
  return row?.value === 'female' ? 'female' : 'male';
}

export async function setBodyDiagram(db: SQLiteDatabase, diagram: BodyDiagram) {
  await db.runAsync(`
    INSERT INTO app_settings (key, value) VALUES ('body_diagram', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `, diagram);
}

export async function getWeightUnit(db: SQLiteDatabase): Promise<WeightUnit> {
  const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM app_settings WHERE key = 'weight_unit'");
  return row?.value === 'lbs' ? 'lbs' : 'kg';
}

export async function setWeightUnit(db: SQLiteDatabase, unit: WeightUnit) {
  await db.runAsync(`
    INSERT INTO app_settings (key, value) VALUES ('weight_unit', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `, unit);
}

export function getLoggedExercises(db: SQLiteDatabase) {
  return db.getAllAsync<LoggedExercise>(`
    SELECT DISTINCT e.name, s.started_at AS startedAt
    FROM session_exercises e JOIN sessions s ON s.id = e.session_id
    WHERE EXISTS (
      SELECT 1 FROM session_sets t WHERE t.session_exercise_id = e.id AND t.reps > 0
    )
  `);
}

export async function saveBodyWeight(db: SQLiteDatabase, day: string, weight: number) {
  await db.runAsync(`
    INSERT INTO body_weights (day, weight) VALUES (?, ?)
    ON CONFLICT(day) DO UPDATE SET weight = excluded.weight
  `, day, weight);
}

export async function getSessions(db: SQLiteDatabase): Promise<Session[]> {
  // The left join keeps comment-only and skipped exercises in the history.
  const rows = await db.getAllAsync<{
    id: number; workoutId: number | null; name: string; startedAt: string; exerciseId: number;
    exerciseName: string; comment: string | null; reps: number | null; weight: number | null;
    doubleWeight: number; templatePosition: number | null; form: FormRating | null;
    satisfaction: number | null; bodyWeight: number | null; bodyWeightDay: string | null; forkedFromWorkoutId: number | null;
  }>(`
    SELECT s.id, s.workout_id AS workoutId, s.name, s.started_at AS startedAt, e.id AS exerciseId,
           e.name AS exerciseName, e.comment, e.template_position AS templatePosition,
           COALESCE(CASE WHEN template_exercise.name = e.name THEN template.double_weight END, e.double_weight) AS doubleWeight,
           t.reps, t.weight, t.form, s.satisfaction,
           w.forked_from_workout_id AS forkedFromWorkoutId,
           bw.weight AS bodyWeight, bw.day AS bodyWeightDay
    FROM sessions s
    LEFT JOIN workouts w ON w.id = s.workout_id
    LEFT JOIN body_weights bw ON bw.day = (
      SELECT MAX(day) FROM body_weights WHERE day <= date(s.started_at, 'localtime')
    )
    JOIN session_exercises e ON e.session_id = s.id
    LEFT JOIN workout_exercises template ON template.workout_id = s.workout_id AND template.position = e.template_position
    LEFT JOIN exercises template_exercise ON template_exercise.id = template.exercise_id
    LEFT JOIN session_sets t ON t.session_exercise_id = e.id
    ORDER BY s.started_at DESC, s.id DESC, e.position, t.position
  `);
  // Fold the joined rows into sessions without changing the SQL sort order.
  const sessions = new Map<number, Session>();
  const exercises = new Map<number, SessionExercise>();
  for (const row of rows) {
    let session = sessions.get(row.id);
    if (!session) {
      session = {
        id: row.id, workoutId: row.workoutId, name: row.name, startedAt: row.startedAt,
        satisfaction: row.satisfaction, bodyWeight: row.bodyWeight, bodyWeightDay: row.bodyWeightDay,
        forkedFromWorkoutId: row.forkedFromWorkoutId, exercises: [],
      };
      sessions.set(row.id, session);
    }
    let exercise = exercises.get(row.exerciseId);
    if (!exercise) {
      exercise = { name: row.exerciseName, comment: row.comment ?? '', doubleWeight: Boolean(row.doubleWeight), templatePosition: row.templatePosition, sets: [] };
      exercises.set(row.exerciseId, exercise);
      session.exercises.push(exercise);
    }
    if (row.reps !== null) exercise.sets.push({ reps: row.reps, weight: row.weight, form: row.form });
  }
  return [...sessions.values()];
}

import type { BodyWeight, FormRating, MuscleSoreness, SavedExercise, SessionExercise, SorenessLevel, WorkoutRecommendations } from '@/database';
import { maxBackupFieldLength, maxBodyWeightKg } from '@/data-limits';
import { readBackupJson } from '@/backup-json';

export const maxBackupBytes = 512 * 1024 * 1024;
export const backupSizeError = 'The backup exceeds the 512 MiB limit.';
export const backupFormat = 'blzgym-backup';
const legacyBackupFormat = 'zolgym-backup';
export type BackupWorkout = {
  id: number;
  name: string;
  exercises: string[];
  doubleWeightPositions?: number[];
  recommendations?: (WorkoutRecommendations | null)[];
  active: boolean;
  color: string | null;
  forkedFromWorkoutId: number | null;
};
export type BackupSession = {
  workoutId: number | null;
  name: string;
  startedAt: string;
  satisfaction: number | null;
  exercises: SessionExercise[];
};
function invalid(path: string, expected: string): never {
  throw new Error(`${path}: ${expected}`);
}

function record(value: unknown, path: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) invalid(path, 'expected an object');
  return value as Record<string, unknown>;
}

function list<T>(value: unknown, path: string, read: (item: unknown, path: string) => T, max = 128): T[] {
  if (!Array.isArray(value)) invalid(path, 'expected an array');
  if (value.length > max) invalid(path, `expected at most ${max} entries`);
  return value.map((item, index) => read(item, `${path}[${index}]`));
}

function text(value: unknown, path: string, allowEmpty = false): string {
  if (typeof value !== 'string' || value.includes('\0') || (!allowEmpty && !value.trim())) {
    invalid(path, allowEmpty ? 'expected text' : 'expected non-empty text');
  }
  if (value.length > maxBackupFieldLength) invalid(path, `expected at most ${maxBackupFieldLength} characters`);
  return value;
}

function numberInRange(value: unknown, path: string, min: number, max: number, integer = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isSafeInteger(value))) {
    invalid(path, 'number is outside the supported range');
  }
  return value;
}

function id(value: unknown, path: string) {
  return numberInRange(value, path, 1, Number.MAX_SAFE_INTEGER, true);
}

function day(value: unknown, path: string) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) invalid(path, 'expected YYYY-MM-DD');
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== value) invalid(path, 'invalid calendar date');
  return value;
}

function timestamp(value: unknown, path: string) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{3})?Z$/.test(value)) {
    invalid(path, 'expected a UTC ISO 8601 timestamp');
  }
  day(value.slice(0, 10), path);
  return new Date(value).toISOString();
}

function readWorkout(value: unknown, path: string): BackupWorkout {
  const { id: key, name, exercises, active = false, color = null, forkedFromWorkoutId = null, doubleWeightPositions = [], recommendations } = record(value, path);
  if (typeof active !== 'boolean') invalid(`${path}.active`, 'expected a boolean');
  if (color !== null && (typeof color !== 'string' || !/^#[\da-f]{6}$/i.test(color))) {
    invalid(`${path}.color`, 'expected a six-digit hex color or null');
  }
  const names = list(exercises, `${path}.exercises`, text);
  const positions = list(doubleWeightPositions, `${path}.doubleWeightPositions`, (value, path) => numberInRange(value, path, 0, names.length - 1, true));
  const notes = recommendations === undefined ? undefined : list(recommendations, `${path}.recommendations`, (value, path) => {
    if (value === null) return null;
    const { recommendedSets, recommendedReps, setupInstructions } = record(value, path);
    return {
      recommendedSets: recommendedSets === undefined ? undefined : text(recommendedSets, `${path}.recommendedSets`, true),
      recommendedReps: recommendedReps === undefined ? undefined : text(recommendedReps, `${path}.recommendedReps`, true),
      setupInstructions: setupInstructions === undefined ? undefined : text(setupInstructions, `${path}.setupInstructions`, true),
    };
  });
  if (notes && notes.length !== names.length) invalid(`${path}.recommendations`, 'expected one entry per exercise');
  return {
    id: id(key, `${path}.id`), name: text(name, `${path}.name`), exercises: names,
    doubleWeightPositions: [...new Set(positions)].sort((a, b) => a - b),
    recommendations: notes,
    active, color, forkedFromWorkoutId: forkedFromWorkoutId === null ? null : id(forkedFromWorkoutId, `${path}.forkedFromWorkoutId`),
  };
}

function readSession(value: unknown, path: string): BackupSession {
  const { workoutId = null, name, startedAt, satisfaction = null, exercises } = record(value, path);
  const entries = list(exercises, `${path}.exercises`, (value, path) => {
    const { name, comment = '', sets, doubleWeight = false, templatePosition } = record(value, path);
    if (typeof doubleWeight !== 'boolean') invalid(`${path}.doubleWeight`, 'expected a boolean');
    return {
      name: text(name, `${path}.name`), comment: text(comment, `${path}.comment`, true), doubleWeight,
      templatePosition: templatePosition == null ? templatePosition : numberInRange(templatePosition, `${path}.templatePosition`, 0, Number.MAX_SAFE_INTEGER, true),
      sets: list(sets, `${path}.sets`, (value, path) => {
        const { reps, weight = null, form = null } = record(value, path);
        return {
          reps: numberInRange(reps, `${path}.reps`, 0, Number.MAX_SAFE_INTEGER, true),
          weight: weight === null ? null : numberInRange(weight, `${path}.weight`, 0, Number.MAX_SAFE_INTEGER),
          form: form === null ? null : numberInRange(form, `${path}.form`, 1, 5, true) as FormRating,
        };
      }, 256),
    };
  });
  if (!entries.length) invalid(`${path}.exercises`, 'expected at least one exercise');
  if (entries.reduce((count, { sets }) => count + sets.length, 0) > 2048) invalid(`${path}.exercises`, 'expected at most 2048 sets per session');
  return {
    workoutId: workoutId === null ? null : id(workoutId, `${path}.workoutId`),
    name: text(name, `${path}.name`), startedAt: timestamp(startedAt, `${path}.startedAt`),
    satisfaction: satisfaction === null ? null : numberInRange(satisfaction, `${path}.satisfaction`, 1, 10, true),
    exercises: entries,
  };
}

function readExercise(value: unknown, path: string): SavedExercise {
  const input = record(value, path);
  const result: SavedExercise = { name: text(input.name, `${path}.name`) };
  for (const key of ['target', 'equipment', 'bodyPart', 'nickname'] as const) {
    if (input[key] !== undefined) result[key] = text(input[key], `${path}.${key}`, true);
  }
  for (const key of ['muscleGroups', 'secondaryMuscles', 'steps'] as const) {
    if (input[key] !== undefined) result[key] = list(input[key], `${path}.${key}`, text);
  }
  return result;
}

function readBodyWeight(value: unknown, path: string): BodyWeight {
  const input = record(value, path);
  return { day: day(input.day, `${path}.day`), weight: numberInRange(input.weight, `${path}.weight`, 0, maxBodyWeightKg) };
}

function readMuscleSoreness(value: unknown, path: string): MuscleSoreness {
  const input = record(value, path);
  return {
    day: day(input.day, `${path}.day`),
    muscle: text(input.muscle, `${path}.muscle`),
    level: numberInRange(input.level, `${path}.level`, 1, 3, true) as SorenessLevel,
  };
}

export async function* readBackupRecords(chunks: AsyncIterable<string>) {
  let format: unknown;
  let version: unknown;
  for await (const { key, index, value } of readBackupJson(chunks)) {
    if (index === null) {
      if (key === 'format') format = value;
      if (key === 'version') version = value;
      continue;
    }
    const path = `Backup.${key}[${index}]`;
    if (index >= (key === 'workouts' ? 10000 : 100000)) invalid(path, 'too many records in this section');
    switch (key) {
      case 'workouts': yield { section: key, value: readWorkout(value, path) } as const; break;
      case 'sessions': yield { section: key, value: readSession(value, path), path } as const; break;
      case 'exercises': yield { section: key, value: readExercise(value, path) } as const; break;
      case 'bodyWeights': yield { section: key, value: readBodyWeight(value, path) } as const; break;
      case 'muscleSoreness': yield { section: key, value: readMuscleSoreness(value, path) } as const; break;
    }
  }
  if ((format !== backupFormat && format !== legacyBackupFormat) || version !== 1) {
    throw new Error(`Expected a BLZGym version 1 backup with format "${backupFormat}".`);
  }
}

export function validateWorkoutReferences(indexed: ReadonlyMap<number, BackupWorkout>) {
  const visited = new Set<number>();
  for (const workout of indexed.values()) {
    const trail = new Set<number>();
    let key: number | null = workout.id;
    while (key !== null && !visited.has(key)) {
      const current = indexed.get(key);
      if (!current || trail.has(key)) throw new Error('Workout fork references must point to a workout in the file and cannot form a cycle.');
      trail.add(key);
      key = current.forkedFromWorkoutId;
    }
    for (const key of trail) visited.add(key);
  }
}

export function validateSessionReference(session: BackupSession, path: string, workouts: ReadonlyMap<number, BackupWorkout>) {
  const template = session.workoutId === null ? undefined : workouts.get(session.workoutId);
  if (session.workoutId !== null && !template) invalid(`${path}.workoutId`, 'expected a workout in this backup');
  for (const [position, exercise] of session.exercises.entries()) {
    if (exercise.templatePosition != null && template?.exercises[exercise.templatePosition] !== exercise.name) {
      invalid(`${path}.exercises[${position}].templatePosition`, 'expected a matching workout exercise');
    }
  }
}

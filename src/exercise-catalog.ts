import type { SQLiteDatabase } from 'expo-sqlite';

import catalog from '@/data/exercises.json';
import { getSavedExercises, type SavedExercise } from '@/database';

// Bundled entries are available offline. SQLite supplies the user's custom exercises.
export type ExerciseEntry = SavedExercise & { id: string };

export type ExerciseSearchMode = 'name' | 'muscle' | 'both';

const muscleGroups = {
  Back: ['back', 'lats', 'latissimus dorsi', 'lower back', 'upper back', 'rhomboids', 'spine', 'traps', 'trapezius'],
  Chest: ['chest', 'pectorals', 'upper chest', 'serratus anterior'],
  Shoulders: ['delts', 'deltoids', 'rear deltoids', 'rotator cuff', 'shoulders'],
  Arms: ['biceps', 'brachialis', 'forearms', 'grip muscles', 'hands', 'triceps', 'wrist extensors', 'wrist flexors', 'wrists'],
  Core: ['abs', 'abdominals', 'core', 'lower abs', 'obliques', 'waist'],
  Legs: ['abductors', 'adductors', 'ankle stabilizers', 'ankles', 'calves', 'feet', 'glutes', 'groin', 'hamstrings', 'hip flexors', 'inner thighs', 'quads', 'quadriceps', 'shins', 'soleus'],
  Neck: ['levator scapulae', 'sternocleidomastoid'],
  Cardio: ['cardiovascular system'],
};

export function getMuscleGroups({ target, secondaryMuscles = [], muscleGroups: customGroups = [] }: ExerciseEntry) {
  const tags = [target, ...secondaryMuscles];
  const inferred = Object.entries(muscleGroups)
    .filter(([, muscles]) => tags.some((tag) => tag !== undefined && muscles.includes(tag.toLowerCase())))
    .map(([group]) => group);
  const groups = new Map(inferred.map((group) => [group.toLowerCase(), group]));
  for (const group of customGroups) {
    if (!groups.has(group.toLowerCase())) groups.set(group.toLowerCase(), group);
  }
  return [...groups.values()];
}

const catalogNames = new Set(catalog.exercises.map(({ name }) => name.toLowerCase()));
// Cache normalized muscle tags and group aliases for each entry across search keystrokes.
const muscleSearchTexts = new WeakMap<ExerciseEntry, string>();

// Common gym exercises, in editorial order. The dataset has no popularity metrics.
const commonExerciseOrder = new Map([
  'barbell bench press',
  'barbell full squat',
  'barbell deadlift',
  'push-up',
  'pull-up',
  'dumbbell bench press',
  'cable pulldown',
  'barbell bent over row',
  'dumbbell incline bench press',
  'barbell romanian deadlift',
  'cable seated row',
  'dumbbell seated shoulder press',
  'dumbbell lateral raise',
  'dumbbell biceps curl',
  'cable pushdown',
].map((name, index) => [name, index]));

export function isBundledExercise(name: string) {
  return catalogNames.has(name.toLowerCase());
}

export async function loadCustomExercises(db: SQLiteDatabase) {
  return (await getSavedExercises(db)).filter(({ name }) => !isBundledExercise(name));
}

export function getExerciseCatalog(savedExercises: SavedExercise[]): ExerciseEntry[] {
  const nicknames = new Map(savedExercises.map(({ name, nickname }) => [name.toLowerCase(), nickname]));
  const bundled = catalog.exercises.map((exercise) => {
    const nickname = nicknames.get(exercise.name.toLowerCase());
    return nickname ? { ...exercise, nickname } : exercise;
  });
  const custom = savedExercises.filter(({ name }) => !isBundledExercise(name))
    .map((exercise) => ({ ...exercise, id: `custom:${exercise.name}` }));
  return [...bundled, ...custom].sort((a, b) => {
    const aRank = commonExerciseOrder.get(a.name) ?? commonExerciseOrder.size;
    const bRank = commonExerciseOrder.get(b.name) ?? commonExerciseOrder.size;
    return aRank - bRank || a.name.localeCompare(b.name);
  });
}

export function searchExercises(exercises: ExerciseEntry[], query: string, mode: ExerciseSearchMode = 'both') {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return exercises;
  return exercises.filter((exercise) => {
    const name = mode === 'muscle' ? '' : [exercise.name, exercise.nickname].join(' ').toLowerCase();
    const muscles = mode === 'name' ? '' : getMuscleSearchText(exercise);
    return terms.every((term) => name.includes(term) || muscles.includes(term));
  });
}

function getMuscleSearchText(exercise: ExerciseEntry) {
  let text = muscleSearchTexts.get(exercise);
  if (text === undefined) {
    text = [exercise.target, exercise.bodyPart, ...(exercise.secondaryMuscles ?? []), ...getMuscleGroups(exercise)]
      .join(' ').toLowerCase();
    muscleSearchTexts.set(exercise, text);
  }
  return text;
}

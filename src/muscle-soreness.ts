import { GROUP_SLUGS, type GroupSlug } from 'react-native-body-parts-anatomy';

import { type SQLiteDatabase } from 'expo-sqlite';

import { getBodyDiagram, getLoggedExercises, getMuscleSoreness, type LoggedExercise, type SavedExercise } from '@/database';
import { getExerciseCatalog, loadCustomExercises } from '@/exercise-catalog';
import { dayKey, moveDays } from '@/progress-calendar';

const groupSlugs = new Set<string>(GROUP_SLUGS);
export const emptySuggestions: ReadonlyMap<GroupSlug, number> = new Map();

export async function loadSorenessData(db: SQLiteDatabase) {
  const [records, logged, saved, gender] = await Promise.all([
    getMuscleSoreness(db), getLoggedExercises(db), loadCustomExercises(db), getBodyDiagram(db),
  ]);
  return { records, logged, gender, muscles: indexExerciseMuscles(getExerciseCatalog(saved)) };
}

// Catalog tags describe finer anatomy than some diagram regions, so these aliases
// map to the nearest visible region. Cardio and hip flexors have no diagram region.
const aliases: Readonly<Record<string, readonly GroupSlug[]>> = {
  abductors: ['gluteal'],
  abdominals: ['abs'],
  'ankle stabilizers': ['ankles'],
  arms: ['biceps', 'triceps', 'forearm'],
  back: ['upper-back', 'lower-back'],
  brachialis: ['biceps'],
  core: ['abs', 'obliques'],
  delts: ['deltoids'],
  forearms: ['forearm'],
  glutes: ['gluteal'],
  'grip muscles': ['forearm'],
  groin: ['adductors'],
  hamstrings: ['hamstring'],
  'inner thighs': ['adductors'],
  'latissimus dorsi': ['upper-back'],
  lats: ['upper-back'],
  legs: ['quadriceps', 'hamstring', 'calves', 'adductors'],
  'levator scapulae': ['neck', 'trapezius'],
  'lower abs': ['abs'],
  pectorals: ['chest'],
  quads: ['quadriceps'],
  'rear deltoids': ['deltoids'],
  rhomboids: ['upper-back'],
  'rotator cuff': ['deltoids'],
  'serratus anterior': ['chest'],
  shins: ['tibialis'],
  shoulders: ['deltoids'],
  soleus: ['calves'],
  spine: ['lower-back', 'upper-back'],
  sternocleidomastoid: ['neck'],
  traps: ['trapezius'],
  'upper chest': ['chest'],
  waist: ['abs', 'obliques'],
  'wrist extensors': ['forearm'],
  'wrist flexors': ['forearm'],
  wrists: ['forearm'],
};

export function isBodyGroup(slug: string): slug is GroupSlug {
  return groupSlugs.has(slug);
}

export function anatomyGroupsForTag(tag: string): readonly GroupSlug[] {
  const normalized = tag.trim().toLowerCase().replace(/[-_\s]+/g, ' ');
  const slug = normalized.replaceAll(' ', '-');
  if (isBodyGroup(slug)) return [slug];
  return Object.hasOwn(aliases, normalized) ? aliases[normalized] : [];
}

export function indexExerciseMuscles(exercises: SavedExercise[]) {
  const byExercise = new Map<string, Set<GroupSlug>>();
  for (const exercise of exercises) {
    const specific = [exercise.target ?? '', ...(exercise.secondaryMuscles ?? [])].flatMap(anatomyGroupsForTag);
    // Broad app categories can suggest a region when specific tags do not match.
    const groups = specific.length ? specific : (exercise.muscleGroups ?? []).flatMap(anatomyGroupsForTag);
    const key = exercise.name.trim().toLowerCase();
    const existing = byExercise.get(key) ?? new Set<GroupSlug>();
    for (const group of groups) existing.add(group);
    byExercise.set(key, existing);
  }
  return byExercise;
}

export function suggestSoreMuscles(logged: LoggedExercise[], muscles: Map<string, Set<GroupSlug>>, date: Date) {
  const days = [dayKey(date), dayKey(moveDays(date, -1)), dayKey(moveDays(date, -2))];
  const suggestions = new Map<GroupSlug, number>();
  for (const { name, startedAt } of logged) {
    const age = days.indexOf(dayKey(new Date(startedAt)));
    if (age < 0) continue;
    for (const group of muscles.get(name.trim().toLowerCase()) ?? []) {
      if (age < (suggestions.get(group) ?? Infinity)) suggestions.set(group, age);
    }
  }
  return suggestions;
}
export const sorenessLevels = {
  1: { label: 'Mild', color: '#F4CF63' },
  2: { label: 'Moderate', color: '#F66B6B' },
  3: { label: 'Severe', color: '#A32636' },
} as const;

import type { SQLiteDatabase } from 'expo-sqlite';

import { getWorkouts, type SplitWorkout } from '@/database';
import { useCachedList } from '@/hooks/use-cached-list';

// Both workout screens can show the latest cached preview when they mount.
const previews = new WeakMap<SQLiteDatabase, SplitWorkout[]>();

export function useWorkouts() {
  return useCachedList(getWorkouts, previews);
}

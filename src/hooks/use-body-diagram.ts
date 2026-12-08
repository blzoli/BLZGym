import type { SQLiteDatabase } from 'expo-sqlite';

import { getBodyDiagram, type BodyDiagram } from '@/database';
import { useCachedList } from '@/hooks/use-cached-list';

const previews = new WeakMap<SQLiteDatabase, BodyDiagram[]>();

async function loadDiagram(db: SQLiteDatabase) {
  return [await getBodyDiagram(db)];
}

export function useBodyDiagram() {
  const { items, loading, error, refresh } = useCachedList(loadDiagram, previews);
  return { diagram: items[0] ?? 'male', loading, error, refresh };
}

import { useFocusEffect } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { startTransition, useCallback, useRef, useState } from 'react';

const previewSize = 8;
const emptyList: never[] = [];

export function useCachedList<Item>(
  load: (db: SQLiteDatabase) => Promise<Item[]>,
  previews: WeakMap<SQLiteDatabase, Item[]>,
) {
  const db = useSQLiteContext();
  const [items, setItems] = useState<Item[] | undefined>(() => previews.get(db));
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState(false);
  const revision = useRef(0);

  // Mounted tabs retain the full list. Remounted tabs can show a short preview for this database.
  const refresh = useCallback(async () => {
    const request = ++revision.current;
    try {
      const rows = await load(db);
      // A newer refresh or a blur can supersede an in-flight read.
      if (request === revision.current) {
        previews.set(db, rows.slice(0, previewSize));
        startTransition(() => {
          setItems(rows);
          setComplete(true);
          setError(false);
        });
      }
    } catch {
      if (request === revision.current) setError(true);
    }
  }, [db, load, previews]);

  useFocusEffect(useCallback(() => {
    void refresh();
    return () => { revision.current++; };
  }, [refresh]));

  return { items: items ?? emptyList, loading: items === undefined && !error, complete, error, refresh };
}

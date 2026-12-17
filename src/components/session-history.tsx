import { useState } from 'react';
import type { SQLiteDatabase } from 'expo-sqlite';

import SessionList from '@/components/session-list';
import { Label } from '@/components/workout-ui';
import { getSessions } from '@/database';
import { useCachedList } from '@/hooks/use-cached-list';
import { getSessionRecords, type SessionRecord } from '@/workout-progress';

const historyPreviews = new WeakMap<SQLiteDatabase, SessionRecord[]>();

async function loadHistory(db: SQLiteDatabase) {
  return getSessionRecords(await getSessions(db));
}

export default function SessionHistory() {
  const { items: sessions, loading, error } = useCachedList(loadHistory, historyPreviews);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  return (
    <>
      <Label heading>Session history</Label>
      {loading && <Label>Loading sessions…</Label>}
      {error && <Label>Could not load session history.</Label>}
      {!loading && !error && sessions.length === 0 && <Label>Completed sessions will appear here.</Label>}
      <SessionList sessions={sessions} expandedId={expandedId} onExpandedIdChange={setExpandedId} />
    </>
  );
}

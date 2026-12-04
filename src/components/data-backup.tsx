import { getDocumentAsync } from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { useSQLiteContext } from 'expo-sqlite';
import { useRef, useState } from 'react';
import { Platform } from 'react-native';

import { maxBackupBytes, parseBackup } from '@/backup-format';
import { exportBackup, importBackup } from '@/backup-storage';
import { Button, Label, Panel } from '@/components/workout-ui';

export default function DataBackup() {
  const db = useSQLiteContext();
  const working = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function run(operation: () => Promise<void>, fallback: string) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setMessage('');
    try {
      await operation();
    } catch {
      setMessage(fallback);
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  async function shareBackup() {
    if (!await isAvailableAsync()) {
      setMessage('File sharing is unavailable on this device.');
      return;
    }
    const backup = await exportBackup(db);
    const file = new File(Paths.cache, `blzgym-backup-${Date.now()}.json`);
    file.create();
    file.write(JSON.stringify(backup, null, 2));
    if (file.size > maxBackupBytes) {
      file.delete();
      setMessage('The backup exceeds the 10 MB limit.');
      return;
    }
    await shareAsync(file.uri, { dialogTitle: 'Share BLZGym backup', mimeType: 'application/json', UTI: 'public.json' });
  }

  async function pickBackup() {
    // On Android the picker grants read access to the selected content URI.
    // In Expo Go, a picker cache copy can fall outside this project's file scope.
    const choice = await getDocumentAsync({ type: '*/*', copyToCacheDirectory: Platform.OS !== 'android' });
    if (choice.canceled) return;
    const asset = choice.assets[0];
    if (!/\.(json|txt)$/i.test(asset.name)) {
      setMessage('Choose a .json or .txt file.');
      return;
    }
    const file = new File(asset.uri);
    if ((asset.size ?? file.size) > maxBackupBytes) {
      setMessage('The backup exceeds the 10 MB import limit.');
      return;
    }
    const source = await file.text();
    let backup;
    try {
      backup = parseBackup(source);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The backup is invalid.');
      return;
    }
    const added = await importBackup(db, backup);
    if (Object.values(added).some((count) => count > 0)) {
      setMessage(`${asset.name}: imported ${added.workouts} workouts, ${added.sessions} sessions, ${added.exercises} exercise entries, and ${added.bodyWeights} bodyweight entries.`);
    } else if (backup.workouts.length || backup.sessions.length || backup.exercises.length || backup.bodyWeights.length) {
      setMessage(`${asset.name}: no new entries. The file contains ${backup.sessions.length} sessions. Matching records were skipped and existing data was kept.`);
    } else {
      setMessage(`${asset.name}: this backup is empty.`);
    }
  }

  return (
    <Panel>
      <Label heading>Data backup</Label>
      <Button title="Export backup" disabled={busy} onPress={() => void run(shareBackup, 'Could not export the backup.')} />
      <Button title="Import backup" disabled={busy} onPress={() => void run(pickBackup, 'Could not import the backup. No data was changed.')} />
      {message !== '' && <Label>{message}</Label>}
    </Panel>
  );
}

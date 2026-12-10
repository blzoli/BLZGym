import { getDocumentAsync } from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Platform } from 'react-native';

import { backupSizeError, maxBackupBytes } from '@/backup-format';
import { pruneTemporaryBackups, readBackupText, removeTemporaryBackup, snapshotBackup, writeBackupFile } from '@/backup-file';
import { exportBackup, importBackup } from '@/backup-storage';
import { Button, Label, Panel } from '@/components/workout-ui';

let backupInProgress = false;

export default function DataBackup() {
  const db = useSQLiteContext();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function run(operation: () => Promise<void>, fallback: string) {
    if (backupInProgress) return;
    backupInProgress = true;
    setBusy(true);
    setMessage('');
    try {
      await operation();
    } catch (error) {
      setMessage(error instanceof Error ? `${fallback} ${error.message}` : fallback);
    } finally {
      backupInProgress = false;
      setBusy(false);
    }
  }

  async function shareBackup() {
    if (!await isAvailableAsync()) {
      setMessage('File sharing is unavailable on this device.');
      return;
    }
    pruneTemporaryBackups(true);
    const file = new File(Paths.cache, `blzgym-backup-${Date.now()}.json`);
    try {
      await writeBackupFile(file, (append) => exportBackup(db, append));
      await shareAsync(file.uri, { dialogTitle: 'Share BLZGym backup', mimeType: 'application/json', UTI: 'public.json' });
    } catch (error) {
      removeTemporaryBackup(file);
      throw error;
    }
  }

  async function pickBackup() {
    // On Android the picker grants read access to the selected content URI.
    // In Expo Go, a picker cache copy can fall outside this project's file scope.
    const choice = await getDocumentAsync({ type: '*/*', copyToCacheDirectory: Platform.OS !== 'android' });
    if (choice.canceled) return;
    const asset = choice.assets[0];
    try {
      if (!/\.(json|txt)$/i.test(asset.name)) {
        setMessage('Choose a .json or .txt file.');
        return;
      }
      if (asset.size !== undefined && asset.size > maxBackupBytes) throw new Error(backupSizeError);
      pruneTemporaryBackups();
      const file = await snapshotBackup(asset.uri);
      try {
        const { added, counts } = await importBackup(db, () => readBackupText(file));
        if (Object.values(added).some((count) => count > 0)) {
          setMessage(`Imported ${added.workouts} workouts, ${added.sessions} sessions, ${added.exercises} exercise entries, ${added.bodyWeights} bodyweight entries, and ${added.muscleSoreness} soreness entries.`);
        } else if (Object.values(counts).some((count) => count > 0)) {
          setMessage(`No new entries. The file contains ${counts.sessions} sessions and ${counts.muscleSoreness} soreness entries. Matching records were skipped.`);
        } else {
          setMessage('This backup is empty.');
        }
      } finally {
        removeTemporaryBackup(file);
      }
    } finally {
      if (Platform.OS === 'ios') removeTemporaryBackup(new File(asset.uri));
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

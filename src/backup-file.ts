import { requireOptionalNativeModule } from 'expo';
import { File, FileMode, Paths } from 'expo-file-system';

import { backupSizeError, maxBackupBytes } from '@/backup-format';

const documentReader = requireOptionalNativeModule<{
  copyToCache(uri: string, maxBytes: number): Promise<string>;
}>('BackupDocument');
const chunkSize = 256 * 1024;
const retentionMs = 24 * 60 * 60 * 1000;

export function removeTemporaryBackup(file: File) {
  try {
    if (file.exists) file.delete();
  } catch {
    // The next backup operation can retry cleanup.
  }
}

export function pruneTemporaryBackups(replaceExport = false) {
  const cutoff = Date.now() - retentionMs;
  for (const entry of Paths.cache.list()) {
    if (!(entry instanceof File)) continue;
    const exportFile = /^blzgym-backup-[^/]+\.json$/.test(entry.name);
    const importFile = /^blzgym-import-[^/]+\.json$/.test(entry.name);
    if ((exportFile && replaceExport) || ((exportFile || importFile) && (entry.modificationTime ?? Infinity) < cutoff)) {
      removeTemporaryBackup(entry);
    }
  }
}

async function* readBytes(file: File) {
  const handle = file.open(FileMode.ReadOnly);
  try {
    let total = 0;
    for (;;) {
      const bytes = await handle.readBytes(Math.min(chunkSize, maxBackupBytes - total + 1));
      if (!bytes.length) break;
      total += bytes.length;
      if (total > maxBackupBytes) throw new Error(backupSizeError);
      yield bytes;
    }
  } finally {
    handle.close();
  }
}

export async function* readBackupText(file: File) {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  for await (const bytes of readBytes(file)) yield decoder.decode(bytes, { stream: true });
  yield decoder.decode();
}

export async function snapshotBackup(uri: string) {
  if (documentReader && uri.startsWith('content://')) {
    return new File(await documentReader.copyToCache(uri, maxBackupBytes));
  }
  // Expo Go can use seekable documents through Expo FileSystem. Native builds
  // use the stream above so Android providers can also return pipes.
  const file = new File(Paths.cache, `blzgym-import-${Date.now()}.json`);
  try {
    file.create();
    const handle = file.open(FileMode.WriteOnly);
    try {
      for await (const bytes of readBytes(new File(uri))) await handle.writeBytes(bytes);
    } finally {
      handle.close();
    }
    return file;
  } catch (error) {
    removeTemporaryBackup(file);
    throw error;
  }
}

export async function writeBackupFile(file: File, write: (append: (text: string) => Promise<void>) => Promise<void>) {
  file.create();
  const handle = file.open(FileMode.WriteOnly);
  const encoder = new TextEncoder();
  let total = 0;
  let pending = '';
  async function flush() {
    if (!pending) return;
    const bytes = encoder.encode(pending);
    pending = '';
    total += bytes.length;
    if (total > maxBackupBytes) throw new Error(backupSizeError);
    await handle.writeBytes(bytes);
  }
  try {
    await write(async (text) => {
      pending += text;
      if (pending.length >= chunkSize) await flush();
    });
    await flush();
  } finally {
    handle.close();
  }
}

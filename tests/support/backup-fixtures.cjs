// Feed the real backup parser a fresh stream on each validation and import pass.
const { exportBackup } = require('@/backup-storage');

function backup(fields = {}) {
  return { format: 'blzgym-backup', version: 1, ...fields };
}

function readBackup(value, chunkSize = 11) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return async function* () {
    for (let offset = 0; offset < text.length; offset += chunkSize) yield text.slice(offset, offset + chunkSize);
  };
}

async function exportJson(db) {
  let text = '';
  await exportBackup(db, async (chunk) => { text += chunk; });
  return JSON.parse(text);
}

module.exports = { backup, exportJson, readBackup };

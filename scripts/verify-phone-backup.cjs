const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const sourceModules = new Map();
function loadSourceModule(name) {
  if (!['@/backup-format', '@/backup-json', '@/data-limits'].includes(name)) throw new Error(`Unexpected module ${name}.`);
  if (!sourceModules.has(name)) {
    const filename = path.join(__dirname, '../src', name.slice(2) + '.ts');
    const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    const exports = {};
    vm.compileFunction(outputText, ['exports', 'require'], { filename })(exports, loadSourceModule);
    sourceModules.set(name, exports);
  }
  return sourceModules.get(name);
}

async function verifyBackup(filename) {
  if (!/\.(json|txt)$/i.test(filename)) throw new Error('Choose a .json or .txt backup.');
  const { maxBackupBytes, readBackupRecords, validateWorkoutReferences, validateSessionReference } = loadSourceModule('@/backup-format');
  async function* readText() {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let bytes = 0;
    for await (const chunk of fs.createReadStream(filename)) {
      bytes += chunk.length;
      if (bytes > maxBackupBytes) throw new Error('The backup exceeds the BLZGym import limit.');
      yield decoder.decode(chunk, { stream: true });
    }
    yield decoder.decode();
  }
  const counts = { workouts: 0, sessions: 0, exercises: 0, bodyWeights: 0, muscleSoreness: 0 };
  const workouts = new Map();
  let templateSize = 0;
  for await (const { section, value } of readBackupRecords(readText())) {
    counts[section]++;
    if (section !== 'workouts') continue;
    if (workouts.has(value.id)) throw new Error('Workout IDs must be unique within the backup.');
    templateSize += JSON.stringify(value).length;
    if (templateSize > 16 * 1024 * 1024) throw new Error('The workout templates exceed the 16 MiB text limit.');
    workouts.set(value.id, value);
  }
  validateWorkoutReferences(workouts);
  for await (const item of readBackupRecords(readText())) {
    if (item.section === 'sessions') validateSessionReference(item.value, item.path, workouts);
  }
  if (Object.values(counts).every((count) => count === 0)) throw new Error('The backup is empty.');
  console.log(`Verified backup with ${counts.workouts} workouts, ${counts.sessions} sessions, ${counts.exercises} exercise entries, ${counts.bodyWeights} bodyweight entries, and ${counts.muscleSoreness} soreness entries.`);
}

verifyBackup(process.argv[2]).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

// Build and install the isolated native APK, stage synthetic inputs, and run
// the Maestro cases on one explicitly selected Android 15 emulator.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } = require('node:fs');
const { homedir } = require('node:os');
const { delimiter, dirname, join, resolve } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { parseArgs } = require('node:util');
const { dayOffset, galleryPhoto, historyFixture } = require('./fixtures.cjs');

const root = resolve(__dirname, '../..');
const appId = 'com.zolgym.app.regression';
const windows = process.platform === 'win32';
const executableSuffix = windows ? '.exe' : '';
const cases = ['navigation', 'catalog', 'workouts', 'sessions', 'progress', 'backup', 'photos'];

class AdbDisconnect extends Error {}

function lostAdbConnection(output) {
  return readdirSync(output, { recursive: true }).filter((name) => name.endsWith('maestro.log')).some((name) =>
    /host:transport:emulator-\d+\): device (?:offline|'emulator-\d+' not found)/.test(readFileSync(join(output, name), 'utf8')));
}

function executable(name) {
  const path = process.env.PATH ?? '';
  return path.split(delimiter).filter(Boolean).map((directory) => join(directory, name)).find(existsSync);
}

function run(bin, args, { cwd = root, env = process.env, capture = false, timeout = 240_000 } = {}) {
  const batch = windows && /\.(bat|cmd)$/i.test(bin);
  if (batch && [bin, ...args].some((arg) => /["%\r\n]/.test(arg))) {
    throw new Error('Windows test command paths and arguments must omit double quotes, percent signs, and newlines.');
  }
  const command = batch ? (process.env.ComSpec ?? 'cmd.exe') : bin;
  const parameters = batch ? ['/d', '/v:off', '/s', '/c', `"${[bin, ...args].map((arg) => `"${arg}"`).join(' ')}"`] : args;
  const result = spawnSync(command, parameters, {
    cwd, env, timeout, windowsHide: true, windowsVerbatimArguments: batch,
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
  });
  if (result.error) throw new Error(`Could not run ${bin}`, { cause: result.error });
  if (result.status !== 0) {
    const details = capture ? `\n${result.stderr.toString().trim()}\n${result.stdout.toString().trim()}`.trimEnd() : '';
    throw new Error(`${bin} exited with status ${result.status}${details}`);
  }
  return result.stdout;
}

function sdkHome() {
  const fallback = windows ? join(process.env.LOCALAPPDATA ?? homedir(), 'Android', 'Sdk') : join(homedir(), 'Android', 'Sdk');
  return process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || fallback;
}

function androidEnvironment(sdk) {
  const env = { ...process.env, ANDROID_HOME: sdk };
  if (windows && !env.JAVA_HOME) {
    const studioJdk = join(env.ProgramFiles ?? 'C:/Program Files', 'Android', 'Android Studio', 'jbr');
    if (existsSync(join(studioJdk, 'bin', 'java.exe'))) env.JAVA_HOME = studioJdk;
  }
  return env;
}

function findNinja(sdk) {
  const candidates = [
    process.env.BLZGYM_REGRESSION_NINJA, join(root, '.expo', 'cmake-local', 'bin', 'ninja.exe'),
    executable('ninja.exe'), join(sdk, 'cmake', '3.22.1', 'bin', 'ninja.exe'),
    join(process.env.ProgramFiles ?? 'C:/Program Files', 'Microsoft Visual Studio', '18', 'Community', 'Common7', 'IDE', 'CommonExtensions', 'Microsoft', 'CMake', 'Ninja', 'ninja.exe'),
  ];
  for (const candidate of candidates) {
    if (!candidate || !existsSync(candidate)) continue;
    const [major, minor] = run(candidate, ['--version'], { capture: true }).toString().trim().split('.').map(Number);
    if (major > 1 || (major === 1 && minor >= 12)) return candidate.replaceAll('\\', '/');
  }
  throw new Error('Install Ninja 1.12 or newer on PATH or set BLZGYM_REGRESSION_NINJA to its full path.');
}

function buildApk(sdk, abi, offline) {
  const nativeDir = join(root, 'android');
  const gradle = join(nativeDir, windows ? 'gradlew.bat' : 'gradlew');
  if (!existsSync(gradle)) throw new Error('Generate the Expo Android project first. See the regression testing section of the README.');
  const env = androidEnvironment(sdk);
  if (windows) {
    env.GRADLE_USER_HOME ||= join(homedir(), '.gradle');
    env.BLZGYM_REGRESSION_NINJA = findNinja(sdk);
  }
  const args = ['--console=plain', '--init-script', join(__dirname, 'regression.init.gradle'), ':app:assembleRegression', `-PreactNativeArchitectures=${abi}`];
  if (offline) args.unshift('--offline');
  run(gradle, args, { cwd: nativeDir, env, timeout: 1_800_000 });
  return join(nativeDir, 'app', 'build', 'outputs', 'apk', 'regression', 'app-regression.apk');
}

function checkApk(sdk, apk) {
  const tools = join(sdk, 'build-tools');
  const aapt = readdirSync(tools).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
    .map((version) => join(tools, version, `aapt${executableSuffix}`)).find(existsSync);
  if (!aapt) throw new Error('Install Android SDK Build-Tools with aapt.');
  const badging = run(aapt, ['dump', 'badging', apk], { capture: true }).toString();
  assert.equal(/^package: name='([^']+)'/m.exec(badging)?.[1], appId, 'The regression runner installs only the test package');
  assert.match(badging, /application-debuggable/, 'The test APK must allow run-as to verify its exported backup');
  const activity = /^launchable-activity: name='([\w.$]+)'/m.exec(badging)?.[1];
  assert.ok(activity, 'The regression APK must declare a launchable activity');
  return `${appId}/${activity}`;
}

function stageFile(adb, report, data, remote) {
  const filename = remote.split('/').at(-1);
  const local = join(report, filename);
  writeFileSync(local, data);
  adb(['shell', 'mkdir', '-p', remote.slice(0, remote.lastIndexOf('/'))]);
  adb(['push', local, remote]);
  return local;
}

function rescanPhoto(adb, file) {
  adb(['shell', 'am', 'broadcast', '-a', 'android.intent.action.MEDIA_SCANNER_SCAN_FILE', '-d', `file://${file}`]);
}

async function stagePhotos(adb, report, photos, day) {
  const { dated, undated } = photos;
  const mediaImages = () => adb(['shell', 'content', 'query', '--uri', 'content://media/external/images/media', '--projection', '_data']);
  if (/\/DCIM\/Camera\//i.test(mediaImages())) {
    throw new Error('Use an emulator with an empty Camera album for the native photo case.');
  }
  for (const [file, contents] of [[dated, galleryPhoto(day)], [undated, galleryPhoto()]]) {
    stageFile(adb, report, contents, file);
    // Keep the undated image older in the picker regardless of the run time.
    if (file === undated) adb(['shell', 'touch', '-t', `${dayOffset(day, -3).replaceAll('-', '')}1200`, file]);
    rescanPhoto(adb, file);
  }
  for (let attempt = 0; attempt < 20; attempt++) {
    const images = mediaImages();
    if ([dated, undated].every((file) => images.includes(file.slice('/sdcard'.length)))) return;
    await delay(500);
  }
  throw new Error('MediaStore did not index the two synthetic Camera photos.');
}

function verifyExport(adb, original) {
  const name = adb(['shell', 'run-as', appId, 'ls', 'cache']).split(/\r?\n/).find((file) => /^blzgym-backup-\d+\.json$/.test(file));
  assert.ok(name, 'Sharing should produce an app-cache backup file');
  const restored = JSON.parse(adb(['exec-out', 'run-as', appId, 'cat', `cache/${name}`]));
  assert.equal(restored.format, 'blzgym-backup');
  assert.equal(restored.version, 1);
  assert.equal(restored.workouts.length, 1);
  assert.equal(restored.workouts[0].name, original.workouts[0].name);
  assert.deepEqual(restored.bodyWeights, original.bodyWeights);
  assert.deepEqual(restored.muscleSoreness, original.muscleSoreness);
  assert.deepEqual(restored.exercises, original.exercises);
  assert.deepEqual(restored.sessions.map(({ startedAt, satisfaction, exercises }) => [startedAt, satisfaction, exercises[0].sets[0].weight]),
    [...original.sessions].reverse().map(({ startedAt, satisfaction, exercises }) => [startedAt, satisfaction, exercises[0].sets[0].weight]));
  return JSON.stringify(restored);
}

async function main() {
  const { values } = parseArgs({ options: {
    serial: { type: 'string' }, apk: { type: 'string' }, case: { type: 'string', multiple: true },
    offline: { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (values.help) {
    console.log(`npm run test:android -- [--serial emulator-N] [--apk path] [--case ${cases.join('|')}] [--offline]`);
    return;
  }
  const selected = values.case ?? cases;
  for (const name of selected) if (!cases.includes(name)) throw new Error(`Unknown Android test case ${name}.`);

  const sdk = sdkHome();
  const adbBin = join(sdk, 'platform-tools', `adb${executableSuffix}`);
  if (!existsSync(adbBin)) throw new Error('Install Android SDK Platform-Tools and set ANDROID_HOME.');
  const maestro = process.env.BLZGYM_MAESTRO || executable(windows ? 'maestro.bat' : 'maestro');
  if (!maestro || !existsSync(maestro)) throw new Error('Install Maestro CLI or set BLZGYM_MAESTRO to its launcher.');
  const devices = run(adbBin, ['devices'], { capture: true }).toString();
  const emulators = [...devices.matchAll(/^(emulator-\d+)\s+device\s*$/gm)].map((entry) => entry[1]);
  const serial = values.serial ?? (emulators.length === 1 ? emulators[0] : undefined);
  if (!emulators.includes(serial)) throw new Error('Start an Android emulator or use --serial to select a running emulator.');
  const adbBuffer = (args) => run(adbBin, ['-s', serial, ...args], { capture: true, timeout: 60_000 });
  const adb = (args) => adbBuffer(args).toString().trim();
  assert.equal(adb(['shell', 'getprop', 'sys.boot_completed']), '1', 'Wait for the emulator to finish booting');
  assert.equal(adb(['shell', 'getprop', 'ro.build.version.sdk']), '35', 'The native flows target Android 15 (API 35)');
  const today = adb(['shell', 'date', '+%Y-%m-%d']);
  assert.match(today, /^\d{4}-\d{2}-\d{2}$/);
  const abi = adb(['shell', 'getprop', 'ro.product.cpu.abi']);
  assert.ok(['x86_64', 'arm64-v8a'].includes(abi), `Unsupported emulator ABI ${abi}`);

  const apk = values.apk ? resolve(values.apk) : buildApk(sdk, abi, values.offline);
  const appActivity = checkApk(sdk, apk);
  adb(['install', '-r', apk]);
  const runName = `blzgym-regression-${Date.now()}`;
  const report = join(root, '.expo', 'regression', runName);
  mkdirSync(report, { recursive: true });
  console.log(`Android test artifacts: ${report}`);

  const env = {
    ...androidEnvironment(sdk), MAESTRO_CLI_NO_ANALYTICS: '1', MAESTRO_DISABLE_ANALYTICS: 'true',
    MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED: 'true',
  };
  const pathKey = Object.keys(env).find((key) => key.toLowerCase() === 'path') ?? 'PATH';
  env[pathKey] = [dirname(adbBin), env[pathKey]].filter(Boolean).join(delimiter);
  if (windows) {
    const javaHome = join(report, 'maestro-home');
    mkdirSync(javaHome);
    env.MAESTRO_OPTS = `${env.MAESTRO_OPTS ?? ''} -Duser.home="${javaHome}"`.trim();
  }
  const yesterday = dayOffset(today, -1);
  const history = historyFixture(today);
  const downloads = '/sdcard/Download';
  const historyFile = `${runName}-history.json`;
  const invalidFile = `${runName}-invalid.json`;
  const restoreFile = `${runName}-restore.json`;
  const variables = {
    TODAY: today, YESTERDAY: yesterday, OLD_DAY: history.bodyWeights[0].day,
    WEEK_START: dayOffset(today, -((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7)),
    MONTH_START: `${today.slice(0, 7)}-01`,
    HISTORY_FILE: historyFile, INVALID_FILE: invalidFile, RESTORE_FILE: restoreFile,
  };

  function flow(name, attempt) {
    const output = join(report, attempt === 1 ? name : `${name}-retry`);
    mkdirSync(output);
    console.log(`\nRunning ${name}`);
    // Prepare the isolated app through platform-tools before opening Maestro's
    // UI connection. The relink flow resumes the database from the photo flow.
    if (name !== 'photos-relink') assert.equal(adb(['shell', 'pm', 'clear', appId]), 'Success');
    const launch = adb(['shell', 'am', 'start', '-W', '-n', appActivity]);
    assert.match(launch, /Status: ok/, `Could not launch the regression app:\n${launch}`);
    try {
      run(maestro, ['--no-ansi', '--device', serial, 'test', '--format', 'junit', '--output', join(output, 'report.xml'),
        '--debug-output', output, '--test-output-dir', output,
        ...Object.entries(variables).flatMap(([key, value]) => ['-e', `${key}=${value}`]),
        join(__dirname, 'flows', `${name}.yaml`),
      ], { env, timeout: 480_000 });
    } catch (error) {
      if (lostAdbConnection(output)) throw new AdbDisconnect(`ADB disconnected during ${name}`, { cause: error });
      throw error;
    }
  }

  async function runCase(name, attempt) {
    if (name === 'backup') {
      stageFile(adb, report, '{"format":"blzgym-backup","version":1,"workouts":[', `${downloads}/${invalidFile}`);
      flow('backup', attempt);
      stageFile(adb, report, verifyExport(adb, history), `${downloads}/${restoreFile}`);
      flow('backup-restore', attempt);
    } else if (name === 'photos') {
      // The API 35 picker groups camera images in a system-provided album.
      const base = `/sdcard/DCIM/Camera/${runName}-${attempt}`;
      const photos = { dated: `${base}-dated.jpg`, undated: `${base}-undated.jpg` };
      try {
        await stagePhotos(adb, report, photos, today);
        flow('photos', attempt);
        // Deleting this synthetic fixture simulates a gallery item disappearing.
        adb(['shell', 'rm', photos.undated]);
        rescanPhoto(adb, photos.undated);
        adb(['shell', 'am', 'force-stop', appId]);
        flow('photos-relink', attempt);
        assert.deepEqual(adbBuffer(['exec-out', 'cat', photos.dated]), galleryPhoto(today), 'Unlinking must preserve the gallery original byte for byte');
      } finally {
        for (const file of Object.values(photos)) {
          adb(['shell', 'rm', '-f', file]);
          rescanPhoto(adb, file);
        }
      }
    } else {
      flow(name, attempt);
    }
  }

  if (selected.some((name) => ['sessions', 'progress', 'backup'].includes(name))) {
    stageFile(adb, report, JSON.stringify(history), `${downloads}/${historyFile}`);
  }
  const failed = [];
  for (const name of new Set(selected)) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await runCase(name, attempt);
        break;
      } catch (error) {
        if (error instanceof AdbDisconnect && attempt === 1) {
          // A transport failure can leave a case half-finished. Restart the
          // entire case from its clean setup and keep both attempts' reports.
          console.warn(`${error.message}. Retrying ${name} once from clean test state.`);
          await delay(1000);
          continue;
        }
        failed.push(name);
        console.error(error.message);
        break;
      }
    }
  }
  if (failed.length) throw new Error(`Android regression failures: ${failed.join(', ')}. See ${report}`);
  console.log(`All ${new Set(selected).size} Android test cases passed.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

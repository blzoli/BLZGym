# Regression testing

[Back to the README](../README.md)

## Fast checks and CI

Use Node.js 24. From the repository root, install the locked dependencies and
run the same checks as CI. The tests cover application logic and query
temporary SQLite databases. The bundle check verifies Android JavaScript
packaging. Use the native suite below to test APK installation and behavior.

```powershell
npm.cmd ci
npm.cmd test
npx.cmd tsc --noEmit
npx.cmd expo export --platform android --output-dir .expo/verification-export
```

GitHub Actions runs these checks on pushes and pull requests.
[Regression workflow](../.github/workflows/regression.yml)

The [known backup defects](../tests/backup/known-defects.test.cjs) are marked as
expected failures only when they produce the documented result. A different
failure or a fix fails the fast suite so the marker can be reviewed.

## Native Android checks

1. Complete [Android setup](android-setup.md#native-android-build) for the SDK
   and JDK. Start a dedicated Android 15 (API 35) Google APIs emulator with
   English (United States) selected. The photo case needs an empty Camera album.
2. Put Maestro CLI on `PATH` or set `BLZGYM_MAESTRO` to the full launcher path.
   The Windows emulator checks were run with Maestro 2.2.0.
   [Maestro CLI installation](https://docs.maestro.dev/maestro-cli/how-to-install-maestro-cli)
3. When building the APK on Windows, use Ninja 1.12 or newer on `PATH`, set
   `BLZGYM_REGRESSION_NINJA` to the executable, or reuse Ninja from the phone
   build setup under `.expo/cmake-local`.
4. If the `android/` project is missing and the runner needs to build an APK,
   generate it with `npx.cmd expo prebuild --platform android --no-install`.

Run the full suite, select one emulator and case, or list the runner options.
`--serial` is required when multiple emulators are running. Repeat `--case` to
select multiple cases. Pass `--apk` to reuse a previously built regression APK.

```powershell
npm.cmd run test:android
npm.cmd run test:android -- --serial emulator-5554 --case photos
npm.cmd run test:android -- --help
```

The runner installs the debug-signed `com.zolgym.app.regression` package,
resets it before each independent flow, and stages synthetic files on the
emulator. Find JUnit reports, screenshots, and logs in the run directory under
`.expo/regression/`.

## Coverage

| Feature | Regression tests |
| --- | --- |
| Startup and Android Back | [Navigation flow](../tests/android/flows/navigation.yaml) and [legacy migrations](../tests/database/body-and-migrations.test.cjs) |
| Catalog and custom exercises | [Catalog and weight input](../tests/logic/catalog-and-body.test.cjs) and [catalog flow](../tests/android/flows/catalog.yaml) |
| Workout split, edits, reorder, and forks | [Workout storage](../tests/database/workouts-and-sessions.test.cjs) and [workout flow](../tests/android/flows/workouts.yaml) |
| Session logging and recovery | [Session storage](../tests/database/workouts-and-sessions.test.cjs) and [recovery flow](../tests/android/flows/sessions.yaml) |
| Body, settings, and Progress | [Body storage](../tests/database/body-and-migrations.test.cjs), [progress calculations](../tests/logic/progress.test.cjs), and [progress flow](../tests/android/flows/progress.yaml) |
| Progress photos | [Photo linking and unlinking](../tests/android/flows/photos.yaml) and [relinking](../tests/android/flows/photos-relink.yaml) |
| Backup validation, merging, and sharing | [Streaming and SQLite merge](../tests/backup/stream-and-merge.test.cjs), [backup flow](../tests/android/flows/backup.yaml), and [restore flow](../tests/android/flows/backup-restore.yaml) |

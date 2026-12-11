# BLZGym

**Version 1.0.1**

BLZGym is a gym log for Android. It stores workout templates, sessions,
bodyweight, and muscle soreness on-device with Expo SQLite. The exercise
catalog is bundled with the app and works offline.

## Features

### Workouts and exercises

- Build color-coded workout templates and mark the ones in your current split
  as active. Start sessions from active workouts and preview exercises in the
  archive.
- Rename workouts in place and add plain-text recommendations and machine setup
  instructions for each exercise. Add a nickname to an exercise to use it in
  catalog search and as the heading when recording.
- Fork a workout from Workouts or Manage to create a new template and archive its predecessor.
  The first session on the fork compares exercises shared with its predecessor.
- Search the bundled exercise catalog by name or target muscle, including broad
  muscle groups such as back. Open an exercise to see its muscle diagram and
  instructions. Create a custom exercise or use an existing entry as the
  starting point for a variation.

### Session logging

- Record weight, reps, a five-point form rating for each set, and comments for
  each exercise. Form defaults to the middle smiley. Add or replace exercises for the current session
  and optionally rate the session from 1 to 10.
- See previous reps and comments from the last session for the same workout
  and the last session containing that exercise. Copy previous weights into
  empty fields. New sets inherit the previous set's weight.
- Enable double weight count for exercises whose logged weight is per hand.
  Progress comparisons use an Epley estimated one-rep max adjusted for
  double weight count and the form rating. Editing the setting on a
  template also updates comparisons for its linked history. Set count breaks
  estimated one-rep max ties.
- Resume an edited or discarded session from **Settings → Discarded sessions**.
  The app removes drafts older than 30 days at startup.

### Body and Progress

- The **Body** tab shows muscle soreness, bodyweight, and progress photos in
  that order. Tap muscles on the front and back diagrams to mark severity.
- In **Settings**, choose a body diagram and **kg** or **lbs** for weight input
  and display. Saved weights and backups use kilograms.
- **Progress** opens on **Calendar**, which shows a month grid with daily indicators, plus weekly and
  monthly summaries. Color-coded satisfaction and strength trends show how
  training changed. Open a day to see its sessions, soreness, photos, and
  bodyweight. If no weight was logged that day, the latest prior reading is
  shown with its recording date. If soreness was not logged, blue shades
  indicate how recently the highlighted muscles were trained.
- **Bodyweight history** defaults to the last three months. Select a custom
  range or show all dates, and tap a point to see its recording date.
- **Session history** opens individual sessions on tap. Expand a session's
  exercise to see sets and comments, or open the progress comparison to see how
  each exercise changed.
- **Statistics** shows searchable exercise trends over time.

### Progress photos

Use **Settings → Auto-link progress pictures** to select several gallery photos
and link them to the dates recorded by the camera. For a photo without a
valid capture date, choose the date under **Body → Progress photos**.

Browse linked photos newest first or open them from calendar days and weekly or
monthly summaries. In a calendar day's details, tap the red trash can above a
photo and confirm to unlink it. BLZGym stores a read-only reference, so the
original stays in the gallery. Photo linking uses the Android system Photo
Picker and requires the standalone BLZGym build on Android 13 or later.

### Data backup

Use **Settings → Data backup** to share a JSON export or import a .json or
.txt file containing valid JSON. Backups cover workout templates, completed
sessions, saved exercises, bodyweight, and logged muscle soreness. Imports
validate the file and skip matching records. Photo links and drafts stay on the
original device during manual export. Android Auto Backup and device transfer
can also restore the database according to Android's settings. BLZGym works
offline without an app account.

See the [backup JSON format guide](docs/backup-format.md) for a copyable
example and field rules.

## Run on Android

Start an Android emulator with Expo Go, then run these commands from the
project folder:

```powershell
npm.cmd install
npm.cmd run android -- --localhost
```

For a local native build with the photo picker, set up the Android SDK and JDK
and run:

```powershell
npx.cmd expo run:android
```

### Android release signing

Run `install-phone.ps1` for a first install and `update-phone.ps1` for later
updates. Both create a private release keystore in the Git-ignored `.signing/`
folder on first use and reuse it for future builds. Windows encrypts the
generated password for the current Windows account on this PC. Keep the
`.signing/` folder for future updates. For a key you need across multiple PCs,
use your own keystore and configure the build environment as described below.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install-phone.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\update-phone.ps1
```

For the one-time transition from the old Expo-signed app, export a current
backup from the phone and give the update script its path with `-BackupPath`.
The script also prompts for the path when omitted. After checking the backup
and replacement APK, the script removes the old installation and installs
the new one. Import the backup from Settings on the phone. Manual backups
omit drafts, photo links, and settings. Older exports may also omit soreness
logs. Use `-SkipBackup` only if you intend to discard the old installation's
data. An installation signed with the private key is updated in place.

To keep using an existing release key or build directly with Gradle, configure
`BLZGYM_KEYSTORE`, `BLZGYM_KEY_ALIAS`, `BLZGYM_STORE_PASSWORD`, and
`BLZGYM_KEY_PASSWORD` in the build shell. The scripts use those credentials
when all four are present. An APK provided with `-Apk` must use the configured
private key.

## Attribution

The bundled exercise catalog includes English metadata and instructions from
the [Exercises Dataset](https://github.com/hasaneyldrm/exercises-dataset/tree/7455efae41b330c265e7cd4b78dfa848e7ce5ebd).
See the [upstream license](src/data/exercises.LICENSE) for attribution and media terms.

The muscle diagrams use
[react-native-body-parts-anatomy](https://github.com/eslamelfateh/react-native-body-parts-anatomy)
by Eslam Elfateh, licensed under the MIT License.

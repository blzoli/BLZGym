# BLZGym

**Version 1.0.0**

BLZGym is a gym log for Android. It stores workout templates, sessions,
bodyweight, and muscle soreness on-device with Expo SQLite. The exercise
catalog is bundled with the app and works offline.

## Features

### Workouts and exercises

- Build color-coded workout templates and mark the ones in your current split
  as active. Start sessions from active workouts and preview exercises in the
  archive.
- Rename workouts in place and add optional plain-text set and rep
  recommendations for each exercise.
- Fork a workout to create a new template and archive its predecessor.
  The first session on the fork compares exercises shared with its predecessor.
- Search the bundled exercise catalog by name or target muscle, including broad
  muscle groups such as back. Open an exercise to see its muscle diagram and
  instructions. Create a custom exercise or use an existing entry as the
  starting point for a variation.

### Session logging

- Record weight, reps, optional five-point form ratings for each set, and
  comments for each exercise. Optionally rate the session from 1 to 10.
- See previous reps and comments from the last session for the same workout
  and the last session containing that exercise. Copy previous weights into
  empty fields. New sets inherit the previous set's weight.
- Enable double weight count for exercises whose logged weight is per hand.
  Progress comparisons use an Epley estimated one-rep max adjusted for
  double weight count and the optional form rating.
- Resume an edited or discarded session from **Settings → Discarded workouts**.
  The app removes drafts older than 30 days at startup.

### Progress

- **Body** logs bodyweight and soreness by date. Tap muscles on the front and
  back diagrams to mark severity. Choose the male or female diagram in Settings.
- **Calendar** shows a month grid with daily indicators, plus weekly and
  monthly summaries. Color-coded satisfaction and strength trends show how
  training changed. Open a day to see its sessions, soreness, photos, and
  bodyweight. If no weight was logged that day, the latest prior reading is
  shown with its recording date. If soreness was not logged, blue shades
  indicate how recently the highlighted muscles were trained.
- **Bodyweight history** defaults to the last three months. Select a custom
  range or show all dates, and tap a point to see its recording date.
- **Session history** opens individual sessions on tap. Expand a session's
  progress comparison to see how each exercise changed.
- **Statistics** shows searchable exercise trends over time.

### Progress photos

Link an existing gallery photo to a date under **Progress → Body → Progress
photos**. Browse linked photos newest first or open them from calendar days and
weekly or monthly summaries. BLZGym stores a read-only reference, so the
original stays in the gallery. Photo linking uses the Android system Photo
Picker and requires the standalone BLZGym build on Android 13 or later.

### Data backup

Use **Settings → Data backup** to share a JSON export or import a .json or
.txt file containing valid JSON. Backups cover workout templates, completed
sessions, saved exercises, and bodyweight. Imports validate the file and skip
matching records. Photo links, soreness logs, and drafts stay on the original
device.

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

## Attribution

The bundled exercise catalog includes English metadata and instructions from
the [Exercises Dataset](https://github.com/hasaneyldrm/exercises-dataset/tree/7455efae41b330c265e7cd4b78dfa848e7ce5ebd).
See the [upstream license](src/data/exercises.LICENSE) for attribution and media terms.

The muscle diagrams use
[react-native-body-parts-anatomy](https://github.com/eslamelfateh/react-native-body-parts-anatomy)
by Eslam Elfateh, licensed under the MIT License.

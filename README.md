# BLZGym

BLZGym is an Expo app for logging workouts and tracking gym progress. Workout
templates, session history, bodyweight, and muscle soreness are stored on-device
with Expo SQLite.

## Launch on Android

Start an Android emulator, then run:

```powershell
npm.cmd install
npm.cmd run android -- --localhost
```

## Body and calendar

- In **Progress → Body → Progress photos**, choose a date, then link an existing
  photo or view linked photos newest first. Calendar day details show that
  day's photos. Week and month details can show all photos for the relevant
  calendar months.
- Photo linking uses the system Photo Picker in the BLZGym Android build on
  Android 13 or later. Run `npx expo run:android` to build it locally. Other
  features can still run in Expo Go. BLZGym stores a read-only reference, and
  the original stays in the gallery.

- In **Progress → Body**, select a date to log bodyweight or mark muscle soreness.
- In **Progress → Calendar**, tap a date to view workouts, bodyweight, and the
  front and back soreness diagram. Saved soreness uses the selected severity
  colors. If no soreness was logged, blue highlights show an estimate based on
  recent workouts.
- The calendar's **Bodyweight history** chart opens to the last three months.
  Use **Select date range** for custom dates or **All dates** for the full history.
- Choose the diagram in **Settings → Body diagram**.

## Data backup

Use **Settings → Data backup** to share a JSON export or import a `.json` or
`.txt` file containing JSON. Backups include workouts, completed sessions,
saved exercises, and bodyweight. A backup can contain any subset of these
sections. Photo links and drafts stay on the original device.

See the [backup JSON format guide](docs/backup-format.md) for a copyable
example, field rules, and import behavior.

## Attribution

The offline exercise catalog includes English exercise metadata and instructions from the
[Exercises Dataset](https://github.com/hasaneyldrm/exercises-dataset/tree/7455efae41b330c265e7cd4b78dfa848e7ce5ebd).
See the [upstream license](src/data/exercises.LICENSE) for attribution and media terms.

The muscle soreness selector and calendar anatomy diagrams use
[react-native-body-parts-anatomy](https://github.com/eslamelfateh/react-native-body-parts-anatomy)
by Eslam Elfateh, licensed under the MIT License.

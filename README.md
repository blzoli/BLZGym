# ZolGym

ZolGym is an Expo app for logging workouts and tracking gym progress. Workout
templates, session history, bodyweight, and muscle soreness are stored on-device
with Expo SQLite.

## Launch on Android

Start an Android emulator, then run:

```powershell
npm.cmd install
npm.cmd run android -- --localhost
```

## Body and calendar

- In **Progress → Body**, select a date to log bodyweight or mark muscle soreness.
- In **Progress → Calendar**, tap a date to view workouts, bodyweight, and the
  front and back soreness diagram. Saved soreness uses the selected severity
  colors. If no soreness was logged, blue highlights show an estimate based on
  recent workouts.
- In the calendar's **Bodyweight history** chart, use **Select date range** to
  choose inclusive start and end dates. **All dates** restores the full history.
- Choose the diagram in **Settings → Body diagram**.

## Attribution

The offline exercise catalog includes English exercise metadata and instructions from the
[Exercises Dataset](https://github.com/hasaneyldrm/exercises-dataset/tree/7455efae41b330c265e7cd4b78dfa848e7ce5ebd).
See the [upstream license](src/data/exercises.LICENSE) for attribution and media terms.

The muscle soreness selector and calendar anatomy diagrams use
[react-native-body-parts-anatomy](https://github.com/eslamelfateh/react-native-body-parts-anatomy)
by Eslam Elfateh, licensed under the MIT License.

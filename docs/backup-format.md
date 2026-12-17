# BLZGym backup JSON format

[Back to the README](../README.md) · [Export and import a backup](using-blzgym.md#data-backup)

Import a UTF-8 `.json` or `.txt` file from **Settings → Data backup**. Import and
export support files up to 512 MiB. Imports use temporary app cache storage, and
exports write compact JSON. Save a shared export before generating the next one.

## Version 1 example

```json
{
  "format": "blzgym-backup",
  "version": 1,
  "workouts": [
    {
      "id": 1,
      "name": "Upper body",
      "exercises": ["Dumbbell press"],
      "doubleWeightPositions": [0],
      "recommendations": [{ "recommendedSets": "3 working sets", "recommendedReps": "8–12 reps", "setupInstructions": "Seat at notch 4" }],
      "active": true,
      "color": "#88C8F8",
      "forkedFromWorkoutId": null
    }
  ],
  "sessions": [
    {
      "workoutId": 1,
      "name": "Upper body",
      "startedAt": "2026-12-01T17:30:00.000Z",
      "satisfaction": 8,
      "exercises": [
        {
          "name": "Dumbbell press",
          "doubleWeight": true,
          "templatePosition": 0,
          "comment": "Last set felt strong.",
          "sets": [
            { "reps": 10, "weight": 20, "form": 4 },
            { "reps": 8, "weight": 22.5, "form": 5 }
          ]
        }
      ]
    }
  ],
  "exercises": [
    {
      "name": "Dumbbell press",
      "nickname": "Chest press",
      "target": "pectorals",
      "equipment": "dumbbell",
      "bodyPart": "chest",
      "muscleGroups": ["Chest"],
      "secondaryMuscles": ["triceps"],
      "steps": ["Lower the dumbbells with control, then press them up."]
    }
  ],
  "bodyWeights": [
    { "day": "2026-12-01", "weight": 81.2 }
  ],
  "muscleSoreness": [
    { "day": "2026-12-01", "muscle": "chest", "level": 2 },
    { "day": "2026-12-01", "muscle": "triceps", "level": 1 }
  ]
}
```

## Field rules

| Section | Required fields | Optional fields and defaults |
| --- | --- | --- |
| Backup | `version` must be `1`. New exports use `"blzgym-backup"` as their `format`. Import also accepts the legacy `"zolgym-backup"` format. | Omitted arrays are treated as empty. |
| Workout | A unique positive integer `id`, a `name`, and an ordered array of exercise names. | `active` defaults to `false`. `color` and `forkedFromWorkoutId` default to `null`. Colors use six-digit hex notation. `doubleWeightPositions` lists zero-based exercise positions and defaults to an empty array. |
| Session | A `name`, UTC `startedAt` timestamp ending in `Z`, and at least one exercise entry. | `workoutId` and `satisfaction` default to `null`. Satisfaction is a whole number from 1 to 10 when supplied. |
| Session exercise | A `name` and a `sets` array. The array can be empty. | `comment` defaults to an empty string. `doubleWeight` defaults to `false`. `templatePosition` is a zero-based position in the linked workout and must match the exercise name. Use `null` for session-only or unlinked exercises. When omitted in an older backup, the importer infers the position if the row matches the linked template at that position. |
| Set | `reps` is a non-negative whole number. | `weight` is the entered weight in kilograms, before doubling. `form` is an integer from 1 to 5. Both default to `null`. |
| Saved exercise | A `name`. | `nickname`, `target`, `equipment`, and `bodyPart` are strings. `muscleGroups`, `secondaryMuscles`, and `steps` are arrays of strings. |
| Bodyweight | A calendar `day` in `YYYY-MM-DD` format and a `weight` from 0 to 600 kg. | |
| Muscle soreness | A local calendar `day` in `YYYY-MM-DD` format, a non-empty `muscle` identifier such as `upper-back`, and a whole-number `level` of 1 (mild), 2 (moderate), or 3 (severe). | The whole `muscleSoreness` array is optional. |

The `muscleSoreness` array contains entries saved in Body. Workout-based
soreness estimates are calculated from session history and omitted from export.

Imported text fields, including comments, allow up to 2,000 UTF-16 code units.
IDs, template positions, reps, and set weights are bounded by JavaScript's maximum
safe integer, 9,007,199,254,740,991. Weights can still have fractional values.
Each workout or session can have up to 128 exercises. Sessions can hold up to
256 sets per exercise and 2,048 sets total. A file can contain up to 10,000
workout templates and 100,000 records in each other section. A single record
can contain up to 2 MiB of JSON text, and combined workout templates have a
16 MiB text limit. These text limits are measured in UTF-16 code units.

Workout IDs are references within the file. A non-null `workoutId` or
`forkedFromWorkoutId` must refer to an entry in `workouts`. Fork references
cannot form a cycle.

Workout exercise arrays use the order shown in Manage when the backup was
exported. Session exercises keep their recorded order. After a template reorder,
a session exercise's `templatePosition` may differ from its index in the session.

A workout can include a `recommendations` array with one entry per exercise,
in the same order. Each entry is `null` or an object with optional
`recommendedSets`, `recommendedReps`, and `setupInstructions` strings.

## How import merges data

- Workouts with the same exact name, ordered exercise list, and double-weight
  settings are reused, including their local recommendations and setup instructions.
  When double-weight settings differ, the importer can reuse a uniquely matching
  workout with the same name and exercise order if a recorded session overlaps.
  The local double-weight settings take precedence.
- A session without a workout ID is linked if its name and ordered exercise
  list and double-weight settings match a workout. Otherwise it is stored
  without a template link.
- Identical sessions are skipped after resolving linked exercise flags against
  the matched template. A stored nickname takes precedence, including an
  explicitly cleared nickname. An imported nickname can fill an absent one.
  Existing exercise details and same-day bodyweights take precedence.
- Import adds missing soreness entries by day and muscle. An existing entry for
  the same day and muscle keeps its saved level.
- Manual backups omit progress photos, photo links, drafts, and app settings.
  Android system backups and transfers have separate settings.

# BLZGym architecture

BLZGym is a local-first gym log built with Expo, Expo Router, React Native, and TypeScript. Android is the tested platform. SQLite is the source of truth, and the bundled exercise catalog works offline. JSON import and export provide manual data transfer. Server-side backup and sync are future work.

## App shell and navigation

- [The root layout](src/app/_layout.tsx) installs the dark navigation and React Native Paper themes, initializes SQLite, and shows the branded loading screen until the tabs can query the database. Expo Go also uses an in-app splash preview.
- [The tab bar](src/components/app-tabs.tsx) exposes Workouts, Manage, Body, Progress, and Settings. Detail screens generally live inside their owning tab so the bottom navigation stays available. Body owns its date selection. Progress opens on Calendar and switches between Calendar, Session history, and Statistics from its header.
- [The Android Back hook](src/hooks/use-android-back.ts) handles Back only while the owning screen is focused. Nested views close in place, and the Workouts root consumes Back to keep the app open.
- [Shared UI](src/components/workout-ui.tsx) and [theme tokens](src/constants/theme.ts) define the rounded dark panels, fields, buttons, and spacing. Reuse these when adding screens.

## Storage and workout identity

[The database module](src/database.ts) owns schema initialization, migrations, queries, and writes. The database is called `zolgym.db`, and the Android package is `com.zolgym.app`. Both retain their original names so installations can keep access to their data across the BLZGym rename. Initialization enables WAL and applies migrations to existing databases. Transactions use a dedicated connection with foreign keys enabled before the transaction begins. History queries read session, exercise, and set rows in batches so set rows do not repeat session and exercise text.

- A workout is a template with a stable ID, a name, a color, and an ordered exercise list. Active membership is stored separately. Template exercises can suggest sets, reps, and machine setup as free text and opt into double weight counting.
- Editing a template changes its name, recommendations, setup instructions, and double-weight settings in place. Renames update linked session names. Forking from Workouts or Manage creates a new workout linked to its predecessor and moves the predecessor to Archive. Archive tiles open the template for inspection. Active tiles start sessions.
- A completed session refers to a workout when linked and stores its own exercise order, comments, sets, and fallback double-weight flags. Template-backed rows retain the template position. History uses the current template flag when workout ID, position, and canonical exercise name match. Session-only rows and unmatched legacy rows use their recorded flags. Each set stores reps, the entered weight converted to kilograms, and an optional form rating. The template supplies recommendations during logging, while completed sessions keep their recorded sets.
- The local weight-unit preference defaults to kilograms and applies across tabs. Exercise loads and bodyweight are stored, compared, and exported in kilograms. The app converts values at the input and display boundaries.
- Bodyweight, soreness, and photo links are keyed by local calendar day. Bodyweight entry and import accept 0–600 kg. The chart skips stored values outside that range. Session timestamps are stored in UTC. The session query resolves bodyweight to the latest reading on or before the local session date and returns the date of that reading.

## Session logging and recovery

[The session form](src/components/session-form.tsx) is used for new sessions and recovered drafts. It queues SQLite writes as edits happen, because Android can terminate the process without an exit callback. An untouched form creates no draft. Drafts are stored separately from completed sessions, can be resumed from Settings, and expire after 30 days. Saving waits for queued writes and removes the draft in the same transaction as the completed session. One-off additions and replacements use the same draft queue. Successful saves and discards show a native toast on Android and a snackbar on other platforms.

[Session progress logic](src/session-progress.ts) reads history in batches to retain just the most recent result for each exercise both in the current workout and across all workouts. The copy action fills empty weight fields. Subsequent sets can inherit the previous set's weight. Double weight counting applies in calculations against the stored kilogram values. Copied and inherited weights keep their full precision. Recovery drafts store numeric kilograms and can still read older kilogram input strings. Blank or unfinished input stays distinguishable from inherited weights. The middle form smiley represents the neutral multiplier of 1.0 and is selected when a set has no stored rating.

## Catalog, statistics, and calendar

- [The exercise catalog](src/exercise-catalog.ts) merges bundled metadata with saved custom exercises. Search covers canonical names, nicknames, specific muscle tags, and broader muscle groups. Nicknames are stored with exercise metadata and can override the heading during logging while canonical names continue to identify exercises. The Manage workout editor can update these shared nicknames in the same transaction as the workout details. Common exercises use a curated ordering because the source has no popularity metric. [Muscle mapping](src/muscle-soreness.ts) translates exercise tags into the anatomy library's region names.
- [Workout comparisons](src/workout-progress.ts) compare each exercise with the previous session of the same workout. The first session of a fork can use the predecessor's earlier session as a baseline for shared exercises. Weighted comparisons use the best Epley estimated one-rep max with effective weight and the optional form multiplier. Total logged sets break estimated 1RM ties. When either session lacks a strength estimate, the calculation uses reps, adjusted for form when available. Comparable exercises each contribute one vote to the session trend.
- [Calendar logic](src/progress-calendar.ts) groups sessions by local day, week, or month. The calendar and session history use the same trend logic. Satisfaction is aggregated separately from training performance. Saved soreness takes precedence over estimates, which highlight muscles trained in the previous three days using shades of blue.
- [Cached queries](src/hooks/use-cached-list.ts) keep database-scoped, in-memory previews for remounts and refresh in the background on focus. Mounted screens keep their full results. Workouts and Manage workouts share a preview, as do Settings and the exercise anatomy diagrams for the diagram preference. The cache is a display optimization. Writes go through SQLite.

## Progress photos

[The native photo picker module](modules/progress-photo-picker) uses Android's system picker and requests persistent read-only access to the selected URI. SQLite stores that URI and its date. The app does not duplicate or delete the original gallery file. A missing photo can be relinked. Photo linking requires Android 13 or later and a native BLZGym build with the module included. Expo Go can run the rest of the app.

## Backup and future sync

[The backup UI](src/components/data-backup.tsx) uses Expo's document picker and share sheet. [Backup file I/O](src/backup-file.ts) snapshots selected documents under a byte limit. The [native Android reader](modules/backup-document) also accepts non-seekable document provider streams. [The parser](src/backup-format.ts) validates one JSON record at a time. [Backup storage](src/backup-storage.ts) validates references before writes, merges records inside a transaction, and streams a consistent SQLite snapshot to a compact JSON export. It maps file-local workout IDs to local database IDs and uses timestamp-indexed session lookups to detect duplicates and recognize older workout templates. Version 1 accepts both the current BLZGym format and the legacy ZolGym format. See the [backup format guide](docs/backup-format.md) for limits, merge rules, and an example.

Manual backups include workout templates, completed sessions, saved exercises, and bodyweight. Android Auto Backup and device transfer remain enabled so Android can restore the app database when available. They follow the user's system settings and may include records omitted from manual exports. BLZGym itself works offline without an account. The current SQLite IDs and file-local references are scoped to their respective databases and backups. Cross-device identity, conflict resolution, and account handling remain open design decisions.

## Development and verification

See the [README](README.md) for Expo Go and native Android setup. Use `npx tsc --noEmit` for the type check and `npx expo export --platform android --output-dir .expo/verification-export` to verify Android bundling. Use a device or emulator for navigation and storage changes, and use a native build for photo-picker changes. An Android bundle check verifies JavaScript packaging. APK installation and native behavior require a separate check.

The [Expo release signing plugin](config/with-release-signing.cjs) requires private signing credentials for release builds. The Windows phone scripts provision a local key, verify the installed and replacement APK certificates, and require a verified backup or explicit opt-out before replacing the old Expo-signed installation. The Android package name stays stable. See the README for the one-time transition.

The local `codebase-map.md` tracks module relationships in more detail. `ARCHITECTURE.md` records decisions that should survive across chats.

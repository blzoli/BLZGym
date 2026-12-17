# Using BLZGym

[Back to the README](../README.md)

## Workouts and exercises

1. Open **Manage → Make workout** to create a template. Choose a color, add
   exercises, and enter any set, rep, or machine setup recommendations as free
   text.
2. In **Workouts → Archive**, tap the edit icon in the header and check the
   workouts you want in your current split. Tap the checkmark in the header
   when finished.
3. Open **Workouts → Active** and tap a workout to start a session. Tap an
   archived workout to preview its exercises.

Use **Manage → Manage workouts** to rename a workout, edit its recommendations,
or reorder exercises. Use **Fork** from Manage or the Workouts edit view to
create a new template and move the original to Archive. If the original was
active, the fork takes its place in your split. The first session on the fork
can use the original's last session as a baseline for shared exercises.

Open **Manage → Manage and search exercises** to search by name, nickname, or
target muscle, including broad groups such as back. Tap an exercise to see its
muscle diagram and instructions. Create a custom exercise or choose **Copy as
variation** on an existing entry. An exercise nickname appears in search and
as the exercise heading when you log a session.

## Session logging

- Record weight, reps, and a five-point form rating for each set. Form defaults
  to the middle smiley. You can leave a comment on each exercise and rate
  overall session satisfaction from 1 to 10.
- Previous results show reps and comments from the last session for this
  workout and the last session containing the exercise across workouts.
  **Copy weight** fills empty fields. A new set can inherit the previous set's
  weight.
- Use **Add one-off exercise** or **Replace** to change the exercise list for
  the current session.
- Tap **Save session** to add it to your history. To recover an unfinished or
  discarded session with edits, open **Settings → Discarded sessions**. The app
  removes drafts older than 30 days at startup.

Enable **Double weight count** on a template exercise when the weight you log
is per hand. Progress comparisons use the best Epley estimated one-rep max,
adjusted for double weight and form. Set count breaks ties. If either session
lacks a strength estimate, the comparison uses reps, adjusted for form when
available. Changing double weight on a template also updates comparisons for
its linked history.

## Body and progress

- **Body** shows muscle soreness, bodyweight, and progress photos. Tap muscles
  on the front and back diagrams to mark soreness. Use the date arrows in the
  **Bodyweight** panel to choose a day, then enter and save your weight.
- **Settings** lets you choose a body diagram and use **kg** or **lbs** for
  input and display. Weights are stored and exported in kilograms.
- **Progress → Calendar** opens on a month grid with daily indicators. Use
  **Week** or **Month** for summaries. Color-coded satisfaction and strength
  trends track how training changed. Open a day to see its sessions, soreness,
  photos, and bodyweight. When the day has no bodyweight entry, the latest
  prior reading appears with its recording date. When the day has no logged
  soreness, blue shades show how recently the highlighted muscles were trained.
- **Bodyweight history** below the calendar defaults to the last three months.
  Select a custom range or show all dates. Tap a point to see its recording date.
- Tap the **Progress** header to switch to **Session history** or
  **Statistics**. In Session history, open a session and expand an exercise to
  see its sets and comments, or open the progress comparison to see how each
  exercise changed. Statistics shows searchable exercise trends over time.

## Progress photos

Photo linking uses the Android system Photo Picker and requires a native
BLZGym build on Android 13 or later. [Android setup](android-setup.md#native-android-build)

- **Link several photos by capture date.** In Settings, tap **Auto-link
  progress pictures** and select photos from your gallery. BLZGym uses the
  capture date recorded by the camera. The result shows links added, photos
  already linked, and any photos with missing dates or read errors.
- **Choose a date manually.** Use the date arrows in Body's **Bodyweight**
  panel to select the day. Expand **Progress photos**, then tap **Add progress
  photo**. This also works for a photo without a valid capture date.
- **Browse or relink.** Tap **View progress photos** in Body to browse newest
  first, with up to five photos from one day per page. Photos are also
  available in Calendar day details and weekly or monthly summaries. If a
  linked photo becomes unavailable, use **Relink photo** in Body to select
  it again.
- **Unlink a photo.** Open its day in **Progress → Calendar**, tap the trash
  icon on the photo, and confirm **Unlink**. BLZGym stores a read-only reference,
  so the original stays in your gallery.

## Data backup

In **Settings → Data backup**, tap **Export backup** and save the JSON from
the Android share sheet somewhere you can access later. To restore or transfer
data, tap **Import backup** and pick a BLZGym `.json` or `.txt` backup file.
Imports validate the file before writing, merge its records into local data,
and skip duplicates.

Manual backups include workout templates, completed sessions, saved exercises,
bodyweight, and logged muscle soreness. They omit progress photos and their
links, session drafts, and app settings. When moving to a new phone, transfer
the gallery originals separately and relink them in BLZGym. Android Auto
Backup and device transfer can restore the database according to your Android
settings.

For a copyable example, file limits, and merge rules, see the
[backup JSON format](backup-format.md).

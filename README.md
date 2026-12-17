# BLZGym

BLZGym is an offline gym log for Android. Plan workouts, record sets, track
bodyweight and soreness, and link progress photos from your gallery. Workout
data stays on the device in SQLite, and the bundled exercise catalog works
without an app account.

The current app version is listed in [the Expo configuration](app.json).

## Features

The app guide covers workout templates, session logging and recovery, progress
views, photos, and backup and restore. [Using BLZGym](docs/using-blzgym.md)

The format reference includes a copyable JSON example, field limits, and
import merge rules. [Backup JSON format](docs/backup-format.md)

## Run on Android

Set up Expo Go for development or build the native Android app to use the
system Photo Picker. [Android setup](docs/android-setup.md)

### Regression testing

Run the fast tests and CI checks locally, or exercise the native workflows on
an Android emulator. [Regression testing guide](docs/regression-testing.md)

### Android release signing

Install or update a privately signed build on a physical phone, including the
one-time migration from the old Expo-signed app. [Android release signing guide](docs/android-release-signing.md)

## Architecture

See how navigation, local storage, progress calculations, and backups fit
together. [BLZGym architecture](ARCHITECTURE.md)

## Attribution

The bundled exercise catalog includes English metadata and instructions from
the [Exercises Dataset](https://github.com/hasaneyldrm/exercises-dataset/tree/7455efae41b330c265e7cd4b78dfa848e7ce5ebd).
See the [upstream license](src/data/exercises.LICENSE) for attribution and media terms.

The muscle diagrams use the MIT-licensed library by Eslam Elfateh.
[react-native-body-parts-anatomy](https://github.com/eslamelfateh/react-native-body-parts-anatomy)

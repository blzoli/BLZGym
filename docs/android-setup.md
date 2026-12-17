# Run BLZGym on Android

[Back to the README](../README.md)

Use Node.js 24 to match CI. Run the PowerShell commands on this page from the
repository root. Install dependencies before launching the app.

```powershell
npm.cmd ci
```

## Expo Go

Start an Android emulator with Expo Go installed, then start the development
server. Use this path to work on the app's JavaScript features.

```powershell
npm.cmd run android -- --localhost
```

## Native Android build

Set up Android Studio with the Android SDK, Platform-Tools, and a JDK. Use
`ANDROID_HOME` and `JAVA_HOME` if your shell needs the SDK or JDK paths. Start
an Android emulator or connect a phone with USB debugging enabled. Then build
and run the app.

```powershell
npx.cmd expo run:android
```

To verify progress-photo linking, use this native build on Android 13 or later.
The [app guide](using-blzgym.md#progress-photos) lists the linking and unlinking
steps.

For emulator-based checks, follow the [regression testing guide](regression-testing.md).
For first installs and updates with a private release key on a physical phone,
follow the [Android release signing guide](android-release-signing.md).

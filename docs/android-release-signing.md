# Android release signing

[Back to the README](../README.md)

## Install or update on a phone

Connect a physical Android phone to the Windows PC, enable USB debugging, and
accept the authorization prompt on the phone. Set up the Android SDK and JDK
with Platform-Tools and Build-Tools (`aapt` and `apksigner`).
[Android setup](android-setup.md)

To build the APK from source, install the project dependencies and generate
the native project if `android/` is missing. The phone build also needs
CMake 3.22.1 from Android Studio's SDK Manager and Ninja 1.12 or newer.

```powershell
npx.cmd expo prebuild --platform android --no-install
```

From the repository root, run the first command for a new installation and
the second for later updates. Pass `-Serial` to choose a phone when multiple
phones are connected, or `-Apk` to install a previously built and signed APK.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install-phone.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\update-phone.ps1
```

The scripts create a private release keystore in the Git-ignored `.signing/`
folder on first use and reuse it for future builds. Windows encrypts the
generated password for the Windows account that created it on that PC. Keep
the folder and use the same signing key for in-place updates.

## Migrate from the old Expo-signed app

This one-time migration reinstalls BLZGym and removes its local app data.

1. On the phone, use **Settings → Data backup → Export backup** and copy the
   saved JSON to your PC. Manual backups omit drafts, photo links, and
   settings. Older exports may also omit soreness logs.
   [Backup and restore](using-blzgym.md#data-backup)
2. Run `update-phone.ps1` with `-BackupPath` pointing to the saved file, or
   enter its path when prompted. The script verifies the backup and checks the
   replacement APK before it removes the old installation. Use `-SkipBackup`
   only if you intend to discard the old installation's data.
3. After the new installation, open **Settings → Data backup → Import backup**
   on the phone and select the exported file.

## Use an existing release key

To use the same key across PCs or build directly with Gradle, set all four
variables in the build shell. Keep the keystore and credentials out of Git.

| Environment variable | Value |
| --- | --- |
| `BLZGYM_KEYSTORE` | Path to the private keystore |
| `BLZGYM_KEY_ALIAS` | Alias of the release key in the keystore |
| `BLZGYM_STORE_PASSWORD` | Keystore password |
| `BLZGYM_KEY_PASSWORD` | Release key password |

An APK supplied with `-Apk` must use the configured private key. For an
in-place update, that key must also match the installed app's signing key.

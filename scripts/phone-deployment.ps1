function Get-BlzGymInstallMode {
    param([string]$InstalledSigner, [string]$ReleaseSigner, [switch]$FreshInstall)
    if (!$InstalledSigner) {
        if ($FreshInstall) { return 'Install' }
        throw 'BLZGym is not installed. Use install-phone.ps1 for the first install or to retry a cutover.'
    }
    if ($InstalledSigner -eq $ReleaseSigner) { return 'Update' }
    if ($InstalledSigner -eq $legacyBlzGymSigner) { return 'Migrate' }
    throw 'The installed app uses a different signing key. Configure that key to update it in place.'
}

function Confirm-BlzGymMigrationBackup {
    param([string]$BackupPath, [switch]$SkipBackup)
    if ($SkipBackup) { return }
    if (!$BackupPath) {
        Write-Host 'The old Expo signing key requires a one-time reinstall. Export a current backup from Settings on the phone first.'
        Write-Host 'Manual exports omit drafts, photo links, and settings. Older exports may also omit soreness logs.'
        $BackupPath = (Read-Host 'Enter the path to the saved BLZGym backup').Trim().Trim('"')
    }
    if (!$BackupPath) { throw 'A backup path is required for the reinstall.' }
    $backupFile = Get-Item -LiteralPath $BackupPath
    if ($backupFile.PSIsContainer -or $backupFile.Length -gt (512 * 1MB)) {
        throw 'Choose a BLZGym backup file within the 512 MiB import limit.'
    }
    $validator = Join-Path $PSScriptRoot 'verify-phone-backup.cjs'
    & node $validator $backupFile.FullName
    if ($LASTEXITCODE -ne 0) { throw 'The backup could not be verified. The installed app was kept.' }
    Write-Host "After the reinstall, import the backup at $($backupFile.FullName) from Settings on the phone."
}

function Invoke-BlzGymPhoneInstall {
    param([string]$Mode, [string]$ApkPath)
    $arguments = $device + @('install')
    if ($Mode -eq 'Update') { $arguments += '-r' }
    if ($Mode -eq 'Migrate') {
        # A regular adb uninstall affects every profile. Restrict the operation
        # to devices where this installation belongs only to the selected user.
        $users = @(Invoke-CheckedAdb ($device + @('shell', 'pm', 'list', 'users')) | ForEach-Object {
            if ("$_" -match 'UserInfo\{(\d+):') { $Matches[1] }
        })
        if ($phoneUser -notin $users) { throw 'Could not verify the phone profiles. The installed app was kept.' }
        foreach ($userId in $users) {
            if ($userId -eq $phoneUser) { continue }
            if (Test-BlzGymInstalled $userId) { throw 'BLZGym is also installed in another Android profile. The installed app was kept.' }
        }
        if ((Get-InstalledBlzGymSigner) -ne $legacyBlzGymSigner) {
            throw 'The installed signing certificate changed during preparation. The installed app was kept.'
        }
        Write-Host 'Replacing the old Expo-signed installation with the privately signed APK...'
        $removed = Invoke-CheckedAdb ($device + @('shell', 'pm', 'uninstall', '--user', $phoneUser, $packageName))
        if (!($removed -match '^Success\s*$')) { throw 'Android did not confirm removal of the old app.' }
    }
    try {
        $installed = Invoke-CheckedAdb ($arguments + @('--user', $phoneUser, $ApkPath))
        if (!($installed -match '^Success\s*$')) { throw 'Android did not confirm installation.' }
    } catch {
        if ($Mode -eq 'Migrate') {
            throw "Android removed the old app, but the new installation failed. Retry with install-phone.ps1 -Apk `"$ApkPath`". $($_.Exception.Message)"
        }
        throw
    }
    Write-Host 'BLZGym installed successfully.'
}

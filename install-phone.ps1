# From the project folder: powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install-phone.ps1
# Pass -Apk <path> to use a built APK, or -Serial <device-serial> to select a phone.
[CmdletBinding()]
param(
    [string]$Serial,
    [string]$Apk,
    [string]$BackupPath,
    [switch]$SkipBackup
)

& (Join-Path $PSScriptRoot 'update-phone.ps1') -FreshInstall @PSBoundParameters

# powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\update-phone.ps1
[CmdletBinding()]
param(
    [string]$Serial,
    [string]$Apk,
    [string]$BackupPath,
    [switch]$SkipBackup,
    [switch]$CheckOnly,
    [switch]$BuildOnly,
    [Parameter(DontShow)]
    [switch]$FreshInstall
)

$ErrorActionPreference = 'Stop'
if ($BuildOnly -and ($CheckOnly -or $Apk)) { throw 'Use -BuildOnly by itself or with -Serial.' }
if ($BackupPath -and $SkipBackup) { throw 'Use either -BackupPath or -SkipBackup.' }
. (Join-Path $PSScriptRoot 'scripts\phone-signing.ps1')
. (Join-Path $PSScriptRoot 'scripts\phone-deployment.ps1')
$packageName = 'com.zolgym.app'
$sdkRoot = if ($env:ANDROID_HOME) { $env:ANDROID_HOME }
    elseif ($env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT }
    else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$adb = Join-Path $sdkRoot 'platform-tools\adb.exe'
if (!(Test-Path -LiteralPath $adb)) {
    $adb = (Get-Command adb.exe -ErrorAction Stop).Source
}

function Invoke-CheckedAdb {
    param([string[]]$Arguments)
    $ErrorActionPreference = 'Continue'
    $output = & $adb @Arguments 2>&1
    if ($LASTEXITCODE -ne 0) {
        $detail = ($output | ForEach-Object { $_.ToString() }) -join ' '
        throw "adb $($Arguments -join ' ') failed ($LASTEXITCODE). $detail"
    }
    $output
}

[string[]]$selector = if ($Serial) { '-s', $Serial } else { '-d' }
try {
    $deviceSerial = ((Invoke-CheckedAdb ($selector + 'get-serialno')) -join '').Trim()
} catch {
    $selectionError = $_.Exception.Message
    $connectedDevices = (Invoke-CheckedAdb @('devices', '-l')) -join [Environment]::NewLine
    throw "$selectionError`n`n$connectedDevices`nUnlock the phone and accept the USB debugging prompt if it shows as unauthorized. If multiple phones are connected, use -Serial."
}
if (!$deviceSerial -or $deviceSerial -eq 'unknown' -or $deviceSerial -match '^emulator-') {
    throw 'Select a connected physical phone using -Serial if needed.'
}
$device = @('-s', $deviceSerial)
$phoneUser = ((Invoke-CheckedAdb ($device + @('shell', 'am', 'get-current-user'))) -join '').Trim()
if ($phoneUser -notmatch '^\d+$') { throw 'Could not identify the active Android user.' }

function Test-BlzGymInstalled {
    param([string]$UserId)
    $packages = Invoke-CheckedAdb ($device + @('shell', 'pm', 'list', 'packages', '--user', $UserId, $packageName))
    return @($packages) -contains "package:$packageName"
}

function Get-InstalledBlzGymSigner {
    $paths = Invoke-CheckedAdb ($device + @('shell', 'pm', 'path', '--user', $phoneUser, $packageName))
    $apkPaths = @($paths | ForEach-Object { if ("$_" -match '^package:(.+\.apk)$') { $Matches[1] } })
    $base = $apkPaths | Where-Object { $_ -match '/base\.apk$' } | Select-Object -First 1
    if (!$base -and $apkPaths.Count -eq 1) { $base = $apkPaths[0] }
    if (!$base) { throw 'Could not identify the base APK on the phone.' }
    $copy = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid().ToString('N') + '.apk')
    try {
        Invoke-CheckedAdb ($device + @('pull', $base, $copy)) | Out-Null
        return Get-BlzGymApkCertificate -Path $copy -ApkSigner $apkSigner -JavaHome $javaHome
    } finally {
        [IO.File]::Delete($copy)
    }
}

function Get-PhoneBuildCmake {
    $localCmake = Join-Path $PSScriptRoot '.expo\cmake-local'
    $localNinja = Join-Path $localCmake 'bin\ninja.exe'
    if ((Test-Path -LiteralPath (Join-Path $localCmake 'bin\cmake.exe')) -and (Test-Path -LiteralPath $localNinja)) {
        $version = [version]((& $localNinja --version) -replace '[^0-9.].*$', '')
        if ($version -ge [version]'1.12') { return $localCmake }
    }

    $sdkCmake = Join-Path $sdkRoot 'cmake\3.22.1'
    if (!(Test-Path -LiteralPath (Join-Path $sdkCmake 'bin\cmake.exe'))) {
        throw 'Install CMake 3.22.1 from Android Studio SDK Manager, or pass -Apk.'
    }
    $visualStudioNinja = Join-Path $env:ProgramFiles 'Microsoft Visual Studio\18\Community\Common7\IDE\CommonExtensions\Microsoft\CMake\Ninja\ninja.exe'
    $pathNinja = Get-Command ninja.exe -ErrorAction SilentlyContinue
    $ninja = @((Join-Path $sdkCmake 'bin\ninja.exe'), $visualStudioNinja, $pathNinja.Source) |
        Where-Object { $_ -and (Test-Path -LiteralPath $_) } |
        Where-Object { [version]((& $_ --version) -replace '[^0-9.].*$', '') -ge [version]'1.12' } |
        Select-Object -First 1
    if (!$ninja) { throw 'The Windows native build needs Ninja 1.12 or newer on PATH to handle long paths.' }

    New-Item -ItemType Directory -Path $localCmake -Force | Out-Null
    Copy-Item -Path (Join-Path $sdkCmake '*') -Destination $localCmake -Recurse -Force
    Copy-Item -LiteralPath $ninja -Destination $localNinja -Force
    return $localCmake
}

$isInstalled = Test-BlzGymInstalled $phoneUser
$phoneAbis = (((Invoke-CheckedAdb ($device + @('shell', 'getprop', 'ro.product.cpu.abilist'))) -join '').Trim() -split ',')
$abi = $phoneAbis[0]
if ($abi -notin @('arm64-v8a', 'armeabi-v7a', 'x86_64', 'x86')) { throw "Unsupported phone ABI: $abi" }
if ($CheckOnly) {
    if (!$isInstalled) { throw "BLZGym is not installed on $deviceSerial." }
    Write-Host "BLZGym is installed on the connected phone ($abi). Device check passed."
    return
}
if (!$isInstalled -and !$FreshInstall -and !$BuildOnly) {
    throw 'BLZGym is not installed. Use install-phone.ps1 for the first install or to retry a cutover.'
}

$buildTools = Get-ChildItem -LiteralPath (Join-Path $sdkRoot 'build-tools') -Directory |
    Where-Object { (Test-Path -LiteralPath (Join-Path $_.FullName 'apksigner.bat')) -and (Test-Path -LiteralPath (Join-Path $_.FullName 'aapt.exe')) } |
    Sort-Object Name -Descending | Select-Object -First 1
if (!$buildTools) { throw 'Android SDK build-tools with aapt and apksigner are required.' }
$apkSigner = Join-Path $buildTools.FullName 'apksigner.bat'
$aapt = Join-Path $buildTools.FullName 'aapt.exe'
$javaHome = Get-BlzGymJavaHome
$keytool = Join-Path $javaHome 'bin\keytool.exe'
$signing = Initialize-BlzGymSigning -Directory (Join-Path $PSScriptRoot '.signing') -Keytool $keytool
$releaseSigner = Get-BlzGymKeyCertificate -Signing $signing -Keytool $keytool
if ($releaseSigner -eq $legacyBlzGymSigner) { throw 'Configure a private release key before installing an APK.' }
$installedSigner = if ($isInstalled -and !$BuildOnly) { Get-InstalledBlzGymSigner }
$mode = if (!$BuildOnly) { Get-BlzGymInstallMode -InstalledSigner $installedSigner -ReleaseSigner $releaseSigner -FreshInstall:$FreshInstall }

if (!$Apk) {
    $androidDir = Join-Path $PSScriptRoot 'android'
    $gradle = Join-Path $androidDir 'gradlew.bat'
    if (!(Test-Path -LiteralPath $gradle)) { throw "Generate the native Android project before building, or pass -Apk." }

    $oldJavaHome = $env:JAVA_HOME
    $oldAndroidHome = $env:ANDROID_HOME
    $oldGradleHome = $env:GRADLE_USER_HOME
    $oldBuildNinja = $env:BLZGYM_BUILD_NINJA
    $oldSigning = @{}
    foreach ($name in 'BLZGYM_KEYSTORE', 'BLZGYM_KEY_ALIAS', 'BLZGYM_STORE_PASSWORD', 'BLZGYM_KEY_PASSWORD') {
        $oldSigning[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
    }
    $localProperties = Join-Path $androidDir 'local.properties'
    $originalProperties = $null
    $buildProperties = $null
    try {
        $env:JAVA_HOME = $javaHome
        $env:BLZGYM_KEYSTORE = $signing.Path
        $env:BLZGYM_KEY_ALIAS = $signing.Alias
        $env:BLZGYM_STORE_PASSWORD = $signing.StorePassword
        $env:BLZGYM_KEY_PASSWORD = $signing.KeyPassword
        $env:ANDROID_HOME = $sdkRoot
        if (!$env:GRADLE_USER_HOME) { $env:GRADLE_USER_HOME = Join-Path $env:USERPROFILE '.gradle' }

        $cmake = Get-PhoneBuildCmake
        $env:BLZGYM_BUILD_NINJA = (Join-Path $cmake 'bin\ninja.exe').Replace('\', '/')
        $shortPathInit = Join-Path $PSScriptRoot '.expo\phone-update-cmake.gradle'
        @'
gradle.beforeProject { project ->
  ['com.android.library', 'com.android.application'].each { plugin ->
    project.pluginManager.withPlugin(plugin) {
      project.extensions.getByName('androidComponents').finalizeDsl { android ->
        if (android.externalNativeBuild.cmake.path != null) {
          def staging = project.rootProject.file('../.expo/cxx/' + Integer.toUnsignedString(project.name.hashCode(), 36))
          android.externalNativeBuild.cmake.buildStagingDirectory = staging
          android.defaultConfig.externalNativeBuild.cmake.arguments.add(project.name == 'app' ? '-DCMAKE_OBJECT_PATH_MAX=245' : '-DCMAKE_OBJECT_PATH_MAX=175')
          android.defaultConfig.externalNativeBuild.cmake.arguments.add('-DCMAKE_MAKE_PROGRAM=' + System.getenv('BLZGYM_BUILD_NINJA'))
        }
      }
    }
  }
}
'@ | Set-Content -LiteralPath $shortPathInit -Encoding Ascii

        $propertyText = ''
        if (Test-Path -LiteralPath $localProperties) {
            $originalProperties = [IO.File]::ReadAllBytes($localProperties)
            $propertyText = [IO.File]::ReadAllText($localProperties)
        }
        $cmakeProperty = 'cmake.dir=' + $cmake.Replace('\', '/')
        $propertyText = ($propertyText -replace '(?m)^\s*cmake\.dir\s*[:=][^\r\n]*\r?\n?', '').TrimEnd()
        $buildProperties = "$propertyText`r`n$cmakeProperty`r`n"
        [IO.File]::WriteAllText($localProperties, $buildProperties)

        $gradleArgs = @('-p', $androidDir, ':app:assembleRelease', "-PreactNativeArchitectures=$abi",
            '--init-script', $shortPathInit, '--no-daemon', '--no-watch-fs')
        Write-Host "Building BLZGym for $deviceSerial ($abi)..."
        & $gradle @gradleArgs
        if ($LASTEXITCODE -ne 0) { throw 'Android build failed. No update was installed.' }
    } finally {
        if ($null -ne $buildProperties -and (Test-Path -LiteralPath $localProperties) -and
            [IO.File]::ReadAllText($localProperties) -ceq $buildProperties) {
            if ($null -ne $originalProperties) { [IO.File]::WriteAllBytes($localProperties, $originalProperties) }
            else { Remove-Item -LiteralPath $localProperties }
        }
        $env:JAVA_HOME = $oldJavaHome
        $env:ANDROID_HOME = $oldAndroidHome
        $env:GRADLE_USER_HOME = $oldGradleHome
        $env:BLZGYM_BUILD_NINJA = $oldBuildNinja
        foreach ($name in $oldSigning.Keys) {
            [Environment]::SetEnvironmentVariable($name, $oldSigning[$name], 'Process')
        }
    }
    $Apk = Join-Path $androidDir 'app\build\outputs\apk\release\app-release.apk'
}

$apkPath = (Resolve-Path -LiteralPath $Apk).ProviderPath
$apkReadLock = [IO.File]::Open($apkPath, 'Open', 'Read', 'Read')
try {
    $badging = & $aapt dump badging $apkPath
    if ($LASTEXITCODE -ne 0 -or !($badging -match "^package: name='$([regex]::Escape($packageName))'")) {
        throw "The APK could not be verified as $packageName."
    }
    if ((Get-BlzGymApkCertificate -Path $apkPath -ApkSigner $apkSigner -JavaHome $javaHome) -ne $releaseSigner) {
        throw 'The APK is not signed with the configured private BLZGym key.'
    }
    $apkAbis = @($badging | ForEach-Object {
        if ("$_" -match '^native-code: (.+)$') { $Matches[1] -split ' ' | ForEach-Object { $_.Trim("'") } }
    })
    if ($apkAbis.Count -and !($apkAbis | Where-Object { $_ -in $phoneAbis })) {
        throw 'The APK does not contain native code for this phone.'
    }

    if ($BuildOnly) {
        Write-Host "Built and verified $apkPath. No update was installed."
        return
    }

    if ($mode -eq 'Migrate') {
        $minSdk = $badging | ForEach-Object {
            if ($_ -match "^\s*(?:sdkVersion|minSdkVersion):\s*'(\d+)'\s*$") { [int]$Matches[1] }
        } | Select-Object -First 1
        $phoneSdk = ((Invoke-CheckedAdb ($device + @('shell', 'getprop', 'ro.build.version.sdk'))) -join '').Trim()
        if ($null -eq $minSdk -or $phoneSdk -notmatch '^\d+$') {
            throw 'Could not read the APK minimum or the phone Android API level. The installed app was kept.'
        }
        if ([int]$phoneSdk -lt $minSdk) {
            throw "The APK requires Android API $minSdk. The phone reports API $phoneSdk. The installed app was kept."
        }
        Confirm-BlzGymMigrationBackup -BackupPath $BackupPath -SkipBackup:$SkipBackup
    }
    Invoke-BlzGymPhoneInstall -Mode $mode -ApkPath $apkPath
    if ($mode -eq 'Migrate' -and !$SkipBackup) {
        Write-Host 'Open Settings on the phone and import the saved backup.'
    }
} finally {
    $apkReadLock.Dispose()
}

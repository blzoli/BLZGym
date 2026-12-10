$legacyBlzGymSigner = 'fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c'

function Get-BlzGymJavaHome {
    if ($env:JAVA_HOME -and (Test-Path -LiteralPath (Join-Path $env:JAVA_HOME 'bin\keytool.exe') -PathType Leaf)) {
        return $env:JAVA_HOME
    }
    $studioJdk = Join-Path $env:ProgramFiles 'Android\Android Studio\jbr'
    if (Test-Path -LiteralPath (Join-Path $studioJdk 'bin\keytool.exe') -PathType Leaf) { return $studioJdk }
    $keytool = (Get-Command keytool.exe -ErrorAction Stop).Source
    return Split-Path -Parent (Split-Path -Parent $keytool)
}

function Initialize-BlzGymSigning {
    param([string]$Directory, [string]$Keytool)

    $names = 'BLZGYM_KEYSTORE', 'BLZGYM_KEY_ALIAS', 'BLZGYM_STORE_PASSWORD', 'BLZGYM_KEY_PASSWORD'
    $configured = @($names | Where-Object { [Environment]::GetEnvironmentVariable($_, 'Process') })
    if ($configured.Count) {
        if ($configured.Count -ne $names.Count) { throw 'Set all four BLZGYM signing environment variables or clear them to use the local key.' }
        return @{
            Path = (Resolve-Path -LiteralPath $env:BLZGYM_KEYSTORE).ProviderPath
            Alias = $env:BLZGYM_KEY_ALIAS
            StorePassword = $env:BLZGYM_STORE_PASSWORD
            KeyPassword = $env:BLZGYM_KEY_PASSWORD
        }
    }

    [void][IO.Directory]::CreateDirectory($Directory)
    $store = Join-Path $Directory 'blzgym-release.p12'
    $passwordFile = Join-Path $Directory 'password.dpapi'
    $alias = 'blzgym-release'
    $creationLock = [IO.File]::Open((Join-Path $Directory 'create.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
    try {
        $storeExists = Test-Path -LiteralPath $store -PathType Leaf
        $passwordExists = Test-Path -LiteralPath $passwordFile -PathType Leaf
        if ($storeExists -ne $passwordExists) {
            throw 'The local signing files are incomplete. Restore the missing file before building an update.'
        }
        if (!$storeExists) {
            $bytes = New-Object byte[] 32
            $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
            try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
            $password = [Convert]::ToBase64String($bytes)
            $encrypted = ConvertFrom-SecureString (ConvertTo-SecureString $password -AsPlainText -Force)
            $suffix = [Guid]::NewGuid().ToString('N')
            $tempStore = Join-Path $Directory ("new-" + $suffix + '.p12')
            $tempPassword = Join-Path $Directory ("new-" + $suffix + '.dpapi')
            $previous = $env:BLZGYM_KEYTOOL_PASSWORD
            try {
                $env:BLZGYM_KEYTOOL_PASSWORD = $password
                & $Keytool -genkeypair -keystore $tempStore -storetype PKCS12 -alias $alias -keyalg RSA -keysize 3072 `
                    -validity 10000 -dname 'CN=BLZGym Release' '-storepass:env' BLZGYM_KEYTOOL_PASSWORD
                if ($LASTEXITCODE -ne 0) { throw 'Could not create the private BLZGym signing key.' }
                [IO.File]::WriteAllText($tempPassword, $encrypted)
                [IO.File]::Move($tempPassword, $passwordFile)
                try { [IO.File]::Move($tempStore, $store) } catch {
                    [IO.File]::Delete($passwordFile)
                    throw
                }
                Write-Host "Created private BLZGym signing files in $Directory."
            } finally {
                $env:BLZGYM_KEYTOOL_PASSWORD = $previous
                [IO.File]::Delete($tempStore)
                [IO.File]::Delete($tempPassword)
            }
        } else {
            try {
                $secret = ConvertTo-SecureString ([IO.File]::ReadAllText($passwordFile))
                $password = [Net.NetworkCredential]::new('', $secret).Password
            } catch {
                throw 'The signing password could not be decrypted. Use the Windows account that created it or configure your original key in the BLZGYM environment variables.'
            }
        }
        return @{ Path = $store; Alias = $alias; StorePassword = $password; KeyPassword = $password }
    } finally {
        $creationLock.Dispose()
    }
}

function Get-BlzGymKeyCertificate {
    param([hashtable]$Signing, [string]$Keytool)

    $certificate = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid().ToString('N') + '.cer')
    $previous = $env:BLZGYM_KEYTOOL_PASSWORD
    try {
        $env:BLZGYM_KEYTOOL_PASSWORD = $Signing.StorePassword
        & $Keytool -exportcert -keystore $Signing.Path -alias $Signing.Alias -file $certificate '-storepass:env' BLZGYM_KEYTOOL_PASSWORD | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'Could not read the configured signing certificate.' }
        return (Get-FileHash -LiteralPath $certificate -Algorithm SHA256).Hash.ToLowerInvariant()
    } finally {
        $env:BLZGYM_KEYTOOL_PASSWORD = $previous
        [IO.File]::Delete($certificate)
    }
}

function Get-BlzGymApkCertificate {
    param([string]$Path, [string]$ApkSigner, [string]$JavaHome)

    $ErrorActionPreference = 'Continue'
    $previous = $env:JAVA_HOME
    try {
        $env:JAVA_HOME = $JavaHome
        $output = & $ApkSigner verify --print-certs $Path 2>&1
        $status = $LASTEXITCODE
    } finally {
        $env:JAVA_HOME = $previous
    }
    if ($status -ne 0) { throw "APK signature verification failed for $Path." }
    $digests = @($output | ForEach-Object {
        if ("$_" -match '^.*Signer[^:]*: certificate SHA-256 digest:\s*([a-fA-F0-9]{64})\s*$') {
            $Matches[1].ToLowerInvariant()
        }
    } | Select-Object -Unique)
    if ($digests.Count -ne 1) { throw "Expected one verified signing certificate for $Path." }
    return $digests[0]
}

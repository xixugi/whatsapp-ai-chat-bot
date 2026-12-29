param(
    [string]$HostName = "127.0.0.1",
    [int]$Port = 5432,
    [string]$AdminUser = "postgres"
)

$ErrorActionPreference = "Stop"

function Find-Psql {
    $command = Get-Command psql -ErrorAction SilentlyContinue
    if ($command) {
        return $command.Source
    }

    $installed = Get-ChildItem "C:\Program Files\PostgreSQL" `
        -Filter psql.exe `
        -Recurse `
        -ErrorAction SilentlyContinue |
        Sort-Object FullName -Descending |
        Select-Object -First 1

    if (-not $installed) {
        throw "psql.exe tidak ditemukan. Pasang PostgreSQL client terlebih dahulu."
    }
    return $installed.FullName
}

$psql = Find-Psql
$secureAdminPassword = Read-Host "Password PostgreSQL untuk user '$AdminUser'" -AsSecureString
$adminPassword = [System.Net.NetworkCredential]::new("", $secureAdminPassword).Password

$bytes = New-Object byte[] 24
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try {
    $rng.GetBytes($bytes)
} finally {
    $rng.Dispose()
}
$appPassword = -join ($bytes | ForEach-Object { $_.ToString("x2") })

try {
    $env:PGPASSWORD = $adminPassword
    $roleSql = @"
DO `$`$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wa_bot') THEN
    CREATE ROLE wa_bot LOGIN;
  END IF;
END
`$`$;
ALTER ROLE wa_bot WITH LOGIN PASSWORD '$appPassword';
"@
    & $psql -v ON_ERROR_STOP=1 -h $HostName -p $Port -U $AdminUser -d postgres -c $roleSql
    if ($LASTEXITCODE -ne 0) {
        throw "Gagal membuat atau memperbarui role wa_bot."
    }

    $databaseExistsOutput = & $psql -v ON_ERROR_STOP=1 -h $HostName -p $Port `
        -U $AdminUser -d postgres -tAc `
        "SELECT 1 FROM pg_database WHERE datname = 'wa_bot'"
    if ($LASTEXITCODE -ne 0) {
        throw "Gagal memeriksa database wa_bot."
    }
    $databaseExists = @($databaseExistsOutput) -join ""
    if ($databaseExists.Trim() -ne "1") {
        & $psql -v ON_ERROR_STOP=1 -h $HostName -p $Port `
            -U $AdminUser -d postgres -c `
            "CREATE DATABASE wa_bot OWNER wa_bot"
        if ($LASTEXITCODE -ne 0) {
            throw "Gagal membuat database wa_bot."
        }
    } else {
        & $psql -v ON_ERROR_STOP=1 -h $HostName -p $Port `
            -U $AdminUser -d postgres -c `
            "ALTER DATABASE wa_bot OWNER TO wa_bot"
    }
} finally {
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}

$envPath = Join-Path (Get-Location) ".env"
if (-not (Test-Path $envPath)) {
    throw ".env tidak ditemukan. Salin .env.example terlebih dahulu."
}
$content = Get-Content $envPath -Raw
$databaseUrl = "postgres://wa_bot:$appPassword@$HostName`:$Port/wa_bot"
$content = [regex]::Replace(
    $content,
    "(?m)^DATABASE_URL=.*$",
    "DATABASE_URL=$databaseUrl"
)

$masterBytes = New-Object byte[] 32
$masterRng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try {
    $masterRng.GetBytes($masterBytes)
} finally {
    $masterRng.Dispose()
}
$masterKey = -join ($masterBytes | ForEach-Object { $_.ToString("x2") })
if ($content -notmatch "(?m)^MASTER_ENCRYPTION_KEY=[0-9a-fA-F]{64}$") {
    $content = [regex]::Replace(
        $content,
        "(?m)^MASTER_ENCRYPTION_KEY=.*$",
        "MASTER_ENCRYPTION_KEY=$masterKey"
    )
}
[IO.File]::WriteAllText(
    $envPath,
    $content.TrimEnd() + [Environment]::NewLine,
    [Text.UTF8Encoding]::new($false)
)

Write-Output "PostgreSQL development siap di ${HostName}:$Port."
Write-Output "DATABASE_URL dan master key development diperbarui di .env; secret tidak dicetak."

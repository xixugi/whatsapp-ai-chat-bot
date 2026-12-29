param(
    [string]$HbaPath = "C:\Program Files\PostgreSQL\19\data\pg_hba.conf",
    [string]$ServiceName = "postgresql-x64-19",
    [string]$PsqlPath = "C:\Program Files\PostgreSQL\19\bin\psql.exe",
    [int]$Port = 5432
)

$ErrorActionPreference = "Stop"

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw "Jalankan PowerShell sebagai Administrator."
}
if (-not (Test-Path $HbaPath)) {
    throw "pg_hba.conf tidak ditemukan: $HbaPath"
}
if (-not (Test-Path $PsqlPath)) {
    throw "psql.exe tidak ditemukan: $PsqlPath"
}

$backupPath = "$HbaPath.whatsapp-ai-backup"
if (Test-Path $backupPath) {
    throw "Backup auth sebelumnya masih ada: $backupPath. Pulihkan atau pindahkan file tersebut dulu."
}

$adminPasswordSecure = Read-Host "Password baru untuk PostgreSQL admin 'postgres'" -AsSecureString
$adminPasswordConfirmation = Read-Host "Konfirmasi password baru" -AsSecureString
$adminPassword = [System.Net.NetworkCredential]::new("", $adminPasswordSecure).Password
$adminConfirmation = [System.Net.NetworkCredential]::new("", $adminPasswordConfirmation).Password
if ($adminPassword -ne $adminConfirmation) {
    throw "Konfirmasi password tidak cocok."
}
if ($adminPassword.Length -lt 12) {
    throw "Password admin minimal 12 karakter."
}

$original = Get-Content $HbaPath -Raw
Copy-Item $HbaPath $backupPath

function Restore-Hba {
    if (Test-Path $backupPath) {
        [IO.File]::WriteAllText($HbaPath, $original, [Text.UTF8Encoding]::new($false))
        Restart-Service $ServiceName
        Remove-Item $backupPath -Force
    }
}

try {
    $temporary = [regex]::Replace(
        $original,
        "(?m)^(host\s+all\s+all\s+127\.0\.0\.1/32\s+)scram-sha-256\s*$",
        '${1}trust'
    )
    $temporary = [regex]::Replace(
        $temporary,
        "(?m)^(host\s+all\s+all\s+::1/128\s+)scram-sha-256\s*$",
        '${1}trust'
    )
    if ($temporary -eq $original) {
        throw "Rule SCRAM localhost yang diharapkan tidak ditemukan."
    }

    [IO.File]::WriteAllText($HbaPath, $temporary, [Text.UTF8Encoding]::new($false))
    Restart-Service $ServiceName
    Start-Sleep -Seconds 2

    $escapedPassword = $adminPassword.Replace("'", "''")
    & $PsqlPath -v ON_ERROR_STOP=1 -h 127.0.0.1 -p $Port `
        -U postgres -d postgres -c `
        "ALTER ROLE postgres WITH LOGIN PASSWORD '$escapedPassword'"
    if ($LASTEXITCODE -ne 0) {
        throw "Gagal mereset password postgres."
    }
} finally {
    Restore-Hba
}

Write-Output "Password postgres berhasil direset dan pg_hba.conf dipulihkan."
Write-Output "Jalankan kembali: bun run dev:db"

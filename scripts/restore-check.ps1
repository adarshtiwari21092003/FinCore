param([string]$TargetDatabase = 'fincore_restore_check')
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$EnvFile = Join-Path $Root '.env'
if (-not (Test-Path $EnvFile)) { throw 'Missing .env.' }
Get-Content $EnvFile | ForEach-Object {
  $line = $_.Trim()
  if ($line -and -not $line.StartsWith('#') -and $line.Contains('=')) {
    $parts = $line.Split('=', 2)
    [Environment]::SetEnvironmentVariable($parts[0].Trim(), $parts[1].Trim(), 'Process')
  }
}
if (-not $env:POSTGRES_USER -or -not $env:POSTGRES_PASSWORD -or -not $env:POSTGRES_DB) { throw 'Database settings missing in .env.' }
if ($TargetDatabase -notmatch '^[a-zA-Z][a-zA-Z0-9_]{0,62}$') { throw 'TargetDatabase must be a simple PostgreSQL identifier (letters, numbers, underscores).' }
$Latest = Get-ChildItem (Join-Path $Root 'backups') -Filter '*.dump' -File | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $Latest) { throw 'No backup found. Run scripts/backup.ps1 first.' }
$Exists = docker exec -e "PGPASSWORD=$env:POSTGRES_PASSWORD" fincore-postgres psql -U $env:POSTGRES_USER -d $env:POSTGRES_DB -tAc "SELECT 1 FROM pg_database WHERE datname='$TargetDatabase'"
if ($Exists -match '1') { throw "Database '$TargetDatabase' already exists. Choose a new target name; this script never drops databases." }
$ContainerFile = "/tmp/$($Latest.Name)"
docker cp $Latest.FullName "fincore-postgres:$ContainerFile"
if ($LASTEXITCODE -ne 0) { throw 'Could not copy backup into container.' }
docker exec -e "PGPASSWORD=$env:POSTGRES_PASSWORD" fincore-postgres createdb -U $env:POSTGRES_USER $TargetDatabase
if ($LASTEXITCODE -ne 0) { throw 'Could not create restore-check database.' }
docker exec -e "PGPASSWORD=$env:POSTGRES_PASSWORD" fincore-postgres pg_restore --no-owner -U $env:POSTGRES_USER -d $TargetDatabase $ContainerFile
if ($LASTEXITCODE -ne 0) { throw "Restore failed. The separate database '$TargetDatabase' may be partially restored; inspect it manually." }
docker exec fincore-postgres rm -f $ContainerFile | Out-Null
Write-Host "Restore check succeeded in separate database '$TargetDatabase'. Original database '$env:POSTGRES_DB' was not modified."

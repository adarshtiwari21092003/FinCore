$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$EnvFile = Join-Path $Root '.env'
if (-not (Test-Path $EnvFile)) { throw 'Missing .env. Copy .env.example to .env and configure local values first.' }
Get-Content $EnvFile | ForEach-Object {
  $line = $_.Trim()
  if ($line -and -not $line.StartsWith('#') -and $line.Contains('=')) {
    $parts = $line.Split('=', 2)
    [Environment]::SetEnvironmentVariable($parts[0].Trim(), $parts[1].Trim(), 'Process')
  }
}
if (-not $env:POSTGRES_DB -or -not $env:POSTGRES_USER -or -not $env:POSTGRES_PASSWORD) { throw 'POSTGRES_DB, POSTGRES_USER and POSTGRES_PASSWORD must be set in .env.' }
$BackupDir = Join-Path $Root 'backups'
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$Stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$Name = "fincore-$Stamp.dump"
$ContainerFile = "/tmp/$Name"
$LocalFile = Join-Path $BackupDir $Name
docker exec -e "PGPASSWORD=$env:POSTGRES_PASSWORD" fincore-postgres pg_dump -Fc -U $env:POSTGRES_USER -d $env:POSTGRES_DB -f $ContainerFile
if ($LASTEXITCODE -ne 0) { throw 'pg_dump failed.' }
docker cp "fincore-postgres:$ContainerFile" $LocalFile
if ($LASTEXITCODE -ne 0) { throw 'Could not copy backup from container.' }
docker exec fincore-postgres rm -f $ContainerFile | Out-Null
Write-Host "Backup created: $LocalFile"

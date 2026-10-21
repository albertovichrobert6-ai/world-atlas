$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$tools = Join-Path $root '.tools'
$pgData = Join-Path $root 'data\postgresql'
$bin = Get-ChildItem -Path $tools -Filter 'initdb.exe' -File -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $bin) { throw 'Локальные файлы PostgreSQL ещё не распакованы в .tools.' }
$binDir = $bin.Directory.FullName
$password = 'AtlasLocal2026'
New-Item -ItemType Directory -Force -Path (Join-Path $root 'data') | Out-Null
if (-not (Test-Path (Join-Path $pgData 'PG_VERSION'))) {
  $passwordFile = Join-Path $root 'data\pgpass.tmp'
  Set-Content -LiteralPath $passwordFile -Value $password -Encoding Ascii -NoNewline
  & $bin.FullName -D $pgData -U world_atlas --auth-local=trust --auth-host=scram-sha-256 --pwfile=$passwordFile
  if ($LASTEXITCODE -ne 0) { throw "initdb завершился с кодом $LASTEXITCODE" }
  Remove-Item -LiteralPath $passwordFile -Force
}
$env:PGPASSWORD = $password
$ready = Join-Path $binDir 'pg_isready.exe'
& $ready -h 127.0.0.1 -p 5433 -U world_atlas | Out-Null
if ($LASTEXITCODE -ne 0) {
  $log = Join-Path $root 'data\postgresql.log'
  & (Join-Path $binDir 'pg_ctl.exe') -D $pgData -l $log -o '-h 127.0.0.1 -p 5433' start
  if ($LASTEXITCODE -ne 0) { throw "Не удалось запустить PostgreSQL. См. $log" }
}
$psql = Join-Path $binDir 'psql.exe'
$dbResult = & $psql -h 127.0.0.1 -p 5433 -U world_atlas -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='world_atlas'"
$dbExists = ($dbResult -join '').Trim()
if ($dbExists -ne '1') {
  & (Join-Path $binDir 'createdb.exe') -h 127.0.0.1 -p 5433 -U world_atlas -T template0 -E UTF8 --locale=C world_atlas
  if ($LASTEXITCODE -ne 0) { throw 'Не удалось создать базу world_atlas.' }
}
$env:DATABASE_URL = "postgres://world_atlas:$password@127.0.0.1:5433/world_atlas"
Write-Host 'PostgreSQL работает на 127.0.0.1:5433 (данные остаются в C:\App\World\data).' -ForegroundColor Green

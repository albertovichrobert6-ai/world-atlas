$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $root
$nodeDir = Join-Path $root '.tools\node-v24.22.0-win-x64'
if (-not (Test-Path (Join-Path $nodeDir 'node.exe'))) { throw 'Не найдены локальные файлы Node.js в .tools.' }
$env:PATH = "$nodeDir;$env:PATH"
$startedPortableDatabase = $false
if ($env:ATLAS_SINGLE_USER_SYNC -eq '1' -and -not $env:DATABASE_URL) {
  try {
    . (Join-Path $PSScriptRoot 'start-postgres.ps1')
    $startedPortableDatabase = $true
  } catch {
    Write-Warning 'Не удалось запустить PostgreSQL. Атлас запустится с хранением данных в браузере.'
  }
}
if (-not (Test-Path (Join-Path $root 'node_modules\vite\bin\vite.js')) -or -not (Test-Path (Join-Path $root 'node_modules\unpdf\package.json'))) {
  Write-Host 'Первый запуск: устанавливаю зависимости приложения…' -ForegroundColor Cyan
  & (Join-Path $nodeDir 'npm.cmd') install
  if ($LASTEXITCODE -ne 0) { throw 'npm install завершился с ошибкой.' }
}
Write-Host 'Запускаю World Atlas…' -ForegroundColor Cyan
if (-not (Test-Path (Join-Path $root '.tools\speech\ggml-small-q5_1.bin')) -or -not (Test-Path (Join-Path $root '.tools\speech\bin\Release\whisper-cli.exe'))) {
  Write-Host 'Подготавливаю локальное распознавание речи (скачивание модели один раз)…' -ForegroundColor Cyan
  & (Join-Path $nodeDir 'node.exe') (Join-Path $root 'scripts\setup-speech.mjs')
  if ($LASTEXITCODE -ne 0) { Write-Warning 'Не удалось подготовить распознавание речи. Остальные функции атласа доступны.' }
}
try {
  & (Join-Path $nodeDir 'node.exe') (Join-Path $root 'scripts\start-source.mjs') --portable
  if ($LASTEXITCODE -ne 0) { throw "Сервер завершился с кодом $LASTEXITCODE. Проверьте зависимости и порты 4174/5173." }
} finally {
  $tools = Join-Path $root '.tools'
  $pg = Get-ChildItem -Path $tools -Filter 'pg_ctl.exe' -File -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
  $data = Join-Path $root 'data\postgresql'
  if ($startedPortableDatabase -and $pg -and (Test-Path (Join-Path $data 'PG_VERSION'))) {
    try { & $pg.FullName -D $data stop -m fast | Out-Null } catch { }
  }
}

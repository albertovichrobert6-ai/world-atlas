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
if (-not (Test-Path (Join-Path $root 'node_modules\vite\bin\vite.js'))) {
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
$process = Start-Process -FilePath $env:ComSpec -ArgumentList '/c', 'npm run dev' -WorkingDirectory $root -PassThru -NoNewWindow
try {
  $ready = $false
  for ($i = 0; $i -lt 60; $i++) {
    if ($process.HasExited) { throw "Сервер завершился с кодом $($process.ExitCode). Проверьте зависимости и порт 4174/5173." }
    $client = New-Object System.Net.Sockets.TcpClient
    try {
      $connect = $client.BeginConnect('127.0.0.1',5173,$null,$null)
      if ($connect.AsyncWaitHandle.WaitOne(1000)) { $client.EndConnect($connect); $ready = $client.Connected }
    } catch { $ready = $false } finally { $client.Close() }
    if ($ready) { break }
    Start-Sleep -Seconds 1
  }
  if (-not $ready) { throw 'Сервер не открылся за 60 секунд.' }
  Start-Process 'http://127.0.0.1:5173'
  Write-Host 'Атлас открыт. Не закрывайте это окно, пока работает приложение; Ctrl+C остановит сервер.' -ForegroundColor Green
  while (-not $process.HasExited) { Start-Sleep -Seconds 1 }
} finally {
  if (-not $process.HasExited) { Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue }
  $tools = Join-Path $root '.tools'
  $pg = Get-ChildItem -Path $tools -Filter 'pg_ctl.exe' -File -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
  $data = Join-Path $root 'data\postgresql'
  if ($startedPortableDatabase -and $pg -and (Test-Path (Join-Path $data 'PG_VERSION'))) {
    try { & $pg.FullName -D $data stop -m fast | Out-Null } catch { }
  }
}

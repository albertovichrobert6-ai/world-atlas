param([string] $InstallerPath = 'release/WorldAtlas-Setup.exe')

$ErrorActionPreference = 'Stop'
$qaRoot = Join-Path ([System.IO.Path]::GetTempPath()) ('world-atlas-installer-qa-' + [guid]::NewGuid())
$installDir = Join-Path $qaRoot 'WorldAtlas'
$installer = (Resolve-Path -LiteralPath $InstallerPath).Path
New-Item -ItemType Directory -Path $qaRoot | Out-Null

function Invoke-Installer {
  $process = Start-Process -FilePath $installer -ArgumentList '/S', "/D=$installDir" -WindowStyle Hidden -PassThru -Wait
  if ($process.ExitCode -ne 0) { throw "Installer failed with exit code $($process.ExitCode)" }
}

Invoke-Installer
$program = Join-Path $installDir 'WorldAtlas.exe'
if (-not (Test-Path -LiteralPath $program)) { throw 'Installed application was not found' }
try {
  $env:ATLAS_QA_INSTALLER = $installer
  $env:ATLAS_QA_INSTALL_DIR = $installDir
  node desktop/smoke.mjs $program
  if ($LASTEXITCODE -ne 0) { throw 'Installed application smoke test failed' }
} finally {
  Remove-Item Env:ATLAS_QA_INSTALLER,Env:ATLAS_QA_INSTALL_DIR -ErrorAction SilentlyContinue
  $uninstaller = Get-ChildItem -LiteralPath $installDir -Filter 'Uninstall*.exe' -File | Select-Object -First 1
  if ($null -eq $uninstaller) { throw 'Uninstaller was not found' }
  $process = Start-Process -FilePath $uninstaller.FullName -ArgumentList '/S' -WindowStyle Hidden -PassThru -Wait
  if ($process.ExitCode -ne 0 -or (Test-Path -LiteralPath $program)) { throw 'Silent uninstall failed' }
}
Write-Output 'Installer smoke passed: install, same-version reinstall, profile persistence, and uninstall.'

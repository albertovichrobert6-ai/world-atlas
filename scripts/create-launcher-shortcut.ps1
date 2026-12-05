$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$launcher = (Get-Item -LiteralPath (Join-Path $root 'Start World Atlas.bat')).FullName
$icon = (Get-Item -LiteralPath (Join-Path $root 'public\favicon.ico')).FullName

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut((Join-Path $root 'World Atlas.lnk'))
$shortcut.TargetPath = $launcher
$shortcut.WorkingDirectory = $root
$shortcut.IconLocation = "$icon,0"
$shortcut.Description = 'Start World Atlas'
$shortcut.Save()

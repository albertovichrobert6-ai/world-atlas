@echo off
setlocal
pushd "%~dp0" || exit /b 1

if not exist "World Atlas.lnk" powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\create-launcher-shortcut.ps1"

if exist ".tools\node-v24.22.0-win-x64\node.exe" (
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-atlas.ps1"
    if errorlevel 1 goto failed
    goto done
)

where.exe node.exe >nul 2>&1 || goto need_node
where.exe npm.cmd >nul 2>&1 || goto need_node
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" || goto need_node

if not exist "node_modules\vite\bin\vite.js" goto install_dependencies
if exist "node_modules\unpdf\package.json" goto start_app
:install_dependencies
    call npm.cmd ci
    if errorlevel 1 goto failed
:start_app
call npm.cmd start
if errorlevel 1 goto failed
goto done

:need_node
echo Install Node.js 24 LTS with npm, then reopen this file.
echo https://nodejs.org/en/download/
goto failed

:failed
echo See README.md for Windows setup instructions.
pause
popd
exit /b 1

:done
popd
exit /b 0

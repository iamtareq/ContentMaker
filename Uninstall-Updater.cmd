@echo off
rem Removes the updater helper that Install-Updater.cmd set up.
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0updater\install.ps1" -Remove
echo.
pause

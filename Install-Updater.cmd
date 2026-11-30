@echo off
rem One-time setup so the app's Update button can update this folder. Double-click to run.
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0updater\install.ps1"
echo.
pause

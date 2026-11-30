@echo off
rem Updates this folder to the latest version on GitHub without the app. Then reload the extension in chrome://extensions.
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0updater\host.ps1" -Direct
echo.
pause

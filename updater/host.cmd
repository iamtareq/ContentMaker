@echo off
rem Chrome starts this when you click Update in the app. Keep this file unchanged: an update can rewrite the folder while it runs.
powershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0host.ps1" %*

@echo off
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0installer\patch_asar.ps1" -Uninstall
echo.
pause

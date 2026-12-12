@echo off
title First-Person Mode v1.0 — Auto-Installer
color 0E
echo.
echo  =========================================================
echo   FIRST-PERSON MODE v1.0 (True FPS Camera ^& Viewmodels)
echo   1-Click Auto-Installer for SEND MORE MEN
echo  =========================================================
echo.
echo  Downloading latest release from GitHub...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop';" ^
  "$tmp=Join-Path $env:TEMP 'smm_fps_v10';" ^
  "if(Test-Path $tmp){Remove-Item $tmp -Recurse -Force};" ^
  "New-Item -ItemType Directory -Path $tmp | Out-Null;" ^
  "$zip=Join-Path $tmp 'mod.zip';" ^
  "$url='https://github.com/gerasimbodka-stack/send-more-men-first-person/releases/download/v1.0/smm-first-person-v1.0.zip';" ^
  "Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing;" ^
  "Expand-Archive -Path $zip -DestinationPath $tmp -Force;" ^
  "Write-Host '[OK] Downloaded and extracted.' -ForegroundColor Green;" ^
  "& (Join-Path $tmp 'installer\patch_asar.ps1');" ^
  "Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue"

if %ERRORLEVEL% NEQ 0 (
  echo.
  echo  [ERROR] Installation failed. Make sure SEND MORE MEN is closed and try again.
  echo  Or download manually: https://github.com/gerasimbodka-stack/send-more-men-first-person/releases
)
echo.
pause

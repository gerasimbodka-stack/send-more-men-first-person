@echo off
setlocal
title First-Person Mode - Uninstall
echo Downloading latest release from GitHub...
set "PS=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
if not exist "%PS%" set "PS=powershell.exe"
set "SMM_RESULT=0"
"%PS%" -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop';" ^
  "$tmp=Join-Path ([IO.Path]::GetTempPath()) ('smm_nap_'+[guid]::NewGuid().ToString('N'));" ^
  "New-Item -ItemType Directory -Path $tmp | Out-Null;" ^
  "try {" ^
  "  $zip=Join-Path $tmp 'mod.zip';" ^
  "  $release=Invoke-RestMethod -Uri 'https://api.github.com/repos/gerasimbodka-stack/send-more-men-first-person/releases/latest' -UseBasicParsing;" ^
  "  Invoke-WebRequest -Uri $release.zipball_url -OutFile $zip -UseBasicParsing;" ^
  "  Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory($zip,$tmp);" ^
  "  $root=(Get-ChildItem -LiteralPath $tmp -Directory | Select-Object -First 1).FullName;" ^
  "  Write-Host ('[OK] Downloaded and extracted '+$release.tag_name) -ForegroundColor Green;" ^
  "  & (Join-Path $root 'installer\patch_asar.ps1') -Uninstall;" ^
  "  if ($LASTEXITCODE) { exit $LASTEXITCODE }" ^
  "} finally { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue }"
set "SMM_RESULT=%ERRORLEVEL%"
if not "%SMM_RESULT%"=="0" (
  echo.
  echo [ERROR] Uninstall failed. See the error above.
  echo Releases: https://github.com/gerasimbodka-stack/send-more-men-first-person/releases
)
echo.
pause
exit /b %SMM_RESULT%

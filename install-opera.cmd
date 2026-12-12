@echo off
setlocal
cd /d "%~dp0"

if not exist "dist\opera\manifest.json" (
  echo Building extension packages...
  "%~dp0..\.venv\Scripts\python.exe" tools\build.py
  if errorlevel 1 pause & exit /b 1
)

set "OPERA=%LOCALAPPDATA%\Programs\Opera GX\opera.exe"
if not exist "%OPERA%" set "OPERA=%LOCALAPPDATA%\Programs\Opera\opera.exe"
if not exist "%OPERA%" set "OPERA=%ProgramFiles%\Opera\opera.exe"
if not exist "%OPERA%" set "OPERA=%ProgramFiles(x86)%\Opera\opera.exe"

if exist "%OPERA%" (
  start "" "%OPERA%" "opera://extensions"
) else (
  echo Opera not found in the usual locations. Open opera://extensions manually.
)

start "" "%~dp0dist\opera"

echo.
echo AI-Slop Firewall for Opera
echo --------------------------
echo 1. In Opera open opera://extensions
echo 2. Turn on Developer mode
echo 3. Click "Load unpacked" and select:
echo    %~dp0dist\opera
echo 4. Pin the extension and click its toolbar icon.
echo.
echo The dist\opera folder is open in Explorer.
pause

@echo off
title Xiaoying Kuaitao - playtest (stable build)
cd /d "%~dp0game"

where node >nul 2>nul
if errorlevel 1 (
  echo [!] Node.js not found. Please install it from https://nodejs.org/
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing dependencies, first run only...
  call npm install
)

netstat -ano | findstr /r /c:":4174 .*LISTENING" >nul 2>nul
if not errorlevel 1 (
  echo The playtest server is already running. Opening the browser...
  start "" http://localhost:4174/
  timeout /t 3 >nul
  exit /b 0
)

if not exist dist\index.html (
  echo Building the game, first run only...
  call npx vite build
)

echo.
echo Playtest build: only changes when a finished update is built.
echo Press F5 in the browser to load the newest finished build.
echo Close this window to stop the server.
echo.
call npx vite preview --host --port 4174 --strictPort --open
pause

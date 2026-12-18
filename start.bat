@echo off
title Xiaoying Kuaitao - dev server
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
  if errorlevel 1 (
    echo [!] npm install failed.
    pause
    exit /b 1
  )
)

netstat -ano | findstr /r /c:":5173 .*LISTENING" >nul 2>nul
if not errorlevel 1 (
  echo The game server is already running. Opening the browser...
  start "" http://localhost:5173/
  timeout /t 3 >nul
  exit /b 0
)

echo.
echo Starting game... the browser will open automatically.
echo Phones on the same Wi-Fi can use the "Network" address below.
echo Close this window to stop the server.
echo.
call npx vite --host --open
pause

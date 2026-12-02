@echo off
rem Double-click to run Campusly on the campus Wi-Fi. Guide: docs\CAMPUS_SERVER.md
title Campusly campus server
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Get it from https://nodejs.org and try again.
  pause
  exit /b 1
)
echo Keep this window open while people use Campusly. Press Ctrl+C to stop.
call npm run campus
echo.
echo Campusly has stopped. If there is an error above, read docs\CAMPUS_SERVER.md.
pause

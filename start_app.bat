@echo off
title Sword Drills - UPCI Bible Quizzing
cd /d "%~dp0"
echo ====================================================
echo   Sword Drills is starting...
echo   Local:  http://localhost:3500
echo   (LAN and Tailscale URLs print automatically below)
echo ====================================================
echo.
node server.js
pause

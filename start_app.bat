@echo off
title QuizOut Hub - UPCI Bible Quizzing
cd /d "%~dp0"
echo ====================================================
echo   QuizOut Hub is starting...
echo   Local:  http://localhost:3500
echo   (LAN and Tailscale URLs print automatically below)
echo ====================================================
echo.
node server.js
pause

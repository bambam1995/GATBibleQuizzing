@echo off
title Create Raspberry Pi Deployment Bundle - QuizOut Hub
cd /d "%~dp0"

echo ====================================================
echo   Building client & packaging QuizOut Hub for Pi 5...
echo ====================================================
call npm run build
tar -a -c -f quizout-hub-pi.zip server.js server package.json .env.example setup-pi.sh README.md start_app.bat client/dist

echo.
echo ====================================================
echo   Bundle created: quizout-hub-pi.zip
echo   Ready to deploy to Raspberry Pi 5!
echo ====================================================
pause

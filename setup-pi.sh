#!/bin/bash
set -e

echo "================================================="
echo "   Setting up QuizOut Hub on Raspberry Pi 5"
echo "================================================="

export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"

APP_DIR="$HOME/quizout-hub"
mkdir -p "$APP_DIR"
cd "$APP_DIR"

echo "1. Installing production dependencies..."
npm install --production --silent

echo "2. Ensuring PM2 is managing QuizOut Hub (Port 3500)..."
pm2 delete "quizout-hub" 2>/dev/null || true
pm2 start server.js --name "quizout-hub"
pm2 save

LAN_IP=$(hostname -I | awk '{print $1}')
echo ""
echo "================================================="
echo "   QuizOut Hub is LIVE!"
echo "   Port:      3500"
echo "   Local:     http://localhost:3500"
if [ -n "$LAN_IP" ]; then
  echo "   LAN:       http://${LAN_IP}:3500"
fi
echo "================================================="
pm2 list

# QuizOut Hub — UPCI Bible Quizzing Team App

Self-hostable, dark-mode-first full-stack web application for UPCI Bible Quizzing teams, built with **React (Vite) + Tailwind CSS**, **Node.js/Express + SQLite (`better-sqlite3`)**, and **Socket.io** real-time sync.

## Quick Access Links (Port `3500`, configurable via `.env`)
- **Local PC / Host:** `http://localhost:3500`
- **Home / Church LAN:** `http://<your-lan-ip>:3500` (printed automatically in the server startup banner)
- **Tailscale:** `http://<your-tailscale-ip>:3500`

> **Add to Home Screen (Phones):** Open the LAN or Tailscale URL in Chrome (Android) or Safari (iOS) → Share / Menu → **Add to Home Screen**. Enable **"Notify Me When Paused"** in Settings for native lock-screen alerts!

## Key Features
1. **Username/Password Auth, Team Creation & Join Codes:**
   - **Create Team (Coach):** Set up your church/team name, choose only the active divisions your church fields (`Beginner`, `Junior`, `Intermediate`, `Senior`), and generate shareable **Team Join** & **Coach Invite** codes.
   - **Join Team:** Quizzers, Parents (linking 1 or multiple kids), and Assistant Coaches self-register using the team code.
   - **Strict Role Separation:** Isolated **Quizzer**, **Parent**, and **Coach** portals scoped to each church team (`team_id`).
2. **80% by First Tournament Pacing & Parent Daily Verse Assignments:**
   - Automatically calculates each quizzer's cumulative UPCI division material (`All + Beginner`, `Junior`, `Intermediate`, `Senior`), 80% readiness target by the first upcoming tournament, and verses/day pace needed.
   - Parents and Coaches can **Auto-Pick Today** or manually **Set Today's Verses** from the child's division material, and verses auto-complete when mastered to Level 3+.
3. **5 Selectable Memorization Methods (Study Hub):**
   - **Phrase-Chaining (10x–15x):** Progressive stacking with Looking Mode (reps 1–5) and Blind Mode + Hold-to-Peek (reps 6+).
   - **Whole-Verse Drilling:** 10x read-aloud counter, blind recall typing, and exact word + punctuation verification.
   - **Write-and-Erase / First-Letter Prompts:** Live word-by-word motor feedback, 0%–100% progressive word masking, and initial-letter chips.
   - **Audio & Partner Call-and-Response:** Browser mic self-recording studio, hands-free chapter audio loop, and timed *"Repeat After Me"* partner drills.
   - **Context-First Pass:** Persistent 5W context hooks (`Who`, `What`, `Where`, `When`, `Why`) plus automatic repeated-word & similar-verse comparisons.
   - Also includes **Verse Reader** (unique words highlighting, read-aloud), **Quick Reference Sheet**, and **Flip Flashcards**.
4. **4 QuizOut-Style Review Games:**
   - **Verse Rush**, **Verse Climb** (with Boss gauntlets & 1–3 star stops), **Beat the Clock** (60s rapid fire with +3s/-5s), and **Verse Snake** (keyboard, touch swipe & mobile D-Pad), with Web Audio sound effects and daily review credit.
5. **Official-Style Mock Quiz Simulator + Auto-Sync Mastery:**
   - Division Rule Presets, `JUMP!` buzzer with 30s/5s clocks, Red vs. Blue scoreboard, per-seat Correct/Error/Foul/Quiz-Out/Error-Out stats, automatic Rebound prompt, 60s Timeout clock, auto-sync into Levels 1–4 mastery, 1-click **Undo Last Action**, and CSV/JSON export.
6. **Cross-Device Synced Parent Quoting Sessions + Paused Alerts:**
   - Every tap auto-saves to SQLite and syncs live via Socket.io. Pausing fires in-app Notifications Bell alerts, Browser Web Push (VAPID), and optional Webhook POST (Discord/Slack/ntfy/MacroDroid).
7. **Real-Time Channels, Tournament Schedule & Coach Material Importer:**
   - Role-scoped channels (`#general-announcements`, `#coaches-lounge`, `#parents-coordination`, `#quizzers-team`), tournament schedule CRUD, CSV/JSON Material Importer, and JSON Backup/Restore.

## Local Development
```bash
npm run install:all
cp .env.example .env
npm run dev
```

## Single-Command Production Start
```bash
npm run build
npm start
```
Or double-click `start_app.bat` on Windows.

## Raspberry Pi / Linux PM2 Setup
Copy the built app to your Raspberry Pi or Linux server and run:
```bash
chmod +x setup-pi.sh
./setup-pi.sh
```

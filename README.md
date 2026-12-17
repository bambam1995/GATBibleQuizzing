# QuizOut Hub — UPCI Bible Quizzing Team App

Self-hostable, cloud-ready, dark-mode-first full-stack web application for UPCI Bible Quizzing teams — designed to install cleanly as an app on **Apple iPhone / iPad (iOS)**, **Android**, and **Desktop** without requiring a Raspberry Pi.

Built with **React (Vite) + Tailwind CSS**, **Node.js/Express + SQLite (`better-sqlite3`)**, and **Socket.io** real-time sync.

---

## Option A: Cloud Hosting (No Raspberry Pi Needed — Recommended for Teams)
Deploy straight from GitHub with **automatic HTTPS** (required for iPhone/Android PWA install, microphone recording, and lock-screen Web Push alerts):

- **Render.com (1-Click Blueprint via `render.yaml`):**
  1. Push/fork this repo to GitHub and create a new **Blueprint** on Render.
  2. `render.yaml` automatically configures Node build, `/api/health` check, and a persistent `/var/data` disk (`DATA_DIR=/var/data`) for SQLite + persistent VAPID push keys.
- **Railway (`railway.json`) or Docker (`Dockerfile`):**
  - Connect your GitHub repo to Railway (attach a volume at `/data` and set `DATA_DIR=/data`), or deploy the included `Dockerfile` on Fly.io / Coolify / any VPS.

Once deployed, simply share your public HTTPS link (e.g., `https://your-team.onrender.com`) and your **Team Join Code** with parents and quizzers — no hardware needed!

## Install on Apple (iPhone / iPad) & Android
- **Apple iPhone / iPad (Safari):** Open your QuizOut Hub link in **Safari** → tap the **Share** button → tap **Add to Home Screen**. Opening from your Home Screen enables full-screen dark mode and iOS (16.4+) lock-screen **Notify Me When Paused** push alerts.
- **Android (Chrome):** Open your QuizOut Hub link in **Chrome** → tap **Install** on the top banner (or **⋮ Menu → Install app**).

---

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
   - **Audio & Partner Call-and-Response:** Cross-platform iOS/Android mic self-recording studio, hands-free chapter audio loop, and timed *"Repeat After Me"* partner drills.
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

---

## Option B: Local PC / Raspberry Pi Self-Hosting
```bash
npm run install:all
cp .env.example .env
npm run dev
```
For production (`node server.js` serving both API and React frontend on port `3500` or `PORT` from `.env`):
```bash
npm run build
npm start
```
On Windows, double-click `start_app.bat`. On Raspberry Pi / Linux with PM2, run `./setup-pi.sh`.

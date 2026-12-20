# Sword Drills — UPCI Bible Quizzing Team App

Self-hostable, cloud-ready, dark-mode-first full-stack web application for UPCI Bible Quizzing teams — designed to install cleanly as an app on **Apple iPhone / iPad (iOS)**, **Android**, and **Desktop** without requiring a Raspberry Pi.

Built with **React (Vite) + Tailwind CSS**, **Node.js/Express + SQLite (`better-sqlite3` local or `libsql` + Turso Cloud Sync)**, and **Socket.io** real-time sync.

---

## Option A: $0/Month Cloud Hosting (Render Free + Turso Cloud SQLite)
Host Sword Drills 100% free with **automatic HTTPS** and **permanent cloud-synced storage** (no data loss when Render Free sleeps, and zero Raspberry Pi hardware required):

1. **Create a free Turso database (1 minute):**
   - Sign in at **https://app.turso.tech** (free tier: 5 GB storage, 500M reads/mo).
   - Create a database (e.g., `quizout-hub`) and copy its **Database URL** (`libsql://...turso.io`) and generate a read/write **Auth Token**.
2. **Deploy Blueprint on Render (1 minute):**
   - Sign in at **https://dashboard.render.com** with GitHub → click **+ New → Blueprint**.
   - Select your repo (`render.yaml` uses **`plan: free`** automatically).
   - Paste your `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` when prompted and click **Deploy Blueprint**.
   - *Note:* Render's Free tier sleeps after 15 minutes of inactivity (~30–50s wake-up on the first visit), while **Turso keeps all users, teams, mastery progress, chat messages, and Web Push VAPID keys permanently saved**.

- **Other Cloud Options:** Railway (`railway.json`, attach `/data` volume) or Docker (`Dockerfile`) on Fly.io / Coolify / any VPS.

Once deployed, simply share your public HTTPS link (e.g., `https://quizout-hub.onrender.com`) and your **Team Join Code** with parents and quizzers!

## Install on Apple (iPhone / iPad) & Android
- **Apple iPhone / iPad (Safari):** Open your Sword Drills link in **Safari** → tap the **Share** button → tap **Add to Home Screen**. Opening from your Home Screen enables full-screen dark mode and iOS (16.4+) lock-screen **Notify Me When Paused** push alerts.
- **Android (Chrome):** Open your Sword Drills link in **Chrome** → tap **Install** on the top banner (or **⋮ Menu → Install app**).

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
4. **4 Sword Drills Review Games:**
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

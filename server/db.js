const path = require('path');
const fs = require('fs');
const { computeUniqueWordsMap } = require('./uniqueWords');
const { hashPassword } = require('./auth');
const { syncNtxUpci2027ForTeam } = require('./ntxCalendar');
const { POI_GENERAL_RULES } = require('./poiData');

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const TURSO_DATABASE_URL = (process.env.TURSO_DATABASE_URL || '').trim();
const TURSO_AUTH_TOKEN = (process.env.TURSO_AUTH_TOKEN || '').trim();
const IS_CLOUD_SYNC = Boolean(
  TURSO_DATABASE_URL &&
  !/^(off|false|local|none)$/i.test(TURSO_DATABASE_URL) &&
  process.env.DISABLE_CLOUD_SYNC !== '1'
);
const SYNC_PERIOD_SEC = Math.max(10, Number(process.env.TURSO_SYNC_PERIOD_SEC) || 30);

const DB_PATH = IS_CLOUD_SYNC
  ? path.join(DATA_DIR, 'quizout_hub_replica.db')
  : path.join(DATA_DIR, 'quizout_hub.db');
const BACKUP_JSON_PATH = path.join(DATA_DIR, 'quizout-hub.backup.json');

let lastSyncedAt = null;
let lastSyncError = null;
let syncUrlHost = null;
if (IS_CLOUD_SYNC) {
  try {
    syncUrlHost = new URL(TURSO_DATABASE_URL.replace(/^libsql:\/\//i, 'https://')).host;
  } catch (_) {
    syncUrlHost = 'turso-cloud';
  }
}

let rawDb;
let useLibsql = false;
let connectionEpoch = 0;
let txDepth = 0;

function openRawDb() {
  if (IS_CLOUD_SYNC) {
    const LibsqlDatabase = require('libsql');
    useLibsql = true;
    return new LibsqlDatabase(DB_PATH, {
      syncUrl: TURSO_DATABASE_URL,
      authToken: TURSO_AUTH_TOKEN,
      syncPeriod: 0,
      readYourWrites: true
    });
  }
  try {
    const LibsqlDatabase = require('libsql');
    useLibsql = true;
    return new LibsqlDatabase(DB_PATH);
  } catch (err) {
    useLibsql = false;
    const Database = require('better-sqlite3');
    return new Database(DB_PATH);
  }
}

rawDb = openRawDb();

function isDeadStreamError(err) {
  const msg = String(err?.message || err || '');
  return (
    /stream not found/i.test(msg) ||
    /cannot commit - no transaction is active/i.test(msg) ||
    /Hrana\(.*(404|closed|expired|reset|broken|eof|timeout|connection)/i.test(msg)
  );
}

function reconnectCloudDb() {
  if (!IS_CLOUD_SYNC) return;
  try {
    if (rawDb && typeof rawDb.close === 'function') {
      rawDb.close();
    }
  } catch (_) {}
  rawDb = openRawDb();
  connectionEpoch += 1;
  try {
    if (typeof rawDb.sync === 'function') {
      const res = rawDb.sync();
      if (!res || typeof res.then !== 'function') {
        lastSyncedAt = new Date().toISOString();
        lastSyncError = null;
      }
    }
  } catch (err) {
    lastSyncError = err.message;
    console.warn('⚠️ Cloud DB sync after reconnect warning:', err.message);
  }
  try {
    rawDb.exec('PRAGMA foreign_keys = ON;');
  } catch (_) {}
}

function withAutoReconnect(fn) {
  try {
    return fn();
  } catch (err) {
    if (IS_CLOUD_SYNC && txDepth === 0 && isDeadStreamError(err)) {
      console.warn('🔄 Reconnecting expired Turso Hrana stream:', err.message);
      reconnectCloudDb();
      return fn();
    }
    throw err;
  }
}

const normalizeArgs = (args) => (args.length === 1 && args[0] === null ? [[null]] : args);

function stripMetadata(row) {
  if (row && typeof row === 'object' && '_metadata' in row) {
    const clean = { ...row };
    delete clean._metadata;
    return clean;
  }
  return row;
}

const db = useLibsql
  ? {
      exec(sql) {
        return withAutoReconnect(() => rawDb.exec(sql));
      },
      pragma(source, options) {
        try {
          return withAutoReconnect(() => {
            if (typeof rawDb.pragma === 'function') {
              return rawDb.pragma(source, options);
            }
            const rows = rawDb.prepare(`PRAGMA ${source}`).all();
            return options && options.simple ? (rows[0] ? Object.values(rows[0])[0] : undefined) : rows;
          });
        } catch (err) {
          if (/journal_mode/i.test(source)) return [];
          throw err;
        }
      },
      prepare(sql) {
        let localEpoch = connectionEpoch;
        let pluckFlag;
        let rawFlag;
        let stmt = withAutoReconnect(() => {
          localEpoch = connectionEpoch;
          return rawDb.prepare(sql);
        });

        const getFreshStmt = () => {
          if (localEpoch !== connectionEpoch || !stmt) {
            stmt = rawDb.prepare(sql);
            if (pluckFlag !== undefined) stmt.pluck(pluckFlag);
            if (rawFlag !== undefined) stmt.raw(rawFlag);
            localEpoch = connectionEpoch;
          }
          return stmt;
        };

        return {
          run(...args) {
            return withAutoReconnect(() => {
              const res = getFreshStmt().run(...normalizeArgs(args));
              if (res && typeof res.lastInsertRowid === 'bigint') {
                res.lastInsertRowid = Number(res.lastInsertRowid);
              }
              return res;
            });
          },
          get(...args) {
            return withAutoReconnect(() => stripMetadata(getFreshStmt().get(...normalizeArgs(args))));
          },
          all(...args) {
            return withAutoReconnect(() => getFreshStmt().all(...normalizeArgs(args)).map(stripMetadata));
          },
          iterate(...args) {
            return withAutoReconnect(() => getFreshStmt().iterate(...normalizeArgs(args)));
          },
          pluck(toggle) {
            pluckFlag = toggle ?? true;
            stmt.pluck(pluckFlag);
            return this;
          },
          raw(toggle) {
            rawFlag = toggle ?? true;
            stmt.raw(rawFlag);
            return this;
          }
        };
      },
      transaction(fn) {
        const execTx = (...args) => {
          txDepth += 1;
          try {
            rawDb.exec('BEGIN');
            try {
              const result = fn(...args);
              rawDb.exec('COMMIT');
              return result;
            } catch (err) {
              try {
                rawDb.exec('ROLLBACK');
              } catch (_) {}
              throw err;
            }
          } finally {
            txDepth -= 1;
          }
        };
        return (...args) => withAutoReconnect(() => execTx(...args));
      },
      close() {
        if (typeof rawDb.close === 'function') rawDb.close();
      }
    }
  : rawDb;

async function syncCloudDb() {
  if (!IS_CLOUD_SYNC || typeof rawDb.sync !== 'function') {
    return { ok: true, mode: 'local-sqlite', lastSyncedAt: null };
  }
  const runSync = async () => {
    const res = rawDb.sync();
    if (res && typeof res.then === 'function') {
      await res;
    }
  };
  try {
    await runSync();
    lastSyncedAt = new Date().toISOString();
    lastSyncError = null;
    return { ok: true, mode: 'turso-cloud', lastSyncedAt };
  } catch (err) {
    if (isDeadStreamError(err)) {
      try {
        console.warn('🔄 Reconnecting expired Turso Hrana stream during sync:', err.message);
        reconnectCloudDb();
        lastSyncedAt = new Date().toISOString();
        lastSyncError = null;
        return { ok: true, mode: 'turso-cloud', lastSyncedAt };
      } catch (retryErr) {
        err = retryErr;
      }
    }
    lastSyncError = err.message;
    console.error('⚠️ Cloud DB sync failed:', err.message);
    return { ok: false, mode: 'turso-cloud', error: err.message, lastSyncedAt };
  }
}

function getStorageStatus() {
  return {
    mode: IS_CLOUD_SYNC ? 'turso-cloud' : 'local-sqlite',
    synced: IS_CLOUD_SYNC,
    lastSyncedAt,
    lastSyncError,
    syncUrlHost,
    syncPeriodSec: IS_CLOUD_SYNC ? SYNC_PERIOD_SEC : null
  };
}

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS teams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      join_code TEXT UNIQUE NOT NULL,
      coach_code TEXT UNIQUE NOT NULL,
      active_divisions_json TEXT NOT NULL DEFAULT '["Beginner","Junior","Intermediate","Experienced"]',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL DEFAULT 1,
      name TEXT NOT NULL,
      username TEXT UNIQUE,
      password_hash TEXT,
      password_salt TEXT,
      parent_pin_hash TEXT,
      parent_pin_salt TEXT,
      role TEXT NOT NULL CHECK(role IN ('quizzer', 'parent', 'coach')),
      linked_quizzer_id INTEGER,
      division TEXT DEFAULT 'Intermediate',
      avatar_color TEXT DEFAULT '#6366f1',
      has_own_login INTEGER NOT NULL DEFAULT 1,
      default_mem_method TEXT NOT NULL DEFAULT 'phrase-chain',
      notification_webhook_url TEXT,
      push_subscription_json TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS parent_quizzer_links (
      parent_id INTEGER NOT NULL,
      quizzer_id INTEGER NOT NULL,
      created_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (parent_id, quizzer_id),
      FOREIGN KEY (parent_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (quizzer_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS auth_sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      created_at TEXT DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS verse_context_notes (
      verse_id INTEGER PRIMARY KEY,
      who_text TEXT DEFAULT '',
      what_text TEXT DEFAULT '',
      where_text TEXT DEFAULT '',
      when_text TEXT DEFAULT '',
      why_text TEXT DEFAULT '',
      hooks_text TEXT DEFAULT '',
      updated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (verse_id) REFERENCES verses(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS game_scores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      game_type TEXT NOT NULL CHECK(game_type IN ('rush', 'climb', 'clock', 'snake', 'jumpword', 'crossref', 'uniquebeg', 'buzzer', 'quotecomp', 'accordingto', 'referee')),
      score INTEGER NOT NULL DEFAULT 0,
      verses_completed INTEGER NOT NULL DEFAULT 0,
      max_streak INTEGER NOT NULL DEFAULT 0,
      accuracy_pct INTEGER NOT NULL DEFAULT 100,
      played_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS verse_climb_progress (
      user_id INTEGER NOT NULL,
      stop_key TEXT NOT NULL,
      stars INTEGER NOT NULL DEFAULT 0 CHECK(stars BETWEEN 0 AND 3),
      best_score INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, stop_key),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS verses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      book TEXT NOT NULL,
      chapter INTEGER NOT NULL,
      verse INTEGER NOT NULL,
      text TEXT NOT NULL,
      unique_words TEXT DEFAULT '[]',
      division_tag TEXT DEFAULT 'All',
      UNIQUE(book, chapter, verse)
    );

    CREATE TABLE IF NOT EXISTS quizzer_progress (
      quizzer_id INTEGER NOT NULL,
      verse_id INTEGER NOT NULL,
      mastery_level INTEGER NOT NULL DEFAULT 1 CHECK(mastery_level BETWEEN 1 AND 4),
      correct_streak INTEGER NOT NULL DEFAULT 0,
      total_correct INTEGER NOT NULL DEFAULT 0,
      total_errors INTEGER NOT NULL DEFAULT 0,
      last_quizzed_at TEXT,
      updated_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (quizzer_id, verse_id),
      FOREIGN KEY (quizzer_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (verse_id) REFERENCES verses(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS division_presets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      question_count INTEGER NOT NULL DEFAULT 20,
      points_correct INTEGER NOT NULL DEFAULT 20,
      points_error INTEGER NOT NULL DEFAULT -10,
      team_error_threshold INTEGER NOT NULL DEFAULT 3,
      foul_penalty INTEGER NOT NULL DEFAULT -5,
      foul_threshold INTEGER NOT NULL DEFAULT 2,
      quiz_out_correct INTEGER NOT NULL DEFAULT 4,
      error_out_errors INTEGER NOT NULL DEFAULT 3,
      third_quizzer_bonus INTEGER NOT NULL DEFAULT 10,
      fourth_quizzer_bonus INTEGER NOT NULL DEFAULT 10,
      fifth_quizzer_bonus INTEGER NOT NULL DEFAULT 10,
      answer_timer_sec INTEGER NOT NULL DEFAULT 30,
      jump_timer_sec INTEGER NOT NULL DEFAULT 5,
      timeouts_per_team INTEGER NOT NULL DEFAULT 2,
      timeout_duration_sec INTEGER NOT NULL DEFAULT 60
    );

    CREATE TABLE IF NOT EXISTS matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL DEFAULT 1,
      division TEXT NOT NULL DEFAULT 'Intermediate',
      red_team_name TEXT NOT NULL DEFAULT 'Red Team',
      blue_team_name TEXT NOT NULL DEFAULT 'Blue Team',
      red_score INTEGER NOT NULL DEFAULT 0,
      blue_score INTEGER NOT NULL DEFAULT 0,
      red_errors INTEGER NOT NULL DEFAULT 0,
      blue_errors INTEGER NOT NULL DEFAULT 0,
      red_fouls INTEGER NOT NULL DEFAULT 0,
      blue_fouls INTEGER NOT NULL DEFAULT 0,
      red_timeouts_left INTEGER NOT NULL DEFAULT 2,
      blue_timeouts_left INTEGER NOT NULL DEFAULT 2,
      current_question INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'active',
      rules_json TEXT NOT NULL DEFAULT '{}',
      roster_json TEXT NOT NULL DEFAULT '{}',
      meta_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS match_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id INTEGER NOT NULL,
      question_number INTEGER NOT NULL DEFAULT 1,
      team TEXT,
      quizzer_id INTEGER,
      quizzer_name TEXT,
      verse_id INTEGER,
      result TEXT NOT NULL,
      foul_type TEXT,
      question_type TEXT DEFAULT 'Question',
      points_delta INTEGER NOT NULL DEFAULT 0,
      response_time_sec REAL,
      prev_level INTEGER,
      prev_streak INTEGER,
      new_level INTEGER,
      prev_match_state_json TEXT,
      notes TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS quoting_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL DEFAULT 1,
      quizzer_id INTEGER NOT NULL,
      active_parent_id INTEGER,
      material_scope TEXT NOT NULL,
      verse_queue_json TEXT NOT NULL DEFAULT '[]',
      current_index INTEGER NOT NULL DEFAULT 0,
      word_cursor INTEGER NOT NULL DEFAULT -1,
      results_json TEXT NOT NULL DEFAULT '{}',
      mode TEXT NOT NULL DEFAULT 'standard',
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'paused', 'completed')),
      updated_at TEXT DEFAULT (datetime('now')),
      updated_by_name TEXT,
      FOREIGN KEY (quizzer_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS channels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL DEFAULT 1,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT,
      allowed_roles_json TEXT NOT NULL DEFAULT '["coach","parent","quizzer"]',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel_id INTEGER NOT NULL,
      sender_id INTEGER NOT NULL,
      sender_name TEXT NOT NULL,
      sender_role TEXT NOT NULL,
      content TEXT NOT NULL,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      edited_at TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (channel_id) REFERENCES channels(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS message_reactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      message_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      user_name TEXT NOT NULL,
      emoji TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE(message_id, user_id, emoji),
      FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_message_reactions_msg ON message_reactions(message_id);

    CREATE TABLE IF NOT EXISTS tournaments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL DEFAULT 1,
      name TEXT NOT NULL,
      date TEXT NOT NULL,
      location TEXT NOT NULL,
      divisions TEXT NOT NULL,
      material_coverage TEXT NOT NULL,
      arrival_time TEXT NOT NULL,
      notes TEXT DEFAULT '',
      packing_list TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS weekly_goals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL DEFAULT 1,
      title TEXT NOT NULL,
      verse_range TEXT NOT NULL,
      target_level INTEGER NOT NULL DEFAULT 3,
      due_date TEXT NOT NULL,
      assigned_by TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      deep_link TEXT,
      session_id INTEGER,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS daily_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL DEFAULT 1,
      quizzer_id INTEGER NOT NULL,
      verse_id INTEGER NOT NULL,
      assigned_date TEXT NOT NULL,
      assigned_by_id INTEGER NOT NULL,
      assigned_by_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'completed')),
      notes TEXT DEFAULT '',
      completed_at TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE(quizzer_id, verse_id, assigned_date),
      FOREIGN KEY (quizzer_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (verse_id) REFERENCES verses(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS channel_notification_prefs (
      user_id INTEGER NOT NULL,
      channel_id INTEGER NOT NULL,
      notify_enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, channel_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (channel_id) REFERENCES channels(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      endpoint TEXT NOT NULL UNIQUE,
      subscription_json TEXT NOT NULL,
      device_label TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id);

    CREATE TABLE IF NOT EXISTS rule_manual_files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL DEFAULT 1,
      division_key TEXT NOT NULL CHECK(division_key IN ('junior', 'senior')),
      format TEXT NOT NULL CHECK(format IN ('pdf', 'docx')),
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      content_base64 TEXT NOT NULL,
      uploaded_by TEXT NOT NULL,
      uploaded_at TEXT DEFAULT (datetime('now')),
      UNIQUE(team_id, division_key, format)
    );

    CREATE TABLE IF NOT EXISTS question_sets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL DEFAULT 1,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Question Set',
      division TEXT NOT NULL DEFAULT 'All',
      notes TEXT DEFAULT '',
      filename TEXT NOT NULL,
      format TEXT NOT NULL CHECK(format IN ('pdf', 'doc', 'docx', 'rtf', 'manual')),
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      content_base64 TEXT DEFAULT '',
      extracted_text TEXT DEFAULT '',
      questions_json TEXT NOT NULL DEFAULT '[]',
      question_count INTEGER NOT NULL DEFAULT 0,
      uploaded_by_id INTEGER,
      uploaded_by_name TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_question_sets_team ON question_sets(team_id);

    CREATE TABLE IF NOT EXISTS points_of_interpretation (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL DEFAULT 1,
      division TEXT NOT NULL DEFAULT 'Experienced',
      season TEXT NOT NULL DEFAULT '2027',
      category TEXT NOT NULL DEFAULT 'General Rule',
      reference TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      ruling TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL DEFAULT 'UPCI Youth Ministries',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_poi_team ON points_of_interpretation(team_id);

    CREATE TABLE IF NOT EXISTS poi_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL DEFAULT 1,
      division TEXT NOT NULL DEFAULT 'Experienced',
      season TEXT NOT NULL DEFAULT '2027',
      title TEXT NOT NULL,
      filename TEXT NOT NULL,
      format TEXT NOT NULL CHECK(format IN ('pdf', 'doc', 'docx', 'rtf')),
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      content_base64 TEXT NOT NULL DEFAULT '',
      extracted_text TEXT NOT NULL DEFAULT '',
      uploaded_by TEXT NOT NULL,
      uploaded_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_poi_docs_team ON poi_documents(team_id);

    CREATE TABLE IF NOT EXISTS daily_study_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL DEFAULT 1,
      quizzer_id INTEGER NOT NULL,
      assigned_date TEXT NOT NULL,
      task_type TEXT NOT NULL CHECK(task_type IN ('chapter', 'game')),
      title TEXT NOT NULL,
      chapter INTEGER,
      game_type TEXT,
      scope_json TEXT NOT NULL DEFAULT '{}',
      notes TEXT DEFAULT '',
      assigned_by_id INTEGER NOT NULL,
      assigned_by_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'completed')),
      completed_at TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (quizzer_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_daily_study_tasks_quizzer_date ON daily_study_tasks(quizzer_id, assigned_date);

    CREATE TABLE IF NOT EXISTS activity_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL DEFAULT 1,
      quizzer_id INTEGER NOT NULL,
      actor_id INTEGER,
      actor_name TEXT NOT NULL DEFAULT '',
      actor_role TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL CHECK(category IN ('game', 'quoting', 'study', 'level', 'assignment')),
      title TEXT NOT NULL,
      details TEXT DEFAULT '',
      meta_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (quizzer_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_activity_log_team_quizzer ON activity_log(team_id, quizzer_id, created_at);
  `);
  if (!IS_CLOUD_SYNC) {
    try {
      db.pragma('journal_mode = WAL');
    } catch (_) {}
  }
  db.pragma('foreign_keys = ON');
  migrateExistingUsers();
  migrateTeamsAndParentLinks();
  migrateGameScoresConstraint();
  migrateDivisionPresetsToJuniorSenior();
  migrateSeniorSubDivisionToExperienced();
  migrateJuniorPresetsTo2027Upci();
  migrateSeniorPresetsTo2027Upci();
  migrateNtxUpci2027Tournaments();
}

function migrateNtxUpci2027Tournaments(targetDb = db) {
  try {
    const flag = targetDb.prepare("SELECT value FROM app_config WHERE key = 'ntx_upci_2027_tournaments_v2'").get();
    if (flag && flag.value === '1') return;
  } catch (_) {}

  try {
    const teams = targetDb.prepare('SELECT id FROM teams').all();
    for (const t of teams) {
      syncNtxUpci2027ForTeam(targetDb, t.id, { replaceLegacy: true, updateExisting: true });
    }
    targetDb.prepare(`
      INSERT INTO app_config (key, value, updated_at)
      VALUES ('ntx_upci_2027_tournaments_v1', '1', datetime('now'))
      ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')
    `).run();
    targetDb.prepare(`
      INSERT INTO app_config (key, value, updated_at)
      VALUES ('ntx_upci_2027_tournaments_v2', '1', datetime('now'))
      ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')
    `).run();
  } catch (err) {
    console.warn('⚠️ NTX UPCI 2027 tournament migration warning:', err.message);
  }
}

function migrateJuniorPresetsTo2027Upci(targetDb = db) {
  try {
    const flag = targetDb.prepare("SELECT value FROM app_config WHERE key = 'upci_junior_2027_v3'").get();
    if (flag && flag.value === '1') return;
  } catch (_) {}

  targetDb.prepare(`
    INSERT INTO division_presets (
      id, name, question_count, points_correct, points_error, team_error_threshold,
      foul_penalty, foul_threshold, quiz_out_correct, error_out_errors,
      third_quizzer_bonus, fourth_quizzer_bonus, fifth_quizzer_bonus,
      answer_timer_sec, jump_timer_sec, timeouts_per_team, timeout_duration_sec
    ) VALUES ('junior', 'Junior (UPCI)', 15, 20, -10, 1, -5, 1, 6, 5, 0, 0, 0, 30, 5, 2, 60)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      question_count = excluded.question_count,
      points_correct = excluded.points_correct,
      points_error = excluded.points_error,
      team_error_threshold = excluded.team_error_threshold,
      foul_penalty = excluded.foul_penalty,
      foul_threshold = excluded.foul_threshold,
      quiz_out_correct = excluded.quiz_out_correct,
      error_out_errors = excluded.error_out_errors,
      third_quizzer_bonus = excluded.third_quizzer_bonus,
      fourth_quizzer_bonus = excluded.fourth_quizzer_bonus,
      fifth_quizzer_bonus = excluded.fifth_quizzer_bonus,
      answer_timer_sec = excluded.answer_timer_sec,
      jump_timer_sec = excluded.jump_timer_sec,
      timeouts_per_team = excluded.timeouts_per_team,
      timeout_duration_sec = excluded.timeout_duration_sec
  `).run();

  targetDb.prepare(`
    INSERT INTO app_config (key, value, updated_at)
    VALUES ('upci_junior_2027_v3', '1', datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')
  `).run();
}

function migrateSeniorPresetsTo2027Upci(targetDb = db) {
  try {
    const flag = targetDb.prepare("SELECT value FROM app_config WHERE key = 'upci_senior_2027_v1'").get();
    if (flag && flag.value === '1') return;
  } catch (_) {}

  targetDb.prepare(`
    INSERT INTO division_presets (
      id, name, question_count, points_correct, points_error, team_error_threshold,
      foul_penalty, foul_threshold, quiz_out_correct, error_out_errors,
      third_quizzer_bonus, fourth_quizzer_bonus, fifth_quizzer_bonus,
      answer_timer_sec, jump_timer_sec, timeouts_per_team, timeout_duration_sec
    ) VALUES ('senior', 'Senior (UPCI)', 20, 20, -10, 1, -5, 1, 8, 5, 0, 0, 0, 30, 5, 2, 60)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      question_count = excluded.question_count,
      points_correct = excluded.points_correct,
      points_error = excluded.points_error,
      team_error_threshold = excluded.team_error_threshold,
      foul_penalty = excluded.foul_penalty,
      foul_threshold = excluded.foul_threshold,
      quiz_out_correct = excluded.quiz_out_correct,
      error_out_errors = excluded.error_out_errors,
      third_quizzer_bonus = excluded.third_quizzer_bonus,
      fourth_quizzer_bonus = excluded.fourth_quizzer_bonus,
      fifth_quizzer_bonus = excluded.fifth_quizzer_bonus,
      answer_timer_sec = excluded.answer_timer_sec,
      jump_timer_sec = excluded.jump_timer_sec,
      timeouts_per_team = excluded.timeouts_per_team,
      timeout_duration_sec = excluded.timeout_duration_sec
  `).run();

  targetDb.prepare(`
    INSERT INTO app_config (key, value, updated_at)
    VALUES ('upci_senior_2027_v1', '1', datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')
  `).run();
}

function migrateSeniorSubDivisionToExperienced(targetDb = db) {
  try {
    const flag = targetDb.prepare("SELECT value FROM app_config WHERE key = 'subdivision_experienced_v1'").get();
    if (flag && flag.value === '1') return;
  } catch (_) {}

  // 1. Update teams.active_divisions_json ('Senior' -> 'Experienced', deduplicated)
  const teams = targetDb.prepare('SELECT id, active_divisions_json FROM teams').all();
  const updTeam = targetDb.prepare('UPDATE teams SET active_divisions_json = ? WHERE id = ?');
  for (const t of teams) {
    try {
      const arr = JSON.parse(t.active_divisions_json || '[]');
      if (Array.isArray(arr) && arr.some((d) => String(d).toLowerCase() === 'senior')) {
        const mapped = [...new Set(arr.map((d) => (String(d).toLowerCase() === 'senior' ? 'Experienced' : d)))];
        updTeam.run(JSON.stringify(mapped), t.id);
      }
    } catch (_) {}
  }

  // 2. Update users.division ('Senior' -> 'Experienced')
  targetDb.exec("UPDATE users SET division = 'Experienced' WHERE LOWER(division) = 'senior'");

  // 3. Update verses.division_tag ('Senior' token -> 'Experienced')
  const taggedVerses = targetDb.prepare("SELECT id, division_tag FROM verses WHERE division_tag LIKE '%Senior%'").all();
  const updVerse = targetDb.prepare('UPDATE verses SET division_tag = ? WHERE id = ?');
  for (const v of taggedVerses) {
    const parts = String(v.division_tag || '')
      .split(',')
      .map((s) => (s.trim().toLowerCase() === 'senior' ? 'Experienced' : s.trim()))
      .filter(Boolean);
    updVerse.run([...new Set(parts)].join(','), v.id);
  }

  // 4. Update tournaments.divisions
  const tourneys = targetDb.prepare("SELECT id, divisions FROM tournaments WHERE divisions LIKE '%Senior%'").all();
  const updTourney = targetDb.prepare('UPDATE tournaments SET divisions = ? WHERE id = ?');
  for (const tr of tourneys) {
    updTourney.run(String(tr.divisions).replace(/\bSenior\b/g, 'Experienced'), tr.id);
  }

  // 5. Update active_season countsByDivision key if present
  try {
    const seasonRow = targetDb.prepare("SELECT value FROM app_config WHERE key = 'active_season'").get();
    if (seasonRow?.value) {
      const parsed = JSON.parse(seasonRow.value);
      if (parsed?.countsByDivision && parsed.countsByDivision.Senior !== undefined) {
        parsed.countsByDivision.Experienced = parsed.countsByDivision.Senior;
        delete parsed.countsByDivision.Senior;
        targetDb.prepare("UPDATE app_config SET value = ?, updated_at = datetime('now') WHERE key = 'active_season'").run(
          JSON.stringify(parsed)
        );
      }
    }
  } catch (_) {}

  targetDb.prepare(`
    INSERT INTO app_config (key, value, updated_at)
    VALUES ('subdivision_experienced_v1', '1', datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')
  `).run();
}

function migrateDivisionPresetsToJuniorSenior(targetDb = db) {
  try {
    const flagRow = targetDb.prepare("SELECT value FROM app_config WHERE key = 'upci_presets_v2'").get();
    if (flagRow && flagRow.value === '1') return;
  } catch (_) {}

  targetDb.exec("DELETE FROM division_presets WHERE id NOT IN ('junior', 'senior')");

  const upsert = targetDb.prepare(`
    INSERT INTO division_presets (
      id, name, question_count, points_correct, points_error, team_error_threshold,
      foul_penalty, foul_threshold, quiz_out_correct, error_out_errors,
      third_quizzer_bonus, fourth_quizzer_bonus, fifth_quizzer_bonus,
      answer_timer_sec, jump_timer_sec, timeouts_per_team, timeout_duration_sec
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      question_count = excluded.question_count,
      points_correct = excluded.points_correct,
      points_error = excluded.points_error,
      team_error_threshold = excluded.team_error_threshold,
      foul_penalty = excluded.foul_penalty,
      foul_threshold = excluded.foul_threshold,
      quiz_out_correct = excluded.quiz_out_correct,
      error_out_errors = excluded.error_out_errors,
      third_quizzer_bonus = excluded.third_quizzer_bonus,
      fourth_quizzer_bonus = excluded.fourth_quizzer_bonus,
      fifth_quizzer_bonus = excluded.fifth_quizzer_bonus,
      answer_timer_sec = excluded.answer_timer_sec,
      jump_timer_sec = excluded.jump_timer_sec,
      timeouts_per_team = excluded.timeouts_per_team,
      timeout_duration_sec = excluded.timeout_duration_sec
  `);

  // Official UPCI Junior (JBQ 2027 V2) & Senior (SBQ 2027) Division Presets
  upsert.run('junior', 'Junior (UPCI)', 15, 20, -10, 1, -5, 1, 6, 5, 0, 0, 0, 30, 5, 2, 60);
  upsert.run('senior', 'Senior (UPCI)', 20, 20, -10, 1, -5, 1, 8, 5, 0, 0, 0, 30, 5, 2, 60);

  targetDb.prepare(`
    INSERT INTO app_config (key, value, updated_at)
    VALUES ('upci_presets_v2', '1', datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')
  `).run();
}

function migrateGameScoresConstraint(targetDb = db) {
  const row = targetDb.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'game_scores'").get();
  if (
    !row ||
    !row.sql ||
    (row.sql.includes("'uniquebeg'") &&
      row.sql.includes("'buzzer'") &&
      row.sql.includes("'quotecomp'") &&
      row.sql.includes("'accordingto'") &&
      row.sql.includes("'referee'"))
  ) return;

  targetDb.pragma('foreign_keys = OFF');
  try {
    targetDb.exec(`
      CREATE TABLE game_scores_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        game_type TEXT NOT NULL CHECK(game_type IN ('rush', 'climb', 'clock', 'snake', 'jumpword', 'crossref', 'uniquebeg', 'buzzer', 'quotecomp', 'accordingto', 'referee')),
        score INTEGER NOT NULL DEFAULT 0,
        verses_completed INTEGER NOT NULL DEFAULT 0,
        max_streak INTEGER NOT NULL DEFAULT 0,
        accuracy_pct INTEGER NOT NULL DEFAULT 100,
        played_at TEXT DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      INSERT INTO game_scores_new (id, user_id, game_type, score, verses_completed, max_streak, accuracy_pct, played_at)
      SELECT id, user_id, game_type, score, verses_completed, max_streak, accuracy_pct, played_at FROM game_scores;
      DROP TABLE game_scores;
      ALTER TABLE game_scores_new RENAME TO game_scores;
    `);
  } finally {
    targetDb.pragma('foreign_keys = ON');
  }
}

function migrateTeamsAndParentLinks() {
  const teamCount = db.prepare('SELECT COUNT(*) as c FROM teams').get().c;
  if (teamCount === 0) {
    db.prepare(`
      INSERT INTO teams (id, name, join_code, coach_code, active_divisions_json)
      VALUES (1, 'GAT Bible Quizzing', 'GAT-2026', 'COACH-2026', ?)
    `).run(JSON.stringify(['Beginner', 'Junior', 'Intermediate', 'Experienced']));
  }

  for (const tbl of ['users', 'channels', 'tournaments', 'weekly_goals', 'matches', 'quoting_sessions']) {
    const cols = db.prepare(`PRAGMA table_info(${tbl})`).all().map((c) => c.name);
    if (!cols.includes('team_id')) {
      db.exec(`ALTER TABLE ${tbl} ADD COLUMN team_id INTEGER DEFAULT 1`);
      db.exec(`UPDATE ${tbl} SET team_id = 1 WHERE team_id IS NULL`);
    }
  }
  {
    const matchCols = db.prepare('PRAGMA table_info(matches)').all().map((c) => c.name);
    if (!matchCols.includes('meta_json')) {
      db.exec("ALTER TABLE matches ADD COLUMN meta_json TEXT NOT NULL DEFAULT '{}'");
    }
  }
  {
    const msgCols = db.prepare('PRAGMA table_info(messages)').all().map((c) => c.name);
    if (!msgCols.includes('edited_at')) {
      db.exec('ALTER TABLE messages ADD COLUMN edited_at TEXT');
    }
  }

  // Backfill parent_quizzer_links from legacy users.linked_quizzer_id
  const parents = db.prepare("SELECT id, linked_quizzer_id FROM users WHERE role = 'parent' AND linked_quizzer_id IS NOT NULL").all();
  const insLink = db.prepare('INSERT OR IGNORE INTO parent_quizzer_links (parent_id, quizzer_id) VALUES (?, ?)');
  for (const p of parents) {
    insLink.run(p.id, p.linked_quizzer_id);
  }

  // Backfill multi-device push_subscriptions from legacy users.push_subscription_json
  try {
    const legacySubs = db.prepare(
      "SELECT id, push_subscription_json FROM users WHERE push_subscription_json IS NOT NULL AND TRIM(push_subscription_json) != ''"
    ).all();
    const insPush = db.prepare(
      'INSERT OR IGNORE INTO push_subscriptions (user_id, endpoint, subscription_json, device_label) VALUES (?, ?, ?, ?)'
    );
    for (const row of legacySubs) {
      try {
        const parsed = JSON.parse(row.push_subscription_json);
        if (parsed && typeof parsed.endpoint === 'string' && parsed.endpoint.trim()) {
          insPush.run(row.id, parsed.endpoint.trim(), row.push_subscription_json, 'Saved Device');
        }
      } catch (_) {}
    }
  } catch (_) {}
}

function generateTeamCode(prefix = 'TEAM') {
  const clean = String(prefix || 'TEAM')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6) || 'TEAM';
  for (let i = 0; i < 30; i++) {
    const num = Math.floor(1000 + Math.random() * 9000);
    const code = `${clean}-${num}`;
    const clash = db.prepare('SELECT id FROM teams WHERE UPPER(join_code) = ? OR UPPER(coach_code) = ?').get(code, code);
    if (!clash) return code;
  }
  return `${clean}-${Date.now().toString().slice(-5)}`;
}

function ensureDefaultPointsOfInterpretation(teamId) {
  const tid = Number(teamId) || 1;
  const row = db.prepare(
    'SELECT COUNT(*) AS c FROM points_of_interpretation WHERE team_id = ? AND is_default = 1'
  ).get(tid);
  if (row && Number(row.c) > 0) return;

  const ins = db.prepare(`
    INSERT INTO points_of_interpretation (
      team_id, division, season, category, reference, title, ruling, is_default, created_by
    ) VALUES (?, 'Experienced', '2027', ?, '', ?, ?, 1, 'UPCI Youth Ministries')
  `);
  for (const rule of POI_GENERAL_RULES) {
    ins.run(tid, rule.category, rule.title, rule.ruling);
  }
}

function createDefaultTeamChannels(teamId, coachId, coachName, teamName) {
  const insertChannel = db.prepare(
    'INSERT INTO channels (team_id, slug, name, description, allowed_roles_json) VALUES (?, ?, ?, ?, ?)'
  );
  const chGeneral = insertChannel.run(
    teamId,
    `t${teamId}-general-announcements`,
    '#general-announcements',
    'Team-wide tournament updates, schedules, and pinned announcements.',
    JSON.stringify(['coach', 'parent', 'quizzer'])
  ).lastInsertRowid;
  insertChannel.run(
    teamId,
    `t${teamId}-coaches-lounge`,
    '#coaches-lounge',
    'Coaches only — strategy, seat lineups, and material planning.',
    JSON.stringify(['coach'])
  );
  insertChannel.run(
    teamId,
    `t${teamId}-parents-coordination`,
    '#parents-coordination',
    'Parents & Coaches — carpooling, tournament snacks, hotels, and quoting handoffs.',
    JSON.stringify(['coach', 'parent'])
  );
  insertChannel.run(
    teamId,
    `t${teamId}-quizzers-team`,
    '#quizzers-team',
    'Quizzers & Coaches — encouragement, daily streaks, and study check-ins!',
    JSON.stringify(['coach', 'quizzer'])
  );

  db.prepare(
    'INSERT INTO messages (channel_id, sender_id, sender_name, sender_role, content, is_pinned) VALUES (?, ?, ?, ?, ?, 1)'
  ).run(
    chGeneral,
    coachId,
    coachName,
    'coach',
    `Welcome to ${teamName} on Sword Drills! Share your Team Join Code with parents and quizzers so everyone can link up.`
  );
}

function migrateExistingUsers() {
  const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!cols.includes('username')) {
    db.exec('ALTER TABLE users ADD COLUMN username TEXT');
  }
  if (!cols.includes('password_hash')) {
    db.exec('ALTER TABLE users ADD COLUMN password_hash TEXT');
  }
  if (!cols.includes('password_salt')) {
    db.exec('ALTER TABLE users ADD COLUMN password_salt TEXT');
  }
  if (!cols.includes('has_own_login')) {
    db.exec('ALTER TABLE users ADD COLUMN has_own_login INTEGER NOT NULL DEFAULT 1');
    // Backfill legacy parent-created placeholder profiles (e.g. name_a1b2 with no auth sessions and linked to a parent)
    try {
      const candidates = db.prepare("SELECT id, username FROM users WHERE role = 'quizzer'").all();
      const markPlaceholder = db.prepare('UPDATE users SET has_own_login = 0 WHERE id = ?');
      for (const c of candidates) {
        if (!/_[0-9a-f]{4}$/i.test(String(c.username || ''))) continue;
        const sessCnt = db.prepare('SELECT COUNT(*) AS cnt FROM auth_sessions WHERE user_id = ?').get(c.id)?.cnt || 0;
        const linkCnt = db.prepare('SELECT COUNT(*) AS cnt FROM parent_quizzer_links WHERE quizzer_id = ?').get(c.id)?.cnt || 0;
        if (sessCnt === 0 && linkCnt > 0) {
          markPlaceholder.run(c.id);
        }
      }
    } catch (_) {}
  }
  if (!cols.includes('default_mem_method')) {
    db.exec("ALTER TABLE users ADD COLUMN default_mem_method TEXT NOT NULL DEFAULT 'phrase-chain'");
  }
  if (!cols.includes('parent_pin_hash')) {
    db.exec('ALTER TABLE users ADD COLUMN parent_pin_hash TEXT');
  }
  if (!cols.includes('parent_pin_salt')) {
    db.exec('ALTER TABLE users ADD COLUMN parent_pin_salt TEXT');
  }

  const defaults = {
    'coach wes': { username: 'coach', pass: 'coach123' },
    'caleb b.': { username: 'caleb', pass: 'quiz123' },
    'hannah m.': { username: 'hannah', pass: 'quiz123' },
    'mom (sarah)': { username: 'mom', pass: 'parent123' },
    'dad (wes)': { username: 'dad', pass: 'parent123' }
  };

  const rows = db.prepare('SELECT id, name, role, username, password_hash FROM users').all();
  const used = new Set(rows.map((r) => (r.username || '').toLowerCase()).filter(Boolean));
  const update = db.prepare('UPDATE users SET username = ?, password_hash = ?, password_salt = ? WHERE id = ?');

  for (const row of rows) {
    if (row.username && row.password_hash) continue;
    const def = defaults[row.name.toLowerCase()];
    let uname = row.username || (def ? def.username : row.name.toLowerCase().replace(/[^a-z0-9]+/g, ''));
    if (!uname) uname = `user${row.id}`;
    while (!row.username && used.has(uname)) {
      uname = `${uname}${row.id}`;
    }
    used.add(uname);
    const rawPass = def ? def.pass : (row.role === 'coach' ? 'coach123' : row.role === 'parent' ? 'parent123' : 'quiz123');
    const { hash, salt } = hashPassword(rawPass);
    update.run(uname, hash, salt, row.id);
  }

  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username)');
}

function recalculateUniqueWords() {
  const verses = db.prepare('SELECT id, text, unique_words FROM verses').all();
  const uniqueMap = computeUniqueWordsMap(verses);
  const changed = [];
  for (const v of verses) {
    const nextJson = JSON.stringify(uniqueMap.get(v.id) || []);
    if (nextJson !== (v.unique_words || '[]')) {
      changed.push({ id: v.id, json: nextJson });
    }
  }
  const CHUNK_SIZE = 50;
  for (let i = 0; i < changed.length; i += CHUNK_SIZE) {
    const chunk = changed.slice(i, i + CHUNK_SIZE);
    const cases = chunk.map(() => 'WHEN ? THEN ?').join(' ');
    const inList = chunk.map(() => '?').join(',');
    const params = [];
    for (const item of chunk) params.push(item.id, item.json);
    for (const item of chunk) params.push(item.id);
    db.prepare(`UPDATE verses SET unique_words = CASE id ${cases} END WHERE id IN (${inList})`).run(...params);
  }
}

function seedDatabase(forceReset = false) {
  if (forceReset) {
    db.exec(`
      DELETE FROM auth_sessions;
      DELETE FROM rule_manual_files;
      DELETE FROM question_sets;
      DELETE FROM points_of_interpretation;
      DELETE FROM poi_documents;
      DELETE FROM channel_notification_prefs;
      DELETE FROM daily_assignments;
      DELETE FROM parent_quizzer_links;
      DELETE FROM verse_context_notes;
      DELETE FROM game_scores;
      DELETE FROM verse_climb_progress;
      DELETE FROM notifications;
      DELETE FROM weekly_goals;
      DELETE FROM match_events;
      DELETE FROM matches;
      DELETE FROM quoting_sessions;
      DELETE FROM message_reactions;
      DELETE FROM messages;
      DELETE FROM channels;
      DELETE FROM tournaments;
      DELETE FROM quizzer_progress;
      DELETE FROM verses;
      DELETE FROM users;
      DELETE FROM teams;
      DELETE FROM division_presets;
    `);
    try {
      db.exec('DELETE FROM sqlite_sequence');
    } catch (_) {}
  }

  const userCount = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  if (userCount > 0 && !forceReset) {
    const existingTeams = db.prepare('SELECT id FROM teams').all();
    for (const t of existingTeams) ensureDefaultPointsOfInterpretation(t.id);
    return;
  }

  // 0. Ensure Default Team #1
  db.prepare(`
    INSERT OR IGNORE INTO teams (id, name, join_code, coach_code, active_divisions_json)
    VALUES (1, 'GAT Bible Quizzing', 'GAT-2026', 'COACH-2026', ?)
  `).run(JSON.stringify(['Beginner', 'Junior', 'Intermediate', 'Experienced']));
  ensureDefaultPointsOfInterpretation(1);

  // 1. Seed Official UPCI Division Presets (Junior & Senior only)
  const insertPreset = db.prepare(`
    INSERT OR REPLACE INTO division_presets (
      id, name, question_count, points_correct, points_error, team_error_threshold,
      foul_penalty, foul_threshold, quiz_out_correct, error_out_errors,
      third_quizzer_bonus, fourth_quizzer_bonus, fifth_quizzer_bonus,
      answer_timer_sec, jump_timer_sec, timeouts_per_team, timeout_duration_sec
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertPreset.run('junior', 'Junior (UPCI)', 15, 20, -10, 1, -5, 1, 6, 5, 0, 0, 0, 30, 5, 2, 60);
  insertPreset.run('senior', 'Senior (UPCI)', 20, 20, -10, 1, -5, 1, 8, 5, 0, 0, 0, 30, 5, 2, 60);
  setAppConfig('upci_presets_v2', '1');
  setAppConfig('subdivision_experienced_v1', '1');
  setAppConfig('upci_junior_2027_v3', '1');
  setAppConfig('upci_senior_2027_v1', '1');

  // 2. Seed Users (1 Coach, 2 Quizzers, 2 Parents linked to BOTH kids on Team 1)
  const insertUser = db.prepare(
    'INSERT INTO users (team_id, name, username, password_hash, password_salt, role, linked_quizzer_id, division, avatar_color) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const addUser = (name, username, password, role, linkedId, division, color) => {
    const { hash, salt } = hashPassword(password);
    return insertUser.run(name, username, hash, salt, role, linkedId, division, color).lastInsertRowid;
  };
  const coachId = addUser('Coach Wes', 'coach', 'coach123', 'coach', null, 'Experienced', '#6366f1');
  const quizzer1Id = addUser('Caleb B.', 'caleb', 'quiz123', 'quizzer', null, 'Intermediate', '#10b981');
  const quizzer2Id = addUser('Hannah M.', 'hannah', 'quiz123', 'quizzer', null, 'Junior', '#38bdf8');
  const momId = addUser('Mom (Sarah)', 'mom', 'parent123', 'parent', quizzer1Id, 'Intermediate', '#f59e0b');
  const dadId = addUser('Dad (Wes)', 'dad', 'parent123', 'parent', quizzer1Id, 'Intermediate', '#ec4899');

  const insParentLink = db.prepare('INSERT OR IGNORE INTO parent_quizzer_links (parent_id, quizzer_id) VALUES (?, ?)');
  insParentLink.run(momId, quizzer1Id);
  insParentLink.run(momId, quizzer2Id);
  insParentLink.run(dadId, quizzer1Id);
  insParentLink.run(dadId, quizzer2Id);

  // 3. Seed 15 Sample UPCI Verses (Acts Chapters 1–4, KJV)
  const sampleVerses = [
    {
      book: 'Acts', chapter: 1, verse: 1, division_tag: 'All',
      text: 'The former treatise have I made, O Theophilus, of all that Jesus began both to do and teach,'
    },
    {
      book: 'Acts', chapter: 1, verse: 8, division_tag: 'All',
      text: 'But ye shall receive power, after that the Holy Ghost is come upon you: and ye shall be witnesses unto me both in Jerusalem, and in all Judaea, and in Samaria, and unto the uttermost part of the earth.'
    },
    {
      book: 'Acts', chapter: 1, verse: 11, division_tag: 'Junior',
      text: 'Which also said, Ye men of Galilee, why stand ye gazing up into heaven? this same Jesus, which is taken up from you into heaven, shall so come in like manner as ye have seen him go into heaven.'
    },
    {
      book: 'Acts', chapter: 1, verse: 14, division_tag: 'Intermediate',
      text: 'These all continued with one accord in prayer and supplication, with the women, and Mary the mother of Jesus, and with his brethren.'
    },
    {
      book: 'Acts', chapter: 2, verse: 1, division_tag: 'All',
      text: 'And when the day of Pentecost was fully come, they were all with one accord in one place.'
    },
    {
      book: 'Acts', chapter: 2, verse: 4, division_tag: 'All',
      text: 'And they were all filled with the Holy Ghost, and began to speak with other tongues, as the Spirit gave them utterance.'
    },
    {
      book: 'Acts', chapter: 2, verse: 17, division_tag: 'Intermediate',
      text: 'And it shall come to pass in the last days, saith God, I will pour out of my Spirit upon all flesh: and your sons and your daughters shall prophesy, and your young men shall see visions, and your old men shall dream dreams:'
    },
    {
      book: 'Acts', chapter: 2, verse: 38, division_tag: 'All',
      text: 'Then Peter said unto them, Repent, and be baptized every one of you in the name of Jesus Christ for the remission of sins, and ye shall receive the gift of the Holy Ghost.'
    },
    {
      book: 'Acts', chapter: 2, verse: 39, division_tag: 'All',
      text: 'For the promise is unto you, and to your children, and to all that are afar off, even as many as the Lord our God shall call.'
    },
    {
      book: 'Acts', chapter: 2, verse: 41, division_tag: 'Junior',
      text: 'Then they that gladly received his word were baptized: and the same day there were added unto them about three thousand souls.'
    },
    {
      book: 'Acts', chapter: 2, verse: 42, division_tag: 'All',
      text: 'And they continued stedfastly in the apostles\' doctrine and fellowship, and in breaking of bread, and in prayers.'
    },
    {
      book: 'Acts', chapter: 3, verse: 6, division_tag: 'All',
      text: 'Then Peter said, Silver and gold have I none; but such as I have give I thee: In the name of Jesus Christ of Nazareth rise up and walk.'
    },
    {
      book: 'Acts', chapter: 3, verse: 19, division_tag: 'Intermediate',
      text: 'Repent ye therefore, and be converted, that your sins may be blotted out, when the times of refreshing shall come from the presence of the Lord;'
    },
    {
      book: 'Acts', chapter: 4, verse: 12, division_tag: 'All',
      text: 'Neither is there salvation in any other: for there is none other name under heaven given among men, whereby we must be saved.'
    },
    {
      book: 'Acts', chapter: 4, verse: 31, division_tag: 'Experienced',
      text: 'And when they had prayed, the place was shaken where they were assembled together; and they were all filled with the Holy Ghost, and they spake the word of God with boldness.'
    }
  ];

  const insertVerse = db.prepare(
    'INSERT INTO verses (book, chapter, verse, text, division_tag) VALUES (?, ?, ?, ?, ?)'
  );
  const verseIds = [];
  for (const v of sampleVerses) {
    const id = insertVerse.run(v.book, v.chapter, v.verse, v.text, v.division_tag).lastInsertRowid;
    verseIds.push(Number(id));
  }
  recalculateUniqueWords();

  // 3b. Seed helpful 5W Context-First Pass notes for key verses
  const contextSeeds = [
    {
      chapter: 1, verse: 8,
      who: 'Jesus speaking to His disciples/apostles',
      what: 'Promise of power after the Holy Ghost comes, to be witnesses',
      where: 'Jerusalem, all Judaea, Samaria, uttermost part of the earth',
      when: 'Just before Jesus ascended into heaven (Acts 1:9)',
      why: 'Establishes the geographic outline and spiritual power for the entire Book of Acts',
      hooks: '4-part geography list: Jerusalem → Judaea → Samaria → uttermost part of the earth.'
    },
    {
      chapter: 2, verse: 1,
      who: 'The 120 disciples ("they all")',
      what: 'Gathered with one accord in one place',
      where: 'Upper Room in Jerusalem',
      when: 'When the day of Pentecost was fully come (50 days after Passover)',
      why: 'Sets the unity condition right before the outpouring of the Spirit in Acts 2:4',
      hooks: 'Compare "with one accord" in 1:14, 2:1, and 2:46.'
    },
    {
      chapter: 2, verse: 4,
      who: 'All the disciples present',
      what: 'Filled with the Holy Ghost and spake with other tongues',
      where: 'Jerusalem (house where they were sitting)',
      when: 'On the Day of Pentecost',
      why: 'Initial fulfillment of Joel\'s prophecy and Jesus\' promise in Acts 1:8',
      hooks: 'Notice "as the Spirit gave them utterance" — compare with Acts 4:31 ("spake the word of God with boldness").'
    },
    {
      chapter: 2, verse: 38,
      who: 'Peter answering the convicted crowd',
      what: 'Command to Repent, be baptized in Jesus\' name, and receive the Holy Ghost',
      where: 'Jerusalem on Pentecost',
      when: 'Immediately after the crowd asked "Men and brethren, what shall we do?"',
      why: 'Core Plan of Salvation verse in UPCI quizzing',
      hooks: 'Three action verbs: Repent + be baptized (in the name of Jesus Christ) + receive (gift of the Holy Ghost).'
    },
    {
      chapter: 3, verse: 6,
      who: 'Peter (with John) speaking to the lame man',
      what: 'Healed the man in the name of Jesus Christ of Nazareth',
      where: 'At the Beautiful Gate of the Temple',
      when: 'Ninth hour (hour of prayer)',
      why: 'First recorded apostolic miracle in Acts; sparks Peter\'s second sermon',
      hooks: 'Compare "Then Peter said" in 2:38 vs 3:6 ("unto them" in 2:38, no "unto them" in 3:6!).'
    },
    {
      chapter: 4, verse: 12,
      who: 'Peter testifying before the Sanhedrin rulers and elders',
      what: 'Salvation is found in no other name under heaven',
      where: 'Before the Jewish council in Jerusalem',
      when: 'Day after healing the lame man at Beautiful Gate',
      why: 'Bold exclusive proclamation of Jesus\' name',
      hooks: 'Watch phrasing: "neither is there salvation in any other" + "none other name under heaven given among men".'
    }
  ];
  const findVerseId = db.prepare('SELECT id FROM verses WHERE chapter = ? AND verse = ?');
  const insertCtx = db.prepare(`
    INSERT OR IGNORE INTO verse_context_notes (verse_id, who_text, what_text, where_text, when_text, why_text, hooks_text)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (const cs of contextSeeds) {
    const vRow = findVerseId.get(cs.chapter, cs.verse);
    if (vRow) {
      insertCtx.run(vRow.id, cs.who, cs.what, cs.where, cs.when, cs.why, cs.hooks);
    }
  }

  // 4. Seed Quizzer Progress (realistic spread across Levels 1–4)
  const insertProgress = db.prepare(`
    INSERT INTO quizzer_progress (quizzer_id, verse_id, mastery_level, correct_streak, total_correct, total_errors, last_quizzed_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now', ?))
  `);
  const calebLevels = [4, 4, 3, 2, 4, 4, 2, 4, 3, 3, 2, 3, 1, 4, 1];
  const hannahLevels = [3, 4, 2, 1, 3, 4, 1, 4, 3, 2, 2, 2, 1, 3, 1];

  verseIds.forEach((vid, idx) => {
    const cl = calebLevels[idx] || 1;
    insertProgress.run(quizzer1Id, vid, cl, cl >= 3 ? cl - 1 : 0, cl * 2, cl <= 2 ? 2 : 0, `-${idx} hours`);
    const hl = hannahLevels[idx] || 1;
    insertProgress.run(quizzer2Id, vid, hl, hl >= 3 ? 1 : 0, hl, hl <= 2 ? 1 : 0, `-${idx + 2} hours`);
  });

  // 5. Seed Channels & Initial Messages
  const insertChannel = db.prepare(
    'INSERT INTO channels (slug, name, description, allowed_roles_json) VALUES (?, ?, ?, ?)'
  );
  const chGeneral = insertChannel.run(
    'general-announcements',
    '#general-announcements',
    'Team-wide tournament updates, schedules, and pinned announcements.',
    JSON.stringify(['coach', 'parent', 'quizzer'])
  ).lastInsertRowid;
  const chCoaches = insertChannel.run(
    'coaches-lounge',
    '#coaches-lounge',
    'Coaches only — strategy, seat lineups, and material planning.',
    JSON.stringify(['coach'])
  ).lastInsertRowid;
  const chParents = insertChannel.run(
    'parents-coordination',
    '#parents-coordination',
    'Parents & Coaches — carpooling, tournament snacks, hotels, and quoting handoffs.',
    JSON.stringify(['coach', 'parent'])
  ).lastInsertRowid;
  const chQuizzers = insertChannel.run(
    'quizzers-team',
    '#quizzers-team',
    'Quizzers & Coaches — encouragement, daily streaks, and study check-ins!',
    JSON.stringify(['coach', 'quizzer'])
  ).lastInsertRowid;

  const insertMsg = db.prepare(
    'INSERT INTO messages (channel_id, sender_id, sender_name, sender_role, content, is_pinned, created_at) VALUES (?, ?, ?, ?, ?, ?, datetime(\'now\', ?))'
  );
  insertMsg.run(
    chGeneral, coachId, 'Coach Wes', 'coach',
    'Welcome to Sword Drills! Remember: District Extravaganza covers Acts Chapters 1–4. Let\'s aim for Level 4 on every Chapter 1–2 verse by Friday!',
    1, '-3 hours'
  );
  insertMsg.run(
    chParents, momId, 'Mom (Sarah)', 'parent',
    'I can bring fruit trays, granola bars, and bottled water for Saturday\'s tournament. Anyone want to carpool from the church parking lot at 7:15 AM?',
    0, '-2 hours'
  );
  insertMsg.run(
    chQuizzers, quizzer1Id, 'Caleb B.', 'quizzer',
    'Just got Acts 2:38 and 4:12 to Level 4 on the Mock Quiz! Who wants to practice Chapter 3 quotes tonight?',
    0, '-45 minutes'
  );
  insertMsg.run(
    chCoaches, coachId, 'Coach Wes', 'coach',
    'Let\'s run 20-question Intermediate rule mock rounds this Thursday and focus on 5-second jump fouls.',
    1, '-1 hour'
  );

  // 6. Seed Official 2027 North Texas District UPCI Bible Quizzing Tournaments
  syncNtxUpci2027ForTeam(db, 1, { replaceLegacy: false });
  setAppConfig('ntx_upci_2027_tournaments_v1', '1');
  setAppConfig('ntx_upci_2027_tournaments_v2', '1');

  // 7. Seed Weekly Study Goals
  const insertGoal = db.prepare(
    'INSERT INTO weekly_goals (title, verse_range, target_level, due_date, assigned_by) VALUES (?, ?, ?, ?, ?)'
  );
  insertGoal.run('Master Pentecost Key Verses', 'Acts 2:1–4, 2:38–39', 4, '2027-01-14', 'Coach Wes');
  insertGoal.run('Chapter 3 & 4 First-Letter Drill', 'Acts 3:6, 3:19, 4:12, 4:31', 3, '2027-01-21', 'Coach Wes');

  // 8. Seed one Paused Synced Parent Quoting Session so the Parent View Handoff Banner shines immediately
  const insertSession = db.prepare(`
    INSERT INTO quoting_sessions (
      quizzer_id, active_parent_id, material_scope, verse_queue_json,
      current_index, word_cursor, results_json, mode, status, updated_at, updated_by_name
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '-5 minutes'), ?)
  `);
  const queue = verseIds.slice(0, 10);
  const sampleResults = {};
  queue.slice(0, 4).forEach((vid, i) => {
    sampleResults[vid] = i === 3 ? 'missed' : 'got_it';
  });
  const sessId = insertSession.run(
    quizzer1Id,
    momId,
    'Acts Chapters 1–2',
    JSON.stringify(queue),
    4,
    -1,
    JSON.stringify(sampleResults),
    'standard',
    'paused',
    'Mom (Sarah)'
  ).lastInsertRowid;

  // Seed matching paused notification for Dad
  db.prepare(`
    INSERT INTO notifications (user_id, type, title, body, deep_link, session_id, is_read)
    VALUES (?, 'session_paused', ?, ?, ?, ?, 0)
  `).run(
    dadId,
    'Quoting Paused — Caleb B.',
    'Mom (Sarah) paused Acts Chapters 1–2 at Acts 2:1 (Verse 5 of 10). Tap to resume.',
    `/parent/quote?resume=${sessId}`,
    sessId
  );

  // 9. Seed Today's Parent Daily Verse Assignments (division-based)
  const insDaily = db.prepare(`
    INSERT OR IGNORE INTO daily_assignments (team_id, quizzer_id, verse_id, assigned_date, assigned_by_id, assigned_by_name, status, notes)
    VALUES (1, ?, ?, date('now'), ?, 'Mom (Sarah)', 'pending', ?)
  `);
  // Caleb (Intermediate): Acts 1:14 (verseIds[3]) and Acts 3:19 (verseIds[12])
  if (verseIds[3]) insDaily.run(quizzer1Id, verseIds[3], momId, 'Use Phrase-Chaining 10x before dinner!');
  if (verseIds[12]) insDaily.run(quizzer1Id, verseIds[12], momId, 'Do Context-First Pass + 5x out loud.');
  // Hannah (Junior): Acts 1:11 (verseIds[2]) and Acts 2:41 (verseIds[9])
  if (verseIds[2]) insDaily.run(quizzer2Id, verseIds[2], momId, 'Practice first-letter prompts today.');
  if (verseIds[9]) insDaily.run(quizzer2Id, verseIds[9], momId, 'Watch the number "three thousand souls".');
}

function exportFullSnapshot() {
  const tables = [
    'teams', 'rule_manual_files', 'question_sets', 'points_of_interpretation', 'poi_documents', 'users', 'parent_quizzer_links', 'verses', 'quizzer_progress', 'daily_assignments', 'verse_context_notes', 'division_presets',
    'matches', 'match_events', 'quoting_sessions', 'channels', 'channel_notification_prefs',
    'messages', 'message_reactions', 'tournaments', 'weekly_goals', 'notifications',
    'game_scores', 'verse_climb_progress'
  ];
  const snapshot = {
    app: 'quizout-hub',
    exportedAt: new Date().toISOString(),
    tables: {}
  };
  for (const t of tables) {
    snapshot.tables[t] = db.prepare(`SELECT * FROM ${t}`).all();
  }
  return snapshot;
}

function writeAtomicBackupJson() {
  try {
    const snapshot = exportFullSnapshot();
    const tmpFile = `${BACKUP_JSON_PATH}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(snapshot, null, 2), 'utf8');
    fs.renameSync(tmpFile, BACKUP_JSON_PATH);
  } catch (err) {
    console.error('⚠️ Backup snapshot failed:', err.message);
  }
}

function importFullSnapshot(snapshot) {
  if (!snapshot || !snapshot.tables || typeof snapshot.tables !== 'object') {
    throw new Error('Invalid backup file format: missing tables object.');
  }
  writeAtomicBackupJson();

  const order = [
    'division_presets', 'teams', 'rule_manual_files', 'question_sets', 'points_of_interpretation', 'poi_documents', 'users', 'parent_quizzer_links', 'verses', 'quizzer_progress', 'daily_assignments', 'verse_context_notes',
    'channels', 'channel_notification_prefs', 'messages', 'message_reactions', 'tournaments', 'weekly_goals',
    'matches', 'match_events', 'quoting_sessions', 'notifications',
    'game_scores', 'verse_climb_progress'
  ];

  db.pragma('foreign_keys = OFF');
  try {
    const tx = db.transaction(() => {
      for (const t of [...order].reverse()) {
        db.exec(`DELETE FROM ${t}`);
      }
      for (const t of order) {
        const rows = snapshot.tables[t] || [];
        if (!rows.length) continue;
        const cols = Object.keys(rows[0]);
        const placeholders = cols.map(() => '?').join(',');
        const stmt = db.prepare(`INSERT INTO ${t} (${cols.join(',')}) VALUES (${placeholders})`);
        for (const row of rows) {
          stmt.run(...cols.map((c) => row[c]));
        }
      }
    });
    tx();
  } finally {
    db.pragma('foreign_keys = ON');
  }
}

function getAppConfig(key) {
  try {
    const row = db.prepare('SELECT value FROM app_config WHERE key = ?').get(key);
    return row ? row.value : null;
  } catch (_) {
    return null;
  }
}

function setAppConfig(key, value) {
  db.prepare(`
    INSERT INTO app_config (key, value, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `).run(key, String(value));
}

let dbInitialized = false;

async function initDatabase() {
  if (!dbInitialized) {
    if (IS_CLOUD_SYNC) {
      await syncCloudDb();
    }
    initSchema();
    seedDatabase(false);
    if (IS_CLOUD_SYNC) {
      await syncCloudDb();
    }
    dbInitialized = true;
  } else if (IS_CLOUD_SYNC) {
    await syncCloudDb();
  }
}

// Synchronous initialization for direct module consumers; in cloud mode pull initial replica state first.
if (IS_CLOUD_SYNC && typeof rawDb.sync === 'function') {
  try {
    const maybePromise = rawDb.sync();
    if (!maybePromise || typeof maybePromise.then !== 'function') {
      lastSyncedAt = new Date().toISOString();
      initSchema();
      seedDatabase(false);
      dbInitialized = true;
    }
  } catch (err) {
    lastSyncError = err.message;
    console.error('⚠️ Initial cloud DB sync warning:', err.message);
    initSchema();
    seedDatabase(false);
    if (IS_CLOUD_SYNC) {
      await syncCloudDb();
    }
    dbInitialized = true;
  }
} else {
  initSchema();
  seedDatabase(false);
  dbInitialized = true;
}

module.exports = {
  db,
  DB_PATH,
  DATA_DIR,
  IS_CLOUD_SYNC,
  initDatabase,
  syncCloudDb,
  getStorageStatus,
  getAppConfig,
  setAppConfig,
  recalculateUniqueWords,
  seedDatabase,
  exportFullSnapshot,
  importFullSnapshot,
  writeAtomicBackupJson,
  generateTeamCode,
  createDefaultTeamChannels,
  ensureDefaultPointsOfInterpretation,
  migrateGameScoresConstraint,
  migrateDivisionPresetsToJuniorSenior,
  migrateSeniorSubDivisionToExperienced,
  migrateJuniorPresetsTo2027Upci,
  syncNtxUpci2027ForTeam,
  isDeadStreamError,
  reconnectCloudDb
};

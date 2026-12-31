const path = require('path');
const crypto = require('crypto');
const express = require('express');
const {
  db,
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
  syncNtxUpci2027ForTeam
} = require('../db');
const {
  getOfficialSeasonsSummary,
  pullOfficialSeason,
  pullCustomKjvReferences,
  verseMatchesDivision
} = require('../officialMaterial');
const { extractQuickReference, tokenize, computeUniqueWordsMap, buildWordConcordance, buildUniqueBeginnings } = require('../uniqueWords');
const { getRuleManualData, generateRuleManualPdfBuffer, generateRuleManualDocxBuffer } = require('../ruleManual');
const { extractDocumentText, extractQuestionSetFromBuffer, parseQuestionsFromText } = require('../questionParser');
const {
  POI_SEASONS,
  POI_GENERAL_RULES,
  POI_CATEGORIES,
  normalizePoiReference,
  parsePoiEntriesFromText
} = require('../poiData');
const { getPublicVapidKey, sendTestPushNotification, sendPausedSessionNotifications, sendChatChannelNotifications } = require('../push');
const { hashPassword, verifyPassword, generateSessionToken, sanitizeUser } = require('../auth');

const ALL_DIVISIONS = ['Beginner', 'Junior', 'Intermediate', 'Experienced'];
const VALID_MEM_METHODS = ['phrase-chain', 'whole-verse', 'write-erase', 'audio-partner', 'context-first', 'flashcards'];
const VALID_GAME_TYPES = [
  'rush', 'climb', 'clock', 'snake', 'jumpword', 'crossref', 'uniquebeg',
  'buzzer', 'quotecomp', 'accordingto', 'referee'
];
const GAME_TYPE_LABELS = {
  buzzer: 'Quizmaster Buzzer Drill',
  quotecomp: 'Quotation Completion Sprint',
  accordingto: 'According To & Multi-Part Match',
  referee: 'UPCI Rules & PoI Referee',
  uniquebeg: 'Unique Beginnings Match',
  jumpword: 'Jump Word Blitz (1x)',
  crossref: 'Cross-Ref Showdown (2x/3x)',
  rush: 'Verse Rush',
  climb: 'Verse Climb',
  clock: 'Beat the Clock',
  snake: 'Verse Snake'
};

const CONTEXT_STOP_WORDS = new Set([
  'the', 'and', 'of', 'to', 'in', 'that', 'he', 'was', 'for', 'it', 'with',
  'as', 'his', 'on', 'be', 'at', 'by', 'i', 'this', 'had', 'not', 'are',
  'but', 'from', 'or', 'have', 'an', 'they', 'which', 'one', 'you', 'were',
  'all', 'there', 'their', 'we', 'him', 'been', 'when', 'who', 'will', 'no',
  'if', 'out', 'so', 'said', 'what', 'up', 'into', 'them', 'then', 'unto',
  'ye', 'thou', 'thee', 'thy', 'shall', 'upon', 'also', 'is', 'a', 'my', 'me', 'us', 'our'
]);

function isBeginnerQuizzerUser(user) {
  return user?.role === 'quizzer' && String(user?.division || '').trim().toLowerCase() === 'beginner';
}

function createApiRouter(io, getNetworkInfo, port) {
  const router = express.Router();

  function logActivity(teamId, quizzerId, actorUser, category, title, details = '', meta = {}) {
    try {
      if (!quizzerId || !title) return;
      db.prepare(`
        INSERT INTO activity_log (team_id, quizzer_id, actor_id, actor_name, actor_role, category, title, details, meta_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        teamId || actorUser?.team_id || 1,
        Number(quizzerId),
        actorUser?.id || null,
        String(actorUser?.name || ''),
        String(actorUser?.role || ''),
        category,
        String(title),
        String(details || ''),
        JSON.stringify(meta || {})
      );
    } catch (_) {}
  }

  function formatClimbStopTitle(stopKey, verseRefMap = null) {
    const key = String(stopKey || '').trim();
    const lookupRef = (id) => {
      const num = Number(id);
      if (!Number.isInteger(num) || num <= 0) return null;
      if (verseRefMap) return verseRefMap.get(num) || null;
      const v = db.prepare('SELECT book, chapter, verse FROM verses WHERE id = ?').get(num);
      return v ? `${v.book} ${v.chapter}:${v.verse}` : null;
    };

    const singleMatch = /^v-(\d+)$/i.exec(key);
    if (singleMatch) {
      const ref = lookupRef(singleMatch[1]);
      return ref ? `Verse Climb — ${ref}` : 'Verse Climb Stop';
    }

    const bossMatch = /^boss-(\d+)-(\d+)$/i.exec(key);
    if (bossMatch) {
      const startRef = lookupRef(bossMatch[1]);
      const endRef = lookupRef(bossMatch[2]);
      return startRef && endRef ? `Verse Climb Boss — ${startRef} to ${endRef}` : 'Verse Climb Boss';
    }

    return key ? `Verse Climb — ${key}` : 'Verse Climb Stop';
  }

  // =========================================================================
  // AUTH, TEAM & MULTI-KID HYDRATION HELPERS
  // =========================================================================
  function getParentLinkedQuizzerIds(parentId) {
    const rows = db.prepare(`
      SELECT l.quizzer_id
      FROM parent_quizzer_links l
      JOIN users q ON q.id = l.quizzer_id
      WHERE l.parent_id = ?
      ORDER BY q.name ASC
    `).all(parentId);
    const ids = rows.map((r) => r.quizzer_id);
    if (ids.length === 0) {
      const legacy = db.prepare('SELECT linked_quizzer_id FROM users WHERE id = ?').get(parentId);
      if (legacy?.linked_quizzer_id) ids.push(legacy.linked_quizzer_id);
    }
    return ids;
  }

  function isParentLinkedTo(parentId, quizzerId) {
    const ids = getParentLinkedQuizzerIds(parentId);
    return ids.includes(Number(quizzerId));
  }

  function hydrateTeamForRole(teamRow, role) {
    if (!teamRow) return null;
    const activeDivisions = JSON.parse(teamRow.active_divisions_json || '["Beginner","Junior","Intermediate","Experienced"]');
    const base = {
      id: teamRow.id,
      name: teamRow.name,
      active_divisions: activeDivisions
    };
    if (role === 'coach') {
      base.join_code = teamRow.join_code;
      base.coach_code = teamRow.coach_code;
    }
    return base;
  }

  function isPlaceholderManagedQuizzer(userRow) {
    if (!userRow || userRow.role !== 'quizzer') return false;
    if (userRow.has_own_login !== undefined && userRow.has_own_login !== null && Number(userRow.has_own_login) === 0) {
      return true;
    }
    if (/_[0-9a-f]{4}$/i.test(String(userRow.username || ''))) {
      const sessCnt = db.prepare('SELECT COUNT(*) AS cnt FROM auth_sessions WHERE user_id = ?').get(userRow.id)?.cnt || 0;
      const linkCnt = db.prepare('SELECT COUNT(*) AS cnt FROM parent_quizzer_links WHERE quizzer_id = ?').get(userRow.id)?.cnt || 0;
      if (sessCnt === 0 && linkCnt > 0) return true;
    }
    return false;
  }

  function hydrateUser(userRow) {
    if (!userRow) return null;
    const safe = sanitizeUser(userRow);
    const teamRow = db.prepare('SELECT * FROM teams WHERE id = ?').get(safe.team_id || 1);
    const isUnclaimed = isPlaceholderManagedQuizzer(userRow);

    let linkedQuizzers = [];
    if (safe.role === 'parent') {
      linkedQuizzers = db.prepare(`
        SELECT q.id, q.name, q.username, q.division, q.avatar_color, q.has_own_login, q.default_mem_method
        FROM parent_quizzer_links l
        JOIN users q ON q.id = l.quizzer_id
        WHERE l.parent_id = ? AND q.team_id = ?
        ORDER BY q.name ASC
      `).all(safe.id, safe.team_id || 1).map((q) => {
        const unclaimed = isPlaceholderManagedQuizzer({ ...q, role: 'quizzer' });
        return {
          ...q,
          is_unclaimed: unclaimed,
          has_own_login: unclaimed ? 0 : 1,
          default_mem_method: q.default_mem_method || 'phrase-chain'
        };
      });

      if (linkedQuizzers.length === 0 && safe.linked_quizzer_id) {
        const legacyQ = db.prepare(
          'SELECT id, name, username, division, avatar_color, has_own_login, default_mem_method FROM users WHERE id = ?'
        ).get(safe.linked_quizzer_id);
        if (legacyQ) {
          const unclaimed = isPlaceholderManagedQuizzer({ ...legacyQ, role: 'quizzer' });
          linkedQuizzers = [{
            ...legacyQ,
            is_unclaimed: unclaimed,
            has_own_login: unclaimed ? 0 : 1,
            default_mem_method: legacyQ.default_mem_method || 'phrase-chain'
          }];
        }
      }
    }

    return {
      ...safe,
      is_unclaimed: isUnclaimed,
      has_own_login: isUnclaimed ? 0 : 1,
      default_mem_method: safe.default_mem_method || 'phrase-chain',
      team: hydrateTeamForRole(teamRow, safe.role),
      linked_quizzers: linkedQuizzers,
      linked_quizzer_ids: linkedQuizzers.map((q) => q.id),
      linked_quizzer_id: linkedQuizzers[0]?.id || safe.linked_quizzer_id || null,
      linked_quizzer_name: linkedQuizzers.map((q) => q.name).join(', ') || null
    };
  }

  function getUserByToken(token) {
    if (!token) return null;
    const row = db.prepare(`
      SELECT u.*, s.expires_at
      FROM auth_sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token = ?
        AND datetime(s.expires_at) > datetime('now')
    `).get(token);
    return row ? hydrateUser(row) : null;
  }

  function requireAuth(req, res, next) {
    const authHeader = req.headers.authorization || '';
    let token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    if (!token && req.query.token) {
      token = String(req.query.token).trim();
    }
    const user = getUserByToken(token);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }
    req.user = user;
    req.authToken = token;
    next();
  }

  function requireRole(...roles) {
    return (req, res, next) => {
      if (!req.user || !roles.includes(req.user.role)) {
        return res.status(403).json({ error: `Access denied. Requires ${roles.join(' or ')} role.` });
      }
      next();
    };
  }

  function getTargetQuizzerId(req) {
    if (req.user.role === 'quizzer') return req.user.id;
    const requestedRaw = req.query.quizzerId ?? req.body?.quizzer_id ?? null;
    const requested = requestedRaw ? Number(requestedRaw) : null;
    if (req.user.role === 'parent') {
      const linkedIds = getParentLinkedQuizzerIds(req.user.id);
      if (requested && linkedIds.includes(requested)) return requested;
      return linkedIds[0] || null;
    }
    return requested;
  }

  // =========================================================================
  // PUBLIC ONBOARDING & AUTH ROUTES
  // =========================================================================
  router.get('/network', (req, res) => {
    res.json({
      ...getNetworkInfo(port),
      storage: getStorageStatus()
    });
  });

  router.get('/push/vapid-key', (req, res) => {
    res.json({ publicKey: getPublicVapidKey() });
  });

  router.get('/teams/lookup', (req, res) => {
    const code = String(req.query.code || '').trim().toUpperCase();
    if (!code) {
      return res.status(400).json({ error: 'Please enter a team code.' });
    }
    const team = db.prepare(`
      SELECT * FROM teams
      WHERE UPPER(join_code) = ? OR UPPER(coach_code) = ?
    `).get(code, code);

    if (!team) {
      return res.status(404).json({ error: 'No team found with that code. Check with your coach.' });
    }

    const codeType = team.coach_code.toUpperCase() === code ? 'coach' : 'member';
    const rawQuizzers = db.prepare(`
      SELECT id, name, username, division, has_own_login
      FROM users
      WHERE team_id = ? AND role = 'quizzer'
      ORDER BY name ASC
    `).all(team.id);

    const parentLinks = db.prepare(`
      SELECT l.quizzer_id, p.name
      FROM parent_quizzer_links l
      JOIN users p ON p.id = l.parent_id
      WHERE p.team_id = ?
      ORDER BY p.name ASC
    `).all(team.id);
    const parentNamesByQuizzer = new Map();
    for (const pl of parentLinks) {
      if (!parentNamesByQuizzer.has(pl.quizzer_id)) parentNamesByQuizzer.set(pl.quizzer_id, []);
      parentNamesByQuizzer.get(pl.quizzer_id).push(pl.name);
    }

    // Never expose usernames or password fields publicly on lookup
    const quizzers = rawQuizzers.map((q) => ({
      id: q.id,
      name: q.name,
      division: q.division,
      is_unclaimed: isPlaceholderManagedQuizzer({ ...q, role: 'quizzer' }),
      parent_names: parentNamesByQuizzer.get(q.id) || []
    }));

    res.json({
      team: {
        id: team.id,
        name: team.name,
        active_divisions: JSON.parse(team.active_divisions_json || '["Beginner","Junior","Intermediate","Experienced"]')
      },
      codeType,
      quizzers
    });
  });

  router.post('/auth/register-team', (req, res) => {
    const { teamName, activeDivisions, name, username, password } = req.body || {};
    if (!teamName || !String(teamName).trim()) {
      return res.status(400).json({ error: 'Church / Team Name is required.' });
    }
    if (!name || !String(name).trim() || !username || !password) {
      return res.status(400).json({ error: 'Coach name, username, and password are required.' });
    }
    if (String(password).length < 4) {
      return res.status(400).json({ error: 'Password must be at least 4 characters.' });
    }

    const validDivs = Array.isArray(activeDivisions)
      ? activeDivisions.filter((d) => ALL_DIVISIONS.includes(d))
      : [];
    if (validDivs.length === 0) {
      return res.status(400).json({ error: 'Select at least one active division for your team.' });
    }

    const cleanUsername = String(username).trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '');
    if (!cleanUsername) {
      return res.status(400).json({ error: 'Username must contain letters or numbers.' });
    }
    if (db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').get(cleanUsername)) {
      return res.status(409).json({ error: `Username "${cleanUsername}" is already taken.` });
    }

    const initials = String(teamName)
      .trim()
      .split(/\s+/)
      .map((w) => w[0])
      .join('')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 4) || 'TEAM';

    const joinCode = generateTeamCode(initials);
    const coachCode = generateTeamCode('COACH');
    const { hash, salt } = hashPassword(password);
    const token = generateSessionToken();

    let coachId = null;
    const tx = db.transaction(() => {
      const teamId = db.prepare(`
        INSERT INTO teams (name, join_code, coach_code, active_divisions_json)
        VALUES (?, ?, ?, ?)
      `).run(String(teamName).trim(), joinCode, coachCode, JSON.stringify(validDivs)).lastInsertRowid;

      coachId = db.prepare(`
        INSERT INTO users (team_id, name, username, password_hash, password_salt, role, division, avatar_color)
        VALUES (?, ?, ?, ?, ?, 'coach', ?, '#6366f1')
      `).run(teamId, String(name).trim(), cleanUsername, hash, salt, validDivs[validDivs.length - 1]).lastInsertRowid;

      createDefaultTeamChannels(teamId, coachId, String(name).trim(), String(teamName).trim());
      ensureDefaultPointsOfInterpretation(teamId);
      syncNtxUpci2027ForTeam(db, teamId, { replaceLegacy: false });

      db.prepare(`
        INSERT INTO auth_sessions (token, user_id, expires_at)
        VALUES (?, ?, datetime('now', '+30 days'))
      `).run(token, coachId);
    });
    tx();

    const coachRow = db.prepare('SELECT * FROM users WHERE id = ?').get(coachId);
    res.status(201).json({ token, user: hydrateUser(coachRow) });
  });

  router.post('/auth/join-team', async (req, res) => {
    const {
      code,
      role,
      name,
      username,
      password,
      division,
      linked_quizzer_ids = [],
      claim_quizzer_id = null,
      parent_username = '',
      confirm_new_duplicate = false
    } = req.body || {};

    const cleanCode = String(code || '').trim().toUpperCase();
    if (!cleanCode) {
      return res.status(400).json({ error: 'Team code is required.' });
    }
    const team = db.prepare(`
      SELECT * FROM teams WHERE UPPER(join_code) = ? OR UPPER(coach_code) = ?
    `).get(cleanCode, cleanCode);
    if (!team) {
      return res.status(404).json({ error: 'Invalid team code.' });
    }

    if (!['quizzer', 'parent', 'coach'].includes(role)) {
      return res.status(400).json({ error: 'Role must be quizzer, parent, or coach.' });
    }
    if (role === 'coach' && team.coach_code.toUpperCase() !== cleanCode) {
      return res.status(403).json({ error: 'Joining as a Coach requires the Coach Invite Code.' });
    }

    const activeDivs = JSON.parse(team.active_divisions_json || '["Beginner","Junior","Intermediate","Experienced"]');

    // CLAIM PATH: Attach an iPad/phone login to an existing parent-added quizzer profile
    if (role === 'quizzer' && claim_quizzer_id) {
      const targetId = Number(claim_quizzer_id);
      const target = db.prepare(`
        SELECT * FROM users WHERE id = ? AND team_id = ? AND role = 'quizzer'
      `).get(targetId, team.id);
      if (!target) {
        return res.status(404).json({ error: 'Selected quizzer profile was not found on this team.' });
      }
      if (!isPlaceholderManagedQuizzer(target)) {
        return res.status(409).json({
          error: 'This quizzer already has an active login. Use Sign In instead, or ask your parent/coach.'
        });
      }

      const isCoachCode = team.coach_code.toUpperCase() === cleanCode;
      if (!isCoachCode) {
        const cleanParentUname = String(parent_username || '').trim().toLowerCase();
        if (!cleanParentUname) {
          return res.status(403).json({
            error: 'Please enter the username of a parent linked to this child (or use the Coach Invite Code) to verify and claim this profile.'
          });
        }
        const linkedParentMatch = db.prepare(`
          SELECT p.id
          FROM parent_quizzer_links l
          JOIN users p ON p.id = l.parent_id
          WHERE l.quizzer_id = ? AND p.team_id = ? AND LOWER(p.username) = ?
        `).get(target.id, team.id, cleanParentUname);
        const coachMatch = db.prepare(`
          SELECT id FROM users WHERE team_id = ? AND role = 'coach' AND LOWER(username) = ?
        `).get(team.id, cleanParentUname);
        if (!linkedParentMatch && !coachMatch) {
          return res.status(403).json({
            error: 'Parent or coach username did not match this child\'s linked account. Check with your parent or coach and try again.'
          });
        }
      }

      if (!username || !password) {
        return res.status(400).json({ error: 'Choose a username and password for this device.' });
      }
      if (String(password).length < 4) {
        return res.status(400).json({ error: 'Password must be at least 4 characters.' });
      }
      const cleanUsername = String(username).trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '');
      if (!cleanUsername) {
        return res.status(400).json({ error: 'Username must contain letters or numbers.' });
      }
      const taken = db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ?').get(cleanUsername, target.id);
      if (taken) {
        return res.status(409).json({ error: `Username "${cleanUsername}" is already taken.` });
      }

      const { hash, salt } = hashPassword(password);
      const token = generateSessionToken();
      const tx = db.transaction(() => {
        db.prepare(`
          UPDATE users
          SET username = ?, password_hash = ?, password_salt = ?, has_own_login = 1
          WHERE id = ?
        `).run(cleanUsername, hash, salt, target.id);
        db.prepare(`
          INSERT INTO auth_sessions (token, user_id, expires_at)
          VALUES (?, ?, datetime('now', '+30 days'))
        `).run(token, target.id);
      });
      tx();

      await syncCloudDb();
      io.to(`team:${team.id}`).emit('team:roster_updated', { childId: target.id });
      const updatedRow = db.prepare('SELECT * FROM users WHERE id = ?').get(target.id);
      return res.status(200).json({ token, user: hydrateUser(updatedRow), claimed: true });
    }

    if (!name || !String(name).trim() || !username || !password) {
      return res.status(400).json({ error: 'Full name, username, and password are required.' });
    }
    if (String(password).length < 4) {
      return res.status(400).json({ error: 'Password must be at least 4 characters.' });
    }

    const cleanName = String(name).trim();
    if (role === 'quizzer' && !confirm_new_duplicate) {
      const existingMatch = db.prepare(`
        SELECT id, name, username, division, has_own_login
        FROM users
        WHERE team_id = ? AND role = 'quizzer' AND LOWER(TRIM(name)) = LOWER(?)
      `).get(team.id, cleanName);
      if (existingMatch) {
        const pNames = db.prepare(`
          SELECT p.name
          FROM parent_quizzer_links l
          JOIN users p ON p.id = l.parent_id
          WHERE l.quizzer_id = ? AND p.team_id = ?
        `).all(existingMatch.id, team.id).map((r) => r.name);
        return res.status(409).json({
          error: `A quizzer named "${existingMatch.name}" already exists on this team. Claim their existing profile (or sign in) to keep their progress.`,
          existingQuizzer: {
            id: existingMatch.id,
            name: existingMatch.name,
            division: existingMatch.division,
            is_unclaimed: isPlaceholderManagedQuizzer({ ...existingMatch, role: 'quizzer' }),
            parent_names: pNames
          }
        });
      }
    }

    const cleanUsername = String(username).trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '');
    if (!cleanUsername) {
      return res.status(400).json({ error: 'Username must contain letters or numbers.' });
    }
    if (db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').get(cleanUsername)) {
      return res.status(409).json({ error: `Username "${cleanUsername}" is already taken.` });
    }

    const normDiv = String(division || '').toLowerCase() === 'senior' ? 'Experienced' : division;
    const assignedDivision = role === 'quizzer'
      ? (activeDivs.includes(normDiv) ? normDiv : activeDivs[0])
      : activeDivs[0];

    const avatarColors = { quizzer: '#10b981', parent: '#f59e0b', coach: '#6366f1' };
    const { hash, salt } = hashPassword(password);
    const token = generateSessionToken();

    let newUserId = null;
    const tx = db.transaction(() => {
      let validLinkedIds = [];
      if (role === 'parent' && Array.isArray(linked_quizzer_ids) && linked_quizzer_ids.length > 0) {
        const teamQuizzerIds = new Set(
          db.prepare("SELECT id FROM users WHERE team_id = ? AND role = 'quizzer'").all(team.id).map((r) => r.id)
        );
        validLinkedIds = [...new Set(linked_quizzer_ids.map(Number).filter((id) => teamQuizzerIds.has(id)))];
      }

      newUserId = db.prepare(`
        INSERT INTO users (team_id, name, username, password_hash, password_salt, role, linked_quizzer_id, division, avatar_color, has_own_login)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
      `).run(
        team.id,
        cleanName,
        cleanUsername,
        hash,
        salt,
        role,
        validLinkedIds[0] || null,
        assignedDivision,
        avatarColors[role]
      ).lastInsertRowid;

      if (role === 'quizzer') {
        db.prepare(`
          INSERT OR IGNORE INTO quizzer_progress (quizzer_id, verse_id, mastery_level)
          SELECT ?, id, 1 FROM verses
        `).run(newUserId);
      }

      if (role === 'parent' && validLinkedIds.length > 0) {
        const insLink = db.prepare('INSERT OR IGNORE INTO parent_quizzer_links (parent_id, quizzer_id) VALUES (?, ?)');
        for (const qid of validLinkedIds) insLink.run(newUserId, qid);
      }

      db.prepare(`
        INSERT INTO auth_sessions (token, user_id, expires_at)
        VALUES (?, ?, datetime('now', '+30 days'))
      `).run(token, newUserId);
    });
    tx();

    await syncCloudDb();
    io.to(`team:${team.id}`).emit('team:roster_updated', { userId: newUserId });
    const createdRow = db.prepare('SELECT * FROM users WHERE id = ?').get(newUserId);
    res.status(201).json({ token, user: hydrateUser(createdRow) });
  });

  router.post('/auth/login', (req, res) => {
    const { username, password } = req.body || {};
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }
    const userRow = db.prepare(`
      SELECT * FROM users WHERE LOWER(username) = LOWER(?)
    `).get(String(username).trim());

    if (!userRow || !verifyPassword(password, userRow.password_hash, userRow.password_salt)) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    const token = generateSessionToken();
    db.prepare(`
      INSERT INTO auth_sessions (token, user_id, expires_at)
      VALUES (?, ?, datetime('now', '+30 days'))
    `).run(token, userRow.id);

    res.json({ token, user: hydrateUser(userRow) });
  });

  router.get('/auth/me', requireAuth, (req, res) => {
    res.json(req.user);
  });

  router.post('/auth/logout', requireAuth, (req, res) => {
    db.prepare('DELETE FROM auth_sessions WHERE token = ?').run(req.authToken);
    res.json({ ok: true });
  });

  router.post('/auth/change-password', requireAuth, requireRole('coach'), async (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword || String(newPassword).length < 4) {
      return res.status(400).json({ error: 'Provide current password and a new password of at least 4 characters.' });
    }
    const fullRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!fullRow || !verifyPassword(currentPassword, fullRow.password_hash, fullRow.password_salt)) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }
    const { hash, salt } = hashPassword(newPassword);
    db.prepare('UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?').run(hash, salt, req.user.id);
    await syncCloudDb();
    res.json({ ok: true, message: 'Password updated successfully.' });
  });

  router.post('/auth/change-credentials', requireAuth, requireRole('coach'), async (req, res) => {
    const { currentPassword, newUsername = '', newPassword = '' } = req.body || {};
    if (!currentPassword) {
      return res.status(400).json({ error: 'Current password is required.' });
    }
    const fullRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!fullRow || !verifyPassword(currentPassword, fullRow.password_hash, fullRow.password_salt)) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    const rawUsername = String(newUsername || '').trim();
    const rawPassword = String(newPassword || '');
    const cleanUsername = rawUsername
      ? rawUsername.toLowerCase().replace(/[^a-z0-9_.-]/g, '')
      : '';

    const usernameChanged = Boolean(rawUsername) && cleanUsername !== String(fullRow.username || '').toLowerCase();
    const passwordChanged = rawPassword.length > 0;

    if (rawUsername && !cleanUsername) {
      return res.status(400).json({ error: 'Username must contain letters or numbers.' });
    }
    if (!usernameChanged && !passwordChanged) {
      return res.status(400).json({ error: 'Enter a new username or a new password to update.' });
    }
    if (usernameChanged) {
      const taken = db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ?').get(cleanUsername, req.user.id);
      if (taken) {
        return res.status(409).json({ error: `Username "${cleanUsername}" is already taken.` });
      }
    }
    if (passwordChanged && rawPassword.length < 4) {
      return res.status(400).json({ error: 'New password must be at least 4 characters.' });
    }

    if (usernameChanged && passwordChanged) {
      const { hash, salt } = hashPassword(rawPassword);
      db.prepare('UPDATE users SET username = ?, password_hash = ?, password_salt = ? WHERE id = ?')
        .run(cleanUsername, hash, salt, req.user.id);
    } else if (usernameChanged) {
      db.prepare('UPDATE users SET username = ? WHERE id = ?').run(cleanUsername, req.user.id);
    } else {
      const { hash, salt } = hashPassword(rawPassword);
      db.prepare('UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?')
        .run(hash, salt, req.user.id);
    }

    await syncCloudDb();
    io.to(`team:${req.user.team_id}`).emit('team:roster_updated', { userId: req.user.id });
    const updatedRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    res.json({
      ok: true,
      user: hydrateUser(updatedRow),
      message: usernameChanged && passwordChanged
        ? `Updated username (@${cleanUsername}) and password.`
        : usernameChanged
        ? `Username updated to @${cleanUsername}.`
        : 'Password updated successfully.'
    });
  });

  router.put('/auth/parent-pin', requireAuth, requireRole('parent', 'coach'), async (req, res) => {
    const { pin, currentPin, currentPassword, clear = false } = req.body || {};
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!userRow) return res.status(404).json({ error: 'Account not found.' });

    const hasExistingPin = Boolean(userRow.parent_pin_hash && userRow.parent_pin_salt);
    if (hasExistingPin) {
      const validPass =
        currentPassword !== undefined &&
        String(currentPassword).length > 0 &&
        verifyPassword(String(currentPassword), userRow.password_hash, userRow.password_salt);
      const validPin =
        currentPin !== undefined &&
        String(currentPin).length > 0 &&
        verifyPassword(String(currentPin).trim(), userRow.parent_pin_hash, userRow.parent_pin_salt);
      if (!validPass && !validPin) {
        return res.status(401).json({ error: 'Enter your current Parent PIN or account password to change it.' });
      }
    }

    if (clear === true) {
      db.prepare('UPDATE users SET parent_pin_hash = NULL, parent_pin_salt = NULL WHERE id = ?').run(req.user.id);
      await syncCloudDb();
      const updatedRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
      return res.json({ ok: true, has_parent_pin: false, user: hydrateUser(updatedRow) });
    }

    const cleanPin = String(pin || '').trim();
    if (!/^\d{4,6}$/.test(cleanPin)) {
      return res.status(400).json({ error: 'Parent PIN must be 4 to 6 digits.' });
    }

    const { hash, salt } = hashPassword(cleanPin);
    db.prepare('UPDATE users SET parent_pin_hash = ?, parent_pin_salt = ? WHERE id = ?').run(hash, salt, req.user.id);
    await syncCloudDb();
    const updatedRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    return res.json({ ok: true, has_parent_pin: true, user: hydrateUser(updatedRow) });
  });

  router.post('/auth/verify-parent-unlock', requireAuth, requireRole('parent', 'coach'), (req, res) => {
    const credential = String((req.body || {}).credential || '');
    if (!credential) {
      return res.status(400).json({ error: 'Enter your Parent PIN or account password.' });
    }
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!userRow) return res.status(404).json({ error: 'Account not found.' });

    const pinMatch = Boolean(
      userRow.parent_pin_hash &&
      userRow.parent_pin_salt &&
      verifyPassword(credential.trim(), userRow.parent_pin_hash, userRow.parent_pin_salt)
    );
    const passMatch = verifyPassword(credential, userRow.password_hash, userRow.password_salt);

    if (pinMatch || passMatch) {
      return res.json({ ok: true, method: pinMatch ? 'pin' : 'password' });
    }
    return res.status(401).json({ error: 'Incorrect Parent PIN or password.' });
  });

  // All routes below require valid Bearer token (or ?token= for downloads)
  router.use(requireAuth);

  // =========================================================================
  // TEAM SETTINGS & INVITE CODES (Scoped to req.user.team_id)
  // =========================================================================
  router.get('/team', (req, res) => {
    const teamRow = db.prepare('SELECT * FROM teams WHERE id = ?').get(req.user.team_id);
    if (!teamRow) return res.status(404).json({ error: 'Team not found' });
    res.json(hydrateTeamForRole(teamRow, req.user.role));
  });

  router.patch('/team', requireRole('coach'), (req, res) => {
    const { name, active_divisions } = req.body || {};
    const existing = db.prepare('SELECT * FROM teams WHERE id = ?').get(req.user.team_id);
    if (!existing) return res.status(404).json({ error: 'Team not found' });

    const nextName = name && String(name).trim() ? String(name).trim() : existing.name;
    let nextDivs = JSON.parse(existing.active_divisions_json || '["Beginner","Junior","Intermediate","Experienced"]');
    if (Array.isArray(active_divisions)) {
      const normalized = active_divisions.map((d) => (String(d).toLowerCase() === 'senior' ? 'Experienced' : d));
      const filtered = [...new Set(normalized.filter((d) => ALL_DIVISIONS.includes(d)))];
      if (filtered.length === 0) {
        return res.status(400).json({ error: 'At least one active division must remain selected.' });
      }
      nextDivs = filtered;
    }

    db.prepare('UPDATE teams SET name = ?, active_divisions_json = ? WHERE id = ?').run(
      nextName,
      JSON.stringify(nextDivs),
      existing.id
    );
    const updated = hydrateTeamForRole(db.prepare('SELECT * FROM teams WHERE id = ?').get(existing.id), 'coach');
    io.to(`team:${existing.id}`).emit('team:updated', updated);
    res.json(updated);
  });

  router.post('/team/rotate-codes', requireRole('coach'), (req, res) => {
    const { rotateJoin = true, rotateCoach = false } = req.body || {};
    const existing = db.prepare('SELECT * FROM teams WHERE id = ?').get(req.user.team_id);
    if (!existing) return res.status(404).json({ error: 'Team not found' });

    const initials = existing.name
      .split(/\s+/)
      .map((w) => w[0])
      .join('')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 4) || 'TEAM';

    const nextJoin = rotateJoin ? generateTeamCode(initials) : existing.join_code;
    const nextCoach = rotateCoach ? generateTeamCode('COACH') : existing.coach_code;

    db.prepare('UPDATE teams SET join_code = ?, coach_code = ? WHERE id = ?').run(nextJoin, nextCoach, existing.id);
    res.json(hydrateTeamForRole(db.prepare('SELECT * FROM teams WHERE id = ?').get(existing.id), 'coach'));
  });

  // =========================================================================
  // FLEET STANDARDS: Export Backup, Import Backup, Reset (Coach Only)
  // =========================================================================
  router.get('/export-backup', requireRole('coach'), (req, res) => {
    const snapshot = exportFullSnapshot();
    const dateStr = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="sword_drills_backup_${dateStr}.json"`);
    res.send(JSON.stringify(snapshot, null, 2));
  });

  router.post('/import-backup', requireRole('coach'), (req, res) => {
    try {
      importFullSnapshot(req.body);
      clearUniqueBeginningsCache();
      io.emit('data:reloaded');
      res.json({ ok: true, message: 'Backup restored successfully.' });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.post('/admin/sync', requireRole('coach'), async (req, res) => {
    const result = await syncCloudDb();
    res.json({
      ok: result.ok !== false,
      ...result,
      storage: getStorageStatus()
    });
  });

  router.post('/reset', requireRole('coach'), (req, res) => {
    try {
      writeAtomicBackupJson();
      seedDatabase(true);
      clearUniqueBeginningsCache();
      io.emit('data:reloaded');
      res.json({ ok: true, message: 'Database reset to default seed data.' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // USERS & COACH ACCOUNT MANAGEMENT (Strictly Scoped to req.user.team_id)
  // =========================================================================
  router.get('/users', (req, res) => {
    const all = db.prepare(`
      SELECT * FROM users
      WHERE team_id = ?
      ORDER BY CASE role WHEN 'coach' THEN 1 WHEN 'parent' THEN 2 ELSE 3 END, id ASC
    `).all(req.user.team_id).map(hydrateUser);

    if (req.user.role === 'coach') {
      return res.json(all);
    }
    if (req.user.role === 'parent') {
      // Parents see themselves, all team quizzers (so they can link multiple kids), coaches, and fellow parents
      return res.json(all);
    }
    // Quizzer sees quizzers + coaches on their team
    return res.json(all.filter((u) => u.role === 'quizzer' || u.role === 'coach'));
  });

  router.post('/users', requireRole('coach'), (req, res) => {
    const {
      name,
      username,
      password,
      role,
      division = 'Intermediate',
      linked_quizzer_id = null,
      linked_quizzer_ids = [],
      avatar_color = '#6366f1'
    } = req.body || {};

    if (!name || !username || !password || !['quizzer', 'parent', 'coach'].includes(role)) {
      return res.status(400).json({ error: 'Name, username, password, and valid role are required.' });
    }
    if (String(password).length < 4) {
      return res.status(400).json({ error: 'Password must be at least 4 characters.' });
    }

    const cleanUsername = String(username).trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '');
    if (!cleanUsername) {
      return res.status(400).json({ error: 'Username must contain letters or numbers.' });
    }

    const existing = db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').get(cleanUsername);
    if (existing) {
      return res.status(409).json({ error: `Username "${cleanUsername}" is already taken.` });
    }

    const teamQuizzerIds = new Set(
      db.prepare("SELECT id FROM users WHERE team_id = ? AND role = 'quizzer'").all(req.user.team_id).map((r) => r.id)
    );
    let validLinkedIds = [];
    if (role === 'parent') {
      const incomingIds = Array.isArray(linked_quizzer_ids) && linked_quizzer_ids.length > 0
        ? linked_quizzer_ids
        : (linked_quizzer_id ? [linked_quizzer_id] : []);
      validLinkedIds = [...new Set(incomingIds.map(Number).filter((id) => teamQuizzerIds.has(id)))];
    }

    const { hash, salt } = hashPassword(password);
    const id = db.prepare(`
      INSERT INTO users (team_id, name, username, password_hash, password_salt, role, linked_quizzer_id, division, avatar_color)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      req.user.team_id,
      String(name).trim(),
      cleanUsername,
      hash,
      salt,
      role,
      validLinkedIds[0] || null,
      division,
      avatar_color
    ).lastInsertRowid;

    if (role === 'quizzer') {
      db.prepare(`
        INSERT OR IGNORE INTO quizzer_progress (quizzer_id, verse_id, mastery_level)
        SELECT ?, id, 1 FROM verses
      `).run(id);
    }

    if (role === 'parent' && validLinkedIds.length > 0) {
      const insLink = db.prepare('INSERT OR IGNORE INTO parent_quizzer_links (parent_id, quizzer_id) VALUES (?, ?)');
      for (const qid of validLinkedIds) insLink.run(id, qid);
    }

    const created = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    res.status(201).json(hydrateUser(created));
  });

  router.put('/users/:id/linked-quizzers', (req, res) => {
    const targetId = Number(req.params.id);
    const targetUser = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
    if (!targetUser || targetUser.team_id !== req.user.team_id) {
      return res.status(404).json({ error: 'User not found on your team.' });
    }
    if (req.user.role !== 'coach' && !(req.user.role === 'parent' && targetId === req.user.id)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const { quizzer_ids = [] } = req.body || {};
    const teamQuizzerIds = new Set(
      db.prepare("SELECT id FROM users WHERE team_id = ? AND role = 'quizzer'").all(req.user.team_id).map((r) => r.id)
    );
    const validIds = [...new Set((Array.isArray(quizzer_ids) ? quizzer_ids : []).map(Number).filter((id) => teamQuizzerIds.has(id)))];

    const tx = db.transaction(() => {
      db.prepare('DELETE FROM parent_quizzer_links WHERE parent_id = ?').run(targetId);
      const ins = db.prepare('INSERT OR IGNORE INTO parent_quizzer_links (parent_id, quizzer_id) VALUES (?, ?)');
      for (const qid of validIds) {
        ins.run(targetId, qid);
      }
      db.prepare('UPDATE users SET linked_quizzer_id = ? WHERE id = ?').run(validIds[0] || null, targetId);
    });
    tx();

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
    res.json(hydrateUser(updated));
  });

  // Parent-managed child creation (works even when a young child has no phone or login)
  router.post('/parent/children', requireRole('parent'), async (req, res) => {
    const {
      name,
      division,
      username = '',
      password = '',
      confirm_duplicate = false
    } = req.body || {};

    const cleanName = String(name || '').trim();
    if (!cleanName) {
      return res.status(400).json({ error: 'Child\'s name is required.' });
    }

    if (!confirm_duplicate) {
      const existingMatch = db.prepare(`
        SELECT id, name, username, division, has_own_login
        FROM users
        WHERE team_id = ? AND role = 'quizzer' AND LOWER(TRIM(name)) = LOWER(?)
      `).get(req.user.team_id, cleanName);
      if (existingMatch) {
        return res.status(409).json({
          error: `"${existingMatch.name}" already exists on your team. Open "Kids & Logins" to set up an iPad/phone login or "Link Existing" to link them instead of creating a duplicate.`,
          existingChild: {
            id: existingMatch.id,
            name: existingMatch.name,
            division: existingMatch.division,
            is_unclaimed: isPlaceholderManagedQuizzer({ ...existingMatch, role: 'quizzer' }),
            is_linked: isParentLinkedTo(req.user.id, existingMatch.id)
          }
        });
      }
    }

    const teamRow = db.prepare('SELECT * FROM teams WHERE id = ?').get(req.user.team_id);
    const activeDivs = (() => {
      try {
        const parsed = JSON.parse(teamRow?.active_divisions_json || '[]');
        return Array.isArray(parsed) && parsed.length > 0 ? parsed : ALL_DIVISIONS;
      } catch {
        return ALL_DIVISIONS;
      }
    })();

    const defaultDiv = activeDivs.includes('Beginner') ? 'Beginner' : activeDivs[0];
    const assignedDivision = division && activeDivs.includes(division) ? division : defaultDiv;

    const rawUsername = String(username || '').trim();
    const rawPassword = String(password || '');
    let finalUsername = '';
    let finalPassword = '';
    let hasOwnLogin = false;

    if (rawUsername) {
      finalUsername = rawUsername.toLowerCase().replace(/[^a-z0-9_.-]/g, '');
      if (!finalUsername) {
        return res.status(400).json({ error: 'Username must contain letters or numbers.' });
      }
      if (db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').get(finalUsername)) {
        return res.status(409).json({ error: `Username "${finalUsername}" is already taken.` });
      }
      if (rawPassword.length < 4) {
        return res.status(400).json({ error: 'Password must be at least 4 characters when giving a child their own login.' });
      }
      finalPassword = rawPassword;
      hasOwnLogin = true;
    } else {
      const slug = cleanName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 14) || 'quizzer';
      for (let attempt = 0; attempt < 10; attempt++) {
        const candidate = `${slug}_${crypto.randomBytes(2).toString('hex')}`;
        if (!db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').get(candidate)) {
          finalUsername = candidate;
          break;
        }
      }
      if (!finalUsername) {
        finalUsername = `${slug}_${Date.now().toString(36)}`;
      }
      finalPassword = crypto.randomBytes(16).toString('hex');
      hasOwnLogin = false;
    }

    const { hash, salt } = hashPassword(finalPassword);
    let newChildId = null;

    const tx = db.transaction(() => {
      newChildId = Number(
        db.prepare(`
          INSERT INTO users (team_id, name, username, password_hash, password_salt, role, linked_quizzer_id, division, avatar_color, has_own_login)
          VALUES (?, ?, ?, ?, ?, 'quizzer', NULL, ?, '#10b981', ?)
        `).run(req.user.team_id, cleanName, finalUsername, hash, salt, assignedDivision, hasOwnLogin ? 1 : 0).lastInsertRowid
      );

      db.prepare(`
        INSERT OR IGNORE INTO quizzer_progress (quizzer_id, verse_id, mastery_level)
        SELECT ?, id, 1 FROM verses
      `).run(newChildId);

      db.prepare('INSERT OR IGNORE INTO parent_quizzer_links (parent_id, quizzer_id) VALUES (?, ?)').run(
        req.user.id,
        newChildId
      );

      const parentRow = db.prepare('SELECT linked_quizzer_id FROM users WHERE id = ?').get(req.user.id);
      if (!parentRow?.linked_quizzer_id) {
        db.prepare('UPDATE users SET linked_quizzer_id = ? WHERE id = ?').run(newChildId, req.user.id);
      }
    });
    tx();

    await syncCloudDb();
    io.to(`team:${req.user.team_id}`).emit('team:roster_updated', { childId: newChildId });

    const childRow = db.prepare('SELECT * FROM users WHERE id = ?').get(newChildId);
    const parentRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    res.status(201).json({
      child: hydrateUser(childRow),
      user: hydrateUser(parentRow),
      hasOwnLogin
    });
  });

  // Parent sets up or updates their linked child's own iPad / phone login (username-only, password-only, or both when already active)
  router.post('/parent/children/:childId/login', requireRole('parent'), async (req, res) => {
    const childId = Number(req.params.childId);
    const childRow = db.prepare(
      "SELECT * FROM users WHERE id = ? AND team_id = ? AND role = 'quizzer'"
    ).get(childId, req.user.team_id);
    if (!childRow || !isParentLinkedTo(req.user.id, childId)) {
      return res.status(403).json({ error: 'You can only manage logins for your linked children.' });
    }

    const isUnclaimed = isPlaceholderManagedQuizzer(childRow);
    const rawUsername = String(req.body?.username || '').trim();
    const rawPassword = String(req.body?.password || '');
    const cleanUsername = rawUsername
      ? rawUsername.toLowerCase().replace(/[^a-z0-9_.-]/g, '')
      : '';

    if (rawUsername && !cleanUsername) {
      return res.status(400).json({ error: 'Username must contain letters or numbers.' });
    }

    const finalUsername = cleanUsername || String(childRow.username || '');
    const usernameChanged = cleanUsername && cleanUsername !== String(childRow.username || '').toLowerCase();
    const passwordChanged = rawPassword.length > 0;

    if (isUnclaimed) {
      if (!cleanUsername) {
        return res.status(400).json({ error: 'Username must contain letters or numbers.' });
      }
      if (rawPassword.length < 4) {
        return res.status(400).json({ error: 'Password must be at least 4 characters.' });
      }
    } else {
      if (!usernameChanged && !passwordChanged) {
        return res.status(400).json({ error: 'Enter a new username or a new password to update.' });
      }
      if (passwordChanged && rawPassword.length < 4) {
        return res.status(400).json({ error: 'Password must be at least 4 characters.' });
      }
    }

    if (usernameChanged || isUnclaimed) {
      const conflict = db.prepare(
        'SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ?'
      ).get(finalUsername, childId);
      if (conflict) {
        return res.status(409).json({ error: `Username "${finalUsername}" is already taken.` });
      }
    }

    if (passwordChanged || isUnclaimed) {
      const { hash, salt } = hashPassword(rawPassword);
      db.prepare(`
        UPDATE users
        SET username = ?, password_hash = ?, password_salt = ?, has_own_login = 1
        WHERE id = ?
      `).run(finalUsername, hash, salt, childId);
    } else {
      db.prepare('UPDATE users SET username = ?, has_own_login = 1 WHERE id = ?').run(finalUsername, childId);
    }

    await syncCloudDb();
    io.to(`team:${req.user.team_id}`).emit('team:roster_updated', { childId });

    const updatedChild = db.prepare('SELECT * FROM users WHERE id = ?').get(childId);
    const parentRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    res.json({
      ok: true,
      child: hydrateUser(updatedChild),
      user: hydrateUser(parentRow)
    });
  });

  router.patch('/users/:id/credentials', requireRole('coach'), async (req, res) => {
    const targetId = Number(req.params.id);
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
    if (!target || target.team_id !== req.user.team_id) {
      return res.status(404).json({ error: 'User not found on your team.' });
    }

    const rawUsername = String(req.body?.username || '').trim();
    const rawPassword = String(req.body?.newPassword || '');
    const cleanUsername = rawUsername
      ? rawUsername.toLowerCase().replace(/[^a-z0-9_.-]/g, '')
      : '';

    if (rawUsername && !cleanUsername) {
      return res.status(400).json({ error: 'Username must contain letters or numbers.' });
    }
    const usernameChanged = Boolean(rawUsername) && cleanUsername !== String(target.username || '').toLowerCase();
    const passwordChanged = rawPassword.length > 0;

    if (!usernameChanged && !passwordChanged) {
      return res.status(400).json({ error: 'Enter a new username or a new password to update.' });
    }
    if (usernameChanged) {
      const conflict = db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ?').get(cleanUsername, targetId);
      if (conflict) {
        return res.status(409).json({ error: `Username "${cleanUsername}" is already taken.` });
      }
    }
    if (passwordChanged && rawPassword.length < 4) {
      return res.status(400).json({ error: 'New password must be at least 4 characters.' });
    }

    const nextUsername = usernameChanged ? cleanUsername : target.username;
    if (passwordChanged) {
      const { hash, salt } = hashPassword(rawPassword);
      db.prepare(`
        UPDATE users
        SET username = ?, password_hash = ?, password_salt = ?, has_own_login = CASE WHEN role = 'quizzer' THEN 1 ELSE has_own_login END
        WHERE id = ?
      `).run(nextUsername, hash, salt, targetId);
    } else {
      db.prepare(`
        UPDATE users
        SET username = ?, has_own_login = CASE WHEN role = 'quizzer' THEN 1 ELSE has_own_login END
        WHERE id = ?
      `).run(nextUsername, targetId);
    }

    await syncCloudDb();
    io.to(`team:${req.user.team_id}`).emit('team:roster_updated', { userId: targetId });
    const updatedRow = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
    res.json({
      ok: true,
      user: hydrateUser(updatedRow),
      usernameChanged,
      passwordChanged
    });
  });

  router.patch('/users/:id/password', requireRole('coach'), async (req, res) => {
    const { newPassword } = req.body || {};
    if (!newPassword || String(newPassword).length < 4) {
      return res.status(400).json({ error: 'New password must be at least 4 characters.' });
    }
    const target = db.prepare('SELECT id, team_id FROM users WHERE id = ?').get(req.params.id);
    if (!target || target.team_id !== req.user.team_id) {
      return res.status(404).json({ error: 'User not found on your team.' });
    }
    const { hash, salt } = hashPassword(newPassword);
    db.prepare('UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?').run(hash, salt, req.params.id);
    await syncCloudDb();
    io.to(`team:${req.user.team_id}`).emit('team:roster_updated', { userId: target.id });
    res.json({ ok: true });
  });

  router.delete('/users/:id', requireRole('coach'), async (req, res) => {
    const targetId = Number(req.params.id);
    if (targetId === req.user.id) {
      return res.status(400).json({ error: 'You cannot delete your own logged-in coach account.' });
    }
    const target = db.prepare('SELECT id, team_id FROM users WHERE id = ?').get(targetId);
    if (!target || target.team_id !== req.user.team_id) {
      return res.status(404).json({ error: 'User not found on your team.' });
    }
    db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
    await syncCloudDb();
    io.to(`team:${req.user.team_id}`).emit('team:roster_updated', { removedUserId: targetId });
    res.json({ ok: true });
  });

  router.patch('/users/:id/settings', async (req, res) => {
    const targetId = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
    if (!existing || existing.team_id !== req.user.team_id) {
      return res.status(404).json({ error: 'User not found' });
    }
    const isSelf = targetId === req.user.id;
    const isCoach = req.user.role === 'coach';
    let isParentOfTarget = false;
    if (req.user.role === 'parent' && !isSelf) {
      const linkRow = db.prepare(
        'SELECT 1 FROM parent_quizzer_links WHERE parent_id = ? AND quizzer_id = ?'
      ).get(req.user.id, targetId);
      isParentOfTarget = Boolean(linkRow) || Number(req.user.linked_quizzer_id) === targetId;
    }
    if (!isCoach && !isSelf && !isParentOfTarget) {
      return res.status(403).json({ error: 'Cannot modify another user\'s settings.' });
    }
    const {
      notification_webhook_url,
      push_subscription_json,
      linked_quizzer_id,
      default_mem_method
    } = req.body || {};

    let nextDefaultMethod = existing.default_mem_method || 'phrase-chain';
    if (default_mem_method !== undefined) {
      const candidate = String(default_mem_method);
      if (!VALID_MEM_METHODS.includes(candidate)) {
        return res.status(400).json({ error: 'Invalid default_mem_method' });
      }
      nextDefaultMethod = candidate;
    }

    if (isParentOfTarget && !isSelf && !isCoach) {
      db.prepare('UPDATE users SET default_mem_method = ? WHERE id = ?').run(nextDefaultMethod, targetId);
    } else {
      db.prepare(`
        UPDATE users
        SET notification_webhook_url = ?,
            push_subscription_json = ?,
            linked_quizzer_id = ?,
            default_mem_method = ?
        WHERE id = ?
      `).run(
        notification_webhook_url !== undefined ? notification_webhook_url : existing.notification_webhook_url,
        push_subscription_json !== undefined ? push_subscription_json : existing.push_subscription_json,
        isCoach && linked_quizzer_id !== undefined ? linked_quizzer_id : existing.linked_quizzer_id,
        nextDefaultMethod,
        targetId
      );
    }
    await syncCloudDb();
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
    res.json(hydrateUser(updated));
  });

  function syncLegacyUserPushField(userId) {
    const latest = db.prepare(
      'SELECT subscription_json FROM push_subscriptions WHERE user_id = ? ORDER BY updated_at DESC, id DESC LIMIT 1'
    ).get(userId);
    db.prepare('UPDATE users SET push_subscription_json = ? WHERE id = ?').run(
      latest ? latest.subscription_json : null,
      userId
    );
  }

  function listUserPushDevices(userId) {
    return db.prepare(
      'SELECT id, endpoint, device_label, created_at, updated_at FROM push_subscriptions WHERE user_id = ? ORDER BY updated_at DESC, id DESC'
    ).all(userId);
  }

  router.get('/push/devices', (req, res) => {
    const devices = listUserPushDevices(req.user.id);
    res.json({ devices, count: devices.length });
  });

  router.delete('/push/devices/:id', async (req, res) => {
    const deviceId = Number(req.params.id);
    db.prepare('DELETE FROM push_subscriptions WHERE id = ? AND user_id = ?').run(deviceId, req.user.id);
    syncLegacyUserPushField(req.user.id);
    await syncCloudDb();
    const devices = listUserPushDevices(req.user.id);
    res.json({ ok: true, devices, count: devices.length });
  });

  router.post('/push/subscribe', async (req, res) => {
    const { userId, subscription, endpoint, deviceLabel = '', allDevices = false } = req.body || {};
    const targetId = userId ? Number(userId) : req.user.id;
    if (req.user.role !== 'coach' && targetId !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    if (subscription && typeof subscription === 'object' && typeof subscription.endpoint === 'string' && subscription.endpoint.trim()) {
      const cleanEndpoint = subscription.endpoint.trim();
      const cleanLabel = String(deviceLabel || '').trim().slice(0, 80) || 'Browser Device';
      db.prepare(`
        INSERT INTO push_subscriptions (user_id, endpoint, subscription_json, device_label, updated_at)
        VALUES (?, ?, ?, ?, datetime('now'))
        ON CONFLICT(endpoint) DO UPDATE SET
          user_id = excluded.user_id,
          subscription_json = excluded.subscription_json,
          device_label = excluded.device_label,
          updated_at = datetime('now')
      `).run(targetId, cleanEndpoint, JSON.stringify(subscription), cleanLabel);
    } else if (typeof endpoint === 'string' && endpoint.trim() && !allDevices) {
      db.prepare('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?').run(targetId, endpoint.trim());
    } else {
      db.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').run(targetId);
    }

    syncLegacyUserPushField(targetId);
    await syncCloudDb();
    const devices = listUserPushDevices(targetId);
    res.json({ ok: true, enabled: devices.length > 0, deviceCount: devices.length, devices });
  });

  router.post('/push/test', async (req, res) => {
    const result = await sendTestPushNotification(req.user, req.body?.endpoint || null);
    if (result.removedExpired > 0) {
      syncLegacyUserPushField(req.user.id);
      await syncCloudDb();
    }
    if (result.attempted === 0) {
      return res.status(400).json({
        error: 'No devices are subscribed to push notifications yet. Tap "Enable on This Device" first.'
      });
    }
    if (result.sent === 0) {
      return res.status(502).json({
        error: result.errors?.[0] || 'Push delivery failed. Try turning notifications off and back on from this device.',
        ...result
      });
    }
    res.json({ ok: true, ...result });
  });

  // =========================================================================
  // VERSES, CONTEXT-FIRST PASS, MATERIAL IMPORTER & QUICK REFERENCE
  // =========================================================================
  router.get('/verses', (req, res) => {
    const { chapter, division, search } = req.query;
    let sql = 'SELECT * FROM verses WHERE 1=1';
    const params = [];
    if (chapter && chapter !== 'all') {
      sql += ' AND chapter = ?';
      params.push(Number(chapter));
    }
    if (search) {
      sql += " AND (text LIKE ? OR book LIKE ? OR CAST(chapter AS TEXT) || ':' || CAST(verse AS TEXT) LIKE ?)";
      const like = `%${search}%`;
      params.push(like, like, like);
    }
    sql += ' ORDER BY book ASC, chapter ASC, verse ASC';
    const numMap = getVerseNumberMapForDivision(division || 'All');
    const rows = db.prepare(sql).all(...params)
      .filter((r) => !division || division === 'All' || verseMatchesDivision(r.division_tag, division))
      .map((r) => ({
        ...r,
        unique_words: JSON.parse(r.unique_words || '[]'),
        reference: `${r.book} ${r.chapter}:${r.verse}`,
        verse_number: numMap.get(Number(r.id)) || null
      }));
    res.json(rows);
  });

  router.get('/verses/:id/context', (req, res) => {
    const verseId = Number(req.params.id);
    const target = db.prepare('SELECT * FROM verses WHERE id = ?').get(verseId);
    if (!target) return res.status(404).json({ error: 'Verse not found' });

    const saved = db.prepare('SELECT * FROM verse_context_notes WHERE verse_id = ?').get(verseId);
    const allVerses = db.prepare('SELECT * FROM verses ORDER BY book, chapter, verse').all();
    const getContentWords = (txt) =>
      tokenize(txt).map((w) => w.toLowerCase()).filter((w) => w.length >= 3 && !CONTEXT_STOP_WORDS.has(w));
    const getBigrams = (toks) => {
      const bigrams = new Set();
      for (let i = 0; i < toks.length - 1; i++) bigrams.add(`${toks[i]} ${toks[i + 1]}`);
      return bigrams;
    };

    const targetTokens = getContentWords(target.text);
    const targetSet = new Set(targetTokens);
    const targetBigrams = getBigrams(targetTokens);

    const intraCounts = {};
    for (const t of targetTokens) intraCounts[t] = (intraCounts[t] || 0) + 1;
    const repeatedInVerse = Object.entries(intraCounts)
      .filter(([, count]) => count >= 2)
      .map(([word, count]) => ({ word, count }));

    const ctxNumMap = getVerseNumberMapForDivision(req.query.division || 'All');
    const fallbackCtxNumMap = req.query.division && req.query.division !== 'All'
      ? getVerseNumberMapForDivision('All')
      : ctxNumMap;
    const getCtxNum = (id) => ctxNumMap.get(Number(id)) || fallbackCtxNumMap.get(Number(id)) || null;

    const similarVerses = [];
    for (const other of allVerses) {
      if (other.id === target.id) continue;
      const otherTokens = getContentWords(other.text);
      const otherSet = new Set(otherTokens);
      const otherBigrams = getBigrams(otherTokens);

      const sharedWords = [...targetSet].filter((w) => otherSet.has(w));
      const sharedPhrases = [...targetBigrams].filter((b) => otherBigrams.has(b));
      const score = sharedWords.length + sharedPhrases.length * 2;
      if (sharedWords.length >= 2 || sharedPhrases.length >= 1) {
        similarVerses.push({
          verse_id: other.id,
          verse_number: getCtxNum(other.id),
          reference: `${other.book} ${other.chapter}:${other.verse}`,
          text: other.text,
          sharedWords,
          sharedPhrases,
          score
        });
      }
    }
    similarVerses.sort((a, b) => b.score - a.score);

    const qr = extractQuickReference([target]);
    const autoNotes = {
      verse_id: verseId,
      who_text: qr.people.map((p) => p.item).join(', ') || 'Identify who is speaking or acting in this passage.',
      what_text: 'Summarize the core action, command, or promise in one short phrase.',
      where_text: qr.places.map((p) => p.item).join(', ') || `Acts Chapter ${target.chapter} setting`,
      when_text: `Timeline position: Acts ${target.chapter}:${target.verse}`,
      why_text: 'Connect why this verse sits right here in the chapter flow.',
      hooks_text: repeatedInVerse.length
        ? `Repeated words inside verse: ${repeatedInVerse.map((r) => `${r.word} (${r.count}x)`).join(', ')}`
        : ''
    };

    res.json({
      verse: {
        ...target,
        verse_number: getCtxNum(target.id),
        reference: `${target.book} ${target.chapter}:${target.verse}`
      },
      notes: saved || autoNotes,
      isSaved: Boolean(saved),
      repeatedInVerse,
      similarVerses: similarVerses.slice(0, 4)
    });
  });

  router.put('/verses/:id/context', (req, res) => {
    const verseId = Number(req.params.id);
    const { who_text = '', what_text = '', where_text = '', when_text = '', why_text = '', hooks_text = '' } = req.body || {};
    db.prepare(`
      INSERT INTO verse_context_notes (verse_id, who_text, what_text, where_text, when_text, why_text, hooks_text, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(verse_id) DO UPDATE SET
        who_text = excluded.who_text,
        what_text = excluded.what_text,
        where_text = excluded.where_text,
        when_text = excluded.when_text,
        why_text = excluded.why_text,
        hooks_text = excluded.hooks_text,
        updated_at = datetime('now')
    `).run(verseId, who_text, what_text, where_text, when_text, why_text, hooks_text);

    res.json(db.prepare('SELECT * FROM verse_context_notes WHERE verse_id = ?').get(verseId));
  });

  router.post('/verses', requireRole('coach'), (req, res) => {
    const { book, chapter, verse, text, division_tag = 'All' } = req.body;
    if (!book || !chapter || !verse || !text) {
      return res.status(400).json({ error: 'book, chapter, verse, and text are required' });
    }
    try {
      db.prepare(`
        INSERT INTO verses (book, chapter, verse, text, division_tag)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(book, chapter, verse) DO UPDATE SET text = excluded.text, division_tag = excluded.division_tag
      `).run(book.trim(), Number(chapter), Number(verse), text.trim(), division_tag);
      recalculateUniqueWords();
      clearUniqueBeginningsCache();
      const created = db.prepare('SELECT * FROM verses WHERE book = ? AND chapter = ? AND verse = ?').get(book.trim(), Number(chapter), Number(verse));
      res.status(201).json({ ...created, unique_words: JSON.parse(created.unique_words || '[]') });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  function importVersesBatch(incoming, replaceExisting = false) {
    writeAtomicBackupJson();
    const dedupedMap = new Map();
    for (const v of incoming) {
      if (!v.book || !v.chapter || !v.verse || !v.text) continue;
      const entry = {
        book: String(v.book).trim(),
        chapter: Number(v.chapter),
        verse: Number(v.verse),
        text: String(v.text).trim(),
        division_tag: v.division_tag ? String(v.division_tag).trim() : 'All'
      };
      dedupedMap.set(`${entry.book}|${entry.chapter}|${entry.verse}`, entry);
    }
    const valid = Array.from(dedupedMap.values());
    if (valid.length === 0) return 0;

    let uniqueMap = null;
    if (replaceExisting) {
      // Compute unique words across the incoming season and upsert IN PLACE so existing
      // verses.id values stay unchanged and ON DELETE CASCADE never wipes quizzer_progress,
      // daily_assignments, or verse_context_notes.
      uniqueMap = computeUniqueWordsMap(valid.map((v, idx) => ({ id: idx, text: v.text })));
    }

    const CHUNK_SIZE = 50;
    for (let i = 0; i < valid.length; i += CHUNK_SIZE) {
      const chunk = valid.slice(i, i + CHUNK_SIZE);
      const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?)').join(', ');
      const params = [];
      for (let j = 0; j < chunk.length; j++) {
        const v = chunk[j];
        const uw = uniqueMap ? JSON.stringify(uniqueMap.get(i + j) || []) : '[]';
        params.push(v.book, v.chapter, v.verse, v.text, uw, v.division_tag);
      }
      db.prepare(`
        INSERT INTO verses (book, chapter, verse, text, unique_words, division_tag)
        VALUES ${placeholders}
        ON CONFLICT(book, chapter, verse) DO UPDATE SET
          text = excluded.text,
          unique_words = excluded.unique_words,
          division_tag = excluded.division_tag
      `).run(...params);
    }

    if (replaceExisting) {
      // Delete only stale verses that are NOT in the newly loaded season
      const existingVerses = db.prepare('SELECT id, book, chapter, verse FROM verses').all();
      const staleIds = [];
      for (const row of existingVerses) {
        if (!dedupedMap.has(`${row.book}|${row.chapter}|${row.verse}`)) {
          staleIds.push(row.id);
        }
      }
      const DEL_CHUNK = 200;
      for (let i = 0; i < staleIds.length; i += DEL_CHUNK) {
        const slice = staleIds.slice(i, i + DEL_CHUNK);
        const delPlaceholders = slice.map(() => '?').join(',');
        db.prepare(`DELETE FROM verses WHERE id IN (${delPlaceholders})`).run(...slice);
      }
    } else {
      recalculateUniqueWords();
    }

    db.exec(`
      INSERT OR IGNORE INTO quizzer_progress (quizzer_id, verse_id, mastery_level)
      SELECT u.id, v.id, 1
      FROM users u
      CROSS JOIN verses v
      WHERE u.role = 'quizzer'
    `);

    clearUniqueBeginningsCache();
    return valid.length;
  }

  router.get('/material/seasons', (req, res) => {
    let activeSeason = null;
    try {
      const raw = getAppConfig('active_season');
      if (raw) activeSeason = JSON.parse(raw);
    } catch (_) {}
    res.json({
      seasons: getOfficialSeasonsSummary(),
      activeSeason
    });
  });

  router.post('/material/pull-official', requireRole('coach'), async (req, res) => {
    const { seasonId = 'upci-2027-all', replaceExisting = true } = req.body || {};
    try {
      const { season, verses, countsByDivision } = await pullOfficialSeason(seasonId);
      const importedCount = importVersesBatch(verses, Boolean(replaceExisting));
      const activeMeta = {
        ...season,
        loadedAt: new Date().toISOString(),
        totalVerses: importedCount,
        countsByDivision
      };
      setAppConfig('active_season', JSON.stringify(activeMeta));
      await syncCloudDb();
      io.emit('verses:updated');
      res.json({
        ok: true,
        season: activeMeta,
        importedCount,
        countsByDivision
      });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.post('/material/pull-custom', requireRole('coach'), async (req, res) => {
    const { referencesText, divisionTag = 'All', replaceExisting = false } = req.body || {};
    try {
      const { verses, parsedReferences } = await pullCustomKjvReferences(referencesText, divisionTag);
      const importedCount = importVersesBatch(verses, Boolean(replaceExisting));
      await syncCloudDb();
      io.emit('verses:updated');
      res.json({
        ok: true,
        importedCount,
        parsedReferences
      });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.post('/verses/import', requireRole('coach'), async (req, res) => {
    const { verses: incoming, replaceExisting = false } = req.body;
    if (!Array.isArray(incoming) || incoming.length === 0) {
      return res.status(400).json({ error: 'Provide a non-empty verses array' });
    }
    try {
      const importedCount = importVersesBatch(incoming, Boolean(replaceExisting));
      await syncCloudDb();
      io.emit('verses:updated');
      res.json({ ok: true, importedCount });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/verses/:id', requireRole('coach'), (req, res) => {
    db.prepare('DELETE FROM verses WHERE id = ?').run(req.params.id);
    recalculateUniqueWords();
    clearUniqueBeginningsCache();
    io.emit('verses:updated');
    res.json({ ok: true });
  });

  function getVersesForDivision(division) {
    const all = db.prepare('SELECT * FROM verses ORDER BY book ASC, chapter ASC, verse ASC').all();
    return !division || division === 'All'
      ? all
      : all.filter((v) => verseMatchesDivision(v.division_tag, division));
  }

  const uniqueBeginningsCache = new Map();
  const verseNumberCache = new Map();

  function clearUniqueBeginningsCache() {
    uniqueBeginningsCache.clear();
    verseNumberCache.clear();
  }

  function getVerseNumberMapForDivision(division) {
    const key = String(division || 'All').trim() || 'All';
    if (verseNumberCache.has(key)) {
      return verseNumberCache.get(key);
    }
    const list = getVersesForDivision(key);
    const map = new Map();
    list.forEach((v, idx) => map.set(Number(v.id), idx + 1));
    verseNumberCache.set(key, map);
    return map;
  }

  function getUniqueBeginningsMapForDivision(division) {
    const key = String(division || 'All').trim() || 'All';
    if (uniqueBeginningsCache.has(key)) {
      return uniqueBeginningsCache.get(key);
    }
    const items = buildUniqueBeginnings(getVersesForDivision(key));
    const map = new Map(
      items.map((it) => [
        it.verse_id,
        { wordCount: it.wordCount, uniqueBeginning: it.uniqueBeginning }
      ])
    );
    uniqueBeginningsCache.set(key, map);
    return map;
  }

  router.get('/quick-reference', (req, res) => {
    const verses = getVersesForDivision(req.query.division);
    res.json(extractQuickReference(verses));
  });

  router.get('/concordance', (req, res) => {
    const division = String(req.query.division || 'All').trim() || 'All';
    const verses = getVersesForDivision(division);
    res.json({
      division,
      ...buildWordConcordance(verses)
    });
  });

  router.get('/unique-beginnings', (req, res) => {
    const division = String(req.query.division || 'All').trim() || 'All';
    const verses = getVersesForDivision(division);
    res.json({
      division,
      totalVerses: verses.length,
      items: buildUniqueBeginnings(verses)
    });
  });

  // =========================================================================
  // QUIZZER PROGRESS (Levels 1–4) & COACH TEAM MATRIX (Team + Multi-Kid Scoped)
  // =========================================================================
  router.get('/progress/:quizzerId', (req, res) => {
    const quizzerId = Number(req.params.quizzerId);
    const targetQuizzer = db.prepare('SELECT id, team_id, division FROM users WHERE id = ?').get(quizzerId);
    if (!targetQuizzer || targetQuizzer.team_id !== req.user.team_id) {
      return res.status(403).json({ error: 'Quizzer not found on your team.' });
    }
    if (req.user.role === 'quizzer' && quizzerId !== req.user.id) {
      return res.status(403).json({ error: 'Quizzers can only view their own progress.' });
    }
    if (req.user.role === 'parent' && !isParentLinkedTo(req.user.id, quizzerId)) {
      return res.status(403).json({ error: 'Parents can only view their linked quizzers.' });
    }

    const rawDivParam = req.query.division ? String(req.query.division).trim() : '';
    const effectiveDiv =
      req.user.role === 'coach' && rawDivParam && rawDivParam.toLowerCase() !== 'auto'
        ? rawDivParam
        : (targetQuizzer.division || '');

    let rows = db.prepare(`
      SELECT
        v.id AS verse_id, v.book, v.chapter, v.verse, v.text, v.unique_words, v.division_tag,
        COALESCE(p.mastery_level, 1) AS mastery_level,
        COALESCE(p.correct_streak, 0) AS correct_streak,
        COALESCE(p.total_correct, 0) AS total_correct,
        COALESCE(p.total_errors, 0) AS total_errors,
        p.last_quizzed_at,
        p.updated_at
      FROM verses v
      LEFT JOIN quizzer_progress p ON p.verse_id = v.id AND p.quizzer_id = ?
      ORDER BY v.book ASC, v.chapter ASC, v.verse ASC
    `).all(quizzerId).map((r) => ({
      ...r,
      reference: `${r.book} ${r.chapter}:${r.verse}`,
      unique_words: JSON.parse(r.unique_words || '[]')
    }));

    if (effectiveDiv && effectiveDiv.toLowerCase() !== 'all') {
      rows = rows.filter((r) => verseMatchesDivision(r.division_tag, effectiveDiv));
    }
    const numMap = getVerseNumberMapForDivision(effectiveDiv || 'All');
    rows = rows.map((r, idx) => ({
      ...r,
      verse_number: numMap.get(Number(r.verse_id)) || (idx + 1)
    }));
    res.json(rows);
  });

  router.post('/progress/update', async (req, res) => {
    const { quizzer_id, verse_id, mastery_level, self_grade, complete_assignment = false } = req.body || {};
    const targetQuizzerId = Number(quizzer_id);
    if (!targetQuizzerId || !verse_id) {
      return res.status(400).json({ error: 'quizzer_id and verse_id are required' });
    }
    const targetQuizzer = db.prepare('SELECT id, team_id FROM users WHERE id = ?').get(targetQuizzerId);
    if (!targetQuizzer || targetQuizzer.team_id !== req.user.team_id) {
      return res.status(403).json({ error: 'Quizzer not found on your team.' });
    }
    if (req.user.role === 'quizzer' && targetQuizzerId !== req.user.id) {
      return res.status(403).json({ error: 'Cannot modify another quizzer\'s progress.' });
    }
    if (req.user.role === 'parent' && !isParentLinkedTo(req.user.id, targetQuizzerId)) {
      return res.status(403).json({ error: 'Cannot modify an unlinked quizzer.' });
    }
    if (isBeginnerQuizzerUser(req.user) && mastery_level !== undefined && mastery_level !== null && mastery_level !== '') {
      return res.status(403).json({ error: 'Parents and coaches set mastery levels for Beginner quizzers.' });
    }

    const existing = db.prepare(
      'SELECT * FROM quizzer_progress WHERE quizzer_id = ? AND verse_id = ?'
    ).get(targetQuizzerId, verse_id);

    const prevLevel = existing ? existing.mastery_level : 1;
    let newLevel = mastery_level ? Math.max(1, Math.min(4, Number(mastery_level))) : prevLevel;
    let streak = existing ? existing.correct_streak : 0;
    let totalCorrect = existing ? existing.total_correct : 0;
    let totalErrors = existing ? existing.total_errors : 0;

    if (self_grade === 'got_it') {
      totalCorrect += 1;
      streak += 1;
      newLevel = prevLevel; // Review only — levels change only by explicit human selection
    } else if (self_grade === 'missed') {
      totalErrors += 1;
      streak = 0;
      newLevel = prevLevel; // Review only — levels change only by explicit human selection
    } else if (self_grade === 'reviewed') {
      totalCorrect += 1;
      newLevel = prevLevel; // Review only — levels change only by explicit human selection
    } else if (mastery_level !== undefined && mastery_level !== null && mastery_level !== '') {
      if (newLevel >= 3) {
        totalCorrect += 1;
        streak += 1;
      } else if (newLevel === 2) {
        totalCorrect += 1;
        streak = 0;
      } else {
        streak = 0;
      }
    }

    db.prepare(`
      INSERT INTO quizzer_progress (quizzer_id, verse_id, mastery_level, correct_streak, total_correct, total_errors, last_quizzed_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
      ON CONFLICT(quizzer_id, verse_id) DO UPDATE SET
        mastery_level = excluded.mastery_level,
        correct_streak = excluded.correct_streak,
        total_correct = excluded.total_correct,
        total_errors = excluded.total_errors,
        last_quizzed_at = datetime('now'),
        updated_at = datetime('now')
    `).run(targetQuizzerId, verse_id, newLevel, streak, totalCorrect, totalErrors);

    const verse = db.prepare('SELECT book, chapter, verse FROM verses WHERE id = ?').get(verse_id);
    const verseRef = verse ? `${verse.book} ${verse.chapter}:${verse.verse}` : `Verse #${verse_id}`;

    if (newLevel >= 3 || Boolean(complete_assignment)) {
      autoCompleteTodayAssignment(targetQuizzerId, verse_id, req.user.team_id);
    }

    if (prevLevel !== newLevel && mastery_level !== undefined && mastery_level !== null && mastery_level !== '') {
      logActivity(
        req.user.team_id,
        targetQuizzerId,
        req.user,
        'level',
        `Leveled ${verseRef}: L${prevLevel} → L${newLevel}`,
        'Updated mastery level manually',
        { verse_id: Number(verse_id), reference: verseRef, prev_level: prevLevel, new_level: newLevel }
      );
    } else {
      logActivity(
        req.user.team_id,
        targetQuizzerId,
        req.user,
        'study',
        `Reviewed ${verseRef}`,
        self_grade ? `Self-check: ${self_grade.replace('_', ' ')} • Level stays L${newLevel}` : `Stays at L${newLevel}`,
        { verse_id: Number(verse_id), reference: verseRef, mastery_level: newLevel, self_grade: self_grade || null }
      );
    }

    await syncCloudDb();
    io.to(`team:${req.user.team_id}`).emit('progress:updated', { quizzer_id: targetQuizzerId, verse_id, prevLevel, newLevel, verseRef });
    res.json({ ok: true, prevLevel, newLevel, correct_streak: streak, verseRef });
  });

  router.get('/team-matrix', requireRole('coach'), (req, res) => {
    const quizzers = db.prepare(
      "SELECT id, name, username, division, avatar_color FROM users WHERE team_id = ? AND role = 'quizzer' ORDER BY name"
    ).all(req.user.team_id);
    const verses = db.prepare('SELECT id, book, chapter, verse, division_tag FROM verses ORDER BY book, chapter, verse').all();
    const progressRows = db.prepare('SELECT * FROM quizzer_progress').all();
    const progMap = new Map();
    for (const p of progressRows) {
      progMap.set(`${p.quizzer_id}:${p.verse_id}`, p);
    }

    const matrix = quizzers.map((q) => {
      const divVerses = verses.filter((v) => verseMatchesDivision(v.division_tag, q.division));
      const qVerses = divVerses.length > 0 ? divVerses : verses;
      const counts = { 1: 0, 2: 0, 3: 0, 4: 0 };
      const byChapter = {};
      for (const v of qVerses) {
        const p = progMap.get(`${q.id}:${v.id}`);
        const lvl = p ? p.mastery_level : 1;
        counts[lvl]++;
        const chKey = `${v.book} ${v.chapter}`;
        if (!byChapter[chKey]) byChapter[chKey] = { total: 0, sum: 0, level4: 0 };
        byChapter[chKey].total++;
        byChapter[chKey].sum += lvl;
        if (lvl === 4) byChapter[chKey].level4++;
      }
      const total = qVerses.length || 1;
      const readinessPct = Math.round(((counts[3] * 0.7 + counts[4]) / total) * 100);
      return {
        ...q,
        counts,
        totalVerses: qVerses.length,
        readinessPct,
        byChapter
      };
    });

    res.json({ quizzers: matrix, totalVerses: verses.length });
  });

  // =========================================================================
  // REVIEW GAMES (Verse Rush, Verse Climb, Beat the Clock, Verse Snake)
  // =========================================================================
  function creditReviewedVerses(quizzerId, verseIds, teamId) {
    if (!quizzerId || !Array.isArray(verseIds) || verseIds.length === 0) return;
    const uniqueIds = [...new Set(verseIds.map(Number).filter((id) => Number.isInteger(id) && id > 0))];
    if (uniqueIds.length === 0) return;

    const CHUNK_SIZE = 50;
    for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
      const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
      const placeholders = chunk.map(() => "(?, ?, 1, 1, 1, datetime('now'), datetime('now'))").join(', ');
      const params = [];
      for (const vid of chunk) {
        params.push(quizzerId, vid);
      }
      db.prepare(`
        INSERT INTO quizzer_progress (
          quizzer_id, verse_id, mastery_level, correct_streak, total_correct, last_quizzed_at, updated_at
        )
        VALUES ${placeholders}
        ON CONFLICT(quizzer_id, verse_id) DO UPDATE SET
          correct_streak = COALESCE(quizzer_progress.correct_streak, 0) + 1,
          total_correct = COALESCE(quizzer_progress.total_correct, 0) + 1,
          last_quizzed_at = datetime('now'),
          updated_at = datetime('now')
      `).run(...params);
    }
    io.to(`team:${teamId}`).emit('progress:updated', { quizzer_id: quizzerId });
  }

  router.get('/games/summary', (req, res) => {
    const targetQuizzerId = getTargetQuizzerId(req);
    const scoreUserId = targetQuizzerId || req.user.id;

    const bestRows = db.prepare(`
      SELECT game_type, MAX(score) AS best_score, MAX(max_streak) AS best_streak, COUNT(*) AS plays
      FROM game_scores
      WHERE user_id = ?
      GROUP BY game_type
    `).all(scoreUserId);
    const bestByGame = {};
    for (const r of bestRows) bestByGame[r.game_type] = r;

    const recentScores = db.prepare(`
      SELECT * FROM game_scores
      WHERE user_id = ?
      ORDER BY played_at DESC, id DESC
      LIMIT 10
    `).all(scoreUserId);

    const climbStops = db.prepare('SELECT * FROM verse_climb_progress WHERE user_id = ?').all(scoreUserId);
    const totalClimbStars = climbStops.reduce((acc, s) => acc + (s.stars || 0), 0);

    let reviewedToday = 0;
    let reachedVersesCount = 0;
    if (targetQuizzerId) {
      reviewedToday = db.prepare(`
        SELECT COUNT(*) AS c FROM quizzer_progress
        WHERE quizzer_id = ? AND date(last_quizzed_at) = date('now')
      `).get(targetQuizzerId).c;
      reachedVersesCount = db.prepare(`
        SELECT COUNT(*) AS c FROM quizzer_progress
        WHERE quizzer_id = ? AND mastery_level >= 2
      `).get(targetQuizzerId).c;
    }

    res.json({
      bestByGame,
      recentScores,
      climbStops,
      totalClimbStars,
      reviewedToday,
      reachedVersesCount
    });
  });

  router.post('/games/score', async (req, res) => {
    const {
      game_type,
      score = 0,
      verses_completed = 0,
      max_streak = 0,
      accuracy_pct = 100,
      reviewed_verse_ids = [],
      assigned_task_id = null
    } = req.body || {};

    if (!VALID_GAME_TYPES.includes(game_type)) {
      return res.status(400).json({ error: 'Invalid game_type' });
    }

    const targetQuizzerId = getTargetQuizzerId(req);
    const scoreUserId = targetQuizzerId || req.user.id;
    let insertedId = null;
    let completedTask = false;

    const tx = db.transaction(() => {
      insertedId = db.prepare(`
        INSERT INTO game_scores (user_id, game_type, score, verses_completed, max_streak, accuracy_pct)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        scoreUserId,
        game_type,
        Number(score) || 0,
        Number(verses_completed) || 0,
        Number(max_streak) || 0,
        Number(accuracy_pct) || 100
      ).lastInsertRowid;

      creditReviewedVerses(targetQuizzerId, reviewed_verse_ids, req.user.team_id);

      if (targetQuizzerId) {
        logActivity(
          req.user.team_id,
          targetQuizzerId,
          req.user,
          'game',
          `Played ${GAME_TYPE_LABELS[game_type] || game_type}`,
          `${Number(score) || 0} pts • ${Number(accuracy_pct) || 100}% accuracy • ${Number(verses_completed) || 0} verses`,
          {
            source_ref: `game_score:${Number(insertedId)}`,
            game_type,
            score: Number(score) || 0,
            accuracy_pct: Number(accuracy_pct) || 100,
            verses_completed: Number(verses_completed) || 0,
            max_streak: Number(max_streak) || 0
          }
        );
      }

      if (assigned_task_id && targetQuizzerId) {
        const info = db.prepare(`
          UPDATE daily_study_tasks
          SET status = 'completed', completed_at = datetime('now')
          WHERE id = ? AND quizzer_id = ? AND team_id = ?
        `).run(Number(assigned_task_id), targetQuizzerId, req.user.team_id);
        completedTask = info.changes > 0;
      }
    });
    tx();
    await syncCloudDb();

    if (completedTask) {
      io.to(`team:${req.user.team_id}`).emit('assignments:updated', { quizzer_id: targetQuizzerId });
    }

    res.status(201).json({ ok: true, id: Number(insertedId), taskCompleted: completedTask });
  });

  router.post('/games/climb/stop', async (req, res) => {
    const { stop_key, stars = 1, score = 0, reviewed_verse_ids = [], assigned_task_id = null } = req.body || {};
    if (!stop_key) return res.status(400).json({ error: 'stop_key is required' });

    const clampedStars = Math.max(0, Math.min(3, Number(stars) || 0));
    const targetQuizzerId = getTargetQuizzerId(req);
    const scoreUserId = targetQuizzerId || req.user.id;
    let completedTask = false;

    const tx = db.transaction(() => {
      db.prepare(`
        INSERT INTO verse_climb_progress (user_id, stop_key, stars, best_score, updated_at)
        VALUES (?, ?, ?, ?, datetime('now'))
        ON CONFLICT(user_id, stop_key) DO UPDATE SET
          stars = MAX(verse_climb_progress.stars, excluded.stars),
          best_score = MAX(verse_climb_progress.best_score, excluded.best_score),
          updated_at = datetime('now')
      `).run(scoreUserId, String(stop_key), clampedStars, Number(score) || 0);

      creditReviewedVerses(targetQuizzerId, reviewed_verse_ids, req.user.team_id);

      if (targetQuizzerId) {
        logActivity(
          req.user.team_id,
          targetQuizzerId,
          req.user,
          'game',
          formatClimbStopTitle(stop_key),
          `${clampedStars}★ • ${Number(score) || 0} pts`,
          { stop_key: String(stop_key), stars: clampedStars, score: Number(score) || 0 }
        );
      }

      if (assigned_task_id && targetQuizzerId && clampedStars > 0) {
        const info = db.prepare(`
          UPDATE daily_study_tasks
          SET status = 'completed', completed_at = datetime('now')
          WHERE id = ? AND quizzer_id = ? AND team_id = ?
        `).run(Number(assigned_task_id), targetQuizzerId, req.user.team_id);
        completedTask = info.changes > 0;
      }
    });
    tx();
    await syncCloudDb();

    if (completedTask) {
      io.to(`team:${req.user.team_id}`).emit('assignments:updated', { quizzer_id: targetQuizzerId });
    }

    const climbStops = db.prepare('SELECT * FROM verse_climb_progress WHERE user_id = ?').all(scoreUserId);
    res.json({ ok: true, climbStops, taskCompleted: completedTask });
  });

  // =========================================================================
  // WEEKLY STUDY GOALS (Scoped to req.user.team_id)
  // =========================================================================
  router.get('/goals', (req, res) => {
    res.json(db.prepare('SELECT * FROM weekly_goals WHERE team_id = ? ORDER BY due_date ASC').all(req.user.team_id));
  });

  router.post('/goals', requireRole('coach'), (req, res) => {
    const { title, verse_range, target_level = 3, due_date } = req.body;
    if (!title || !verse_range || !due_date) {
      return res.status(400).json({ error: 'title, verse_range, and due_date are required' });
    }
    const id = db.prepare(
      'INSERT INTO weekly_goals (team_id, title, verse_range, target_level, due_date, assigned_by) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(req.user.team_id, title, verse_range, Number(target_level), due_date, req.user.name).lastInsertRowid;
    const goal = db.prepare('SELECT * FROM weekly_goals WHERE id = ?').get(id);
    io.to(`team:${req.user.team_id}`).emit('goals:updated');
    res.status(201).json(goal);
  });

  router.delete('/goals/:id', requireRole('coach'), (req, res) => {
    db.prepare('DELETE FROM weekly_goals WHERE id = ? AND team_id = ?').run(req.params.id, req.user.team_id);
    io.to(`team:${req.user.team_id}`).emit('goals:updated');
    res.json({ ok: true });
  });

  // =========================================================================
  // DIVISION PRESETS & MOCK QUIZ SIMULATOR (Scoped to req.user.team_id)
  // =========================================================================
  router.get('/division-presets', (req, res) => {
    res.json(
      db
        .prepare("SELECT * FROM division_presets ORDER BY CASE id WHEN 'junior' THEN 1 WHEN 'senior' THEN 2 ELSE 3 END")
        .all()
    );
  });

  router.put('/division-presets/:id', requireRole('coach'), (req, res) => {
    const p = req.body;
    db.prepare(`
      UPDATE division_presets SET
        question_count = ?, points_correct = ?, points_error = ?,
        team_error_threshold = ?, foul_penalty = ?, foul_threshold = ?,
        quiz_out_correct = ?, error_out_errors = ?,
        third_quizzer_bonus = ?, fourth_quizzer_bonus = ?, fifth_quizzer_bonus = ?,
        answer_timer_sec = ?, jump_timer_sec = ?, timeouts_per_team = ?, timeout_duration_sec = ?
      WHERE id = ?
    `).run(
      Number(p.question_count), Number(p.points_correct), Number(p.points_error),
      Number(p.team_error_threshold), Number(p.foul_penalty), Number(p.foul_threshold),
      Number(p.quiz_out_correct), Number(p.error_out_errors),
      Number(p.third_quizzer_bonus), Number(p.fourth_quizzer_bonus), Number(p.fifth_quizzer_bonus),
      Number(p.answer_timer_sec), Number(p.jump_timer_sec), Number(p.timeouts_per_team), Number(p.timeout_duration_sec),
      req.params.id
    );
    res.json(db.prepare('SELECT * FROM division_presets WHERE id = ?').get(req.params.id));
  });

  function normalizeRuleTrackKey(raw) {
    const s = String(raw || 'junior').trim().toLowerCase();
    if (s === 'senior' || s === 'intermediate' || s === 'experienced' || s === 'exp' || s === 'sbq') {
      return 'senior';
    }
    return 'junior';
  }

  function listOfficialManualFiles(teamId) {
    return db.prepare(`
      SELECT id, team_id, division_key, format, filename, mime_type, size_bytes, uploaded_by, uploaded_at
      FROM rule_manual_files
      WHERE team_id = ?
      ORDER BY division_key ASC, format ASC
    `).all(teamId);
  }

  function listPoiEntries(teamId, { season = '', reference = '' } = {}) {
    ensureDefaultPointsOfInterpretation(teamId);
    let sql = 'SELECT * FROM points_of_interpretation WHERE team_id = ?';
    const params = [teamId];
    if (season && String(season).trim() && String(season).trim().toLowerCase() !== 'all') {
      sql += ' AND season = ?';
      params.push(String(season).trim());
    }
    if (reference && String(reference).trim()) {
      sql += ' AND LOWER(reference) = LOWER(?)';
      params.push(normalizePoiReference(reference));
    }
    sql += " ORDER BY CASE WHEN reference = '' THEN 0 ELSE 1 END, season DESC, reference ASC, id ASC";
    return db.prepare(sql).all(...params);
  }

  function listPoiDocuments(teamId) {
    return db.prepare(`
      SELECT id, team_id, division, season, title, filename, format, mime_type, size_bytes, uploaded_by, uploaded_at
      FROM poi_documents
      WHERE team_id = ?
      ORDER BY uploaded_at DESC, id DESC
    `).all(teamId);
  }

  function buildTeamRuleManual(req, divisionParam) {
    const presets = db
      .prepare("SELECT * FROM division_presets ORDER BY CASE id WHEN 'junior' THEN 1 WHEN 'senior' THEN 2 ELSE 3 END")
      .all();
    const team = db.prepare('SELECT name FROM teams WHERE id = ?').get(req.user.team_id);
    let activeSeason = null;
    try {
      const rawSeason = getAppConfig('active_season');
      if (rawSeason) activeSeason = JSON.parse(rawSeason);
    } catch (_) {}
    const coachNotes = getAppConfig(`rule_notes_team_${req.user.team_id}`) || '';
    const poiEntries = listPoiEntries(req.user.team_id);
    const manual = getRuleManualData({
      division: divisionParam || req.user.division || 'junior',
      presets,
      teamName: team?.name || 'UPCI Quiz Team',
      activeSeason,
      coachNotes,
      poiEntries
    });
    return {
      ...manual,
      poiEntries,
      poiDocuments: listPoiDocuments(req.user.team_id),
      officialFiles: listOfficialManualFiles(req.user.team_id),
      officialPortals: {
        pph: 'https://pentecostalpublishing.com',
        junior: 'https://www.najbq.com',
        senior: 'https://seniorbiblequizzing.com'
      }
    };
  }

  router.get('/rule-manual', (req, res) => {
    const manual = buildTeamRuleManual(req, req.query.division || req.user.division || 'junior');
    res.json(manual);
  });

  router.put('/rule-manual/notes', requireRole('coach'), async (req, res) => {
    const notes = String(req.body?.notes || '').trim();
    setAppConfig(`rule_notes_team_${req.user.team_id}`, notes);
    await syncCloudDb();
    res.json({ ok: true, notes });
  });

  router.post('/rule-manual/official', requireRole('coach'), async (req, res) => {
    const { division_key, filename, mime_type = '', content_base64 } = req.body || {};
    const divKey = normalizeRuleTrackKey(division_key);
    if (!['junior', 'senior'].includes(String(division_key || '').trim().toLowerCase())) {
      return res.status(400).json({ error: 'Select Junior Division or Senior Division.' });
    }
    const rawName = String(filename || '').trim();
    if (!rawName || !content_base64) {
      return res.status(400).json({ error: 'File name and file contents are required.' });
    }

    const lowerName = rawName.toLowerCase();
    const lowerMime = String(mime_type || '').toLowerCase();
    let format = null;
    let resolvedMime = mime_type;
    if (lowerName.endsWith('.pdf') || lowerMime.includes('pdf')) {
      format = 'pdf';
      resolvedMime = 'application/pdf';
    } else if (lowerName.endsWith('.docx') || lowerName.endsWith('.doc') || lowerMime.includes('wordprocessingml') || lowerMime.includes('msword')) {
      format = 'docx';
      resolvedMime = lowerName.endsWith('.doc')
        ? 'application/msword'
        : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    } else {
      return res.status(400).json({ error: 'Only PDF (.pdf) or Word (.docx / .doc) files are supported.' });
    }

    const cleanB64 = String(content_base64).replace(/^data:[^;]+;base64,/, '').trim();
    const buf = Buffer.from(cleanB64, 'base64');
    if (buf.length === 0) {
      return res.status(400).json({ error: 'Uploaded file is empty.' });
    }
    if (buf.length > 12 * 1024 * 1024) {
      return res.status(400).json({ error: 'File exceeds the 12 MB upload limit.' });
    }

    const safeFilename = path.basename(rawName).replace(/["\\/\r\n]/g, '_');

    db.prepare(`
      INSERT INTO rule_manual_files (team_id, division_key, format, filename, mime_type, size_bytes, content_base64, uploaded_by, uploaded_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(team_id, division_key, format) DO UPDATE SET
        filename = excluded.filename,
        mime_type = excluded.mime_type,
        size_bytes = excluded.size_bytes,
        content_base64 = excluded.content_base64,
        uploaded_by = excluded.uploaded_by,
        uploaded_at = datetime('now')
    `).run(req.user.team_id, divKey, format, safeFilename, resolvedMime, buf.length, cleanB64, req.user.name);

    await syncCloudDb();
    io.to(`team:${req.user.team_id}`).emit('team:updated');

    const saved = db.prepare(`
      SELECT id, team_id, division_key, format, filename, mime_type, size_bytes, uploaded_by, uploaded_at
      FROM rule_manual_files
      WHERE team_id = ? AND division_key = ? AND format = ?
    `).get(req.user.team_id, divKey, format);

    res.status(201).json(saved);
  });

  router.get('/rule-manual/official/download', (req, res) => {
    const divKey = normalizeRuleTrackKey(req.query.division || req.user.division || 'junior');
    const format = String(req.query.format || 'pdf').toLowerCase() === 'docx' ? 'docx' : 'pdf';
    const inline = req.query.inline === '1' || req.query.inline === 'true';

    const row = db.prepare(`
      SELECT * FROM rule_manual_files
      WHERE team_id = ? AND division_key = ? AND format = ?
    `).get(req.user.team_id, divKey, format);

    if (!row) {
      return res.status(404).json({ error: `Official ${divKey} ${format.toUpperCase()} manual has not been uploaded by your Coach yet.` });
    }

    const buf = Buffer.from(row.content_base64, 'base64');
    const safeFilename = String(row.filename || `UPCI_Official_${divKey}.${format}`).replace(/["\\/\r\n]/g, '_');
    res.setHeader('Content-Type', row.mime_type || (format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'));
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${safeFilename}"`);
    res.send(buf);
  });

  router.delete('/rule-manual/official/:id', requireRole('coach'), async (req, res) => {
    const existing = db.prepare('SELECT id FROM rule_manual_files WHERE id = ? AND team_id = ?').get(req.params.id, req.user.team_id);
    if (!existing) return res.status(404).json({ error: 'Official manual file not found.' });
    db.prepare('DELETE FROM rule_manual_files WHERE id = ? AND team_id = ?').run(req.params.id, req.user.team_id);
    await syncCloudDb();
    io.to(`team:${req.user.team_id}`).emit('team:updated');
    res.json({ ok: true });
  });

  router.get('/rule-manual/download', async (req, res) => {
    try {
      const division = req.query.division || req.user.division || 'junior';
      const format = String(req.query.format || 'pdf').toLowerCase() === 'docx' ? 'docx' : 'pdf';
      const manual = buildTeamRuleManual(req, division);
      const filename = `UPCI_Rule_Manual_${manual.divisionKey}_${manual.generatedDate}.${format}`;

      if (format === 'docx') {
        const buffer = await generateRuleManualDocxBuffer(manual);
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        return res.send(buffer);
      }

      const buffer = await generateRuleManualPdfBuffer(manual);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.send(buffer);
    } catch (err) {
      return res.status(500).json({ error: `Failed to generate rule manual: ${err.message}` });
    }
  });

  // =========================================================================
  // POINTS OF INTERPRETATION (PoI) — EXPERIENCED DIVISION (UPCI SBQ)
  // =========================================================================
  router.get('/poi', (req, res) => {
    const season = String(req.query.season || '').trim();
    const reference = String(req.query.reference || '').trim();
    res.json({
      seasons: POI_SEASONS,
      generalRules: POI_GENERAL_RULES,
      categories: POI_CATEGORIES,
      entries: listPoiEntries(req.user.team_id, { season, reference }),
      documents: listPoiDocuments(req.user.team_id)
    });
  });

  router.post('/poi/entries', requireRole('coach'), async (req, res) => {
    const {
      season = '2027',
      category = 'General Rule',
      reference = '',
      title = '',
      ruling = ''
    } = req.body || {};

    const cleanTitle = String(title || '').trim();
    const cleanRuling = String(ruling || '').trim();
    if (!cleanTitle || !cleanRuling) {
      return res.status(400).json({ error: 'Title and ruling text are required.' });
    }

    const normRef = normalizePoiReference(reference);
    const normSeason = String(season || '2027').trim() || '2027';
    const normCategory = String(category || 'General Rule').trim() || 'General Rule';

    const info = db.prepare(`
      INSERT INTO points_of_interpretation (
        team_id, division, season, category, reference, title, ruling, is_default, created_by
      ) VALUES (?, 'Experienced', ?, ?, ?, ?, ?, 0, ?)
    `).run(req.user.team_id, normSeason, normCategory, normRef, cleanTitle, cleanRuling, req.user.name);

    await syncCloudDb();
    io.to(`team:${req.user.team_id}`).emit('team:updated');

    const created = db.prepare('SELECT * FROM points_of_interpretation WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json(created);
  });

  router.put('/poi/entries/:id', requireRole('coach'), async (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare(
      'SELECT * FROM points_of_interpretation WHERE id = ? AND team_id = ?'
    ).get(id, req.user.team_id);
    if (!existing) {
      return res.status(404).json({ error: 'Point of Interpretation entry not found.' });
    }

    const season = String(req.body?.season !== undefined ? req.body.season : existing.season).trim() || existing.season;
    const category = String(req.body?.category !== undefined ? req.body.category : existing.category).trim() || existing.category;
    const reference = req.body?.reference !== undefined ? normalizePoiReference(req.body.reference) : existing.reference;
    const title = String(req.body?.title !== undefined ? req.body.title : existing.title).trim();
    const ruling = String(req.body?.ruling !== undefined ? req.body.ruling : existing.ruling).trim();

    if (!title || !ruling) {
      return res.status(400).json({ error: 'Title and ruling text are required.' });
    }

    db.prepare(`
      UPDATE points_of_interpretation
      SET season = ?, category = ?, reference = ?, title = ?, ruling = ?, updated_at = datetime('now')
      WHERE id = ? AND team_id = ?
    `).run(season, category, reference, title, ruling, id, req.user.team_id);

    await syncCloudDb();
    io.to(`team:${req.user.team_id}`).emit('team:updated');

    res.json(db.prepare('SELECT * FROM points_of_interpretation WHERE id = ?').get(id));
  });

  router.delete('/poi/entries/:id', requireRole('coach'), async (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare(
      'SELECT id FROM points_of_interpretation WHERE id = ? AND team_id = ?'
    ).get(id, req.user.team_id);
    if (!existing) {
      return res.status(404).json({ error: 'Point of Interpretation entry not found.' });
    }
    db.prepare('DELETE FROM points_of_interpretation WHERE id = ? AND team_id = ?').run(id, req.user.team_id);
    await syncCloudDb();
    io.to(`team:${req.user.team_id}`).emit('team:updated');
    res.json({ ok: true });
  });

  router.post('/poi/documents', requireRole('coach'), async (req, res) => {
    const {
      title = '',
      season = '2027',
      filename = '',
      mime_type = '',
      content_base64 = '',
      auto_parse = true
    } = req.body || {};

    const rawName = String(filename || '').trim();
    if (!rawName || !content_base64) {
      return res.status(400).json({ error: 'File name and contents are required.' });
    }

    const lowerName = rawName.toLowerCase();
    const lowerMime = String(mime_type || '').toLowerCase();
    let format = null;
    let resolvedMime = mime_type;
    if (lowerName.endsWith('.pdf') || lowerMime.includes('pdf')) {
      format = 'pdf';
      resolvedMime = 'application/pdf';
    } else if (lowerName.endsWith('.docx') || lowerMime.includes('wordprocessingml')) {
      format = 'docx';
      resolvedMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    } else if (lowerName.endsWith('.doc') || lowerMime.includes('msword')) {
      format = 'doc';
      resolvedMime = 'application/msword';
    } else if (lowerName.endsWith('.rtf') || lowerMime.includes('rtf')) {
      format = 'rtf';
      resolvedMime = 'application/rtf';
    } else {
      return res.status(400).json({ error: 'Only PDF (.pdf), Word (.docx / .doc), or RTF (.rtf) files are supported.' });
    }

    const cleanB64 = String(content_base64).replace(/^data:[^;]+;base64,/, '').trim();
    const buf = Buffer.from(cleanB64, 'base64');
    if (buf.length === 0) {
      return res.status(400).json({ error: 'Uploaded file is empty.' });
    }
    if (buf.length > 12 * 1024 * 1024) {
      return res.status(400).json({ error: 'File exceeds the 12 MB upload limit.' });
    }

    const safeFilename = path.basename(rawName).replace(/["\\/\r\n]/g, '_');
    const normSeason = String(season || '2027').trim() || '2027';
    const docTitle = String(title || '').trim() || safeFilename.replace(/\.[^.]+$/, '');

    const { extractedText, warning } = await extractDocumentText(buf, format);

    const docInfo = db.prepare(`
      INSERT INTO poi_documents (
        team_id, division, season, title, filename, format, mime_type, size_bytes, content_base64, extracted_text, uploaded_by
      ) VALUES (?, 'Experienced', ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      req.user.team_id,
      normSeason,
      docTitle,
      safeFilename,
      format,
      resolvedMime,
      buf.length,
      cleanB64,
      extractedText || '',
      req.user.name
    );

    let importedEntriesCount = 0;
    if (auto_parse && extractedText) {
      const parsed = parsePoiEntriesFromText(extractedText, normSeason);
      if (parsed.length > 0) {
        const existingRows = db.prepare(
          'SELECT season, reference, ruling FROM points_of_interpretation WHERE team_id = ?'
        ).all(req.user.team_id);
        const existingKeys = new Set(
          existingRows.map(
            (r) => `${String(r.season || '').trim()}|${String(r.reference || '').toLowerCase()}|${String(r.ruling || '').toLowerCase()}`
          )
        );
        const ins = db.prepare(`
          INSERT INTO points_of_interpretation (
            team_id, division, season, category, reference, title, ruling, is_default, created_by
          ) VALUES (?, 'Experienced', ?, ?, ?, ?, ?, 0, ?)
        `);
        for (const item of parsed) {
          const key = `${item.season}|${item.reference.toLowerCase()}|${item.ruling.toLowerCase()}`;
          if (existingKeys.has(key)) continue;
          existingKeys.add(key);
          ins.run(req.user.team_id, item.season, item.category, item.reference, item.title, item.ruling, req.user.name);
          importedEntriesCount++;
        }
      }
    }

    await syncCloudDb();
    io.to(`team:${req.user.team_id}`).emit('team:updated');

    const savedDoc = db.prepare(`
      SELECT id, team_id, division, season, title, filename, format, mime_type, size_bytes, uploaded_by, uploaded_at
      FROM poi_documents
      WHERE id = ?
    `).get(docInfo.lastInsertRowid);

    res.status(201).json({
      document: savedDoc,
      importedEntriesCount,
      warning
    });
  });

  router.get('/poi/documents/:id/download', (req, res) => {
    const id = Number(req.params.id);
    const inline = req.query.inline === '1' || req.query.inline === 'true';
    const row = db.prepare(
      'SELECT * FROM poi_documents WHERE id = ? AND team_id = ?'
    ).get(id, req.user.team_id);
    if (!row) {
      return res.status(404).json({ error: 'Points of Interpretation document not found.' });
    }
    const buf = Buffer.from(row.content_base64 || '', 'base64');
    const safeFilename = String(row.filename || `UPCI_PoI_${row.season}.${row.format}`).replace(/["\\/\r\n]/g, '_');
    res.setHeader('Content-Type', row.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${safeFilename}"`);
    res.send(buf);
  });

  router.delete('/poi/documents/:id', requireRole('coach'), async (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare(
      'SELECT id FROM poi_documents WHERE id = ? AND team_id = ?'
    ).get(id, req.user.team_id);
    if (!existing) {
      return res.status(404).json({ error: 'Points of Interpretation document not found.' });
    }
    db.prepare('DELETE FROM poi_documents WHERE id = ? AND team_id = ?').run(id, req.user.team_id);
    await syncCloudDb();
    io.to(`team:${req.user.team_id}`).emit('team:updated');
    res.json({ ok: true });
  });

  function defaultMatchMeta() {
    return {
      red_on_time: false,
      blue_on_time: false,
      red_sub_to_left: 1,
      blue_sub_to_left: 1,
      red_denied_contests: 0,
      blue_denied_contests: 0,
      red_withdrawn_contests: 0,
      blue_withdrawn_contests: 0,
      in_overtime: false,
      ot_timeout_awarded: false,
      pending_reread_team: null,
      pending_reread_points: null,
      match_decided: false
    };
  }

  function normalizeMatchRoster(rawRoster = {}) {
    const normalizeSide = (side, list = []) => {
      const safeList = Array.isArray(list) ? list : [];
      const result = [];
      for (let seat = 1; seat <= 5; seat++) {
        const existing = safeList.find((s) => Number(s.seat) === seat) || safeList[seat - 1];
        const isActive = seat <= 3;
        result.push({
          seat,
          active: existing?.active !== undefined ? Boolean(existing.active) : isActive,
          is_captain: seat === 3,
          quizzer_id: existing?.quizzer_id || null,
          name: existing?.name || (isActive ? `${side === 'red' ? 'Red' : 'Blue'} Seat ${seat}` : `${side === 'red' ? 'Red' : 'Blue'} Sub ${seat - 3}`),
          correct: Number(existing?.correct || 0),
          errors: Number(existing?.errors || 0),
          fouls: Number(existing?.fouls || 0),
          points: Number(existing?.points || 0),
          quizzed_out: Boolean(existing?.quizzed_out),
          errored_out: Boolean(existing?.errored_out),
          fouled_out: Boolean(existing?.fouled_out)
        });
      }
      return result;
    };
    return {
      red: normalizeSide('red', rawRoster.red),
      blue: normalizeSide('blue', rawRoster.blue)
    };
  }

  function hydrateMatch(matchRow) {
    if (!matchRow) return null;
    const events = db.prepare(`
      SELECT e.*, v.book, v.chapter, v.verse
      FROM match_events e
      LEFT JOIN verses v ON e.verse_id = v.id
      WHERE e.match_id = ?
      ORDER BY e.id DESC
    `).all(matchRow.id).map((e) => ({
      ...e,
      verse_ref: e.book ? `${e.book} ${e.chapter}:${e.verse}` : null
    }));
    let parsedMeta = {};
    try {
      parsedMeta = JSON.parse(matchRow.meta_json || '{}');
    } catch (_) {}
    let parsedRoster = {};
    try {
      parsedRoster = JSON.parse(matchRow.roster_json || '{}');
    } catch (_) {}
    return {
      ...matchRow,
      rules: JSON.parse(matchRow.rules_json || '{}'),
      roster: normalizeMatchRoster(parsedRoster),
      meta: { ...defaultMatchMeta(), ...parsedMeta },
      events
    };
  }

  router.get('/matches', (req, res) => {
    const rows = db.prepare('SELECT * FROM matches WHERE team_id = ? ORDER BY id DESC LIMIT 50').all(req.user.team_id);
    res.json(rows.map((m) => {
      let parsedMeta = {};
      let parsedRoster = {};
      try { parsedMeta = JSON.parse(m.meta_json || '{}'); } catch (_) {}
      try { parsedRoster = JSON.parse(m.roster_json || '{}'); } catch (_) {}
      return {
        ...m,
        rules: JSON.parse(m.rules_json || '{}'),
        roster: normalizeMatchRoster(parsedRoster),
        meta: { ...defaultMatchMeta(), ...parsedMeta }
      };
    }));
  });

  router.post('/matches', async (req, res) => {
    const { division = 'junior', red_team_name = 'Red Team', blue_team_name = 'Blue Team', roster } = req.body || {};
    const rawDiv = String(division || 'junior').toLowerCase();
    const normalizedPresetId =
      rawDiv.includes('senior') || rawDiv.includes('intermediate') || rawDiv.includes('experienced') ? 'senior' : 'junior';
    const preset = db.prepare('SELECT * FROM division_presets WHERE id = ?').get(normalizedPresetId)
      || db.prepare('SELECT * FROM division_presets LIMIT 1').get();
    const DIVISION_LABELS = {
      beginner: 'Beginner (UPCI JBQ)',
      junior: 'Junior (UPCI JBQ)',
      intermediate: 'Intermediate (UPCI SBQ)',
      experienced: 'Experienced (UPCI SBQ)'
    };
    const matchDivisionLabel = DIVISION_LABELS[rawDiv] || preset.name;

    const quizzers = db.prepare("SELECT id, name FROM users WHERE team_id = ? AND role = 'quizzer' ORDER BY id ASC").all(req.user.team_id);
    const makeSeat = (side, seatNum, linkedUser = null) => ({
      seat: seatNum,
      active: seatNum <= 3,
      is_captain: seatNum === 3,
      quizzer_id: linkedUser?.id || null,
      name: linkedUser?.name || (seatNum <= 3 ? `${side === 'red' ? 'Red' : 'Blue'} Seat ${seatNum}` : `${side === 'red' ? 'Red' : 'Blue'} Sub ${seatNum - 3}`),
      correct: 0,
      errors: 0,
      fouls: 0,
      points: 0,
      quizzed_out: false,
      errored_out: false,
      fouled_out: false
    });
    const defaultRoster = roster
      ? normalizeMatchRoster(roster)
      : {
          red: [1, 2, 3, 4, 5].map((s) => makeSeat('red', s, s === 1 ? quizzers[0] : null)),
          blue: [1, 2, 3, 4, 5].map((s) => makeSeat('blue', s, s === 1 ? quizzers[1] : null))
        };

    const id = db.prepare(`
      INSERT INTO matches (
        team_id, division, red_team_name, blue_team_name,
        red_timeouts_left, blue_timeouts_left,
        rules_json, roster_json, meta_json, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
    `).run(
      req.user.team_id,
      matchDivisionLabel,
      String(red_team_name || 'Red Team').trim(),
      String(blue_team_name || 'Blue Team').trim(),
      preset.timeouts_per_team,
      preset.timeouts_per_team,
      JSON.stringify(preset),
      JSON.stringify(defaultRoster),
      JSON.stringify(defaultMatchMeta())
    ).lastInsertRowid;

    await syncCloudDb();
    const created = db.prepare('SELECT * FROM matches WHERE id = ?').get(id);
    res.status(201).json(hydrateMatch(created));
  });

  router.get('/matches/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM matches WHERE id = ? AND team_id = ?').get(req.params.id, req.user.team_id);
    if (!row) return res.status(404).json({ error: 'Match not found' });
    res.json(hydrateMatch(row));
  });

  router.delete('/matches/:id', async (req, res) => {
    const match = db.prepare('SELECT id, team_id FROM matches WHERE id = ? AND team_id = ?').get(req.params.id, req.user.team_id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    db.prepare('DELETE FROM match_events WHERE match_id = ?').run(match.id);
    db.prepare('DELETE FROM matches WHERE id = ? AND team_id = ?').run(match.id, req.user.team_id);
    await syncCloudDb();
    res.json({ ok: true });
  });

  router.patch('/matches/:id/roster', async (req, res) => {
    const { red_team_name, blue_team_name, roster } = req.body || {};
    const match = db.prepare('SELECT * FROM matches WHERE id = ? AND team_id = ?').get(req.params.id, req.user.team_id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    const nextRoster = roster ? normalizeMatchRoster(roster) : null;
    db.prepare(`
      UPDATE matches
      SET red_team_name = ?, blue_team_name = ?, roster_json = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      red_team_name ? String(red_team_name).trim() : match.red_team_name,
      blue_team_name ? String(blue_team_name).trim() : match.blue_team_name,
      nextRoster ? JSON.stringify(nextRoster) : match.roster_json,
      match.id
    );
    await syncCloudDb();
    res.json(hydrateMatch(db.prepare('SELECT * FROM matches WHERE id = ?').get(match.id)));
  });

  router.post('/matches/:id/substitute', async (req, res) => {
    const matchId = Number(req.params.id);
    const { team, activeSeat, benchSeat, useSubTimeout = false, notes = '' } = req.body || {};
    if (!['red', 'blue'].includes(team)) {
      return res.status(400).json({ error: 'Invalid team side' });
    }
    const match = db.prepare('SELECT * FROM matches WHERE id = ? AND team_id = ?').get(matchId, req.user.team_id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    const roster = normalizeMatchRoster(JSON.parse(match.roster_json || '{}'));
    const meta = { ...defaultMatchMeta(), ...JSON.parse(match.meta_json || '{}') };
    const sideList = roster[team];
    const activeSlot = sideList.find((s) => s.seat === Number(activeSeat) && s.seat <= 3);
    const benchSlot = sideList.find((s) => s.seat === Number(benchSeat) && s.seat >= 4);
    if (!activeSlot || !benchSlot) {
      return res.status(400).json({ error: 'Select one active seat (#1–3) and one bench sub (#4–5).' });
    }

    const prevMatchState = {
      red_score: match.red_score,
      blue_score: match.blue_score,
      red_errors: match.red_errors,
      blue_errors: match.blue_errors,
      red_fouls: match.red_fouls,
      blue_fouls: match.blue_fouls,
      red_timeouts_left: match.red_timeouts_left,
      blue_timeouts_left: match.blue_timeouts_left,
      current_question: match.current_question,
      roster_json: match.roster_json,
      meta_json: match.meta_json || '{}',
      status: match.status || 'active'
    };

    const outName = activeSlot.name;
    const inName = benchSlot.name;

    // Swap player identity & accumulated stats between active & bench slots
    const fields = ['quizzer_id', 'name', 'correct', 'errors', 'fouls', 'points', 'quizzed_out', 'errored_out', 'fouled_out'];
    for (const f of fields) {
      const tmp = activeSlot[f];
      activeSlot[f] = benchSlot[f];
      benchSlot[f] = tmp;
    }

    let subNote = `Sub: ${inName} IN for ${outName} (Seat #${activeSlot.seat})`;
    if (useSubTimeout) {
      const key = `${team}_sub_to_left`;
      if (meta[key] > 0) {
        meta[key] -= 1;
        subNote += ' [Used Sub TO]';
      } else {
        subNote += ' [Free Sub]';
      }
    } else {
      subNote += ' [Free Sub]';
    }
    if (notes) subNote += ` — ${notes}`;

    db.transaction(() => {
      db.prepare(`
        INSERT INTO match_events (
          match_id, question_number, team, quizzer_id, quizzer_name,
          result, question_type, points_delta, prev_match_state_json, notes
        ) VALUES (?, ?, ?, ?, ?, 'substitution', 'Sub', 0, ?, ?)
      `).run(matchId, match.current_question, team, activeSlot.quizzer_id, inName, JSON.stringify(prevMatchState), subNote);

      db.prepare(`
        UPDATE matches SET roster_json = ?, meta_json = ?, updated_at = datetime('now') WHERE id = ?
      `).run(JSON.stringify(roster), JSON.stringify(meta), matchId);
    })();

    await syncCloudDb();
    res.json({ ok: true, match: hydrateMatch(db.prepare('SELECT * FROM matches WHERE id = ?').get(matchId)) });
  });

  router.post('/matches/:id/complete', async (req, res) => {
    const matchId = Number(req.params.id);
    const match = db.prepare('SELECT * FROM matches WHERE id = ? AND team_id = ?').get(matchId, req.user.team_id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    const roster = normalizeMatchRoster(JSON.parse(match.roster_json || '{}'));
    const meta = { ...defaultMatchMeta(), ...JSON.parse(match.meta_json || '{}'), match_decided: true };

    db.transaction(() => {
      db.prepare(`
        UPDATE matches SET status = 'completed', meta_json = ?, updated_at = datetime('now') WHERE id = ?
      `).run(JSON.stringify(meta), matchId);

      const seenIds = new Set();
      for (const side of ['red', 'blue']) {
        for (const s of roster[side] || []) {
          if (!s.quizzer_id || seenIds.has(s.quizzer_id)) continue;
          if (s.correct === 0 && s.errors === 0 && s.fouls === 0) continue;
          seenIds.add(s.quizzer_id);
          logActivity(
            req.user.team_id,
            s.quizzer_id,
            req.user,
            'game',
            `Mock Quiz — ${match.red_team_name} vs ${match.blue_team_name}`,
            `${s.points} pts • ${s.correct}✓ ${s.errors}✗ ${s.fouls}F${s.quizzed_out ? ' • Quiz-Out' : ''} (Final: ${match.red_score}–${match.blue_score})`,
            { source_ref: `match:${matchId}:q:${s.quizzer_id}`, match_id: matchId, points: s.points, correct: s.correct, errors: s.errors }
          );
        }
      }
    })();

    await syncCloudDb();
    res.json({ ok: true, match: hydrateMatch(db.prepare('SELECT * FROM matches WHERE id = ?').get(matchId)) });
  });

  router.post('/matches/:id/events', async (req, res) => {
    const matchId = Number(req.params.id);
    const {
      team,
      seat,
      quizzer_id,
      quizzer_name,
      verse_id,
      result,
      foul_type,
      question_type = 'Direct',
      question_points = null,
      response_time_sec = null,
      interrupted = false,
      is_coach_foul = false,
      notes = ''
    } = req.body || {};

    const match = db.prepare('SELECT * FROM matches WHERE id = ? AND team_id = ?').get(matchId, req.user.team_id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    const rules = JSON.parse(match.rules_json || '{}');
    const roster = normalizeMatchRoster(JSON.parse(match.roster_json || '{}'));
    const meta = { ...defaultMatchMeta(), ...JSON.parse(match.meta_json || '{}') };

    const prevMatchState = {
      red_score: match.red_score,
      blue_score: match.blue_score,
      red_errors: match.red_errors,
      blue_errors: match.blue_errors,
      red_fouls: match.red_fouls,
      blue_fouls: match.blue_fouls,
      red_timeouts_left: match.red_timeouts_left,
      blue_timeouts_left: match.blue_timeouts_left,
      current_question: match.current_question,
      roster_json: match.roster_json,
      meta_json: match.meta_json || '{}',
      status: match.status || 'active'
    };

    let redScore = match.red_score;
    let blueScore = match.blue_score;
    let redErrors = match.red_errors;
    let blueErrors = match.blue_errors;
    let redFouls = match.red_fouls;
    let blueFouls = match.blue_fouls;
    let redTimeouts = match.red_timeouts_left;
    let blueTimeouts = match.blue_timeouts_left;
    let currentQuestion = match.current_question;

    let pointsDelta = 0;
    let bonusAwardedText = '';
    let triggerRebound = false;
    let questionAdvanced = false;
    let autoFoulNote = '';

    const regCount = Number(rules.question_count) || (String(match.division || '').toLowerCase().includes('senior') ? 20 : 15);
    const oppTeam = team === 'red' ? 'blue' : 'red';
    const teamRoster = team ? (roster[team] || []) : [];
    const seatObj = !is_coach_foul && seat ? teamRoster.find((s) => s.seat === Number(seat)) : null;
    const effectiveQuizzerId = is_coach_foul ? null : (quizzer_id || seatObj?.quizzer_id || null);
    const effectiveQuizzerName = is_coach_foul
      ? `${team === 'red' ? match.red_team_name : match.blue_team_name} Coach`
      : (quizzer_name || seatObj?.name || (team === 'red' ? match.red_team_name : match.blue_team_name));

    const qVal = Number(question_points) > 0 ? Number(question_points) : (rules.points_correct || 20);

    if (result === 'on_time') {
      if (meta[`${team}_on_time`]) {
        return res.status(400).json({ error: 'On-Time bonus has already been awarded to this team.' });
      }
      meta[`${team}_on_time`] = true;
      pointsDelta = 10;
      if (team === 'red') redScore += 10;
      if (team === 'blue') blueScore += 10;
      bonusAwardedText = ' (+10 On-Time Reporting Bonus)';
    } else if (result === 'correct' || result === 'reread_correct' || result === 'bonus_correct') {
      const basePts = result === 'bonus_correct' ? Math.round(qVal / 2) : qVal;
      pointsDelta = basePts;
      if (seatObj) {
        const wasQuizzedOutBefore = Boolean(seatObj.quizzed_out);
        seatObj.correct += 1;
        seatObj.points += basePts;
        if (seatObj.correct >= (rules.quiz_out_correct || 6)) {
          seatObj.quizzed_out = true;
          if (!wasQuizzedOutBefore) {
            pointsDelta += 10;
            seatObj.points += 10;
            bonusAwardedText += ' (+10 Quiz-Out Bonus)';
          }
        }
      }
      if (team === 'red') redScore += pointsDelta;
      if (team === 'blue') blueScore += pointsDelta;
      meta.pending_reread_team = null;
      meta.pending_reread_points = null;
      currentQuestion += 1;
      questionAdvanced = true;
    } else if (result === 'error' || result === 'reread_error' || result === 'bonus_error') {
      const errPenalty = -Math.round(qVal / 2);
      if (result === 'bonus_error') {
        meta.pending_reread_team = null;
        meta.pending_reread_points = null;
        currentQuestion += 1;
        questionAdvanced = true;
      } else {
        if (seatObj) {
          seatObj.errors += 1;
          seatObj.points += errPenalty;
          if (seatObj.errors >= (rules.error_out_errors || 5)) {
            seatObj.errored_out = true;
          }
        }
        if (team === 'red') {
          redErrors += 1;
          if (redErrors >= (rules.team_error_threshold || 1)) {
            pointsDelta = errPenalty;
            redScore += pointsDelta;
          }
        } else if (team === 'blue') {
          blueErrors += 1;
          if (blueErrors >= (rules.team_error_threshold || 1)) {
            pointsDelta = errPenalty;
            blueScore += pointsDelta;
          }
        }
        if (result === 'error' && interrupted) {
          meta.pending_reread_team = oppTeam;
          meta.pending_reread_points = qVal;
          triggerRebound = true;
          bonusAwardedText = ' [Interrupted — Reread to opposing team for full value]';
        } else {
          meta.pending_reread_team = null;
          meta.pending_reread_points = null;
          currentQuestion += 1;
          questionAdvanced = true;
        }
      }
    } else if (result === 'no_jump' || result === 'reread_no_response') {
      meta.pending_reread_team = null;
      meta.pending_reread_points = null;
      currentQuestion += 1;
      questionAdvanced = true;
    } else if (result === 'foul' || result === 'reread_opposing_foul' || result === 'reread_erring_foul') {
      const penalty = Number(rules.foul_penalty) || -5;
      if (seatObj && !is_coach_foul) {
        seatObj.fouls += 1;
        seatObj.points += penalty;
        if (seatObj.fouls >= 3) seatObj.fouled_out = true;
      }
      if (team === 'red') {
        redFouls += 1;
        if (redFouls >= (rules.foul_threshold || 1)) {
          pointsDelta = penalty;
          redScore += pointsDelta;
        }
      } else if (team === 'blue') {
        blueFouls += 1;
        if (blueFouls >= (rules.foul_threshold || 1)) {
          pointsDelta = penalty;
          blueScore += pointsDelta;
        }
      }
      if (result === 'reread_opposing_foul') {
        meta.pending_reread_team = null;
        meta.pending_reread_points = null;
        currentQuestion += 1;
        questionAdvanced = true;
        bonusAwardedText = ' [Reread Opposing Jump — Question Closed]';
      } else if (result === 'reread_erring_foul') {
        bonusAwardedText = ' [Erring Team Jump — Restart Reread]';
      }
    } else if (result === 'timeout') {
      if (team === 'red' && redTimeouts > 0) redTimeouts -= 1;
      if (team === 'blue' && blueTimeouts > 0) blueTimeouts -= 1;
    } else if (result === 'sub_timeout') {
      const key = `${team}_sub_to_left`;
      if (meta[key] > 0) meta[key] -= 1;
      bonusAwardedText = ' (Substitution Timeout)';
    } else if (result === 'contest_denied') {
      meta[`${team}_denied_contests`] = (meta[`${team}_denied_contests`] || 0) + 1;
      bonusAwardedText = ` [Denied #${meta[`${team}_denied_contests`]}]`;
    } else if (result === 'contest_withdrawn') {
      const nextW = (meta[`${team}_withdrawn_contests`] || 0) + 1;
      meta[`${team}_withdrawn_contests`] = nextW;
      if (nextW === 3 || nextW === 4) {
        meta[`${team}_denied_contests`] = (meta[`${team}_denied_contests`] || 0) + 1;
        bonusAwardedText = ` [Withdrawn #${nextW} — counts as Denied #${meta[`${team}_denied_contests`]}]`;
      } else if (nextW >= 5) {
        const penalty = Number(rules.foul_penalty) || -5;
        pointsDelta = penalty;
        if (team === 'red') { redFouls += 1; redScore += penalty; }
        if (team === 'blue') { blueFouls += 1; blueScore += penalty; }
        autoFoulNote = ` [5th+ Withdrawal = ${penalty} Foul]`;
        bonusAwardedText = autoFoulNote;
      } else {
        bonusAwardedText = ` [Withdrawn #${nextW}]`;
      }
    } else if (result === 'contest_granted') {
      bonusAwardedText = ' [Contest Granted / Reversed]';
    } else if (result === 'point_of_order') {
      bonusAwardedText = ' [Point of Order]';
    }

    // Automatic 2027 UPCI Overtime & Match Decided detection
    if (questionAdvanced && currentQuestion > regCount) {
      if (redScore === blueScore) {
        meta.in_overtime = true;
        meta.match_decided = false;
        if (!meta.ot_timeout_awarded) {
          meta.ot_timeout_awarded = true;
          redTimeouts += 1;
          blueTimeouts += 1;
          bonusAwardedText += ' [OVERTIME! +1 TO each team]';
        }
      } else if (
        currentQuestion === regCount + 1 ||
        currentQuestion === regCount + 4 ||
        currentQuestion > regCount + 4
      ) {
        meta.match_decided = true;
      }
    }

    db.transaction(() => {
      db.prepare(`
        INSERT INTO match_events (
          match_id, question_number, team, quizzer_id, quizzer_name, verse_id,
          result, foul_type, question_type, points_delta, response_time_sec,
          prev_level, prev_streak, new_level, prev_match_state_json, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?)
      `).run(
        matchId,
        match.current_question,
        team || null,
        effectiveQuizzerId,
        effectiveQuizzerName,
        verse_id || null,
        result,
        foul_type || null,
        interrupted && question_type ? `${question_type} (Int)` : question_type,
        pointsDelta,
        response_time_sec !== null ? Number(response_time_sec) : null,
        JSON.stringify(prevMatchState),
        `${notes}${bonusAwardedText}`.trim()
      );

      db.prepare(`
        UPDATE matches SET
          red_score = ?, blue_score = ?,
          red_errors = ?, blue_errors = ?,
          red_fouls = ?, blue_fouls = ?,
          red_timeouts_left = ?, blue_timeouts_left = ?,
          current_question = ?, roster_json = ?, meta_json = ?,
          updated_at = datetime('now')
        WHERE id = ?
      `).run(
        redScore, blueScore, redErrors, blueErrors, redFouls, blueFouls,
        redTimeouts, blueTimeouts, currentQuestion, JSON.stringify(roster), JSON.stringify(meta), matchId
      );
    })();

    await syncCloudDb();
    const updatedMatch = hydrateMatch(db.prepare('SELECT * FROM matches WHERE id = ?').get(matchId));
    res.json({
      match: updatedMatch,
      masteryChange: null,
      prevLevel: null,
      newLevel: null,
      triggerRebound,
      reboundTeam: oppTeam,
      autoFoul: Boolean(autoFoulNote)
    });
  });

  router.post('/matches/:id/undo', async (req, res) => {
    const matchId = Number(req.params.id);
    const match = db.prepare('SELECT id, team_id FROM matches WHERE id = ? AND team_id = ?').get(matchId, req.user.team_id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    const lastEvent = db.prepare(
      'SELECT * FROM match_events WHERE match_id = ? ORDER BY id DESC LIMIT 1'
    ).get(matchId);

    if (!lastEvent) {
      return res.status(400).json({ error: 'No actions to undo in this match.' });
    }

    const prevState = JSON.parse(lastEvent.prev_match_state_json || '{}');

    db.transaction(() => {
      db.prepare(`
        UPDATE matches SET
          red_score = ?, blue_score = ?,
          red_errors = ?, blue_errors = ?,
          red_fouls = ?, blue_fouls = ?,
          red_timeouts_left = ?, blue_timeouts_left = ?,
          current_question = ?, roster_json = ?, meta_json = ?, status = ?,
          updated_at = datetime('now')
        WHERE id = ?
      `).run(
        prevState.red_score ?? 0,
        prevState.blue_score ?? 0,
        prevState.red_errors ?? 0,
        prevState.blue_errors ?? 0,
        prevState.red_fouls ?? 0,
        prevState.blue_fouls ?? 0,
        prevState.red_timeouts_left ?? 2,
        prevState.blue_timeouts_left ?? 2,
        prevState.current_question ?? 1,
        prevState.roster_json ?? '{}',
        prevState.meta_json ?? '{}',
        prevState.status ?? 'active',
        matchId
      );

      db.prepare('DELETE FROM match_events WHERE id = ?').run(lastEvent.id);
    })();

    await syncCloudDb();
    const updatedMatch = hydrateMatch(db.prepare('SELECT * FROM matches WHERE id = ?').get(matchId));
    res.json({ ok: true, undoneEvent: lastEvent, match: updatedMatch });
  });

  router.get('/matches/:id/export', (req, res) => {
    const match = hydrateMatch(db.prepare('SELECT * FROM matches WHERE id = ? AND team_id = ?').get(req.params.id, req.user.team_id));
    if (!match) return res.status(404).json({ error: 'Match not found' });

    const format = (req.query.format || 'json').toLowerCase();
    if (format === 'csv') {
      const headers = ['Question', 'Team', 'Quizzer', 'Result', 'Type', 'FoulType', 'Points', 'RedTotal', 'BlueTotal', 'ResponseSec', 'Verse', 'Notes', 'Timestamp'];
      let runRed = 0;
      let runBlue = 0;
      const rows = [...match.events].reverse().map((e) => {
        if (e.team === 'red') runRed += Number(e.points_delta || 0);
        if (e.team === 'blue') runBlue += Number(e.points_delta || 0);
        return [
          e.question_number,
          e.team || '',
          `"${(e.quizzer_name || '').replace(/"/g, '""')}"`,
          e.result,
          e.question_type || '',
          e.foul_type || '',
          e.points_delta,
          runRed,
          runBlue,
          e.response_time_sec ?? '',
          `"${e.verse_ref || ''}"`,
          `"${(e.notes || '').replace(/"/g, '""')}"`,
          e.created_at
        ].join(',');
      });
      const csv = [headers.join(','), ...rows].join('\n');
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="match_${match.id}_scoresheet.csv"`);
      return res.send(csv);
    }

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="match_${match.id}_scoresheet.json"`);
    res.send(JSON.stringify(match, null, 2));
  });

  // =========================================================================
  // CROSS-DEVICE SYNCED QUOTING & LEVELING SESSIONS (All Roles + Multi-Device)
  // =========================================================================
  function parseSessionResults(rawJson) {
    let parsed = {};
    try {
      parsed = JSON.parse(rawJson || '{}');
    } catch (_) {
      parsed = {};
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      parsed = {};
    }
    const rawMeta = parsed._meta && typeof parsed._meta === 'object' ? parsed._meta : {};
    const resultsMap = { ...parsed };
    delete resultsMap._meta;
    const meta = {
      set_levels: Boolean(rawMeta.set_levels),
      listener_mode: rawMeta.listener_mode === 'remote' ? 'remote' : 'here',
      join_code: rawMeta.join_code ? String(rawMeta.join_code) : null,
      authorized_listener_ids: Array.isArray(rawMeta.authorized_listener_ids)
        ? [...new Set(rawMeta.authorized_listener_ids.map(Number).filter(Boolean))]
        : [],
      history: Array.isArray(rawMeta.history) ? rawMeta.history : []
    };
    return { resultsMap, meta };
  }

  function serializeSessionResults(resultsMap, meta) {
    const clean = { ...resultsMap };
    delete clean._meta;
    clean._meta = meta;
    return JSON.stringify(clean);
  }

  function canAccessQuotingSession(user, row, parsedMeta = null) {
    if (!user || !row || user.team_id !== row.team_id) return false;
    if (user.role === 'coach') return true;
    if (user.role === 'parent' && isParentLinkedTo(user.id, row.quizzer_id)) return true;
    if (user.role === 'quizzer' && row.quizzer_id === user.id) return true;
    const meta = parsedMeta || parseSessionResults(row.results_json).meta;
    return (meta.authorized_listener_ids || []).includes(user.id);
  }

  function emitSessionUpdated(row, hydrated, extraPayload = {}) {
    const { meta } = parseSessionResults(row.results_json);
    const rooms = [`quizzer:${row.quizzer_id}`];
    for (const uid of meta.authorized_listener_ids || []) {
      rooms.push(`user:${uid}`);
    }
    io.to([...new Set(rooms)]).emit('session:updated', {
      session: hydrated,
      ...extraPayload
    });
  }

  function generateSessionJoinCode(teamId) {
    const activeRows = db.prepare(
      "SELECT results_json FROM quoting_sessions WHERE team_id = ? AND status IN ('active', 'paused')"
    ).all(teamId);
    const used = new Set(
      activeRows
        .map((r) => parseSessionResults(r.results_json).meta.join_code)
        .filter(Boolean)
        .map((c) => c.toUpperCase())
    );
    const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    for (let attempt = 0; attempt < 25; attempt++) {
      let suffix = '';
      const bytes = crypto.randomBytes(4);
      for (let i = 0; i < 4; i++) suffix += alphabet[bytes[i] % alphabet.length];
      const code = `Q${suffix}`;
      if (!used.has(code)) return code;
    }
    return `Q${String(Date.now()).slice(-4)}`;
  }

  function hydrateSession(row) {
    if (!row) return null;
    const queue = JSON.parse(row.verse_queue_json || '[]');
    const { resultsMap, meta } = parseSessionResults(row.results_json);
    const quizzer = db.prepare('SELECT id, name, division FROM users WHERE id = ?').get(row.quizzer_id);
    const quizzerDivision = quizzer?.division || 'Junior';
    const ubMap = getUniqueBeginningsMapForDivision(quizzerDivision);
    let fallbackUbMap = null;

    const poiByRef = new Map();
    if (['Experienced', 'Senior'].includes(quizzerDivision)) {
      const poiRows = db.prepare(`
        SELECT id, season, category, reference, title, ruling
        FROM points_of_interpretation
        WHERE team_id = ? AND reference != ''
        ORDER BY season DESC, id ASC
      `).all(row.team_id);
      for (const p of poiRows) {
        const refKey = normalizePoiReference(p.reference).toLowerCase();
        if (!poiByRef.has(refKey)) poiByRef.set(refKey, []);
        poiByRef.get(refKey).push(p);
      }
    }

    const progRows = db.prepare(`
      SELECT verse_id, mastery_level, correct_streak, total_correct, total_errors, last_quizzed_at
      FROM quizzer_progress
      WHERE quizzer_id = ?
    `).all(row.quizzer_id);
    const progMap = new Map(progRows.map((p) => [p.verse_id, p]));

    const numMap = getVerseNumberMapForDivision(quizzerDivision || 'All');
    let fallbackNumMap = null;

    let verses = [];
    if (queue.length > 0) {
      const placeholders = queue.map(() => '?').join(',');
      const vRows = db.prepare(`SELECT * FROM verses WHERE id IN (${placeholders})`).all(...queue);
      const vMap = new Map(vRows.map((v) => {
        const prog = progMap.get(v.id);
        let ub = ubMap.get(v.id);
        if (!ub) {
          if (!fallbackUbMap) fallbackUbMap = getUniqueBeginningsMapForDivision('All');
          ub = fallbackUbMap.get(v.id);
        }
        let verseNumber = numMap.get(Number(v.id)) || null;
        if (!verseNumber) {
          if (!fallbackNumMap) fallbackNumMap = getVerseNumberMapForDivision('All');
          verseNumber = fallbackNumMap.get(Number(v.id)) || null;
        }
        const refStr = `${v.book} ${v.chapter}:${v.verse}`;
        const poiNotes = poiByRef.get(refStr.toLowerCase()) || [];
        return [v.id, {
          ...v,
          unique_words: JSON.parse(v.unique_words || '[]'),
          unique_beginning_count: ub ? ub.wordCount : 0,
          unique_beginning: ub ? ub.uniqueBeginning : '',
          poi_notes: poiNotes,
          reference: refStr,
          verse_number: verseNumber,
          mastery_level: prog ? prog.mastery_level : 1,
          correct_streak: prog ? prog.correct_streak : 0,
          total_correct: prog ? prog.total_correct : 0,
          total_errors: prog ? prog.total_errors : 0,
          last_quizzed_at: prog ? prog.last_quizzed_at : null
        }];
      }));
      verses = queue.map((id) => vMap.get(id)).filter(Boolean);
    }

    const safeIndex = Math.max(0, Math.min(Number(row.current_index) || 0, Math.max(0, verses.length - 1)));
    const currentVerse = verses[safeIndex] || null;
    const nextVerse = verses[safeIndex + 1] || null;

    return {
      ...row,
      verse_queue: queue,
      results: resultsMap,
      set_levels: meta.set_levels,
      listener_mode: meta.listener_mode,
      join_code: meta.join_code,
      can_undo: Array.isArray(meta.history) && meta.history.length > 0,
      quizzer_name: quizzer?.name || 'Quizzer',
      quizzer_division: quizzerDivision,
      verses,
      current_reference: currentVerse ? currentVerse.reference : 'Completed',
      current_verse_number: currentVerse ? currentVerse.verse_number : null,
      next_reference: nextVerse ? nextVerse.reference : null,
      next_verse_number: nextVerse ? nextVerse.verse_number : null,
      total_verses: verses.length
    };
  }

  router.get('/quoting-sessions', (req, res) => {
    const { quizzerId, includeCompleted } = req.query;
    let sql = 'SELECT * FROM quoting_sessions WHERE team_id = ?';
    const params = [req.user.team_id];

    if (req.user.role === 'coach' && quizzerId) {
      sql += ' AND quizzer_id = ?';
      params.push(Number(quizzerId));
    }
    if (!includeCompleted) {
      sql += " AND status IN ('active', 'paused')";
    }
    sql += ' ORDER BY updated_at DESC';
    const rows = db.prepare(sql).all(...params);
    const accessible = req.user.role === 'coach'
      ? rows
      : rows.filter((r) => canAccessQuotingSession(req.user, r));
    res.json(accessible.map(hydrateSession));
  });

  router.post('/quoting-sessions/join-code', (req, res) => {
    const normCode = String(req.body?.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!normCode) {
      return res.status(400).json({ error: 'Please enter a session join code.' });
    }
    const candidates = db.prepare(
      "SELECT * FROM quoting_sessions WHERE team_id = ? AND status IN ('active', 'paused') ORDER BY updated_at DESC"
    ).all(req.user.team_id);

    let matched = null;
    for (const row of candidates) {
      const { meta } = parseSessionResults(row.results_json);
      const rowCode = (meta.join_code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if ((rowCode && rowCode === normCode) || (/^\d+$/.test(normCode) && String(row.id) === normCode)) {
        matched = row;
        break;
      }
    }

    if (!matched) {
      return res.status(404).json({ error: 'No active or paused quoting session found with that code on your team.' });
    }

    const { resultsMap, meta } = parseSessionResults(matched.results_json);
    if (!meta.authorized_listener_ids.includes(req.user.id)) {
      meta.authorized_listener_ids.push(req.user.id);
      db.prepare('UPDATE quoting_sessions SET results_json = ? WHERE id = ?').run(
        serializeSessionResults(resultsMap, meta),
        matched.id
      );
    }

    const freshRow = db.prepare('SELECT * FROM quoting_sessions WHERE id = ?').get(matched.id);
    const hydrated = hydrateSession(freshRow);
    emitSessionUpdated(freshRow, hydrated, {
      action: 'listener_joined',
      by: req.user.name,
      byUserId: req.user.id
    });
    res.json(hydrated);
  });

  router.get('/quoting-sessions/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM quoting_sessions WHERE id = ? AND team_id = ?').get(req.params.id, req.user.team_id);
    if (!row) return res.status(404).json({ error: 'Quoting session not found' });
    if (!canAccessQuotingSession(req.user, row)) {
      return res.status(403).json({ error: 'Access denied to this quoting session.' });
    }
    res.json(hydrateSession(row));
  });

  router.post('/quoting-sessions', (req, res) => {
    const {
      quizzer_id,
      material_scope = 'All Material',
      chapter = 'all',
      mode = 'standard',
      verse_ids = null,
      set_levels = false,
      listener_mode = 'here'
    } = req.body;

    const targetQuizzerId = req.user.role === 'quizzer'
      ? req.user.id
      : Number(quizzer_id);
    if (!targetQuizzerId) return res.status(400).json({ error: 'quizzer_id is required' });

    const qRow = db.prepare("SELECT id, team_id, division FROM users WHERE id = ? AND role = 'quizzer'").get(targetQuizzerId);
    if (!qRow || qRow.team_id !== req.user.team_id) {
      return res.status(403).json({ error: 'Quizzer does not belong to your team.' });
    }
    if (req.user.role === 'quizzer' && targetQuizzerId !== req.user.id) {
      return res.status(403).json({ error: 'Quizzers can only start sessions for themselves.' });
    }
    if (req.user.role === 'parent' && !isParentLinkedTo(req.user.id, targetQuizzerId)) {
      return res.status(403).json({ error: 'You are not linked to that quizzer.' });
    }

    const allVerseRows = db.prepare('SELECT id, chapter, division_tag FROM verses ORDER BY book, chapter, verse').all();
    const divFiltered = allVerseRows.filter((v) => verseMatchesDivision(v.division_tag, qRow.division));
    const allowedVerses = divFiltered.length > 0 ? divFiltered : allVerseRows;
    const allowedIds = new Set(allowedVerses.map((v) => v.id));

    let queue = [];
    if (Array.isArray(verse_ids) && verse_ids.length > 0) {
      const requested = verse_ids.map(Number).filter((id) => Number.isInteger(id) && id > 0);
      queue = requested.filter((id) => allowedIds.has(id));
    } else if (chapter && chapter !== 'all') {
      queue = allowedVerses.filter((v) => v.chapter === Number(chapter)).map((v) => v.id);
    } else {
      queue = allowedVerses.map((v) => v.id);
    }

    if (queue.length === 0) {
      return res.status(400).json({ error: 'No verses found for this quizzer\'s division and scope.' });
    }

    // Auto-close any older active/paused sessions for this quizzer so duplicates do not pile up
    const oldActive = db.prepare(
      "SELECT id FROM quoting_sessions WHERE team_id = ? AND quizzer_id = ? AND status IN ('active', 'paused')"
    ).all(req.user.team_id, targetQuizzerId);
    if (oldActive.length > 0) {
      db.prepare(
        "UPDATE quoting_sessions SET status = 'completed', updated_at = datetime('now') WHERE team_id = ? AND quizzer_id = ? AND status IN ('active', 'paused')"
      ).run(req.user.team_id, targetQuizzerId);
      for (const old of oldActive) {
        db.prepare('UPDATE notifications SET is_read = 1 WHERE session_id = ?').run(old.id);
      }
    }

    const effectiveSetLevels = isBeginnerQuizzerUser(req.user) ? false : Boolean(set_levels);
    const joinCode = generateSessionJoinCode(req.user.team_id);
    const meta = {
      set_levels: effectiveSetLevels,
      listener_mode: listener_mode === 'remote' ? 'remote' : 'here',
      join_code: joinCode,
      authorized_listener_ids: [req.user.id],
      history: []
    };
    const effectiveMode = effectiveSetLevels ? 'leveling' : (mode || 'standard');

    const id = db.prepare(`
      INSERT INTO quoting_sessions (
        team_id, quizzer_id, active_parent_id, material_scope, verse_queue_json,
        current_index, word_cursor, results_json, mode, status, updated_at, updated_by_name
      ) VALUES (?, ?, ?, ?, ?, 0, -1, ?, ?, 'active', datetime('now'), ?)
    `).run(
      req.user.team_id,
      targetQuizzerId,
      req.user.id,
      material_scope,
      JSON.stringify(queue),
      serializeSessionResults({}, meta),
      effectiveMode,
      req.user.name
    ).lastInsertRowid;

    const createdRow = db.prepare('SELECT * FROM quoting_sessions WHERE id = ?').get(id);
    const hydrated = hydrateSession(createdRow);
    emitSessionUpdated(createdRow, hydrated, { action: 'created', by: req.user.name });
    io.to(`team:${req.user.team_id}`).emit('sessions:changed');
    res.status(201).json(hydrated);
  });

  router.patch('/quoting-sessions/:id/sync', async (req, res) => {
    const sessionId = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM quoting_sessions WHERE id = ? AND team_id = ?').get(sessionId, req.user.team_id);
    if (!existing) return res.status(404).json({ error: 'Quoting session not found' });

    const { resultsMap: nextResults, meta } = parseSessionResults(existing.results_json);
    if (!canAccessQuotingSession(req.user, existing, meta)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const {
      current_index,
      word_cursor,
      results,
      mode,
      status,
      grade_verse_id,
      grade_value,
      set_levels,
      set_level,
      skip_verse_id,
      undo_last,
      batch_ops
    } = req.body;

    const prevStatus = existing.status;
    let nextStatus = status || existing.status;
    let nextIndex = current_index !== undefined ? Number(current_index) : existing.current_index;
    let nextWordCursor = word_cursor !== undefined ? Number(word_cursor) : existing.word_cursor;
    let nextMode = mode || existing.mode;
    const nextParentId = req.user.id;
    const nextByName = req.user.name;

    const beginnerLocked = isBeginnerQuizzerUser(req.user);
    if (beginnerLocked) {
      meta.set_levels = false;
      if (nextMode === 'leveling') nextMode = 'standard';
    } else if (typeof set_levels === 'boolean') {
      meta.set_levels = set_levels;
      if (!mode) {
        nextMode = set_levels ? 'leveling' : 'standard';
      }
    }

    if (results && typeof results === 'object' && !Array.isArray(results)) {
      for (const [k, v] of Object.entries(results)) {
        if (k !== '_meta') nextResults[k] = v;
      }
    }

    const explicitLevel = set_level !== undefined && set_level !== null
      ? Number(set_level)
      : (typeof grade_value === 'string' && /^level_([1-4])$/.test(grade_value)
          ? Number(grade_value.slice(6))
          : null);
    if (beginnerLocked && explicitLevel && explicitLevel >= 1 && explicitLevel <= 4) {
      return res.status(403).json({ error: 'Parents and coaches set mastery levels for Beginner quizzers.' });
    }
    const isSkip = Boolean(skip_verse_id) || grade_value === 'skipped';
    const targetVerseId = Number(skip_verse_id || grade_verse_id || 0);

    let progressEvent = null;
    let batchCompletedVerseIds = [];

    const upsertProgStmt = db.prepare(`
      INSERT INTO quizzer_progress (quizzer_id, verse_id, mastery_level, correct_streak, total_correct, total_errors, last_quizzed_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
      ON CONFLICT(quizzer_id, verse_id) DO UPDATE SET
        mastery_level = excluded.mastery_level,
        correct_streak = excluded.correct_streak,
        total_correct = excluded.total_correct,
        total_errors = excluded.total_errors,
        last_quizzed_at = datetime('now'),
        updated_at = datetime('now')
    `);

    const tx = db.transaction(() => {
      if (Array.isArray(batch_ops) && batch_ops.length > 0) {
        // Collect unique verse IDs that modify quizzer_progress
        const progVerseIdSet = new Set();
        for (const op of batch_ops) {
          const vid = Number(op?.verse_id || 0);
          if (!vid) continue;
          const opSkip = Boolean(op.skip) || op.grade_value === 'skipped';
          if (!opSkip && (op.set_level !== undefined || op.grade_value)) {
            progVerseIdSet.add(vid);
          }
        }

        // Load all needed progress rows in batched IN (...) queries (Turso-safe)
        const progMap = new Map();
        const progVerseIds = Array.from(progVerseIdSet);
        const FETCH_CHUNK = 200;
        for (let i = 0; i < progVerseIds.length; i += FETCH_CHUNK) {
          const slice = progVerseIds.slice(i, i + FETCH_CHUNK);
          const placeholders = slice.map(() => '?').join(',');
          const rows = db
            .prepare(`SELECT * FROM quizzer_progress WHERE quizzer_id = ? AND verse_id IN (${placeholders})`)
            .all(existing.quizzer_id, ...slice);
          for (const r of rows) {
            progMap.set(Number(r.verse_id), {
              mastery_level: Number(r.mastery_level || 1),
              correct_streak: Number(r.correct_streak || 0),
              total_correct: Number(r.total_correct || 0),
              total_errors: Number(r.total_errors || 0),
              last_quizzed_at: r.last_quizzed_at || null
            });
          }
        }

        const dirtyVerseIds = new Set();
        const completedSet = new Set();

        for (const op of batch_ops) {
          const vid = Number(op?.verse_id || 0);
          if (!vid) continue;
          const opIndex = op.index !== undefined ? Number(op.index) : nextIndex;
          const opSkip = Boolean(op.skip) || op.grade_value === 'skipped';
          const opLevel = op.set_level !== undefined && op.set_level !== null
            ? Number(op.set_level)
            : (typeof op.grade_value === 'string' && /^level_([1-4])$/.test(op.grade_value)
                ? Number(op.grade_value.slice(6))
                : null);

          if (opSkip) {
            meta.history.push({
              index: opIndex,
              verse_id: vid,
              prev_result: nextResults[vid] ?? null,
              changed_progress: false
            });
            nextResults[vid] = 'skipped';
            continue;
          }

          const prev = progMap.get(vid) || {
            mastery_level: 1,
            correct_streak: 0,
            total_correct: 0,
            total_errors: 0,
            last_quizzed_at: null
          };

          if (opLevel && opLevel >= 1 && opLevel <= 4) {
            if (beginnerLocked) {
              continue;
            }
            meta.history.push({
              index: opIndex,
              verse_id: vid,
              prev_result: nextResults[vid] ?? null,
              changed_progress: true,
              prev_level: prev.mastery_level,
              prev_streak: prev.correct_streak,
              prev_correct: prev.total_correct,
              prev_errors: prev.total_errors,
              prev_last_quizzed_at: prev.last_quizzed_at
            });
            const nextStreak = opLevel >= 3 ? prev.correct_streak + 1 : 0;
            const nextTotalCorrect = opLevel >= 3 ? prev.total_correct + 1 : prev.total_correct;
            progMap.set(vid, {
              mastery_level: opLevel,
              correct_streak: nextStreak,
              total_correct: nextTotalCorrect,
              total_errors: prev.total_errors,
              last_quizzed_at: new Date().toISOString()
            });
            dirtyVerseIds.add(vid);
            nextResults[vid] = `level_${opLevel}`;
            if (opLevel >= 3) completedSet.add(vid);
          } else if (op.grade_value === 'got_it' || op.grade_value === 'missed') {
            let streak = prev.correct_streak;
            let totalCorrect = prev.total_correct;
            let totalErrors = prev.total_errors;
            let newLevel = prev.mastery_level;

            if (op.grade_value === 'got_it') {
              totalCorrect += 1;
              streak += 1;
              newLevel = prev.mastery_level; // Review only — never auto-move levels
            } else {
              totalErrors += 1;
              streak = 0;
              newLevel = prev.mastery_level; // Review only — never auto-move levels
            }

            meta.history.push({
              index: opIndex,
              verse_id: vid,
              prev_result: nextResults[vid] ?? null,
              changed_progress: true,
              prev_level: prev.mastery_level,
              prev_streak: prev.correct_streak,
              prev_correct: prev.total_correct,
              prev_errors: prev.total_errors,
              prev_last_quizzed_at: prev.last_quizzed_at
            });
            progMap.set(vid, {
              mastery_level: newLevel,
              correct_streak: streak,
              total_correct: totalCorrect,
              total_errors: totalErrors,
              last_quizzed_at: new Date().toISOString()
            });
            dirtyVerseIds.add(vid);
            nextResults[vid] = op.grade_value;
            if (newLevel >= 3) completedSet.add(vid);
          }
        }

        if (meta.history.length > 50) meta.history = meta.history.slice(-50);

        // Persist all dirty progress rows in 50-row multi-row upserts (Turso-safe)
        const dirtyRows = Array.from(dirtyVerseIds).map((vid) => ({ vid, ...progMap.get(vid) }));
        const UPSERT_CHUNK = 50;
        for (let i = 0; i < dirtyRows.length; i += UPSERT_CHUNK) {
          const chunk = dirtyRows.slice(i, i + UPSERT_CHUNK);
          const placeholders = chunk.map(() => "(?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))").join(', ');
          const params = [];
          for (const r of chunk) {
            params.push(
              existing.quizzer_id,
              r.vid,
              r.mastery_level,
              r.correct_streak,
              r.total_correct,
              r.total_errors
            );
          }
          db.prepare(`
            INSERT INTO quizzer_progress (quizzer_id, verse_id, mastery_level, correct_streak, total_correct, total_errors, last_quizzed_at, updated_at)
            VALUES ${placeholders}
            ON CONFLICT(quizzer_id, verse_id) DO UPDATE SET
              mastery_level = excluded.mastery_level,
              correct_streak = excluded.correct_streak,
              total_correct = excluded.total_correct,
              total_errors = excluded.total_errors,
              last_quizzed_at = datetime('now'),
              updated_at = datetime('now')
          `).run(...params);
        }

        batchCompletedVerseIds = Array.from(completedSet);
        if (dirtyRows.length > 0) {
          progressEvent = {
            quizzer_id: existing.quizzer_id,
            batchCount: dirtyRows.length
          };
        }
      } else if (undo_last && meta.history.length > 0) {
        const lastEntry = meta.history.pop();
        nextIndex = Number(lastEntry.index) || 0;
        nextWordCursor = -1;
        if (nextStatus === 'completed') nextStatus = 'active';
        if (lastEntry.prev_result !== undefined && lastEntry.prev_result !== null) {
          nextResults[lastEntry.verse_id] = lastEntry.prev_result;
        } else {
          delete nextResults[lastEntry.verse_id];
        }

        if (lastEntry.changed_progress && lastEntry.verse_id) {
          const curProg = db.prepare('SELECT mastery_level FROM quizzer_progress WHERE quizzer_id = ? AND verse_id = ?')
            .get(existing.quizzer_id, lastEntry.verse_id);
          db.prepare(`
            INSERT INTO quizzer_progress (quizzer_id, verse_id, mastery_level, correct_streak, total_correct, total_errors, last_quizzed_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
            ON CONFLICT(quizzer_id, verse_id) DO UPDATE SET
              mastery_level = excluded.mastery_level,
              correct_streak = excluded.correct_streak,
              total_correct = excluded.total_correct,
              total_errors = excluded.total_errors,
              last_quizzed_at = excluded.last_quizzed_at,
              updated_at = datetime('now')
          `).run(
            existing.quizzer_id,
            lastEntry.verse_id,
            lastEntry.prev_level ?? 1,
            lastEntry.prev_streak ?? 0,
            lastEntry.prev_correct ?? 0,
            lastEntry.prev_errors ?? 0,
            lastEntry.prev_last_quizzed_at ?? null
          );
          progressEvent = {
            quizzer_id: existing.quizzer_id,
            verse_id: lastEntry.verse_id,
            prevLevel: curProg ? curProg.mastery_level : 1,
            newLevel: lastEntry.prev_level ?? 1
          };
        }
      } else if (targetVerseId && isSkip) {
        meta.history.push({
          index: existing.current_index,
          verse_id: targetVerseId,
          prev_result: nextResults[targetVerseId] ?? null,
          changed_progress: false
        });
        if (meta.history.length > 50) meta.history = meta.history.slice(-50);
        nextResults[targetVerseId] = 'skipped';
      } else if (targetVerseId && explicitLevel && explicitLevel >= 1 && explicitLevel <= 4) {
        const prog = db.prepare('SELECT * FROM quizzer_progress WHERE quizzer_id = ? AND verse_id = ?')
          .get(existing.quizzer_id, targetVerseId);
        const prevLevel = prog ? prog.mastery_level : 1;
        const prevStreak = prog ? prog.correct_streak : 0;
        const prevCorrect = prog ? prog.total_correct : 0;
        const prevErrors = prog ? prog.total_errors : 0;
        const prevLastQuizzedAt = prog ? prog.last_quizzed_at : null;

        meta.history.push({
          index: existing.current_index,
          verse_id: targetVerseId,
          prev_result: nextResults[targetVerseId] ?? null,
          changed_progress: true,
          prev_level: prevLevel,
          prev_streak: prevStreak,
          prev_correct: prevCorrect,
          prev_errors: prevErrors,
          prev_last_quizzed_at: prevLastQuizzedAt
        });
        if (meta.history.length > 50) meta.history = meta.history.slice(-50);

        const nextStreak = explicitLevel >= 3 ? prevStreak + 1 : 0;
        const nextTotalCorrect = explicitLevel >= 3 ? prevCorrect + 1 : prevCorrect;
        upsertProgStmt.run(existing.quizzer_id, targetVerseId, explicitLevel, nextStreak, nextTotalCorrect, prevErrors);

        nextResults[targetVerseId] = `level_${explicitLevel}`;
        progressEvent = {
          quizzer_id: existing.quizzer_id,
          verse_id: targetVerseId,
          prevLevel,
          newLevel: explicitLevel
        };
      } else if (targetVerseId && grade_value) {
        const prog = db.prepare('SELECT * FROM quizzer_progress WHERE quizzer_id = ? AND verse_id = ?')
          .get(existing.quizzer_id, targetVerseId);
        const prevLevel = prog ? prog.mastery_level : 1;
        const prevStreak = prog ? prog.correct_streak : 0;
        const prevCorrect = prog ? prog.total_correct : 0;
        const prevErrors = prog ? prog.total_errors : 0;
        const prevLastQuizzedAt = prog ? prog.last_quizzed_at : null;

        let streak = prevStreak;
        let totalCorrect = prevCorrect;
        let totalErrors = prevErrors;
        let newLevel = prevLevel;

        if (grade_value === 'got_it') {
          totalCorrect += 1;
          streak += 1;
          newLevel = prevLevel; // Review only — never auto-move levels
        } else if (grade_value === 'missed') {
          totalErrors += 1;
          streak = 0;
          newLevel = prevLevel; // Review only — never auto-move levels
        }

        meta.history.push({
          index: existing.current_index,
          verse_id: targetVerseId,
          prev_result: nextResults[targetVerseId] ?? null,
          changed_progress: true,
          prev_level: prevLevel,
          prev_streak: prevStreak,
          prev_correct: prevCorrect,
          prev_errors: prevErrors,
          prev_last_quizzed_at: prevLastQuizzedAt
        });
        if (meta.history.length > 50) meta.history = meta.history.slice(-50);

        upsertProgStmt.run(existing.quizzer_id, targetVerseId, newLevel, streak, totalCorrect, totalErrors);
        nextResults[targetVerseId] = grade_value;
        progressEvent = {
          quizzer_id: existing.quizzer_id,
          verse_id: targetVerseId,
          prevLevel,
          newLevel
        };
      }

      db.prepare(`
        UPDATE quoting_sessions SET
          active_parent_id = ?,
          current_index = ?,
          word_cursor = ?,
          results_json = ?,
          mode = ?,
          status = ?,
          updated_by_name = ?,
          updated_at = datetime('now')
        WHERE id = ?
      `).run(
        nextParentId,
        nextIndex,
        nextWordCursor,
        serializeSessionResults(nextResults, meta),
        nextMode,
        nextStatus,
        nextByName,
        sessionId
      );
    });
    tx();

    const batchCount = Array.isArray(batch_ops) ? batch_ops.length : 0;
    const statusTransition = nextStatus !== prevStatus && (nextStatus === 'completed' || nextStatus === 'paused');
    if (batchCount > 0 || statusTransition || (targetVerseId && (explicitLevel || grade_value))) {
      let qTitle = `Quoting session (${existing.material_scope})`;
      let qDetails = '';
      if (nextStatus === 'completed' && prevStatus !== 'completed') {
        qTitle = `Completed quoting session: ${existing.material_scope}`;
        qDetails = batchCount > 0 ? `${batchCount} verse(s) synced on finish` : `Finished at verse ${nextIndex + 1}`;
      } else if (nextStatus === 'paused' && prevStatus !== 'paused') {
        qTitle = `Paused quoting session: ${existing.material_scope}`;
        qDetails = batchCount > 0 ? `${batchCount} verse(s) synced on pause` : `Paused at verse ${nextIndex + 1}`;
      } else if (batchCount > 0) {
        qDetails = `${batchCount} verse(s) recorded`;
      } else if (explicitLevel) {
        qDetails = `Set level to L${explicitLevel}`;
      } else if (grade_value) {
        qDetails = `Marked ${grade_value.replace('_', ' ')}`;
      }
      logActivity(
        req.user.team_id,
        existing.quizzer_id,
        req.user,
        'quoting',
        qTitle,
        qDetails,
        { session_id: sessionId, material_scope: existing.material_scope, status: nextStatus, batch_count: batchCount }
      );
    }

    if (progressEvent) {
      io.to(`team:${req.user.team_id}`).emit('progress:updated', progressEvent);
      if (batchCompletedVerseIds.length > 0) {
        const todayStr = db.prepare("SELECT date('now') AS d").get().d;
        let totalChanges = 0;
        const ASSIGN_CHUNK = 200;
        for (let i = 0; i < batchCompletedVerseIds.length; i += ASSIGN_CHUNK) {
          const slice = batchCompletedVerseIds.slice(i, i + ASSIGN_CHUNK);
          const placeholders = slice.map(() => '?').join(',');
          const resUpd = db
            .prepare(`
              UPDATE daily_assignments
              SET status = 'completed', completed_at = datetime('now')
              WHERE quizzer_id = ? AND assigned_date = ? AND status = 'pending'
                AND verse_id IN (${placeholders})
            `)
            .run(existing.quizzer_id, todayStr, ...slice);
          totalChanges += resUpd.changes || 0;
        }
        if (totalChanges > 0) {
          io.to(`team:${req.user.team_id}`).emit('assignments:updated', { quizzer_id: existing.quizzer_id });
        }
      } else if (progressEvent.newLevel >= 3 && !undo_last) {
        autoCompleteTodayAssignment(existing.quizzer_id, progressEvent.verse_id, req.user.team_id);
      }
    }

    const updatedRow = db.prepare('SELECT * FROM quoting_sessions WHERE id = ?').get(sessionId);
    const hydrated = hydrateSession(updatedRow);

    emitSessionUpdated(updatedRow, hydrated, {
      by: nextByName,
      byUserId: nextParentId
    });
    io.to(`team:${req.user.team_id}`).emit('sessions:changed');

    if (prevStatus === 'active' && nextStatus === 'paused') {
      const quizzer = db.prepare('SELECT id, team_id, name FROM users WHERE id = ?').get(existing.quizzer_id);
      if (quizzer) {
        await sendPausedSessionNotifications({
          io,
          session: hydrated,
          quizzer,
          actingUserId: nextParentId,
          actingUserName: nextByName,
          currentRef: hydrated.current_reference,
          verseNum: Math.min(hydrated.current_index + 1, hydrated.total_verses),
          totalVerses: hydrated.total_verses
        });
      }
    }

    res.json(hydrated);
  });

  router.post('/quoting-sessions/:id/resume', (req, res) => {
    const sessionId = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM quoting_sessions WHERE id = ? AND team_id = ?').get(sessionId, req.user.team_id);
    if (!existing) return res.status(404).json({ error: 'Quoting session not found' });
    if (!canAccessQuotingSession(req.user, existing)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    db.prepare(`
      UPDATE quoting_sessions SET
        status = 'active',
        active_parent_id = ?,
        updated_by_name = ?,
        updated_at = datetime('now')
      WHERE id = ?
    `).run(req.user.id, req.user.name, sessionId);

    db.prepare('UPDATE notifications SET is_read = 1 WHERE session_id = ?').run(sessionId);

    const updatedRow = db.prepare('SELECT * FROM quoting_sessions WHERE id = ?').get(sessionId);
    const hydrated = hydrateSession(updatedRow);
    emitSessionUpdated(updatedRow, hydrated, {
      by: req.user.name,
      byUserId: req.user.id,
      action: 'resumed'
    });
    io.to(`team:${req.user.team_id}`).emit('session:resumed', { sessionId, resumedBy: req.user.name });
    io.to(`team:${req.user.team_id}`).emit('sessions:changed');

    res.json(hydrated);
  });

  router.delete('/quoting-sessions/:id', (req, res) => {
    const existing = db.prepare('SELECT * FROM quoting_sessions WHERE id = ? AND team_id = ?').get(req.params.id, req.user.team_id);
    if (!existing) return res.status(404).json({ error: 'Not found' });
    if (!canAccessQuotingSession(req.user, existing)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    db.prepare('DELETE FROM quoting_sessions WHERE id = ?').run(req.params.id);
    io.to(`team:${req.user.team_id}`).emit('sessions:changed');
    res.json({ ok: true });
  });

  // =========================================================================
  // COMMUNICATION CHANNELS & MESSAGES (Strictly Scoped to req.user.team_id)
  // =========================================================================
  function normalizeAllowedRoles(rawRoles) {
    const valid = ['coach', 'parent', 'quizzer'];
    const list = Array.isArray(rawRoles) ? rawRoles : [];
    const filtered = list.map((r) => String(r).trim().toLowerCase()).filter((r) => valid.includes(r));
    return [...new Set(['coach', ...filtered])];
  }

  function hydrateChannel(row) {
    return {
      ...row,
      allowed_roles: JSON.parse(row.allowed_roles_json || '[]'),
      notify_enabled: row.notify_enabled === undefined ? true : Number(row.notify_enabled) !== 0
    };
  }

  router.get('/channels', (req, res) => {
    const channels = db
      .prepare(`
        SELECT c.*, COALESCE(p.notify_enabled, 1) AS notify_enabled
        FROM channels c
        LEFT JOIN channel_notification_prefs p
          ON p.channel_id = c.id AND p.user_id = ?
        WHERE c.team_id = ?
        ORDER BY c.id ASC
      `)
      .all(req.user.id, req.user.team_id)
      .map(hydrateChannel);
    res.json(channels.filter((c) => c.allowed_roles.includes(req.user.role)));
  });

  router.patch('/channels/:id/notifications', (req, res) => {
    const channelId = Number(req.params.id);
    const channel = db
      .prepare('SELECT * FROM channels WHERE id = ? AND team_id = ?')
      .get(channelId, req.user.team_id);
    if (!channel) return res.status(404).json({ error: 'Channel not found' });

    const allowed = JSON.parse(channel.allowed_roles_json || '[]');
    if (!allowed.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have access to this channel.' });
    }

    const enabledInt = req.body?.notify_enabled ? 1 : 0;
    db.prepare(`
      INSERT INTO channel_notification_prefs (user_id, channel_id, notify_enabled, updated_at)
      VALUES (?, ?, ?, datetime('now'))
      ON CONFLICT(user_id, channel_id) DO UPDATE SET
        notify_enabled = excluded.notify_enabled,
        updated_at = datetime('now')
    `).run(req.user.id, channel.id, enabledInt);

    res.json({
      ok: true,
      channel_id: channel.id,
      notify_enabled: Boolean(enabledInt)
    });
  });

  router.post('/channels', requireRole('coach'), (req, res) => {
    const { name, description = '', allowed_roles = ['coach', 'parent', 'quizzer'] } = req.body || {};
    const rawName = String(name || '').trim();
    if (!rawName) {
      return res.status(400).json({ error: 'Channel name is required.' });
    }

    const displayName = rawName.startsWith('#') ? rawName : `#${rawName}`;
    const baseSlug =
      rawName
        .toLowerCase()
        .replace(/^#/, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'channel';
    let slug = `t${req.user.team_id}-${baseSlug}`;
    if (db.prepare('SELECT id FROM channels WHERE slug = ?').get(slug)) {
      slug = `${slug}-${Date.now().toString().slice(-4)}`;
    }

    const roles = normalizeAllowedRoles(allowed_roles);
    const id = db
      .prepare(
        'INSERT INTO channels (team_id, slug, name, description, allowed_roles_json) VALUES (?, ?, ?, ?, ?)'
      )
      .run(req.user.team_id, slug, displayName, String(description || '').trim(), JSON.stringify(roles))
      .lastInsertRowid;

    const created = hydrateChannel(db.prepare('SELECT * FROM channels WHERE id = ?').get(id));
    io.to(`team:${req.user.team_id}`).emit('channels:updated');
    res.status(201).json(created);
  });

  router.patch('/channels/:id', requireRole('coach'), (req, res) => {
    const existing = db
      .prepare('SELECT * FROM channels WHERE id = ? AND team_id = ?')
      .get(req.params.id, req.user.team_id);
    if (!existing) return res.status(404).json({ error: 'Channel not found' });

    const { name, description, allowed_roles } = req.body || {};
    const nextName =
      name !== undefined && String(name).trim()
        ? String(name).trim().startsWith('#')
          ? String(name).trim()
          : `#${String(name).trim()}`
        : existing.name;
    const nextDesc = description !== undefined ? String(description).trim() : existing.description;
    const nextRoles =
      allowed_roles !== undefined
        ? normalizeAllowedRoles(allowed_roles)
        : JSON.parse(existing.allowed_roles_json || '["coach"]');

    db.prepare('UPDATE channels SET name = ?, description = ?, allowed_roles_json = ? WHERE id = ?').run(
      nextName,
      nextDesc,
      JSON.stringify(nextRoles),
      existing.id
    );

    const updated = hydrateChannel(db.prepare('SELECT * FROM channels WHERE id = ?').get(existing.id));
    io.to(`team:${req.user.team_id}`).emit('channels:updated');
    res.json(updated);
  });

  router.delete('/channels/:id', requireRole('coach'), (req, res) => {
    const existing = db
      .prepare('SELECT * FROM channels WHERE id = ? AND team_id = ?')
      .get(req.params.id, req.user.team_id);
    if (!existing) return res.status(404).json({ error: 'Channel not found' });

    const count = db.prepare('SELECT COUNT(*) AS c FROM channels WHERE team_id = ?').get(req.user.team_id).c;
    if (count <= 1) {
      return res.status(400).json({ error: 'Cannot delete the last remaining team channel.' });
    }

    db.prepare('DELETE FROM channels WHERE id = ?').run(existing.id);
    io.to(`team:${req.user.team_id}`).emit('channels:updated');
    res.json({ ok: true });
  });

  function extractMentionedRoles(content, allowedRoles = ['coach', 'parent', 'quizzer']) {
    const text = String(content || '');
    const regex = /(?:^|[\s(])@(coaches|coach|parents|parent|quizzers|quizzer|everyone|all)\b/gi;
    const roleSet = new Set();
    const labelSet = new Set();
    let mentionsEveryone = false;

    let match;
    while ((match = regex.exec(text)) !== null) {
      const token = match[1].toLowerCase();
      if (token === 'coach' || token === 'coaches') {
        if (allowedRoles.includes('coach')) {
          roleSet.add('coach');
          labelSet.add('@coaches');
        }
      } else if (token === 'parent' || token === 'parents') {
        if (allowedRoles.includes('parent')) {
          roleSet.add('parent');
          labelSet.add('@parents');
        }
      } else if (token === 'quizzer' || token === 'quizzers') {
        if (allowedRoles.includes('quizzer')) {
          roleSet.add('quizzer');
          labelSet.add('@quizzers');
        }
      } else if (token === 'everyone' || token === 'all') {
        mentionsEveryone = true;
        labelSet.add('@everyone');
        for (const r of allowedRoles) roleSet.add(r);
      }
    }

    return {
      roles: Array.from(roleSet),
      labels: Array.from(labelSet),
      mentionsEveryone
    };
  }

  function hydrateMessagesWithReactions(rows) {
    if (!rows || rows.length === 0) return [];
    const messageIds = rows.map((r) => r.id);
    const reactionRows = [];
    const CHUNK = 200;
    for (let i = 0; i < messageIds.length; i += CHUNK) {
      const slice = messageIds.slice(i, i + CHUNK);
      const placeholders = slice.map(() => '?').join(',');
      const part = db
        .prepare(
          `SELECT message_id, user_id, user_name, emoji
           FROM message_reactions
           WHERE message_id IN (${placeholders})
           ORDER BY id ASC`
        )
        .all(...slice);
      reactionRows.push(...part);
    }

    const byMessage = new Map();
    for (const r of reactionRows) {
      let emojiMap = byMessage.get(r.message_id);
      if (!emojiMap) {
        emojiMap = new Map();
        byMessage.set(r.message_id, emojiMap);
      }
      let bucket = emojiMap.get(r.emoji);
      if (!bucket) {
        bucket = { emoji: r.emoji, count: 0, user_ids: [], user_names: [] };
        emojiMap.set(r.emoji, bucket);
      }
      bucket.count += 1;
      bucket.user_ids.push(r.user_id);
      bucket.user_names.push(r.user_name);
    }

    return rows.map((m) => {
      const emojiMap = byMessage.get(m.id);
      return {
        ...m,
        reactions: emojiMap ? Array.from(emojiMap.values()) : []
      };
    });
  }

  router.get('/channels/:id/messages', (req, res) => {
    const channel = db.prepare('SELECT * FROM channels WHERE id = ? AND team_id = ?').get(req.params.id, req.user.team_id);
    if (!channel) return res.status(404).json({ error: 'Channel not found' });
    const allowed = JSON.parse(channel.allowed_roles_json || '[]');
    if (!allowed.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have access to this channel.' });
    }
    const rows = db.prepare(
      'SELECT * FROM messages WHERE channel_id = ? ORDER BY created_at ASC, id ASC'
    ).all(channel.id);
    res.json(hydrateMessagesWithReactions(rows));
  });

  router.post('/channels/:id/messages', (req, res) => {
    const channelId = Number(req.params.id);
    const channel = db.prepare('SELECT * FROM channels WHERE id = ? AND team_id = ?').get(channelId, req.user.team_id);
    if (!channel) return res.status(404).json({ error: 'Channel not found' });
    const allowed = JSON.parse(channel.allowed_roles_json || '[]');
    if (!allowed.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to post in this channel.' });
    }

    const { content, is_pinned = 0 } = req.body;
    if (!content || !content.trim()) return res.status(400).json({ error: 'Message content is required' });

    const cleanContent = content.trim();
    const mentions = extractMentionedRoles(cleanContent, allowed);
    const pinVal = req.user.role === 'coach' && is_pinned ? 1 : 0;
    const id = db.prepare(`
      INSERT INTO messages (channel_id, sender_id, sender_name, sender_role, content, is_pinned)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(channelId, req.user.id, req.user.name, req.user.role, cleanContent, pinVal).lastInsertRowid;

    const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(id);
    const hydrated = {
      ...msg,
      reactions: [],
      mentioned_roles: mentions.roles,
      mentions_everyone: mentions.mentionsEveryone
    };
    io.to(`team:${req.user.team_id}`).emit('chat:message', hydrated);
    sendChatChannelNotifications({
      io,
      channel,
      message: hydrated,
      teamId: req.user.team_id,
      mentions
    }).catch((err) => console.warn('⚠️ Chat notification error:', err.message));
    res.status(201).json(hydrated);
  });

  router.patch('/messages/:id', async (req, res) => {
    const msg = db.prepare(`
      SELECT m.*, c.team_id, c.allowed_roles_json
      FROM messages m
      JOIN channels c ON c.id = m.channel_id
      WHERE m.id = ? AND c.team_id = ?
    `).get(req.params.id, req.user.team_id);
    if (!msg) return res.status(404).json({ error: 'Message not found' });

    const allowed = JSON.parse(msg.allowed_roles_json || '[]');
    if (!allowed.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have access to this channel.' });
    }
    if (Number(msg.sender_id) !== Number(req.user.id)) {
      return res.status(403).json({ error: 'You can only edit your own messages.' });
    }

    const nextContent = String(req.body?.content || '').trim();
    if (!nextContent) {
      return res.status(400).json({ error: 'Message content cannot be empty.' });
    }

    if (nextContent !== msg.content) {
      db.prepare("UPDATE messages SET content = ?, edited_at = datetime('now') WHERE id = ?").run(
        nextContent,
        msg.id
      );
      await syncCloudDb();
    }

    const updated = db.prepare('SELECT * FROM messages WHERE id = ?').get(msg.id);
    const hydrated = hydrateMessagesWithReactions([updated])[0];
    io.to(`team:${req.user.team_id}`).emit('chat:updated', hydrated);
    res.json(hydrated);
  });

  router.patch('/messages/:id/pin', requireRole('coach'), (req, res) => {
    const msg = db.prepare(`
      SELECT m.*, c.team_id
      FROM messages m
      JOIN channels c ON c.id = m.channel_id
      WHERE m.id = ? AND c.team_id = ?
    `).get(req.params.id, req.user.team_id);
    if (!msg) return res.status(404).json({ error: 'Message not found' });
    const nextPinned = msg.is_pinned ? 0 : 1;
    db.prepare('UPDATE messages SET is_pinned = ? WHERE id = ?').run(nextPinned, msg.id);
    const updated = db.prepare('SELECT * FROM messages WHERE id = ?').get(msg.id);
    const hydrated = hydrateMessagesWithReactions([updated])[0];
    io.to(`team:${req.user.team_id}`).emit('chat:updated', hydrated);
    res.json(hydrated);
  });

  router.post('/messages/:id/reactions', (req, res) => {
    const msg = db.prepare(`
      SELECT m.*, c.team_id, c.allowed_roles_json
      FROM messages m
      JOIN channels c ON c.id = m.channel_id
      WHERE m.id = ? AND c.team_id = ?
    `).get(req.params.id, req.user.team_id);
    if (!msg) return res.status(404).json({ error: 'Message not found' });

    const allowed = JSON.parse(msg.allowed_roles_json || '[]');
    if (!allowed.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have access to this channel.' });
    }

    const emoji = String(req.body?.emoji || '').trim();
    if (!emoji || emoji.length > 16 || /^[a-zA-Z0-9\s]+$/.test(emoji)) {
      return res.status(400).json({ error: 'Valid emoji reaction is required' });
    }

    const existing = db.prepare(`
      SELECT id FROM message_reactions
      WHERE message_id = ? AND user_id = ? AND emoji = ?
    `).get(msg.id, req.user.id, emoji);

    let action;
    if (existing) {
      db.prepare('DELETE FROM message_reactions WHERE id = ?').run(existing.id);
      action = 'removed';
    } else {
      db.prepare(`
        INSERT INTO message_reactions (message_id, user_id, user_name, emoji)
        VALUES (?, ?, ?, ?)
      `).run(msg.id, req.user.id, req.user.name, emoji);
      action = 'added';
    }

    const raw = db.prepare('SELECT * FROM messages WHERE id = ?').get(msg.id);
    const hydrated = hydrateMessagesWithReactions([raw])[0];
    io.to(`team:${req.user.team_id}`).emit('chat:updated', hydrated);
    res.json({ action, message: hydrated });
  });

  router.delete('/messages/:id', requireRole('coach'), (req, res) => {
    const msg = db.prepare(`
      SELECT m.*, c.team_id
      FROM messages m
      JOIN channels c ON c.id = m.channel_id
      WHERE m.id = ? AND c.team_id = ?
    `).get(req.params.id, req.user.team_id);
    if (!msg) return res.status(404).json({ error: 'Message not found' });
    db.prepare('DELETE FROM messages WHERE id = ?').run(msg.id);
    io.to(`team:${req.user.team_id}`).emit('chat:deleted', { id: msg.id, channel_id: msg.channel_id });
    res.json({ ok: true });
  });

  // =========================================================================
  // TOURNAMENT SCHEDULE (Scoped to req.user.team_id)
  // =========================================================================
  router.get('/tournaments', (req, res) => {
    res.json(db.prepare('SELECT * FROM tournaments WHERE team_id = ? ORDER BY date ASC').all(req.user.team_id));
  });

  router.post('/tournaments', requireRole('coach'), (req, res) => {
    const { name, date, location, divisions, material_coverage, arrival_time, notes = '', packing_list = '' } = req.body;
    if (!name || !date || !location) return res.status(400).json({ error: 'name, date, and location are required' });
    const id = db.prepare(`
      INSERT INTO tournaments (team_id, name, date, location, divisions, material_coverage, arrival_time, notes, packing_list)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(req.user.team_id, name, date, location, divisions || 'All Divisions', material_coverage || 'TBD', arrival_time || '8:00 AM', notes, packing_list).lastInsertRowid;
    const created = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id);
    io.to(`team:${req.user.team_id}`).emit('tournaments:updated');
    res.status(201).json(created);
  });

  router.put('/tournaments/:id', requireRole('coach'), (req, res) => {
    const { name, date, location, divisions, material_coverage, arrival_time, notes = '', packing_list = '' } = req.body;
    db.prepare(`
      UPDATE tournaments SET
        name = ?, date = ?, location = ?, divisions = ?,
        material_coverage = ?, arrival_time = ?, notes = ?, packing_list = ?
      WHERE id = ? AND team_id = ?
    `).run(name, date, location, divisions, material_coverage, arrival_time, notes, packing_list, req.params.id, req.user.team_id);
    const updated = db.prepare('SELECT * FROM tournaments WHERE id = ? AND team_id = ?').get(req.params.id, req.user.team_id);
    io.to(`team:${req.user.team_id}`).emit('tournaments:updated');
    res.json(updated);
  });

  router.delete('/tournaments/:id', requireRole('coach'), (req, res) => {
    db.prepare('DELETE FROM tournaments WHERE id = ? AND team_id = ?').run(req.params.id, req.user.team_id);
    io.to(`team:${req.user.team_id}`).emit('tournaments:updated');
    res.json({ ok: true });
  });

  router.post('/tournaments/sync-ntx-2027', requireRole('coach'), async (req, res) => {
    const result = syncNtxUpci2027ForTeam(db, req.user.team_id, { replaceLegacy: true, updateExisting: true });
    await syncCloudDb();
    io.to(`team:${req.user.team_id}`).emit('tournaments:updated');
    const tournaments = db
      .prepare('SELECT * FROM tournaments WHERE team_id = ? ORDER BY date ASC')
      .all(req.user.team_id);
    res.json({ ...result, tournaments });
  });

  // =========================================================================
  // DIVISION-BASED DAILY ASSIGNMENTS & 80% BY FIRST TOURNAMENT PACING
  // =========================================================================
  function autoCompleteTodayAssignment(quizzerId, verseId, teamId) {
    const todayStr = db.prepare("SELECT date('now') AS d").get().d;
    const res = db.prepare(`
      UPDATE daily_assignments
      SET status = 'completed', completed_at = datetime('now')
      WHERE quizzer_id = ? AND verse_id = ? AND assigned_date = ? AND status = 'pending'
    `).run(quizzerId, verseId, todayStr);
    if (res.changes > 0) {
      io.to(`team:${teamId}`).emit('assignments:updated', { quizzer_id: quizzerId });
    }
  }

  function getDailyPlanPayload(quizzerRow, teamId, requestedDate = null) {
    const todayStr = db.prepare("SELECT date('now') AS d").get().d;
    const dateStr = requestedDate || todayStr;

    const allWithProg = db.prepare(`
      SELECT
        v.id AS verse_id, v.book, v.chapter, v.verse, v.text, v.division_tag,
        COALESCE(p.mastery_level, 1) AS mastery_level,
        COALESCE(p.correct_streak, 0) AS correct_streak,
        COALESCE(p.total_correct, 0) AS total_correct,
        COALESCE(p.total_errors, 0) AS total_errors,
        p.last_quizzed_at
      FROM verses v
      LEFT JOIN quizzer_progress p ON p.verse_id = v.id AND p.quizzer_id = ?
      ORDER BY v.book ASC, v.chapter ASC, v.verse ASC
    `).all(quizzerRow.id);

    let divisionVerses = allWithProg.filter((v) => verseMatchesDivision(v.division_tag, quizzerRow.division));
    if (divisionVerses.length === 0) {
      divisionVerses = allWithProg;
    }

    divisionVerses = divisionVerses.map((v, idx) => ({
      ...v,
      reference: `${v.book} ${v.chapter}:${v.verse}`,
      verse_number: idx + 1
    }));
    const divVerseNumMap = new Map(divisionVerses.map((v) => [Number(v.verse_id), v.verse_number]));

    const allTeamTournaments = db
      .prepare('SELECT * FROM tournaments WHERE team_id = ? ORDER BY date ASC')
      .all(teamId);
    const quizDivLower = String(quizzerRow.division || '').trim().toLowerCase();
    const matchesQuizzerDivision = (t) => {
      const divs = String(t.divisions || '').toLowerCase();
      if (!quizDivLower || !divs || divs.includes('all')) return true;
      return divs.includes(quizDivLower);
    };
    const upcomingTeamTournaments = allTeamTournaments.filter((t) => t.date >= todayStr);
    const firstTournament =
      upcomingTeamTournaments.find(matchesQuizzerDivision) ||
      upcomingTeamTournaments[0] ||
      allTeamTournaments.find(matchesQuizzerDivision) ||
      allTeamTournaments[0] ||
      null;

    const totalDivisionVerses = divisionVerses.length;
    const target80Count = Math.ceil(totalDivisionVerses * 0.8);
    const masteredCount = divisionVerses.filter((v) => v.mastery_level === 4).length;
    const memorizedCount = masteredCount; // Only Level 4 counts toward the 80% tournament readiness goal
    const currentPct = totalDivisionVerses ? Math.round((masteredCount / totalDivisionVerses) * 100) : 0;
    const remainingTo80 = Math.max(0, target80Count - masteredCount);

    let daysUntilTournament = 30;
    if (firstTournament && firstTournament.date) {
      const todayMs = new Date(`${todayStr}T00:00:00Z`).getTime();
      const tourneyMs = new Date(`${firstTournament.date}T00:00:00Z`).getTime();
      const diffDays = Math.ceil((tourneyMs - todayMs) / 86400000);
      daysUntilTournament = Math.max(1, Number.isFinite(diffDays) ? diffDays : 30);
    }

    const recommendedPerDay = remainingTo80 > 0 ? Math.ceil(remainingTo80 / daysUntilTournament) : 0;
    const hit80Goal = remainingTo80 === 0;

    const assignments = db.prepare(`
      SELECT
        a.*,
        v.book, v.chapter, v.verse, v.text, v.division_tag,
        COALESCE(p.mastery_level, 1) AS mastery_level
      FROM daily_assignments a
      JOIN verses v ON v.id = a.verse_id
      LEFT JOIN quizzer_progress p ON p.verse_id = v.id AND p.quizzer_id = a.quizzer_id
      WHERE a.quizzer_id = ? AND a.assigned_date = ?
      ORDER BY CASE a.status WHEN 'pending' THEN 0 ELSE 1 END, v.book ASC, v.chapter ASC, v.verse ASC
    `).all(quizzerRow.id, dateStr).map((a) => ({
      ...a,
      reference: `${a.book} ${a.chapter}:${a.verse}`,
      verse_number: divVerseNumMap.get(Number(a.verse_id)) || null
    }));

    const tasks = db.prepare(`
      SELECT * FROM daily_study_tasks
      WHERE quizzer_id = ? AND assigned_date = ? AND team_id = ?
      ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, id DESC
    `).all(quizzerRow.id, dateStr, teamId).map((t) => {
      let scope = {};
      try {
        scope = JSON.parse(t.scope_json || '{}') || {};
      } catch (_) {
        scope = {};
      }
      return { ...t, scope };
    });

    return {
      quizzer: { id: quizzerRow.id, name: quizzerRow.name, division: quizzerRow.division },
      date: dateStr,
      firstTournament,
      pacing: {
        totalDivisionVerses,
        target80Count,
        memorizedCount,
        masteredCount,
        currentPct,
        remainingTo80,
        daysUntilTournament,
        recommendedPerDay,
        hit80Goal,
        hasTournament: Boolean(firstTournament)
      },
      assignments,
      tasks,
      divisionVerses
    };
  }

  function authorizeQuizzerAccess(req, res, quizzerId, requireManager = false) {
    const qRow = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'quizzer'").get(quizzerId);
    if (!qRow || qRow.team_id !== req.user.team_id) {
      res.status(403).json({ error: 'Quizzer not found on your team.' });
      return null;
    }
    if (requireManager && !['parent', 'coach'].includes(req.user.role)) {
      res.status(403).json({ error: 'Only parents or coaches can assign daily verses.' });
      return null;
    }
    if (req.user.role === 'quizzer' && qRow.id !== req.user.id) {
      res.status(403).json({ error: 'Cannot access another quizzer\'s daily plan.' });
      return null;
    }
    if (req.user.role === 'parent' && !isParentLinkedTo(req.user.id, qRow.id)) {
      res.status(403).json({ error: 'You are not linked to this quizzer.' });
      return null;
    }
    return qRow;
  }

  /**
   * Inserts daily_assignments rows in batches of 50 to avoid per-row Hrana round-trips.
   */
  function insertDailyAssignmentsBatched(rows, ignoreDuplicates = false) {
    if (!rows.length) return;
    const CHUNK_SIZE = 50;
    const verb = ignoreDuplicates ? 'INSERT OR IGNORE' : 'INSERT';
    for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
      const chunk = rows.slice(i, i + CHUNK_SIZE);
      const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
      const params = [];
      for (const r of chunk) {
        params.push(
          r.team_id,
          r.quizzer_id,
          r.verse_id,
          r.assigned_date,
          r.assigned_by_id,
          r.assigned_by_name,
          r.status,
          r.notes,
          r.completed_at
        );
      }
      db.prepare(`
        ${verb} INTO daily_assignments
          (team_id, quizzer_id, verse_id, assigned_date, assigned_by_id, assigned_by_name, status, notes, completed_at)
        VALUES ${placeholders}
      `).run(...params);
    }
  }

  router.get('/daily-assignments/:quizzerId', (req, res) => {
    const qRow = authorizeQuizzerAccess(req, res, Number(req.params.quizzerId), false);
    if (!qRow) return;
    const dateStr = req.query.date ? String(req.query.date) : null;
    res.json(getDailyPlanPayload(qRow, req.user.team_id, dateStr));
  });

  router.put('/daily-assignments/:quizzerId', requireRole('parent', 'coach'), (req, res) => {
    const qRow = authorizeQuizzerAccess(req, res, Number(req.params.quizzerId), true);
    if (!qRow) return;

    const { verse_ids = [], date = null, notes = '' } = req.body || {};
    const todayStr = db.prepare("SELECT date('now') AS d").get().d;
    const dateStr = date || todayStr;
    const cleanIds = [...new Set((Array.isArray(verse_ids) ? verse_ids : []).map(Number).filter(Boolean))];

    const tx = db.transaction(() => {
      const existing = db.prepare(
        'SELECT verse_id, status, completed_at FROM daily_assignments WHERE quizzer_id = ? AND assigned_date = ?'
      ).all(qRow.id, dateStr);
      const statusMap = new Map(existing.map((r) => [r.verse_id, r]));

      db.prepare('DELETE FROM daily_assignments WHERE quizzer_id = ? AND assigned_date = ?').run(qRow.id, dateStr);
      const trimmedNotes = String(notes || '').trim();
      const rowsToInsert = cleanIds.map((vid) => {
        const prev = statusMap.get(vid);
        return {
          team_id: req.user.team_id,
          quizzer_id: qRow.id,
          verse_id: vid,
          assigned_date: dateStr,
          assigned_by_id: req.user.id,
          assigned_by_name: req.user.name,
          status: prev ? prev.status : 'pending',
          notes: trimmedNotes,
          completed_at: prev ? prev.completed_at : null
        };
      });
      insertDailyAssignmentsBatched(rowsToInsert, false);
    });
    tx();

    io.to(`team:${req.user.team_id}`).emit('assignments:updated', { quizzer_id: qRow.id });
    res.json(getDailyPlanPayload(qRow, req.user.team_id, dateStr));
  });

  router.post('/daily-assignments/:quizzerId/auto-pick', requireRole('parent', 'coach'), (req, res) => {
    const qRow = authorizeQuizzerAccess(req, res, Number(req.params.quizzerId), true);
    if (!qRow) return;

    const { count, date = null, notes = 'Auto-picked for 80% tournament pace' } = req.body || {};
    const payload = getDailyPlanPayload(qRow, req.user.team_id, date);
    const pickCount = Math.max(1, Number(count) || payload.pacing.recommendedPerDay || 1);

    const alreadyAssigned = new Set(payload.assignments.map((a) => a.verse_id));
    const candidates = payload.divisionVerses
      .filter((v) => v.mastery_level < 4 && !alreadyAssigned.has(v.verse_id))
      .sort((a, b) => a.mastery_level - b.mastery_level || a.chapter - b.chapter || a.verse - b.verse);

    const selected = candidates.slice(0, pickCount);
    const rowsToInsert = selected.map((v) => ({
      team_id: req.user.team_id,
      quizzer_id: qRow.id,
      verse_id: v.verse_id,
      assigned_date: payload.date,
      assigned_by_id: req.user.id,
      assigned_by_name: req.user.name,
      status: 'pending',
      notes,
      completed_at: null
    }));
    const tx = db.transaction(() => {
      insertDailyAssignmentsBatched(rowsToInsert, true);
    });
    tx();

    io.to(`team:${req.user.team_id}`).emit('assignments:updated', { quizzer_id: qRow.id });
    res.json(getDailyPlanPayload(qRow, req.user.team_id, payload.date));
  });

  router.patch('/daily-assignments/item/:id', async (req, res) => {
    const item = db.prepare('SELECT * FROM daily_assignments WHERE id = ?').get(req.params.id);
    if (!item || item.team_id !== req.user.team_id) {
      return res.status(404).json({ error: 'Assignment not found' });
    }
    const qRow = authorizeQuizzerAccess(req, res, item.quizzer_id, false);
    if (!qRow) return;

    const rawLevel = req.body?.mastery_level;
    const beginnerLocked = isBeginnerQuizzerUser(req.user);
    const hasExplicitLevel = !beginnerLocked && rawLevel !== undefined && rawLevel !== null && rawLevel !== '' && Number(rawLevel) >= 1 && Number(rawLevel) <= 4;
    const chosenLevel = hasExplicitLevel ? Math.max(1, Math.min(4, Number(rawLevel))) : null;
    const requestedStatus = req.body?.status;

    const nextStatus =
      requestedStatus === 'pending' || requestedStatus === 'completed'
        ? requestedStatus
        : hasExplicitLevel
        ? 'completed'
        : item.status === 'completed'
        ? 'pending'
        : 'completed';

    db.prepare(`
      UPDATE daily_assignments
      SET status = ?, completed_at = CASE WHEN ? = 'completed' THEN datetime('now') ELSE NULL END
      WHERE id = ?
    `).run(nextStatus, nextStatus, item.id);

    let appliedLevel = null;
    if (nextStatus === 'completed') {
      const prog = db.prepare('SELECT * FROM quizzer_progress WHERE quizzer_id = ? AND verse_id = ?').get(item.quizzer_id, item.verse_id);
      const curLvl = prog ? prog.mastery_level : 1;
      const curCorrect = prog ? Number(prog.total_correct) || 0 : 0;
      const curStreak = prog ? Number(prog.correct_streak) || 0 : 0;

      if (hasExplicitLevel) {
        appliedLevel = chosenLevel;
        const nextCorrect = chosenLevel >= 2 ? curCorrect + 1 : curCorrect;
        const nextStreak = chosenLevel >= 3 ? curStreak + 1 : 0;
        db.prepare(`
          INSERT INTO quizzer_progress (quizzer_id, verse_id, mastery_level, correct_streak, total_correct, last_quizzed_at, updated_at)
          VALUES (?, ?, ?, ?, ?, datetime('now'), datetime('now'))
          ON CONFLICT(quizzer_id, verse_id) DO UPDATE SET
            mastery_level = excluded.mastery_level,
            correct_streak = excluded.correct_streak,
            total_correct = excluded.total_correct,
            last_quizzed_at = datetime('now'),
            updated_at = datetime('now')
        `).run(item.quizzer_id, item.verse_id, appliedLevel, nextStreak, nextCorrect);
      } else {
        appliedLevel = curLvl;
        db.prepare(`
          INSERT INTO quizzer_progress (quizzer_id, verse_id, mastery_level, total_correct, last_quizzed_at, updated_at)
          VALUES (?, ?, ?, 1, datetime('now'), datetime('now'))
          ON CONFLICT(quizzer_id, verse_id) DO UPDATE SET
            last_quizzed_at = datetime('now'),
            updated_at = datetime('now')
        `).run(item.quizzer_id, item.verse_id, appliedLevel);
      }
      io.to(`team:${req.user.team_id}`).emit('progress:updated', { quizzer_id: item.quizzer_id, verse_id: item.verse_id, newLevel: appliedLevel });
      const vRow = db.prepare('SELECT book, chapter, verse FROM verses WHERE id = ?').get(item.verse_id);
      const vRef = vRow ? `${vRow.book} ${vRow.chapter}:${vRow.verse}` : `Verse #${item.verse_id}`;
      logActivity(
        req.user.team_id,
        item.quizzer_id,
        req.user,
        'assignment',
        `Completed daily verse ${vRef}`,
        hasExplicitLevel ? `Recorded as L${appliedLevel}` : `Stays at L${appliedLevel}`,
        { source_ref: `daily_assign:${item.id}`, verse_id: item.verse_id, mastery_level: appliedLevel }
      );
    }

    await syncCloudDb();
    io.to(`team:${req.user.team_id}`).emit('assignments:updated', { quizzer_id: item.quizzer_id });
    res.json({ ok: true, status: nextStatus, mastery_level: appliedLevel });
  });

  router.delete('/daily-assignments/item/:id', requireRole('parent', 'coach'), (req, res) => {
    const item = db.prepare('SELECT * FROM daily_assignments WHERE id = ?').get(req.params.id);
    if (!item || item.team_id !== req.user.team_id) {
      return res.status(404).json({ error: 'Assignment not found' });
    }
    const qRow = authorizeQuizzerAccess(req, res, item.quizzer_id, true);
    if (!qRow) return;

    db.prepare('DELETE FROM daily_assignments WHERE id = ?').run(item.id);
    io.to(`team:${req.user.team_id}`).emit('assignments:updated', { quizzer_id: item.quizzer_id });
    res.json({ ok: true });
  });

  // Assigned Chapters & Review Games (Parent / Coach)
  router.post('/daily-tasks/:quizzerId', requireRole('parent', 'coach'), async (req, res) => {
    const qRow = authorizeQuizzerAccess(req, res, Number(req.params.quizzerId), true);
    if (!qRow) return;

    const {
      task_type,
      chapter = null,
      book = '',
      game_type = null,
      scope = {},
      title = '',
      notes = '',
      date = null
    } = req.body || {};

    if (!['chapter', 'game'].includes(task_type)) {
      return res.status(400).json({ error: 'task_type must be "chapter" or "game".' });
    }

    const todayStr = db.prepare("SELECT date('now') AS d").get().d;
    const dateStr = date || todayStr;
    let cleanChapter = null;
    let cleanGameType = null;
    let finalTitle = String(title || '').trim();
    const cleanScope = {
      scope: typeof scope?.scope === 'string' ? scope.scope : 'all',
      chapters: Array.isArray(scope?.chapters)
        ? [...new Set(scope.chapters.map(Number).filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b)
        : [],
      levels: Array.isArray(scope?.levels)
        ? [...new Set(scope.levels.map(Number).filter((n) => n >= 1 && n <= 4))].sort((a, b) => a - b)
        : [],
      book: String(scope?.book || book || '').trim(),
      tournament_id:
        Number.isInteger(Number(scope?.tournament_id)) && Number(scope?.tournament_id) > 0
          ? Number(scope.tournament_id)
          : null,
      tournament_name: String(scope?.tournament_name || '').trim()
    };

    if (task_type === 'chapter') {
      cleanChapter = Number(chapter);
      if (!Number.isInteger(cleanChapter) || cleanChapter <= 0) {
        return res.status(400).json({ error: 'A valid positive chapter number is required.' });
      }
      cleanScope.chapter = cleanChapter;
      if (!cleanScope.chapters.includes(cleanChapter)) {
        cleanScope.chapters = [cleanChapter];
      }
      if (!finalTitle) {
        finalTitle = `Study ${cleanScope.book ? `${cleanScope.book} ` : ''}Chapter ${cleanChapter}`;
      }
    } else {
      cleanGameType = String(game_type || '');
      if (!VALID_GAME_TYPES.includes(cleanGameType)) {
        return res.status(400).json({ error: 'Invalid game_type for assigned game.' });
      }
      if (!finalTitle) {
        const parts = [];
        if (cleanScope.scope === 'review') parts.push('Need to Review');
        if (cleanScope.scope === 'tournament') {
          parts.push(cleanScope.tournament_name || 'Tournament Material');
        }
        if (cleanScope.chapters.length === 1) parts.push(`Ch. ${cleanScope.chapters[0]}`);
        else if (cleanScope.chapters.length > 1) parts.push(`Ch. ${cleanScope.chapters.join(', ')}`);
        if (cleanScope.levels.length > 0) parts.push(cleanScope.levels.map((l) => `L${l}`).join('/'));
        const label = GAME_TYPE_LABELS[cleanGameType] || cleanGameType;
        finalTitle = parts.length > 0 ? `Play ${label} (${parts.join(' • ')})` : `Play ${label}`;
      }
    }

    db.prepare(`
      INSERT INTO daily_study_tasks (
        team_id, quizzer_id, assigned_date, task_type, title, chapter, game_type,
        scope_json, notes, assigned_by_id, assigned_by_name, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
    `).run(
      req.user.team_id,
      qRow.id,
      dateStr,
      task_type,
      finalTitle,
      cleanChapter,
      cleanGameType,
      JSON.stringify(cleanScope),
      String(notes || '').trim(),
      req.user.id,
      req.user.name
    );

    await syncCloudDb();
    io.to(`team:${req.user.team_id}`).emit('assignments:updated', { quizzer_id: qRow.id });
    res.status(201).json(getDailyPlanPayload(qRow, req.user.team_id, dateStr));
  });

  router.patch('/daily-tasks/item/:id', async (req, res) => {
    const task = db.prepare('SELECT * FROM daily_study_tasks WHERE id = ?').get(req.params.id);
    if (!task || task.team_id !== req.user.team_id) {
      return res.status(404).json({ error: 'Task not found' });
    }
    const qRow = authorizeQuizzerAccess(req, res, task.quizzer_id, false);
    if (!qRow) return;

    const reqStatus = req.body?.status;
    const nextStatus =
      reqStatus === 'pending' || reqStatus === 'completed'
        ? reqStatus
        : task.status === 'completed'
        ? 'pending'
        : 'completed';

    db.prepare(`
      UPDATE daily_study_tasks
      SET status = ?, completed_at = CASE WHEN ? = 'completed' THEN datetime('now') ELSE NULL END
      WHERE id = ?
    `).run(nextStatus, nextStatus, task.id);

    if (nextStatus === 'completed') {
      logActivity(
        req.user.team_id,
        task.quizzer_id,
        req.user,
        'assignment',
        `Completed ${task.title}`,
        task.task_type === 'chapter' ? 'Chapter study assignment' : 'Assigned review game',
        { source_ref: `daily_task:${task.id}`, task_type: task.task_type, chapter: task.chapter, game_type: task.game_type }
      );
    }

    await syncCloudDb();
    io.to(`team:${req.user.team_id}`).emit('assignments:updated', { quizzer_id: task.quizzer_id });

    const updated = db.prepare('SELECT * FROM daily_study_tasks WHERE id = ?').get(task.id);
    let scope = {};
    try {
      scope = JSON.parse(updated.scope_json || '{}') || {};
    } catch (_) {}
    res.json({ ok: true, task: { ...updated, scope } });
  });

  router.delete('/daily-tasks/item/:id', requireRole('parent', 'coach'), async (req, res) => {
    const task = db.prepare('SELECT * FROM daily_study_tasks WHERE id = ?').get(req.params.id);
    if (!task || task.team_id !== req.user.team_id) {
      return res.status(404).json({ error: 'Task not found' });
    }
    const qRow = authorizeQuizzerAccess(req, res, task.quizzer_id, true);
    if (!qRow) return;

    db.prepare('DELETE FROM daily_study_tasks WHERE id = ?').run(task.id);
    await syncCloudDb();
    io.to(`team:${req.user.team_id}`).emit('assignments:updated', { quizzer_id: task.quizzer_id });
    res.json({ ok: true });
  });

  // =========================================================================
  // PARENT & COACH ACTIVITY / REVIEW HISTORY
  // =========================================================================
  router.get('/history', requireRole('parent', 'coach'), (req, res) => {
    const requestedQuizzerId = req.query.quizzerId ? Number(req.query.quizzerId) : null;
    const requestedDivision = req.query.division ? String(req.query.division).trim() : '';
    const daysParam = String(req.query.days || '30').trim().toLowerCase();
    const categoryParam = String(req.query.category || 'all').trim().toLowerCase();

    let accessibleQuizzers = [];
    if (req.user.role === 'coach') {
      accessibleQuizzers = db.prepare(
        "SELECT id, name, division, avatar_color FROM users WHERE team_id = ? AND role = 'quizzer' ORDER BY name ASC"
      ).all(req.user.team_id);
    } else {
      accessibleQuizzers = db.prepare(`
        SELECT q.id, q.name, q.division, q.avatar_color
        FROM parent_quizzer_links l
        JOIN users q ON q.id = l.quizzer_id
        WHERE l.parent_id = ? AND q.team_id = ? AND q.role = 'quizzer'
        ORDER BY q.name ASC
      `).all(req.user.id, req.user.team_id);
      if (accessibleQuizzers.length === 0 && req.user.linked_quizzer_id) {
        const leg = db.prepare(
          "SELECT id, name, division, avatar_color FROM users WHERE id = ? AND team_id = ? AND role = 'quizzer'"
        ).get(req.user.linked_quizzer_id, req.user.team_id);
        if (leg) accessibleQuizzers = [leg];
      }
    }

    if (requestedQuizzerId) {
      const allowed = accessibleQuizzers.some((q) => q.id === requestedQuizzerId);
      if (!allowed) {
        return res.status(403).json({ error: 'You do not have access to this quizzer\'s history.' });
      }
    }

    let targetQuizzers = accessibleQuizzers;
    if (requestedQuizzerId) {
      targetQuizzers = targetQuizzers.filter((q) => q.id === requestedQuizzerId);
    } else if (req.user.role === 'coach' && requestedDivision && requestedDivision !== 'All') {
      targetQuizzers = targetQuizzers.filter((q) => q.division === requestedDivision);
    }

    if (targetQuizzers.length === 0) {
      return res.json({
        quizzers: accessibleQuizzers,
        summary: {
          versesReviewedCount: 0,
          reviewedTodayCount: 0,
          gamesPlayedCount: 0,
          climbStopsCount: 0,
          quotingSessionsCount: 0,
          assignmentsCompletedCount: 0
        },
        timeline: [],
        reviewedVerses: []
      });
    }

    const qIds = targetQuizzers.map((q) => q.id);
    const qMap = new Map(targetQuizzers.map((q) => [q.id, q]));
    const inPlaceholders = qIds.map(() => '?').join(',');

    const parsedDays = daysParam === 'all' ? null : Math.max(1, Number(daysParam) || 30);
    const cutoffClause = (col) => (parsedDays ? `AND datetime(${col}) >= datetime('now', '-${parsedDays} days')` : '');

    // 1. Direct activity_log entries
    const verseRefMap = new Map(
      db.prepare('SELECT id, book, chapter, verse FROM verses').all()
        .map((v) => [Number(v.id), `${v.book} ${v.chapter}:${v.verse}`])
    );

    const activityRows = db.prepare(`
      SELECT * FROM activity_log
      WHERE team_id = ? AND quizzer_id IN (${inPlaceholders}) ${cutoffClause('created_at')}
      ORDER BY datetime(created_at) DESC, id DESC
      LIMIT 250
    `).all(req.user.team_id, ...qIds);

    const seenRefs = new Set();
    const loggedClimbStops = new Set();
    const loggedSessionIds = new Set();
    const timeline = [];

    for (const row of activityRows) {
      let meta = {};
      try {
        meta = JSON.parse(row.meta_json || '{}') || {};
      } catch (_) {}
      if (meta.source_ref) seenRefs.add(String(meta.source_ref));
      if (meta.stop_key) loggedClimbStops.add(`${row.quizzer_id}:${meta.stop_key}`);
      if (meta.session_id) loggedSessionIds.add(Number(meta.session_id));

      const qObj = qMap.get(row.quizzer_id);
      const displayTitle =
        meta.stop_key && /\((v-\d+|boss-\d+-\d+)\)/i.test(String(row.title || ''))
          ? formatClimbStopTitle(meta.stop_key, verseRefMap)
          : row.title;
      timeline.push({
        id: `act-${row.id}`,
        quizzer_id: row.quizzer_id,
        quizzer_name: qObj?.name || 'Quizzer',
        quizzer_division: qObj?.division || '',
        actor_name: row.actor_name || qObj?.name || '',
        actor_role: row.actor_role || '',
        category: row.category,
        title: displayTitle,
        details: row.details || '',
        meta,
        created_at: row.created_at
      });
    }

    // 2. Backfill older historical rows not yet in activity_log
    const gameRows = db.prepare(`
      SELECT * FROM game_scores
      WHERE user_id IN (${inPlaceholders}) ${cutoffClause('played_at')}
      ORDER BY datetime(played_at) DESC, id DESC
      LIMIT 150
    `).all(...qIds);
    for (const g of gameRows) {
      const refKey = `game_score:${g.id}`;
      if (seenRefs.has(refKey)) continue;
      const qObj = qMap.get(g.user_id);
      timeline.push({
        id: `gs-${g.id}`,
        quizzer_id: g.user_id,
        quizzer_name: qObj?.name || 'Quizzer',
        quizzer_division: qObj?.division || '',
        actor_name: qObj?.name || '',
        actor_role: 'quizzer',
        category: 'game',
        title: `Played ${GAME_TYPE_LABELS[g.game_type] || g.game_type}`,
        details: `${g.score} pts • ${g.accuracy_pct}% accuracy • ${g.verses_completed} verses`,
        meta: { game_type: g.game_type, score: g.score, accuracy_pct: g.accuracy_pct, verses_completed: g.verses_completed },
        created_at: g.played_at
      });
    }

    const climbRows = db.prepare(`
      SELECT * FROM verse_climb_progress
      WHERE user_id IN (${inPlaceholders}) AND stars > 0 ${cutoffClause('updated_at')}
      ORDER BY datetime(updated_at) DESC
      LIMIT 100
    `).all(...qIds);
    for (const c of climbRows) {
      if (loggedClimbStops.has(`${c.user_id}:${c.stop_key}`)) continue;
      const qObj = qMap.get(c.user_id);
      timeline.push({
        id: `vc-${c.user_id}-${c.stop_key}`,
        quizzer_id: c.user_id,
        quizzer_name: qObj?.name || 'Quizzer',
        quizzer_division: qObj?.division || '',
        actor_name: qObj?.name || '',
        actor_role: 'quizzer',
        category: 'game',
        title: formatClimbStopTitle(c.stop_key, verseRefMap),
        details: `${c.stars}★ • ${c.best_score} pts`,
        meta: { stop_key: c.stop_key, stars: c.stars, score: c.best_score },
        created_at: c.updated_at
      });
    }

    const sessionRows = db.prepare(`
      SELECT id, quizzer_id, material_scope, current_index, verse_queue_json, mode, status, updated_at, updated_by_name
      FROM quoting_sessions
      WHERE team_id = ? AND quizzer_id IN (${inPlaceholders}) ${cutoffClause('updated_at')}
      ORDER BY datetime(updated_at) DESC, id DESC
      LIMIT 100
    `).all(req.user.team_id, ...qIds);
    for (const s of sessionRows) {
      if (loggedSessionIds.has(Number(s.id))) continue;
      let totalInQueue = 0;
      try {
        const arr = JSON.parse(s.verse_queue_json || '[]');
        totalInQueue = Array.isArray(arr) ? arr.length : 0;
      } catch (_) {}
      const qObj = qMap.get(s.quizzer_id);
      const statusLabel = s.status === 'completed' ? 'Completed' : s.status === 'paused' ? 'Paused' : 'Updated';
      timeline.push({
        id: `qs-${s.id}`,
        quizzer_id: s.quizzer_id,
        quizzer_name: qObj?.name || 'Quizzer',
        quizzer_division: qObj?.division || '',
        actor_name: s.updated_by_name || '',
        actor_role: '',
        category: 'quoting',
        title: `${statusLabel} quoting session: ${s.material_scope}`,
        details: totalInQueue ? `Verse ${Math.min(s.current_index + 1, totalInQueue)} of ${totalInQueue}` : '',
        meta: { session_id: s.id, status: s.status, mode: s.mode },
        created_at: s.updated_at
      });
    }

    const doneAssignRows = db.prepare(`
      SELECT a.id, a.quizzer_id, a.verse_id, a.completed_at, v.book, v.chapter, v.verse, COALESCE(p.mastery_level, 1) AS mastery_level
      FROM daily_assignments a
      JOIN verses v ON v.id = a.verse_id
      LEFT JOIN quizzer_progress p ON p.quizzer_id = a.quizzer_id AND p.verse_id = a.verse_id
      WHERE a.team_id = ? AND a.quizzer_id IN (${inPlaceholders}) AND a.status = 'completed' AND a.completed_at IS NOT NULL
        ${cutoffClause('a.completed_at')}
      ORDER BY datetime(a.completed_at) DESC
      LIMIT 100
    `).all(req.user.team_id, ...qIds);
    for (const a of doneAssignRows) {
      const refKey = `daily_assign:${a.id}`;
      if (seenRefs.has(refKey)) continue;
      const qObj = qMap.get(a.quizzer_id);
      timeline.push({
        id: `da-${a.id}`,
        quizzer_id: a.quizzer_id,
        quizzer_name: qObj?.name || 'Quizzer',
        quizzer_division: qObj?.division || '',
        actor_name: '',
        actor_role: '',
        category: 'assignment',
        title: `Completed daily verse ${a.book} ${a.chapter}:${a.verse}`,
        details: `Currently L${a.mastery_level}`,
        meta: { verse_id: a.verse_id, mastery_level: a.mastery_level },
        created_at: a.completed_at
      });
    }

    const doneTaskRows = db.prepare(`
      SELECT id, quizzer_id, task_type, title, chapter, game_type, completed_at
      FROM daily_study_tasks
      WHERE team_id = ? AND quizzer_id IN (${inPlaceholders}) AND status = 'completed' AND completed_at IS NOT NULL
        ${cutoffClause('completed_at')}
      ORDER BY datetime(completed_at) DESC
      LIMIT 100
    `).all(req.user.team_id, ...qIds);
    for (const t of doneTaskRows) {
      const refKey = `daily_task:${t.id}`;
      if (seenRefs.has(refKey)) continue;
      const qObj = qMap.get(t.quizzer_id);
      timeline.push({
        id: `dt-${t.id}`,
        quizzer_id: t.quizzer_id,
        quizzer_name: qObj?.name || 'Quizzer',
        quizzer_division: qObj?.division || '',
        actor_name: '',
        actor_role: '',
        category: 'assignment',
        title: `Completed ${t.title}`,
        details: t.task_type === 'chapter' ? 'Chapter study assignment' : 'Assigned review game',
        meta: { task_type: t.task_type, chapter: t.chapter, game_type: t.game_type },
        created_at: t.completed_at
      });
    }

    // Sort merged timeline newest-first
    const toMs = (s) => {
      if (!s) return 0;
      const str = String(s).includes('T') ? String(s) : `${String(s).replace(' ', 'T')}Z`;
      const ms = new Date(str).getTime();
      return Number.isNaN(ms) ? 0 : ms;
    };
    timeline.sort((a, b) => toMs(b.created_at) - toMs(a.created_at));

    // 3. Reviewed verses list
    const reviewedVerses = db.prepare(`
      SELECT
        p.quizzer_id, u.name AS quizzer_name, u.division AS quizzer_division,
        p.verse_id, v.book, v.chapter, v.verse, v.text,
        p.mastery_level, p.correct_streak, p.total_correct, p.total_errors, p.last_quizzed_at
      FROM quizzer_progress p
      JOIN verses v ON v.id = p.verse_id
      JOIN users u ON u.id = p.quizzer_id
      WHERE p.quizzer_id IN (${inPlaceholders}) AND p.last_quizzed_at IS NOT NULL
        ${cutoffClause('p.last_quizzed_at')}
      ORDER BY datetime(p.last_quizzed_at) DESC
      LIMIT 250
    `).all(...qIds).map((r) => ({
      ...r,
      reference: `${r.book} ${r.chapter}:${r.verse}`,
      verse_number: getVerseNumberMapForDivision(r.quizzer_division || 'All').get(Number(r.verse_id)) || null
    }));

    const reviewedTodayCount = db.prepare(`
      SELECT COUNT(*) AS c FROM quizzer_progress
      WHERE quizzer_id IN (${inPlaceholders}) AND date(last_quizzed_at) = date('now')
    `).get(...qIds).c;

    const gamesPlayedCount = gameRows.length;
    const climbStopsCount = climbRows.length;
    const quotingSessionsCount = sessionRows.length;
    const assignmentsCompletedCount = doneAssignRows.length + doneTaskRows.length;

    const filteredTimeline =
      categoryParam && categoryParam !== 'all'
        ? timeline.filter((item) => item.category === categoryParam)
        : timeline;

    res.json({
      quizzers: accessibleQuizzers,
      summary: {
        versesReviewedCount: reviewedVerses.length,
        reviewedTodayCount,
        gamesPlayedCount,
        climbStopsCount,
        quotingSessionsCount,
        assignmentsCompletedCount
      },
      timeline: filteredTimeline.slice(0, 200),
      reviewedVerses
    });
  });

  // =========================================================================
  // NOTIFICATIONS BELL
  // =========================================================================
  router.get('/notifications/:userId', (req, res) => {
    const targetId = Number(req.params.userId);
    if (req.user.role !== 'coach' && targetId !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const rows = db.prepare(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30'
    ).all(targetId);
    res.json(rows);
  });

  router.post('/notifications/:userId/read', (req, res) => {
    const targetId = Number(req.params.userId);
    if (req.user.role !== 'coach' && targetId !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const { notificationId } = req.body || {};
    if (notificationId) {
      db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(notificationId, targetId);
    } else {
      db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(targetId);
    }
    res.json({ ok: true });
  });

  // =========================================================================
  // QUESTION SETS & QUIZZES (PDF, DOC, DOCX, RTF + Manual Paste)
  // =========================================================================
  const QUESTION_SET_MIME_BY_FORMAT = {
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    rtf: 'application/rtf',
    manual: 'text/plain; charset=utf-8'
  };

  function detectQuestionSetFormat(filename, mimeType) {
    const ext = path.extname(String(filename || '')).toLowerCase();
    if (ext === '.pdf') return 'pdf';
    if (ext === '.docx') return 'docx';
    if (ext === '.doc') return 'doc';
    if (ext === '.rtf') return 'rtf';
    const mime = String(mimeType || '').toLowerCase();
    if (mime === 'application/pdf') return 'pdf';
    if (mime.includes('wordprocessingml')) return 'docx';
    if (mime === 'application/msword') return 'doc';
    if (mime.includes('rtf')) return 'rtf';
    return null;
  }

  function sanitizeQuestionsArray(rawList) {
    if (!Array.isArray(rawList)) return [];
    return rawList
      .slice(0, 500)
      .map((q, idx) => {
        const question = String(q?.question || '').trim();
        if (!question) return null;
        const pts = Number(q?.points);
        return {
          id: String(q?.id || `q-${idx + 1}`),
          number: Number(q?.number) || idx + 1,
          type: String(q?.type || 'Question').trim() || 'Question',
          points: [10, 20, 30].includes(pts) ? pts : null,
          question,
          answer: String(q?.answer || '').trim(),
          reference: String(q?.reference || '').trim()
        };
      })
      .filter(Boolean);
  }

  router.get('/question-sets', (req, res) => {
    const { division, category } = req.query;
    const rows = db.prepare(`
      SELECT
        id, team_id, title, category, division, notes,
        filename, format, mime_type, size_bytes, question_count,
        uploaded_by_id, uploaded_by_name, created_at, updated_at
      FROM question_sets
      WHERE team_id = ?
      ORDER BY created_at DESC, id DESC
    `).all(req.user.team_id);

    const filtered = rows.filter((r) => {
      if (division && division !== 'All' && r.division !== 'All' && r.division.toLowerCase() !== String(division).toLowerCase()) {
        return false;
      }
      if (category && category !== 'All' && r.category.toLowerCase() !== String(category).toLowerCase()) {
        return false;
      }
      return true;
    });

    res.json(filtered);
  });

  router.get('/question-sets/:id', (req, res) => {
    const row = db.prepare(`
      SELECT
        id, team_id, title, category, division, notes,
        filename, format, mime_type, size_bytes, extracted_text,
        questions_json, question_count, uploaded_by_id, uploaded_by_name,
        created_at, updated_at
      FROM question_sets
      WHERE id = ? AND team_id = ?
    `).get(req.params.id, req.user.team_id);

    if (!row) return res.status(404).json({ error: 'Question set not found.' });

    let questions = [];
    try {
      questions = JSON.parse(row.questions_json || '[]');
    } catch (_) {}

    res.json({
      id: row.id,
      team_id: row.team_id,
      title: row.title,
      category: row.category,
      division: row.division,
      notes: row.notes,
      filename: row.filename,
      format: row.format,
      mime_type: row.mime_type,
      size_bytes: row.size_bytes,
      extracted_text: row.extracted_text || '',
      questions,
      question_count: row.question_count,
      uploaded_by_id: row.uploaded_by_id,
      uploaded_by_name: row.uploaded_by_name,
      created_at: row.created_at,
      updated_at: row.updated_at
    });
  });

  router.get('/question-sets/:id/download', (req, res) => {
    const row = db.prepare('SELECT * FROM question_sets WHERE id = ? AND team_id = ?')
      .get(req.params.id, req.user.team_id);
    if (!row) return res.status(404).json({ error: 'Question set not found.' });

    const inline = req.query.inline === '1' || req.query.inline === 'true';
    const safeFilename = String(row.filename || `question_set.${row.format === 'manual' ? 'txt' : row.format}`)
      .replace(/["\\/\r\n]/g, '_');

    let buf;
    if (row.content_base64) {
      buf = Buffer.from(row.content_base64, 'base64');
    } else {
      buf = Buffer.from(row.extracted_text || '', 'utf8');
    }

    res.setHeader('Content-Type', row.mime_type || QUESTION_SET_MIME_BY_FORMAT[row.format] || 'application/octet-stream');
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${safeFilename}"`);
    res.send(buf);
  });

  router.post('/question-sets', requireRole('coach', 'parent'), async (req, res) => {
    const {
      title,
      category = 'Question Set',
      division = 'All',
      notes = '',
      filename = '',
      mime_type = '',
      content_base64 = '',
      manual_text = '',
      questions: rawQuestions = null
    } = req.body || {};

    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) {
      return res.status(400).json({ error: 'Title is required.' });
    }

    const hasFile = Boolean(content_base64 && String(content_base64).trim());
    let format = 'manual';
    let finalFilename = filename ? String(filename).trim() : `${cleanTitle.replace(/[^a-zA-Z0-9_-]+/g, '_')}.txt`;
    let finalMime = 'text/plain; charset=utf-8';
    let rawBase64 = '';
    let sizeBytes = 0;
    let extractedText = '';
    let parsedQuestions = [];
    let parseWarning = null;

    if (hasFile) {
      format = detectQuestionSetFormat(filename, mime_type);
      if (!format || !['pdf', 'doc', 'docx', 'rtf'].includes(format)) {
        return res.status(400).json({ error: 'Unsupported file type. Upload a .pdf, .doc, .docx, or .rtf file.' });
      }
      const rawData = String(content_base64);
      rawBase64 = rawData.includes(',') ? rawData.slice(rawData.indexOf(',') + 1) : rawData;
      const buffer = Buffer.from(rawBase64, 'base64');
      sizeBytes = buffer.length;
      if (sizeBytes === 0) {
        return res.status(400).json({ error: 'Uploaded file is empty.' });
      }
      if (sizeBytes > 12 * 1024 * 1024) {
        return res.status(400).json({ error: 'File exceeds the 12 MB upload limit.' });
      }

      finalMime = QUESTION_SET_MIME_BY_FORMAT[format];
      const extracted = await extractQuestionSetFromBuffer(buffer, format);
      extractedText = extracted.extractedText || '';
      parsedQuestions = extracted.questions || [];
      parseWarning = extracted.warning || null;
    } else {
      const cleanManual = String(manual_text || '').trim();
      if (Array.isArray(rawQuestions) && rawQuestions.length > 0) {
        parsedQuestions = sanitizeQuestionsArray(rawQuestions);
        extractedText = cleanManual || parsedQuestions
          .map((q) => `${q.number}. ${q.question}${q.answer ? `\nA: ${q.answer}` : ''}`)
          .join('\n\n');
      } else if (cleanManual) {
        extractedText = cleanManual.slice(0, 150000);
        parsedQuestions = parseQuestionsFromText(extractedText);
      } else {
        return res.status(400).json({ error: 'Upload a PDF, DOC, DOCX, or RTF file — or paste questions manually.' });
      }
      sizeBytes = Buffer.byteLength(extractedText, 'utf8');
    }

    const cleanCategory = String(category || 'Question Set').trim();
    const cleanDivision = String(division || 'All').trim();
    const cleanNotes = String(notes || '').trim();

    const id = db.prepare(`
      INSERT INTO question_sets (
        team_id, title, category, division, notes,
        filename, format, mime_type, size_bytes, content_base64,
        extracted_text, questions_json, question_count,
        uploaded_by_id, uploaded_by_name
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      req.user.team_id,
      cleanTitle,
      cleanCategory,
      cleanDivision,
      cleanNotes,
      finalFilename,
      format,
      finalMime,
      sizeBytes,
      rawBase64,
      extractedText,
      JSON.stringify(parsedQuestions),
      parsedQuestions.length,
      req.user.id,
      req.user.name
    ).lastInsertRowid;

    await syncCloudDb();
    io.to(`team:${req.user.team_id}`).emit('question-sets:updated');

    res.status(201).json({
      id: Number(id),
      team_id: req.user.team_id,
      title: cleanTitle,
      category: cleanCategory,
      division: cleanDivision,
      notes: cleanNotes,
      filename: finalFilename,
      format,
      mime_type: finalMime,
      size_bytes: sizeBytes,
      extracted_text: extractedText,
      questions: parsedQuestions,
      question_count: parsedQuestions.length,
      uploaded_by_id: req.user.id,
      uploaded_by_name: req.user.name,
      parseWarning
    });
  });

  router.put('/question-sets/:id', requireRole('coach', 'parent'), async (req, res) => {
    const existing = db.prepare('SELECT * FROM question_sets WHERE id = ? AND team_id = ?')
      .get(req.params.id, req.user.team_id);
    if (!existing) return res.status(404).json({ error: 'Question set not found.' });

    if (req.user.role !== 'coach' && Number(existing.uploaded_by_id) !== Number(req.user.id)) {
      return res.status(403).json({ error: 'Only coaches or the uploader can edit this question set.' });
    }

    const { title, category, division, notes, questions: rawQuestions, manual_text } = req.body || {};
    const nextTitle = title !== undefined ? String(title).trim() : existing.title;
    if (!nextTitle) return res.status(400).json({ error: 'Title cannot be empty.' });

    const nextCategory = category !== undefined ? String(category).trim() : existing.category;
    const nextDivision = division !== undefined ? String(division).trim() : existing.division;
    const nextNotes = notes !== undefined ? String(notes).trim() : existing.notes;

    let nextExtracted = existing.extracted_text || '';
    let nextQuestionsJson = existing.questions_json || '[]';
    let nextCount = Number(existing.question_count || 0);

    if (Array.isArray(rawQuestions)) {
      const cleaned = sanitizeQuestionsArray(rawQuestions);
      nextQuestionsJson = JSON.stringify(cleaned);
      nextCount = cleaned.length;
    } else if (manual_text !== undefined) {
      nextExtracted = String(manual_text || '').trim().slice(0, 150000);
      const parsed = parseQuestionsFromText(nextExtracted);
      nextQuestionsJson = JSON.stringify(parsed);
      nextCount = parsed.length;
    }

    db.prepare(`
      UPDATE question_sets SET
        title = ?, category = ?, division = ?, notes = ?,
        extracted_text = ?, questions_json = ?, question_count = ?,
        updated_at = datetime('now')
      WHERE id = ? AND team_id = ?
    `).run(
      nextTitle,
      nextCategory,
      nextDivision,
      nextNotes,
      nextExtracted,
      nextQuestionsJson,
      nextCount,
      existing.id,
      req.user.team_id
    );

    await syncCloudDb();
    io.to(`team:${req.user.team_id}`).emit('question-sets:updated');

    res.json({
      id: existing.id,
      team_id: existing.team_id,
      title: nextTitle,
      category: nextCategory,
      division: nextDivision,
      notes: nextNotes,
      filename: existing.filename,
      format: existing.format,
      mime_type: existing.mime_type,
      size_bytes: existing.size_bytes,
      extracted_text: nextExtracted,
      questions: JSON.parse(nextQuestionsJson || '[]'),
      question_count: nextCount,
      uploaded_by_id: existing.uploaded_by_id,
      uploaded_by_name: existing.uploaded_by_name
    });
  });

  router.delete('/question-sets/:id', requireRole('coach', 'parent'), async (req, res) => {
    const existing = db.prepare('SELECT id, uploaded_by_id FROM question_sets WHERE id = ? AND team_id = ?')
      .get(req.params.id, req.user.team_id);
    if (!existing) return res.status(404).json({ error: 'Question set not found.' });

    if (req.user.role !== 'coach' && Number(existing.uploaded_by_id) !== Number(req.user.id)) {
      return res.status(403).json({ error: 'Only coaches or the uploader can delete this question set.' });
    }

    db.prepare('DELETE FROM question_sets WHERE id = ? AND team_id = ?').run(existing.id, req.user.team_id);
    await syncCloudDb();
    io.to(`team:${req.user.team_id}`).emit('question-sets:updated');
    res.json({ ok: true });
  });

  // =========================================================================
  // UPCI LIVE TOURNAMENT VIEWER PROXY (upcquiz.com/results/*)
  // =========================================================================
  const UPCI_LIVE_BASE = 'https://upcquiz.com/results/';
  const UPCI_LIVE_DEFAULT_PAGE = 'livegames.php?expire=30';
  const UPCI_LIVE_CACHE_TTL_MS = 20000;
  const UPCI_LIVE_PATH_RE = /^[a-zA-Z0-9_/-]+\.php(\?[a-zA-Z0-9_=&%.,+-]*)?$/;
  const upciLiveCache = new Map();

  function rewriteUpciLiveHtml(rawHtml, sourceUrl) {
    let html = String(rawHtml || '');

    // Strip upstream auto-refresh meta tags so React timer owns refresh cadence
    html = html.replace(/<meta[^>]+http-equiv=["']?refresh["']?[^>]*>/gi, '');

    // Rewrite relative href/src attributes to absolute https://upcquiz.com/... URLs
    html = html.replace(/\b(href|src)=(["'])([^"']+)\2/gi, (match, attr, quote, val) => {
      const trimmed = String(val || '').trim();
      if (
        !trimmed ||
        trimmed.startsWith('#') ||
        /^javascript:/i.test(trimmed) ||
        /^data:/i.test(trimmed) ||
        /^mailto:/i.test(trimmed)
      ) {
        return match;
      }
      try {
        const abs = new URL(trimmed, sourceUrl).href;
        return `${attr}=${quote}${abs}${quote}`;
      } catch (_) {
        return match;
      }
    });

    const darkStyleBlock = `
<style id="sword-drills-dark-theme">
  :root { color-scheme: dark; }
  html, body {
    background: #0b0f19 !important;
    color: #e2e8f0 !important;
    font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif !important;
    margin: 0 !important;
    padding: 16px !important;
    max-width: 100% !important;
    overflow-x: auto !important;
    box-sizing: border-box !important;
  }
  *, *::before, *::after {
    box-sizing: border-box !important;
  }
  p, div, span, font, td, th, li, h1, h2, h3, h4, strong, b {
    color: #e2e8f0 !important;
    font-family: inherit !important;
  }
  .style1, .stylesize8, .stylesize18 {
    color: #e2e8f0 !important;
    font-size: 13px !important;
  }
  .stylesize18 {
    font-size: 18px !important;
    font-weight: 800 !important;
    color: #f8fafc !important;
  }
  .style2 {
    color: #f8fafc !important;
  }
  h1, h2, h3 {
    color: #f8fafc !important;
    font-weight: 800 !important;
  }
  table {
    width: 100% !important;
    max-width: 100% !important;
    border-collapse: collapse !important;
    background: #111827 !important;
    border: 1px solid #334155 !important;
    border-radius: 10px !important;
    overflow: hidden !important;
    margin-bottom: 12px !important;
  }
  th, td {
    background-color: #111827 !important;
    border: 1px solid #1e293b !important;
    padding: 8px 10px !important;
    color: #e2e8f0 !important;
    font-size: 13px !important;
  }
  tr:nth-child(even) td {
    background-color: #0f172a !important;
  }
  th, tr[bgcolor] td, td[bgcolor] {
    background-color: #1e293b !important;
    color: #f8fafc !important;
  }
  a, a:link, a:visited {
    color: #38bdf8 !important;
    text-decoration: underline !important;
    text-underline-offset: 2px;
  }
  a:hover, a:active {
    color: #7dd3fc !important;
  }
  hr {
    border: none !important;
    border-top: 1px solid #334155 !important;
    margin: 14px 0 !important;
  }
  img {
    max-width: 100% !important;
    height: auto !important;
  }
</style>`;

    const navBridgeScript = `
<script>
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '';
    if (!href || href.charAt(0) === '#') return;
    try {
      var u = new URL(href, '${sourceUrl}');
      if (u.origin === 'https://upcquiz.com' && u.pathname.indexOf('/results/') === 0 && /\\.php$/i.test(u.pathname)) {
        e.preventDefault();
        var rel = u.pathname.slice('/results/'.length) + (u.search || '');
        window.parent.postMessage({ type: 'upci-live-nav', page: rel }, '*');
        return;
      }
      e.preventDefault();
      window.open(u.href, '_blank', 'noopener,noreferrer');
    } catch (_) {}
  }, true);
</script>`;

    if (/<\/head>/i.test(html)) {
      html = html.replace(/<\/head>/i, `${darkStyleBlock}\n</head>`);
    } else {
      html = `${darkStyleBlock}\n${html}`;
    }

    if (/<\/body>/i.test(html)) {
      html = html.replace(/<\/body>/i, `${navBridgeScript}\n</body>`);
    } else {
      html = `${html}\n${navBridgeScript}`;
    }

    return html;
  }

  router.get('/upci-live', async (req, res) => {
    const rawPage = req.query.page !== undefined ? String(req.query.page).trim() : '';
    const page = rawPage || UPCI_LIVE_DEFAULT_PAGE;

    if (
      page.includes('..') ||
      page.startsWith('/') ||
      /^[a-zA-Z]+:/.test(page) ||
      !UPCI_LIVE_PATH_RE.test(page)
    ) {
      return res.status(400).json({ error: 'Invalid UPCI Live page path.' });
    }

    let resolvedUrl;
    try {
      const u = new URL(page, UPCI_LIVE_BASE);
      if (u.origin !== 'https://upcquiz.com' || !u.pathname.startsWith('/results/')) {
        return res.status(400).json({ error: 'Invalid UPCI Live target URL.' });
      }
      resolvedUrl = u.href;
    } catch (_) {
      return res.status(400).json({ error: 'Invalid UPCI Live URL.' });
    }

    const now = Date.now();
    const force = req.query.refresh === '1';
    const cachedEntry = upciLiveCache.get(page);
    if (!force && cachedEntry && now - cachedEntry.cachedAt < UPCI_LIVE_CACHE_TTL_MS) {
      return res.json({
        ...cachedEntry.payload,
        cached: true
      });
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    try {
      const upstream = await fetch(resolvedUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'SwordDrills-UPCI-LiveViewer/1.0',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8'
        }
      });
      if (!upstream.ok) {
        return res.status(502).json({
          error: `upcquiz.com returned HTTP ${upstream.status}. Please try again in a moment.`
        });
      }
      const rawHtml = await upstream.text();
      const hasLiveQuizzes = !/there are no live quizzes at this time/i.test(rawHtml);
      const rewrittenHtml = rewriteUpciLiveHtml(rawHtml, resolvedUrl);
      const payload = {
        ok: true,
        page,
        sourceUrl: resolvedUrl,
        hasLiveQuizzes,
        fetchedAt: new Date().toISOString(),
        cached: false,
        html: rewrittenHtml
      };
      upciLiveCache.set(page, { cachedAt: now, payload });
      if (upciLiveCache.size > 40) {
        const oldestKey = upciLiveCache.keys().next().value;
        upciLiveCache.delete(oldestKey);
      }
      res.json(payload);
    } catch (_) {
      res.status(502).json({
        error: 'Could not reach upcquiz.com right now. Please try again in a moment.'
      });
    } finally {
      clearTimeout(timeoutId);
    }
  });

  return router;
}

module.exports = createApiRouter;

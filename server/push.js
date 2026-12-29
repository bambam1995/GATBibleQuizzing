const fs = require('fs');
const path = require('path');
const webpush = require('web-push');
const { db, DATA_DIR, getAppConfig, setAppConfig } = require('./db');

let vapidConfigured = false;
let publicVapidKey = process.env.VAPID_PUBLIC_KEY || '';
const VAPID_FILE = path.join(DATA_DIR, 'vapid.json');

function initWebPush() {
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || 'mailto:coach@quizouthub.local';

  if (pub && priv && !pub.includes('YOUR_VAPID')) {
    try {
      webpush.setVapidDetails(subject, pub, priv);
      vapidConfigured = true;
      publicVapidKey = pub;
      return;
    } catch (err) {
      console.warn('⚠️ Invalid VAPID keys in .env, falling back to persisted keys:', err.message);
    }
  }

  // Load or persist VAPID keys in DB app_config (syncs across Turso cloud & Render Free restarts)
  try {
    let keys = null;
    const dbRaw = getAppConfig('vapid_keys');
    if (dbRaw) {
      try {
        keys = JSON.parse(dbRaw);
      } catch (_) {}
    }

    if (!keys?.publicKey || !keys?.privateKey) {
      if (fs.existsSync(VAPID_FILE)) {
        try {
          keys = JSON.parse(fs.readFileSync(VAPID_FILE, 'utf8'));
        } catch (_) {}
      }
      if (!keys?.publicKey || !keys?.privateKey) {
        keys = webpush.generateVAPIDKeys();
      }
      setAppConfig('vapid_keys', JSON.stringify(keys));
    }

    try {
      if (!fs.existsSync(VAPID_FILE)) {
        const tmp = `${VAPID_FILE}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(keys, null, 2), 'utf8');
        fs.renameSync(tmp, VAPID_FILE);
      }
    } catch (_) {}

    webpush.setVapidDetails(subject, keys.publicKey, keys.privateKey);
    vapidConfigured = true;
    publicVapidKey = keys.publicKey;
  } catch (err) {
    console.warn('⚠️ Could not initialize persistent VAPID keys:', err.message);
  }
}

function getPublicVapidKey() {
  return publicVapidKey;
}

function syncLegacyPushColumn(userId) {
  try {
    const latest = db.prepare(
      'SELECT subscription_json FROM push_subscriptions WHERE user_id = ? ORDER BY updated_at DESC, id DESC LIMIT 1'
    ).get(userId);
    db.prepare('UPDATE users SET push_subscription_json = ? WHERE id = ?').run(
      latest ? latest.subscription_json : null,
      userId
    );
  } catch (_) {}
}

async function sendPushToUser(userId, payloadObj, options = {}) {
  const summary = {
    attempted: 0,
    sent: 0,
    failed: 0,
    removedExpired: 0,
    errors: []
  };

  if (!vapidConfigured) {
    summary.errors.push('Web Push VAPID keys are not configured on the server.');
    return summary;
  }

  let rows = db.prepare(
    'SELECT id, endpoint, subscription_json, device_label FROM push_subscriptions WHERE user_id = ? ORDER BY updated_at DESC, id DESC'
  ).all(userId);

  if (options.endpoint) {
    const exact = rows.filter((r) => r.endpoint === options.endpoint);
    if (exact.length > 0) rows = exact;
  }

  // Fallback for any legacy row not yet mirrored in push_subscriptions
  if (rows.length === 0) {
    const userRow = db.prepare('SELECT push_subscription_json FROM users WHERE id = ?').get(userId);
    if (userRow?.push_subscription_json) {
      try {
        const parsed = JSON.parse(userRow.push_subscription_json);
        if (parsed?.endpoint) {
          rows = [{ id: null, endpoint: parsed.endpoint, subscription_json: userRow.push_subscription_json, device_label: 'Saved Device' }];
        }
      } catch (_) {}
    }
  }

  const serialized = JSON.stringify(payloadObj);
  for (const row of rows) {
    let subscription;
    try {
      subscription = JSON.parse(row.subscription_json);
    } catch (_) {
      continue;
    }
    if (!subscription?.endpoint) continue;

    summary.attempted += 1;
    try {
      await webpush.sendNotification(subscription, serialized);
      summary.sent += 1;
    } catch (err) {
      summary.failed += 1;
      const msg = err?.message || 'Push delivery failed';
      summary.errors.push(msg);
      console.warn(`⚠️ Web Push failed for user #${userId} (${row.device_label || 'device'}):`, msg);
      if (err?.statusCode === 404 || err?.statusCode === 410) {
        try {
          db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(row.endpoint);
          summary.removedExpired += 1;
        } catch (_) {}
      }
    }
  }

  if (summary.removedExpired > 0) {
    syncLegacyPushColumn(userId);
  }

  return summary;
}

async function sendTestPushNotification(user, endpoint = null) {
  return sendPushToUser(
    user.id,
    {
      title: 'Sword Drills — Test Notification',
      body: 'Push notifications are active on this device for channels, mentions, and quoting alerts!',
      url: '/',
      tag: `test-${Date.now()}`
    },
    { endpoint: endpoint || null }
  );
}

async function sendPausedSessionNotifications({ io, session, quizzer, actingUserId, actingUserName, currentRef, verseNum, totalVerses }) {
  const title = `Quoting Paused — ${quizzer.name}`;
  const body = `${actingUserName} paused ${session.material_scope} at ${currentRef} (Verse ${verseNum} of ${totalVerses}). Tap to resume.`;
  const deepLink = `/parent/quote?resume=${session.id}`;

  // Notify all other parents linked to this quizzer (plus team coaches)
  const recipients = db.prepare(`
    SELECT DISTINCT u.* FROM users u
    LEFT JOIN parent_quizzer_links l ON l.parent_id = u.id
    WHERE u.id != ?
      AND u.team_id = ?
      AND (
        (u.role = 'parent' AND (l.quizzer_id = ? OR u.linked_quizzer_id = ?))
        OR (u.role = 'coach')
      )
  `).all(actingUserId || -1, quizzer.team_id || 1, quizzer.id, quizzer.id);

  const insertNotif = db.prepare(`
    INSERT INTO notifications (user_id, type, title, body, deep_link, session_id, is_read)
    VALUES (?, 'session_paused', ?, ?, ?, ?, 0)
  `);

  for (const recipient of recipients) {
    const notifId = insertNotif.run(recipient.id, title, body, deepLink, session.id).lastInsertRowid;
    const payload = {
      id: Number(notifId),
      user_id: recipient.id,
      type: 'session_paused',
      title,
      body,
      deep_link: deepLink,
      session_id: session.id,
      is_read: 0,
      created_at: new Date().toISOString()
    };

    // 1. In-App Socket.io Alert
    if (io) {
      io.to(`user:${recipient.id}`).emit('session:paused', payload);
    }

    // 2. Browser Web Push (VAPID) — delivers to ALL subscribed devices for this user
    await sendPushToUser(recipient.id, {
      title,
      body,
      url: deepLink,
      sessionId: session.id
    });

    // 3. Optional Webhook Fallback (Discord / Slack / ntfy / MacroDroid)
    if (recipient.notification_webhook_url) {
      try {
        const url = recipient.notification_webhook_url.trim();
        if (url.startsWith('http://') || url.startsWith('https://')) {
          await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              content: `**${title}**\n${body}`,
              text: `${title}: ${body}`,
              title,
              body,
              deep_link: deepLink,
              session_id: session.id,
              quizzer: quizzer.name,
              paused_by: actingUserName
            })
          });
        }
      } catch (err) {
        console.warn(`⚠️ Webhook POST failed for user ${recipient.name}:`, err.message);
      }
    }
  }
}

async function sendChatChannelNotifications({ io, channel, message, teamId, mentions = null }) {
  let allowedRoles = [];
  try {
    allowedRoles = JSON.parse(channel.allowed_roles_json || '[]');
  } catch (_) {}

  const users = db.prepare(`
    SELECT u.id, u.name, u.role,
           COALESCE(p.notify_enabled, 1) AS notify_enabled
    FROM users u
    LEFT JOIN channel_notification_prefs p
      ON p.user_id = u.id AND p.channel_id = ?
    WHERE u.team_id = ? AND u.id != ?
  `).all(channel.id, teamId || channel.team_id || 1, message.sender_id || -1);

  const recipients = users.filter(
    (u) => allowedRoles.includes(u.role) && Number(u.notify_enabled) !== 0
  );

  for (const recipient of recipients) {
    const isMentioned = Boolean(mentions?.roles?.includes(recipient.role));
    if (io) {
      io.to(`user:${recipient.id}`).emit('chat:notify', {
        channel_id: channel.id,
        channel_name: channel.name,
        mentioned: isMentioned,
        mention_labels: mentions?.labels || [],
        message
      });
    }

    const pushTitle = isMentioned
      ? `Mentioned in ${channel.name} — ${message.sender_name}`
      : `${channel.name} — ${message.sender_name}`;
    await sendPushToUser(recipient.id, {
      title: pushTitle,
      body: String(message.content || '').slice(0, 140),
      url: '/',
      channelId: channel.id,
      tag: `channel-${channel.id}-${message.id || Date.now()}`
    });
  }
}

module.exports = {
  initWebPush,
  getPublicVapidKey,
  sendPushToUser,
  sendTestPushNotification,
  sendPausedSessionNotifications,
  sendChatChannelNotifications
};

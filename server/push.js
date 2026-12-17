const webpush = require('web-push');
const { db } = require('./db');

let vapidConfigured = false;
let publicVapidKey = process.env.VAPID_PUBLIC_KEY || '';

function initWebPush() {
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || 'mailto:coach@quizouthub.local';

  if (pub && priv && !pub.includes('YOUR_VAPID')) {
    try {
      webpush.setVapidDetails(subject, pub, priv);
      vapidConfigured = true;
      publicVapidKey = pub;
    } catch (err) {
      console.warn('⚠️ Invalid VAPID keys in .env, Web Push disabled:', err.message);
    }
  } else {
    // Generate ephemeral VAPID keys for dev convenience so the Push toggle never crashes
    try {
      const keys = webpush.generateVAPIDKeys();
      webpush.setVapidDetails(subject, keys.publicKey, keys.privateKey);
      vapidConfigured = true;
      publicVapidKey = keys.publicKey;
    } catch (err) {
      console.warn('⚠️ Could not initialize ephemeral VAPID keys:', err.message);
    }
  }
}

function getPublicVapidKey() {
  return publicVapidKey;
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

    // 2. Browser Web Push (VAPID)
    if (vapidConfigured && recipient.push_subscription_json) {
      try {
        const subscription = JSON.parse(recipient.push_subscription_json);
        await webpush.sendNotification(
          subscription,
          JSON.stringify({
            title,
            body,
            url: deepLink,
            sessionId: session.id
          })
        );
      } catch (err) {
        console.warn(`⚠️ Web Push failed for user ${recipient.name}:`, err.message);
      }
    }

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

module.exports = {
  initWebPush,
  getPublicVapidKey,
  sendPausedSessionNotifications
};

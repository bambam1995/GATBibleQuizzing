require('dotenv').config();
const http = require('http');
const os = require('os');
const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');

const { initWebPush } = require('./server/push');
const { db, IS_CLOUD_SYNC, initDatabase, syncCloudDb, getStorageStatus } = require('./server/db');
const createApiRouter = require('./server/routes/api');

// Brookshire Fleet Crash Resilience
process.on('uncaughtException', (err) => {
  console.error('⚠️ [uncaughtException]:', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('⚠️ [unhandledRejection]:', reason);
});

const PORT = Number(process.env.PORT) || 3500;

function getNetworkInfo(port) {
  const hostname = os.hostname().toLowerCase();
  const nets = os.networkInterfaces();
  let tailscaleIp = null;
  let lanIp = null;

  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        if (name.toLowerCase().includes('tailscale') || net.address.startsWith('100.')) {
          tailscaleIp = net.address;
        } else if (!lanIp) {
          lanIp = net.address;
        }
      }
    }
  }

  return {
    hostname,
    port,
    localUrl: `http://localhost:${port}`,
    lanUrl: lanIp ? `http://${lanIp}:${port}` : null,
    tailscaleUrl: tailscaleIp ? `http://${tailscaleIp}:${port}` : null,
    hostUrl: `http://${hostname}:${port}`
  };
}

const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
  }
});

app.use(cors());
app.use(express.json({ limit: '20mb' }));

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    app: 'Sword Drills',
    port: PORT,
    storage: getStorageStatus(),
    time: new Date().toISOString()
  });
});

// REST API
app.use('/api', createApiRouter(io, getNetworkInfo, PORT));

app.use('/api', (err, req, res, next) => {
  console.error('⚠️ API Error:', err?.message || err);
  if (res.headersSent) return next(err);
  res.status(err?.status || 500).json({ error: err?.message || 'Internal server error' });
});

// Socket.io Real-Time Auth & Rooms (Multi-Team & Multi-Kid Parent Scoped)
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error('Unauthorized'));
  const user = db.prepare(`
    SELECT u.id, u.team_id, u.name, u.role, u.linked_quizzer_id
    FROM auth_sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND datetime(s.expires_at) > datetime('now')
  `).get(token);
  if (!user) return next(new Error('Unauthorized'));
  socket.user = user;
  next();
});

io.on('connection', (socket) => {
  const u = socket.user;
  socket.join(`user:${u.id}`);
  socket.join(`team:${u.team_id || 1}`);

  if (u.role === 'quizzer') {
    socket.join(`quizzer:${u.id}`);
  } else if (u.role === 'parent') {
    const links = db.prepare('SELECT quizzer_id FROM parent_quizzer_links WHERE parent_id = ?').all(u.id);
    for (const l of links) {
      socket.join(`quizzer:${l.quizzer_id}`);
    }
    if (u.linked_quizzer_id) {
      socket.join(`quizzer:${u.linked_quizzer_id}`);
    }
  }

  socket.on('join:quizzer', (quizzerId) => {
    if (!quizzerId) return;
    const qid = Number(quizzerId);
    if (u.role === 'coach') {
      const target = db.prepare('SELECT team_id FROM users WHERE id = ?').get(qid);
      if (target && target.team_id === u.team_id) socket.join(`quizzer:${qid}`);
    } else if (u.role === 'quizzer' && qid === u.id) {
      socket.join(`quizzer:${qid}`);
    } else if (u.role === 'parent') {
      const hasLink = db.prepare('SELECT 1 FROM parent_quizzer_links WHERE parent_id = ? AND quizzer_id = ?').get(u.id, qid);
      if (hasLink || u.linked_quizzer_id === qid) {
        socket.join(`quizzer:${qid}`);
      }
    }
  });

  socket.on('leave:quizzer', (quizzerId) => {
    if (quizzerId) socket.leave(`quizzer:${quizzerId}`);
  });

  socket.on('join:channel', (channelId) => {
    if (channelId) socket.join(`channel:${channelId}`);
  });
});

// Serve Built React Frontend in Production (single-command `node server.js`)
const clientDist = path.join(__dirname, 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

let syncInterval = null;

async function startServer() {
  await initDatabase();
  initWebPush();

  if (IS_CLOUD_SYNC) {
    syncInterval = setInterval(() => {
      syncCloudDb().catch(() => {});
    }, 30000);
    if (typeof syncInterval.unref === 'function') syncInterval.unref();
  }

  server.listen(PORT, '0.0.0.0', () => {
    const info = getNetworkInfo(PORT);
    const storage = getStorageStatus();
    console.log('');
    console.log('====================================================');
    console.log('   ⚡ Sword Drills — UPCI Bible Quizzing Server LIVE');
    console.log('====================================================');
    console.log(`   Storage Mode:          ${storage.synced ? `Turso Cloud Sync (${storage.syncUrlHost})` : 'Local SQLite'}`);
    console.log(`   Local Access:          ${info.localUrl}`);
    if (info.lanUrl) {
      console.log(`   Home Wi-Fi LAN:        ${info.lanUrl}`);
    }
    if (info.tailscaleUrl) {
      console.log(`   Tailscale:             ${info.tailscaleUrl}`);
    }
    console.log(`   Host:                  ${info.hostUrl}`);
    console.log('====================================================');
    console.log('');
  });
}

async function shutdown(signal) {
  console.log(`\nReceived ${signal}, flushing database sync...`);
  if (syncInterval) clearInterval(syncInterval);
  try {
    await syncCloudDb();
  } catch (_) {}
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

startServer().catch((err) => {
  console.error('❌ Failed to start Sword Drills:', err);
  process.exit(1);
});

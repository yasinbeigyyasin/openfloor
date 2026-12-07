import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, type WebSocket } from 'ws';
import { RoomManager, sanitizeCustomMap, sanitizeRoomId } from './rooms.js';
import type { CustomMapPatch } from '../shared/protocol.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || '0.0.0.0';
const PLAY_ONLY = process.env.PLAY_ONLY === 'true' || process.env.PLAY_ONLY === '1';
const DEFAULT_ROOM_ID = sanitizeRoomId(process.env.DEFAULT_ROOM || 'school');
const DEFAULT_MAP_FILE = 'school-stairs-f2-fixed.openfloor.json';

function loadBundledCustomMap(): { patch: CustomMapPatch; title: string; source: string } | null {
  const candidates: string[] = [];
  if (process.env.CUSTOM_MAP_PATH && process.env.CUSTOM_MAP_PATH.trim()) {
    candidates.push(path.resolve(process.cwd(), process.env.CUSTOM_MAP_PATH.trim()));
  }
  candidates.push(
    path.resolve(process.cwd(), 'public', DEFAULT_MAP_FILE),
    path.resolve(__dirname, '../../public', DEFAULT_MAP_FILE),
    path.resolve(__dirname, '../../dist', DEFAULT_MAP_FILE),
    path.resolve(process.cwd(), 'dist', DEFAULT_MAP_FILE),
  );

  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
        title?: string;
        patch?: unknown;
      };
      const candidatePatch = raw && typeof raw === 'object' && 'patch' in raw ? raw.patch : raw;
      const clean = sanitizeCustomMap(candidatePatch);
      if (!clean) continue;
      const title =
        (typeof raw?.title === 'string' && raw.title.trim()) ||
        clean.nameFa ||
        clean.nameEn ||
        'مدرسه سفارشی من';
      return { patch: clean, title, source: filePath };
    } catch {
      // Try next candidate
    }
  }
  return null;
}

const DEFAULT_STUN = [
  'stun:stun.l.google.com:19302',
  'stun:stun1.l.google.com:19302',
  'stun:stun.cloudflare.com:3478',
];

function buildIceServers() {
  const stunRaw = process.env.STUN_URLS;
  const stunUrls = stunRaw
    ? stunRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : DEFAULT_STUN;

  const iceServers: Array<{
    urls: string | string[];
    username?: string;
    credential?: string;
  }> = [{ urls: stunUrls }];

  const turnRaw = process.env.TURN_URLS;
  if (turnRaw) {
    const turnUrls = turnRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (turnUrls.length > 0) {
      iceServers.push({
        urls: turnUrls,
        ...(process.env.TURN_USERNAME ? { username: process.env.TURN_USERNAME } : {}),
        ...(process.env.TURN_CREDENTIAL ? { credential: process.env.TURN_CREDENTIAL } : {}),
      });
    }
  }

  return iceServers;
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));

const bundledMap = loadBundledCustomMap();
const roomManager = new RoomManager({
  playOnly: PLAY_ONLY,
  lockedMap: PLAY_ONLY ? bundledMap?.patch ?? null : null,
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    playOnly: PLAY_ONLY,
    uptimeSec: Math.round(process.uptime()),
    ...roomManager.getStats(),
  });
});

app.get('/api/app-config', (_req, res) => {
  res.json({
    playOnly: PLAY_ONLY,
    defaultRoomId: DEFAULT_ROOM_ID,
    mapTitle: bundledMap?.title ?? 'مدرسه سفارشی من',
    mapUrl: bundledMap ? '/api/default-map' : `/${DEFAULT_MAP_FILE}`,
    hasLockedMap: Boolean(bundledMap),
  });
});

app.get('/api/default-map', (_req, res) => {
  if (!bundledMap) {
    res.status(404).json({ error: 'No bundled custom map configured' });
    return;
  }
  res.setHeader('Cache-Control', 'no-cache');
  res.json({
    format: 'openfloor-map',
    version: 2,
    title: bundledMap.title,
    patch: bundledMap.patch,
  });
});

app.get('/api/ice-config', (_req, res) => {
  res.json({
    iceServers: buildIceServers(),
    hasTurn: Boolean(process.env.TURN_URLS),
  });
});

app.get('/api/rooms/:roomId', (req, res) => {
  res.json(roomManager.getRoomSummary(req.params.roomId));
});

// Serve production Vite build when dist/ exists
const candidateDistDirs = [
  path.resolve(__dirname, '../../dist'),
  path.resolve(__dirname, '../dist'),
  path.resolve(process.cwd(), 'dist'),
];
const distDir = candidateDistDirs.find((dir) => fs.existsSync(path.join(dir, 'index.html')));

if (distDir) {
  app.use(
    express.static(distDir, {
      maxAge: '1d',
      index: false,
    }),
  );

  // Express 5 safe SPA fallback (disable HTML caching so clients always get the latest assets)
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api') || req.path.startsWith('/ws')) {
      return next();
    }
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const server = http.createServer(app);

interface AliveSocket extends WebSocket {
  isAlive?: boolean;
}

const wss = new WebSocketServer({
  server,
  path: '/ws',
  maxPayload: 1024 * 1024,
});

wss.on('connection', (ws: AliveSocket) => {
  ws.isAlive = true;

  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (data) => {
    const text = typeof data === 'string' ? data : data.toString('utf8');
    roomManager.handleMessage(ws, text);
  });

  ws.on('close', () => {
    roomManager.handleDisconnect(ws);
  });

  ws.on('error', () => {
    roomManager.handleDisconnect(ws);
  });
});

const heartbeat = setInterval(() => {
  for (const rawSocket of wss.clients) {
    const ws = rawSocket as AliveSocket;
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 25_000);

wss.on('close', () => {
  clearInterval(heartbeat);
});

server.listen(PORT, HOST, () => {
  console.log(`OpenFloor server listening on http://${HOST}:${PORT}`);
  if (distDir) {
    console.log(`Serving static frontend from ${distDir}`);
  }
});

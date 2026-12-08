import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, type RawData, type WebSocket } from 'ws';
import {
  buildLiveKitRoomName,
  createLiveKitToken,
  readLiveKitConfig,
} from './livekit.js';
import { RoomManager, sanitizeCustomMap, sanitizeRoomId } from './rooms.js';
import type { CustomMapPatch } from '../shared/protocol.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || '0.0.0.0';
const PLAY_ONLY = process.env.PLAY_ONLY === 'true' || process.env.PLAY_ONLY === '1';
const DEFAULT_ROOM_ID = sanitizeRoomId(process.env.DEFAULT_ROOM || 'school');
const DEFAULT_MAP_FILE = 'online-map.openfloor.json';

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
    hasTurn: Boolean(process.env.TURN_URLS),
    hasLiveKit: Boolean(readLiveKitConfig()),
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

// Pre-serialize & pre-gzip the bundled default map once at startup for instant ~14KB mobile downloads
let cachedDefaultMapRaw: Buffer | null = null;
let cachedDefaultMapGz: Buffer | null = null;
if (bundledMap) {
  const payload = JSON.stringify({
    format: 'openfloor-map',
    version: 2,
    title: bundledMap.title,
    patch: bundledMap.patch,
  });
  cachedDefaultMapRaw = Buffer.from(payload, 'utf8');
  cachedDefaultMapGz = zlib.gzipSync(cachedDefaultMapRaw, { level: 6 });
}

app.get('/api/default-map', (req, res) => {
  if (!cachedDefaultMapRaw || !cachedDefaultMapGz) {
    res.status(404).json({ error: 'No bundled custom map configured' });
    return;
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Vary', 'Accept-Encoding');
  const ae = req.headers['accept-encoding'] || '';
  if (typeof ae === 'string' && ae.includes('gzip')) {
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Content-Length', String(cachedDefaultMapGz.length));
    res.send(cachedDefaultMapGz);
    return;
  }
  res.setHeader('Content-Length', String(cachedDefaultMapRaw.length));
  res.send(cachedDefaultMapRaw);
});

app.get('/api/ice-config', (_req, res) => {
  const lk = readLiveKitConfig();
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    iceServers: buildIceServers(),
    hasTurn: Boolean(process.env.TURN_URLS),
    hasLiveKit: Boolean(lk),
    ...(lk ? { liveKitUrl: lk.url } : {}),
  });
});

// Lightweight per-peer token rate limiter (max 8 requests per 30s)
const lkTokenHits = new Map<string, number[]>();

app.post('/api/livekit-token', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const lk = readLiveKitConfig();
  if (!lk) {
    res.status(503).json({ error: 'LiveKit SFU is not configured on this server' });
    return;
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
    roomId?: unknown;
    peerId?: unknown;
    name?: unknown;
  };
  const rawRoomId = typeof body.roomId === 'string' ? body.roomId : '';
  const peerId = typeof body.peerId === 'string' ? body.peerId.trim().slice(0, 64) : '';
  if (!rawRoomId || !peerId) {
    res.status(400).json({ error: 'Missing roomId or peerId' });
    return;
  }

  const roomId = sanitizeRoomId(rawRoomId);
  const activeName = roomManager.getClientName(roomId, peerId);
  if (activeName === null) {
    res.status(403).json({ error: 'Active room membership required before issuing media token' });
    return;
  }

  const now = Date.now();
  const key = `${roomId}:${peerId}`;
  const prev = (lkTokenHits.get(key) ?? []).filter((ts) => now - ts < 30_000);
  if (prev.length >= 8) {
    res.status(429).json({ error: 'Too many token requests, please retry shortly' });
    return;
  }
  prev.push(now);
  if (lkTokenHits.size > 512) lkTokenHits.clear();
  lkTokenHits.set(key, prev);

  const displayName =
    typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 48) : activeName;
  const roomName = buildLiveKitRoomName(roomId, lk.roomPrefix);
  const token = createLiveKitToken({
    apiKey: lk.apiKey,
    apiSecret: lk.apiSecret,
    roomName,
    identity: peerId,
    name: displayName,
  });

  res.json({
    url: lk.url,
    token,
    roomName,
    identity: peerId,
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
  // Lightweight cached gzip responder for text/JS/CSS/JSON/SVG static assets (~70-75% smaller over network!)
  const gzipAssetCache = new Map<string, { gz: Buffer; mime: string; mtimeMs: number }>();
  const COMPRESSIBLE_MIME: Record<string, string> = {
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.html': 'text/html; charset=utf-8',
  };
  const resolvedDist = path.resolve(distDir);

  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api') || req.path.startsWith('/ws')) {
      return next();
    }
    const ae = req.headers['accept-encoding'];
    if (typeof ae !== 'string' || !ae.includes('gzip')) return next();
    const ext = path.extname(req.path).toLowerCase();
    const mime = COMPRESSIBLE_MIME[ext];
    if (!mime) return next();

    const rel = req.path.replace(/^\/+/, '');
    const filePath = path.resolve(resolvedDist, rel);
    if (!filePath.startsWith(resolvedDist + path.sep)) return next();

    let stat: fs.Stats;
    try {
      stat = fs.statSync(filePath);
      if (!stat.isFile() || stat.size < 1024) return next();
    } catch {
      return next();
    }

    let entry = gzipAssetCache.get(filePath);
    if (!entry || entry.mtimeMs !== stat.mtimeMs) {
      const raw = fs.readFileSync(filePath);
      const gz = zlib.gzipSync(raw, { level: 6 });
      if (gzipAssetCache.size > 120) gzipAssetCache.clear();
      entry = { gz, mime, mtimeMs: stat.mtimeMs };
      gzipAssetCache.set(filePath, entry);
    }

    const isHashedAsset = req.path.startsWith('/assets/');
    res.setHeader(
      'Cache-Control',
      isHashedAsset
        ? 'public, max-age=31536000, immutable'
        : ext === '.html'
          ? 'no-store, no-cache, must-revalidate'
          : 'public, max-age=3600',
    );
    res.setHeader('Content-Type', entry.mime);
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    res.setHeader('Content-Length', String(entry.gz.length));
    res.send(entry.gz);
  });

  app.use(
    '/assets',
    express.static(path.join(distDir, 'assets'), {
      maxAge: '1y',
      immutable: true,
      index: false,
    }),
  );

  app.use(
    express.static(distDir, {
      maxAge: '1h',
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
  maxPayload: 4 * 1024 * 1024,
});

function rawDataToUint8Array(data: RawData): Uint8Array {
  if (Buffer.isBuffer(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data);
  }
  if (Array.isArray(data)) {
    const joined = Buffer.concat(data);
    return new Uint8Array(joined.buffer, joined.byteOffset, joined.byteLength);
  }
  return new Uint8Array(0);
}

wss.on('connection', (ws: AliveSocket) => {
  ws.isAlive = true;

  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (data, isBinary) => {
    if (isBinary) {
      roomManager.handleBinaryMessage(ws, rawDataToUint8Array(data));
      return;
    }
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

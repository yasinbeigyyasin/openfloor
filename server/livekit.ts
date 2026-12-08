import crypto from 'node:crypto';

export interface LiveKitServerConfig {
  url: string;
  apiKey: string;
  apiSecret: string;
  roomPrefix: string;
}

export interface LiveKitTokenClaims {
  iss: string;
  sub: string;
  name?: string;
  nbf: number;
  exp: number;
  jti: string;
  video: {
    roomJoin: boolean;
    room: string;
    canPublish: boolean;
    canSubscribe: boolean;
    canPublishData: boolean;
  };
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(input: string): Buffer {
  const padLen = (4 - (input.length % 4)) % 4;
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  return Buffer.from(b64, 'base64');
}

/**
 * Normalizes a LiveKit server URL into a valid `wss://` or `ws://` WebSocket endpoint.
 * Accepts users accidentally pasting `https://...` (auto-converted to `wss://`).
 */
export function normalizeLiveKitUrl(raw: string | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      parsed.protocol = 'wss:';
    } else if (parsed.protocol === 'http:') {
      parsed.protocol = 'ws:';
    } else if (parsed.protocol !== 'wss:' && parsed.protocol !== 'ws:') {
      return null;
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function readLiveKitConfig(env: NodeJS.ProcessEnv = process.env): LiveKitServerConfig | null {
  const url = normalizeLiveKitUrl(env.LIVEKIT_URL);
  const apiKey = env.LIVEKIT_API_KEY?.trim() || '';
  const apiSecret = env.LIVEKIT_API_SECRET?.trim() || '';
  if (!url || !apiKey || !apiSecret) return null;

  const rawPrefix = (env.LIVEKIT_ROOM_PREFIX || 'openfloor').trim().toLowerCase();
  const roomPrefix = rawPrefix.replace(/[^a-z0-9_-]/g, '').slice(0, 32) || 'openfloor';
  return { url, apiKey, apiSecret, roomPrefix };
}

export function buildLiveKitRoomName(roomId: string, prefix = 'openfloor'): string {
  const cleanRoom = roomId.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 48) || 'lobby';
  const cleanPrefix = prefix.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32) || 'openfloor';
  return `${cleanPrefix}-${cleanRoom}`;
}

/**
 * Signs an official LiveKit-compatible HS256 JWT access token using Node's built-in `node:crypto`
 * (zero extra server dependencies; works seamlessly with LiveKit Cloud AND self-hosted LiveKit).
 */
export function createLiveKitToken(opts: {
  apiKey: string;
  apiSecret: string;
  roomName: string;
  identity: string;
  name?: string;
  ttlSec?: number;
  nowSec?: number;
  canPublish?: boolean;
  canSubscribe?: boolean;
}): string {
  const nowSec = Math.floor(opts.nowSec ?? Date.now() / 1000);
  const ttlSec = Math.max(60, Math.min(86_400, Math.floor(opts.ttlSec ?? 3600 * 4)));
  const cleanName = opts.name ? opts.name.trim().slice(0, 48) : undefined;

  const header = { alg: 'HS256', typ: 'JWT' };
  const claims: LiveKitTokenClaims = {
    iss: opts.apiKey,
    sub: opts.identity,
    ...(cleanName ? { name: cleanName } : {}),
    nbf: nowSec - 5,
    exp: nowSec + ttlSec,
    jti: crypto.randomUUID(),
    video: {
      roomJoin: true,
      room: opts.roomName,
      canPublish: opts.canPublish !== false,
      canSubscribe: opts.canSubscribe !== false,
      canPublishData: false,
    },
  };

  const signingInput = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(JSON.stringify(claims))}`;
  const sig = crypto.createHmac('sha256', opts.apiSecret).update(signingInput).digest();
  return `${signingInput}.${base64UrlEncode(sig)}`;
}

/** Verifies an HS256 LiveKit JWT token signature and expiration. */
export function verifyLiveKitToken(
  token: string,
  apiSecret: string,
  nowSec = Math.floor(Date.now() / 1000),
): LiveKitTokenClaims | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [h, p, s] = parts;
  try {
    const header = JSON.parse(base64UrlDecode(h).toString('utf8')) as { alg?: string };
    if (header.alg !== 'HS256') return null;

    const expected = crypto.createHmac('sha256', apiSecret).update(`${h}.${p}`).digest();
    const actual = base64UrlDecode(s);
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
      return null;
    }

    const claims = JSON.parse(base64UrlDecode(p).toString('utf8')) as LiveKitTokenClaims;
    if (typeof claims.exp !== 'number' || claims.exp <= nowSec) return null;
    if (typeof claims.nbf === 'number' && claims.nbf > nowSec + 10) return null;
    if (!claims.iss || !claims.sub || !claims.video?.roomJoin || !claims.video?.room) return null;
    return claims;
  } catch {
    return null;
  }
}

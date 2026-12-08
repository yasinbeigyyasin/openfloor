/**
 * Ultra-lightweight binary WebSocket framing for the fallback voice relay.
 *
 * Cuts bandwidth by ~33-40% compared to Base64 JSON and eliminates JSON.parse/stringify
 * overhead on both server and clients when UDP WebRTC / LiveKit SFU is blocked.
 *
 * Frame layouts (big-endian):
 *
 * Client -> Server (type = 0x01):
 *   [0]     magic       = 0x56 ('V')
 *   [1]     frameType   = 0x01 (C2S voice chunk, codec = G.711 mu-law)
 *   [2..3]  sampleRate  = uint16 (6000..24000 Hz)
 *   [4..7]  seq         = uint32 monotonic frame sequence number
 *   [8]     targetCount = uint8 (1..24)
 *   repeat targetCount:
 *     [+0]      idLen   = uint8 (1..64)
 *     [+1..len] idUtf8  = target peer ID bytes
 *   [rest]  audioBytes  = raw G.711 mu-law payload (1..2400 bytes)
 *
 * Server -> Client (type = 0x02):
 *   [0]     magic       = 0x56 ('V')
 *   [1]     frameType   = 0x02 (S2C voice chunk, codec = G.711 mu-law)
 *   [2..3]  sampleRate  = uint16 (6000..24000 Hz)
 *   [4..7]  seq         = uint32 monotonic frame sequence number
 *   [8]     fromIdLen   = uint8 (1..64)
 *   [9..9+len] fromUtf8 = sender peer ID bytes
 *   [rest]  audioBytes  = raw G.711 mu-law payload (1..2400 bytes)
 */

export const VOICE_BIN_MAGIC = 0x56; // 'V'
export const VOICE_BIN_TYPE_C2S = 0x01;
export const VOICE_BIN_TYPE_S2C = 0x02;
export const VOICE_BIN_MAX_TARGETS = 24;
export const VOICE_BIN_MAX_ID_BYTES = 64;
export const VOICE_BIN_MAX_AUDIO_BYTES = 2400;
export const VOICE_BIN_MIN_SR = 6000;
export const VOICE_BIN_MAX_SR = 24000;

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder();

export interface DecodedClientVoiceFrame {
  sampleRate: number;
  seq: number;
  targets: string[];
  audio: Uint8Array;
}

export interface DecodedServerVoiceFrame {
  sampleRate: number;
  seq: number;
  fromId: string;
  audio: Uint8Array;
}

export function encodeClientVoiceFrame(
  targets: readonly string[],
  sampleRate: number,
  seq: number,
  audio: Uint8Array,
): Uint8Array | null {
  if (audio.byteLength === 0 || audio.byteLength > VOICE_BIN_MAX_AUDIO_BYTES) return null;

  const encodedTargets: Uint8Array[] = [];
  const seen = new Set<string>();
  let targetBytesTotal = 0;

  for (let i = 0; i < targets.length && encodedTargets.length < VOICE_BIN_MAX_TARGETS; i++) {
    const tid = targets[i];
    if (!tid || seen.has(tid)) continue;
    seen.add(tid);
    const idBytes = utf8Encoder.encode(tid);
    if (idBytes.byteLength === 0 || idBytes.byteLength > VOICE_BIN_MAX_ID_BYTES) continue;
    encodedTargets.push(idBytes);
    targetBytesTotal += 1 + idBytes.byteLength;
  }

  if (encodedTargets.length === 0) return null;

  const totalLen = 9 + targetBytesTotal + audio.byteLength;
  const out = new Uint8Array(totalLen);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);

  const clampedSr = Math.max(
    VOICE_BIN_MIN_SR,
    Math.min(VOICE_BIN_MAX_SR, Math.round(Number.isFinite(sampleRate) ? sampleRate : 16000)),
  );
  const safeSeq = Number.isFinite(seq) ? Math.max(0, Math.floor(seq)) >>> 0 : 0;

  out[0] = VOICE_BIN_MAGIC;
  out[1] = VOICE_BIN_TYPE_C2S;
  view.setUint16(2, clampedSr, false);
  view.setUint32(4, safeSeq, false);
  out[8] = encodedTargets.length;

  let offset = 9;
  for (const idBytes of encodedTargets) {
    out[offset++] = idBytes.byteLength;
    out.set(idBytes, offset);
    offset += idBytes.byteLength;
  }
  out.set(audio, offset);
  return out;
}

export function decodeClientVoiceFrame(raw: Uint8Array): DecodedClientVoiceFrame | null {
  if (raw.byteLength < 11) return null;
  if (raw[0] !== VOICE_BIN_MAGIC || raw[1] !== VOICE_BIN_TYPE_C2S) return null;

  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const sampleRate = view.getUint16(2, false);
  if (sampleRate < VOICE_BIN_MIN_SR || sampleRate > VOICE_BIN_MAX_SR) return null;
  const seq = view.getUint32(4, false);
  const targetCount = raw[8];
  if (targetCount === 0 || targetCount > VOICE_BIN_MAX_TARGETS) return null;

  let offset = 9;
  const targets: string[] = [];
  for (let i = 0; i < targetCount; i++) {
    if (offset >= raw.byteLength) return null;
    const idLen = raw[offset++];
    if (idLen === 0 || idLen > VOICE_BIN_MAX_ID_BYTES || offset + idLen > raw.byteLength) {
      return null;
    }
    targets.push(utf8Decoder.decode(raw.subarray(offset, offset + idLen)));
    offset += idLen;
  }

  const audioLen = raw.byteLength - offset;
  if (audioLen <= 0 || audioLen > VOICE_BIN_MAX_AUDIO_BYTES) return null;

  return {
    sampleRate,
    seq,
    targets,
    audio: raw.subarray(offset),
  };
}

export function encodeServerVoiceFrame(
  fromId: string,
  sampleRate: number,
  seq: number,
  audio: Uint8Array,
): Uint8Array | null {
  if (!fromId || audio.byteLength === 0 || audio.byteLength > VOICE_BIN_MAX_AUDIO_BYTES) return null;
  const idBytes = utf8Encoder.encode(fromId);
  if (idBytes.byteLength === 0 || idBytes.byteLength > VOICE_BIN_MAX_ID_BYTES) return null;

  const out = new Uint8Array(9 + idBytes.byteLength + audio.byteLength);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  const clampedSr = Math.max(
    VOICE_BIN_MIN_SR,
    Math.min(VOICE_BIN_MAX_SR, Math.round(Number.isFinite(sampleRate) ? sampleRate : 16000)),
  );
  const safeSeq = Number.isFinite(seq) ? Math.max(0, Math.floor(seq)) >>> 0 : 0;

  out[0] = VOICE_BIN_MAGIC;
  out[1] = VOICE_BIN_TYPE_S2C;
  view.setUint16(2, clampedSr, false);
  view.setUint32(4, safeSeq, false);
  out[8] = idBytes.byteLength;
  out.set(idBytes, 9);
  out.set(audio, 9 + idBytes.byteLength);
  return out;
}

export function decodeServerVoiceFrame(raw: Uint8Array): DecodedServerVoiceFrame | null {
  if (raw.byteLength < 11) return null;
  if (raw[0] !== VOICE_BIN_MAGIC || raw[1] !== VOICE_BIN_TYPE_S2C) return null;

  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const sampleRate = view.getUint16(2, false);
  if (sampleRate < VOICE_BIN_MIN_SR || sampleRate > VOICE_BIN_MAX_SR) return null;
  const seq = view.getUint32(4, false);
  const fromIdLen = raw[8];
  if (fromIdLen === 0 || fromIdLen > VOICE_BIN_MAX_ID_BYTES || 9 + fromIdLen >= raw.byteLength) {
    return null;
  }
  const fromId = utf8Decoder.decode(raw.subarray(9, 9 + fromIdLen));
  const audio = raw.subarray(9 + fromIdLen);
  if (audio.byteLength === 0 || audio.byteLength > VOICE_BIN_MAX_AUDIO_BYTES) return null;

  return {
    sampleRate,
    seq,
    fromId,
    audio,
  };
}

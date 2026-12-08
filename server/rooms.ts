import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import {
  AVATAR_COLORS,
  NEARBY_CHAT_RADIUS,
  type ChatMessage,
  type ChatScope,
  type ClientMessage,
  type CustomMapPatch,
  type LiveBoardState,
  type MapId,
  type PeerState,
  type ServerMessage,
  type UserStatus,
} from '../shared/protocol.js';
import { sanitizePhotoImageUrl } from '../shared/photoFrame.js';
import { isDrivableCarKind } from '../shared/carKinds.js';
import {
  decodeClientVoiceFrame,
  encodeServerVoiceFrame,
  VOICE_BIN_MAX_SR,
  VOICE_BIN_MIN_SR,
} from '../shared/voiceBinary.js';

const MAX_ROOM_PEERS = 60;
const MAX_CHAT_HISTORY = 40;
const MAX_LIVE_BOARDS_PER_ROOM = 24;
const MAX_BOARD_FRAME_CHARS = 280_000;
const LIVE_BOARD_KINDS = new Set<string>(['screen', 'free_whiteboard', 'chalkboard', 'media_laptop']);
const MAX_COORD_X = 20000;
const MAX_COORD_Y = 20000;
const VALID_MAPS = new Set<MapId>(['studio', 'classroom', 'garden', 'blank']);
const VALID_STATUSES = new Set<UserStatus>(['available', 'busy', 'away']);
const VALID_SCOPES = new Set<ChatScope>(['nearby', 'zone', 'all']);
const HINGED_DOOR_KINDS = new Set<string>([
  'doorway',
  'single_door',
  'double_door',
  'iron_door',
  'iron_glass_door',
  'iron_double_door',
]);

export interface RoomManagerOptions {
  /** When true, clients cannot switch maps or add/remove/edit walls, floors, or furniture; only runtime door toggles & Pride 131 driving sync. */
  playOnly?: boolean;
  /** Pre-loaded custom map automatically seeded into every newly created room. */
  lockedMap?: CustomMapPatch | null;
}

function clonePatch(patch: CustomMapPatch): CustomMapPatch {
  return JSON.parse(JSON.stringify(patch)) as CustomMapPatch;
}

/**
 * Extracts ONLY permitted live runtime deltas from `incoming` onto `base`:
 * - `doorOpen` toggles on existing hinged doors
 * - `x`, `y`, `rotation` updates on existing `pride_car` vehicles
 * Everything else (walls, floors, zones, seats, adding/removing/recoloring items) stays strictly locked to `base`.
 * Returns `null` if no valid runtime change occurred.
 */
export function applyRuntimeOnlyPatch(
  base: CustomMapPatch,
  incoming: CustomMapPatch,
): CustomMapPatch | null {
  const byId = new Map<string, CustomMapPatch['furniture'][number]>();
  for (const it of incoming.furniture) {
    byId.set(it.id, it);
  }

  let changed = false;
  const nextFurniture = base.furniture.map((cur) => {
    const inc = byId.get(cur.id);
    if (!inc || inc.kind !== cur.kind) return cur;

    if (HINGED_DOOR_KINDS.has(cur.kind)) {
      const curOpen = cur.doorOpen !== false;
      const incOpen = inc.doorOpen !== false;
      if (curOpen !== incOpen) {
        changed = true;
        return { ...cur, doorOpen: incOpen };
      }
      return cur;
    }

    if (isDrivableCarKind(cur.kind)) {
      const nx = clampFinite(inc.x, 0, MAX_COORD_X, cur.x);
      const ny = clampFinite(inc.y, 0, MAX_COORD_Y, cur.y);
      const nr =
        typeof inc.rotation === 'number' && Number.isFinite(inc.rotation)
          ? inc.rotation
          : cur.rotation ?? 0;
      const curRot = cur.rotation ?? 0;
      if (Math.abs(nx - cur.x) > 0.05 || Math.abs(ny - cur.y) > 0.05 || Math.abs(nr - curRot) > 0.002) {
        changed = true;
        return { ...cur, x: nx, y: ny, rotation: nr };
      }
      return cur;
    }

    return cur;
  });

  if (!changed) return null;
  return {
    ...base,
    furniture: nextFurniture,
  };
}

interface ClientRecord {
  ws: WebSocket;
  peer: PeerState;
  roomId: string;
  lastChatAt: number;
  lastReactionAt: number;
  lastWaveAt: number;
  lastMapUpdateAt: number;
  lastCarPoseAt: number;
  lastBoardFrameAt: number;
  voiceTokens: number;
  voiceRefillAt: number;
}

interface RoomRecord {
  id: string;
  mapId: MapId;
  customMap: CustomMapPatch | null;
  clients: Map<string, ClientRecord>;
  recentChat: ChatMessage[];
  liveBoards: Map<string, LiveBoardState>;
  liveBoardFrames: Map<string, string>;
}

export class RoomManager {
  private rooms = new Map<string, RoomRecord>();
  private socketToClient = new Map<WebSocket, ClientRecord>();
  private readonly playOnly: boolean;
  private readonly lockedMap: CustomMapPatch | null;

  constructor(opts?: RoomManagerOptions) {
    this.playOnly = Boolean(opts?.playOnly);
    this.lockedMap = opts?.lockedMap ? clonePatch(opts.lockedMap) : null;
  }

  public isPlayOnly(): boolean {
    return this.playOnly;
  }

  public getStats() {
    let totalPeers = 0;
    for (const room of this.rooms.values()) {
      totalPeers += room.clients.size;
    }
    return {
      rooms: this.rooms.size,
      peers: totalPeers,
    };
  }

  public getRoomSummary(rawRoomId: string) {
    const roomId = sanitizeRoomId(rawRoomId);
    const room = this.rooms.get(roomId);
    if (!room) {
      return { roomId, exists: false, count: 0, mapId: 'studio' as MapId };
    }
    return {
      roomId,
      exists: true,
      count: room.clients.size,
      mapId: room.mapId,
    };
  }

  /** Returns the active peer's display name if `peerId` is currently joined in `rawRoomId`, else null. */
  public getClientName(rawRoomId: string, peerId: string): string | null {
    if (!peerId || typeof peerId !== 'string') return null;
    const roomId = sanitizeRoomId(rawRoomId);
    const room = this.rooms.get(roomId);
    const client = room?.clients.get(peerId);
    return client ? client.peer.name : null;
  }

  public hasClient(rawRoomId: string, peerId: string): boolean {
    return this.getClientName(rawRoomId, peerId) !== null;
  }

  private consumeVoiceToken(client: ClientRecord): boolean {
    const now = Date.now();
    const elapsedSec = Math.max(0, (now - client.voiceRefillAt) / 1000);
    client.voiceRefillAt = now;
    // Supports 25 fps (40 ms wideband frames) + TCP burst jitter without dropping syllables
    client.voiceTokens = Math.min(20, client.voiceTokens + elapsedSec * 45);
    if (client.voiceTokens < 1) return false;
    client.voiceTokens -= 1;
    return true;
  }

  /**
   * Handles ultra-lightweight binary WebSocket voice relay frames (Layer 3 fallback).
   * Zero JSON/Base64 parsing overhead (~35-40% smaller on the wire).
   */
  public handleBinaryMessage(ws: WebSocket, raw: Uint8Array) {
    if (raw.byteLength < 11 || raw.byteLength > 4096) return;
    const client = this.socketToClient.get(ws);
    if (!client) return;
    const room = this.rooms.get(client.roomId);
    if (!room) return;

    const frame = decodeClientVoiceFrame(raw);
    if (!frame) return;
    if (!this.consumeVoiceToken(client)) return;

    const outbound = encodeServerVoiceFrame(
      client.peer.id,
      frame.sampleRate,
      frame.seq,
      frame.audio,
    );
    if (!outbound) return;
    const outBuf = Buffer.from(outbound.buffer, outbound.byteOffset, outbound.byteLength);

    const seen = new Set<string>();
    for (let i = 0; i < frame.targets.length; i++) {
      const tid = frame.targets[i];
      if (!tid || tid === client.peer.id || seen.has(tid)) continue;
      seen.add(tid);
      const target = room.clients.get(tid);
      if (target && target.ws.readyState === 1) {
        if (typeof target.ws.bufferedAmount === 'number' && target.ws.bufferedAmount > 256_000) {
          continue;
        }
        target.ws.send(outBuf);
      }
    }
  }

  public handleMessage(ws: WebSocket, raw: string) {
    if (raw.length > 3_800_000) return;

    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw) as ClientMessage;
    } catch {
      return;
    }

    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'ping') {
      this.send(ws, { type: 'pong' });
      return;
    }

    if (msg.type === 'join') {
      this.handleJoin(ws, msg);
      return;
    }

    const client = this.socketToClient.get(ws);
    if (!client) return;

    const room = this.rooms.get(client.roomId);
    if (!room) return;

    switch (msg.type) {
      case 'move': {
        const x = clampFinite(msg.x, 0, MAX_COORD_X, client.peer.x);
        const y = clampFinite(msg.y, 0, MAX_COORD_Y, client.peer.y);
        const elevM =
          typeof msg.elevM === 'number' && Number.isFinite(msg.elevM)
            ? Number(clampFinite(msg.elevM, 0, 20, client.peer.elevM ?? 0).toFixed(2))
            : client.peer.elevM;
        const jumpY =
          typeof msg.jumpY === 'number' && Number.isFinite(msg.jumpY)
            ? Number(clampFinite(msg.jumpY, 0, 1.8, 0).toFixed(2))
            : 0;
        const facing = Number.isFinite(msg.facing) ? msg.facing : client.peer.facing;
        const zoneId =
          typeof msg.zoneId === 'string' && msg.zoneId.length <= 48 ? msg.zoneId : null;
        const sittingSeatId =
          typeof msg.sittingSeatId === 'string' && msg.sittingSeatId.length <= 48
            ? msg.sittingSeatId
            : null;

        client.peer.x = x;
        client.peer.y = y;
        if (typeof elevM === 'number') client.peer.elevM = elevM;
        client.peer.jumpY = jumpY > 0.005 ? jumpY : undefined;
        client.peer.facing = facing;
        client.peer.zoneId = zoneId;
        client.peer.sittingSeatId = sittingSeatId;

        this.broadcastExcept(room, client.peer.id, {
          type: 'peer_moved',
          peerId: client.peer.id,
          x,
          y,
          ...(typeof elevM === 'number' ? { elevM } : {}),
          ...(jumpY > 0.005 ? { jumpY } : { jumpY: 0 }),
          facing,
          zoneId,
          sittingSeatId,
        });
        break;
      }

      case 'state': {
        const patch: Partial<PeerState> = {};
        if (typeof msg.micOn === 'boolean') {
          client.peer.micOn = msg.micOn;
          patch.micOn = msg.micOn;
        }
        if (typeof msg.camOn === 'boolean') {
          client.peer.camOn = msg.camOn;
          patch.camOn = msg.camOn;
        }
        if (typeof msg.screenOn === 'boolean') {
          client.peer.screenOn = msg.screenOn;
          patch.screenOn = msg.screenOn;
        }
        if (typeof msg.speaking === 'boolean') {
          client.peer.speaking = msg.speaking;
          patch.speaking = msg.speaking;
        }
        if (typeof msg.handRaised === 'boolean') {
          client.peer.handRaised = msg.handRaised;
          patch.handRaised = msg.handRaised;
        }
        if (msg.status && VALID_STATUSES.has(msg.status)) {
          client.peer.status = msg.status;
          patch.status = msg.status;
        }
        if (typeof msg.name === 'string') {
          const clean = sanitizeName(msg.name);
          if (clean) {
            client.peer.name = clean;
            patch.name = clean;
          }
        }
        if (typeof msg.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(msg.color)) {
          client.peer.color = msg.color;
          patch.color = msg.color;
        }
        if (typeof msg.emoji === 'string') {
          const cleanEmoji = sanitizeEmoji(msg.emoji);
          client.peer.emoji = cleanEmoji;
          patch.emoji = cleanEmoji;
        }

        if (Object.keys(patch).length > 0) {
          this.broadcastExcept(room, client.peer.id, {
            type: 'peer_state',
            peerId: client.peer.id,
            patch,
          });
        }
        break;
      }

      case 'chat': {
        const now = Date.now();
        if (now - client.lastChatAt < 350) return;
        client.lastChatAt = now;

        const text = typeof msg.text === 'string' ? msg.text.trim().slice(0, 500) : '';
        if (!text) return;

        let scope: ChatScope = VALID_SCOPES.has(msg.scope) ? msg.scope : 'nearby';
        if (scope === 'zone' && !client.peer.zoneId) {
          scope = 'nearby';
        }

        const chatMsg: ChatMessage = {
          id: crypto.randomUUID().slice(0, 12),
          senderId: client.peer.id,
          senderName: client.peer.name,
          senderColor: client.peer.color,
          text,
          scope,
          zoneId: scope === 'zone' ? client.peer.zoneId : null,
          timestamp: now,
        };

        if (scope === 'all') {
          room.recentChat.push(chatMsg);
          if (room.recentChat.length > MAX_CHAT_HISTORY) {
            room.recentChat.shift();
          }
          this.broadcastAll(room, { type: 'chat', message: chatMsg });
        } else if (scope === 'zone') {
          for (const target of room.clients.values()) {
            if (target.peer.id === client.peer.id || target.peer.zoneId === client.peer.zoneId) {
              this.send(target.ws, { type: 'chat', message: chatMsg });
            }
          }
        } else {
          const nearbyRadius = room.mapId === 'classroom' ? 1200 : NEARBY_CHAT_RADIUS;
          for (const target of room.clients.values()) {
            if (target.peer.id === client.peer.id) {
              this.send(target.ws, { type: 'chat', message: chatMsg });
              continue;
            }
            const dx = target.peer.x - client.peer.x;
            const dy = target.peer.y - client.peer.y;
            if (Math.hypot(dx, dy) <= nearbyRadius) {
              this.send(target.ws, { type: 'chat', message: chatMsg });
            }
          }
        }
        break;
      }

      case 'reaction': {
        const now = Date.now();
        if (now - client.lastReactionAt < 300) return;
        client.lastReactionAt = now;

        const emoji = sanitizeEmoji(msg.emoji);
        if (!emoji) return;

        this.broadcastAll(room, {
          type: 'reaction',
          event: {
            id: crypto.randomUUID().slice(0, 10),
            peerId: client.peer.id,
            emoji,
            x: client.peer.x,
            y: client.peer.y,
            timestamp: now,
          },
        });
        break;
      }

      case 'wave': {
        const now = Date.now();
        if (now - client.lastWaveAt < 1200) return;
        client.lastWaveAt = now;

        const target = room.clients.get(msg.targetId);
        if (!target || target.peer.id === client.peer.id) return;

        this.send(target.ws, {
          type: 'wave',
          fromId: client.peer.id,
          fromName: client.peer.name,
          x: client.peer.x,
          y: client.peer.y,
        });
        break;
      }

      case 'change_map': {
        if (this.playOnly) return;
        if (!VALID_MAPS.has(msg.mapId)) return;
        if (room.mapId === msg.mapId && !room.customMap) return;
        room.mapId = msg.mapId;
        room.customMap = null;
        this.broadcastAll(room, {
          type: 'map_changed',
          mapId: msg.mapId,
          byName: client.peer.name,
        });
        break;
      }

      case 'update_map': {
        const now = Date.now();
        const minGap = this.playOnly ? 80 : 90;
        if (now - client.lastMapUpdateAt < minGap) return;

        const clean = sanitizeCustomMap(msg.customMap);
        if (!clean) return;

        if (this.playOnly) {
          if (!room.customMap) return;
          const runtimePatched = applyRuntimeOnlyPatch(room.customMap, clean);
          if (!runtimePatched) return;
          client.lastMapUpdateAt = now;
          room.customMap = runtimePatched;
          this.broadcastExcept(room, client.peer.id, {
            type: 'map_updated',
            customMap: runtimePatched,
            byId: client.peer.id,
            byName: client.peer.name,
          });
          break;
        }

        client.lastMapUpdateAt = now;
        room.mapId = clean.baseMapId;
        room.customMap = clean;
        this.broadcastExcept(room, client.peer.id, {
          type: 'map_updated',
          customMap: clean,
          byId: client.peer.id,
          byName: client.peer.name,
        });
        break;
      }

      case 'car_pose': {
        // Ultra-lightweight ~110-byte live Pride 131 pose sync (replaces sending 126KB full map patches while driving!)
        const now = Date.now();
        if (msg.driving && now - client.lastCarPoseAt < 24) return;
        if (typeof msg.carId !== 'string' || !msg.carId) return;
        const carId = msg.carId.slice(0, 48);
        const cx = clampFinite(msg.x, 0, MAX_COORD_X, 500);
        const cy = clampFinite(msg.y, 0, MAX_COORD_Y, 500);
        const rot = typeof msg.rotation === 'number' && Number.isFinite(msg.rotation) ? msg.rotation : 0;
        const vx = clampFinite(msg.vx, -1200, 1200, 0);
        const vy = clampFinite(msg.vy, -1200, 1200, 0);
        const steerAngle = clampFinite(msg.steerAngle, -1.2, 1.2, 0);
        const speedMps = clampFinite(msg.speedMps, 0, 60, 0);
        const driftIntensity = clampFinite(msg.driftIntensity, 0, 1.5, 0);

        // Persist exact car corner position in room.customMap so late joiners see where it is parked
        if (room.customMap) {
          const f = room.customMap.furniture.find((it) => it.id === carId && isDrivableCarKind(it.kind));
          if (!f && this.playOnly) return;
          if (f) {
            f.x = Number((cx - f.w * 0.5).toFixed(1));
            f.y = Number((cy - f.h * 0.5).toFixed(1));
            f.rotation = rot;
          }
        }
        client.lastCarPoseAt = now;

        this.broadcastExcept(room, client.peer.id, {
          type: 'car_pose',
          carId,
          driverId: msg.driving ? client.peer.id : null,
          x: Number(cx.toFixed(1)),
          y: Number(cy.toFixed(1)),
          rotation: Number(rot.toFixed(4)),
          vx: Number(vx.toFixed(1)),
          vy: Number(vy.toFixed(1)),
          steerAngle: Number(steerAngle.toFixed(3)),
          speedMps: Number(speedMps.toFixed(2)),
          driftIntensity: Number(driftIntensity.toFixed(2)),
        });
        break;
      }

      case 'door_toggle': {
        // Ultra-lightweight ~60-byte live hinged door toggle (zero full-map payload!)
        if (typeof msg.doorId !== 'string' || !msg.doorId) return;
        const doorId = msg.doorId.slice(0, 48);
        const open = Boolean(msg.open);
        if (room.customMap) {
          const f = room.customMap.furniture.find(
            (it) => it.id === doorId && HINGED_DOOR_KINDS.has(it.kind),
          );
          if (!f && this.playOnly) return;
          if (f) {
            f.doorOpen = open;
          }
        }
        this.broadcastExcept(room, client.peer.id, {
          type: 'door_toggle',
          doorId,
          open,
          byId: client.peer.id,
        });
        break;
      }

      case 'board_set': {
        if (typeof msg.boardId !== 'string' || !msg.boardId.trim()) return;
        const boardId = msg.boardId.trim().slice(0, 64);
        if (this.playOnly && room.customMap) {
          const exists = room.customMap.furniture.some(
            (it) => it.id === boardId && LIVE_BOARD_KINDS.has(it.kind),
          );
          if (!exists) return;
        }
        const mode = msg.mode === 'screen' ? 'screen' : 'url';
        let cleanUrl: string | undefined;
        if (mode === 'url') {
          cleanUrl = sanitizeBoardUrl(msg.url);
          if (!cleanUrl) return;
        }
        if (!room.liveBoards.has(boardId) && room.liveBoards.size >= MAX_LIVE_BOARDS_PER_ROOM) {
          return;
        }
        const rawLabel = typeof msg.label === 'string' ? msg.label : '';
        const cleanLabel = rawLabel.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 80) || undefined;

        // If same presenter was streaming screen on another board, clear the old screen board cleanly
        if (mode === 'screen') {
          for (const [oldId, oldState] of room.liveBoards.entries()) {
            if (oldId !== boardId && oldState.mode === 'screen' && oldState.presenterId === client.peer.id) {
              room.liveBoards.delete(oldId);
              room.liveBoardFrames.delete(oldId);
              this.broadcastAll(room, { type: 'board_updated', boardId: oldId, state: null });
            }
          }
        } else {
          room.liveBoardFrames.delete(boardId);
        }

        const nextState: LiveBoardState = {
          boardId,
          mode,
          ...(cleanUrl ? { url: cleanUrl } : {}),
          ...(cleanLabel ? { label: cleanLabel } : {}),
          presenterId: client.peer.id,
          presenterName: client.peer.name,
          updatedAt: Date.now(),
        };
        room.liveBoards.set(boardId, nextState);
        this.broadcastAll(room, {
          type: 'board_updated',
          boardId,
          state: nextState,
        });
        break;
      }

      case 'board_clear': {
        if (typeof msg.boardId !== 'string' || !msg.boardId.trim()) return;
        const boardId = msg.boardId.trim().slice(0, 64);
        if (!room.liveBoards.has(boardId)) return;
        room.liveBoards.delete(boardId);
        room.liveBoardFrames.delete(boardId);
        this.broadcastAll(room, {
          type: 'board_updated',
          boardId,
          state: null,
        });
        break;
      }

      case 'board_frame': {
        // Lightweight JPEG/WebP fallback frame relay for NAT/mobile viewers without direct WebRTC screen stream
        const now = Date.now();
        if (now - client.lastBoardFrameAt < 260) return;
        if (typeof msg.boardId !== 'string' || !msg.boardId.trim()) return;
        const boardId = msg.boardId.trim().slice(0, 64);
        const cur = room.liveBoards.get(boardId);
        if (!cur || cur.mode !== 'screen' || cur.presenterId !== client.peer.id) return;
        if (
          typeof msg.dataUrl !== 'string' ||
          msg.dataUrl.length < 32 ||
          msg.dataUrl.length > MAX_BOARD_FRAME_CHARS ||
          !/^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(msg.dataUrl)
        ) {
          return;
        }
        client.lastBoardFrameAt = now;
        room.liveBoardFrames.set(boardId, msg.dataUrl);
        this.broadcastExcept(room, client.peer.id, {
          type: 'board_frame',
          boardId,
          presenterId: client.peer.id,
          dataUrl: msg.dataUrl,
        });
        break;
      }

      case 'signal': {
        if (typeof msg.targetId !== 'string' || !msg.payload || typeof msg.payload !== 'object') {
          return;
        }
        const target = room.clients.get(msg.targetId);
        if (!target || target.peer.id === client.peer.id) return;

        this.send(target.ws, {
          type: 'signal',
          fromId: client.peer.id,
          payload: msg.payload,
        });
        break;
      }

      case 'voice_chunk': {
        // Legacy JSON/Base64 voice relay fallback (kept for backwards compatibility alongside binary framing)
        if (
          !Array.isArray(msg.targets) ||
          msg.targets.length === 0 ||
          typeof msg.data !== 'string' ||
          msg.data.length === 0 ||
          msg.data.length > 4200
        ) {
          return;
        }
        if (!this.consumeVoiceToken(client)) return;
        const sr = clampFinite(msg.sr, VOICE_BIN_MIN_SR, VOICE_BIN_MAX_SR, 16000);
        const seq =
          typeof msg.seq === 'number' && Number.isFinite(msg.seq) ? Math.floor(msg.seq) : undefined;
        const payload = JSON.stringify({
          type: 'voice_chunk',
          fromId: client.peer.id,
          sr,
          ...(seq !== undefined ? { seq } : {}),
          data: msg.data,
        } satisfies ServerMessage);

        const maxTargets = Math.min(24, msg.targets.length);
        const seen = new Set<string>();
        for (let i = 0; i < maxTargets; i++) {
          const tid = msg.targets[i];
          if (typeof tid !== 'string' || tid === client.peer.id || seen.has(tid)) continue;
          seen.add(tid);
          const target = room.clients.get(tid);
          if (target && target.ws.readyState === 1) {
            if (typeof target.ws.bufferedAmount === 'number' && target.ws.bufferedAmount > 256_000) {
              continue;
            }
            target.ws.send(payload);
          }
        }
        break;
      }
    }
  }

  public handleDisconnect(ws: WebSocket) {
    const client = this.socketToClient.get(ws);
    if (!client) return;
    this.socketToClient.delete(ws);

    const room = this.rooms.get(client.roomId);
    if (!room) return;
    room.clients.delete(client.peer.id);

    this.broadcastAll(room, {
      type: 'peer_left',
      peerId: client.peer.id,
    });

    // Auto-clear any live screen share owned by the departing peer (URL boards stay active for everyone!)
    for (const [bid, st] of room.liveBoards.entries()) {
      if (st.mode === 'screen' && st.presenterId === client.peer.id) {
        room.liveBoards.delete(bid);
        room.liveBoardFrames.delete(bid);
        this.broadcastAll(room, { type: 'board_updated', boardId: bid, state: null });
      }
    }

    if (room.clients.size === 0) {
      this.rooms.delete(room.id);
    }
  }

  private handleJoin(ws: WebSocket, msg: Extract<ClientMessage, { type: 'join' }>) {
    // Clean up prior session if this socket re-joined
    this.handleDisconnect(ws);

    const roomId = sanitizeRoomId(msg.roomId);
    const requestedMap: MapId = VALID_MAPS.has(msg.mapId) ? msg.mapId : 'studio';

    let room = this.rooms.get(roomId);
    if (!room) {
      room = {
        id: roomId,
        mapId: this.lockedMap ? this.lockedMap.baseMapId : requestedMap,
        customMap: this.lockedMap ? clonePatch(this.lockedMap) : null,
        clients: new Map(),
        recentChat: [],
        liveBoards: new Map(),
        liveBoardFrames: new Map(),
      };
      this.rooms.set(roomId, room);
    }

    if (room.clients.size >= MAX_ROOM_PEERS) {
      this.send(ws, {
        type: 'error',
        code: 'ROOM_FULL',
        message: 'Room has reached its participant limit.',
      });
      return;
    }

    const peerId = crypto.randomUUID().slice(0, 12);
    const color =
      typeof msg.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(msg.color)
        ? msg.color
        : AVATAR_COLORS[room.clients.size % AVATAR_COLORS.length];

    const peer: PeerState = {
      id: peerId,
      name: sanitizeName(msg.name) || 'Guest',
      color,
      emoji: sanitizeEmoji(msg.emoji),
      x: clampFinite(msg.x, 80, MAX_COORD_X - 80, 1020),
      y: clampFinite(msg.y, 80, MAX_COORD_Y - 80, 680),
      ...(typeof msg.elevM === 'number' && Number.isFinite(msg.elevM)
        ? { elevM: Number(clampFinite(msg.elevM, 0, 20, 0).toFixed(2)) }
        : {}),
      facing: Math.PI / 2,
      zoneId: null,
      status: 'available',
      micOn: Boolean(msg.micOn),
      camOn: Boolean(msg.camOn),
      screenOn: false,
      speaking: false,
      handRaised: false,
      sittingSeatId: null,
    };

    const existingPeers = Array.from(room.clients.values()).map((c) => c.peer);

    const record: ClientRecord = {
      ws,
      peer,
      roomId: room.id,
      lastChatAt: 0,
      lastReactionAt: 0,
      lastWaveAt: 0,
      lastMapUpdateAt: 0,
      lastCarPoseAt: 0,
      lastBoardFrameAt: 0,
      voiceTokens: 20,
      voiceRefillAt: Date.now(),
    };

    room.clients.set(peerId, record);
    this.socketToClient.set(ws, record);

    const liveBoardsObj: Record<string, LiveBoardState> = {};
    for (const [bid, st] of room.liveBoards.entries()) {
      liveBoardsObj[bid] = st;
    }

    this.send(ws, {
      type: 'welcome',
      selfId: peerId,
      roomId: room.id,
      mapId: room.mapId,
      customMap: room.customMap,
      peers: existingPeers,
      recentChat: room.recentChat,
      liveBoards: liveBoardsObj,
    });

    // Send latest fallback frame snapshot for any active screen boards so late joiners see immediately
    for (const [bid, st] of room.liveBoards.entries()) {
      if (st.mode === 'screen') {
        const frame = room.liveBoardFrames.get(bid);
        if (frame) {
          this.send(ws, {
            type: 'board_frame',
            boardId: bid,
            presenterId: st.presenterId,
            dataUrl: frame,
          });
        }
      }
    }

    this.broadcastExcept(room, peerId, {
      type: 'peer_joined',
      peer,
    });
  }

  private broadcastAll(room: RoomRecord, msg: ServerMessage) {
    const serialized = JSON.stringify(msg);
    for (const client of room.clients.values()) {
      if (client.ws.readyState === 1) {
        client.ws.send(serialized);
      }
    }
  }

  private broadcastExcept(room: RoomRecord, exceptId: string, msg: ServerMessage) {
    const serialized = JSON.stringify(msg);
    for (const client of room.clients.values()) {
      if (client.peer.id !== exceptId && client.ws.readyState === 1) {
        client.ws.send(serialized);
      }
    }
  }

  private send(ws: WebSocket, msg: ServerMessage) {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(msg));
    }
  }
}

export function sanitizeRoomId(raw: string): string {
  const trimmed = (typeof raw === 'string' ? raw : '').trim().toLowerCase();
  const cleaned = trimmed
    .replace(/\s+/g, '-')
    .replace(/[^\p{L}\p{N}_-]/gu, '')
    .slice(0, 48);
  return cleaned || 'main-studio';
}

function sanitizeName(raw: string): string {
  return (typeof raw === 'string' ? raw : '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 28);
}

function sanitizeEmoji(raw: string): string {
  if (typeof raw !== 'string') return '';
  return Array.from(raw.trim()).slice(0, 2).join('');
}

function clampFinite(val: number, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function sanitizeBoardUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return undefined;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return undefined;
    if (!u.hostname || u.hostname.length > 253) return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

export function sanitizeCustomMap(raw: unknown): CustomMapPatch | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<CustomMapPatch>;
  const baseMapId: MapId = r.baseMapId && VALID_MAPS.has(r.baseMapId) ? r.baseMapId : 'studio';
  const lighting = r.lighting === 'sunset' || r.lighting === 'night' ? r.lighting : 'day';
  const background =
    typeof r.background === 'string' && /^#[0-9a-fA-F]{6}$/.test(r.background)
      ? r.background
      : '#E7E0D5';

  const floors = Array.isArray(r.floors)
    ? r.floors.slice(0, 250).map((f, i) => ({
        id: typeof f?.id === 'string' ? f.id.slice(0, 48) : `fl_${i}`,
        x: clampFinite(f?.x, 0, MAX_COORD_X, 64),
        y: clampFinite(f?.y, 0, MAX_COORD_Y, 64),
        w: clampFinite(f?.w, 16, MAX_COORD_X, 128),
        h: clampFinite(f?.h, 16, MAX_COORD_Y, 128),
        surface: typeof f?.surface === 'string' ? f.surface.slice(0, 24) : 'oak',
        color: typeof f?.color === 'string' ? f.color.slice(0, 32) : '#F1E6D6',
        accentColor: typeof f?.accentColor === 'string' ? f.accentColor.slice(0, 32) : undefined,
        rounded: typeof f?.rounded === 'number' ? clampFinite(f.rounded, 0, 200, 0) : undefined,
        level: (f?.level === 2 ? 2 : f?.level === 1 ? 1 : 0) as 0 | 1 | 2,
        ...(typeof f?.elevM === 'number' && Number.isFinite(f.elevM) && f.elevM > 0.005
          ? { elevM: Number(clampFinite(f.elevM, 0, 2.0, 0).toFixed(2)) }
          : {}),
      }))
    : [];

  const zones = Array.isArray(r.zones)
    ? r.zones.slice(0, 100).map((z, i) => ({
        id: typeof z?.id === 'string' ? z.id.slice(0, 48) : `zone_${i}`,
        nameFa: sanitizeName(z?.nameFa ?? '') || 'اتاق خصوصی',
        nameEn: sanitizeName(z?.nameEn ?? '') || 'Private Room',
        kind: (z?.kind === 'stage' ? 'stage' : z?.kind === 'ambient' ? 'ambient' : 'private') as
          | 'private'
          | 'stage'
          | 'ambient',
        x: clampFinite(z?.x, 0, MAX_COORD_X, 100),
        y: clampFinite(z?.y, 0, MAX_COORD_Y, 100),
        w: clampFinite(z?.w, 32, MAX_COORD_X, 180),
        h: clampFinite(z?.h, 32, MAX_COORD_Y, 180),
        color: typeof z?.color === 'string' ? z.color.slice(0, 48) : 'rgba(74, 124, 89, 0.08)',
        borderColor:
          typeof z?.borderColor === 'string' ? z.borderColor.slice(0, 48) : 'rgba(74, 124, 89, 0.5)',
        labelPos: z?.labelPos
          ? {
              x: clampFinite(z.labelPos.x, 0, MAX_COORD_X, 190),
              y: clampFinite(z.labelPos.y, 0, MAX_COORD_Y, 126),
            }
          : undefined,
        rounded: typeof z?.rounded === 'number' ? clampFinite(z.rounded, 0, 200, 0) : undefined,
      }))
    : [];

  const walls = Array.isArray(r.walls)
    ? r.walls.slice(0, 600).map((w, i) => ({
        id: typeof w?.id === 'string' ? w.id.slice(0, 48) : `wall_${i}`,
        x1: clampFinite(w?.x1, 0, MAX_COORD_X, 64),
        y1: clampFinite(w?.y1, 0, MAX_COORD_Y, 64),
        x2: clampFinite(w?.x2, 0, MAX_COORD_X, 200),
        y2: clampFinite(w?.y2, 0, MAX_COORD_Y, 64),
        thickness: clampFinite(w?.thickness, 6, 40, 14),
        material: (w?.material === 'brick' ||
        w?.material === 'cement' ||
        w?.material === 'glass' ||
        w?.material === 'hedge' ||
        w?.material === 'half'
          ? w.material
          : 'solid') as 'solid' | 'brick' | 'cement' | 'glass' | 'hedge' | 'half',
        occlusionHz: clampFinite(w?.occlusionHz, 260, 12000, 520),
        attenuation: clampFinite(w?.attenuation, 0.1, 1, 0.34),
        color:
          typeof w?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(w.color.trim())
            ? w.color.trim()
            : undefined,
        heightM: typeof w?.heightM === 'number' ? clampFinite(w.heightM, 0.8, 6.5, 2.92) : undefined,
        level: (w?.level === 2 ? 2 : w?.level === 1 ? 1 : 0) as 0 | 1 | 2,
        ...(Array.isArray(w?.plasters) && w.plasters.length > 0
          ? {
              plasters: w.plasters
                .slice(0, 24)
                .map((p: Record<string, unknown>) => {
                  const rawU1 = typeof p?.u1 === 'number' ? clampFinite(p.u1, 0, 1, 0) : 0;
                  const rawU2 = typeof p?.u2 === 'number' ? clampFinite(p.u2, 0, 1, 0) : 0;
                  const u1 = Number(Math.min(rawU1, rawU2).toFixed(4));
                  const u2 = Number(Math.max(rawU1, rawU2).toFixed(4));
                  const rawV1 = typeof p?.v1 === 'number' ? clampFinite(p.v1, 0, 1, 0) : 0;
                  const rawV2 = typeof p?.v2 === 'number' ? clampFinite(p.v2, 0, 1, 1) : 1;
                  const v1 = Number(Math.min(rawV1, rawV2).toFixed(4));
                  const v2 = Number(Math.max(rawV1, rawV2).toFixed(4));
                  const color =
                    typeof p?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.color.trim())
                      ? p.color.trim()
                      : '#F4EFE6';
                  const side = (p?.side === 'back' ? 'back' : 'front') as 'front' | 'back';
                  const finish = p?.finish === 'brick' ? ('brick' as const) : undefined;
                  return {
                    side,
                    u1,
                    u2,
                    ...(v1 > 0.001 || v2 < 0.999 ? { v1, v2 } : {}),
                    color,
                    ...(finish ? { finish } : {}),
                  };
                })
                .filter(
                  (p: { u1: number; u2: number; v1?: number; v2?: number }) =>
                    p.u2 - p.u1 >= 0.01 && (p.v2 ?? 1) - (p.v1 ?? 0) >= 0.04,
                ),
            }
          : {}),
        ...(typeof w?.winSillM === 'number' && Number.isFinite(w.winSillM)
          ? { winSillM: Number(clampFinite(w.winSillM, 0.1, 5.0, 0.86).toFixed(2)) }
          : {}),
        ...(typeof w?.winHeightM === 'number' && Number.isFinite(w.winHeightM)
          ? { winHeightM: Number(clampFinite(w.winHeightM, 0.25, 5.5, 1.45).toFixed(2)) }
          : {}),
        ...(w?.winBaseMaterial === 'brick' || w?.winBaseMaterial === 'cement' || w?.winBaseMaterial === 'solid'
          ? { winBaseMaterial: w.winBaseMaterial as 'solid' | 'brick' | 'cement' }
          : {}),
        ...(typeof w?.winFrameColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(w.winFrameColor.trim())
          ? { winFrameColor: w.winFrameColor.trim() }
          : {}),
        ...(typeof w?.baseElevM === 'number' && Number.isFinite(w.baseElevM) && w.baseElevM > 0.005
          ? { baseElevM: Number(clampFinite(w.baseElevM, 0, 2.0, 0).toFixed(2)) }
          : {}),
      }))
    : [];

  let totalPhotoChars = 0;
  const MAX_TOTAL_PHOTO_CHARS = 3_200_000;
  const furniture = Array.isArray(r.furniture)
    ? r.furniture.slice(0, 800).map((it, i) => {
        let imageUrl: string | undefined;
        if (it?.kind === 'photo_frame' && typeof it?.imageUrl === 'string') {
          const safe = sanitizePhotoImageUrl(it.imageUrl);
          if (safe && totalPhotoChars + safe.length <= MAX_TOTAL_PHOTO_CHARS) {
            totalPhotoChars += safe.length;
            imageUrl = safe;
          }
        }
        return {
          id: typeof it?.id === 'string' ? it.id.slice(0, 48) : `f_${i}`,
          kind: typeof it?.kind === 'string' ? it.kind.slice(0, 32) : 'round_table',
          x: clampFinite(it?.x, 0, MAX_COORD_X, 500),
          y: clampFinite(it?.y, 0, MAX_COORD_Y, 500),
          w: clampFinite(it?.w, 6, 2400, 64),
          h: clampFinite(it?.h, 4, 2400, 64),
          rotation: typeof it?.rotation === 'number' && Number.isFinite(it.rotation) ? it.rotation : 0,
          color: typeof it?.color === 'string' ? it.color.slice(0, 32) : undefined,
          accent: typeof it?.accent === 'string' ? it.accent.slice(0, 32) : undefined,
          solid: Boolean(it?.solid),
          level: (it?.level === 2 ? 2 : it?.level === 1 ? 1 : 0) as 0 | 1 | 2,
          ...(typeof it?.baseElevM === 'number' && Number.isFinite(it.baseElevM) && it.baseElevM > 0.001
            ? { baseElevM: Number(clampFinite(it.baseElevM, 0, 6, 0).toFixed(2)) }
            : {}),
          ...(typeof it?.heightM === 'number' && Number.isFinite(it.heightM) && it.heightM > 0.05
            ? { heightM: Number(clampFinite(it.heightM, 0.08, 6.5, 1.2).toFixed(2)) }
            : {}),
          ...(typeof it?.mountY === 'number' && Number.isFinite(it.mountY) && it.mountY >= 0
            ? { mountY: Number(clampFinite(it.mountY, 0, 5.0, 0.95).toFixed(2)) }
            : {}),
          ...(typeof it?.doorOpen === 'boolean' ? { doorOpen: it.doorOpen } : {}),
          ...(imageUrl ? { imageUrl } : {}),
        };
      })
    : [];

  const seats = Array.isArray(r.seats)
    ? r.seats.slice(0, 400).map((s, i) => ({
        id: typeof s?.id === 'string' ? s.id.slice(0, 48) : `seat_${i}`,
        x: clampFinite(s?.x, 0, MAX_COORD_X, 500),
        y: clampFinite(s?.y, 0, MAX_COORD_Y, 500),
        facing: typeof s?.facing === 'number' && Number.isFinite(s.facing) ? s.facing : 0,
        color: typeof s?.color === 'string' ? s.color.slice(0, 32) : '#46423D',
        style: (s?.style === 'stool' ||
        s?.style === 'lounge' ||
        s?.style === 'cushion' ||
        s?.style === 'wood'
          ? s.style
          : 'office') as 'office' | 'stool' | 'lounge' | 'cushion' | 'wood',
        level: (s?.level === 2 ? 2 : s?.level === 1 ? 1 : 0) as 0 | 1 | 2,
      }))
    : [];

  return {
    baseMapId,
    nameFa: sanitizeName(r.nameFa ?? '') || 'فضای سفارشی',
    nameEn: sanitizeName(r.nameEn ?? '') || 'Custom Space',
    lighting,
    background,
    floors,
    zones,
    walls,
    furniture,
    seats,
  };
}

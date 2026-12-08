import type { LightingMood } from '../../shared/protocol';
import type { FloorRegion, MapDefinition, StoryLevel, WallSegment } from '../maps/types';
import { getStoryBaseY } from './geometry';
import { findEnclosedRoomAt, type RoomCullingIndex } from './roomCulling';

export type IndoorLightingMode = 'dim' | 'moody' | 'bright';
export type LightingQualityTier = 'eco' | 'balanced' | 'high';

export interface IndoorRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  level: StoryLevel;
  heightM?: number;
  id?: string;
}

export interface GlassWindowSpan {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  cx: number;
  cy: number;
  nx: number; // unit normal pointing inward/sideways
  ny: number;
  lenPx: number;
  level: StoryLevel;
  baseElevM: number;
}

export interface CeilingLightAnchor {
  xPx: number;
  yPx: number;
  ceilYM: number;
  wPx: number;
  dPx: number;
  level: StoryLevel;
  kind: 'hallway' | 'classroom';
  roomId?: string;
}

export interface WindowLightPool {
  xPx: number;
  yPx: number;
  floorYM: number;
  angleRad: number;
  widthPx: number;
  depthPx: number;
  level: StoryLevel;
}

export interface IndoorLightingIndex {
  mapId: string;
  roofRects: IndoorRect[];
  upperFloorRects: IndoorRect[];
  interiorFloorRects: IndoorRect[];
  solidWallsByLevel: Map<StoryLevel, WallSegment[]>;
  glassWindows: GlassWindowSpan[];
  roomIndex: RoomCullingIndex | null;
  ceilingLights: CeilingLightAnchor[];
  windowPools: WindowLightPool[];
}

export interface IndoorSample {
  /** 0 = bright open sky/courtyard, 1 = deep dim enclosed room/hallway */
  indoor: number;
  /** True when directly covered by a roof_slab or an upper-story floor slab */
  isCovered: boolean;
  /** True when inside a room whose doors are all currently closed */
  inClosedRoom: boolean;
  /** 0..1 proximity boost near a glass window or open exterior door */
  nearWindow: number;
  roomKind: 'outdoor' | 'hallway' | 'classroom';
  roomId: string | null;
}

export interface LightingRigTargets {
  hemiIntensity: number;
  hemiSkyHex: string;
  hemiGroundHex: string;
  sunIntensity: number;
  fillIntensity: number;
  envIntensity: number;
  exposure: number;
  fogNear: number;
  fogFar: number;
  fogHex: string;
  cameraFar: number;
  /** Gentle short-range fill attached near camera/player when indoors so dark classrooms stay readable */
  playerFillIntensity: number;
  playerFillHex: string;
  /** Intensity multiplier for the pooled indoor ceiling PointLights */
  ceilingPoolIntensity: number;
  /** Intensity multiplier for baked window floor light pools */
  windowPoolOpacity: number;
}

export interface AdaptiveDprState {
  currentDpr: number;
  emaFps: number;
  lowFpsSec: number;
  highFpsSec: number;
  cooldownSec: number;
}

export interface DeviceCapabilityProbe {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  devicePixelRatio?: number;
  isCoarsePointer?: boolean;
  userAgent?: string;
  rendererName?: string;
}

const OUTDOOR_SURFACES = new Set(['grass', 'asphalt', 'sand', 'water', 'dirt', 'gravel', 'cement_tile']);

function isInteriorFloor(fl: FloorRegion): boolean {
  if (fl.id === 'base-floor') return false;
  // Huge background base slabs are always outdoor world ground
  if (fl.w >= 4000 && fl.h >= 4000) return false;
  if (OUTDOOR_SURFACES.has(fl.surface)) return false;
  // On upper stories, non-outdoor floors like terrazzo/wood/ceramic/carpet are building decks
  if ((fl.level ?? 0) >= 1) return true;
  // Ground-floor stone stoops/huge slabs vs indoor terrazzo/wood/ceramic/carpet/marble
  if (fl.surface === 'stone' && fl.w * fl.h > 1_200_000) return false;
  return true;
}

function pointInRect(x: number, y: number, r: IndoorRect, pad = 0): boolean {
  return x >= r.x1 - pad && x <= r.x2 + pad && y >= r.y1 - pad && y <= r.y2 + pad;
}

function distToSegmentSq(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-6) return (px - x1) ** 2 + (py - y1) ** 2;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const qx = x1 + t * dx;
  const qy = y1 + t * dy;
  return (px - qx) ** 2 + (py - qy) ** 2;
}

function normalizeLevel(lvl: number | undefined): StoryLevel {
  return lvl === 2 ? 2 : lvl === 1 ? 1 : 0;
}

/**
 * Counts how many of the 4 cardinal directions (E, W, S, N) hit a solid wall within `maxDistPx`.
 * Used to identify unroofed upper-story school hallways cleanly without allocating arrays.
 */
function countSurroundingWalls(
  walls: WallSegment[],
  px: number,
  py: number,
  maxDistPx: number,
): number {
  let hitE = false;
  let hitW = false;
  let hitS = false;
  let hitN = false;
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (w.material === 'hedge' || w.material === 'half') continue;
    const minX = Math.min(w.x1, w.x2);
    const maxX = Math.max(w.x1, w.x2);
    const minY = Math.min(w.y1, w.y2);
    const maxY = Math.max(w.y1, w.y2);

    // Quick AABB check for E/W ray (y = py)
    if ((!hitE || !hitW) && py >= minY - 10 && py <= maxY + 10) {
      const dy = w.y2 - w.y1;
      if (Math.abs(dy) > 12) {
        const t = (py - w.y1) / dy;
        if (t >= -0.05 && t <= 1.05) {
          const ix = w.x1 + t * (w.x2 - w.x1);
          const dx = ix - px;
          if (dx > 6 && dx <= maxDistPx) hitE = true;
          else if (dx < -6 && -dx <= maxDistPx) hitW = true;
        }
      }
    }
    // Quick AABB check for S/N ray (x = px)
    if ((!hitS || !hitN) && px >= minX - 10 && px <= maxX + 10) {
      const dx = w.x2 - w.x1;
      if (Math.abs(dx) > 12) {
        const t = (px - w.x1) / dx;
        if (t >= -0.05 && t <= 1.05) {
          const iy = w.y1 + t * (w.y2 - w.y1);
          const dy = iy - py;
          if (dy > 6 && dy <= maxDistPx) hitS = true;
          else if (dy < -6 && -dy <= maxDistPx) hitN = true;
        }
      }
    }
    if (hitE && hitW && hitS && hitN) return 4;
  }
  return (hitE ? 1 : 0) + (hitW ? 1 : 0) + (hitS ? 1 : 0) + (hitN ? 1 : 0);
}

/**
 * Builds a fast spatial index of roofs, interior floors, glass windows, ceiling fluorescent light
 * anchors and baked window light pools once during `rebuildMap`.
 */
export function buildIndoorLightingIndex(
  map: MapDefinition,
  roomIndex: RoomCullingIndex | null,
): IndoorLightingIndex {
  const roofRects: IndoorRect[] = [];
  const upperFloorRects: IndoorRect[] = [];
  const interiorFloorRects: IndoorRect[] = [];
  const solidWallsByLevel = new Map<StoryLevel, WallSegment[]>([
    [0, []],
    [1, []],
    [2, []],
  ]);
  const glassWindows: GlassWindowSpan[] = [];

  for (const fl of map.floors) {
    const lvl = normalizeLevel(fl.level);
    const rect: IndoorRect = {
      x1: fl.x,
      y1: fl.y,
      x2: fl.x + fl.w,
      y2: fl.y + fl.h,
      level: lvl,
      id: fl.id,
    };
    if (lvl >= 1) upperFloorRects.push(rect);
    if (isInteriorFloor(fl)) interiorFloorRects.push(rect);
  }

  for (const f of map.furniture) {
    if (f.kind !== 'roof_slab') continue;
    const lvl = normalizeLevel(f.level);
    roofRects.push({
      x1: f.x,
      y1: f.y,
      x2: f.x + f.w,
      y2: f.y + f.h,
      level: lvl,
      heightM: typeof f.heightM === 'number' && Number.isFinite(f.heightM) ? f.heightM : undefined,
      id: f.id,
    });
  }

  for (const w of map.walls) {
    const lvl = normalizeLevel(w.level);
    solidWallsByLevel.get(lvl)!.push(w);
    if (w.material === 'glass') {
      const dx = w.x2 - w.x1;
      const dy = w.y2 - w.y1;
      const lenPx = Math.hypot(dx, dy);
      if (lenPx < 24) continue;
      // Normal perpendicular to glass span
      let nx = -dy / lenPx;
      let ny = dx / lenPx;
      const cx = (w.x1 + w.x2) * 0.5;
      const cy = (w.y1 + w.y2) * 0.5;
      // Point normal toward interior floor if one side is interior
      const sideA = interiorFloorRects.some((r) => r.level === lvl && pointInRect(cx + nx * 48, cy + ny * 48, r));
      const sideB = interiorFloorRects.some((r) => r.level === lvl && pointInRect(cx - nx * 48, cy - ny * 48, r));
      if (!sideA && sideB) {
        nx = -nx;
        ny = -ny;
      }
      glassWindows.push({
        x1: w.x1,
        y1: w.y1,
        x2: w.x2,
        y2: w.y2,
        cx,
        cy,
        nx,
        ny,
        lenPx,
        level: lvl,
        baseElevM: typeof w.baseElevM === 'number' ? w.baseElevM : getStoryBaseY(map, lvl),
      });
    }
  }

  // Generate low-cost fluorescent ceiling light troffer anchors under each roof_slab
  const ceilingLights: CeilingLightAnchor[] = [];
  const s1 = getStoryBaseY(map, 1);
  const s2 = getStoryBaseY(map, 2);

  for (const r of roofRects) {
    const rw = r.x2 - r.x1;
    const rd = r.y2 - r.y1;
    if (rw < 90 || rd < 90) continue;
    const defaultRoofY = r.level === 1 ? Math.max(2.98, s2 - s1) : Math.max(2.98, s1);
    const roofLocalH =
      typeof r.heightM === 'number' && r.heightM >= 1.5 && r.heightM <= 6.5 ? r.heightM : defaultRoofY;
    const baseY = getStoryBaseY(map, r.level);
    const isCovered = upperFloorRects.some(
      (uf) => uf.level > r.level && pointInRect((r.x1 + r.x2) * 0.5, (r.y1 + r.y2) * 0.5, uf),
    );
    const slabThick =
      isCovered || (r.level !== 2 && roofLocalH < defaultRoofY - 0.05) ? 0.06 : 0.18;
    const ceilYM = baseY + roofLocalH - slabThick - 0.015;

    const isHall =
      (r.id && /hall|corridor|entry/i.test(r.id)) ||
      Math.max(rw, rd) / Math.max(1, Math.min(rw, rd)) >= 2.1;

    // Place fixtures along the longer axis (~280–340px apart in hallways, 1–2 per classroom)
    if (isHall) {
      const vertical = rd >= rw;
      const span = vertical ? rd : rw;
      const count = Math.max(1, Math.min(5, Math.round(span / 310)));
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count;
        const xPx = vertical ? (r.x1 + r.x2) * 0.5 : r.x1 + rw * t;
        const yPx = vertical ? r.y1 + rd * t : (r.y1 + r.y2) * 0.5;
        ceilingLights.push({
          xPx,
          yPx,
          ceilYM,
          wPx: vertical ? 24 : 74,
          dPx: vertical ? 74 : 24,
          level: r.level,
          kind: 'hallway',
        });
      }
    } else {
      const cols = rw >= 520 ? 2 : 1;
      const rows = rd >= 460 ? 2 : 1;
      const midRoom = roomIndex
        ? findEnclosedRoomAt(roomIndex, r.level, (r.x1 + r.x2) * 0.5, (r.y1 + r.y2) * 0.5, 1)
        : null;
      for (let ry = 0; ry < rows; ry++) {
        for (let cx = 0; cx < cols; cx++) {
          const xPx = r.x1 + rw * ((cx + 0.5) / cols);
          const yPx = r.y1 + rd * ((ry + 0.5) / rows);
          ceilingLights.push({
            xPx,
            yPx,
            ceilYM,
            wPx: 68,
            dPx: 22,
            level: r.level,
            kind: 'classroom',
            roomId: midRoom?.id,
          });
        }
      }
    }
  }

  // Generate soft fake floor sunlight/daylight pools inward from glass windows
  const windowPools: WindowLightPool[] = [];
  for (const gw of glassWindows) {
    // Only project pools onto interior floors (skip glass dividers floating outside)
    const testX = gw.cx + gw.nx * 52;
    const testY = gw.cy + gw.ny * 52;
    const hitsInterior = interiorFloorRects.some((r) => r.level === gw.level && pointInRect(testX, testY, r));
    if (!hitsInterior) continue;
    const depthPx = Math.min(185, Math.max(95, gw.lenPx * 0.85));
    const widthPx = Math.min(240, Math.max(44, gw.lenPx * 0.92));
    windowPools.push({
      xPx: gw.cx + gw.nx * (depthPx * 0.52),
      yPx: gw.cy + gw.ny * (depthPx * 0.52),
      floorYM: gw.baseElevM + 0.022,
      angleRad: Math.atan2(gw.ny, gw.nx),
      widthPx,
      depthPx,
      level: gw.level,
    });
  }

  return {
    mapId: map.id,
    roofRects,
    upperFloorRects,
    interiorFloorRects,
    solidWallsByLevel,
    glassWindows,
    roomIndex,
    ceilingLights,
    windowPools,
  };
}

/**
 * Samples how enclosed/dim a world point `(xPx, yPx, level)` is.
 * Runs in O(few rects) with zero heap allocations inside the 60fps loop.
 */
export function sampleIndoorLighting(
  index: IndoorLightingIndex,
  xPx: number,
  yPx: number,
  level: StoryLevel,
  isDoorOpen?: (doorId: string) => boolean,
): IndoorSample {
  let underRoof = false;
  for (let i = 0; i < index.roofRects.length; i++) {
    const r = index.roofRects[i];
    if (r.level === level && pointInRect(xPx, yPx, r, 4)) {
      underRoof = true;
      break;
    }
  }

  let underUpperFloor = false;
  if (!underRoof) {
    for (let i = 0; i < index.upperFloorRects.length; i++) {
      const r = index.upperFloorRects[i];
      if (r.level > level && pointInRect(xPx, yPx, r, 4)) {
        underUpperFloor = true;
        break;
      }
    }
  }
  const isCovered = underRoof || underUpperFloor;

  let onInteriorFloor = false;
  for (let i = 0; i < index.interiorFloorRects.length; i++) {
    const r = index.interiorFloorRects[i];
    if (r.level === level && pointInRect(xPx, yPx, r, 2)) {
      onInteriorFloor = true;
      break;
    }
  }

  // Built-in enclosed classroom preset is always an indoor building interior
  if (index.mapId === 'classroom' && xPx >= 500 && xPx <= 1560 && yPx >= 320 && yPx <= 1300) {
    const isHall = yPx >= 952;
    return {
      indoor: isHall ? 0.86 : 0.72,
      isCovered: true,
      inClosedRoom: false,
      nearWindow: yPx < 480 ? 0.65 : 0.15,
      roomKind: isHall ? 'hallway' : 'classroom',
      roomId: null,
    };
  }

  const room = index.roomIndex
    ? findEnclosedRoomAt(index.roomIndex, level, xPx, yPx, 1)
    : null;

  let anyDoorOpen = false;
  if (room && room.doorIds.length > 0 && isDoorOpen) {
    for (let i = 0; i < room.doorIds.length; i++) {
      if (isDoorOpen(room.doorIds[i])) {
        anyDoorOpen = true;
        break;
      }
    }
  }
  const inClosedRoom = room !== null && !anyDoorOpen;

  // Proximity to nearest glass window on the same level (smooth brightening near daylight glass)
  let nearWindow = 0;
  const maxWinR = 230;
  const maxWinRSq = maxWinR * maxWinR;
  for (let i = 0; i < index.glassWindows.length; i++) {
    const gw = index.glassWindows[i];
    if (gw.level !== level) continue;
    const dSq = distToSegmentSq(xPx, yPx, gw.x1, gw.y1, gw.x2, gw.y2);
    if (dSq < maxWinRSq) {
      const f = 1 - Math.sqrt(dSq) / maxWinR;
      if (f > nearWindow) nearWindow = f;
    }
  }

  if (room) {
    // Classroom / enclosed interior room
    const base = inClosedRoom ? (isCovered ? 0.96 : 0.86) : isCovered ? 0.84 : 0.72;
    const indoor = Math.max(0.45, Math.min(1, base - nearWindow * 0.2));
    return {
      indoor,
      isCovered,
      inClosedRoom,
      nearWindow,
      roomKind: 'classroom',
      roomId: room.id,
    };
  }

  if (isCovered) {
    // Covered hallway / foyer / stairwell under roof_slab or upper floor slab
    const base = onInteriorFloor ? 0.88 : 0.66;
    const indoor = Math.max(0.35, Math.min(0.95, base - nearWindow * 0.22));
    return {
      indoor,
      isCovered: true,
      inClosedRoom: false,
      nearWindow,
      roomKind: 'hallway',
      roomId: null,
    };
  }

  if (onInteriorFloor) {
    // Unroofed upper-story hallway or interior room deck bounded by building walls
    const lvlWalls = index.solidWallsByLevel.get(level) ?? [];
    const surrounded = countSurroundingWalls(lvlWalls, xPx, yPx, 360);
    if (surrounded >= 2) {
      const base = surrounded >= 3 ? 0.78 : 0.64;
      const indoor = Math.max(0.3, Math.min(0.88, base - nearWindow * 0.2));
      return {
        indoor,
        isCovered: false,
        inClosedRoom: false,
        nearWindow,
        roomKind: 'hallway',
        roomId: null,
      };
    }
  }

  return {
    indoor: 0,
    isCovered: false,
    inClosedRoom: false,
    nearWindow: 0,
    roomKind: 'outdoor',
    roomId: null,
  };
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Computes smooth target values for all scene lights, IBL environment, exposure, fog & camera far plane.
 * Keeps outdoor courtyards crisp and sunny while dimming hallways & classrooms naturally with ZERO extra FPS cost.
 */
export function computeLightingRigTargets(opts: {
  mood: LightingMood;
  indoor: number;
  nearWindow: number;
  inClosedRoom: boolean;
  isCovered: boolean;
  isOpenWorld: boolean;
  isGarden: boolean;
  isClassroom: boolean;
  shadowsEnabled: boolean;
  quality: LightingQualityTier;
  mode: IndoorLightingMode;
  buildMode: boolean;
}): LightingRigTargets {
  const { mood, isOpenWorld, isGarden, isClassroom, shadowsEnabled, quality, mode, buildMode } = opts;

  // Keep Build Mode bright so editing walls/furniture is always effortless
  const modeStrength =
    buildMode || mode === 'bright' ? 0 : mode === 'moody' ? 1.18 : 1.0;
  const rawIndoor = Math.max(0, Math.min(1, opts.indoor));
  const t = Math.max(0, Math.min(1, rawIndoor * modeStrength));
  const winBoost = Math.max(0, Math.min(1, opts.nearWindow)) * 0.14;
  const isEco = quality === 'eco';

  if (mood === 'night') {
    const outFogNear = isOpenWorld ? 105 : 42;
    const outFogFar = isOpenWorld ? 330 : 122;
    return {
      hemiIntensity: lerpNum(0.36, 0.14 + winBoost * 0.2, t),
      hemiSkyHex: t > 0.35 ? '#26344C' : '#3C547A',
      hemiGroundHex: t > 0.35 ? '#16171C' : '#252630',
      sunIntensity: shadowsEnabled ? lerpNum(0.55, 0.28, t) : lerpNum(0.55, 0.16, t),
      fillIntensity: isEco ? 0 : lerpNum(0.24, 0.04, t),
      envIntensity: isEco ? 0 : lerpNum(0.24, 0.07, t),
      exposure: lerpNum(1.08, mode === 'moody' ? 0.78 : 0.88, t),
      fogNear: lerpNum(outFogNear, 14, t),
      fogFar: lerpNum(outFogFar, 62, t),
      fogHex: t > 0.45 ? '#121824' : '#182235',
      cameraFar: opts.inClosedRoom && opts.isCovered && !buildMode ? 95 : isOpenWorld ? 720 : 420,
      playerFillIntensity: t > 0.1 ? t * (mode === 'moody' ? 0.95 : 1.35) : 0,
      playerFillHex: '#E8D7B9',
      ceilingPoolIntensity: mode === 'moody' ? 2.1 : 3.2,
      windowPoolOpacity: 0.08,
    };
  }

  if (mood === 'sunset') {
    const outFogNear = isOpenWorld ? 115 : 46;
    const outFogFar = isOpenWorld ? 360 : 128;
    return {
      hemiIntensity: lerpNum(0.58, (mode === 'moody' ? 0.18 : 0.24) + winBoost * 0.5, t),
      hemiSkyHex: t > 0.35 ? '#8F7A70' : '#FFD8B2',
      hemiGroundHex: t > 0.35 ? '#352D28' : '#6E574C',
      sunIntensity: shadowsEnabled ? lerpNum(1.52, 1.18, t) : lerpNum(1.52, 0.38, t),
      fillIntensity: isEco ? 0 : lerpNum(0.32, 0.05, t),
      envIntensity: isEco ? 0 : lerpNum(0.42, 0.1, t),
      exposure: lerpNum(1.02, mode === 'moody' ? 0.76 : 0.85, t),
      fogNear: lerpNum(outFogNear, 18, t),
      fogFar: lerpNum(outFogFar, 78, t),
      fogHex: t > 0.45 ? '#5E514A' : '#E5BE9E',
      cameraFar: opts.inClosedRoom && opts.isCovered && !buildMode ? 110 : isOpenWorld ? 760 : 460,
      playerFillIntensity: t > 0.1 ? t * (mode === 'moody' ? 0.85 : 1.2) : 0,
      playerFillHex: '#F2DEC0',
      ceilingPoolIntensity: mode === 'moody' ? 2.0 : 2.9,
      windowPoolOpacity: 0.24,
    };
  }

  // Day mood (default): crisp bright sun outdoors, genuinely dim & atmospheric hallways/classrooms indoors!
  const outFogCol = isOpenWorld ? '#D9E5EA' : isGarden ? '#D8E6DF' : '#E7E4DC';
  const outFogNear = isOpenWorld ? 130 : isClassroom ? 46 : 52;
  const outFogFar = isOpenWorld ? 390 : isClassroom ? 128 : 138;
  const dimHemi = mode === 'moody' ? 0.19 : 0.26;
  const dimEnv = mode === 'moody' ? 0.09 : 0.14;
  const dimExp = mode === 'moody' ? 0.77 : 0.86;
  return {
    hemiIntensity: lerpNum(0.66, dimHemi + winBoost * 0.55, t),
    hemiSkyHex: t > 0.35 ? '#9FB2C6' : '#F2F7FF',
    hemiGroundHex: t > 0.35 ? '#48433B' : '#CEBCA4',
    // When shadows are ON, keep sun beam vivid so daylight slices crisply through open doors & glass windows.
    // When shadows are OFF (eco), dial down direct sun indoors so covered rooms stay genuinely dim!
    sunIntensity: shadowsEnabled
      ? lerpNum(1.88, 1.52, t)
      : lerpNum(1.88, mode === 'moody' ? 0.32 : 0.46, t),
    fillIntensity: isEco ? 0 : lerpNum(0.42, 0.06, t),
    envIntensity: isEco ? 0 : lerpNum(0.52, dimEnv, t),
    exposure: lerpNum(1.06, dimExp, t),
    fogNear: lerpNum(outFogNear, 20, t),
    fogFar: lerpNum(outFogFar, 88, t),
    fogHex: t > 0.45 ? '#6B727B' : outFogCol,
    cameraFar: opts.inClosedRoom && opts.isCovered && !buildMode ? 115 : isOpenWorld ? 780 : 480,
    playerFillIntensity: t > 0.1 ? t * (mode === 'moody' ? 0.75 : 1.15) : 0,
    playerFillHex: '#EFEBE0',
    ceilingPoolIntensity: mode === 'moody' ? 1.55 : 2.35,
    windowPoolOpacity: 0.28,
  };
}

/**
 * Automatically selects an optimal graphics preset for first-time visitors based on CPU cores,
 * RAM, touch/mobile screen class, and software/integrated GPU hints.
 */
export function detectRecommendedDeviceQuality(probe?: DeviceCapabilityProbe): {
  quality: LightingQualityTier;
  isMobile: boolean;
  preferAntialias: boolean;
  recommendedFpsCap: 0 | 30 | 60;
} {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const win = typeof window !== 'undefined' ? window : undefined;

  const cores = probe?.hardwareConcurrency ?? nav?.hardwareConcurrency ?? 4;
  const mem =
    probe?.deviceMemory ??
    ((nav as (Navigator & { deviceMemory?: number }) | undefined)?.deviceMemory ?? 4);
  const dpr = probe?.devicePixelRatio ?? win?.devicePixelRatio ?? 1;
  const ua = probe?.userAgent ?? nav?.userAgent ?? '';
  const coarse =
    probe?.isCoarsePointer ??
    Boolean(win?.matchMedia && win.matchMedia('(pointer: coarse)').matches);
  const isMobile = coarse || /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const gpu = probe?.rendererName ?? '';
  const isSoftwareGpu = /SwiftShader|llvmpipe|Software|Microsoft Basic Render/i.test(gpu);
  const isWeakGpu = isSoftwareGpu || /Mali-4|Mali-T|Adreno \(TM\) [345]|PowerVR|Intel\(R\) HD Graphics [2345]/i.test(gpu);

  if (isWeakGpu || mem <= 2 || cores <= 2 || (isMobile && (cores <= 4 || mem <= 4))) {
    return {
      quality: 'eco',
      isMobile,
      preferAntialias: false,
      recommendedFpsCap: isMobile ? 60 : 0,
    };
  }
  if (!isMobile && cores >= 8 && mem >= 8) {
    return {
      quality: 'high',
      isMobile: false,
      preferAntialias: true,
      recommendedFpsCap: 0,
    };
  }
  return {
    quality: 'balanced',
    isMobile,
    // On high-DPI mobile phones (>=2x), turning off MSAA gives huge tile-memory bandwidth savings!
    preferAntialias: !(isMobile && dpr >= 2),
    recommendedFpsCap: isMobile ? 60 : 0,
  };
}

export function createAdaptiveDprState(initialDpr: number): AdaptiveDprState {
  return {
    currentDpr: Math.max(0.5, initialDpr),
    emaFps: 60,
    lowFpsSec: 0,
    highFpsSec: 0,
    cooldownSec: 0.6,
  };
}

/**
 * Fast, smooth hysteresis-based dynamic pixel-ratio controller (inspired by adaptive dt scaling).
 * - Smooths real (unclamped) frame time via EMA so a single GC/compile hitch never drops resolution.
 * - Drops pixelRatio promptly in quantized steps when sustained FPS dips below ~88% of `targetFps`
 *   (e.g. < 52.8 FPS at 60Hz, or < 26.4 FPS when capped at 30 FPS) to stay silky-smooth on weak GPUs.
 * - Gently recovers toward `baseDpr` once FPS holds comfortably above ~96% of `targetFps`.
 * - Returns the new DPR ONLY when a meaningful change (>= 0.04) is warranted, avoiding per-frame
 *   canvas reallocations.
 */
export function stepAdaptiveDpr(
  state: AdaptiveDprState,
  dtSec: number,
  baseDpr: number,
  minDpr = 0.52,
  enabled = true,
  targetFps = 60,
): number | null {
  const safeBase = Math.max(minDpr, Math.min(2, Number.isFinite(baseDpr) ? baseDpr : 1));
  if (!enabled) {
    state.lowFpsSec = 0;
    state.highFpsSec = 0;
    if (Math.abs(state.currentDpr - safeBase) > 0.01) {
      state.currentDpr = Number(safeBase.toFixed(2));
      return state.currentDpr;
    }
    return null;
  }
  if (!Number.isFinite(dtSec) || dtSec <= 0.001 || dtSec > 0.4) return null;

  // Keep currentDpr clamped if baseDpr was reduced manually
  if (state.currentDpr > safeBase + 0.01) {
    state.currentDpr = Number(safeBase.toFixed(2));
    return state.currentDpr;
  }

  const safeTarget = targetFps === 30 ? 30 : 60;
  const lowFpsGate = safeTarget * 0.88;   // 52.8 FPS @ 60Hz, 26.4 FPS @ 30Hz
  const highFpsGate = safeTarget * 0.96;  // 57.6 FPS @ 60Hz, 28.8 FPS @ 30Hz

  const instFps = Math.min(120, 1 / dtSec);
  // Responsive ~220ms time-constant EMA ignores single-frame hitches while reacting quickly to real slowdowns
  const alpha = 1 - Math.exp(-dtSec * 4.5);
  state.emaFps += (instFps - state.emaFps) * alpha;

  if (state.cooldownSec > 0) {
    state.cooldownSec = Math.max(0, state.cooldownSec - dtSec);
    return null;
  }

  if (state.emaFps < lowFpsGate && state.currentDpr > minDpr + 0.015) {
    state.lowFpsSec += dtSec;
    state.highFpsSec = 0;
    const ratio = state.emaFps / safeTarget;
    const holdNeeded = ratio < 0.55 ? 0.24 : 0.42;
    if (state.lowFpsSec >= holdNeeded) {
      const step = ratio < 0.48 ? 0.14 : ratio < 0.72 ? 0.09 : 0.06;
      const next = Number(Math.max(minDpr, state.currentDpr - step).toFixed(2));
      state.lowFpsSec = 0;
      state.cooldownSec = ratio < 0.55 ? 0.36 : 0.48;
      if (Math.abs(next - state.currentDpr) >= 0.04 || (next === minDpr && state.currentDpr > minDpr + 0.015)) {
        state.currentDpr = next;
        return next;
      }
    }
  } else if (state.emaFps >= highFpsGate && state.currentDpr < safeBase - 0.015) {
    state.highFpsSec += dtSec;
    state.lowFpsSec = 0;
    if (state.highFpsSec >= 2.2) {
      const next = Number(Math.min(safeBase, state.currentDpr + 0.05).toFixed(2));
      state.highFpsSec = 0;
      state.cooldownSec = 1.8;
      if (Math.abs(next - state.currentDpr) >= 0.04 || (next === safeBase && state.currentDpr < safeBase - 0.015)) {
        state.currentDpr = next;
        return next;
      }
    }
  } else {
    state.lowFpsSec = Math.max(0, state.lowFpsSec - dtSec * 0.6);
    state.highFpsSec = Math.max(0, state.highFpsSec - dtSec * 0.6);
  }
  return null;
}

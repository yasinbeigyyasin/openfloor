import type {
  FloorSurfaceType,
  FurnitureItem,
  MapDefinition,
  MapZone,
  StoryLevel,
  WallMaterial,
  WallSegment,
} from '../maps/types';
import {
  getMapSpatialHash,
  queryDoorsAABB,
  queryFloorsAtPoint,
  queryFurnitureAABB,
  queryWallsAABB,
} from './spatialHash';

export const AVATAR_RADIUS = 20;
export const PX_PER_METER = 44;
export const LEVEL_HEIGHT_M = 3.0;
/** Exact vertical rise of one modular stone `stairs` flight — 3 chained flights reach 3.0m (Floor 2)! */
export const STAIR_FLIGHT_RISE_M = 1.0;
/** Single-step low stone classroom teacher dais height (نیم‌سن سنگی جای معلم — 1 comfortable step = 22cm). */
export const STONE_DAIS_HEIGHT_M = 0.22;
/** Default 3-step free-size school stage / platform height (سن آزاد ۳ پله = 45cm, matching raised building plinth). */
export const DEFAULT_FREE_STAGE_HEIGHT_M = 0.45;
/** Default architectural school brick pillar height (meters, matching standard wall height). */
export const DEFAULT_PILLAR_HEIGHT_M = 2.92;
/** Classic Iranian terracotta brick hex used as the default brick pillar face finish. */
export const DEFAULT_PILLAR_BRICK_COLOR = '#B46248';

/** Outdoor yard / sports / water surfaces kept at ground yard elevation during building plinth lifts. */
export const OUTDOOR_GROUND_SURFACES = new Set<FloorSurfaceType>([
  'grass',
  'football_turf',
  'sport_court',
  'asphalt',
  'cement_tile',
  'gravel',
  'water',
]);

export function isOutdoorGroundSurface(surface: FloorSurfaceType | string): boolean {
  return OUTDOOR_GROUND_SURFACES.has(surface as FloorSurfaceType);
}

/** Resolves effective vertical height (meters) for `pillar` (0.8..6.5m, synced with wall heights). */
export function getPillarHeightM(item: Pick<FurnitureItem, 'heightM'>): number {
  if (typeof item.heightM === 'number' && Number.isFinite(item.heightM) && item.heightM >= 0.4) {
    return Number(Math.max(0.8, Math.min(6.5, item.heightM)).toFixed(2));
  }
  return DEFAULT_PILLAR_HEIGHT_M;
}

/**
 * Returns the dominant (most common / longest total length) structural wall height in meters
 * on the requested story level so brick pillars snap effortlessly to school wall heights.
 */
export function getDominantWallHeightM(
  walls: readonly WallSegment[],
  level: StoryLevel = 0,
  fallback = DEFAULT_PILLAR_HEIGHT_M,
): number {
  const buckets = new Map<number, number>();
  for (const w of walls) {
    if ((w.level ?? 0) !== level) continue;
    if (w.material === 'half' || w.material === 'hedge') continue;
    const h =
      typeof w.heightM === 'number' && Number.isFinite(w.heightM)
        ? Math.round(Math.max(0.8, Math.min(6.5, w.heightM)) * 100) / 100
        : DEFAULT_PILLAR_HEIGHT_M;
    const len = Math.max(12, Math.hypot(w.x2 - w.x1, w.y2 - w.y1));
    buckets.set(h, (buckets.get(h) ?? 0) + len);
  }
  if (buckets.size === 0) return fallback;
  let bestH = fallback;
  let bestWeight = -1;
  for (const [h, weight] of buckets.entries()) {
    if (weight > bestWeight) {
      bestWeight = weight;
      bestH = h;
    }
  }
  return bestH;
}

/** Default parapet wall height (meters) for `brick_balcony`. */
export const DEFAULT_BALCONY_PARAPET_M = 1.05;

export type BalconyOpenSide = 'north' | 'east' | 'south' | 'west';

/** Resolves effective brick parapet height (meters) for `brick_balcony`. */
export function getBalconyParapetHeightM(item: Pick<FurnitureItem, 'heightM'>): number {
  if (typeof item.heightM === 'number' && Number.isFinite(item.heightM) && item.heightM >= 0.3) {
    return Math.max(0.35, Math.min(2.2, item.heightM));
  }
  return DEFAULT_BALCONY_PARAPET_M;
}

/**
 * Decodes which cardinal side of a `brick_balcony` is left open (connecting to the building/door).
 * The balcony's bounding box `(x, y, w, h)` always remains axis-aligned so 4-corner resizing works identically in every orientation!
 */
export function getBalconyOpenSide(rotation?: number): BalconyOpenSide {
  const raw = typeof rotation === 'number' && Number.isFinite(rotation) ? rotation : 0;
  const norm = ((raw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const quad = Math.round(norm / (Math.PI / 2)) % 4;
  if (quad === 1) return 'east';
  if (quad === 2) return 'south';
  if (quad === 3) return 'west';
  return 'north';
}

/** Returns true if a furniture item kind is an interactive hinged door. */
export function isDoorItemKind(kind: string): boolean {
  return (
    kind === 'doorway' ||
    kind === 'single_door' ||
    kind === 'double_door' ||
    kind === 'iron_door' ||
    kind === 'iron_glass_door' ||
    kind === 'iron_double_door'
  );
}

/** Returns true when a hinged door is explicitly closed (`doorOpen === false`). */
export function isDoorClosed(item: Pick<FurnitureItem, 'kind' | 'doorOpen'>): boolean {
  return isDoorItemKind(item.kind) && item.doorOpen === false;
}

/** Resolves effective vertical height (meters) for `stone_dais` or `free_stage` (honoring custom `heightM`). */
export function getDaisHeightM(item: Pick<FurnitureItem, 'kind' | 'heightM'>): number {
  if (typeof item.heightM === 'number' && Number.isFinite(item.heightM) && item.heightM > 0.05) {
    return Math.max(0.08, Math.min(2.0, item.heightM));
  }
  return item.kind === 'free_stage' ? DEFAULT_FREE_STAGE_HEIGHT_M : STONE_DAIS_HEIGHT_M;
}

/**
 * Returns the effective vertical height (meters) of any wall segment, matching the 3D builder defaults.
 */
export function getWallEffectiveHeightM(
  wall: Pick<WallSegment, 'id' | 'material' | 'heightM'>,
): number {
  if (typeof wall.heightM === 'number' && Number.isFinite(wall.heightM)) {
    return Math.max(0.8, Math.min(6.5, wall.heightM));
  }
  if (wall.material === 'half') return 1.08;
  if (wall.material === 'hedge') return 1.4;
  if (wall.material === 'glass') return 2.55;
  if (wall.material === 'brick' || wall.material === 'cement') return 2.92;
  if (wall.id.startsWith('cls_wall_')) return 2.92;
  if (wall.id.includes('outer_')) return 2.45;
  return 2.15;
}

/**
 * Returns the dynamic world-space base elevation (meters) of story level `0`, `1` (Floor 2), or `2` (Rooftop).
 * Automatically adapts to actual lower-story structural wall heights + raised floor plinths (e.g. a school
 * with `baseElevM = 0.45m` + `heightM = 3.60m` brick walls yields `4.05m` for Floor 2 instead of clipping
 * inside the ground floor at hardcoded `3.0m`!), while staying `3.0m` / `6.0m` on standard/empty maps.
 */
export function getStoryBaseY(
  map: Pick<MapDefinition, 'floors' | 'walls'>,
  level: StoryLevel,
): number {
  if (level === 0) return 0;

  const computeNextStoryY = (lowerLevel: StoryLevel, lowerBaseY: number): number => {
    const minY = lowerBaseY + LEVEL_HEIGHT_M;
    const allBuckets = new Map<number, number>();
    const buildingBuckets = new Map<number, number>();
    let buildingWeightTotal = 0;
    for (let i = 0; i < map.walls.length; i++) {
      const w = map.walls[i];
      const wLvl: StoryLevel = w.level === 2 ? 2 : w.level === 1 ? 1 : 0;
      if (wLvl !== lowerLevel) continue;
      if (w.material === 'half' || w.material === 'hedge') continue;
      // Ignore tiny inserted framed window infill segments unless no solid/brick walls exist
      const wBase = getWallBaseElevation(map, w);
      const wTop = Math.round((lowerBaseY + wBase + getWallEffectiveHeightM(w)) * 100) / 100;
      const len = Math.max(12, Math.hypot(w.x2 - w.x1, w.y2 - w.y1));
      const weight = w.material === 'glass' ? len * 0.2 : len;
      allBuckets.set(wTop, (allBuckets.get(wTop) ?? 0) + weight);
      // On the ground story, walls seated on a raised interior floor plinth (base > 5cm) belong
      // to the main building — don't let long yard perimeter fences at y=0 drag ceiling height down!
      if (lowerLevel === 0 && wBase > 0.05) {
        buildingBuckets.set(wTop, (buildingBuckets.get(wTop) ?? 0) + weight);
        buildingWeightTotal += weight;
      }
    }
    const buckets = buildingWeightTotal >= 180 ? buildingBuckets : allBuckets;
    if (buckets.size === 0) return minY;
    let bestTop = minY;
    let bestWeight = -1;
    for (const [topY, weight] of buckets.entries()) {
      if (weight > bestWeight || (weight === bestWeight && topY > bestTop)) {
        bestWeight = weight;
        bestTop = topY;
      }
    }
    return bestTop > minY + 0.02 ? Number(bestTop.toFixed(2)) : minY;
  };

  const floor2Y = computeNextStoryY(0, 0);
  if (level === 1) return floor2Y;
  return computeNextStoryY(1, floor2Y);
}

/**
 * Returns the recommended `elevM` offset above `getStoryBaseY(map, level)` so an upper-story floor
 * starts flush with the top of the highest chained `stairs` flight climbing from `level - 1`
 * (e.g. `0.40m` when ground walls finish at `4.05m` while 4 chained flights reach `4.45m`).
 * Returns `null` when no flight rises noticeably above the story's wall-top ceiling.
 */
export function getStairTopElevOffsetForStory(
  map: Pick<MapDefinition, 'floors' | 'walls' | 'furniture'>,
  level: StoryLevel,
): number | null {
  if (level === 0) return null;
  const lowerLvl = (level - 1) as StoryLevel;
  const lowerStoryY = getStoryBaseY(map, lowerLvl);
  const targetStoryY = getStoryBaseY(map, level);
  let bestTopY = -Infinity;
  for (let i = 0; i < map.furniture.length; i++) {
    const it = map.furniture[i];
    if (it.kind !== 'stairs') continue;
    const itLvl: StoryLevel = it.level === 2 ? 2 : it.level === 1 ? 1 : 0;
    if (itLvl !== lowerLvl) continue;
    const cx = it.x + it.w / 2;
    const cy = it.y + it.h / 2;
    const slabBase = getFloorSlabBaseElevation(map, cx, cy, lowerLvl, 12);
    const offset = typeof it.baseElevM === 'number' && Number.isFinite(it.baseElevM) ? it.baseElevM : 0;
    const topY = lowerStoryY + slabBase + offset + STAIR_FLIGHT_RISE_M;
    if (topY > bestTopY) bestTopY = topY;
  }
  if (!Number.isFinite(bestTopY)) return null;
  const diff = Number((bestTopY - targetStoryY).toFixed(2));
  if (diff >= 0.05 && diff <= 1.8) return diff;
  return null;
}

/**
 * Returns the dominant raised `elevM` offset (m) shared by existing `FloorRegion` slabs on an upper
 * story (`level >= 1`), weighted by slab area — e.g. `0.40m` when Floor 2 slabs sit at `4.45m` above
 * a `4.05m` ground-story wall ceiling to meet chained stairs flush. Returns `0` for ground floor or
 * standard non-raised upper stories.
 */
export function getStoryFloorElevOffset(
  map: Pick<MapDefinition, 'floors'>,
  level: StoryLevel,
): number {
  if (level === 0) return 0;
  const buckets = new Map<number, number>();
  for (let i = 0; i < map.floors.length; i++) {
    const fl = map.floors[i];
    const flLvl: StoryLevel = fl.level === 2 ? 2 : fl.level === 1 ? 1 : 0;
    if (flLvl !== level) continue;
    const rawElev =
      typeof fl.elevM === 'number' && Number.isFinite(fl.elevM) && fl.elevM > 0.005
        ? Math.min(2.0, Math.round(fl.elevM * 100) / 100)
        : 0;
    const area = Math.max(1, fl.w * fl.h);
    buckets.set(rawElev, (buckets.get(rawElev) ?? 0) + area);
  }
  if (buckets.size === 0) return 0;
  let bestElev = 0;
  let bestArea = -1;
  for (const [elev, area] of buckets.entries()) {
    if (area > bestArea || (area === bestArea && elev > bestElev)) {
      bestArea = area;
      bestElev = elev;
    }
  }
  return bestElev;
}

/**
 * Returns the world-space Y plane (m) used for 3D raycasting, orbit focus, and the active build grid
 * on `level`. Matches the actual walkable upper-story slab top (e.g. `4.45m` when `getStoryBaseY` is
 * `4.05m` and Floor 2 slabs carry `elevM: 0.40`), preventing cursor parallax misses and buried grids.
 */
export function getStoryBuildPlaneY(
  map: Pick<MapDefinition, 'floors' | 'walls'>,
  level: StoryLevel,
): number {
  if (level === 0) return 0;
  return Number((getStoryBaseY(map, level) + getStoryFloorElevOffset(map, level)).toFixed(3));
}

/**
 * Resolves the world-space top deck elevation (`deckY`), structural slab thickness (`slabT`), and
 * whether a `brick_balcony` rests directly on lower-story `pillar` supports.
 * - Because a cantilevered or pillar-supported balcony extends OUTSIDE the building footprint, its
 *   center lies over open air; we therefore check all 4 edges + center against same-story floor
 *   slabs and fall back to `getStoryFloorElevOffset(map, level)` so the balcony deck stays 100%
 *   flush with the interior upper floor (e.g. `4.45m` instead of dropping 40cm to `4.05m`!).
 * - When lower-story `pillar` items support the balcony, `slabT` extends down to rest flush atop
 *   their capitals (`4.05m`) with zero air gap and suppresses hanging cantilever corbel beams.
 */
export function getBalconyWorldBaseY(
  map: Pick<MapDefinition, 'floors' | 'walls'> & Partial<Pick<MapDefinition, 'furniture'>>,
  item: Pick<FurnitureItem, 'x' | 'y' | 'w' | 'h' | 'level' | 'baseElevM'>,
): { deckY: number; slabT: number; supportedByPillars: boolean; pillarTopY: number | null } {
  const lvl: StoryLevel = item.level === 2 ? 2 : item.level === 1 ? 1 : 0;
  const cx = item.x + item.w / 2;
  const cy = item.y + item.h / 2;
  const explicit =
    typeof item.baseElevM === 'number' && Number.isFinite(item.baseElevM) && item.baseElevM > 0.005
      ? Math.min(2.0, item.baseElevM)
      : 0;
  if (lvl === 0) {
    const slab = Math.max(explicit, getFloorSlabBaseElevation(map, cx, cy, 0, 14));
    return { deckY: Number(slab.toFixed(3)), slabT: 0.22, supportedByPillars: false, pillarTopY: null };
  }

  const storyY = getStoryBaseY(map, lvl);
  const samplePts: Array<[number, number]> = [
    [cx, cy],
    [item.x, cy],
    [item.x + item.w, cy],
    [cx, item.y],
    [cx, item.y + item.h],
  ];
  let adjSlab = 0;
  for (const [sx, sy] of samplePts) {
    const e = getFloorSlabBaseElevation(map, sx, sy, lvl, 28);
    if (e > adjSlab) adjSlab = e;
  }
  const elevOff = Math.max(
    explicit,
    adjSlab > 0.005 ? adjSlab : getStoryFloorElevOffset(map, lvl),
  );
  const deckY = Number((storyY + elevOff).toFixed(3));

  // Detect any lower-story architectural pillars directly under (or rimming) this balcony
  let bestPillarTop: number | null = null;
  const furn = map.furniture;
  if (furn && furn.length > 0) {
    const lowerLvl: StoryLevel = (lvl - 1) as StoryLevel;
    const lowerStoryY = getStoryBaseY(map, lowerLvl);
    const pad = 18;
    for (let i = 0; i < furn.length; i++) {
      const p = furn[i];
      if (p.kind !== 'pillar') continue;
      const pLvl: StoryLevel = p.level === 2 ? 2 : p.level === 1 ? 1 : 0;
      if (pLvl !== lowerLvl) continue;
      const pcx = p.x + p.w / 2;
      const pcy = p.y + p.h / 2;
      if (
        pcx < item.x - pad ||
        pcx > item.x + item.w + pad ||
        pcy < item.y - pad ||
        pcy > item.y + item.h + pad
      ) {
        continue;
      }
      // Compute pillar seat elevation without calling getFloorElevation recursively
      let pBase = getFloorSlabBaseElevation(map, pcx, pcy, lowerLvl, 12);
      for (let j = 0; j < furn.length; j++) {
        const st = furn[j];
        if (st.kind !== 'free_stage' && st.kind !== 'stone_dais') continue;
        const stLvl: StoryLevel = st.level === 2 ? 2 : st.level === 1 ? 1 : 0;
        if (stLvl !== lowerLvl) continue;
        if (pcx >= st.x - 4 && pcx <= st.x + st.w + 4 && pcy >= st.y - 4 && pcy <= st.y + st.h + 4) {
          const stSeat = getFloorSlabBaseElevation(map, pcx, pcy, lowerLvl, 0) + getDaisHeightM(st);
          if (stSeat > pBase) pBase = stSeat;
        }
      }
      const pTop = Number((lowerStoryY + pBase + getPillarHeightM(p)).toFixed(3));
      if (bestPillarTop === null || pTop > bestPillarTop) {
        bestPillarTop = pTop;
      }
    }
  }

  const supportedByPillars = bestPillarTop !== null;
  let slabT = 0.22;
  if (bestPillarTop !== null && deckY > bestPillarTop + 0.04) {
    slabT = Number(Math.max(0.22, Math.min(1.2, deckY - bestPillarTop)).toFixed(3));
  } else if (elevOff > 0.01) {
    slabT = Number(Math.max(0.22, Math.min(0.6, elevOff)).toFixed(3));
  }
  return { deckY, slabT, supportedByPillars, pillarTopY: bestPillarTop };
}

/**
 * Checks if an upper-story wall (`level >= 1`) sits directly along a structural lower-story wall
 * (`level - 1`), returning the exact world-space top Y (m) of that lower wall so upper walls connect
 * flush on top with zero clipping into the lower wall and zero floating air gap.
 */
export function findSupportingLowerWallTopY(
  map: Pick<MapDefinition, 'floors' | 'walls'>,
  wall: Pick<WallSegment, 'id' | 'x1' | 'y1' | 'x2' | 'y2' | 'thickness' | 'level'>,
  tolPx = 20,
): number | null {
  const lvl: StoryLevel = wall.level === 2 ? 2 : wall.level === 1 ? 1 : 0;
  if (lvl === 0) return null;
  const lowerLvl: StoryLevel = (lvl - 1) as StoryLevel;
  const lowerStoryY = getStoryBaseY(map, lowerLvl);

  const ux = wall.x2 - wall.x1;
  const uy = wall.y2 - wall.y1;
  const uLen = Math.hypot(ux, uy);
  if (uLen < 4) return null;
  const uDirX = ux / uLen;
  const uDirY = uy / uLen;

  const samples = [0.15, 0.35, 0.5, 0.65, 0.85];
  let bestTopY: number | null = null;
  let bestScore = 0;

  for (let i = 0; i < map.walls.length; i++) {
    const lw = map.walls[i];
    const lwLvl: StoryLevel = lw.level === 2 ? 2 : lw.level === 1 ? 1 : 0;
    if (lwLvl !== lowerLvl) continue;
    if (lw.material === 'half' || lw.material === 'hedge') continue;
    const lx = lw.x2 - lw.x1;
    const ly = lw.y2 - lw.y1;
    const lLenSq = lx * lx + ly * ly;
    if (lLenSq < 16) continue;
    const lLen = Math.sqrt(lLenSq);
    const dot = Math.abs((uDirX * lx + uDirY * ly) / lLen);
    if (dot < 0.72) continue; // Only stack-align onto roughly collinear/parallel supporting walls

    const maxDist = Math.max(tolPx, ((wall.thickness ?? 16) + (lw.thickness ?? 16)) * 0.62);
    const maxDistSq = maxDist * maxDist;
    let hits = 0;
    for (const s of samples) {
      const px = wall.x1 + ux * s;
      const py = wall.y1 + uy * s;
      const t = Math.max(0, Math.min(1, ((px - lw.x1) * lx + (py - lw.y1) * ly) / lLenSq));
      const nx = lw.x1 + lx * t;
      const ny = lw.y1 + ly * t;
      if ((px - nx) * (px - nx) + (py - ny) * (py - ny) <= maxDistSq) {
        hits++;
      }
    }
    if (hits >= 1) {
      const lwBaseY =
        lowerLvl === 0
          ? getWallBaseElevation(map, lw)
          : (findSupportingLowerWallTopY(map, lw, tolPx) ??
              lowerStoryY + getWallBaseElevation(map, lw));
      const topY = Number((lwBaseY + getWallEffectiveHeightM(lw)).toFixed(3));
      const score = hits * (lw.material === 'glass' ? 0.5 : 1);
      if (score > bestScore || (score === bestScore && (bestTopY === null || topY > bestTopY))) {
        bestScore = score;
        bestTopY = topY;
      }
    }
  }
  return bestTopY;
}

/**
 * Returns true if any structural wall on `lowerWall.level + 1` rests directly on top of `lowerWall`,
 * so the 3D renderer can suppress the overhanging roof-style coping cap and fuse both stories seamlessly.
 */
export function hasStackedUpperWall(
  map: Pick<MapDefinition, 'walls'>,
  lowerWall: Pick<WallSegment, 'id' | 'x1' | 'y1' | 'x2' | 'y2' | 'thickness' | 'level' | 'material'>,
  tolPx = 20,
): boolean {
  const lvl: StoryLevel = lowerWall.level === 2 ? 2 : lowerWall.level === 1 ? 1 : 0;
  if (lvl >= 2) return false;
  if (lowerWall.material === 'half' || lowerWall.material === 'hedge') return false;
  const upperLvl: StoryLevel = (lvl + 1) as StoryLevel;

  const lx = lowerWall.x2 - lowerWall.x1;
  const ly = lowerWall.y2 - lowerWall.y1;
  const lLenSq = lx * lx + ly * ly;
  if (lLenSq < 16) return false;
  const lLen = Math.sqrt(lLenSq);

  for (let i = 0; i < map.walls.length; i++) {
    const uw = map.walls[i];
    const uwLvl: StoryLevel = uw.level === 2 ? 2 : uw.level === 1 ? 1 : 0;
    if (uwLvl !== upperLvl) continue;
    if (uw.material === 'half' || uw.material === 'hedge') continue;
    const ux = uw.x2 - uw.x1;
    const uy = uw.y2 - uw.y1;
    const uLen = Math.hypot(ux, uy);
    if (uLen < 8) continue;
    const dot = Math.abs((ux * lx + uy * ly) / (uLen * lLen));
    if (dot < 0.72) continue;

    const maxDist = Math.max(tolPx, ((lowerWall.thickness ?? 16) + (uw.thickness ?? 16)) * 0.62);
    const maxDistSq = maxDist * maxDist;
    // Check overlap: midpoint of lowerWall near upperWall OR midpoint of upperWall near lowerWall
    const checkNear = (
      px: number,
      py: number,
      ax: number,
      ay: number,
      bx: number,
      by: number,
    ) => {
      const dx = bx - ax;
      const dy = by - ay;
      const lenSq = dx * dx + dy * dy;
      const t = lenSq > 1e-4 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0;
      const nx = ax + dx * t;
      const ny = ay + dy * t;
      return (px - nx) * (px - nx) + (py - ny) * (py - ny) <= maxDistSq;
    };
    const lmx = (lowerWall.x1 + lowerWall.x2) / 2;
    const lmy = (lowerWall.y1 + lowerWall.y2) / 2;
    const umx = (uw.x1 + uw.x2) / 2;
    const umy = (uw.y1 + uw.y2) / 2;
    if (
      checkNear(lmx, lmy, uw.x1, uw.y1, uw.x2, uw.y2) ||
      checkNear(umx, umy, lowerWall.x1, lowerWall.y1, lowerWall.x2, lowerWall.y2)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Returns the exact world-space Y (meters) where a wall segment starts.
 * - Floor 1 (`level === 0`): raised floor plinth / explicit `baseElevM`.
 * - Floor 2 / Rooftop (`level >= 1`): flush on top of its supporting lower-story wall when stacked
 *   directly on one, otherwise seated cleanly at `getStoryBaseY(map, level) + getWallBaseElevation(map, wall)`.
 */
export function getWallWorldBaseY(
  map: Pick<MapDefinition, 'floors' | 'walls'>,
  wall: Pick<WallSegment, 'id' | 'x1' | 'y1' | 'x2' | 'y2' | 'thickness' | 'level' | 'baseElevM'>,
): number {
  const lvl: StoryLevel = wall.level === 2 ? 2 : wall.level === 1 ? 1 : 0;
  const localBase = getWallBaseElevation(map, wall);
  if (lvl === 0) return localBase;

  const storyY = getStoryBaseY(map, lvl);
  const lowerTopY = findSupportingLowerWallTopY(map, wall);
  if (lowerTopY !== null) {
    if (localBase > 0.005) {
      return Math.max(lowerTopY, storyY + localBase);
    }
    return lowerTopY;
  }
  return storyY + localBase;
}

/** Converts a continuous avatar elevation (m) to its active discrete story level (0=F1, 1=F2, 2=Roof). */
export function elevationToStoryLevel(
  elevM: number,
  map?: Pick<MapDefinition, 'floors' | 'walls'>,
): StoryLevel {
  const y1 = map ? getStoryBaseY(map, 1) : LEVEL_HEIGHT_M;
  const y2 = map ? getStoryBaseY(map, 2) : LEVEL_HEIGHT_M * 2;
  if (elevM >= y2 - 1.15) return 2;
  if (elevM >= y1 - 1.15) return 1;
  return 0;
}

/**
 * Returns the highest custom raised plinth elevation (`FloorRegion.elevM`, meters) covering `(px, py)`
 * on story `level`. Pass `edgeTolerancePx > 0` for perimeter walls, doors, windows, and wall mounts
 * sitting right along a raised building slab's outer edge.
 */
export function getFloorSlabBaseElevation(
  map: Pick<MapDefinition, 'floors'>,
  px: number,
  py: number,
  level: StoryLevel = 0,
  edgeTolerancePx = 0,
): number {
  let maxSlab = 0;
  const tol = Math.max(0, edgeTolerancePx);
  for (let i = 0; i < map.floors.length; i++) {
    const fl = map.floors[i];
    const flElev = typeof fl.elevM === 'number' && Number.isFinite(fl.elevM) ? fl.elevM : 0;
    if (flElev <= 0.005) continue;
    const flLvl: StoryLevel = fl.level === 2 ? 2 : fl.level === 1 ? 1 : 0;
    if (flLvl !== level) continue;
    if (
      px >= fl.x - tol &&
      px <= fl.x + fl.w + tol &&
      py >= fl.y - tol &&
      py <= fl.y + fl.h + tol
    ) {
      const clamped = Math.min(2.0, flElev);
      if (clamped > maxSlab) maxSlab = clamped;
    }
  }
  return maxSlab;
}

/**
 * Returns the raised floor plinth elevation (m) supporting a wall segment on its story level.
 * Combines explicit `wall.baseElevM` (so walls raised uniformly without a `FloorRegion` underneath
 * still align!) with the midpoint floor slab lookup (`12px` tolerance so raised perimeter/interior
 * building walls lift with their slab while perpendicular yard fences stay grounded at 0m).
 */
export function getWallBaseElevation(
  map: Pick<MapDefinition, 'floors'>,
  wall: Pick<WallSegment, 'x1' | 'y1' | 'x2' | 'y2' | 'level' | 'baseElevM'>,
): number {
  const lvl: StoryLevel = wall.level === 2 ? 2 : wall.level === 1 ? 1 : 0;
  const mx = (wall.x1 + wall.x2) / 2;
  const my = (wall.y1 + wall.y2) / 2;
  const slabElev = getFloorSlabBaseElevation(map, mx, my, lvl, 12);
  const explicitElev =
    typeof wall.baseElevM === 'number' && Number.isFinite(wall.baseElevM) && wall.baseElevM > 0.005
      ? Math.min(2.0, wall.baseElevM)
      : 0;
  return Math.max(slabElev, explicitElev);
}

/**
 * Returns the raised base elevation (m) for doors, angled corner posts, and wall-mounted items
 * (whiteboards, noticeboards, cabinets, radiators, windows), honoring BOTH raised `FloorRegion`s
 * AND adjacent walls that carry an explicit `baseElevM`.
 */
export function getWallMountBaseElevation(
  map: Pick<MapDefinition, 'floors' | 'walls'>,
  px: number,
  py: number,
  level: StoryLevel = 0,
  tolPx = 20,
): number {
  let best = getFloorSlabBaseElevation(map, px, py, level, tolPx);
  for (let i = 0; i < map.walls.length; i++) {
    const wl = map.walls[i];
    const wlLvl: StoryLevel = wl.level === 2 ? 2 : wl.level === 1 ? 1 : 0;
    if (wlLvl !== level) continue;
    const wlElev =
      typeof wl.baseElevM === 'number' && Number.isFinite(wl.baseElevM) && wl.baseElevM > 0.005
        ? Math.min(2.0, wl.baseElevM)
        : 0;
    if (wlElev <= best) continue;
    const dx = wl.x2 - wl.x1;
    const dy = wl.y2 - wl.y1;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq > 1e-4 ? Math.max(0, Math.min(1, ((px - wl.x1) * dx + (py - wl.y1) * dy) / lenSq)) : 0;
    const nx = wl.x1 + dx * t;
    const ny = wl.y1 + dy * t;
    const maxDist = tolPx + (wl.thickness ?? 16) * 0.5;
    if ((px - nx) * (px - nx) + (py - ny) * (py - ny) <= maxDist * maxDist) {
      best = wlElev;
    }
  }
  return best;
}

/**
 * Computes exact walkable vertical elevation (in meters) at world pixel `(px, py)`.
 * Supports raised school plinth slabs (`FloorRegion.elevM`), ground-floor stage (`+0.22m`),
 * stone teacher dais (`+0.22m` stacked on top of raised slab!), adjustable `step_stairs`
 * (`0→heightM`, default `0.42m`), chainable stone `stairs` (`baseElevM → baseElevM + 1.0m`),
 * `platform` (`baseElevM + 1.0m`), single-flight `tall_stairs` (`+3.0m`), walkable upper-story
 * `FloorRegion` slabs (`level 1` at `3.0m`, `level 2` rooftop at `6.0m`), and `rooftop_deck`.
 */
export function getFloorElevation(
  map: MapDefinition,
  px: number,
  py: number,
  currentElevM?: number,
  forceLevel?: StoryLevel,
): number {
  const story1Y = getStoryBaseY(map, 1);
  const story2Y = getStoryBaseY(map, 2);
  const storyYOf = (l: StoryLevel) => (l === 2 ? story2Y : l === 1 ? story1Y : 0);
  const targetLvl: StoryLevel | null = forceLevel ?? null;
  let maxElev = targetLvl !== null ? storyYOf(targetLvl) : 0;
  let hasMatchedSurface = targetLvl !== null;
  // Fallback highest walkable surface at or below currentElevM so stepping off a 2nd-floor stair
  // opening lands on the landing (e.g. 3.45m) or ground floor plinth (0.45m) instead of dropping to 0.00m!
  let highestSurfaceBelow = 0;

  let onFloor2Deck = false;
  let onRoofDeck = false;
  const floorList =
    map.floors.length > 24 ? queryFloorsAtPoint(getMapSpatialHash(map), px, py) : map.floors;
  for (let i = 0; i < floorList.length; i++) {
    const fl = floorList[i];
    if (px < fl.x || px > fl.x + fl.w || py < fl.y || py > fl.y + fl.h) continue;
    const flLvl: StoryLevel = fl.level === 2 ? 2 : fl.level === 1 ? 1 : 0;
    const flElev =
      typeof fl.elevM === 'number' && Number.isFinite(fl.elevM) && fl.elevM > 0.005
        ? Math.min(2.0, fl.elevM)
        : 0;
    const stageLift = fl.surface === 'stage_wood' ? 0.22 : 0;
    if (flLvl === 2) {
      onRoofDeck = true;
      const deckY = story2Y + flElev + stageLift;
      if (currentElevM !== undefined && deckY <= currentElevM + 0.65 && deckY > highestSurfaceBelow) {
        highestSurfaceBelow = deckY;
      }
      if (targetLvl === 2 || (currentElevM !== undefined && currentElevM >= story2Y - 1.15)) {
        if (deckY > maxElev) maxElev = deckY;
        hasMatchedSurface = true;
      }
    } else if (flLvl === 1) {
      onFloor2Deck = true;
      const deckY = story1Y + flElev + stageLift;
      if (currentElevM !== undefined && deckY <= currentElevM + 0.65 && deckY > highestSurfaceBelow) {
        highestSurfaceBelow = deckY;
      }
      if (
        targetLvl === 1 ||
        (currentElevM !== undefined && currentElevM >= story1Y - 1.15 && currentElevM < story2Y - 1.15)
      ) {
        if (deckY > maxElev) maxElev = deckY;
        hasMatchedSurface = true;
      }
    } else if (targetLvl === null || targetLvl === 0) {
      const groundY = flElev + stageLift;
      if (currentElevM !== undefined && groundY <= currentElevM + 0.65 && groundY > highestSurfaceBelow) {
        highestSurfaceBelow = groundY;
      }
      if (currentElevM === undefined || currentElevM < story1Y - 1.15) {
        if (groundY > maxElev) maxElev = groundY;
        if (groundY > 0) hasMatchedSurface = true;
      }
    }
  }

  // Smooth walkable elevation across platforms, chained modular stone stairs, tall stairs, entry steps & rooftop decks
  let bestStairElev: number | null = null;
  let bestStairDelta = Infinity;

  for (let i = 0; i < map.furniture.length; i++) {
    const it = map.furniture[i];
    if (
      it.kind !== 'platform' &&
      it.kind !== 'stairs' &&
      it.kind !== 'tall_stairs' &&
      it.kind !== 'step_stairs' &&
      it.kind !== 'stone_dais' &&
      it.kind !== 'free_stage' &&
      it.kind !== 'rooftop_deck' &&
      it.kind !== 'brick_balcony' &&
      it.kind !== 'roof_slab'
    ) {
      continue;
    }
    const itLvl: StoryLevel = it.level === 2 ? 2 : it.level === 1 ? 1 : 0;
    if (
      targetLvl !== null &&
      itLvl !== targetLvl &&
      it.kind !== 'tall_stairs' &&
      it.kind !== 'stairs' &&
      !(it.kind === 'roof_slab' && itLvl + 1 === targetLvl)
    ) {
      continue;
    }

    const cx = it.x + it.w / 2;
    const cy = it.y + it.h / 2;
    const dx = px - cx;
    const dy = py - cy;
    const rot = it.kind === 'brick_balcony' || it.kind === 'roof_slab' ? 0 : -(it.rotation ?? 0);
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    const hw = it.w / 2;
    const hh = it.h / 2;
    if (Math.abs(lx) > hw || Math.abs(ly) > hh) continue;

    const base = storyYOf(itLvl);
    const offset = typeof it.baseElevM === 'number' && Number.isFinite(it.baseElevM) ? it.baseElevM : 0;

    if (it.kind === 'roof_slab') {
      // A roof slab placed on story L creates a walkable top ceiling deck right at story L + 1,
      // UNLESS it carries an explicit lower `heightM` (an interior dropped ceiling such as under a stair landing).
      if (itLvl <= 1) {
        const topLvl = (itLvl + 1) as StoryLevel;
        const deckY = storyYOf(topLvl);
        const isDroppedCeiling =
          typeof it.heightM === 'number' &&
          Number.isFinite(it.heightM) &&
          it.heightM > 0.8 &&
          it.heightM < deckY - base - 0.12;
        if (!isDroppedCeiling) {
          if (topLvl === 2) onRoofDeck = true;
          else if (topLvl === 1) onFloor2Deck = true;
          if (
            targetLvl === topLvl ||
            (currentElevM !== undefined && currentElevM >= deckY - 1.15 && currentElevM <= deckY + 0.9)
          ) {
            if (deckY > maxElev) maxElev = deckY;
            hasMatchedSurface = true;
          }
          if (currentElevM !== undefined && deckY <= currentElevM + 0.65 && deckY > highestSurfaceBelow) {
            highestSurfaceBelow = deckY;
          }
        }
      }
    } else if (it.kind === 'rooftop_deck' || it.kind === 'brick_balcony') {
      const deckY =
        it.kind === 'brick_balcony'
          ? getBalconyWorldBaseY(map, it).deckY
          : base + getFloorSlabBaseElevation(map, cx, cy, itLvl, 16);
      if (itLvl === 2) onRoofDeck = true;
      else if (itLvl === 1) onFloor2Deck = true;
      if (currentElevM !== undefined && deckY <= currentElevM + 0.65 && deckY > highestSurfaceBelow) {
        highestSurfaceBelow = deckY;
      }
      if (
        targetLvl === itLvl ||
        (currentElevM !== undefined && currentElevM >= deckY - 1.15 && currentElevM <= deckY + 0.9)
      ) {
        if (deckY > maxElev) maxElev = deckY;
        hasMatchedSurface = true;
      }
    } else if (it.kind === 'stone_dais' || it.kind === 'free_stage') {
      // Anchor on the dais/stage center (matching world3d.ts) so edge overlaps with adjacent stoops don't double-lift!
      const slabBase = getFloorSlabBaseElevation(map, cx, cy, itLvl, 0);
      const daisH = getDaisHeightM(it);
      const topY = base + slabBase + daisH;
      if (currentElevM !== undefined && topY <= currentElevM + 0.65 && topY > highestSurfaceBelow) {
        highestSurfaceBelow = topY;
      }
      if (
        currentElevM === undefined ||
        (currentElevM >= base + slabBase - 0.35 && currentElevM <= topY + 0.95)
      ) {
        if (topY > maxElev) maxElev = topY;
        hasMatchedSurface = true;
      }
    } else if (it.kind === 'platform') {
      // Skip fascia/apron skirts placed purely as visual edge seals (explicit heightM with high baseElevM)
      const isApronSkirt =
        typeof it.heightM === 'number' &&
        Number.isFinite(it.heightM) &&
        it.heightM >= 0.15 &&
        offset >= 0.5;
      if (!isApronSkirt) {
        const slabBase = getFloorSlabBaseElevation(map, cx, cy, itLvl, 12);
        const topY = base + slabBase + offset + STAIR_FLIGHT_RISE_M;
        if (currentElevM !== undefined && topY <= currentElevM + 0.65 && topY > highestSurfaceBelow) {
          highestSurfaceBelow = topY;
        }
        if (
          currentElevM === undefined ||
          (currentElevM >= base + slabBase + offset - 0.3 && currentElevM <= topY + 0.65)
        ) {
          if (topY > maxElev) maxElev = topY;
          hasMatchedSurface = true;
        }
      }
    } else if (it.kind === 'tall_stairs') {
      const slabBase = getFloorSlabBaseElevation(map, cx, cy, itLvl, 12);
      const t = Math.max(0, Math.min(1, (ly + hh) / Math.max(1, it.h)));
      const botY = base + slabBase;
      const nextY = itLvl === 0 ? story1Y : itLvl === 1 ? story2Y : story2Y + LEVEL_HEIGHT_M;
      const spanH = Math.max(LEVEL_HEIGHT_M, nextY - botY);
      const elev = botY + t * spanH;
      const topY = botY + spanH;
      if (currentElevM !== undefined) {
        if (itLvl === 1 && onRoofDeck && currentElevM >= story2Y - 1.15) return elev;
        if (itLvl === 0 && onFloor2Deck && currentElevM >= story1Y - 1.15 && currentElevM < story2Y - 1.15) return elev;
        if (currentElevM >= botY - 0.5 && currentElevM <= topY + 0.65) {
          const delta = Math.abs(elev - currentElevM);
          if (delta < bestStairDelta) {
            bestStairDelta = delta;
            bestStairElev = elev;
          }
        }
      } else if (elev > maxElev) {
        maxElev = elev;
      }
    } else if (it.kind === 'stairs') {
      const slabBase = getFloorSlabBaseElevation(map, cx, cy, itLvl, 12);
      const t = Math.max(0, Math.min(1, (ly + hh) / Math.max(1, it.h)));
      const botY = base + slabBase + offset;
      const topY = botY + STAIR_FLIGHT_RISE_M;
      const elev = botY + t * STAIR_FLIGHT_RISE_M;
      if (currentElevM !== undefined && elev <= currentElevM + 0.65 && elev > highestSurfaceBelow) {
        highestSurfaceBelow = elev;
      }
      if (currentElevM !== undefined) {
        // Allow stepping smoothly onto this flight when walking up from bottom OR down from top / upper slab
        const reachable =
          (currentElevM >= botY - 0.55 && currentElevM <= topY + 0.65) ||
          (itLvl === 0 &&
            (Math.abs(topY - (story1Y + slabBase)) < 0.45 || Math.abs(topY - story1Y) < 0.55) &&
            onFloor2Deck &&
            currentElevM >= story1Y - 1.15 &&
            currentElevM < story2Y - 1.15) ||
          (itLvl === 1 &&
            (Math.abs(topY - (story2Y + slabBase)) < 0.45 || Math.abs(topY - story2Y) < 0.55) &&
            onRoofDeck &&
            currentElevM >= story2Y - 1.15);
        if (reachable) {
          const delta = Math.abs(elev - currentElevM);
          if (delta < bestStairDelta) {
            bestStairDelta = delta;
            bestStairElev = elev;
          }
        }
      } else if (targetLvl === null || itLvl === targetLvl) {
        if (elev > maxElev) maxElev = elev;
      }
    } else {
      // `step_stairs`: yard-to-building entry steps (default 0.42m, customizable via `heightM` to match 2-3+ raised floor steps!)
      const fRot = it.rotation ?? 0;
      const botX = cx + Math.sin(fRot) * hh;
      const botYWorld = cy - Math.cos(fRot) * hh;
      const lowerBase = getFloorSlabBaseElevation(map, botX, botYWorld, itLvl, 0);
      const riseH =
        typeof it.heightM === 'number' && Number.isFinite(it.heightM) && it.heightM > 0.08
          ? Math.max(0.12, Math.min(2.0, it.heightM))
          : 0.42;
      const startY = base + lowerBase + offset;
      const endY = startY + riseH;
      const t = Math.max(0, Math.min(1, (ly + hh) / Math.max(1, it.h)));
      const elev = startY + t * riseH;
      if (currentElevM !== undefined && elev <= currentElevM + 0.65 && elev > highestSurfaceBelow) {
        highestSurfaceBelow = elev;
      }
      if (currentElevM !== undefined) {
        if (currentElevM >= startY - 0.55 && currentElevM <= endY + 0.65) {
          const delta = Math.abs(elev - currentElevM);
          if (delta < bestStairDelta) {
            bestStairDelta = delta;
            bestStairElev = elev;
          }
        }
      } else if (elev > maxElev) {
        maxElev = elev;
      }
    }
  }

  if (bestStairElev !== null) return bestStairElev;
  if (!hasMatchedSurface && currentElevM !== undefined && highestSurfaceBelow > maxElev) {
    return highestSurfaceBelow;
  }
  return maxElev;
}

/**
 * Returns true if any solid/glass wall OR explicitly closed hinged door on `level` lies directly
 * between `(x1, y1)` and `(x2, y2)` — prevents sitting on seats through walls or closed classroom doors!
 */
export function hasWallOrClosedDoorBetween(
  map: Pick<MapDefinition, 'walls' | 'furniture'>,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  level: StoryLevel,
): boolean {
  const segsCross = (
    ax: number,
    ay: number,
    bx: number,
    by: number,
    cx: number,
    cy: number,
    dx: number,
    dy: number,
  ): boolean => {
    const rX = bx - ax;
    const rY = by - ay;
    const sX = dx - cx;
    const sY = dy - cy;
    const denom = rX * sY - rY * sX;
    if (Math.abs(denom) < 1e-6) return false;
    const qpx = cx - ax;
    const qpy = cy - ay;
    const t = (qpx * sY - qpy * sX) / denom;
    const u = (qpx * rY - qpy * rX) / denom;
    return t > 0.02 && t < 0.98 && u >= -0.02 && u <= 1.02;
  };

  const useHash =
    'floors' in map &&
    Array.isArray((map as MapDefinition).floors) &&
    map.walls.length + map.furniture.length > 24;
  const minX = Math.min(x1, x2) - 8;
  const maxX = Math.max(x1, x2) + 8;
  const minY = Math.min(y1, y2) - 8;
  const maxY = Math.max(y1, y2) + 8;
  const hash = useHash ? getMapSpatialHash(map as MapDefinition) : null;
  const wallList = hash ? queryWallsAABB(hash, level, minX, minY, maxX, maxY) : map.walls;
  const doorList = hash ? queryDoorsAABB(hash, level, minX, minY, maxX, maxY) : map.furniture;

  for (let i = 0; i < wallList.length; i++) {
    const w = wallList[i];
    if (!hash && (w.level === 2 ? 2 : w.level === 1 ? 1 : 0) !== level) continue;
    if (w.material === 'half' || w.material === 'hedge') continue;
    if (segsCross(x1, y1, x2, y2, w.x1, w.y1, w.x2, w.y2)) return true;
  }
  for (let i = 0; i < doorList.length; i++) {
    const f = doorList[i];
    if (!hash && (f.level === 2 ? 2 : f.level === 1 ? 1 : 0) !== level) continue;
    if (!isDoorClosed(f)) continue;
    const cx = f.x + f.w * 0.5;
    const cy = f.y + f.h * 0.5;
    const r = f.rotation ?? 0;
    const hw = f.w * 0.5 + 4;
    const dx = Math.cos(r) * hw;
    const dy = Math.sin(r) * hw;
    if (segsCross(x1, y1, x2, y2, cx - dx, cy - dy, cx + dx, cy + dy)) return true;
  }
  return false;
}

export function getMapPxPerMeter(map?: Pick<MapDefinition, 'pxPerMeter'> | null): number {
  const v = map?.pxPerMeter;
  return typeof v === 'number' && Number.isFinite(v) && v >= 16 ? v : PX_PER_METER;
}

const CIRCULAR_FURNITURE = new Set<FurnitureItem['kind']>([
  'round_table',
  'plant',
  'tree',
  'fountain',
  'firepit',
  'umbrella_table',
  'pouf',
  'lamp',
  'water_cooler',
  'trash_bin',
]);

export function isCircularFurniture(item: FurnitureItem): boolean {
  return CIRCULAR_FURNITURE.has(item.kind);
}

export function findZoneAt(map: MapDefinition, x: number, y: number): MapZone | null {
  for (const z of map.zones) {
    if (z.rounded && z.rounded >= Math.min(z.w, z.h) / 2 - 2) {
      // Treat fully rounded zones as circles/ellipses
      const cx = z.x + z.w / 2;
      const cy = z.y + z.h / 2;
      const rx = z.w / 2;
      const ry = z.h / 2;
      const nx = (x - cx) / rx;
      const ny = (y - cy) / ry;
      if (nx * nx + ny * ny <= 1) return z;
    } else if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) {
      return z;
    }
  }
  return null;
}

export function getZoneById(map: MapDefinition, id: string | null): MapZone | null {
  if (!id) return null;
  return map.zones.find((z) => z.id === id) ?? null;
}

export interface SegmentHit {
  x: number;
  y: number;
  t: number;
  wallId: string;
  material: WallMaterial;
  occlusionHz: number;
  attenuation: number;
}

/**
 * Exact 2D line-segment intersection between P(x1,y1)->(x2,y2) and Q(x3,y3)->(x4,y4).
 * Returns parameter t on P in (0, 1) when properly intersecting.
 */
export function intersectSegments(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  x4: number,
  y4: number,
): { x: number; y: number; t: number } | null {
  const dx1 = x2 - x1;
  const dy1 = y2 - y1;
  const dx2 = x4 - x3;
  const dy2 = y4 - y3;

  const denom = dx1 * dy2 - dy1 * dx2;
  if (Math.abs(denom) < 1e-7) return null;

  const qpx = x3 - x1;
  const qpy = y3 - y1;

  const t = (qpx * dy2 - qpy * dx2) / denom;
  const u = (qpx * dy1 - qpy * dx1) / denom;

  if (t > 0.001 && t < 0.999 && u >= 0 && u <= 1) {
    return {
      x: x1 + t * dx1,
      y: y1 + t * dy1,
      t,
    };
  }
  return null;
}

export function raycastWalls(
  walls: WallSegment[],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): SegmentHit[] {
  const hits: SegmentHit[] = [];
  for (const w of walls) {
    const h = intersectSegments(x1, y1, x2, y2, w.x1, w.y1, w.x2, w.y2);
    if (h) {
      hits.push({
        x: h.x,
        y: h.y,
        t: h.t,
        wallId: w.id,
        material: w.material,
        occlusionHz: w.occlusionHz,
        attenuation: w.attenuation,
      });
    }
  }
  hits.sort((a, b) => a.t - b.t);
  return hits;
}

export type AcousticRelation =
  | 'same_private'
  | 'isolated_private'
  | 'stage_broadcast'
  | 'open_clear'
  | 'open_muffled'
  | 'out_of_range';

export interface AcousticLink {
  distancePx: number;
  distanceMeters: number;
  audible: boolean;
  gain: number;
  filterHz: number;
  occludedCount: number;
  wallHits: SegmentHit[];
  relation: AcousticRelation;
  /** -1 (far left) .. 0 (center) .. +1 (far right) relative to listener view */
  panHint: number;
  /** True when the audio should carry subtle gentle room reverb (e.g. stage) */
  stageReverb: boolean;
  /** Distance-scaled indoor direct-to-reverberant send (0..0.45) */
  roomReverb: number;
  /** True when sound is bending smoothly around a nearby open doorway */
  diffracted: boolean;
  /** Optional virtual 2D source position (e.g. bent toward an open doorway for HRTF panning) */
  virtualSourceX?: number;
  virtualSourceY?: number;
}

function evaluateOcclusionWithDoorways(
  map: MapDefinition,
  listenerX: number,
  listenerY: number,
  sourceX: number,
  sourceY: number,
  directDistPx: number,
  ppm: number,
): {
  wallHits: SegmentHit[];
  attenuation: number;
  filterHz: number;
  diffracted: boolean;
  virtualSourceX?: number;
  virtualSourceY?: number;
} {
  const wallHits = raycastWalls(map.walls, listenerX, listenerY, sourceX, sourceY);

  let attenuation = 1;
  let filterHz = 20000;
  for (const hit of wallHits) {
    attenuation *= hit.attenuation;
    filterHz = Math.min(filterHz, hit.occlusionHz);
    if (wallHits.length > 1) {
      filterHz = Math.max(260, filterHz * 0.72);
    }
  }

  // Closed doors attenuate direct audio passing straight through the doorway opening
  let closedDoorHit = false;
  for (const item of map.furniture) {
    if (!isDoorClosed(item)) continue;
    const cx = item.x + item.w / 2;
    const cy = item.y + item.h / 2;
    const rot = item.rotation ?? 0;
    const hw = item.w * 0.5;
    const dx = Math.cos(rot) * hw;
    const dy = Math.sin(rot) * hw;
    if (intersectSegments(sourceX, sourceY, listenerX, listenerY, cx - dx, cy - dy, cx + dx, cy + dy)) {
      closedDoorHit = true;
      const isHeavyIron =
        item.kind === 'iron_door' ||
        item.kind === 'iron_double_door' ||
        item.kind === 'iron_glass_door';
      attenuation *= isHeavyIron ? 0.34 : 0.48;
      filterHz = Math.min(filterHz, isHeavyIron ? 1050 : 1650);
    }
  }

  if (wallHits.length === 0 && !closedDoorHit) {
    return { wallHits, attenuation: 1, filterHz: 20000, diffracted: false };
  }

  // Open-doorway acoustic diffraction when only a single wall partition sits between people
  if (wallHits.length === 1) {
    const maxDetourPx = 2.6 * ppm;
    let bestAtten = attenuation;
    let bestHz = filterHz;
    let bestPortal: { x: number; y: number } | null = null;

    for (const item of map.furniture) {
      if (!isDoorItemKind(item.kind) || item.solid || item.doorOpen === false) {
        continue;
      }
      const px = item.x + item.w / 2;
      const py = item.y + item.h / 2;
      const d1 = Math.hypot(px - sourceX, py - sourceY);
      const d2 = Math.hypot(listenerX - px, listenerY - py);
      const detour = d1 + d2 - directDistPx;
      if (detour > maxDetourPx) continue;

      // Ensure uninterrupted air path on both sides of the open doorway
      if (raycastWalls(map.walls, sourceX, sourceY, px, py).length > 0) continue;
      if (raycastWalls(map.walls, px, py, listenerX, listenerY).length > 0) continue;

      // Combine path detour with knife-edge bend angle around the doorway frame
      const dot =
        d1 > 1 && d2 > 1
          ? ((px - sourceX) * (listenerX - px) + (py - sourceY) * (listenerY - py)) / (d1 * d2)
          : 1;
      const bendAngle = Math.acos(Math.max(-1, Math.min(1, dot)));
      const bend = Math.max(
        0,
        Math.min(1, Math.max(detour / maxDetourPx, bendAngle / (Math.PI * 0.85))),
      );
      const diffAtten = 0.86 - bend * 0.44;
      const diffHz = 5200 - bend * 3800;
      if (diffAtten > bestAtten) {
        bestAtten = diffAtten;
        bestHz = Math.max(filterHz, diffHz);
        bestPortal = { x: px, y: py };
      }
    }

    if (bestPortal) {
      return {
        wallHits,
        attenuation: bestAtten,
        filterHz: bestHz,
        diffracted: true,
        // Pull HRTF sound direction partially toward the open doorway so voices spill through it
        virtualSourceX: sourceX + (bestPortal.x - sourceX) * 0.65,
        virtualSourceY: sourceY + (bestPortal.y - sourceY) * 0.65,
      };
    }
  }

  return { wallHits, attenuation, filterHz, diffracted: false };
}

export function computeAcousticLink(params: {
  map: MapDefinition;
  listenerX: number;
  listenerY: number;
  listenerFacing: number;
  listenerZoneId: string | null;
  sourceX: number;
  sourceY: number;
  sourceZoneId: string | null;
  maxDistance: number;
  wallOcclusionEnabled: boolean;
  headTracked: boolean;
}): AcousticLink {
  const {
    map,
    listenerX,
    listenerY,
    listenerFacing,
    listenerZoneId,
    sourceX,
    sourceY,
    sourceZoneId,
    maxDistance,
    wallOcclusionEnabled,
    headTracked,
  } = params;

  const dx = sourceX - listenerX;
  const dy = sourceY - listenerY;
  const distancePx = Math.hypot(dx, dy);
  const ppm = getMapPxPerMeter(map);
  const distanceMeters = Math.round((distancePx / ppm) * 10) / 10;

  // Compute left/right pan hint (-1 left, +1 right)
  let relX = dx;
  if (headTracked) {
    // Listener forward = (cos(f), sin(f)); right = (-sin(f), cos(f))
    relX = dx * -Math.sin(listenerFacing) + dy * Math.cos(listenerFacing);
  }
  const panHint = distancePx < 8 ? 0 : Math.max(-1, Math.min(1, relX / Math.max(distancePx, 120)));

  const lZone = getZoneById(map, listenerZoneId);
  const sZone = getZoneById(map, sourceZoneId);
  const lPrivate = lZone?.kind === 'private';
  const sPrivate = sZone?.kind === 'private';
  const sOnStage = sZone?.kind === 'stage';

  // 1. Both inside the exact same private room -> crisp clear intimate conversation
  if (lPrivate && sPrivate && lZone.id === sZone.id) {
    const gentleFade = 1 - Math.min(0.22, (distancePx / (14.5 * ppm)) * 0.22);
    return {
      distancePx,
      distanceMeters,
      audible: true,
      gain: gentleFade,
      filterHz: 20000,
      occludedCount: 0,
      wallHits: [],
      relation: 'same_private',
      panHint: panHint * 0.65,
      stageReverb: false,
      roomReverb: 0.08 + Math.min(0.1, distanceMeters * 0.025),
      diffracted: false,
    };
  }

  // 2. One is in a private room and the other is not -> soundproof isolation!
  if (lPrivate || sPrivate) {
    return {
      distancePx,
      distanceMeters,
      audible: false,
      gain: 0,
      filterHz: 320,
      occludedCount: 0,
      wallHits: [],
      relation: 'isolated_private',
      panHint,
      stageReverb: false,
      roomReverb: 0,
      diffracted: false,
    };
  }

  const isCompactIndoor = ppm >= 100;

  // 3. Source is standing on a Stage broadcast zone
  // On large open-floor maps (studio/garden), stage acts as a PA broadcast across the open floor.
  // On real-scale indoor rooms (classroom), stage boosts presence inside the room and naturally
  // muffles / diffracts through the open doorway once you walk out into the hall!
  if (sOnStage) {
    if (isCompactIndoor && wallOcclusionEnabled && distancePx > 12) {
      const occ = evaluateOcclusionWithDoorways(
        map,
        listenerX,
        listenerY,
        sourceX,
        sourceY,
        distancePx,
        ppm,
      );
      if (occ.wallHits.length > 0) {
        const base = Math.max(0.45, 1 / (1 + 0.1 * Math.max(0, distanceMeters - 1.0)));
        const g = Math.min(1, base * occ.attenuation);
        return {
          distancePx,
          distanceMeters,
          audible: g >= 0.012 && distancePx < maxDistance,
          gain: distancePx < maxDistance ? g : 0,
          filterHz: occ.filterHz,
          occludedCount: occ.wallHits.length,
          wallHits: occ.wallHits,
          relation: distancePx < maxDistance && g >= 0.012 ? 'open_muffled' : 'out_of_range',
          panHint,
          stageReverb: false,
          roomReverb: occ.diffracted ? 0.3 : 0.15,
          diffracted: occ.diffracted,
          virtualSourceX: occ.virtualSourceX,
          virtualSourceY: occ.virtualSourceY,
        };
      }
      const roomStageGain = Math.max(0.72, 1 / (1 + 0.075 * Math.max(0, distanceMeters - 1.0)));
      return {
        distancePx,
        distanceMeters,
        audible: true,
        gain: roomStageGain,
        filterHz: 19000,
        occludedCount: 0,
        wallHits: [],
        relation: 'stage_broadcast',
        panHint: panHint * 0.75,
        stageReverb: true,
        roomReverb: Math.min(0.32, 0.14 + distanceMeters * 0.035),
        diffracted: false,
      };
    }

    const stageGain = Math.max(0.56, 1 - (distancePx / 2400) * 0.4);
    return {
      distancePx,
      distanceMeters,
      audible: true,
      gain: stageGain,
      filterHz: 18000,
      occludedCount: 0,
      wallHits: [],
      relation: 'stage_broadcast',
      panHint: panHint * 0.55,
      stageReverb: true,
      roomReverb: 0.36,
      diffracted: false,
    };
  }

  // 4. Physical inverse-distance room falloff + real wall occlusion + open-doorway diffraction
  if (distancePx >= maxDistance) {
    return {
      distancePx,
      distanceMeters,
      audible: false,
      gain: 0,
      filterHz: 20000,
      occludedCount: 0,
      wallHits: [],
      relation: 'out_of_range',
      panHint,
      stageReverb: false,
      roomReverb: 0,
      diffracted: false,
    };
  }

  const distM = distancePx / ppm;
  const maxDistM = maxDistance / ppm;
  const refDistM = isCompactIndoor ? 1.0 : 1.15;

  let baseGain = 1;
  if (distM > refDistM) {
    // Natural inverse-distance indoor acoustic decay (voices stay clearly audible across a room!)
    const rolloffK = isCompactIndoor ? 0.145 : 0.135;
    baseGain = 1 / (1 + rolloffK * (distM - refDistM));

    // Gentle smooth taper in the outer 22% of maxDistance so audio reaches exact 0 without a click
    const taperStartM = Math.max(refDistM, maxDistM * 0.78);
    if (distM > taperStartM) {
      const t = (distM - taperStartM) / Math.max(0.001, maxDistM - taperStartM);
      baseGain *= Math.pow(Math.max(0, Math.cos(t * Math.PI * 0.5)), 1.25);
    }
  }

  let wallHits: SegmentHit[] = [];
  let filterHz = 20000;
  let attenuation = 1;
  let diffracted = false;
  let virtualSourceX: number | undefined;
  let virtualSourceY: number | undefined;

  if (wallOcclusionEnabled && distancePx > 12) {
    const occ = evaluateOcclusionWithDoorways(
      map,
      listenerX,
      listenerY,
      sourceX,
      sourceY,
      distancePx,
      ppm,
    );
    wallHits = occ.wallHits;
    attenuation = occ.attenuation;
    filterHz = occ.filterHz;
    diffracted = occ.diffracted;
    virtualSourceX = occ.virtualSourceX;
    virtualSourceY = occ.virtualSourceY;
  }

  const finalGain = baseGain * attenuation;
  if (finalGain < 0.012) {
    return {
      distancePx,
      distanceMeters,
      audible: false,
      gain: 0,
      filterHz,
      occludedCount: wallHits.length,
      wallHits,
      relation: 'out_of_range',
      panHint,
      stageReverb: false,
      roomReverb: 0,
      diffracted,
    };
  }

  // Natural direct-to-reverberant room cue: dry up close, subtly roomier across the room
  const baseRoomRev = isCompactIndoor
    ? Math.min(0.28, 0.035 + Math.max(0, distM - 0.5) * 0.058)
    : Math.min(0.22, 0.02 + Math.max(0, distM - 1.0) * 0.024);
  const roomReverb = diffracted
    ? Math.max(baseRoomRev, 0.3)
    : wallHits.length > 0
      ? Math.min(0.16, baseRoomRev * 0.7)
      : baseRoomRev;

  return {
    distancePx,
    distanceMeters,
    audible: true,
    gain: Math.min(1, finalGain),
    filterHz,
    occludedCount: wallHits.length,
    wallHits,
    relation: wallHits.length > 0 ? 'open_muffled' : 'open_clear',
    panHint,
    stageReverb: false,
    roomReverb,
    diffracted,
    virtualSourceX,
    virtualSourceY,
  };
}

/** Closest point on line segment AB to point P */
function closestPointOnSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): { x: number; y: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return { x: x1, y: y1 };
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return { x: x1 + t * dx, y: y1 + t * dy };
}

/** Resolves a circle (avatar) against map bounds, wall segments, and solid furniture on the active floor level */
export function resolveCollisions(
  map: MapDefinition,
  x: number,
  y: number,
  radius = AVATAR_RADIUS,
  floorLevel: StoryLevel = 0,
): { x: number; y: number } {
  let rx = x;
  let ry = y;
  const pad = radius + 12;

  const minX = map.outerBounds.x + pad;
  const maxX = map.outerBounds.x + map.outerBounds.w - pad;
  const minY = map.outerBounds.y + pad;
  const maxY = map.outerBounds.y + map.outerBounds.h - pad;

  const hash = map.walls.length + map.furniture.length > 24 ? getMapSpatialHash(map) : null;
  const queryPad = radius + 48;

  // Two passes resolve corners cleanly without jitter
  for (let pass = 0; pass < 2; pass++) {
    rx = Math.max(minX, Math.min(maxX, rx));
    ry = Math.max(minY, Math.min(maxY, ry));

    const walls = hash
      ? queryWallsAABB(hash, floorLevel, rx - queryPad, ry - queryPad, rx + queryPad, ry + queryPad)
      : map.walls;
    const furn = hash
      ? queryFurnitureAABB(hash, floorLevel, rx - queryPad, ry - queryPad, rx + queryPad, ry + queryPad)
      : map.furniture;

    // Walls (filtered to the avatar's current story level)
    for (const w of walls) {
      if (!hash && (w.level ?? 0) !== floorLevel) continue;
      const cp = closestPointOnSegment(rx, ry, w.x1, w.y1, w.x2, w.y2);
      const dx = rx - cp.x;
      const dy = ry - cp.y;
      const dist = Math.hypot(dx, dy);
      const minDist = radius + w.thickness * 0.5;
      if (dist < minDist) {
        if (dist > 1e-4) {
          const push = minDist - dist;
          rx += (dx / dist) * push;
          ry += (dy / dist) * push;
        } else {
          // Fallback perpendicular push
          const wdx = w.x2 - w.x1;
          const wdy = w.y2 - w.y1;
          const wlen = Math.hypot(wdx, wdy) || 1;
          rx += (-wdy / wlen) * minDist;
          ry += (wdx / wlen) * minDist;
        }
      }
    }

    // Solid furniture & closed doors (filtered to active story level)
    for (const f of furn) {
      if ((!f.solid && !isDoorClosed(f)) || (!hash && (f.level ?? 0) !== floorLevel)) continue;
      if (isCircularFurniture(f)) {
        const fr = Math.max(f.w, f.h) * 0.44;
        const dx = rx - f.x;
        const dy = ry - f.y;
        const dist = Math.hypot(dx, dy);
        const minDist = radius + fr;
        if (dist < minDist && dist > 1e-4) {
          const push = minDist - dist;
          rx += (dx / dist) * push;
          ry += (dy / dist) * push;
        }
      } else {
        const inset = 3;
        const hw = Math.max(2, f.w / 2 - inset);
        const hh = Math.max(2, f.h / 2 - inset);
        const fcx = f.x + f.w / 2;
        const fcy = f.y + f.h / 2;
        const rot = f.rotation ?? 0;
        const cosR = Math.cos(rot);
        const sinR = Math.sin(rot);

        // Transform avatar center into furniture's local space
        const dxW = rx - fcx;
        const dyW = ry - fcy;
        const lx = dxW * cosR + dyW * sinR;
        const ly = -dxW * sinR + dyW * cosR;

        const cx = Math.max(-hw, Math.min(hw, lx));
        const cy = Math.max(-hh, Math.min(hh, ly));
        const dlx = lx - cx;
        const dly = ly - cy;
        const dist = Math.hypot(dlx, dly);

        if (dist < radius) {
          let pushLx = 0;
          let pushLy = 0;
          if (dist > 1e-4) {
            const push = radius - dist;
            pushLx = (dlx / dist) * push;
            pushLy = (dly / dist) * push;
          } else {
            const dLeft = Math.abs(lx + hw);
            const dRight = Math.abs(hw - lx);
            const dTop = Math.abs(ly + hh);
            const dBottom = Math.abs(hh - ly);
            const m = Math.min(dLeft, dRight, dTop, dBottom);
            if (m === dLeft) pushLx = -hw - radius - lx;
            else if (m === dRight) pushLx = hw + radius - lx;
            else if (m === dTop) pushLy = -hh - radius - ly;
            else pushLy = hh + radius - ly;
          }
          // Rotate push vector back to world space
          rx += pushLx * cosR - pushLy * sinR;
          ry += pushLx * sinR + pushLy * cosR;
        }
      }
    }
  }

  return {
    x: Math.max(minX, Math.min(maxX, rx)),
    y: Math.max(minY, Math.min(maxY, ry)),
  };
}

/** Returns true if a circle at (x, y) is free of walls and solid furniture */
export function isPointWalkable(
  map: MapDefinition,
  x: number,
  y: number,
  radius = AVATAR_RADIUS * 0.85,
  floorLevel: StoryLevel = 0,
): boolean {
  const pad = radius + 8;
  if (
    x < map.outerBounds.x + pad ||
    x > map.outerBounds.x + map.outerBounds.w - pad ||
    y < map.outerBounds.y + pad ||
    y > map.outerBounds.y + map.outerBounds.h - pad
  ) {
    return false;
  }

  for (const w of map.walls) {
    if ((w.level ?? 0) !== floorLevel) continue;
    const cp = closestPointOnSegment(x, y, w.x1, w.y1, w.x2, w.y2);
    const minDist = radius + w.thickness * 0.5;
    if (Math.hypot(x - cp.x, y - cp.y) < minDist) return false;
  }

  for (const f of map.furniture) {
    if ((!f.solid && !isDoorClosed(f)) || (f.level ?? 0) !== floorLevel) continue;
    if (isCircularFurniture(f)) {
      const fr = Math.max(f.w, f.h) * 0.42;
      if (Math.hypot(x - f.x, y - f.y) < radius + fr) return false;
    } else {
      const hw = f.w / 2;
      const hh = f.h / 2;
      const dxW = x - (f.x + hw);
      const dyW = y - (f.y + hh);
      const rot = f.rotation ?? 0;
      const cosR = Math.cos(rot);
      const sinR = Math.sin(rot);
      const lx = dxW * cosR + dyW * sinR;
      const ly = -dxW * sinR + dyW * cosR;
      const cx = Math.max(-hw, Math.min(hw, lx));
      const cy = Math.max(-hh, Math.min(hh, ly));
      if (Math.hypot(lx - cx, ly - cy) < radius) return false;
    }
  }

  return true;
}

export function pickSafeSpawn(map: MapDefinition): { x: number; y: number } {
  for (let i = 0; i < 20; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.random() * map.spawnJitter;
    const cx = map.defaultSpawn.x + Math.cos(angle) * dist;
    const cy = map.defaultSpawn.y + Math.sin(angle) * dist;
    if (isPointWalkable(map, cx, cy, AVATAR_RADIUS)) {
      return { x: Math.round(cx), y: Math.round(cy) };
    }
  }
  return { ...map.defaultSpawn };
}

export function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

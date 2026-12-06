import type { FurnitureItem, MapDefinition, MapZone, WallMaterial, WallSegment } from '../maps/types';

export const AVATAR_RADIUS = 20;
export const PX_PER_METER = 44;
export const LEVEL_HEIGHT_M = 3.0;

/**
 * Computes exact walkable vertical elevation (in meters) at world pixel `(px, py)`.
 * Supports ground-floor raised teacher step (`stage_wood` +0.22m), `step_stairs` (0->0.22m),
 * `stairs` (0->1.10m), `platform` (+1.10m), full-story `tall_stairs` (0->3.0m), and
 * full walkable second-floor slabs (`FloorRegion.level === 1`, 3.0m).
 *
 * Pass `currentElevM` when simulating a walking avatar so walking UNDER a 2nd-floor slab
 * keeps them on the ground floor instead of teleporting up through the ceiling!
 */
export function getFloorElevation(
  map: MapDefinition,
  px: number,
  py: number,
  currentElevM?: number,
  forceLevel?: 0 | 1,
): number {
  const targetLvl: 0 | 1 | null = forceLevel ?? null;
  let maxElev = targetLvl === 1 ? LEVEL_HEIGHT_M : 0;

  // Check if avatar is standing inside a walkable second-floor deck slab
  let onUpperDeck = false;
  for (let i = 0; i < map.floors.length; i++) {
    const fl = map.floors[i];
    if (px < fl.x || px > fl.x + fl.w || py < fl.y || py > fl.y + fl.h) continue;
    const flLvl = fl.level ?? 0;
    if (flLvl === 1) {
      onUpperDeck = true;
      if (targetLvl === 1 || (currentElevM !== undefined && currentElevM >= 1.85)) {
        const deckY = fl.surface === 'stage_wood' ? LEVEL_HEIGHT_M + 0.22 : LEVEL_HEIGHT_M;
        if (deckY > maxElev) maxElev = deckY;
      }
    } else if (fl.surface === 'stage_wood' && targetLvl !== 1) {
      if (0.22 > maxElev) maxElev = 0.22;
    }
  }

  // Smooth walkable elevation across raised platforms, mid stairs, tall 2nd-floor stairs & entry steps
  for (let i = 0; i < map.furniture.length; i++) {
    const it = map.furniture[i];
    if (
      it.kind !== 'platform' &&
      it.kind !== 'stairs' &&
      it.kind !== 'tall_stairs' &&
      it.kind !== 'step_stairs'
    ) {
      continue;
    }
    const itLvl = it.level ?? 0;
    if (targetLvl !== null && itLvl !== targetLvl && it.kind !== 'tall_stairs') continue;
    if (currentElevM !== undefined && itLvl === 1 && currentElevM < 1.85) continue;

    const cx = it.x + it.w / 2;
    const cy = it.y + it.h / 2;
    const dx = px - cx;
    const dy = py - cy;
    const rot = -(it.rotation ?? 0);
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    const hw = it.w / 2;
    const hh = it.h / 2;
    if (Math.abs(lx) > hw || Math.abs(ly) > hh) continue;

    const base = itLvl * LEVEL_HEIGHT_M;
    if (it.kind === 'platform') {
      if (base + 1.1 > maxElev) maxElev = base + 1.1;
    } else if (it.kind === 'tall_stairs') {
      const t = Math.max(0, Math.min(1, (ly + hh) / Math.max(1, it.h)));
      const elev = t * LEVEL_HEIGHT_M;
      // When descending from the 2nd floor onto the staircase, follow the stair ramp smoothly
      if (onUpperDeck && currentElevM !== undefined && currentElevM >= 1.85) {
        return elev;
      }
      if (elev > maxElev) maxElev = elev;
    } else if (it.kind === 'stairs') {
      const t = Math.max(0, Math.min(1, (ly + hh) / Math.max(1, it.h)));
      const elev = base + t * 1.1;
      if (elev > maxElev) maxElev = elev;
    } else {
      const t = Math.max(0, Math.min(1, (ly + hh) / Math.max(1, it.h)));
      const elev = base + t * 0.42;
      if (elev > maxElev) maxElev = elev;
    }
  }

  return maxElev;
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
  if (wallHits.length === 0) {
    return { wallHits, attenuation: 1, filterHz: 20000, diffracted: false };
  }

  let attenuation = 1;
  let filterHz = 20000;
  for (const hit of wallHits) {
    attenuation *= hit.attenuation;
    filterHz = Math.min(filterHz, hit.occlusionHz);
    if (wallHits.length > 1) {
      filterHz = Math.max(260, filterHz * 0.72);
    }
  }

  // Open-doorway acoustic diffraction when only a single wall partition sits between people
  if (wallHits.length === 1) {
    const maxDetourPx = 2.6 * ppm;
    let bestAtten = attenuation;
    let bestHz = filterHz;
    let bestPortal: { x: number; y: number } | null = null;

    for (const item of map.furniture) {
      if (
        (item.kind !== 'doorway' &&
          item.kind !== 'single_door' &&
          item.kind !== 'double_door' &&
          item.kind !== 'iron_door' &&
          item.kind !== 'iron_double_door') ||
        item.solid
      ) {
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
  floorLevel: 0 | 1 = 0,
): { x: number; y: number } {
  let rx = x;
  let ry = y;
  const pad = radius + 12;

  const minX = map.outerBounds.x + pad;
  const maxX = map.outerBounds.x + map.outerBounds.w - pad;
  const minY = map.outerBounds.y + pad;
  const maxY = map.outerBounds.y + map.outerBounds.h - pad;

  // Two passes resolve corners cleanly without jitter
  for (let pass = 0; pass < 2; pass++) {
    rx = Math.max(minX, Math.min(maxX, rx));
    ry = Math.max(minY, Math.min(maxY, ry));

    // Walls (filtered to the avatar's current story level)
    for (const w of map.walls) {
      if ((w.level ?? 0) !== floorLevel) continue;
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

    // Solid furniture (filtered to active story level)
    for (const f of map.furniture) {
      if (!f.solid || (f.level ?? 0) !== floorLevel) continue;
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
  floorLevel: 0 | 1 = 0,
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
    if (!f.solid || (f.level ?? 0) !== floorLevel) continue;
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

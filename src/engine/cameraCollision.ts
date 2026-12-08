import type { MapDefinition } from '../maps/types';
import {
  getFloorElevation,
  getStoryBaseY,
  getWallEffectiveHeightM,
  getWallWorldBaseY,
  isDoorItemKind,
} from './geometry';

export interface ThirdPersonCamInput {
  map: MapDefinition;
  /** World scale factor converting 2D map px -> 3D meters (`1 / renderPpm`) */
  scale: number;
  /** Character head/shoulder anchor in 3D meters (X, Y, Z) */
  pivotX: number;
  pivotY: number;
  pivotZ: number;
  /** Ground elevation under the character in 3D meters */
  baseElevY: number;
  /** Ideal unoccluded camera position in 3D meters */
  idealX: number;
  idealY: number;
  idealZ: number;
  /** Camera clearance radius kept away from walls & ceilings (meters) */
  marginM?: number;
  /** Minimum allowed distance from pivot when wedged right beside a wall */
  minDistM?: number;
}

export interface ThirdPersonCamResult {
  x: number;
  y: number;
  z: number;
  /** Distance from pivot after wall/ceiling clamping */
  distanceM: number;
  /** True if pulled closer due to a wall/closed door/pillar */
  hitWall: boolean;
  /** True if lowered or pulled in to remain below a roof/upper floor */
  hitCeiling: boolean;
  /** Ceiling bottom Y directly above the character, or null if open sky */
  overheadCeilingY: number | null;
}

/**
 * Exact 3D ray-vs-AABB slab intersection on segment `p0 + t*(p1 - p0)` for `t in [0, 1]`.
 * Returns smallest entry `t` in `[0, 1]`, or `null` if no intersection.
 */
function intersectSegmentAABB(
  x0: number,
  y0: number,
  z0: number,
  dx: number,
  dy: number,
  dz: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number,
): number | null {
  let tMin = 0;
  let tMax = 1;

  // X slab
  if (Math.abs(dx) < 1e-8) {
    if (x0 < minX || x0 > maxX) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - x0) * inv;
    let t2 = (maxX - x0) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  // Y slab
  if (Math.abs(dy) < 1e-8) {
    if (y0 < minY || y0 > maxY) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (minY - y0) * inv;
    let t2 = (maxY - y0) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  // Z slab
  if (Math.abs(dz) < 1e-8) {
    if (z0 < minZ || z0 > maxZ) return null;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - z0) * inv;
    let t2 = (maxZ - z0) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  return tMin >= 0 && tMin <= 1 ? tMin : null;
}

/**
 * Intersects a 3D segment against a Y-axis-oriented box centered at `(cx, _, cz)` rotated by `cosR/sinR`.
 * Local X axis = `(cosR, sinR)`, local Z axis = `(-sinR, cosR)`.
 */
function intersectSegmentOBB(
  p0x: number,
  p0y: number,
  p0z: number,
  p1x: number,
  p1y: number,
  p1z: number,
  cx: number,
  cz: number,
  cosR: number,
  sinR: number,
  halfW: number,
  halfD: number,
  minY: number,
  maxY: number,
): number | null {
  const rx0 = p0x - cx;
  const rz0 = p0z - cz;
  const rx1 = p1x - cx;
  const rz1 = p1z - cz;

  const lx0 = rx0 * cosR + rz0 * sinR;
  const lz0 = -rx0 * sinR + rz0 * cosR;
  const lx1 = rx1 * cosR + rz1 * sinR;
  const lz1 = -rx1 * sinR + rz1 * cosR;

  return intersectSegmentAABB(
    lx0,
    p0y,
    lz0,
    lx1 - lx0,
    p1y - p0y,
    lz1 - lz0,
    -halfW,
    halfW,
    minY,
    maxY,
    -halfD,
    halfD,
  );
}

interface CeilingSlab {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  bottomY: number;
  topY: number;
}

function collectOverheadSlabs(map: MapDefinition, scale: number, pivotY: number): CeilingSlab[] {
  const slabs: CeilingSlab[] = [];
  const story0 = getStoryBaseY(map, 0);
  const story1 = getStoryBaseY(map, 1);
  const story2 = getStoryBaseY(map, 2);

  // 1. Explicit roof_slab, canopy, brick_balcony & platform elements
  for (const f of map.furniture) {
    if (
      f.kind !== 'roof_slab' &&
      f.kind !== 'canopy' &&
      f.kind !== 'brick_balcony' &&
      f.kind !== 'platform' &&
      f.kind !== 'rooftop_deck'
    ) {
      continue;
    }
    const lvl = f.level === 2 ? 2 : f.level === 1 ? 1 : 0;
    const lvlBase = lvl === 2 ? story2 : lvl === 1 ? story1 : story0;
    const minX = f.x * scale;
    const maxX = (f.x + f.w) * scale;
    const minZ = f.y * scale;
    const maxZ = (f.y + f.h) * scale;

    if (f.kind === 'roof_slab') {
      const defaultRoofY =
        lvl === 1 ? Math.max(2.98, story2 - story1) : Math.max(2.98, story1 - story0);
      const hasCustom =
        typeof f.heightM === 'number' &&
        Number.isFinite(f.heightM) &&
        f.heightM >= 1.5 &&
        f.heightM <= 6.5;
      const topY = lvlBase + (hasCustom ? f.heightM! : defaultRoofY);
      const bottomY = topY - 0.18;
      if (topY > pivotY + 0.05) {
        slabs.push({ minX, maxX, minZ, maxZ, bottomY, topY });
      }
    } else if (f.kind === 'canopy') {
      const topY = lvlBase + (typeof f.heightM === 'number' && f.heightM > 1.5 ? f.heightM : 2.95);
      const bottomY = topY - 0.14;
      if (topY > pivotY + 0.05) {
        slabs.push({ minX, maxX, minZ, maxZ, bottomY, topY });
      }
    } else if (f.kind === 'brick_balcony' || f.kind === 'rooftop_deck') {
      const topY = lvlBase + (typeof f.baseElevM === 'number' ? f.baseElevM : 0.05);
      const bottomY = topY - 0.28;
      if (bottomY > pivotY + 0.05) {
        slabs.push({ minX, maxX, minZ, maxZ, bottomY, topY: topY + 0.12 });
      }
    } else if (f.kind === 'platform') {
      const topY =
        lvlBase +
        (typeof f.baseElevM === 'number' ? f.baseElevM : 0) +
        (typeof f.heightM === 'number' ? f.heightM : 0.45);
      const bottomY = topY - 0.25;
      if (bottomY > pivotY + 0.15) {
        slabs.push({ minX, maxX, minZ, maxZ, bottomY, topY });
      }
    }
  }

  // 2. Upper-story floor slabs (`level >= 1`) act as ceilings for stories below
  for (const fl of map.floors) {
    const lvl = fl.level === 2 ? 2 : fl.level === 1 ? 1 : 0;
    if (lvl === 0 && !(typeof fl.elevM === 'number' && fl.elevM > pivotY + 0.25)) continue;
    const lvlBase = lvl === 2 ? story2 : lvl === 1 ? story1 : story0;
    const topY = lvlBase + (typeof fl.elevM === 'number' ? fl.elevM : 0);
    const bottomY = topY - 0.22;
    if (bottomY > pivotY + 0.08) {
      slabs.push({
        minX: fl.x * scale,
        maxX: (fl.x + fl.w) * scale,
        minZ: fl.y * scale,
        maxZ: (fl.y + fl.h) * scale,
        bottomY,
        topY: topY + 0.08,
      });
    }
  }

  return slabs;
}

/**
 * Resolves third-person camera collisions against EVERY solid/window wall, closed hinged door,
 * pillar, roof slab, balcony, and upper-story floor so the camera:
 * 1) NEVER clips behind any wall, closed door, or pillar.
 * 2) NEVER stays outside/above the roof when the player walks inside a building or under a slab —
 *    it smoothly drops underneath the ceiling so the character remains clearly visible.
 */
export function resolveThirdPersonCamera(input: ThirdPersonCamInput): ThirdPersonCamResult {
  const { map, scale, pivotX, pivotY, pivotZ, baseElevY } = input;
  const margin = input.marginM ?? 0.24;
  const minDist = input.minDistM ?? 0.52;

  let targetX = input.idealX;
  let targetY = input.idealY;
  let targetZ = input.idealZ;
  let hitCeiling = false;
  let hitWall = false;

  const slabs = collectOverheadSlabs(map, scale, pivotY);

  // 1. Check lowest ceiling directly above the character's head (small radius to catch doorway entries smoothly)
  let overheadCeilingY: number | null = null;
  const headPad = 0.28;
  for (const s of slabs) {
    if (
      pivotX >= s.minX - headPad &&
      pivotX <= s.maxX + headPad &&
      pivotZ >= s.minZ - headPad &&
      pivotZ <= s.maxZ + headPad &&
      s.bottomY > pivotY - 0.15
    ) {
      if (overheadCeilingY === null || s.bottomY < overheadCeilingY) {
        overheadCeilingY = s.bottomY;
      }
    }
  }

  // If the character is inside / underneath a roof or upper deck, push camera Y strictly under that ceiling
  // AND pull horizontal distance slightly closer when looking down steeply so framing stays natural!
  if (overheadCeilingY !== null) {
    const maxAllowedY = Math.max(baseElevY + 0.72, overheadCeilingY - margin);
    if (targetY > maxAllowedY) {
      hitCeiling = true;
      targetY = maxAllowedY;
      // Keep indoor third-person comfortable (pull in gently if user was zoomed far out outdoors)
      const hdx = targetX - pivotX;
      const hdz = targetZ - pivotZ;
      const hDist = Math.hypot(hdx, hdz);
      const maxIndoorHoriz = Math.max(2.6, (overheadCeilingY - baseElevY) * 1.45);
      if (hDist > maxIndoorHoriz) {
        const shrink = maxIndoorHoriz / hDist;
        targetX = pivotX + hdx * shrink;
        targetZ = pivotZ + hdz * shrink;
      }
    }
  }

  // Also ensure if the camera XZ lands directly above/inside any ceiling slab covering the target spot
  // when there's a ceiling crossing the ray, drop beneath it or stop before it
  let bestT = 1.0;

  for (const s of slabs) {
    const tHit = intersectSegmentAABB(
      pivotX,
      pivotY,
      pivotZ,
      targetX - pivotX,
      targetY - pivotY,
      targetZ - pivotZ,
      s.minX - margin * 0.5,
      s.maxX + margin * 0.5,
      s.bottomY - margin,
      s.topY + margin * 0.5,
      s.minZ - margin * 0.5,
      s.maxZ + margin * 0.5,
    );
    if (tHit !== null && tHit < bestT) {
      // If ideal camera tries to punch UP through a ceiling, lower targetY under the slab first
      // so the player keeps good camera distance instead of cramming onto their own back!
      if (targetY > s.bottomY - margin && pivotY < s.bottomY) {
        const lowerY = Math.max(baseElevY + 0.72, s.bottomY - margin);
        if (lowerY < targetY) {
          targetY = lowerY;
          hitCeiling = true;
          continue;
        }
      }
      bestT = tHit;
      hitCeiling = true;
    }
  }

  // Re-test slab intersection once after potential ceiling-drop so no oblique roof corner can clip
  if (hitCeiling) {
    for (const s of slabs) {
      const tHit = intersectSegmentAABB(
        pivotX,
        pivotY,
        pivotZ,
        targetX - pivotX,
        targetY - pivotY,
        targetZ - pivotZ,
        s.minX - margin * 0.35,
        s.maxX + margin * 0.35,
        s.bottomY - margin * 0.75,
        s.topY + margin * 0.35,
        s.minZ - margin * 0.35,
        s.maxZ + margin * 0.35,
      );
      if (tHit !== null && tHit > 0.01 && tHit < bestT) {
        bestT = tHit;
      }
    }
  }

  // 2. Test EVERY wall segment (all stories — vertical slab check respects stacked floors & door lintels!)
  const rayMinX = Math.min(pivotX, targetX) - margin - 0.5;
  const rayMaxX = Math.max(pivotX, targetX) + margin + 0.5;
  const rayMinZ = Math.min(pivotZ, targetZ) - margin - 0.5;
  const rayMaxZ = Math.max(pivotZ, targetZ) + margin + 0.5;
  const rayMinY = Math.min(pivotY, targetY) - margin;
  const rayMaxY = Math.max(pivotY, targetY) + margin;

  for (const w of map.walls) {
    const x1 = w.x1 * scale;
    const z1 = w.y1 * scale;
    const x2 = w.x2 * scale;
    const z2 = w.y2 * scale;
    if (
      Math.max(x1, x2) < rayMinX ||
      Math.min(x1, x2) > rayMaxX ||
      Math.max(z1, z2) < rayMinZ ||
      Math.min(z1, z2) > rayMaxZ
    ) {
      continue;
    }
    const wallBot = getWallWorldBaseY(map, w);
    const wallTop = wallBot + getWallEffectiveHeightM(w);
    if (wallTop < rayMinY || wallBot > rayMaxY) continue;

    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.02) continue;

    const cosR = dx / len;
    const sinR = dz / len;
    const halfW = len * 0.5 + margin * 0.45;
    const halfD = Math.max(0.06, w.thickness * scale * 0.5) + margin;
    const cx = (x1 + x2) * 0.5;
    const cz = (z1 + z2) * 0.5;

    const tHit = intersectSegmentOBB(
      pivotX,
      pivotY,
      pivotZ,
      targetX,
      targetY,
      targetZ,
      cx,
      cz,
      cosR,
      sinR,
      halfW,
      halfD,
      wallBot - margin * 0.25,
      wallTop + margin * 0.35,
    );
    if (tHit !== null && tHit < bestT) {
      // Ignore degenerate t=0 when player stands literally flush against wall corner unless backing into it
      if (tHit > 0.001) {
        bestT = tHit;
        hitWall = true;
      } else {
        // Check if segment moves deeper into the wall normal
        const rx = targetX - pivotX;
        const rz = targetZ - pivotZ;
        const nX = -sinR;
        const nZ = cosR;
        const side = (pivotX - cx) * nX + (pivotZ - cz) * nZ;
        const moveDot = rx * nX + rz * nZ;
        if (side * moveDot < 0) {
          bestT = Math.min(bestT, 0.08);
          hitWall = true;
        }
      }
    }
  }

  // 3. Test CLOSED hinged doors & thick structural pillars
  const story0 = getStoryBaseY(map, 0);
  const story1 = getStoryBaseY(map, 1);
  const story2 = getStoryBaseY(map, 2);
  for (const f of map.furniture) {
    const isClosedDoor = isDoorItemKind(f.kind) && f.doorOpen === false;
    const isPillar = f.kind === 'pillar';
    if (!isClosedDoor && !isPillar) continue;

    const cx = (f.x + f.w * 0.5) * scale;
    const cz = (f.y + f.h * 0.5) * scale;
    const maxR = Math.max(f.w, f.h) * scale * 0.65 + margin;
    if (cx + maxR < rayMinX || cx - maxR > rayMaxX || cz + maxR < rayMinZ || cz - maxR > rayMaxZ) {
      continue;
    }

    const lvl = f.level === 2 ? 2 : f.level === 1 ? 1 : 0;
    const lvlBase = lvl === 2 ? story2 : lvl === 1 ? story1 : story0;
    const fBot = lvlBase + (typeof f.baseElevM === 'number' ? f.baseElevM : 0);
    const fH = isPillar
      ? typeof f.heightM === 'number' && f.heightM > 0.3
        ? f.heightM
        : 3.1
      : typeof f.heightM === 'number' && f.heightM > 0.5
        ? f.heightM
        : 2.3;
    const fTop = fBot + fH;
    if (fTop < rayMinY || fBot > rayMaxY) continue;

    const rot = f.rotation ?? 0;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const halfW = f.w * scale * 0.5 + margin * 0.35;
    const halfD = Math.max(0.06, f.h * scale * 0.5) + margin * 0.85;

    const tHit = intersectSegmentOBB(
      pivotX,
      pivotY,
      pivotZ,
      targetX,
      targetY,
      targetZ,
      cx,
      cz,
      cosR,
      sinR,
      halfW,
      halfD,
      fBot,
      fTop + margin * 0.2,
    );
    if (tHit !== null && tHit > 0.001 && tHit < bestT) {
      bestT = tHit;
      hitWall = true;
    }
  }

  const segDx = targetX - pivotX;
  const segDy = targetY - pivotY;
  const segDz = targetZ - pivotZ;
  const fullDist = Math.hypot(segDx, segDy, segDz);

  let finalT = bestT;
  if (fullDist > 1e-4 && bestT < 1) {
    // Back off slightly from exact contact face so camera frustum never clips into texture
    const pullBackT = Math.max(0, bestT - 0.06 / fullDist);
    const minT = Math.min(bestT, minDist / fullDist);
    finalT = Math.max(minT, pullBackT);
  }

  let outX = pivotX + segDx * finalT;
  let outY = pivotY + segDy * finalT;
  let outZ = pivotZ + segDz * finalT;

  // 4. Final strict floor & overhead clamp so camera never dips below floor or above overhead ceiling
  const groundAtCam = getFloorElevation(map, outX / scale, outZ / scale, baseElevY);
  const floorFloor = Math.min(pivotY - 0.15, Math.max(baseElevY + 0.24, groundAtCam + 0.24));
  if (outY < floorFloor) outY = floorFloor;
  if (overheadCeilingY !== null) {
    const strictCeil = Math.max(baseElevY + 0.6, overheadCeilingY - margin);
    if (outY > strictCeil) {
      outY = strictCeil;
      hitCeiling = true;
    }
  }

  const distanceM = Math.hypot(outX - pivotX, outY - pivotY, outZ - pivotZ);
  return {
    x: outX,
    y: outY,
    z: outZ,
    distanceM,
    hitWall,
    hitCeiling,
    overheadCeilingY,
  };
}

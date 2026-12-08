import type { FurnitureItem, MapDefinition, StoryLevel } from '../maps/types';
import {
  CAR_SPECS,
  DRIVABLE_CAR_KINDS,
  getCarDisplayName,
  isDrivableCarKind,
  type DrivableCarKind,
} from '../../shared/carKinds';
import { getMapPxPerMeter, isDoorClosed, resolveCollisions } from './geometry';
import {
  hasDriftTrack,
  queryDriftTrackSurface,
  resolveDriftParkCollision,
} from './driftTrack';

export { CAR_SPECS, DRIVABLE_CAR_KINDS, getCarDisplayName, isDrivableCarKind };
export type { DrivableCarKind };

export interface CarInput {
  /** Forward throttle (0..1) */
  throttle: number;
  /** Brake / reverse (0..1) */
  brake: number;
  /** Steering input: -1 = left, +1 = right (in screen/world 2D where +Y is south, +heading rotates CW) */
  steer: number;
  /** Handbrake (Space / Shift) — drops rear lateral grip for crisp arcade drifting */
  handbrake: boolean;
}

export interface CarDriveState {
  carId: string;
  /** Vehicle model kind (drives per-model accel, top speed, steering & drift feel) */
  carKind: DrivableCarKind;
  /** Center X in map pixel coordinates */
  x: number;
  /** Center Y in map pixel coordinates */
  y: number;
  /** Heading in radians (0 = +X east, +PI/2 = +Y south; matches FurnitureItem.rotation) */
  heading: number;
  /** World velocity X (px/s) */
  vx: number;
  /** World velocity Y (px/s) */
  vy: number;
  /** Yaw angular velocity (rad/s) */
  angularVel: number;
  /** Front wheel steering angle (rad) */
  steerAngle: number;
  /** Cumulative wheel spin rotation (rad) */
  wheelSpin: number;
  /** Chassis lateral roll for 3D suspension feel (rad) */
  bodyRoll: number;
  /** Chassis longitudinal pitch on accel/brake (rad) */
  bodyPitch: number;
  /** Signed forward speed in m/s (positive forward, negative reverse) */
  forwardSpeedMps: number;
  /** Total ground speed in m/s */
  speedMps: number;
  /** Lateral slip speed in m/s */
  lateralSpeedMps: number;
  /** Slip angle in radians between heading and velocity vector */
  slipAngle: number;
  /** Normalized drift intensity 0..1 (drives skid marks, tire smoke & HUD DRIFT badge) */
  driftIntensity: number;
  /** Running drift combo score for fun feedback */
  driftScore: number;
  /** Seconds since last strong drift (auto-resets combo after cooldown) */
  driftCooldown: number;
  /** True when braking lights should glow bright red */
  braking: boolean;
  /** True when reverse white lights should glow */
  reversing: boolean;
  /** Active story level */
  level: StoryLevel;
  /** Car footprint in px (default 174 × 72 for Pride 131) */
  w: number;
  h: number;
}

export function createCarDriveState(item: FurnitureItem): CarDriveState {
  const lvl: StoryLevel = item.level === 2 ? 2 : item.level === 1 ? 1 : 0;
  const carKind: DrivableCarKind = isDrivableCarKind(item.kind) ? item.kind : 'pride_car';
  return {
    carId: item.id,
    carKind,
    x: item.x + item.w / 2,
    y: item.y + item.h / 2,
    heading: item.rotation ?? 0,
    vx: 0,
    vy: 0,
    angularVel: 0,
    steerAngle: 0,
    wheelSpin: 0,
    bodyRoll: 0,
    bodyPitch: 0,
    forwardSpeedMps: 0,
    speedMps: 0,
    lateralSpeedMps: 0,
    slipAngle: 0,
    driftIntensity: 0,
    driftScore: 0,
    driftCooldown: 0,
    braking: false,
    reversing: false,
    level: lvl,
    w: item.w,
    h: item.h,
  };
}

/**
 * Computes a safe exit position right next to the driver's door (left side of the car),
 * falling back to the passenger side or rear if parked flush against a wall.
 */
export function computeCarExitPoint(
  map: MapDefinition,
  state: Pick<CarDriveState, 'x' | 'y' | 'heading' | 'w' | 'h' | 'level'>,
): { x: number; y: number } {
  const cos = Math.cos(state.heading);
  const sin = Math.sin(state.heading);
  // In 2D canvas coords (+X east, +Y south), left of heading is (+sin, -cos)
  const leftX = sin;
  const leftY = -cos;
  const sideDist = state.h * 0.5 + 28;
  const rearDist = state.w * 0.5 + 30;
  const candidates = [
    { x: state.x + leftX * sideDist, y: state.y + leftY * sideDist },
    { x: state.x - leftX * sideDist, y: state.y - leftY * sideDist },
    { x: state.x - cos * rearDist, y: state.y - sin * rearDist },
    { x: state.x + cos * rearDist, y: state.y + sin * rearDist },
  ];
  for (const c of candidates) {
    const res = resolveCollisions(map, c.x, c.y, 14, state.level);
    if (Math.hypot(res.x - c.x, res.y - c.y) < 12) {
      return res;
    }
  }
  return resolveCollisions(map, candidates[0].x, candidates[0].y, 14, state.level);
}

/**
 * Lightweight 3-circle oriented capsule collision test against walls, closed doors,
 * map bounds, and other solid furniture (skipping the driven car itself!).
 */
function resolveCarCollision(
  map: MapDefinition,
  x: number,
  y: number,
  heading: number,
  w: number,
  h: number,
  level: StoryLevel,
  selfCarId: string,
): { x: number; y: number; hit: boolean; nx: number; ny: number } {
  const r = Math.max(16, h * 0.44);
  const halfOffset = Math.max(0, w * 0.5 - r * 0.92);
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);

  let cx = x;
  let cy = y;
  let totalDx = 0;
  let totalDy = 0;
  let hit = false;

  const minX = map.outerBounds.x + r + 8;
  const maxX = map.outerBounds.x + map.outerBounds.w - r - 8;
  const minY = map.outerBounds.y + r + 8;
  const maxY = map.outerBounds.y + map.outerBounds.h - r - 8;

  const offsets = [-halfOffset, 0, halfOffset];

  for (let pass = 0; pass < 2; pass++) {
    for (let oi = 0; oi < offsets.length; oi++) {
      const off = offsets[oi];
      const ox = cos * off;
      const oy = sin * off;
      let px = cx + ox;
      let py = cy + oy;
      const startX = px;
      const startY = py;

      // Outer world perimeter
      if (px < minX) px = minX;
      else if (px > maxX) px = maxX;
      if (py < minY) py = minY;
      else if (py > maxY) py = maxY;

      // Walls on the same story level
      for (let i = 0; i < map.walls.length; i++) {
        const wl = map.walls[i];
        if ((wl.level ?? 0) !== level) continue;
        const wx = wl.x2 - wl.x1;
        const wy = wl.y2 - wl.y1;
        const lenSq = wx * wx + wy * wy;
        const t =
          lenSq > 1e-6
            ? Math.max(0, Math.min(1, ((px - wl.x1) * wx + (py - wl.y1) * wy) / lenSq))
            : 0;
        const cpx = wl.x1 + wx * t;
        const cpy = wl.y1 + wy * t;
        const dx = px - cpx;
        const dy = py - cpy;
        const dist = Math.hypot(dx, dy);
        const minD = r + wl.thickness * 0.5;
        if (dist < minD) {
          if (dist > 1e-4) {
            const push = minD - dist;
            px += (dx / dist) * push;
            py += (dy / dist) * push;
          } else {
            px += minD;
          }
        }
      }

      // Solid furniture & closed doors (excluding our own Pride car)
      for (let i = 0; i < map.furniture.length; i++) {
        const f = map.furniture[i];
        if (f.id === selfCarId) continue;
        if ((!f.solid && !isDoorClosed(f)) || (f.level ?? 0) !== level) continue;
        const fcx = f.x + f.w * 0.5;
        const fcy = f.y + f.h * 0.5;
        // Quick broadphase circle reject
        const maxR = Math.hypot(f.w * 0.5, f.h * 0.5) + r;
        if (Math.abs(px - fcx) > maxR || Math.abs(py - fcy) > maxR) continue;

        const rot = f.rotation ?? 0;
        const rc = Math.cos(-rot);
        const rs = Math.sin(-rot);
        const relX = px - fcx;
        const relY = py - fcy;
        const lx = relX * rc - relY * rs;
        const ly = relX * rs + relY * rc;
        const hw = f.w * 0.5;
        const hh = f.h * 0.5;
        const clx = Math.max(-hw, Math.min(hw, lx));
        const cly = Math.max(-hh, Math.min(hh, ly));
        const dx = lx - clx;
        const dy = ly - cly;
        const dist = Math.hypot(dx, dy);
        if (dist < r) {
          let pushLx = 0;
          let pushLy = 0;
          if (dist > 1e-4) {
            const push = r - dist;
            pushLx = (dx / dist) * push;
            pushLy = (dy / dist) * push;
          } else {
            const penX = hw - Math.abs(lx) + r;
            const penY = hh - Math.abs(ly) + r;
            if (penX < penY) pushLx = lx >= 0 ? penX : -penX;
            else pushLy = ly >= 0 ? penY : -penY;
          }
          const fc = Math.cos(rot);
          const fs = Math.sin(rot);
          px += pushLx * fc - pushLy * fs;
          py += pushLx * fs + pushLy * fc;
        }
      }

      const dpx = px - startX;
      const dpy = py - startY;
      if (dpx !== 0 || dpy !== 0) {
        hit = true;
        cx += dpx;
        cy += dpy;
        totalDx += dpx;
        totalDy += dpy;
      }
    }
  }

  const nLen = Math.hypot(totalDx, totalDy);
  return {
    x: cx,
    y: cy,
    hit,
    nx: nLen > 1e-4 ? totalDx / nLen : 0,
    ny: nLen > 1e-4 ? totalDy / nLen : 0,
  };
}

/**
 * Advances Pride 131 arcade-drift physics by `dt` seconds (pure, zero-allocation hot path).
 * Tuned for silky, controllable keyboard drifting & donuts on both school yards and open worlds!
 */
export function stepCarPhysics(
  state: CarDriveState,
  input: CarInput,
  map: MapDefinition,
  rawDt: number,
): void {
  const dt = Math.min(0.05, Math.max(0.0005, rawDt));
  const ppm = Math.min(getMapPxPerMeter(map), 50);

  // Convert current velocity to meters/sec in world space
  let vxM = state.vx / ppm;
  let vyM = state.vy / ppm;

  const fx = Math.cos(state.heading);
  const fy = Math.sin(state.heading);
  const rx = -fy; // right vector in 2D canvas coords (+X east, +Y south)
  const ry = fx;

  let vFwd = vxM * fx + vyM * fy;
  let vLat = vxM * rx + vyM * ry;

  // Per-model arcade tuning (Pride 131 preserves exact baseline: 0.56 / 16.2 / 11.8 / 1.0)
  const spec = CAR_SPECS[state.carKind ?? 'pride_car'] ?? CAR_SPECS.pride_car;

  // Responsive steering angle for visual front wheels & turn rate
  const maxSteer = spec.maxSteer;
  const targetSteer = Math.max(-1, Math.min(1, input.steer)) * maxSteer;
  const steerLerp = 1 - Math.exp(-(Math.abs(targetSteer) > 0.01 ? 11.5 : 13.5) * dt);
  state.steerAngle += (targetSteer - state.steerAngle) * steerLerp;

  // Longitudinal engine / brake / reverse / handbrake forces
  const maxFwdMps = spec.maxFwdMps;
  const maxRevMps = 5.4;
  const engineAccel = spec.engineAccel;
  const revAccel = 7.4;
  const brakeDecel = 17.5;
  const handbrakeDecel = 4.6; // keeps enough momentum to hold long smoky drifts!

  const throttle = Math.max(0, Math.min(1, input.throttle));
  const brake = Math.max(0, Math.min(1, input.brake));
  const hb = input.handbrake;

  let longAccel = 0;
  let braking = false;
  let reversing = false;

  if (throttle > 0.01) {
    if (vFwd < -0.4) {
      longAccel += brakeDecel * throttle;
      braking = true;
    } else {
      // Smooth torque curve with crisp low-end launch & slight drift kick
      const speedRatio = Math.max(0, vFwd / maxFwdMps);
      longAccel += engineAccel * throttle * (1 - 0.62 * speedRatio * speedRatio);
    }
  }

  if (brake > 0.01) {
    if (vFwd > 0.45) {
      longAccel -= brakeDecel * brake;
      braking = true;
    } else {
      const revRatio = Math.max(0, -vFwd / maxRevMps);
      longAccel -= revAccel * brake * (1 - 0.65 * revRatio);
      reversing = true;
    }
  }

  if (hb) {
    braking = true;
    const sign = Math.sign(vFwd);
    // Keep partial drive when throttling + handbraking so user can hold continuous drifts!
    const hbDrag = throttle > 0.2 ? handbrakeDecel * 0.42 : handbrakeDecel * 1.45;
    if (Math.abs(vFwd) > 0.2) {
      longAccel -= sign * hbDrag;
    } else {
      vFwd = 0;
    }
  }

  vFwd += longAccel * dt;

  // Natural rolling resistance + quadratic aero drag
  const rollingDrag = throttle < 0.05 && brake < 0.05 ? 1.55 : 0.22;
  vFwd *= Math.exp(-rollingDrag * dt);
  vFwd -= Math.sign(vFwd) * 0.0085 * vFwd * vFwd * dt;
  vFwd = Math.max(-maxRevMps, Math.min(maxFwdMps, vFwd));

  // Steering angular velocity & drift oversteer kick
  const absSpeed = Math.hypot(vFwd, vLat);
  const speedSteerFactor = Math.min(1, absSpeed / 2.2);
  const reverseSign = vFwd >= -0.15 ? 1 : -1;
  const steerNorm = state.steerAngle / maxSteer;

  // Detect active power-slide / handbrake drift
  const sharpTurnAtSpeed = Math.abs(steerNorm) > 0.65 && vFwd > 7.4 && throttle > 0.3;
  const driftingNow = (hb && absSpeed > 2.3) || sharpTurnAtSpeed || Math.abs(vLat) > 2.1;

  // High speed slightly softens ordinary turn rate, while handbrake amplifies rear swing-out
  const highSpeedTame = 1 / (1 + Math.max(0, absSpeed - 7) * 0.055);
  const baseYawRate = hb ? 3.55 : sharpTurnAtSpeed ? 2.95 : 2.55;
  let targetAngVel = steerNorm * reverseSign * speedSteerFactor * baseYawRate * highSpeedTame;

  // Gentle auto-stabilizing counter-steer when user releases A/D mid-drift
  if (Math.abs(steerNorm) < 0.08 && Math.abs(vLat) > 0.8 && vFwd > 1.5) {
    targetAngVel += Math.max(-1.1, Math.min(1.1, -vLat * 0.14));
  }

  const yawResp = hb ? 7.2 : 10.2;
  state.angularVel += (targetAngVel - state.angularVel) * (1 - Math.exp(-yawResp * dt));
  state.heading += state.angularVel * dt;

  // Keep heading wrapped cleanly inside [-PI, PI]
  if (state.heading > Math.PI) state.heading -= Math.PI * 2;
  else if (state.heading < -Math.PI) state.heading += Math.PI * 2;

  // Rotate existing velocity vector into the NEW car basis — this naturally creates real lateral slip!
  const nfx = Math.cos(state.heading);
  const nfy = Math.sin(state.heading);
  const nrx = -nfy;
  const nry = nfx;

  vxM = vFwd * fx + vLat * rx;
  vyM = vFwd * fy + vLat * ry;

  vFwd = vxM * nfx + vyM * nfy;
  vLat = vxM * nrx + vyM * nry;

  // Lateral tire friction: low when drifting/handbraking (smoky sideways slide!), crisp otherwise
  const lateralGrip =
    (hb ? 1.25 : driftingNow ? 2.25 : 7.4) * spec.rearGripScale;
  vLat *= Math.exp(-lateralGrip * dt);

  // Subtle forward push from engine during wide drift so the Pride powers cleanly around corners
  if (driftingNow && throttle > 0.25 && vFwd > 2.0) {
    vFwd = Math.min(maxFwdMps * 0.92, vFwd + Math.abs(vLat) * 0.18 * throttle * dt);
  }

  // Outdoor Drift & Race Park surface feel: smooth grass drag off-track, gentle grip boost on circuit/skidpad
  const trackEnabled = state.level === 0 && hasDriftTrack(map);
  if (trackEnabled) {
    const surf = queryDriftTrackSurface(state.x, state.y);
    if (surf.zone === 'infield') {
      const grassDrag = Math.exp(-0.65 * dt);
      vFwd *= grassDrag;
      vLat *= Math.exp(-0.35 * dt);
    } else if ((surf.zone === 'circuit' || surf.zone === 'skidpad') && throttle > 0.25 && vFwd > 4.0) {
      // Extra open-circuit headroom & sustained smoky drift power on track asphalt!
      const boostCap = maxFwdMps * 1.18;
      if (vFwd < boostCap) {
        vFwd = Math.min(boostCap, vFwd + (driftingNow ? 1.45 : 2.1) * throttle * dt);
      }
    }
  }

  // Clamp dead-zone jitter when parked
  if (Math.abs(vFwd) < 0.04 && Math.abs(vLat) < 0.04 && throttle < 0.01 && brake < 0.01) {
    vFwd = 0;
    vLat = 0;
    state.angularVel = 0;
  }

  // Recombine into world px/s and integrate position
  vxM = vFwd * nfx + vLat * nrx;
  vyM = vFwd * nfy + vLat * nry;
  state.vx = vxM * ppm;
  state.vy = vyM * ppm;

  const nextX = state.x + state.vx * dt;
  const nextY = state.y + state.vy * dt;

  const col = resolveCarCollision(
    map,
    nextX,
    nextY,
    state.heading,
    state.w,
    state.h,
    state.level,
    state.carId,
  );
  state.x = col.x;
  state.y = col.y;
  let anyHit = col.hit;

  if (col.hit) {
    // Project velocity away from wall normal so car slides smoothly along walls with realistic impact damping
    const vn = state.vx * col.nx + state.vy * col.ny;
    if (vn < 0) {
      const restitution = Math.abs(vn) > 3.5 * ppm ? 0.24 : 0.05;
      state.vx -= (1 + restitution) * vn * col.nx;
      state.vy -= (1 + restitution) * vn * col.ny;
      state.vx *= 0.82;
      state.vy *= 0.82;
      state.angularVel *= 0.5;
    }
  }

  if (trackEnabled) {
    const carBoundR = Math.min(state.w, state.h) * 0.48 + 8;
    const parkCol = resolveDriftParkCollision(state.x, state.y, carBoundR, state.vx, state.vy);
    if (parkCol.hit) {
      state.x = parkCol.x;
      state.y = parkCol.y;
      state.vx = parkCol.vx;
      state.vy = parkCol.vy;
      state.angularVel *= 0.6;
      anyHit = true;
    }
  }

  // Derived telemetry for 3D wheel spin, suspension tilt, skid marks, smoke & HUD speedometer
  const finalVxM = state.vx / ppm;
  const finalVyM = state.vy / ppm;
  const finalFwd = finalVxM * nfx + finalVyM * nfy;
  const finalLat = finalVxM * nrx + finalVyM * nry;
  const totalSpeed = Math.hypot(finalVxM, finalVyM);

  state.forwardSpeedMps = finalFwd;
  state.lateralSpeedMps = finalLat;
  state.speedMps = totalSpeed;
  state.slipAngle = totalSpeed > 0.6 ? Math.atan2(finalLat, Math.abs(finalFwd) + 0.35) : 0;

  // Drift intensity (0..1)
  const rawSlip = Math.abs(finalLat) > 1.15 && totalSpeed > 2.2
    ? Math.min(1, (Math.abs(finalLat) - 1.0) / 4.2 + (hb ? 0.25 : 0))
    : 0;
  state.driftIntensity += (rawSlip - state.driftIntensity) * (1 - Math.exp(-9 * dt));
  if (state.driftIntensity < 0.01) state.driftIntensity = 0;

  if (state.driftIntensity > 0.25) {
    state.driftScore += Math.round(state.driftIntensity * totalSpeed * 22 * dt);
    state.driftCooldown = 1.6;
  } else if (state.driftCooldown > 0) {
    state.driftCooldown = Math.max(0, state.driftCooldown - dt);
    if (state.driftCooldown === 0) state.driftScore = 0;
  }

  // Visual wheel spin (13-inch Pride tire outer radius ≈ 0.285m)
  const wheelRadiusM = 0.285;
  state.wheelSpin = (state.wheelSpin + (finalFwd * dt) / wheelRadiusM) % (Math.PI * 2);

  // Plush soft Pride suspension body roll & accel/brake pitch!
  const targetRoll = Math.max(-0.085, Math.min(0.085, -finalLat * 0.014 - state.angularVel * 0.012));
  const targetPitch = Math.max(-0.055, Math.min(0.055, -longAccel * 0.0026));
  const suspLerp = 1 - Math.exp(-9.5 * dt);
  state.bodyRoll += (targetRoll - state.bodyRoll) * suspLerp;
  state.bodyPitch += (targetPitch - state.bodyPitch) * suspLerp;

  state.braking = braking || (anyHit && totalSpeed > 2);
  state.reversing = reversing && finalFwd <= 0.1;
}

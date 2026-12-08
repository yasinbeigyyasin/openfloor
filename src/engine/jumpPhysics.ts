/**
 * Crisp, frame-rate-independent character jump kinematics with coyote time,
 * jump input buffering, and smooth first-person landing-dip spring.
 */

export const JUMP_GRAVITY_MPS2 = 18.5;
export const JUMP_VELOCITY_MPS = 5.85; // Peak height: v^2 / (2g) ≈ 0.925 m, hang time ≈ 0.63 s
export const COYOTE_TIME_SEC = 0.11;
export const JUMP_BUFFER_SEC = 0.12;
export const MAX_SYNCED_JUMP_Y_M = 1.8;

export interface JumpState {
  /** Current vertical height above the floor/stair surface (meters, >= 0). */
  y: number;
  /** Current vertical velocity (m/s). */
  vy: number;
  /** True when resting cleanly on the ground surface. */
  grounded: boolean;
  /** Remaining coyote-time window allowing late jumps after stepping off a ledge (seconds). */
  coyoteSec: number;
  /** Remaining buffered jump press window firing automatically on touchdown (seconds). */
  bufferSec: number;
  /** Smooth camera landing-dip offset (meters, >= 0, subtracted from 1P eye height). */
  landDipM: number;
  /** Velocity of the landing-dip spring recovery. */
  landDipVel: number;
}

export interface JumpStepResult {
  jumped: boolean;
  landed: boolean;
  /** Downward landing speed (m/s, >= 0) when `landed` is true. */
  impactSpeed: number;
}

export function createJumpState(): JumpState {
  return {
    y: 0,
    vy: 0,
    grounded: true,
    coyoteSec: COYOTE_TIME_SEC,
    bufferSec: 0,
    landDipM: 0,
    landDipVel: 0,
  };
}

/** Records a jump button/key press with short input buffering so landings feel responsive. */
export function requestJump(state: JumpState): void {
  state.bufferSec = JUMP_BUFFER_SEC;
}

/** Immediately zeroes jump motion (used when sitting, entering a car, or toggling build mode). */
export function resetJumpState(state: JumpState): void {
  state.y = 0;
  state.vy = 0;
  state.grounded = true;
  state.coyoteSec = COYOTE_TIME_SEC;
  state.bufferSec = 0;
  state.landDipM = 0;
  state.landDipVel = 0;
}

/**
 * Advances jump physics by `dtSec`.
 * - `canJump`: false while driving, sitting, or in build mode (suppresses new jump launches).
 * - `groundDeltaM`: optional change in underlying floor elevation this frame (positive going upstairs).
 *   When stepping down a small ledge in air, keeps altitude continuous instead of teleporting down.
 */
export function stepJumpPhysics(
  state: JumpState,
  dtSec: number,
  canJump: boolean,
  groundDeltaM = 0,
): JumpStepResult {
  const dt = Math.min(0.05, Math.max(0.0005, Number.isFinite(dtSec) ? dtSec : 1 / 60));
  let jumped = false;
  let landed = false;
  let impactSpeed = 0;

  if (!canJump) {
    state.bufferSec = 0;
    if (!state.grounded || state.y > 0) {
      resetJumpState(state);
    } else if (state.landDipM > 0.0005) {
      state.landDipM *= Math.exp(-16 * dt);
      if (state.landDipM < 0.0005) state.landDipM = 0;
    }
    return { jumped: false, landed: false, impactSpeed: 0 };
  }

  // Compensate airborne relative height when moving over stairs/curbs/stages
  if (!state.grounded && Number.isFinite(groundDeltaM) && Math.abs(groundDeltaM) > 0.0001) {
    state.y -= groundDeltaM;
    if (state.y <= 0) {
      impactSpeed = Math.max(0, -state.vy);
      state.y = 0;
      state.vy = 0;
      state.grounded = true;
      if (impactSpeed > 1.2) {
        landed = true;
        state.landDipM = Math.min(0.11, impactSpeed * 0.015);
        state.landDipVel = 0;
      }
    }
  } else if (state.grounded && groundDeltaM < -0.28) {
    // Stepped off a raised platform/balcony drop — transition smoothly into gravity fall with coyote time
    state.y = Math.min(MAX_SYNCED_JUMP_Y_M, -groundDeltaM);
    state.vy = 0;
    state.grounded = false;
    state.coyoteSec = COYOTE_TIME_SEC;
  }

  // Update coyote & input buffer timers
  if (state.grounded) {
    state.coyoteSec = COYOTE_TIME_SEC;
  } else if (state.coyoteSec > 0) {
    state.coyoteSec = Math.max(0, state.coyoteSec - dt);
  }
  if (state.bufferSec > 0) {
    state.bufferSec = Math.max(0, state.bufferSec - dt);
  }

  // Fire jump when buffered and grounded (or still inside coyote window)
  if (state.bufferSec > 0 && (state.grounded || state.coyoteSec > 0)) {
    state.vy = JUMP_VELOCITY_MPS;
    state.grounded = false;
    state.coyoteSec = 0;
    state.bufferSec = 0;
    state.landDipM = 0;
    state.landDipVel = 0;
    jumped = true;
  }

  // Semi-implicit Euler vertical integration while airborne
  if (!state.grounded) {
    const prevVy = state.vy;
    state.vy -= JUMP_GRAVITY_MPS2 * dt;
    // Trapezoidal displacement gives identical peak height regardless of 30/60/120 FPS!
    state.y += (prevVy + state.vy) * 0.5 * dt;
    if (state.y <= 0) {
      impactSpeed = Math.max(0, -state.vy);
      state.y = 0;
      state.vy = 0;
      state.grounded = true;
      state.coyoteSec = COYOTE_TIME_SEC;
      if (impactSpeed > 1.0) {
        landed = true;
        state.landDipM = Math.min(0.115, impactSpeed * 0.0155);
        state.landDipVel = 0;
      }
    }
  }

  // Critically-damped spring decay for subtle first-person landing knee-bend dip
  if (state.landDipM > 0.0004 || Math.abs(state.landDipVel) > 0.001) {
    const k = 150;
    const c = 24;
    const acc = -k * state.landDipM - c * state.landDipVel;
    state.landDipVel += acc * dt;
    state.landDipM += state.landDipVel * dt;
    if (state.landDipM < 0) {
      state.landDipM = 0;
      state.landDipVel = 0;
    }
    if (state.landDipM < 0.0004 && Math.abs(state.landDipVel) < 0.002) {
      state.landDipM = 0;
      state.landDipVel = 0;
    }
  }

  return { jumped, landed, impactSpeed };
}

/** Clamps and quantizes an incoming network `jumpY` value safely for remote peer display. */
export function sanitizeJumpY(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0.005) return 0;
  return Number(Math.min(MAX_SYNCED_JUMP_Y_M, raw).toFixed(3));
}

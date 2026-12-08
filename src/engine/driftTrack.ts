import type { MapDefinition } from '../maps/types';
import { PX_PER_METER } from './geometry';

/** Floor ID embedded in maps that include the outdoor Drift & Race Circuit east of the school. */
export const DRIFT_TRACK_FLOOR_ID = 'fl_drift_park_grass';
/** Access road floor ID bridging the east school courtyard gate to the Start/Finish straight. */
export const DRIFT_ACCESS_ROAD_FLOOR_ID = 'fl_drift_access_road';

export interface TrackSample {
  x: number;
  y: number;
  /** Unit forward tangent along the circuit direction (south -> north on Start/Finish straight) */
  tx: number;
  ty: number;
  /** Unit right-hand normal (points toward the infield for our clockwise loop) */
  nx: number;
  ny: number;
  /** Cumulative arc length in map px from sample 0 */
  s: number;
  /** Signed curvature (rad / px); positive = turning right (CW), negative = turning left (CCW) */
  curvature: number;
  /** Forward heading in radians (atan2(ty, tx)) */
  heading: number;
}

export interface TrackCheckpoint {
  index: number;
  sampleIndex: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  nx: number;
  ny: number;
  radiusPx: number;
  label: string;
}

export interface TrackCircleObstacle {
  x: number;
  y: number;
  radiusPx: number;
  kind: 'tire_island' | 'gantry_post' | 'gate_post';
}

export interface TrackPose {
  x: number;
  y: number;
  heading: number;
}

export interface DriftTrackSpec {
  readonly samples: readonly TrackSample[];
  readonly totalLengthPx: number;
  readonly totalLengthM: number;
  readonly halfWidthPx: number;
  readonly curbWidthPx: number;
  readonly startIndex: number;
  /** Position on the start line facing the circuit race direction */
  readonly startLine: TrackSample;
  /** Default single-car teleport / race launch pose just behind Start/Finish */
  readonly startPose: TrackPose;
  /** 6 staggered starting grid slots behind the Start/Finish line */
  readonly gridPoses: readonly TrackPose[];
  /** Friendly return pose inside the east school courtyard near the parking lot */
  readonly schoolReturnPose: TrackPose;
  /** Large circular Donut / Figure-8 free-drift arena in the infield */
  readonly skidpad: {
    readonly cx: number;
    readonly cy: number;
    readonly radiusPx: number;
    readonly centerIslandRadiusPx: number;
    readonly figure8Markers: readonly { x: number; y: number }[];
  };
  /** School east wall gate opening (x = 10622) */
  readonly schoolGate: {
    readonly x: number;
    readonly yMin: number;
    readonly yMax: number;
    readonly cy: number;
  };
  /** Wide paved connector from school east yard through gate to Start/Finish straight */
  readonly accessRoad: {
    readonly x1: number;
    readonly x2: number;
    readonly cy: number;
    readonly halfWidthPx: number;
  };
  /** Paved connector from main straight east into the Donut Drift Arena */
  readonly infieldBridge: {
    readonly x1: number;
    readonly x2: number;
    readonly cy: number;
    readonly halfWidthPx: number;
  };
  /** Secondary paved connector from South straight north into the Donut Drift Arena */
  readonly southBridge: {
    readonly cx: number;
    readonly y1: number;
    readonly y2: number;
    readonly halfWidthPx: number;
  };
  /** Outer grass park bounds (matches fl_drift_park_grass) */
  readonly parkBounds: {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  };
  /** Perimeter barrier fence line (leaves schoolGate open!) */
  readonly fenceBounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minY: number;
    readonly maxY: number;
  };
  /** Ordered sector checkpoints around the circuit (excluding Start/Finish) */
  readonly checkpoints: readonly TrackCheckpoint[];
  /** Soft circular colliders (gantry pillars, gate pillars, center tire island) */
  readonly obstacles: readonly TrackCircleObstacle[];
  /** Downsampled normalized [0..1] polyline for lightweight HUD minimap rendering */
  readonly minimapPoints: readonly { u: number; v: number }[];
  /** World bounding box used to project any (x, y) onto minimap [0..1] */
  readonly minimapBounds: {
    readonly minX: number;
    readonly minY: number;
    readonly spanX: number;
    readonly spanY: number;
  };
}

export type DriftTrackZone = 'circuit' | 'skidpad' | 'access' | 'infield' | 'outside';

export interface DriftSurfaceQuery {
  zone: DriftTrackZone;
  inPark: boolean;
  nearestIndex: number;
  distFromCenterPx: number;
  signedOffsetPx: number;
  /** Normalized lap progress [0..1) starting from Start/Finish */
  progress: number;
}

export interface DriftRaceState {
  inPark: boolean;
  zone: DriftTrackZone;
  /** True once the player crosses Start/Finish or runs a countdown launch */
  lapActive: boolean;
  lapNumber: number;
  lapStartMs: number;
  currentLapMs: number;
  lastLapMs: number | null;
  bestLapMs: number | null;
  /** Difference of last completed lap vs previous best (negative = faster!) */
  lastLapDeltaMs: number | null;
  /** Number of checkpoints cleared in the current lap (0..checkpoints.length) */
  checkpointsHit: number;
  totalCheckpoints: number;
  /** Cumulative drift score earned during the current lap */
  lapDriftScore: number;
  /** Total banked drift score this session */
  totalDriftScore: number;
  /** Best single drift combo this session (or persisted) */
  bestDriftCombo: number;
  /** Last banked drift popup info */
  lastBankedDrift: number;
  lastBankedAtMs: number;
  /** Countdown launch: >0 when counting 3..2..1, 'go' briefly after launch */
  countdownStartMs: number | null;
  countdownPhase: 'idle' | '3' | '2' | '1' | 'go';
  /** Internal previous normalized progress for crisp Start/Finish line crossing detection */
  prevSampleX: number;
  prevSampleY: number;
  hasPrevPos: boolean;
  /** Highest unbanked drift score seen in current ongoing drift */
  activePeakDrift: number;
  /** Timestamp of most recent completed lap (for celebration toast/badge) */
  lastLapCompletedAtMs: number;
  lastLapWasBest: boolean;
}

const CONTROL_POINTS: ReadonlyArray<readonly [number, number]> = [
  [11560, 8920], // Main straight entry (south)
  [11560, 7460], // START / FINISH straight (right outside east school gate)
  [11560, 5980], // Main straight north braking zone
  [12180, 5020], // Turn 1 — wide NW fast drift sweeper
  [13280, 4800], // North fast straight (west)
  [14500, 4920], // North fast straight (east)
  [15400, 5600], // Turn 2 — NE sweeping hairpin entry
  [15420, 6480], // East Drift Esses entry
  [14820, 7080], // East Drift Esses left transition
  [14640, 7520], // East Drift Esses inner apex
  [14900, 8040], // East Drift Esses right transition
  [15460, 8760], // SE fast exit sweep
  [15240, 9620], // Turn 5 — SE long drift corner
  [14300, 10220], // South back straight (east)
  [12960, 10260], // South back straight (west)
  [11920, 9780], // Final sweeping corner onto Start/Finish
];

function catmullRom(
  p0: readonly [number, number],
  p1: readonly [number, number],
  p2: readonly [number, number],
  p3: readonly [number, number],
  t: number,
): [number, number] {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 *
      (2 * p1[0] +
        (-p0[0] + p2[0]) * t +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 *
      (2 * p1[1] +
        (-p0[1] + p2[1]) * t +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

let cachedSpec: DriftTrackSpec | null = null;

/** Returns the singleton outdoor Drift & Race Circuit geometry specification (all coordinates in map px). */
export function getDriftTrackSpec(): DriftTrackSpec {
  if (cachedSpec) return cachedSpec;

  const raw: Array<[number, number]> = [];
  const n = CONTROL_POINTS.length;
  const sub = 20;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL_POINTS[(i - 1 + n) % n];
    const p1 = CONTROL_POINTS[i];
    const p2 = CONTROL_POINTS[(i + 1) % n];
    const p3 = CONTROL_POINTS[(i + 2) % n];
    for (let s = 0; s < sub; s++) {
      raw.push(catmullRom(p0, p1, p2, p3, s / sub));
    }
  }

  // 3 gentle Laplacian smoothing passes guarantee silky, fold-free racing curbs (minR > 400 px)
  let smooth = raw;
  for (let pass = 0; pass < 3; pass++) {
    const len = smooth.length;
    smooth = smooth.map((_, i) => {
      const a = smooth[(i - 1 + len) % len];
      const b = smooth[i];
      const c = smooth[(i + 1) % len];
      return [
        a[0] * 0.22 + b[0] * 0.56 + c[0] * 0.22,
        a[1] * 0.22 + b[1] * 0.56 + c[1] * 0.22,
      ] as [number, number];
    });
  }

  // Cumulative arc length
  const cum: number[] = [0];
  for (let i = 1; i <= smooth.length; i++) {
    const a = smooth[i - 1];
    const b = smooth[i % smooth.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const totalLengthPx = cum[cum.length - 1];

  // Uniform arc-length resample (240 crisp samples ≈ 70 px / 1.6 m spacing)
  const N = 240;
  const resampled: Array<[number, number]> = [];
  let k = 0;
  for (let i = 0; i < N; i++) {
    const target = (i / N) * totalLengthPx;
    while (k < smooth.length - 1 && cum[k + 1] < target) k++;
    const segLen = Math.max(1e-6, cum[k + 1] - cum[k]);
    const t = (target - cum[k]) / segLen;
    const a = smooth[k];
    const b = smooth[(k + 1) % smooth.length];
    resampled.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }

  // Rotate array so index 0 sits right at the Start/Finish straight (closest to 11560, 7460)
  let bestStart = 0;
  let bestStartDist = Infinity;
  for (let i = 0; i < N; i++) {
    const d = Math.hypot(resampled[i][0] - 11560, resampled[i][1] - 7460);
    if (d < bestStartDist) {
      bestStartDist = d;
      bestStart = i;
    }
  }
  const ordered: Array<[number, number]> = [];
  for (let i = 0; i < N; i++) {
    ordered.push(resampled[(bestStart + i) % N]);
  }

  // Build tangent, right-hand normal, arc length & signed curvature per sample
  const samples: TrackSample[] = [];
  const stepPx = totalLengthPx / N;
  for (let i = 0; i < N; i++) {
    const prev = ordered[(i - 1 + N) % N];
    const curr = ordered[i];
    const next = ordered[(i + 1) % N];
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const dLen = Math.max(1e-6, Math.hypot(dx, dy));
    const tx = dx / dLen;
    const ty = dy / dLen;
    // In 2D screen/map coords (+X east, +Y south), rotating tangent +90° CW gives (-ty, tx)
    // When moving North (tx=0, ty=-1), right-hand normal is (+1, 0) pointing East into the infield!
    const nx = -ty;
    const ny = tx;
    const prevTx = curr[0] - prev[0];
    const prevTy = curr[1] - prev[1];
    const nextTx = next[0] - curr[0];
    const nextTy = next[1] - curr[1];
    const cross = prevTx * nextTy - prevTy * nextTx;
    const dot = prevTx * nextTx + prevTy * nextTy;
    const dTheta = Math.atan2(cross, dot);
    const curvature = dTheta / Math.max(1e-3, stepPx);
    samples.push({
      x: curr[0],
      y: curr[1],
      tx,
      ty,
      nx,
      ny,
      s: i * stepPx,
      curvature,
      heading: Math.atan2(ty, tx),
    });
  }

  const halfWidthPx = 240; // 480 px ≈ 10.9 m asphalt width (6.4× wider than a car!)
  const curbWidthPx = 38; // ~0.86 m red/white racing curbs on each side
  const startLine = samples[0];

  // Start pose & 6 staggered race grid slots positioned just behind the Start/Finish gantry
  const sampleAtBack = (backSamples: number, latOffsetPx: number): TrackPose => {
    const smp = samples[(N - backSamples) % N];
    return {
      x: smp.x + smp.nx * latOffsetPx,
      y: smp.y + smp.ny * latOffsetPx,
      heading: smp.heading,
    };
  };
  const startPose = sampleAtBack(3, 0);
  const gridPoses: TrackPose[] = [
    sampleAtBack(3, -86),
    sampleAtBack(5, 86),
    sampleAtBack(8, -86),
    sampleAtBack(10, 86),
    sampleAtBack(13, -86),
    sampleAtBack(15, 86),
  ];

  // Friendly courtyard return spot facing east toward the track gate
  const schoolReturnPose: TrackPose = {
    x: 9120,
    y: 7460,
    heading: 0,
  };

  // Large circular infield Donut / Figure-8 Drift Arena (diameter ~33.6 m!)
  const skidpad = {
    cx: 13040,
    cy: 7460,
    radiusPx: 740,
    centerIslandRadiusPx: 72,
    figure8Markers: [
      { x: 13040, y: 7460 - 360 },
      { x: 13040, y: 7460 + 360 },
    ],
  };

  // Wide gate cut into the school's east perimeter wall (wall_mxchdhsm_80w9 at x = 10622)
  const schoolGate = {
    x: 10622,
    yMin: 7190,
    yMax: 7730,
    cy: 7460,
  };

  const accessRoad = {
    x1: 10490,
    x2: 11420,
    cy: 7460,
    halfWidthPx: 235,
  };

  const infieldBridge = {
    x1: 11710,
    x2: 12410,
    cy: 7460,
    halfWidthPx: 195,
  };

  const southBridge = {
    cx: 13040,
    y1: 8110,
    y2: 10110,
    halfWidthPx: 175,
  };

  const parkBounds = {
    x: 10632,
    y: 4220,
    w: 5448,
    h: 6660,
  };

  const fenceBounds = {
    minX: 10668,
    maxX: 16025,
    minY: 4278,
    maxY: 10822,
  };

  // 6 evenly-spaced ordered sector checkpoints around the circuit
  const cpCount = 6;
  const checkpoints: TrackCheckpoint[] = [];
  for (let i = 0; i < cpCount; i++) {
    const sIdx = Math.round(((i + 1) / (cpCount + 1)) * N) % N;
    const smp = samples[sIdx];
    checkpoints.push({
      index: i,
      sampleIndex: sIdx,
      x: smp.x,
      y: smp.y,
      tx: smp.tx,
      ty: smp.ty,
      nx: smp.nx,
      ny: smp.ny,
      radiusPx: halfWidthPx + 210, // generous forgiveness for wide rally-style drift lines!
      label: `CP${i + 1}`,
    });
  }

  // Soft circular obstacle colliders (gantry truss legs, school gate pillars, central donut tire island)
  const gantrySpan = halfWidthPx + curbWidthPx + 42;
  const obstacles: TrackCircleObstacle[] = [
    {
      x: skidpad.cx,
      y: skidpad.cy,
      radiusPx: skidpad.centerIslandRadiusPx,
      kind: 'tire_island',
    },
    {
      x: startLine.x - startLine.nx * gantrySpan,
      y: startLine.y - startLine.ny * gantrySpan,
      radiusPx: 22,
      kind: 'gantry_post',
    },
    {
      x: startLine.x + startLine.nx * gantrySpan,
      y: startLine.y + startLine.ny * gantrySpan,
      radiusPx: 22,
      kind: 'gantry_post',
    },
    {
      x: schoolGate.x + 18,
      y: schoolGate.yMin - 18,
      radiusPx: 22,
      kind: 'gate_post',
    },
    {
      x: schoolGate.x + 18,
      y: schoolGate.yMax + 18,
      radiusPx: 22,
      kind: 'gate_post',
    },
  ];

  // Minimap projection bounding box (includes slight west margin for the school gate indicator)
  const minimapBounds = {
    minX: 10420,
    minY: 4320,
    spanX: 5620,
    spanY: 6440,
  };
  const minimapPoints: Array<{ u: number; v: number }> = [];
  const mmCount = 60;
  for (let i = 0; i < mmCount; i++) {
    const smp = samples[Math.floor((i / mmCount) * N)];
    minimapPoints.push({
      u: (smp.x - minimapBounds.minX) / minimapBounds.spanX,
      v: (smp.y - minimapBounds.minY) / minimapBounds.spanY,
    });
  }

  cachedSpec = {
    samples,
    totalLengthPx,
    totalLengthM: totalLengthPx / PX_PER_METER,
    halfWidthPx,
    curbWidthPx,
    startIndex: 0,
    startLine,
    startPose,
    gridPoses,
    schoolReturnPose,
    skidpad,
    schoolGate,
    accessRoad,
    infieldBridge,
    southBridge,
    parkBounds,
    fenceBounds,
    checkpoints,
    obstacles,
    minimapPoints,
    minimapBounds,
  };
  return cachedSpec;
}

/** Checks whether the given map includes the outdoor Drift & Race Circuit east of the school. */
export function hasDriftTrack(map: Pick<MapDefinition, 'floors'> | null | undefined): boolean {
  if (!map?.floors) return false;
  for (let i = 0; i < map.floors.length; i++) {
    if (map.floors[i].id === DRIFT_TRACK_FLOOR_ID) return true;
  }
  return false;
}

/**
 * Classifies a world point `(x, y)` relative to the Drift & Race Circuit (O(240) coarse-to-fine, ~0.002 ms).
 */
export function queryDriftTrackSurface(x: number, y: number): DriftSurfaceQuery {
  const spec = getDriftTrackSpec();
  const pb = spec.parkBounds;
  const inPark =
    x >= pb.x - 160 && x <= pb.x + pb.w + 40 && y >= pb.y - 40 && y <= pb.y + pb.h + 40;

  if (!inPark) {
    return {
      zone: 'outside',
      inPark: false,
      nearestIndex: 0,
      distFromCenterPx: Infinity,
      signedOffsetPx: 0,
      progress: 0,
    };
  }

  const samples = spec.samples;
  const N = samples.length;
  // Coarse stride 6, then refine ±6 around best match
  let bestIdx = 0;
  let bestD2 = Infinity;
  for (let i = 0; i < N; i += 6) {
    const dx = x - samples[i].x;
    const dy = y - samples[i].y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestIdx = i;
    }
  }
  const centerIdx = bestIdx;
  for (let off = -6; off <= 6; off++) {
    const i = (centerIdx + off + N) % N;
    const dx = x - samples[i].x;
    const dy = y - samples[i].y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestIdx = i;
    }
  }

  const smp = samples[bestIdx];
  const dx = x - smp.x;
  const dy = y - smp.y;
  const distFromCenterPx = Math.sqrt(bestD2);
  const signedOffsetPx = dx * smp.nx + dy * smp.ny;
  const progress = bestIdx / N;

  if (distFromCenterPx <= spec.halfWidthPx + spec.curbWidthPx) {
    return { zone: 'circuit', inPark: true, nearestIndex: bestIdx, distFromCenterPx, signedOffsetPx, progress };
  }

  const padDist = Math.hypot(x - spec.skidpad.cx, y - spec.skidpad.cy);
  if (padDist <= spec.skidpad.radiusPx) {
    return { zone: 'skidpad', inPark: true, nearestIndex: bestIdx, distFromCenterPx, signedOffsetPx, progress };
  }

  const ar = spec.accessRoad;
  const ib = spec.infieldBridge;
  const sb = spec.southBridge;
  const onAccess =
    (x >= ar.x1 && x <= ar.x2 && Math.abs(y - ar.cy) <= ar.halfWidthPx) ||
    (x >= ib.x1 && x <= ib.x2 && Math.abs(y - ib.cy) <= ib.halfWidthPx) ||
    (y >= sb.y1 && y <= sb.y2 && Math.abs(x - sb.cx) <= sb.halfWidthPx);

  return {
    zone: onAccess ? 'access' : 'infield',
    inPark: true,
    nearestIndex: bestIdx,
    distFromCenterPx,
    signedOffsetPx,
    progress,
  };
}

/**
 * Resolves soft sliding collisions against the Drift Park's outer safety guardrails
 * (keeping the east school courtyard gate completely open!) and circular tire/gantry pillars.
 */
export function resolveDriftParkCollision(
  x: number,
  y: number,
  radiusPx: number,
  vx: number,
  vy: number,
): { x: number; y: number; vx: number; vy: number; hit: boolean } {
  const spec = getDriftTrackSpec();
  const fb = spec.fenceBounds;
  const gate = spec.schoolGate;
  let nx = x;
  let ny = y;
  let nvx = vx;
  let nvy = vy;
  let hit = false;

  // Only enforce the park perimeter guardrails once inside the park corridor
  const insideParkX = nx >= gate.x - 10;
  const insideParkY = ny >= fb.minY - 80 && ny <= fb.maxY + 80;
  if (insideParkX && insideParkY) {
    // East guardrail
    if (nx > fb.maxX - radiusPx) {
      nx = fb.maxX - radiusPx;
      if (nvx > 0) nvx *= -0.22;
      nvy *= 0.88;
      hit = true;
    }
    // North guardrail
    if (ny < fb.minY + radiusPx) {
      ny = fb.minY + radiusPx;
      if (nvy < 0) nvy *= -0.22;
      nvx *= 0.88;
      hit = true;
    }
    // South guardrail
    if (ny > fb.maxY - radiusPx) {
      ny = fb.maxY - radiusPx;
      if (nvy > 0) nvy *= -0.22;
      nvx *= 0.88;
      hit = true;
    }
    // West guardrail (north & south of school courtyard wall; gate opening stays wide open!)
    const inGateOpening = ny >= gate.yMin + radiusPx * 0.45 && ny <= gate.yMax - radiusPx * 0.45;
    const alongSchoolWall = ny >= 6272 && ny <= 9984;
    if (!inGateOpening && !alongSchoolWall && nx < fb.minX + radiusPx && nx > fb.minX - 90) {
      nx = fb.minX + radiusPx;
      if (nvx < 0) nvx *= -0.22;
      nvy *= 0.88;
      hit = true;
    }
  }

  // Soft circular tire island & steel truss columns
  for (let i = 0; i < spec.obstacles.length; i++) {
    const ob = spec.obstacles[i];
    const dx = nx - ob.x;
    const dy = ny - ob.y;
    const minDist = ob.radiusPx + radiusPx;
    const d2 = dx * dx + dy * dy;
    if (d2 < minDist * minDist) {
      const d = Math.sqrt(Math.max(1e-6, d2));
      const rx = dx / d;
      const ry = dy / d;
      nx = ob.x + rx * minDist;
      ny = ob.y + ry * minDist;
      const vn = nvx * rx + nvy * ry;
      if (vn < 0) {
        const bounce = ob.kind === 'tire_island' ? 1.32 : 1.18;
        nvx -= vn * rx * bounce;
        nvy -= vn * ry * bounce;
        nvx *= 0.86;
        nvy *= 0.86;
      }
      hit = true;
    }
  }

  return { x: nx, y: ny, vx: nvx, vy: nvy, hit };
}

/** Creates an initial lap/drift tracker state (optionally seeded with persisted records). */
export function createDriftRaceState(seed?: {
  bestLapMs?: number | null;
  bestDriftCombo?: number;
}): DriftRaceState {
  const spec = getDriftTrackSpec();
  return {
    inPark: false,
    zone: 'outside',
    lapActive: false,
    lapNumber: 0,
    lapStartMs: 0,
    currentLapMs: 0,
    lastLapMs: null,
    bestLapMs: typeof seed?.bestLapMs === 'number' && seed.bestLapMs > 1000 ? seed.bestLapMs : null,
    lastLapDeltaMs: null,
    checkpointsHit: 0,
    totalCheckpoints: spec.checkpoints.length,
    lapDriftScore: 0,
    totalDriftScore: 0,
    bestDriftCombo:
      typeof seed?.bestDriftCombo === 'number' && seed.bestDriftCombo > 0
        ? Math.round(seed.bestDriftCombo)
        : 0,
    lastBankedDrift: 0,
    lastBankedAtMs: 0,
    countdownStartMs: null,
    countdownPhase: 'idle',
    prevSampleX: 0,
    prevSampleY: 0,
    hasPrevPos: false,
    activePeakDrift: 0,
    lastLapCompletedAtMs: 0,
    lastLapWasBest: false,
  };
}

export interface DriftRaceStepEvents {
  lapStarted?: boolean;
  lapCompleted?: { lapMs: number; isBest: boolean; deltaMs: number | null; lapNumber: number };
  checkpointCleared?: number;
  driftBanked?: { points: number; isRecord: boolean };
  countdownTick?: '3' | '2' | '1' | 'go';
}

/** Triggers a 3-2-1-GO race countdown (caller should place car at `startPose` and freeze throttle while phase !== 'go'/'idle'). */
export function startDriftRaceCountdown(st: DriftRaceState, nowMs: number): void {
  st.countdownStartMs = nowMs;
  st.countdownPhase = '3';
  st.lapActive = false;
  st.lapNumber = 1;
  st.currentLapMs = 0;
  st.checkpointsHit = 0;
  st.lapDriftScore = 0;
  st.hasPrevPos = false;
}

/**
 * Advances live lap timing, ordered sector checkpoints, drift combo banking & 3-2-1-GO countdown.
 */
export function stepDriftRaceState(
  st: DriftRaceState,
  x: number,
  y: number,
  liveDriftScore: number,
  nowMs: number,
): DriftRaceStepEvents {
  const events: DriftRaceStepEvents = {};
  const spec = getDriftTrackSpec();

  // 1. Update 3-2-1-GO countdown
  if (st.countdownStartMs !== null) {
    const elapsed = nowMs - st.countdownStartMs;
    let nextPhase: DriftRaceState['countdownPhase'] = 'idle';
    if (elapsed < 900) nextPhase = '3';
    else if (elapsed < 1800) nextPhase = '2';
    else if (elapsed < 2700) nextPhase = '1';
    else if (elapsed < 3750) nextPhase = 'go';
    else {
      st.countdownStartMs = null;
      nextPhase = 'idle';
    }
    if (nextPhase !== st.countdownPhase) {
      st.countdownPhase = nextPhase;
      if (nextPhase === '3' || nextPhase === '2' || nextPhase === '1' || nextPhase === 'go') {
        events.countdownTick = nextPhase;
      }
      if (nextPhase === 'go') {
        st.lapActive = true;
        st.lapNumber = Math.max(1, st.lapNumber);
        st.lapStartMs = nowMs;
        st.currentLapMs = 0;
        st.checkpointsHit = 0;
        st.lapDriftScore = 0;
        events.lapStarted = true;
      }
    }
  }

  // 2. Track & bank drift combo scores smoothly (works anywhere on the map, especially fun on track & skidpad!)
  const roundedLive = Math.max(0, Math.round(liveDriftScore));
  if (roundedLive > st.activePeakDrift) {
    if (st.lapActive) st.lapDriftScore += roundedLive - st.activePeakDrift;
    st.activePeakDrift = roundedLive;
  } else if (roundedLive === 0 && st.activePeakDrift >= 45) {
    const banked = st.activePeakDrift;
    const isRecord = banked > st.bestDriftCombo;
    st.totalDriftScore += banked;
    if (isRecord) st.bestDriftCombo = banked;
    st.lastBankedDrift = banked;
    st.lastBankedAtMs = nowMs;
    st.activePeakDrift = 0;
    events.driftBanked = { points: banked, isRecord };
  } else if (roundedLive === 0) {
    st.activePeakDrift = 0;
  }

  // 3. Surface classification
  const q = queryDriftTrackSurface(x, y);
  st.inPark = q.inPark;
  st.zone = q.zone;

  if (!q.inPark) {
    st.hasPrevPos = false;
    if (st.lapActive) {
      // Player drove back into the school yard — softly pause/clear active lap
      st.lapActive = false;
      st.currentLapMs = 0;
      st.checkpointsHit = 0;
    }
    return events;
  }

  // 4. Active lap elapsed time
  if (st.lapActive) {
    st.currentLapMs = Math.max(0, nowMs - st.lapStartMs);
  }

  // 5. Ordered sector checkpoint detection
  if (st.lapActive && st.checkpointsHit < spec.checkpoints.length) {
    const cp = spec.checkpoints[st.checkpointsHit];
    if (Math.hypot(x - cp.x, y - cp.y) <= cp.radiusPx) {
      st.checkpointsHit += 1;
      events.checkpointCleared = st.checkpointsHit;
    }
  }

  // 6. Start/Finish line plane crossing (signed longitudinal distance along startLine tangent)
  if (st.hasPrevPos) {
    const sl = spec.startLine;
    const prevLon = (st.prevSampleX - sl.x) * sl.tx + (st.prevSampleY - sl.y) * sl.ty;
    const currLon = (x - sl.x) * sl.tx + (y - sl.y) * sl.ty;
    const currLat = Math.abs((x - sl.x) * sl.nx + (y - sl.y) * sl.ny);
    const crossedForward =
      prevLon <= 0 &&
      currLon > 0 &&
      prevLon > -360 &&
      currLon < 360 &&
      currLat <= spec.halfWidthPx + spec.curbWidthPx + 70;

    if (crossedForward) {
      if (!st.lapActive) {
        st.lapActive = true;
        st.lapNumber = 1;
        st.lapStartMs = nowMs;
        st.currentLapMs = 0;
        st.checkpointsHit = 0;
        st.lapDriftScore = 0;
        events.lapStarted = true;
      } else if (st.checkpointsHit >= spec.checkpoints.length) {
        const lapMs = Math.max(5000, nowMs - st.lapStartMs);
        const prevBest = st.bestLapMs;
        const deltaMs = prevBest !== null ? lapMs - prevBest : null;
        const isBest = prevBest === null || lapMs < prevBest;
        st.lastLapMs = lapMs;
        st.lastLapDeltaMs = deltaMs;
        if (isBest) st.bestLapMs = lapMs;
        st.lastLapCompletedAtMs = nowMs;
        st.lastLapWasBest = isBest;
        const finishedLapNum = st.lapNumber;
        st.lapNumber += 1;
        st.lapStartMs = nowMs;
        st.currentLapMs = 0;
        st.checkpointsHit = 0;
        st.lapDriftScore = 0;
        events.lapCompleted = { lapMs, isBest, deltaMs, lapNumber: finishedLapNum };
      }
    }
  }

  st.prevSampleX = x;
  st.prevSampleY = y;
  st.hasPrevPos = true;
  return events;
}

/** Formats milliseconds as `MM:SS.cc` (e.g. `00:27.45`). */
export function formatLapTime(ms: number | null | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '--:--.--';
  const totalCs = Math.floor(ms / 10);
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const sec = totalSec % 60;
  const min = Math.floor(totalSec / 60);
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

/** Projects a world (x, y) into [0..1] minimap coordinates (clamped slightly outside bounds). */
export function projectToTrackMinimap(x: number, y: number): { u: number; v: number } {
  const { minX, minY, spanX, spanY } = getDriftTrackSpec().minimapBounds;
  return {
    u: Math.max(-0.08, Math.min(1.08, (x - minX) / spanX)),
    v: Math.max(-0.08, Math.min(1.08, (y - minY) / spanY)),
  };
}

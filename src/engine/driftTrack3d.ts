import * as THREE from 'three';
import type { LightingMood } from '../../shared/protocol';
import { getDriftTrackSpec, type TrackSample } from './driftTrack';

export interface DriftTrack3DHandle {
  group: THREE.Group;
  /** Updates the 5 live gantry race start lights during 3-2-1-GO countdown (or idle pulse). */
  setStartLightPhase: (phase: 'idle' | '3' | '2' | '1' | 'go', timeSec: number) => void;
}

const texCache = new Map<string, THREE.CanvasTexture>();

function getOrCreateCanvasTex(
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  opts?: { repeatX?: number; repeatY?: number; srgb?: boolean; aniso?: number },
): THREE.CanvasTexture | null {
  const existing = texCache.get(key);
  if (existing) return existing;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.userData.shared = true;
  if (opts?.srgb !== false) tex.colorSpace = THREE.SRGBColorSpace;
  if (opts?.repeatX !== undefined || opts?.repeatY !== undefined) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(opts.repeatX ?? 1, opts.repeatY ?? 1);
  }
  tex.anisotropy = opts?.aniso ?? 4;
  tex.needsUpdate = true;
  texCache.set(key, tex);
  return tex;
}

function getAsphaltTrackTex(): THREE.CanvasTexture | null {
  return getOrCreateCanvasTex(
    'drift_track_asphalt_v1',
    512,
    512,
    (ctx, w, h) => {
      // Rich dark motorsport asphalt
      ctx.fillStyle = '#2B2F36';
      ctx.fillRect(0, 0, w, h);

      // Subtle mineral aggregate grain (deterministic PRNG)
      let seed = 1337;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < 4200; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const lum = rand() > 0.5 ? 54 + Math.floor(rand() * 26) : 28 + Math.floor(rand() * 14);
        ctx.fillStyle = `rgba(${lum},${lum + 2},${lum + 6},0.32)`;
        ctx.fillRect(x, y, 2 + rand() * 2, 2 + rand() * 2);
      }

      // Subtle darker rubber racing groove along dual tire tracks
      const drawGroove = (cx: number, width: number, alpha: number) => {
        const g = ctx.createLinearGradient(cx - width, 0, cx + width, 0);
        g.addColorStop(0, 'rgba(14,16,20,0)');
        g.addColorStop(0.5, `rgba(14,16,20,${alpha})`);
        g.addColorStop(1, 'rgba(14,16,20,0)');
        ctx.fillStyle = g;
        ctx.fillRect(cx - width, 0, width * 2, h);
      };
      drawGroove(w * 0.34, w * 0.14, 0.28);
      drawGroove(w * 0.66, w * 0.14, 0.28);

      // Crisp white painted outer circuit edge lines
      ctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
      ctx.fillRect(10, 0, 12, h);
      ctx.fillRect(w - 22, 0, 12, h);

      // Subtle dashed amber-white centerline for clear speed sense in 1st-person!
      ctx.fillStyle = 'rgba(248, 250, 252, 0.38)';
      const dashCount = 4;
      const step = h / dashCount;
      for (let i = 0; i < dashCount; i++) {
        ctx.fillRect(w * 0.5 - 3, i * step + step * 0.18, 6, step * 0.44);
      }
    },
    { repeatX: 1, repeatY: 1, aniso: 8 },
  );
}

function getCurbTex(): THREE.CanvasTexture | null {
  return getOrCreateCanvasTex(
    'drift_track_curb_v1',
    64,
    256,
    (ctx, w, h) => {
      // Classic FIA red/white striped rumble curb
      ctx.fillStyle = '#E11D2E';
      ctx.fillRect(0, 0, w, h * 0.5);
      ctx.fillStyle = '#F3F4F6';
      ctx.fillRect(0, h * 0.5, w, h * 0.5);
      // Subtle molded concrete bevel ridges
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(0, 0, 4, h);
      ctx.fillRect(w - 5, 0, 5, h);
      ctx.fillStyle = 'rgba(0,0,0,0.1)';
      for (let y = 0; y < h; y += 32) {
        ctx.fillRect(0, y, w, 2);
      }
    },
    { repeatX: 1, repeatY: 1, aniso: 6 },
  );
}

function getCheckerTex(): THREE.CanvasTexture | null {
  return getOrCreateCanvasTex(
    'drift_track_checker_v1',
    512,
    128,
    (ctx, w, h) => {
      const cols = 16;
      const rows = 4;
      const cw = w / cols;
      const ch = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#F8FAFC' : '#111418';
          ctx.fillRect(c * cw, r * ch, cw, ch);
        }
      }
    },
    { aniso: 8 },
  );
}

function getSkidpadTex(): THREE.CanvasTexture | null {
  return getOrCreateCanvasTex(
    'drift_skidpad_v1',
    1024,
    1024,
    (ctx, w, h) => {
      const cx = w / 2;
      const cy = h / 2;
      const maxR = w * 0.5;
      ctx.fillStyle = '#2B3038';
      ctx.fillRect(0, 0, w, h);

      // Subtle concrete/asphalt speckles
      let seed = 4201;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < 5500; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const l = rand() > 0.5 ? 58 : 32;
        ctx.fillStyle = `rgba(${l},${l + 2},${l + 5},0.25)`;
        ctx.fillRect(x, y, 2, 2);
      }

      // Authentic layered circular rubber donut skid marks!
      ctx.save();
      for (let r = maxR * 0.24; r <= maxR * 0.72; r += 14) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(10,12,15,${0.12 + (r % 3) * 0.05})`;
        ctx.lineWidth = 5 + (r % 4) * 2;
        ctx.stroke();
      }
      ctx.restore();

      // Concentric drift target rings (white outer curb ring, amber mid drift ring, red inner donut ring)
      const ring = (rFrac: number, color: string, lw: number, dash?: number[]) => {
        ctx.save();
        ctx.beginPath();
        if (dash) ctx.setLineDash(dash);
        ctx.arc(cx, cy, maxR * rFrac, 0, Math.PI * 2);
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        ctx.stroke();
        ctx.restore();
      };
      ring(0.96, '#F1F5F9', 14);
      ring(0.84, 'rgba(245, 158, 11, 0.72)', 8, [28, 22]);
      ring(0.56, 'rgba(248, 250, 252, 0.48)', 6, [18, 18]);
      ring(0.28, 'rgba(239, 68, 68, 0.78)', 9);

      // Figure-8 twin inner rings (top & bottom around y ± 0.486 * maxR)
      for (const sgn of [-1, 1]) {
        ctx.save();
        ctx.beginPath();
        ctx.setLineDash([14, 14]);
        ctx.arc(cx, cy + sgn * maxR * 0.486, maxR * 0.16, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(251, 146, 60, 0.75)';
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.restore();
      }

      // Crosshairs + bold stenciled DRIFT ARENA label
      ctx.fillStyle = 'rgba(248, 250, 252, 0.28)';
      ctx.font = '900 56px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('DRIFT ARENA', cx, cy - maxR * 0.69);
      ctx.save();
      ctx.translate(cx, cy + maxR * 0.69);
      ctx.rotate(Math.PI);
      ctx.fillText('DRIFT ARENA', 0, 0);
      ctx.restore();
    },
    { aniso: 8 },
  );
}

function getBannerTex(
  key: string,
  title: string,
  subtitle: string,
  accent: string,
): THREE.CanvasTexture | null {
  return getOrCreateCanvasTex(
    key,
    1024,
    256,
    (ctx, w, h) => {
      // Sleek dark motorsport gantry header
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#0F172A');
      grad.addColorStop(0.5, '#1E293B');
      grad.addColorStop(1, '#0F172A');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Left & right checkered flags motif
      const sq = 24;
      for (const sideX of [0, w - sq * 3]) {
        for (let r = 0; r < Math.ceil(h / sq); r++) {
          for (let c = 0; c < 3; c++) {
            ctx.fillStyle = (r + c) % 2 === 0 ? '#F8FAFC' : '#0B0F17';
            ctx.fillRect(sideX + c * sq, r * sq, sq, sq);
          }
        }
      }

      // Top & bottom racing stripes
      ctx.fillStyle = accent;
      ctx.fillRect(sq * 3, 0, w - sq * 6, 16);
      ctx.fillRect(sq * 3, h - 16, w - sq * 6, 16);

      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 72px Inter, system-ui, sans-serif';
      ctx.fillText(title, w / 2, h * 0.43);

      ctx.fillStyle = '#FCD34D';
      ctx.font = '700 40px Vazirmatn, Tahoma, sans-serif';
      ctx.fillText(subtitle, w / 2, h * 0.76);
    },
    { aniso: 4 },
  );
}

function getChevronTex(): THREE.CanvasTexture | null {
  return getOrCreateCanvasTex(
    'drift_chevron_v1',
    256,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#111827';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#FACC15';
      for (let i = 0; i < 3; i++) {
        const bx = 28 + i * 74;
        ctx.beginPath();
        ctx.moveTo(bx, 18);
        ctx.lineTo(bx + 36, 18);
        ctx.lineTo(bx + 62, h / 2);
        ctx.lineTo(bx + 36, h - 18);
        ctx.lineTo(bx, h - 18);
        ctx.lineTo(bx + 26, h / 2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, w - 6, h - 6);
    },
    { aniso: 4 },
  );
}

/** Builds a continuous closed horizontal ribbon geometry along the circuit spline. */
function buildClosedRibbonGeometry(
  samples: readonly TrackSample[],
  offsetLeftPx: number,
  offsetRightPx: number,
  yM: number,
  scale: number,
  uvRepeatLengthPx: number,
): THREE.BufferGeometry {
  const N = samples.length;
  const positions = new Float32Array((N + 1) * 2 * 3);
  const normals = new Float32Array((N + 1) * 2 * 3);
  const uvs = new Float32Array((N + 1) * 2 * 2);
  const indices: number[] = [];

  const totalLen =
    N > 1
      ? samples[N - 1].s +
        Math.hypot(samples[0].x - samples[N - 1].x, samples[0].y - samples[N - 1].y)
      : 1;

  for (let i = 0; i <= N; i++) {
    const smp = samples[i % N];
    const sDist = i === N ? totalLen : smp.s;
    const vCoord = sDist / uvRepeatLengthPx;

    const lx = (smp.x + smp.nx * offsetLeftPx) * scale;
    const lz = (smp.y + smp.ny * offsetLeftPx) * scale;
    const rx = (smp.x + smp.nx * offsetRightPx) * scale;
    const rz = (smp.y + smp.ny * offsetRightPx) * scale;

    const base = i * 2;
    positions[base * 3] = lx;
    positions[base * 3 + 1] = yM;
    positions[base * 3 + 2] = lz;
    normals[base * 3] = 0;
    normals[base * 3 + 1] = 1;
    normals[base * 3 + 2] = 0;
    uvs[base * 2] = 0;
    uvs[base * 2 + 1] = vCoord;

    positions[(base + 1) * 3] = rx;
    positions[(base + 1) * 3 + 1] = yM;
    positions[(base + 1) * 3 + 2] = rz;
    normals[(base + 1) * 3] = 0;
    normals[(base + 1) * 3 + 1] = 1;
    normals[(base + 1) * 3 + 2] = 0;
    uvs[(base + 1) * 2] = 1;
    uvs[(base + 1) * 2 + 1] = vCoord;

    if (i < N) {
      const a = base;
      const b = base + 1;
      const c = base + 2;
      const d = base + 3;
      // CCW winding when viewed from +Y up
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Constructs the complete lightweight 3D outdoor Drift & Race Circuit (~18 draw calls total):
 * - Smooth spline asphalt + FIA red/white curbs + gravel runoff shoulder
 * - Circular 33.6 m Donut / Figure-8 Skidpad Drift Arena + paved access bridges
 * - Checkered Start/Finish line + 6 starting grid boxes + steel truss gantry with 5 live start lights
 * - Welcome gate arch right outside the east school courtyard opening
 * - Dual spectator grandstands, instanced tire stacks, drift cones, turn chevron boards, floodlights & guardrails
 */
export function buildDriftTrack3D(scale: number, mood: LightingMood): DriftTrack3DHandle {
  const spec = getDriftTrackSpec();
  const group = new THREE.Group();
  group.name = 'drift_race_circuit';
  const isNight = mood === 'night';
  const isSunset = mood === 'sunset';
  const lightsLit = isNight || isSunset;

  const { samples, halfWidthPx, curbWidthPx } = spec;

  // 1. Gravel / sandy safety runoff shoulder ribbon (y = 0.013m, slightly above grass floor)
  const runoffMat = new THREE.MeshStandardMaterial({
    color: '#A8A090',
    roughness: 0.96,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const runoffGeo = buildClosedRibbonGeometry(
    samples,
    -(halfWidthPx + curbWidthPx + 95),
    halfWidthPx + curbWidthPx + 75,
    0.013,
    scale,
    400,
  );
  const runoffMesh = new THREE.Mesh(runoffGeo, runoffMat);
  runoffMesh.receiveShadow = true;
  group.add(runoffMesh);

  // 2. Main motorsport asphalt circuit ribbon (y = 0.025m)
  const asphaltTex = getAsphaltTrackTex();
  const asphaltMat = new THREE.MeshStandardMaterial({
    color: asphaltTex ? '#FFFFFF' : '#2C3037',
    ...(asphaltTex ? { map: asphaltTex } : {}),
    roughness: 0.88,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const trackGeo = buildClosedRibbonGeometry(
    samples,
    -halfWidthPx,
    halfWidthPx,
    0.025,
    scale,
    480,
  );
  const trackMesh = new THREE.Mesh(trackGeo, asphaltMat);
  trackMesh.receiveShadow = true;
  group.add(trackMesh);

  // 3. Red / white FIA racing curbs on BOTH edges of the circuit (y = 0.031m)
  const curbTex = getCurbTex();
  const curbMat = new THREE.MeshStandardMaterial({
    color: curbTex ? '#FFFFFF' : '#DC2626',
    ...(curbTex ? { map: curbTex } : {}),
    roughness: 0.72,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  const leftCurb = new THREE.Mesh(
    buildClosedRibbonGeometry(samples, -(halfWidthPx + curbWidthPx), -halfWidthPx + 2, 0.031, scale, 132),
    curbMat,
  );
  const rightCurb = new THREE.Mesh(
    buildClosedRibbonGeometry(samples, halfWidthPx - 2, halfWidthPx + curbWidthPx, 0.031, scale, 132),
    curbMat,
  );
  leftCurb.receiveShadow = true;
  rightCurb.receiveShadow = true;
  group.add(leftCurb, rightCurb);

  // 4. Paved connector bridges (school gate -> main straight -> infield Donut Drift Arena -> south straight)
  const plainAsphaltMat = new THREE.MeshStandardMaterial({
    color: '#2F343C',
    roughness: 0.9,
    metalness: 0.03,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const addPavedRect = (x1: number, x2: number, y1: number, y2: number, yM: number) => {
    const wm = Math.abs(x2 - x1) * scale;
    const hm = Math.abs(y2 - y1) * scale;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(wm, hm), plainAsphaltMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(((x1 + x2) * 0.5) * scale, yM, ((y1 + y2) * 0.5) * scale);
    m.receiveShadow = true;
    group.add(m);
  };
  const ar = spec.accessRoad;
  addPavedRect(ar.x1, ar.x2, ar.cy - ar.halfWidthPx, ar.cy + ar.halfWidthPx, 0.021);
  const ib = spec.infieldBridge;
  addPavedRect(ib.x1, ib.x2, ib.cy - ib.halfWidthPx, ib.cy + ib.halfWidthPx, 0.021);
  const sb = spec.southBridge;
  addPavedRect(sb.cx - sb.halfWidthPx, sb.cx + sb.halfWidthPx, sb.y1, sb.y2, 0.021);

  // Subtle white lane edge stripes along access road (guiding drivers right out of the school yard!)
  const paintWhiteMat = new THREE.MeshBasicMaterial({
    color: '#F1F5F9',
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  for (const sgn of [-1, 1]) {
    const stripe = new THREE.Mesh(
      new THREE.PlaneGeometry((ar.x2 - ar.x1 - 40) * scale, 0.22),
      paintWhiteMat,
    );
    stripe.rotation.x = -Math.PI / 2;
    stripe.position.set(
      ((ar.x1 + ar.x2) * 0.5) * scale,
      0.028,
      (ar.cy + sgn * (ar.halfWidthPx - 14)) * scale,
    );
    group.add(stripe);
  }

  // Painted entry directional arrows leading from the school gate to the track
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0.85, 0);
  arrowShape.lineTo(-0.15, 0.62);
  arrowShape.lineTo(-0.15, 0.24);
  arrowShape.lineTo(-0.95, 0.24);
  arrowShape.lineTo(-0.95, -0.24);
  arrowShape.lineTo(-0.15, -0.24);
  arrowShape.lineTo(-0.15, -0.62);
  arrowShape.closePath();
  const arrowGeo = new THREE.ShapeGeometry(arrowShape);
  arrowGeo.rotateX(-Math.PI / 2);
  for (const ax of [10320, 10760, 11100, 12050]) {
    const arrow = new THREE.Mesh(arrowGeo, paintWhiteMat);
    arrow.position.set(ax * scale, 0.032, spec.schoolGate.cy * scale);
    arrow.scale.set(1.2, 1, 1.15);
    group.add(arrow);
  }

  // 5. Huge Circular Donut / Figure-8 Free-Drift Arena (Skidpad) in the infield!
  const pad = spec.skidpad;
  const padTex = getSkidpadTex();
  const padMat = new THREE.MeshStandardMaterial({
    color: padTex ? '#FFFFFF' : '#2C313A',
    ...(padTex ? { map: padTex } : {}),
    roughness: 0.87,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const padMesh = new THREE.Mesh(new THREE.CircleGeometry(pad.radiusPx * scale, 64), padMat);
  padMesh.rotation.x = -Math.PI / 2;
  padMesh.position.set(pad.cx * scale, 0.024, pad.cy * scale);
  padMesh.receiveShadow = true;
  group.add(padMesh);

  // Outer painted concrete rim around skidpad
  const padRim = new THREE.Mesh(
    new THREE.RingGeometry(pad.radiusPx * scale, (pad.radiusPx + 30) * scale, 64),
    new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.85 }),
  );
  padRim.rotation.x = -Math.PI / 2;
  padRim.position.set(pad.cx * scale, 0.022, pad.cy * scale);
  group.add(padRim);

  // Central Donut Target Island (curbed plinth + red/white tire bumper + center flag beacon)
  const islandR = pad.centerIslandRadiusPx * scale;
  const islandGroup = new THREE.Group();
  islandGroup.position.set(pad.cx * scale, 0, pad.cy * scale);
  const islandPlinth = new THREE.Mesh(
    new THREE.CylinderGeometry(islandR * 0.92, islandR, 0.34, 24),
    new THREE.MeshStandardMaterial({ color: '#DC2626', roughness: 0.55 }),
  );
  islandPlinth.position.y = 0.17;
  islandPlinth.castShadow = true;
  islandPlinth.receiveShadow = true;
  const islandRing = new THREE.Mesh(
    new THREE.TorusGeometry(islandR * 0.94, 0.14, 8, 24),
    new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.6 }),
  );
  islandRing.rotation.x = Math.PI / 2;
  islandRing.position.y = 0.34;
  const islandCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.16, 3.6, 10),
    new THREE.MeshStandardMaterial({ color: '#E2E8F0', metalness: 0.65, roughness: 0.35 }),
  );
  islandCore.position.y = 1.8;
  const islandBeacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 12, 10),
    new THREE.MeshStandardMaterial({
      color: '#F59E0B',
      emissive: '#F59E0B',
      emissiveIntensity: lightsLit ? 1.8 : 0.45,
      roughness: 0.25,
    }),
  );
  islandBeacon.position.y = 3.65;
  islandGroup.add(islandPlinth, islandRing, islandCore, islandBeacon);
  group.add(islandGroup);

  // 6. Checkered Start/Finish Line + 6 Staggered Starting Grid Boxes
  const sl = spec.startLine;
  const slAngleY = -sl.heading; // +X local = forward tangent along circuit
  const checkerTex = getCheckerTex();
  const checkerMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(halfWidthPx * 2 * scale, 2.35),
    new THREE.MeshStandardMaterial({
      color: checkerTex ? '#FFFFFF' : '#F8FAFC',
      ...(checkerTex ? { map: checkerTex } : {}),
      roughness: 0.65,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    }),
  );
  checkerMesh.rotation.order = 'YXZ';
  checkerMesh.rotation.set(-Math.PI / 2, slAngleY - Math.PI / 2, 0);
  checkerMesh.position.set(sl.x * scale, 0.036, sl.y * scale);
  group.add(checkerMesh);

  // 6 crisp painted white starting grid brackets behind the Start/Finish line (2 InstancedMeshes = 2 draw calls!)
  const gridMat = new THREE.MeshBasicMaterial({
    color: '#FFFFFF',
    transparent: true,
    opacity: 0.85,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  const frontBarGeo = new THREE.PlaneGeometry(0.22, 2.45);
  frontBarGeo.rotateX(-Math.PI / 2);
  const sideBarGeo = new THREE.PlaneGeometry(1.4, 0.16);
  sideBarGeo.rotateX(-Math.PI / 2);
  const gridFrontInst = new THREE.InstancedMesh(frontBarGeo, gridMat, spec.gridPoses.length);
  const gridSideInst = new THREE.InstancedMesh(sideBarGeo, gridMat, spec.gridPoses.length * 2);
  const gDummy = new THREE.Object3D();
  for (let i = 0; i < spec.gridPoses.length; i++) {
    const gp = spec.gridPoses[i];
    const cosH = Math.cos(gp.heading);
    const sinH = Math.sin(gp.heading);
    const gx = gp.x * scale;
    const gz = gp.y * scale;
    gDummy.position.set(gx + cosH * 2.4, 0.034, gz + sinH * 2.4);
    gDummy.rotation.set(0, -gp.heading, 0);
    gDummy.scale.set(1, 1, 1);
    gDummy.updateMatrix();
    gridFrontInst.setMatrixAt(i, gDummy.matrix);
    for (let s = 0; s < 2; s++) {
      const lat = s === 0 ? -1.16 : 1.16;
      gDummy.position.set(gx + cosH * 1.75 - sinH * lat, 0.034, gz + sinH * 1.75 + cosH * lat);
      gDummy.updateMatrix();
      gridSideInst.setMatrixAt(i * 2 + s, gDummy.matrix);
    }
  }
  gridFrontInst.instanceMatrix.needsUpdate = true;
  gridSideInst.instanceMatrix.needsUpdate = true;
  group.add(gridFrontInst, gridSideInst);

  // 7. Steel Truss Start/Finish Gantry Arch + 5 LIVE Race Start Lights!
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    metalness: 0.68,
    roughness: 0.36,
  });
  const redSteelMat = new THREE.MeshStandardMaterial({
    color: '#DC2626',
    metalness: 0.3,
    roughness: 0.45,
  });
  const gantrySpanM = (halfWidthPx + curbWidthPx + 42) * scale;
  const gantryH = 6.2;
  const gantry = new THREE.Group();
  gantry.position.set(sl.x * scale, 0, sl.y * scale);
  gantry.rotation.y = -sl.heading;

  for (const sgn of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.56, gantryH, 0.56), steelMat);
    leg.position.set(0, gantryH * 0.5, sgn * gantrySpanM);
    leg.castShadow = true;
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.45, 0.95), redSteelMat);
    base.position.set(0, 0.225, sgn * gantrySpanM);
    gantry.add(leg, base);
  }
  const bridgeW = gantrySpanM * 2 + 0.8;
  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.42, bridgeW), steelMat);
  topBeam.position.set(0, gantryH + 0.15, 0);
  topBeam.castShadow = true;
  const bannerBox = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.48, bridgeW - 1.1), steelMat);
  bannerBox.position.set(0, gantryH - 0.78, 0);
  gantry.add(topBeam, bannerBox);

  const gantryBannerTex = getBannerTex(
    'drift_gantry_banner_v1',
    'START  ·  FINISH',
    'پیست دریفت و مسابقه آزاد',
    '#EF4444',
  );
  const bannerFaceMat = new THREE.MeshStandardMaterial({
    color: gantryBannerTex ? '#FFFFFF' : '#1E293B',
    ...(gantryBannerTex ? { map: gantryBannerTex } : {}),
    roughness: 0.42,
    metalness: 0.1,
    emissive: new THREE.Color(lightsLit ? '#FFFFFF' : '#111827'),
    emissiveIntensity: lightsLit ? 0.35 : 0.04,
  });
  const bannerFaceBack = new THREE.Mesh(new THREE.PlaneGeometry(bridgeW - 1.2, 1.38), bannerFaceMat);
  bannerFaceBack.rotation.y = -Math.PI / 2;
  bannerFaceBack.position.set(-0.29, gantryH - 0.78, 0);
  const bannerFaceFront = new THREE.Mesh(new THREE.PlaneGeometry(bridgeW - 1.2, 1.38), bannerFaceMat);
  bannerFaceFront.rotation.y = Math.PI / 2;
  bannerFaceFront.position.set(0.29, gantryH - 0.78, 0);
  gantry.add(bannerFaceBack, bannerFaceFront);

  // 5 F1-style countdown light pods facing approaching/starting cars (-X local)
  const startLightMats: THREE.MeshStandardMaterial[] = [];
  const podHousing = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.54, 4.2), steelMat);
  podHousing.position.set(-0.32, gantryH - 1.82, 0);
  gantry.add(podHousing);
  for (let i = 0; i < 5; i++) {
    const lMat = new THREE.MeshStandardMaterial({
      color: '#1F2937',
      emissive: new THREE.Color('#22C55E'),
      emissiveIntensity: 0.25,
      roughness: 0.2,
    });
    startLightMats.push(lMat);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 12), lMat);
    lens.rotation.z = Math.PI / 2;
    lens.position.set(-0.46, gantryH - 1.82, (i - 2) * 0.76);
    gantry.add(lens);
  }
  group.add(gantry);

  // 8. School Courtyard East Exit Gate Arch (immediately visible from inside the school yard!)
  const gate = spec.schoolGate;
  const gateSpanM = ((gate.yMax - gate.yMin) * 0.5 + 18) * scale;
  const gateH = 5.4;
  const gateGroup = new THREE.Group();
  gateGroup.position.set((gate.x + 18) * scale, 0, gate.cy * scale);
  for (const sgn of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.55, gateH, 0.55), steelMat);
    post.position.set(0, gateH * 0.5, sgn * gateSpanM);
    post.castShadow = true;
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.65, 0.9), redSteelMat);
    base.position.set(0, 0.325, sgn * gateSpanM);
    gateGroup.add(post, base);
  }
  const gateW = gateSpanM * 2 + 0.8;
  const gateBox = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.32, gateW), steelMat);
  gateBox.position.set(0, gateH - 0.45, 0);
  gateGroup.add(gateBox);

  const gateBannerTex = getBannerTex(
    'drift_gate_banner_v1',
    'DRIFT & RACE PARK',
    'ورودی پیست دریفت و مسابقه ←',
    '#F59E0B',
  );
  const gateFaceMat = new THREE.MeshStandardMaterial({
    color: gateBannerTex ? '#FFFFFF' : '#1E293B',
    ...(gateBannerTex ? { map: gateBannerTex } : {}),
    roughness: 0.42,
    emissive: new THREE.Color(lightsLit ? '#FFFFFF' : '#111827'),
    emissiveIntensity: lightsLit ? 0.32 : 0.04,
  });
  const gfWest = new THREE.Mesh(new THREE.PlaneGeometry(gateW - 0.6, 1.24), gateFaceMat);
  gfWest.rotation.y = -Math.PI / 2;
  gfWest.position.set(-0.26, gateH - 0.45, 0);
  const gfEast = new THREE.Mesh(new THREE.PlaneGeometry(gateW - 0.6, 1.24), gateFaceMat);
  gfEast.rotation.y = Math.PI / 2;
  gfEast.position.set(0.26, gateH - 0.45, 0);
  gateGroup.add(gfWest, gfEast);
  group.add(gateGroup);

  // 9. Dual Spectator Grandstands alongside the Start/Finish straight (lightweight, great depth!)
  const concreteMat = new THREE.MeshStandardMaterial({ color: '#94A3B8', roughness: 0.88 });
  const roofSheetMat = new THREE.MeshStandardMaterial({
    color: '#E2E8F0',
    roughness: 0.52,
    metalness: 0.25,
  });
  const seatColors = ['#EF4444', '#F8FAFC', '#2563EB', '#F59E0B'];
  const buildGrandstand = (wx: number, wy: number, yawY: number, lengthM: number) => {
    const gs = new THREE.Group();
    gs.position.set(wx * scale, 0, wy * scale);
    gs.rotation.y = yawY;
    const rows = 4;
    for (let r = 0; r < rows; r++) {
      const h = 0.55 + r * 0.52;
      const step = new THREE.Mesh(new THREE.BoxGeometry(1.05, h, lengthM), concreteMat);
      step.position.set(-r * 0.92, h * 0.5, 0);
      step.castShadow = true;
      step.receiveShadow = true;
      const bench = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 0.14, lengthM - 0.4),
        new THREE.MeshStandardMaterial({ color: seatColors[r % seatColors.length], roughness: 0.5 }),
      );
      bench.position.set(-r * 0.92 + 0.15, h + 0.07, 0);
      gs.add(step, bench);
    }
    // Back posts + slanted canopy roof
    for (const pz of [-lengthM * 0.44, 0, lengthM * 0.44]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 4.9, 0.2), steelMat);
      post.position.set(-3.1, 2.45, pz);
      gs.add(post);
    }
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.14, lengthM + 0.6), roofSheetMat);
    canopy.position.set(-1.35, 4.95, 0);
    canopy.rotation.z = -0.14;
    canopy.castShadow = true;
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, lengthM + 0.6), redSteelMat);
    trim.position.set(0.82, 4.66, 0);
    gs.add(canopy, trim);
    group.add(gs);
  };
  // West side north & south of the school access road, facing east (+X) toward the Start/Finish straight
  buildGrandstand(11060, 6460, 0, 18);
  buildGrandstand(11060, 8480, 0, 18);

  // 10. Instanced Red & White Safety Tire Stacks outside sweeping corners + around skidpad perimeter
  const tirePositionsRed: Array<{ x: number; z: number }> = [];
  const tirePositionsWhite: Array<{ x: number; z: number }> = [];
  const N = samples.length;
  for (let i = 0; i < N; i += 3) {
    const smp = samples[i];
    const absK = Math.abs(smp.curvature);
    if (absK < 0.00055) continue;
    // Place barrier stacks on the OUTSIDE of each turn!
    const outSign = smp.curvature > 0 ? -1 : 1;
    const distPx = halfWidthPx + curbWidthPx + 96;
    const tx = (smp.x + smp.nx * outSign * distPx) * scale;
    const tz = (smp.y + smp.ny * outSign * distPx) * scale;
    // Skip access gate corridor
    if (tx * (1 / scale) < 11380 && Math.abs(tz * (1 / scale) - gate.cy) < 340) continue;
    if ((i / 3) % 2 === 0) tirePositionsRed.push({ x: tx, z: tz });
    else tirePositionsWhite.push({ x: tx, z: tz });
  }
  const addTireInst = (pts: Array<{ x: number; z: number }>, color: string) => {
    if (pts.length === 0) return;
    const tGeo = new THREE.CylinderGeometry(0.46, 0.48, 0.78, 12);
    const tMat = new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0.05 });
    const inst = new THREE.InstancedMesh(tGeo, tMat, pts.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < pts.length; i++) {
      dummy.position.set(pts[i].x, 0.39, pts[i].z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.castShadow = true;
    inst.receiveShadow = true;
    group.add(inst);
  };
  addTireInst(tirePositionsRed, '#DC2626');
  addTireInst(tirePositionsWhite, '#F1F5F9');

  // 11. Instanced Orange/White Drift Apex Cones (corner apexes + Figure-8 markers on Donut Arena)
  const conePts: Array<{ x: number; z: number }> = [];
  for (const m of pad.figure8Markers) {
    // 6-cone mini target cluster around each Figure-8 center
    conePts.push({ x: m.x * scale, z: m.y * scale });
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      conePts.push({
        x: (m.x + Math.cos(a) * 42) * scale,
        z: (m.y + Math.sin(a) * 42) * scale,
      });
    }
  }
  // Ring of outer clipping-point cones inside the skidpad edge (skip bridge entries)
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    const cx = pad.cx + Math.cos(a) * (pad.radiusPx - 26);
    const cy = pad.cy + Math.sin(a) * (pad.radiusPx - 26);
    if (cx < pad.cx - 480 && Math.abs(cy - pad.cy) < 230) continue;
    if (cy > pad.cy + 480 && Math.abs(cx - pad.cx) < 210) continue;
    conePts.push({ x: cx * scale, z: cy * scale });
  }
  // Inner corner apex clipping cones on the main circuit
  for (let i = 0; i < N; i += 8) {
    const smp = samples[i];
    if (Math.abs(smp.curvature) < 0.00095) continue;
    const inSign = smp.curvature > 0 ? 1 : -1;
    const distPx = halfWidthPx + curbWidthPx + 18;
    conePts.push({
      x: (smp.x + smp.nx * inSign * distPx) * scale,
      z: (smp.y + smp.ny * inSign * distPx) * scale,
    });
  }
  if (conePts.length > 0) {
    const coneGeo = new THREE.ConeGeometry(0.24, 0.62, 8);
    const coneMat = new THREE.MeshStandardMaterial({
      color: '#F97316',
      emissive: lightsLit ? '#9A3412' : '#000000',
      emissiveIntensity: lightsLit ? 0.4 : 0,
      roughness: 0.45,
    });
    const coneInst = new THREE.InstancedMesh(coneGeo, coneMat, conePts.length);
    const collarGeo = new THREE.CylinderGeometry(0.125, 0.175, 0.16, 8);
    const collarMat = new THREE.MeshStandardMaterial({
      color: '#F8FAFC',
      emissive: lightsLit ? '#FFFFFF' : '#000000',
      emissiveIntensity: lightsLit ? 0.5 : 0,
      roughness: 0.35,
    });
    const collarInst = new THREE.InstancedMesh(collarGeo, collarMat, conePts.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < conePts.length; i++) {
      dummy.position.set(conePts[i].x, 0.31, conePts[i].z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      coneInst.setMatrixAt(i, dummy.matrix);
      dummy.position.y = 0.36;
      dummy.updateMatrix();
      collarInst.setMatrixAt(i, dummy.matrix);
    }
    coneInst.instanceMatrix.needsUpdate = true;
    collarInst.instanceMatrix.needsUpdate = true;
    group.add(coneInst, collarInst);
  }

  // 12. Instanced Turn Chevron Arrow Boards (huge readability boost in 1st-person cockpit view!)
  const chevTex = getChevronTex();
  const chevList: Array<{ x: number; z: number; yaw: number; flip: number }> = [];
  for (let i = 0; i < N; i += 10) {
    const smp = samples[i];
    if (Math.abs(smp.curvature) < 0.0009) continue;
    const outSign = smp.curvature > 0 ? -1 : 1;
    const distPx = halfWidthPx + curbWidthPx + 148;
    const bx = smp.x + smp.nx * outSign * distPx;
    const bz = smp.y + smp.ny * outSign * distPx;
    if (bx < 10740 || bx > 15960 || bz < 4360 || bz > 10740) continue;
    // Face approaching cars!
    const faceAngle = Math.atan2(-smp.ty, -smp.tx);
    chevList.push({
      x: bx * scale,
      z: bz * scale,
      yaw: -faceAngle + Math.PI / 2,
      flip: smp.curvature > 0 ? 1 : -1,
    });
  }
  if (chevList.length > 0) {
    const bGeo = new THREE.BoxGeometry(2.6, 1.05, 0.14);
    const bMat = new THREE.MeshStandardMaterial({
      color: chevTex ? '#FFFFFF' : '#FACC15',
      ...(chevTex ? { map: chevTex } : {}),
      roughness: 0.4,
      emissive: new THREE.Color(lightsLit ? '#FACC15' : '#000000'),
      emissiveIntensity: lightsLit ? 0.35 : 0,
    });
    const bInst = new THREE.InstancedMesh(bGeo, bMat, chevList.length);
    const pGeo = new THREE.BoxGeometry(0.14, 1.35, 0.14);
    const pInst = new THREE.InstancedMesh(pGeo, steelMat, chevList.length * 2);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < chevList.length; i++) {
      const ch = chevList[i];
      dummy.position.set(ch.x, 1.48, ch.z);
      dummy.rotation.set(0, ch.yaw, 0);
      dummy.scale.set(ch.flip, 1, 1);
      dummy.updateMatrix();
      bInst.setMatrixAt(i, dummy.matrix);

      for (let s = 0; s < 2; s++) {
        const off = (s === 0 ? -0.9 : 0.9);
        dummy.position.set(
          ch.x + Math.cos(ch.yaw) * off,
          0.675,
          ch.z - Math.sin(ch.yaw) * off,
        );
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pInst.setMatrixAt(i * 2 + s, dummy.matrix);
      }
    }
    bInst.instanceMatrix.needsUpdate = true;
    pInst.instanceMatrix.needsUpdate = true;
    group.add(bInst, pInst);
  }

  // 13. Instanced Tall Stadium Floodlight Towers (dramatic skyline landmarks day & night!)
  const lampPts: Array<{ x: number; z: number; aimX: number; aimZ: number }> = [
    { x: 11060, z: 5400, aimX: 11800, aimZ: 5400 },
    { x: 11060, z: 9400, aimX: 11800, aimZ: 9400 },
    { x: 13300, z: 4380, aimX: 13300, aimZ: 5100 },
    { x: 15840, z: 5400, aimX: 15000, aimZ: 5800 },
    { x: 15840, z: 7500, aimX: 14800, aimZ: 7500 },
    { x: 15840, z: 9600, aimX: 14900, aimZ: 9200 },
    { x: 13300, z: 10680, aimX: 13300, aimZ: 9900 },
    { x: 12180, z: 6520, aimX: 13040, aimZ: 7460 },
    { x: 13920, z: 6520, aimX: 13040, aimZ: 7460 },
    { x: 13920, z: 8380, aimX: 13040, aimZ: 7460 },
  ];
  const poleH = 11.2;
  const poleInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.14, 0.24, poleH, 8),
    steelMat,
    lampPts.length,
  );
  const headInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(2.4, 0.72, 0.26),
    new THREE.MeshStandardMaterial({
      color: lightsLit ? '#FFF7E0' : '#CBD5E1',
      emissive: new THREE.Color(isNight ? '#FFE4A0' : isSunset ? '#FDE68A' : '#000000'),
      emissiveIntensity: isNight ? 2.4 : isSunset ? 1.15 : 0,
      roughness: 0.25,
    }),
    lampPts.length,
  );
  const lDummy = new THREE.Object3D();
  for (let i = 0; i < lampPts.length; i++) {
    const lp = lampPts[i];
    const yaw = Math.atan2((lp.aimX - lp.x), (lp.aimZ - lp.z));
    lDummy.position.set(lp.x * scale, poleH * 0.5, lp.z * scale);
    lDummy.rotation.set(0, yaw, 0);
    lDummy.scale.set(1, 1, 1);
    lDummy.updateMatrix();
    poleInst.setMatrixAt(i, lDummy.matrix);

    lDummy.position.set(lp.x * scale, poleH + 0.15, lp.z * scale);
    lDummy.rotation.set(0.38, yaw, 0);
    lDummy.updateMatrix();
    headInst.setMatrixAt(i, lDummy.matrix);
  }
  poleInst.instanceMatrix.needsUpdate = true;
  headInst.instanceMatrix.needsUpdate = true;
  group.add(poleInst, headInst);

  // 14. Clean Twin-Rail Steel Perimeter Safety Guardrail around the Drift Park (school gate stays open!)
  const railMat = new THREE.MeshStandardMaterial({
    color: '#CBD5E1',
    metalness: 0.55,
    roughness: 0.42,
  });
  const fb = spec.fenceBounds;
  const addGuardrailSegment = (x1: number, y1: number, x2: number, y2: number) => {
    const lenM = Math.hypot(x2 - x1, y2 - y1) * scale;
    if (lenM < 0.5) return;
    const yaw = -Math.atan2(y2 - y1, x2 - x1);
    const mx = ((x1 + x2) * 0.5) * scale;
    const mz = ((y1 + y2) * 0.5) * scale;
    for (const ry of [0.46, 0.88]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(lenM, 0.2, 0.12), railMat);
      rail.position.set(mx, ry, mz);
      rail.rotation.y = yaw;
      rail.receiveShadow = true;
      group.add(rail);
    }
    const postCount = Math.max(2, Math.floor(lenM / 5.5) + 1);
    const postInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.14, 1.08, 0.18),
      steelMat,
      postCount,
    );
    const pd = new THREE.Object3D();
    for (let i = 0; i < postCount; i++) {
      const t = i / (postCount - 1);
      pd.position.set((x1 + (x2 - x1) * t) * scale, 0.54, (y1 + (y2 - y1) * t) * scale);
      pd.rotation.set(0, yaw, 0);
      pd.updateMatrix();
      postInst.setMatrixAt(i, pd.matrix);
    }
    postInst.instanceMatrix.needsUpdate = true;
    group.add(postInst);
  };
  // North, East, South perimeter
  addGuardrailSegment(fb.minX, fb.minY, fb.maxX, fb.minY);
  addGuardrailSegment(fb.maxX, fb.minY, fb.maxX, fb.maxY);
  addGuardrailSegment(fb.maxX, fb.maxY, fb.minX, fb.maxY);
  // West perimeter north & south of the school's existing brick yard wall (6272..9984)
  addGuardrailSegment(fb.minX, fb.minY, fb.minX, 6272);
  addGuardrailSegment(fb.minX, 9984, fb.minX, fb.maxY);

  // 15. Instanced sector checkpoint marker poles on track sides (2 draw calls total!)
  const cpPoleGeo = new THREE.CylinderGeometry(0.08, 0.1, 2.2, 8);
  const cpFlagGeo = new THREE.BoxGeometry(0.6, 0.34, 0.06);
  const cpMat = new THREE.MeshStandardMaterial({
    color: '#0EA5E9',
    emissive: lightsLit ? '#0284C7' : '#000000',
    emissiveIntensity: lightsLit ? 0.65 : 0,
    roughness: 0.35,
  });
  const cpTotal = spec.checkpoints.length * 2;
  const cpPoleInst = new THREE.InstancedMesh(cpPoleGeo, steelMat, cpTotal);
  const cpFlagInst = new THREE.InstancedMesh(cpFlagGeo, cpMat, cpTotal);
  const cpDummy = new THREE.Object3D();
  let cpIdx = 0;
  for (const cp of spec.checkpoints) {
    const distPx = halfWidthPx + curbWidthPx + 24;
    const yaw = -Math.atan2(cp.ty, cp.tx);
    for (const sgn of [-1, 1]) {
      const px = (cp.x + cp.nx * sgn * distPx) * scale;
      const pz = (cp.y + cp.ny * sgn * distPx) * scale;
      cpDummy.position.set(px, 1.1, pz);
      cpDummy.rotation.set(0, 0, 0);
      cpDummy.updateMatrix();
      cpPoleInst.setMatrixAt(cpIdx, cpDummy.matrix);
      cpDummy.position.set(px, 2.0, pz);
      cpDummy.rotation.set(0, yaw, 0);
      cpDummy.updateMatrix();
      cpFlagInst.setMatrixAt(cpIdx, cpDummy.matrix);
      cpIdx++;
    }
  }
  cpPoleInst.instanceMatrix.needsUpdate = true;
  cpFlagInst.instanceMatrix.needsUpdate = true;
  group.add(cpPoleInst, cpFlagInst);

  const colRed = new THREE.Color('#EF4444');
  const colGreen = new THREE.Color('#22C55E');
  const colOff = new THREE.Color('#1F2937');
  const colAmber = new THREE.Color('#F59E0B');

  const setStartLightPhase = (phase: 'idle' | '3' | '2' | '1' | 'go', timeSec: number) => {
    for (let i = 0; i < startLightMats.length; i++) {
      const m = startLightMats[i];
      if (phase === '3') {
        const lit = i < 2;
        m.emissive.copy(lit ? colRed : colOff);
        m.color.copy(lit ? colRed : colOff);
        m.emissiveIntensity = lit ? 2.8 : 0.05;
      } else if (phase === '2') {
        const lit = i < 4;
        m.emissive.copy(lit ? colRed : colOff);
        m.color.copy(lit ? colRed : colOff);
        m.emissiveIntensity = lit ? 3.0 : 0.05;
      } else if (phase === '1') {
        m.emissive.copy(colRed);
        m.color.copy(colRed);
        m.emissiveIntensity = 3.4;
      } else if (phase === 'go') {
        m.emissive.copy(colGreen);
        m.color.copy(colGreen);
        m.emissiveIntensity = 3.6;
      } else {
        // Gentle green-amber wave when track is open for free practice & drifting
        const wave = 0.5 + 0.5 * Math.sin(timeSec * 2.2 - i * 0.65);
        m.emissive.copy(i === 2 ? colGreen : colAmber);
        m.color.copy(i === 2 ? colGreen : colAmber);
        m.emissiveIntensity = 0.35 + wave * (lightsLit ? 1.1 : 0.45);
      }
    }
  };

  return { group, setStartLightPhase };
}

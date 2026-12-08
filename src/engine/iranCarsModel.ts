import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { LightingMood } from '../../shared/protocol';
import { CAR_SPECS, type DrivableCarKind } from '../../shared/carKinds';
import type { Pride131BuildOptions, Pride131BuildResult } from './pride131Model';

export type NewIranCarKind = Exclude<DrivableCarKind, 'pride_car'>;

// ---------------------------------------------------------------------------
// Shared procedural CanvasTexture cache (protected from clearGroup via shared)
// ---------------------------------------------------------------------------
const carTexCache = new Map<string, THREE.CanvasTexture>();

function getOrCreateTex(
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  srgb = true,
): THREE.CanvasTexture | null {
  const cached = carTexCache.get(key);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData = { shared: true };
  tex.needsUpdate = true;
  carTexCache.set(key, tex);
  return tex;
}

function getIranPlateTexture(kind: NewIranCarKind): THREE.CanvasTexture | null {
  const spec = CAR_SPECS[kind];
  return getOrCreateTex(`ir_plate_${kind}`, 512, 112, (ctx, w, h) => {
    ctx.fillStyle = '#F6F7F9';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#1D2228';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);

    // Classic blue left EU-style strip with tricolor bar & I.R. IRAN
    ctx.fillStyle = '#0F4EA8';
    ctx.fillRect(6, 6, 56, h - 12);
    ctx.fillStyle = '#239F40';
    ctx.fillRect(14, 14, 40, 8);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(14, 22, 40, 8);
    ctx.fillStyle = '#DA0000';
    ctx.fillRect(14, 30, 40, 8);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('I.R.', 34, 68);
    ctx.fillText('IRAN', 34, 88);

    // Right city-code divider box
    ctx.strokeStyle = '#1D2228';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(w - 96, 6);
    ctx.lineTo(w - 96, h - 6);
    ctx.stroke();

    ctx.fillStyle = '#14181D';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText('ایران', w - 50, 32);
    ctx.font = 'bold 46px monospace';
    ctx.fillText(spec.plateRegion, w - 50, 84);

    // Center registration numbers
    ctx.font = 'bold 54px monospace';
    ctx.fillText(spec.plateDigitsLeft, 124, 78);
    ctx.font = 'bold 48px sans-serif';
    ctx.fillText(spec.plateLetter, 206, 74);
    ctx.font = 'bold 54px monospace';
    ctx.fillText(spec.plateDigitsRight, 320, 78);
  });
}

function getEmblemTexture(kind: NewIranCarKind): THREE.CanvasTexture | null {
  return getOrCreateTex(`ir_emblem_${kind}`, 128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    const chrome = ctx.createLinearGradient(0, 16, w, h - 16);
    chrome.addColorStop(0, '#FFFFFF');
    chrome.addColorStop(0.45, '#CFD6DE');
    chrome.addColorStop(0.7, '#7B8591');
    chrome.addColorStop(1, '#F1F4F7');

    if (kind === 'peugeot_pars') {
      // Dark badge backing + stylized rampant chrome Peugeot lion silhouette
      ctx.fillStyle = '#181B20';
      ctx.beginPath();
      ctx.roundRect(14, 14, w - 28, h - 28, 18);
      ctx.fill();
      ctx.strokeStyle = chrome;
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.fillStyle = chrome;
      ctx.beginPath();
      ctx.moveTo(46, 98);
      ctx.lineTo(54, 72);
      ctx.lineTo(40, 56);
      ctx.lineTo(52, 42);
      ctx.lineTo(48, 30);
      ctx.lineTo(66, 26);
      ctx.lineTo(76, 38);
      ctx.lineTo(88, 34);
      ctx.lineTo(86, 48);
      ctx.lineTo(74, 56);
      ctx.lineTo(84, 74);
      ctx.lineTo(78, 98);
      ctx.lineTo(66, 98);
      ctx.lineTo(66, 76);
      ctx.lineTo(56, 98);
      ctx.closePath();
      ctx.fill();
    } else if (kind === 'samand') {
      // Oval IKCO badge + stylized Samand horse-head mark
      ctx.fillStyle = '#152238';
      ctx.beginPath();
      ctx.ellipse(cx, cy, 52, 40, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = chrome;
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.fillStyle = chrome;
      ctx.beginPath();
      ctx.moveTo(44, 88);
      ctx.lineTo(50, 52);
      ctx.lineTo(40, 42);
      ctx.lineTo(62, 30);
      ctx.lineTo(86, 42);
      ctx.lineTo(80, 56);
      ctx.lineTo(68, 54);
      ctx.lineTo(74, 88);
      ctx.closePath();
      ctx.fill();
    } else if (kind === 'tiba2') {
      // SAIPA stylized chrome ring / emblem
      ctx.fillStyle = '#1B2027';
      ctx.beginPath();
      ctx.ellipse(cx, cy, 52, 34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = chrome;
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.fillStyle = chrome;
      ctx.beginPath();
      ctx.moveTo(30, cy - 8);
      ctx.lineTo(76, cy - 16);
      ctx.lineTo(64, cy - 2);
      ctx.lineTo(98, cy + 8);
      ctx.lineTo(52, cy + 16);
      ctx.lineTo(64, cy + 2);
      ctx.closePath();
      ctx.fill();
    } else {
      // Renault diamond lozenge emblem (Tondar L90)
      ctx.fillStyle = chrome;
      ctx.beginPath();
      ctx.moveTo(cx, 10);
      ctx.lineTo(w - 22, cy);
      ctx.lineTo(cx, h - 10);
      ctx.lineTo(22, cy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#1B1F24';
      ctx.beginPath();
      ctx.moveTo(cx, 32);
      ctx.lineTo(w - 42, cy);
      ctx.lineTo(cx, h - 32);
      ctx.lineTo(42, cy);
      ctx.closePath();
      ctx.fill();
    }
  });
}

function getRearBadgeTexture(kind: NewIranCarKind): THREE.CanvasTexture | null {
  const text = CAR_SPECS[kind].badgeText;
  return getOrCreateTex(`ir_badge_${kind}`, 256, 44, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(20,24,28,0.68)';
    ctx.beginPath();
    ctx.roundRect(6, 4, w - 12, h - 8, 8);
    ctx.fill();
    ctx.fillStyle = '#E8EDF2';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 1);
  });
}

function getHeadlightTexture(kind: NewIranCarKind): THREE.CanvasTexture | null {
  return getOrCreateTex(`ir_headlight_${kind}`, 256, 96, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#E9EEF4');
    bg.addColorStop(0.5, '#FFFFFF');
    bg.addColorStop(1, '#B8C4D0');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle dark bezel
    ctx.strokeStyle = '#333C46';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);

    // Outer amber turn-signal corner
    const amberW = kind === 'peugeot_pars' ? 56 : kind === 'l90' ? 52 : 48;
    const amb = ctx.createLinearGradient(0, 0, amberW, h);
    amb.addColorStop(0, '#F59E0B');
    amb.addColorStop(1, '#FDE68A');
    ctx.fillStyle = amb;
    ctx.fillRect(6, 6, amberW, h - 12);

    // Twin reflector bowls
    const drawBowl = (bx: number, by: number, br: number) => {
      const rg = ctx.createRadialGradient(bx, by, br * 0.12, bx, by, br);
      rg.addColorStop(0, '#FFFFFF');
      rg.addColorStop(0.55, '#DCE5EE');
      rg.addColorStop(0.85, '#7E8D9B');
      rg.addColorStop(1, '#4C5864');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    };
    if (kind === 'peugeot_pars' || kind === 'samand') {
      drawBowl(w * 0.48, h * 0.52, h * 0.36);
      drawBowl(w * 0.78, h * 0.52, h * 0.34);
    } else if (kind === 'tiba2') {
      drawBowl(w * 0.54, h * 0.54, h * 0.39);
      drawBowl(w * 0.82, h * 0.44, h * 0.25);
    } else {
      // L90 large single multi-reflector + inner side marker
      drawBowl(w * 0.62, h * 0.52, h * 0.41);
    }

    // Crisp horizontal crystal lens lines
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.5;
    for (let y = 14; y < h - 10; y += 12) {
      ctx.beginPath();
      ctx.moveTo(8, y);
      ctx.lineTo(w - 8, y);
      ctx.stroke();
    }
  });
}

// ---------------------------------------------------------------------------
// Per-model parametric styling & authentic real-world silhouette profiles
// ---------------------------------------------------------------------------
interface CarGeometryProfile {
  wheelRadius: number;
  wheelWidth: number;
  frontAxleFrac: number; // +X fraction of lengthM
  rearAxleFrac: number; // -X fraction of lengthM
  clearance: number; // rocker panel bottom clearance (m)
  beltY: number; // shoulder/beltline Y (m)
  hoodFrontY: number;
  hoodRearY: number;
  roofY: number;
  trunkY: number;
  trunkRearY: number;
  hoodRearFrac: number; // windshield base X frac
  roofFrontFrac: number; // windshield top X frac
  roofRearFrac: number; // rear glass top X frac
  trunkFrontFrac: number; // rear glass bottom X frac
  cabinWidthFrac: number;
  roofWidthFrac: number;
  isHatchback: boolean;
  /** Number of alloy wheel spokes */
  rimSpokes: number;
  rimDoubleSpoke: boolean;
  hasRoofAntenna: boolean;
  hasHoodRibs: boolean;
  hasChromeSideTrim: boolean;
  hasThickBlackRubStrip: boolean;
  hasRearSpoiler: boolean;
  hasRearWiper: boolean;
  hasTrunkChromeBar: boolean;
  hasQuarterWindow: boolean;
  grilleStyle: 'pars' | 'samand' | 'tiba2' | 'l90';
  tailStyle: 'pars' | 'samand' | 'tiba2' | 'l90';
  headlightH: number;
  headlightWFrac: number;
  fogRound: boolean;
}

const PROFILES: Record<NewIranCarKind, CarGeometryProfile> = {
  peugeot_pars: {
    wheelRadius: 0.3,
    wheelWidth: 0.195,
    frontAxleFrac: 0.305,
    rearAxleFrac: -0.295,
    clearance: 0.165,
    beltY: 0.85,
    hoodFrontY: 0.68,
    hoodRearY: 0.84,
    roofY: 1.41,
    trunkY: 0.89,
    trunkRearY: 0.83,
    hoodRearFrac: 0.175,
    roofFrontFrac: 0.045,
    roofRearFrac: -0.215,
    trunkFrontFrac: -0.345,
    cabinWidthFrac: 0.84,
    roofWidthFrac: 0.74,
    isHatchback: false,
    rimSpokes: 5,
    rimDoubleSpoke: true,
    hasRoofAntenna: true,
    hasHoodRibs: false,
    hasChromeSideTrim: false,
    hasThickBlackRubStrip: true,
    hasRearSpoiler: false,
    hasRearWiper: false,
    hasTrunkChromeBar: false,
    hasQuarterWindow: false,
    grilleStyle: 'pars',
    tailStyle: 'pars',
    headlightH: 0.145,
    headlightWFrac: 0.27,
    fogRound: false,
  },
  samand: {
    wheelRadius: 0.308,
    wheelWidth: 0.2,
    frontAxleFrac: 0.305,
    rearAxleFrac: -0.295,
    clearance: 0.175,
    beltY: 0.9,
    hoodFrontY: 0.72,
    hoodRearY: 0.89,
    roofY: 1.46,
    trunkY: 0.96,
    trunkRearY: 0.9,
    hoodRearFrac: 0.185,
    roofFrontFrac: 0.055,
    roofRearFrac: -0.205,
    trunkFrontFrac: -0.33,
    cabinWidthFrac: 0.85,
    roofWidthFrac: 0.75,
    isHatchback: false,
    rimSpokes: 7,
    rimDoubleSpoke: false,
    hasRoofAntenna: false,
    hasHoodRibs: true,
    hasChromeSideTrim: true,
    hasThickBlackRubStrip: true,
    hasRearSpoiler: true,
    hasRearWiper: false,
    hasTrunkChromeBar: true,
    hasQuarterWindow: false,
    grilleStyle: 'samand',
    tailStyle: 'samand',
    headlightH: 0.165,
    headlightWFrac: 0.26,
    fogRound: true,
  },
  tiba2: {
    wheelRadius: 0.285,
    wheelWidth: 0.18,
    frontAxleFrac: 0.315,
    rearAxleFrac: -0.3,
    clearance: 0.17,
    beltY: 0.88,
    hoodFrontY: 0.69,
    hoodRearY: 0.87,
    roofY: 1.48,
    trunkY: 0.9,
    trunkRearY: 0.8,
    hoodRearFrac: 0.175,
    roofFrontFrac: 0.035,
    roofRearFrac: -0.325,
    trunkFrontFrac: -0.465,
    cabinWidthFrac: 0.85,
    roofWidthFrac: 0.76,
    isHatchback: true,
    rimSpokes: 5,
    rimDoubleSpoke: false,
    hasRoofAntenna: true,
    hasHoodRibs: false,
    hasChromeSideTrim: false,
    hasThickBlackRubStrip: true,
    hasRearSpoiler: true,
    hasRearWiper: true,
    hasTrunkChromeBar: false,
    hasQuarterWindow: true,
    grilleStyle: 'tiba2',
    tailStyle: 'tiba2',
    headlightH: 0.175,
    headlightWFrac: 0.255,
    fogRound: true,
  },
  l90: {
    wheelRadius: 0.305,
    wheelWidth: 0.19,
    frontAxleFrac: 0.315,
    rearAxleFrac: -0.3,
    clearance: 0.185,
    beltY: 0.93,
    hoodFrontY: 0.76,
    hoodRearY: 0.92,
    roofY: 1.535,
    trunkY: 1.0,
    trunkRearY: 0.95,
    hoodRearFrac: 0.2,
    roofFrontFrac: 0.075,
    roofRearFrac: -0.235,
    trunkFrontFrac: -0.335,
    cabinWidthFrac: 0.87,
    roofWidthFrac: 0.79,
    isHatchback: false,
    rimSpokes: 5,
    rimDoubleSpoke: false,
    hasRoofAntenna: true,
    hasHoodRibs: false,
    hasChromeSideTrim: false,
    hasThickBlackRubStrip: true,
    hasRearSpoiler: false,
    hasRearWiper: false,
    hasTrunkChromeBar: true,
    hasQuarterWindow: true,
    grilleStyle: 'l90',
    tailStyle: 'l90',
    headlightH: 0.195,
    headlightWFrac: 0.25,
    fogRound: true,
  },
};

function buildWheelAssembly(
  radius: number,
  width: number,
  spokes: number,
  doubleSpoke: boolean,
  sideSign: -1 | 1,
  ghost: boolean,
  castShadow: boolean,
): THREE.Group {
  const spin = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({
    color: '#191C20',
    roughness: 0.88,
    metalness: 0.04,
    transparent: ghost,
    opacity: ghost ? 0.55 : 1,
  });
  const sidewallMat = new THREE.MeshStandardMaterial({
    color: '#22262B',
    roughness: 0.8,
    metalness: 0.05,
    transparent: ghost,
    opacity: ghost ? 0.55 : 1,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#D5DCE3',
    roughness: 0.25,
    metalness: 0.82,
    transparent: ghost,
    opacity: ghost ? 0.55 : 1,
  });
  const brakeMat = new THREE.MeshStandardMaterial({
    color: '#5B626B',
    roughness: 0.42,
    metalness: 0.72,
    transparent: ghost,
    opacity: ghost ? 0.45 : 1,
  });

  // Main tire tread cylinder aligned along Z axis (spins via rotation.z!)
  const tread = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width * 0.86, 18),
    tireMat,
  );
  tread.rotation.x = Math.PI / 2;
  tread.castShadow = castShadow;
  spin.add(tread);

  // Slightly narrower outer/inner beveled tire shoulders
  const shoulder = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.94, radius * 0.94, width, 18),
    sidewallMat,
  );
  shoulder.rotation.x = Math.PI / 2;
  spin.add(shoulder);

  // Alloy wheel barrel & outer lip facing `sideSign` (+Z right, -Z left)
  const rimR = radius * 0.62;
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(rimR, rimR, width * 0.92, 14),
    brakeMat,
  );
  barrel.rotation.x = Math.PI / 2;
  spin.add(barrel);

  const rimLip = new THREE.Mesh(new THREE.TorusGeometry(rimR * 0.94, 0.014, 6, 16), rimMat);
  rimLip.position.z = sideSign * (width * 0.48);
  spin.add(rimLip);

  const hubCap = new THREE.Mesh(
    new THREE.CylinderGeometry(rimR * 0.26, rimR * 0.28, 0.022, 10),
    rimMat,
  );
  hubCap.rotation.x = Math.PI / 2;
  hubCap.position.z = sideSign * (width * 0.485);
  spin.add(hubCap);

  // Sculpted alloy spokes (visible rotation while rolling & drifting!)
  const spokeLen = rimR * 0.82;
  const spokeW = doubleSpoke ? 0.017 : spokes >= 7 ? 0.021 : 0.029;
  const spokeGeo = new THREE.BoxGeometry(spokeLen, spokeW, 0.016);
  for (let i = 0; i < spokes; i++) {
    const ang = (i / spokes) * Math.PI * 2;
    const offsets = doubleSpoke ? [-0.14, 0.14] : [0];
    for (const off of offsets) {
      const a = ang + off;
      const sp = new THREE.Mesh(spokeGeo, rimMat);
      sp.position.set(
        Math.cos(a) * spokeLen * 0.5,
        Math.sin(a) * spokeLen * 0.5,
        sideSign * (width * 0.475),
      );
      sp.rotation.z = a;
      spin.add(sp);
    }
  }

  return spin;
}

/**
 * Builds a high-detail, distinct, lightweight 3D model for:
 * - `peugeot_pars` (Peugeot Pars ELX)
 * - `samand` (IKCO Samand LX)
 * - `tiba2` (Saipa Tiba 2 Hatchback)
 * - `l90` (Renault Tondar L90 E2)
 *
 * Uses the exact same coordinate convention (+X front, +Y up, -Z driver left, wheels grounded at y=0)
 * and `Pride131BuildResult` handle contract as `pride131Model.ts`.
 */
export function buildIranCarModel(
  kind: NewIranCarKind,
  opts: Pride131BuildOptions,
): Pride131BuildResult {
  const spec = CAR_SPECS[kind];
  const prof = PROFILES[kind];

  const L = Math.max(3.1, opts.lengthM || spec.lengthM);
  const W = Math.max(1.42, opts.widthM || spec.widthM);
  const hScale = L / spec.lengthM; // gently proportional if user resizes footprint
  const clampedHScale = Math.max(0.86, Math.min(1.16, hScale));

  const paintHex = opts.paintHex ?? opts.color ?? spec.defaultColor;
  const trimHex = opts.trimHex ?? opts.accent ?? spec.defaultAccent;
  const ghost = Boolean(opts.ghost);
  const castShadow = opts.castShadow ?? !ghost;
  const mood: LightingMood = opts.mood ?? 'day';
  const isNight = mood === 'night';
  const isSunset = mood === 'sunset';
  const lightsOn = isNight || isSunset;

  const paintColor = new THREE.Color(paintHex);
  const hsl = { h: 0, s: 0, l: 0 };
  paintColor.getHSL(hsl);
  const isMetallicPaint = hsl.l > 0.12 && hsl.l < 0.86;

  // Shared PBR materials for this car instance
  const bodyMat = new THREE.MeshStandardMaterial({
    color: paintHex,
    roughness: isMetallicPaint ? 0.22 : 0.26,
    metalness: isMetallicPaint ? 0.46 : 0.14,
    transparent: ghost,
    opacity: ghost ? 0.56 : 1,
  });
  const bodyAccentMat = new THREE.MeshStandardMaterial({
    color: paintColor.clone().multiplyScalar(0.94),
    roughness: 0.3,
    metalness: isMetallicPaint ? 0.38 : 0.1,
    transparent: ghost,
    opacity: ghost ? 0.56 : 1,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: trimHex,
    roughness: 0.78,
    metalness: 0.08,
    transparent: ghost,
    opacity: ghost ? 0.52 : 1,
  });
  const grilleDarkMat = new THREE.MeshStandardMaterial({
    color: '#14171B',
    roughness: 0.85,
    metalness: 0.12,
    transparent: ghost,
    opacity: ghost ? 0.52 : 1,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#E5EBF1',
    roughness: 0.14,
    metalness: 0.92,
    transparent: ghost,
    opacity: ghost ? 0.56 : 1,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#203344',
    roughness: 0.08,
    metalness: 0.35,
    transparent: true,
    opacity: ghost ? 0.34 : 0.66,
  });
  const interiorMat = new THREE.MeshStandardMaterial({
    color: '#2A2D33',
    roughness: 0.88,
    metalness: 0.04,
    transparent: ghost,
    opacity: ghost ? 0.3 : 1,
  });
  const seatMat = new THREE.MeshStandardMaterial({
    color: kind === 'peugeot_pars' ? '#4C4740' : '#3A3E46',
    roughness: 0.9,
    metalness: 0.02,
    transparent: ghost,
    opacity: ghost ? 0.3 : 1,
  });

  const headTex = getHeadlightTexture(kind);
  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    ...(headTex ? { map: headTex } : {}),
    roughness: 0.12,
    metalness: 0.15,
    emissive: new THREE.Color(lightsOn ? '#FFF4D6' : '#DCE6F0'),
    emissiveIntensity: ghost ? 0.1 : isNight ? 1.85 : isSunset ? 0.85 : 0.08,
    transparent: ghost,
    opacity: ghost ? 0.62 : 1,
  });
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: '#B91C1C',
    roughness: 0.2,
    metalness: 0.1,
    emissive: new THREE.Color('#FF2323'),
    emissiveIntensity: ghost ? 0.1 : isNight ? 0.65 : 0.26,
    transparent: ghost,
    opacity: ghost ? 0.62 : 1,
  });
  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: '#E7ECF0',
    roughness: 0.22,
    metalness: 0.08,
    emissive: new THREE.Color('#FFFFFF'),
    emissiveIntensity: 0,
    transparent: ghost,
    opacity: ghost ? 0.58 : 1,
  });
  const amberMat = new THREE.MeshStandardMaterial({
    color: '#E08A1E',
    roughness: 0.24,
    metalness: 0.1,
    emissive: new THREE.Color('#FF9D1A'),
    emissiveIntensity: isNight ? 0.22 : 0.05,
    transparent: ghost,
    opacity: ghost ? 0.58 : 1,
  });

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const wheelR = prof.wheelRadius * clampedHScale;
  const wheelW = prof.wheelWidth;
  const frontAxleX = L * prof.frontAxleFrac;
  const rearAxleX = L * prof.rearAxleFrac;
  const halfTrackZ = W * 0.5 - wheelW * 0.44;

  const clr = prof.clearance * clampedHScale;
  const beltY = prof.beltY * clampedHScale;
  const hoodFrontY = prof.hoodFrontY * clampedHScale;
  const hoodRearY = prof.hoodRearY * clampedHScale;
  const roofY = prof.roofY * clampedHScale;
  const trunkY = prof.trunkY * clampedHScale;
  const trunkRearY = prof.trunkRearY * clampedHScale;

  const halfL = L * 0.5;
  const halfW = W * 0.5;
  const hoodRearX = L * prof.hoodRearFrac;
  const roofFrontX = L * prof.roofFrontFrac;
  const roofRearX = L * prof.roofRearFrac;
  const trunkFrontX = L * prof.trunkFrontFrac;

  // -------------------------------------------------------------------------
  // 1. Sculpted Lower Body Shell with real circular Wheel Arch Cutouts
  // -------------------------------------------------------------------------
  const archR = wheelR + 0.058;
  const archCenterY = wheelR + 0.008;
  const bevel = 0.042;
  const bodyCoreW = Math.max(0.4, W - bevel * 2);

  const lowerShape = new THREE.Shape();
  const rearBotX = -halfL + 0.06;
  const frontBotX = halfL - 0.06;

  // Start rear-bottom corner and walk forward along bottom edge + wheel arches
  lowerShape.moveTo(rearBotX, clr + 0.05);
  lowerShape.lineTo(rearAxleX - archR, clr);
  lowerShape.absarc(rearAxleX, archCenterY, archR, Math.PI * 1.04, -Math.PI * 0.04, true);
  lowerShape.lineTo(frontAxleX - archR, clr);
  lowerShape.absarc(frontAxleX, archCenterY, archR, Math.PI * 1.04, -Math.PI * 0.04, true);
  lowerShape.lineTo(frontBotX, clr + 0.04);

  // Front bumper nose & rounded fascia rise
  lowerShape.quadraticCurveTo(halfL - 0.01, clr + 0.14, halfL - 0.025, hoodFrontY - 0.07);
  lowerShape.quadraticCurveTo(halfL - 0.04, hoodFrontY, halfL - 0.14, hoodFrontY + 0.015);

  // Sculpted hood slope to windshield cowl
  lowerShape.lineTo(hoodRearX, hoodRearY);

  // Beltline across doors
  if (prof.isHatchback) {
    lowerShape.lineTo(trunkFrontX + 0.04, beltY + 0.02);
    lowerShape.lineTo(-halfL + 0.045, trunkRearY);
  } else {
    lowerShape.lineTo(trunkFrontX, trunkY);
    lowerShape.lineTo(-halfL + 0.08, trunkRearY);
    lowerShape.quadraticCurveTo(-halfL + 0.02, trunkRearY - 0.03, -halfL + 0.015, trunkRearY - 0.12);
  }
  lowerShape.quadraticCurveTo(-halfL + 0.015, clr + 0.16, rearBotX, clr + 0.05);

  const lowerGeo = new THREE.ExtrudeGeometry(lowerShape, {
    depth: bodyCoreW,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.72,
    bevelSegments: 2,
    curveSegments: 8,
  });
  lowerGeo.translate(0, 0, -bodyCoreW * 0.5);
  lowerGeo.computeVertexNormals();
  const lowerMesh = new THREE.Mesh(lowerGeo, bodyMat);
  lowerMesh.castShadow = castShadow;
  lowerMesh.receiveShadow = !ghost;
  bodyGroup.add(lowerMesh);

  // Dark underbody chassis tray + black inner wheel-well liners (no hollow gaps behind tires!)
  const tray = new THREE.Mesh(
    new THREE.BoxGeometry(L * 0.88, 0.09, W * 0.72),
    grilleDarkMat,
  );
  tray.position.set(0, clr + 0.05, 0);
  bodyGroup.add(tray);

  const wellGeo = new THREE.CylinderGeometry(archR - 0.006, archR - 0.006, wheelW + 0.08, 12, 1, false, 0, Math.PI);
  for (const ax of [frontAxleX, rearAxleX]) {
    for (const sz of [-1, 1] as const) {
      const liner = new THREE.Mesh(wellGeo, grilleDarkMat);
      liner.rotation.z = Math.PI / 2;
      liner.rotation.y = Math.PI / 2;
      liner.position.set(ax, archCenterY, sz * (halfTrackZ - 0.04));
      bodyGroup.add(liner);
    }
  }

  // Distinct twin hood crease ribs on Samand LX
  if (prof.hasHoodRibs) {
    const hoodLen = halfL - 0.15 - hoodRearX;
    const hoodMidX = (halfL - 0.15 + hoodRearX) * 0.5;
    const hoodMidY = (hoodFrontY + hoodRearY) * 0.5 + 0.025;
    const hoodSlope = Math.atan2(hoodRearY - hoodFrontY, hoodLen);
    for (const sz of [-1, 1] as const) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(hoodLen * 0.88, 0.022, 0.06), bodyAccentMat);
      rib.position.set(hoodMidX, hoodMidY, sz * W * 0.22);
      rib.rotation.z = -hoodSlope;
      rib.rotation.y = sz * 0.07;
      bodyGroup.add(rib);
    }
  }

  // -------------------------------------------------------------------------
  // 2. Sculpted Cabin / Greenhouse with realistic tumblehome taper & pillars
  // -------------------------------------------------------------------------
  const cabinW = W * prof.cabinWidthFrac;
  const roofW = W * prof.roofWidthFrac;
  const cabinBaseY = Math.min(hoodRearY, beltY) - 0.02;

  // Inner glazed greenhouse volume (semi-transparent tinted glass)
  const glassShape = new THREE.Shape();
  glassShape.moveTo(trunkFrontX + 0.015, cabinBaseY);
  glassShape.lineTo(hoodRearX - 0.015, cabinBaseY);
  glassShape.lineTo(roofFrontX + 0.015, roofY - 0.032);
  glassShape.lineTo(roofRearX - 0.015, roofY - 0.032);
  glassShape.closePath();

  const glassBevel = (cabinW - roofW) * 0.36;
  const glassDepth = Math.max(0.3, roofW - 0.04);
  const glassGeo = new THREE.ExtrudeGeometry(glassShape, {
    depth: glassDepth,
    bevelEnabled: true,
    bevelThickness: glassBevel,
    bevelSize: 0.018,
    bevelSegments: 1,
  });
  glassGeo.translate(0, 0, -glassDepth * 0.5);
  // Subtle realistic upward width taper (narrower roof than waist!)
  const gPos = glassGeo.attributes.position as THREE.BufferAttribute;
  const glassSpanY = Math.max(0.1, roofY - cabinBaseY);
  for (let i = 0; i < gPos.count; i++) {
    const vy = gPos.getY(i);
    const t = Math.max(0, Math.min(1, (vy - cabinBaseY) / glassSpanY));
    const scaleZ = 1.07 - 0.15 * t;
    gPos.setZ(i, gPos.getZ(i) * scaleZ);
  }
  glassGeo.computeVertexNormals();
  const glassMesh = new THREE.Mesh(glassGeo, glassMat);
  bodyGroup.add(glassMesh);

  // Painted Roof Panel (crowned slightly using RoundedBoxGeometry)
  const roofLen = Math.max(0.6, roofFrontX - roofRearX + 0.06);
  const roofMidX = (roofFrontX + roofRearX) * 0.5;
  const roofCap = new THREE.Mesh(
    new RoundedBoxGeometry(roofLen, 0.058, roofW + 0.02, 2, 0.022),
    bodyMat,
  );
  roofCap.position.set(roofMidX, roofY - 0.024, 0);
  roofCap.castShadow = castShadow;
  roofCap.receiveShadow = !ghost;
  bodyGroup.add(roofCap);

  // Helper to place angled side pillar between lower waist & upper roof rail
  const addPillar = (
    xBot: number,
    yBot: number,
    xTop: number,
    yTop: number,
    widthX: number,
    thickZ: number,
    mat: THREE.Material,
  ) => {
    const dx = xTop - xBot;
    const dy = yTop - yBot;
    const len = Math.hypot(dx, dy);
    const angZ = Math.atan2(dx, dy); // lean in X
    const zBot = cabinW * 0.495;
    const zTop = roofW * 0.495;
    const dz = zBot - zTop;
    const leanX = Math.atan2(dz, dy);
    const pGeo = new THREE.BoxGeometry(widthX, len + 0.02, thickZ);
    for (const sz of [-1, 1] as const) {
      const m = new THREE.Mesh(pGeo, mat);
      m.position.set((xBot + xTop) * 0.5, (yBot + yTop) * 0.5, sz * (zBot + zTop) * 0.5);
      m.rotation.z = -angZ;
      m.rotation.x = sz * leanX;
      bodyGroup.add(m);
    }
  };

  // A-pillar (painted body color)
  addPillar(hoodRearX - 0.01, cabinBaseY + 0.01, roofFrontX + 0.02, roofY - 0.03, 0.068, 0.048, bodyMat);
  // B-pillar (matte black sash between front & rear side windows)
  const bX = (roofFrontX + roofRearX) * 0.5 + (prof.isHatchback ? 0.09 : 0.02);
  addPillar(bX, cabinBaseY + 0.01, bX - 0.02, roofY - 0.03, 0.075, 0.036, trimMat);
  // Optional rear quarter-window divider (classic L90 & Tiba 2 signature!)
  if (prof.hasQuarterWindow) {
    const qX = roofRearX + (prof.isHatchback ? 0.2 : 0.14);
    addPillar(qX - 0.03, cabinBaseY + 0.01, qX, roofY - 0.03, 0.052, 0.034, trimMat);
  }
  // C-pillar (wider solid painted pillar, steeper on Samand & Tiba 2)
  const cWidth = kind === 'samand' ? 0.165 : kind === 'tiba2' ? 0.145 : kind === 'l90' ? 0.115 : 0.125;
  addPillar(
    trunkFrontX + 0.025,
    cabinBaseY + 0.01,
    roofRearX - 0.01,
    roofY - 0.03,
    cWidth,
    0.054,
    bodyMat,
  );

  // Subtle painted roof drip-rail strips connecting A->C pillars cleanly
  for (const sz of [-1, 1] as const) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(roofLen * 0.96, 0.022, 0.024), trimMat);
    rail.position.set(roofMidX, roofY + 0.002, sz * (roofW * 0.44));
    bodyGroup.add(rail);
  }

  // Slanted classic front roof antenna (Peugeot Pars, Tiba 2, signature L90!)
  if (prof.hasRoofAntenna) {
    const antLen = kind === 'l90' ? 0.42 : 0.3;
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.008, antLen, 6), trimMat);
    const antX = kind === 'tiba2' ? roofRearX + 0.14 : roofFrontX - 0.14;
    ant.position.set(antX - antLen * 0.28, roofY + antLen * 0.36, 0);
    ant.rotation.z = 0.68;
    bodyGroup.add(ant);
  }

  // Rear Spoiler (roof-mounted hatchback wing on Tiba 2; subtle lip spoiler on Samand LX)
  if (prof.hasRearSpoiler) {
    if (prof.isHatchback) {
      const wing = new THREE.Mesh(
        new RoundedBoxGeometry(0.18, 0.048, roofW + 0.04, 2, 0.014),
        bodyMat,
      );
      wing.position.set(roofRearX - 0.07, roofY - 0.018, 0);
      wing.rotation.z = 0.18;
      bodyGroup.add(wing);
      // 3rd high-mount brake light strip inside Tiba 2 wing
      const thirdBrake = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.022, 0.28), brakeLightMat);
      thirdBrake.position.set(roofRearX - 0.155, roofY - 0.028, 0);
      bodyGroup.add(thirdBrake);
    } else {
      const lip = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.032, W * 0.84), bodyMat);
      lip.position.set(-halfL + 0.095, trunkRearY + 0.024, 0);
      bodyGroup.add(lip);
    }
  }

  // -------------------------------------------------------------------------
  // 3. Visible Interior Cabin + Animated Left-Hand Steering Wheel
  // -------------------------------------------------------------------------
  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, cabinW * 0.88), interiorMat);
  dash.position.set(hoodRearX - 0.22, cabinBaseY - 0.02, 0);
  bodyGroup.add(dash);

  const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.18, 0.18), interiorMat);
  consoleBox.position.set(bX + 0.18, cabinBaseY - 0.14, 0);
  bodyGroup.add(consoleBox);

  // Two front seats + headrests
  for (const sz of [-1, 1] as const) {
    const sBack = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.44, 0.42), seatMat);
    sBack.position.set(bX - 0.04, cabinBaseY + 0.08, sz * cabinW * 0.24);
    sBack.rotation.z = 0.18;
    const headRest = new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.14, 0.2, 1, 0.02), seatMat);
    headRest.position.set(bX - 0.09, cabinBaseY + 0.34, sz * cabinW * 0.24);
    bodyGroup.add(sBack, headRest);
  }
  // Rear bench backrest
  const rearSeat = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.4, cabinW * 0.8), seatMat);
  rearSeat.position.set(roofRearX + 0.14, cabinBaseY + 0.06, 0);
  rearSeat.rotation.z = 0.2;
  bodyGroup.add(rearSeat);

  // Rear-view mirror hanging inside windshield
  const rvm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.045, 0.17), interiorMat);
  rvm.position.set(roofFrontX + 0.02, roofY - 0.12, 0);
  bodyGroup.add(rvm);

  // Driver steering wheel pivot (-Z = left side) — animated via rotation.x = steerAngle * 4.2
  const steeringWheelPivot = new THREE.Group();
  steeringWheelPivot.position.set(hoodRearX - 0.38, cabinBaseY + 0.06, -cabinW * 0.24);
  const swRim = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.017, 6, 14), trimMat);
  swRim.rotation.y = Math.PI / 2;
  const swSpoke = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.028, 0.27), trimMat);
  const swHub = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.032, 8), interiorMat);
  swHub.rotation.z = Math.PI / 2;
  steeringWheelPivot.add(swRim, swSpoke, swHub);
  bodyGroup.add(steeringWheelPivot);

  // Front wipers (+ rear wiper on Tiba 2 hatchback)
  for (const wz of [-0.26, 0.18]) {
    const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.014, 0.4), trimMat);
    wiper.position.set(hoodRearX - 0.02, hoodRearY + 0.03, wz);
    wiper.rotation.y = 0.22;
    bodyGroup.add(wiper);
  }
  if (prof.hasRearWiper) {
    const rw = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.018, 0.28), trimMat);
    rw.position.set(trunkFrontX - 0.01, beltY + 0.08, 0.04);
    rw.rotation.x = 0.15;
    bodyGroup.add(rw);
  }

  // -------------------------------------------------------------------------
  // 4. Exterior Side Details: Rub Strips, Door Handles, Side Mirrors, Lines
  // -------------------------------------------------------------------------
  const doorMidX = bX;
  const rubY = clr + (beltY - clr) * 0.44;
  const sideSpan = Math.max(0.8, frontAxleX - rearAxleX - archR * 1.9);
  const sideMidX = (frontAxleX + rearAxleX) * 0.5;

  for (const sz of [-1, 1] as const) {
    const sideZ = sz * (halfW + 0.004);

    // Classic horizontal rub strip / protective side molding
    if (prof.hasThickBlackRubStrip) {
      const stripH = kind === 'peugeot_pars' ? 0.068 : kind === 'l90' ? 0.056 : 0.048;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(sideSpan, stripH, 0.022), trimMat);
      strip.position.set(sideMidX, rubY, sideZ);
      bodyGroup.add(strip);
    }
    if (prof.hasChromeSideTrim) {
      const cStrip = new THREE.Mesh(new THREE.BoxGeometry(sideSpan, 0.014, 0.026), chromeMat);
      cStrip.position.set(sideMidX, rubY + 0.022, sideZ);
      bodyGroup.add(cStrip);
    }

    // Side skirt rocker panel dark accent
    const rocker = new THREE.Mesh(new THREE.BoxGeometry(sideSpan + 0.04, 0.055, 0.018), trimMat);
    rocker.position.set(sideMidX, clr + 0.03, sz * (halfW - 0.008));
    bodyGroup.add(rocker);

    // Subtle vertical door shut-line hairline
    const shut = new THREE.Mesh(new THREE.BoxGeometry(0.008, beltY - clr - 0.08, 0.008), grilleDarkMat);
    shut.position.set(doorMidX, (beltY + clr) * 0.5, sideZ);
    bodyGroup.add(shut);

    // Front & rear door handles
    const handleMat = kind === 'peugeot_pars' || kind === 'samand' ? bodyMat : trimMat;
    for (const hx of [doorMidX + 0.14, doorMidX - 0.58]) {
      const hdl = new THREE.Mesh(new RoundedBoxGeometry(0.135, 0.028, 0.032, 1, 0.008), handleMat);
      hdl.position.set(hx, beltY - 0.12, sz * (halfW + 0.012));
      bodyGroup.add(hdl);
    }

    // Small amber side fender repeater indicator
    const rep = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.022, 0.014), amberMat);
    rep.position.set(frontAxleX - archR - 0.08, beltY - 0.17, sideZ);
    bodyGroup.add(rep);

    // Sculpted side wing mirrors (black mount + body-colored shell + reflective face)
    const mirX = hoodRearX - 0.11;
    const mirY = beltY + 0.075;
    const mirStem = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.045, 0.09), trimMat);
    mirStem.position.set(mirX, mirY - 0.01, sz * (halfW * 0.92 + 0.04));
    const mirCap = new THREE.Mesh(
      new RoundedBoxGeometry(0.11, 0.095, 0.165, 2, 0.024),
      bodyMat,
    );
    mirCap.position.set(mirX - 0.02, mirY + 0.008, sz * (halfW + 0.095));
    const mirGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.072), chromeMat);
    mirGlass.rotation.y = -Math.PI / 2;
    mirGlass.position.set(mirX - 0.077, mirY + 0.008, sz * (halfW + 0.095));
    bodyGroup.add(mirStem, mirCap, mirGlass);
  }

  // -------------------------------------------------------------------------
  // 5. Signature Front Fascia (Grille, Emblem, Headlights, Bumper, Fog, Plate)
  // -------------------------------------------------------------------------
  const frontX = halfL + 0.004;
  const hlW = W * prof.headlightWFrac;
  const hlH = prof.headlightH * clampedHScale;
  const hlY = hoodFrontY - hlH * 0.52 - 0.01;
  const hlZ = halfW - hlW * 0.5 - 0.065;

  // Front sculpted bumper (body-colored wrap with dark protective impact band on Pars/L90)
  const fBumpH = Math.max(0.24, hlY - hlH * 0.5 - clr);
  const fBumpY = clr + fBumpH * 0.5 + 0.02;
  const fBump = new THREE.Mesh(
    new RoundedBoxGeometry(0.14, fBumpH, W + 0.025, 2, 0.03),
    bodyAccentMat,
  );
  fBump.position.set(halfL - 0.035, fBumpY, 0);
  bodyGroup.add(fBump);

  if (kind === 'peugeot_pars' || kind === 'l90') {
    const fRub = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.055, W + 0.035), trimMat);
    fRub.position.set(halfL + 0.026, fBumpY + fBumpH * 0.25, 0);
    bodyGroup.add(fRub);
  }

  // Lower bumper air intake grille
  const intakeW = W * (kind === 'tiba2' ? 0.52 : 0.56);
  const intake = new THREE.Mesh(new THREE.BoxGeometry(0.035, fBumpH * 0.42, intakeW), grilleDarkMat);
  intake.position.set(halfL + 0.024, clr + fBumpH * 0.34, 0);
  bodyGroup.add(intake);

  // Twin headlights (mirror UV cleanly for left vs right side amber corners!)
  for (const sz of [-1, 1] as const) {
    const hl = new THREE.Mesh(new RoundedBoxGeometry(0.06, hlH, hlW, 1, 0.015), headlightMat);
    hl.position.set(frontX - 0.022, hlY, sz * hlZ);
    hl.rotation.y = sz * (kind === 'peugeot_pars' || kind === 'tiba2' ? -0.14 : -0.07);
    bodyGroup.add(hl);

    // Front fog lamps in bumper corners
    const fogGeo = prof.fogRound
      ? new THREE.CylinderGeometry(0.042, 0.042, 0.025, 10)
      : new THREE.BoxGeometry(0.025, 0.055, 0.145);
    const fog = new THREE.Mesh(fogGeo, headlightMat);
    if (prof.fogRound) fog.rotation.z = Math.PI / 2;
    fog.position.set(halfL + 0.03, clr + fBumpH * 0.36, sz * (halfW - 0.21));
    bodyGroup.add(fog);
  }

  // Model-specific upper radiator grille
  const grilleSpanZ = Math.max(0.36, (hlZ - hlW * 0.5) * 1.92);
  const grilleH = hlH * (kind === 'l90' ? 0.92 : kind === 'samand' ? 0.88 : 0.78);
  const grilleBack = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, grilleH, grilleSpanZ),
    grilleDarkMat,
  );
  grilleBack.position.set(frontX - 0.008, hlY - 0.005, 0);
  bodyGroup.add(grilleBack);

  if (prof.grilleStyle === 'pars') {
    // Classic Peugeot Pars 2 body-colored slats + thin chrome accent
    for (const dy of [-grilleH * 0.16, grilleH * 0.18]) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.018, grilleSpanZ), bodyMat);
      slat.position.set(frontX - 0.005, hlY + dy, 0);
      bodyGroup.add(slat);
    }
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.014, grilleSpanZ), chromeMat);
    topBar.position.set(frontX - 0.003, hlY + grilleH * 0.44, 0);
    bodyGroup.add(topBar);
  } else if (prof.grilleStyle === 'samand') {
    // Samand LX bold chrome surround frame + horizontal twin chrome bars
    const topC = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.02, grilleSpanZ + 0.02), chromeMat);
    topC.position.set(frontX - 0.002, hlY + grilleH * 0.46, 0);
    const botC = topC.clone();
    botC.position.y = hlY - grilleH * 0.46;
    const midC = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.016, grilleSpanZ), chromeMat);
    midC.position.set(frontX - 0.003, hlY, 0);
    bodyGroup.add(topC, botC, midC);
  } else if (prof.grilleStyle === 'tiba2') {
    // Tiba 2 dark smile grille with central thick chrome wing bar
    const wingC = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.024, grilleSpanZ * 0.94), chromeMat);
    wingC.position.set(frontX - 0.002, hlY + 0.008, 0);
    bodyGroup.add(wingC);
  } else {
    // Tondar L90 iconic thick upper chrome brow bar + trapezoidal ribs
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.036, grilleSpanZ + 0.04), chromeMat);
    brow.position.set(frontX - 0.001, hlY + grilleH * 0.36, 0);
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.016, grilleSpanZ * 0.92), trimMat);
    rib.position.set(frontX - 0.003, hlY - grilleH * 0.12, 0);
    bodyGroup.add(brow, rib);
  }

  // Front brand emblem badge on grille center
  const emblemTex = getEmblemTexture(kind);
  const embSize = kind === 'l90' ? 0.105 : 0.092;
  const frontEmb = new THREE.Mesh(
    new THREE.PlaneGeometry(embSize, embSize),
    emblemTex
      ? new THREE.MeshBasicMaterial({ map: emblemTex, transparent: true, opacity: ghost ? 0.55 : 1 })
      : chromeMat,
  );
  frontEmb.rotation.y = Math.PI / 2;
  frontEmb.position.set(frontX + 0.026, hlY + (kind === 'l90' ? 0.005 : 0), 0);
  bodyGroup.add(frontEmb);

  // Front Iranian license plate
  const plateTex = getIranPlateTexture(kind);
  const plateMat = plateTex
    ? new THREE.MeshStandardMaterial({
        map: plateTex,
        roughness: 0.38,
        metalness: 0.12,
        transparent: ghost,
        opacity: ghost ? 0.55 : 1,
      })
    : new THREE.MeshStandardMaterial({ color: '#F4F5F7', roughness: 0.4 });
  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.105, 0.48), plateMat);
  frontPlate.position.set(halfL + 0.042, fBumpY + 0.01, 0);
  bodyGroup.add(frontPlate);

  // -------------------------------------------------------------------------
  // 6. Signature Rear Fascia (Taillights, Reverse, Trunk Chrome, Badge, Exhaust)
  // -------------------------------------------------------------------------
  const rearX = -halfL - 0.004;
  const rBumpH = 0.31 * clampedHScale;
  const rBumpY = clr + rBumpH * 0.5 + 0.03;
  const rBump = new THREE.Mesh(
    new RoundedBoxGeometry(0.14, rBumpH, W + 0.025, 2, 0.03),
    bodyAccentMat,
  );
  rBump.position.set(-halfL + 0.035, rBumpY, 0);
  bodyGroup.add(rBump);

  if (kind === 'peugeot_pars' || kind === 'l90') {
    const rRub = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.055, W + 0.035), trimMat);
    rRub.position.set(-halfL - 0.026, rBumpY + rBumpH * 0.25, 0);
    bodyGroup.add(rRub);
  }

  // Distinct model-accurate rear taillights!
  const tailY = trunkRearY - 0.12;
  for (const sz of [-1, 1] as const) {
    if (prof.tailStyle === 'pars') {
      // Peugeot Pars iconic horizontal two-piece red/smoked-clear taillights
      const outer = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.155, 0.36), brakeLightMat);
      outer.position.set(rearX + 0.012, tailY, sz * (halfW - 0.24));
      const revStrip = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.042, 0.28), reverseLightMat);
      revStrip.position.set(rearX + 0.01, tailY + 0.015, sz * (halfW - 0.27));
      const turnCorner = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.045, 0.09), amberMat);
      turnCorner.position.set(rearX + 0.01, tailY + 0.048, sz * (halfW - 0.11));
      bodyGroup.add(outer, revStrip, turnCorner);
    } else if (prof.tailStyle === 'samand') {
      // Samand LX wide wraparound horizontal taillights extending onto trunk lid
      const outer = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.165, 0.44), brakeLightMat);
      outer.position.set(rearX + 0.012, tailY - 0.01, sz * (halfW - 0.28));
      const innerRev = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.055, 0.16), reverseLightMat);
      innerRev.position.set(rearX + 0.01, tailY + 0.025, sz * (halfW - 0.4));
      const amb = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.1), amberMat);
      amb.position.set(rearX + 0.01, tailY + 0.04, sz * (halfW - 0.12));
      bodyGroup.add(outer, innerRev, amb);
    } else if (prof.tailStyle === 'tiba2') {
      // Tiba 2 hatchback vertical corner-stepped taillights flanking the hatch gate
      const tall = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.28, 0.22), brakeLightMat);
      tall.position.set(rearX + 0.025, tailY + 0.07, sz * (halfW - 0.16));
      const revTop = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.075, 0.14), reverseLightMat);
      revTop.position.set(rearX + 0.022, tailY + 0.12, sz * (halfW - 0.19));
      const stepIn = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.12, 0.13), brakeLightMat);
      stepIn.position.set(rearX + 0.024, tailY + 0.02, sz * (halfW - 0.31));
      bodyGroup.add(tall, revTop, stepIn);
    } else {
      // Tondar L90 iconic tall blocky vertical corner tail clusters
      const block = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.3, 0.21), brakeLightMat);
      block.position.set(rearX + 0.012, tailY - 0.01, sz * (halfW - 0.165));
      const midClear = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.07, 0.19), reverseLightMat);
      midClear.position.set(rearX + 0.009, tailY + 0.01, sz * (halfW - 0.165));
      const topAmb = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.055, 0.19), amberMat);
      topAmb.position.set(rearX + 0.009, tailY + 0.085, sz * (halfW - 0.165));
      bodyGroup.add(block, midClear, topAmb);
    }
  }

  // Optional chrome trunk lid garnish bar (Samand LX & Tondar L90 E2)
  if (prof.hasTrunkChromeBar) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.028, W * 0.56), chromeMat);
    bar.position.set(rearX + 0.005, trunkRearY - 0.035, 0);
    bodyGroup.add(bar);
  }

  // Rear brand emblem + model nameplate + Iranian license plate
  const rearEmb = new THREE.Mesh(
    new THREE.PlaneGeometry(embSize * 0.85, embSize * 0.85),
    emblemTex
      ? new THREE.MeshBasicMaterial({ map: emblemTex, transparent: true, opacity: ghost ? 0.55 : 1 })
      : chromeMat,
  );
  rearEmb.rotation.y = -Math.PI / 2;
  rearEmb.position.set(rearX - 0.006, tailY + 0.07, 0);
  bodyGroup.add(rearEmb);

  const badgeTex = getRearBadgeTexture(kind);
  if (badgeTex) {
    const badge = new THREE.Mesh(
      new THREE.PlaneGeometry(0.27, 0.048),
      new THREE.MeshBasicMaterial({ map: badgeTex, transparent: true, opacity: ghost ? 0.55 : 0.92 }),
    );
    badge.rotation.y = -Math.PI / 2;
    badge.position.set(rearX - 0.005, tailY - 0.1, -(halfW - 0.34));
    bodyGroup.add(badge);
  }

  const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.105, 0.48), plateMat);
  rearPlate.position.set(
    rearX - (kind === 'tiba2' ? 0.032 : 0.014),
    kind === 'tiba2' ? rBumpY + 0.04 : tailY - 0.045,
    0,
  );
  bodyGroup.add(rearPlate);

  // Lower rear diffuser strip + chrome exhaust tailpipe
  const diff = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.075, W * 0.62), trimMat);
  diff.position.set(-halfL - 0.018, clr + 0.06, 0);
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.14, 10), chromeMat);
  exhaust.rotation.z = Math.PI / 2;
  exhaust.position.set(-halfL - 0.03, clr + 0.045, halfW * 0.46);
  bodyGroup.add(diff, exhaust);

  // -------------------------------------------------------------------------
  // 7. Four Grounded Wheels (exact bottom contact at y = 0!)
  // -------------------------------------------------------------------------
  const frontSteerPivots: THREE.Group[] = [];
  const wheelSpinGroups: THREE.Group[] = [];

  for (const sz of [-1, 1] as const) {
    // Front steerable wheel
    const pivot = new THREE.Group();
    pivot.position.set(frontAxleX, wheelR, sz * halfTrackZ);
    const fSpin = buildWheelAssembly(
      wheelR,
      wheelW,
      prof.rimSpokes,
      prof.rimDoubleSpoke,
      sz,
      ghost,
      castShadow,
    );
    pivot.add(fSpin);
    root.add(pivot);
    frontSteerPivots.push(pivot);
    wheelSpinGroups.push(fSpin);

    // Rear fixed wheel
    const rHolder = new THREE.Group();
    rHolder.position.set(rearAxleX, wheelR, sz * halfTrackZ);
    const rSpin = buildWheelAssembly(
      wheelR,
      wheelW,
      prof.rimSpokes,
      prof.rimDoubleSpoke,
      sz,
      ghost,
      castShadow,
    );
    rHolder.add(rSpin);
    root.add(rHolder);
    wheelSpinGroups.push(rSpin);
  }

  return {
    group: root,
    bodyGroup,
    frontSteerPivots,
    wheelSpinGroups,
    steeringWheelPivot,
    brakeLightMat,
    reverseLightMat,
    rearAxleX,
    halfTrackZ,
    wheelRadius: wheelR,
  };
}

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LightingMood } from '../../shared/protocol';

export interface Pride131BuildOptions {
  lengthM: number; // ~3.95m (real Pride 131 = 3.935m)
  widthM: number; // ~1.61m (real Pride 131 = 1.605m)
  paintHex?: string; // default crisp Saipa white #F4F6F9
  trimHex?: string; // default matte charcoal PP bumper/trim #25282D
  color?: string; // alias for paintHex
  accent?: string; // alias for trimHex
  castShadow?: boolean;
  ghost?: boolean;
  mood?: LightingMood;
}

export interface Pride131BuildResult {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  frontSteerPivots: THREE.Group[];
  wheelSpinGroups: THREE.Group[];
  steeringWheelPivot: THREE.Group;
  brakeLightMat: THREE.MeshStandardMaterial;
  reverseLightMat: THREE.MeshStandardMaterial;
  rearAxleX: number;
  halfTrackZ: number;
  wheelRadius: number;
  /** Optional handles for crisp 1st-person cockpit glass clarity, headlight toggle & headrest hiding */
  glassMat?: THREE.MeshStandardMaterial;
  rearGlassMat?: THREE.MeshStandardMaterial;
  headlightMats?: THREE.MeshStandardMaterial[];
  driverHeadrest?: THREE.Object3D;
  /** Exact 1st-person driver eye coordinates in car root local meters (+X front, +Y up, -Z left) */
  driverEyeLocal?: { x: number; y: number; z: number };
  /** Forward racing hood-camera coordinates in car root local meters */
  hoodCamLocal?: { x: number; y: number; z: number };
}

// ---------------------------------------------------------------------------
// Cached Procedural Canvas Textures (created once, shared across all Pride 131s)
// ---------------------------------------------------------------------------
const texCache = new Map<string, THREE.CanvasTexture>();

function makeCanvasTex(
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  srgb = true,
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
  tex.anisotropy = 4;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData = { shared: true };
  tex.needsUpdate = true;
  texCache.set(key, tex);
  return tex;
}

function getIranPlateTex(): THREE.CanvasTexture | null {
  return makeCanvasTex('pride131_plate_ir', 512, 112, (ctx, w, h) => {
    // Crisp white stamped aluminum plate with dark outer border
    ctx.fillStyle = '#F7F8FA';
    ctx.fillRect(0, 0, w, h);

    // Subtle metallic sheen gradient
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,0.45)');
    g.addColorStop(0.5, 'rgba(220,226,232,0.08)');
    g.addColorStop(1, 'rgba(180,188,196,0.22)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Left blue strip (I.R. IRAN + flag)
    const blueW = 66;
    ctx.fillStyle = '#1444A0';
    ctx.fillRect(4, 4, blueW, h - 8);

    // Mini tricolor flag inside blue strip
    const fx = 14;
    const fw = 46;
    ctx.fillStyle = '#239F40';
    ctx.fillRect(fx, 13, fw, 9);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(fx, 22, fw, 9);
    ctx.fillStyle = '#DA0000';
    ctx.fillRect(fx, 31, fw, 9);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('I.R.', 4 + blueW / 2, 77);
    ctx.fillText('IRAN', 4 + blueW / 2, 95);

    // Right region box divider ("ایران | ۶۷")
    const regX = w - 98;
    ctx.strokeStyle = '#181A1E';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(regX, 5);
    ctx.lineTo(regX, h - 5);
    ctx.stroke();

    ctx.fillStyle = '#111317';
    ctx.font = 'bold 18px Vazirmatn, Tahoma, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ایران', regX + (w - 4 - regX) / 2, 31);
    ctx.font = 'bold 50px Vazirmatn, Tahoma, sans-serif';
    ctx.fillText('۶۷', regX + (w - 4 - regX) / 2, 87);

    // Main stamped digits & Persian letter ("۶۴ س ۲۴۲")
    const midCenter = (4 + blueW + regX) / 2;
    ctx.font = 'bold 58px Vazirmatn, Tahoma, sans-serif';
    ctx.fillText('۶۴  س  ۲۴۲', midCenter, 78);

    // Embossed black outer rim
    ctx.strokeStyle = '#15181C';
    ctx.lineWidth = 7;
    ctx.strokeRect(3.5, 3.5, w - 7, h - 7);
  });
}

function getFrontGrilleTex(paintHex: string): THREE.CanvasTexture | null {
  return makeCanvasTex(`pride131_grille_${paintHex.toLowerCase()}`, 512, 160, (ctx, w, h) => {
    // Body-colored Pride 131 nose panel
    ctx.fillStyle = paintHex;
    ctx.fillRect(0, 0, w, h);

    // Subtle top/bottom bevel shading
    const shade = ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, 'rgba(255,255,255,0.22)');
    shade.addColorStop(0.5, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,0.14)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);

    // Signature twin horizontal black intake slots flanking the central oval emblem
    const drawSlot = (x: number, y: number, sw: number, sh: number) => {
      const r = sh / 2;
      ctx.fillStyle = '#121519';
      ctx.beginPath();
      ctx.roundRect(x, y, sw, sh, r);
      ctx.fill();
      // Subtle recessed rim highlight along bottom of each slot
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + r, y + sh + 1);
      ctx.lineTo(x + sw - r, y + sh + 1);
      ctx.stroke();
    };

    // Left twin slots & right twin slots (with slight taper toward outer headlights)
    drawSlot(22, 46, 172, 20);
    drawSlot(28, 92, 166, 19);
    drawSlot(w - 194, 46, 172, 20);
    drawSlot(w - 194, 92, 166, 19);

    // Inner recessed chrome horizontal garnish bars flanking the emblem
    ctx.fillStyle = '#8F969E';
    ctx.fillRect(194, 53, 18, 5);
    ctx.fillRect(194, 99, 18, 5);
    ctx.fillRect(w - 212, 53, 18, 5);
    ctx.fillRect(w - 212, 99, 18, 5);

    // Central Saipa orange-red oval badge with chrome bezel (exact match to image-11)
    const cx = w / 2;
    const cy = h / 2 + 1;
    // Outer shadow recess
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 3, 45, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    // Chrome bezel ring
    const chrome = ctx.createLinearGradient(cx - 42, cy - 32, cx + 42, cy + 32);
    chrome.addColorStop(0, '#FFFFFF');
    chrome.addColorStop(0.4, '#B9C1C9');
    chrome.addColorStop(0.7, '#F0F4F8');
    chrome.addColorStop(1, '#6E7680');
    ctx.fillStyle = chrome;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 43, 31, 0, 0, Math.PI * 2);
    ctx.fill();
    // Signature orange-red Saipa insert
    const badge = ctx.createRadialGradient(cx - 8, cy - 8, 4, cx, cy, 38);
    badge.addColorStop(0, '#FF6A2B');
    badge.addColorStop(0.6, '#E24414');
    badge.addColorStop(1, '#9E2308');
    ctx.fillStyle = badge;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 36, 25, 0, 0, Math.PI * 2);
    ctx.fill();
    // Stylized geometric 4-way S-swirl highlight inside badge
    ctx.strokeStyle = 'rgba(255,244,235,0.88)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 20, 12, -0.25, 0.2, Math.PI - 0.15);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, cy, 20, 12, -0.25, Math.PI + 0.2, Math.PI * 2 - 0.15);
    ctx.stroke();
    // Fine vertical panel seams at left/right edges
    ctx.strokeStyle = 'rgba(20,24,28,0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, w - 4, h - 4);
  });
}

function getHeadlightTex(isLeft: boolean): THREE.CanvasTexture | null {
  return makeCanvasTex(`pride131_headlight_${isLeft ? 'l' : 'r'}`, 256, 128, (ctx, w, h) => {
    // Dark housing rim
    ctx.fillStyle = '#2B3038';
    ctx.fillRect(0, 0, w, h);

    // Inner bright crystal multi-reflector chrome bowl
    const pad = 6;
    const bg = ctx.createLinearGradient(0, pad, 0, h - pad);
    bg.addColorStop(0, '#E8EDF2');
    bg.addColorStop(0.28, '#B8C2CC');
    bg.addColorStop(0.55, '#F5F8FA');
    bg.addColorStop(0.82, '#8F99A4');
    bg.addColorStop(1, '#CED6DE');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, 18);
    ctx.fill();

    // Vertical crystal reflector facets
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = 2;
    for (let x = 18; x < w - 18; x += 12) {
      ctx.beginPath();
      ctx.moveTo(x, pad + 4);
      ctx.lineTo(x, h - pad - 4);
      ctx.stroke();
    }

    // Main H4 round reflector bowl + silver bulb cap
    // Viewed from +X (PlaneGeometry rotated +PI/2): left car headlight (-Z) sits on viewer's RIGHT,
    // so its outer wrap-around turn signal is near u -> 1 (right edge of texture).
    const mainX = isLeft ? w * 0.4 : w * 0.6;
    const mainY = h * 0.52;
    const bowl = ctx.createRadialGradient(mainX, mainY, 6, mainX, mainY, 54);
    bowl.addColorStop(0, '#FFFFFF');
    bowl.addColorStop(0.32, '#FFFCE8');
    bowl.addColorStop(0.65, '#9BA5B0');
    bowl.addColorStop(0.88, '#E6ECF2');
    bowl.addColorStop(1, '#68717B');
    ctx.fillStyle = bowl;
    ctx.beginPath();
    ctx.arc(mainX, mainY, 48, 0, Math.PI * 2);
    ctx.fill();

    // H4 bulb glare-shield cap in center
    ctx.fillStyle = '#535A63';
    ctx.beginPath();
    ctx.arc(mainX, mainY, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#E5EBF0';
    ctx.beginPath();
    ctx.arc(mainX - 3, mainY - 3, 5, 0, Math.PI * 2);
    ctx.fill();

    // Outer corner turn-signal section (clear lens with warm amber bulb reflection inside!)
    const sigX = isLeft ? w * 0.81 : w * 0.19;
    const sigGrad = ctx.createRadialGradient(sigX, h * 0.54, 4, sigX, h * 0.54, 34);
    sigGrad.addColorStop(0, '#FFAE38');
    sigGrad.addColorStop(0.45, 'rgba(232,140,36,0.65)');
    sigGrad.addColorStop(0.8, 'rgba(180,188,196,0.2)');
    sigGrad.addColorStop(1, 'rgba(120,128,136,0)');
    ctx.fillStyle = sigGrad;
    ctx.beginPath();
    ctx.arc(sigX, h * 0.54, 34, 0, Math.PI * 2);
    ctx.fill();

    // Divider line between main headlight & corner indicator
    const divX = isLeft ? w * 0.67 : w * 0.33;
    ctx.strokeStyle = 'rgba(40,46,54,0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(divX, pad + 2);
    ctx.lineTo(divX, h - pad - 2);
    ctx.stroke();

    // Subtle crisp glass specular streak across top
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.fillRect(pad + 6, pad + 6, w - pad * 2 - 12, 12);

    // Outer black rubber gasket border
    ctx.strokeStyle = '#1D2126';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(4, 4, w - 8, h - 8, 18);
    ctx.stroke();
  });
}

function getTailRedLensTex(): THREE.CanvasTexture | null {
  return makeCanvasTex('pride131_tail_red', 256, 112, (ctx, w, h) => {
    // Rich ruby-red Pride 131 crystal upper tail lamp (matches image-10)
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#A80F18');
    g.addColorStop(0.32, '#DC1F26');
    g.addColorStop(0.65, '#BF141C');
    g.addColorStop(1, '#850B11');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Inner bright parabolic reflector hotspots
    for (const hx of [w * 0.28, w * 0.72]) {
      const spot = ctx.createRadialGradient(hx, h * 0.5, 4, hx, h * 0.5, 48);
      spot.addColorStop(0, 'rgba(255,155,110,0.52)');
      spot.addColorStop(0.55, 'rgba(235,38,38,0.22)');
      spot.addColorStop(1, 'rgba(110,8,12,0)');
      ctx.fillStyle = spot;
      ctx.fillRect(0, 0, w, h);
    }

    // Crisp vertical fluted Fresnel prism lines inside the red lens
    ctx.strokeStyle = 'rgba(255,210,195,0.24)';
    ctx.lineWidth = 2;
    for (let x = 8; x < w; x += 8) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(70,4,8,0.28)';
    ctx.lineWidth = 1.5;
    for (let y = 14; y < h; y += 16) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Subtle dark outer trim rim
    ctx.strokeStyle = '#2A080A';
    ctx.lineWidth = 6;
    ctx.strokeRect(2, 2, w - 4, h - 4);
  });
}

function getTailReverseLensTex(): THREE.CanvasTexture | null {
  return makeCanvasTex('pride131_tail_rev', 160, 64, (ctx, w, h) => {
    // Clear fluted reverse lamp band (inner lower portion of Pride 131 tail lamp)
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#CFD5DC');
    g.addColorStop(0.5, '#F0F3F6');
    g.addColorStop(1, '#AEB6BF');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(90,98,108,0.32)';
    ctx.lineWidth = 2;
    for (let x = 7; x < w; x += 7) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    ctx.strokeStyle = '#4B525B';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, w - 4, h - 4);
  });
}

function getTrunkBadgeTex(label: 'SAIPA' | '131 SE'): THREE.CanvasTexture | null {
  return makeCanvasTex(`pride131_badge_${label}`, 256, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.font = label === 'SAIPA' ? '900 40px Arial, sans-serif' : 'italic 800 38px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Dark adhesive drop shadow
    ctx.fillStyle = 'rgba(18,22,26,0.72)';
    ctx.fillText(label, w / 2 + 2, h / 2 + 3);
    // Metallic silver-chrome emblem face
    const g = ctx.createLinearGradient(0, 12, 0, h - 12);
    g.addColorStop(0, '#F6F9FC');
    g.addColorStop(0.45, '#8A939E');
    g.addColorStop(0.65, '#E4E9EE');
    g.addColorStop(1, '#4C545D');
    ctx.fillStyle = g;
    ctx.fillText(label, w / 2, h / 2);
  });
}

function getSteelRimTex(): THREE.CanvasTexture | null {
  return makeCanvasTex('pride131_steel_rim', 256, 256, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const R = w / 2;

    // Matte black stamped steel wheel (exact match to image-7 & image-11!)
    ctx.fillStyle = '#1D2024';
    ctx.fillRect(0, 0, w, h);

    // Outer steel lip bevel highlight
    const lip = ctx.createRadialGradient(cx, cy, R * 0.72, cx, cy, R);
    lip.addColorStop(0, '#181B1F');
    lip.addColorStop(0.45, '#353A41');
    lip.addColorStop(0.72, '#22262B');
    lip.addColorStop(0.92, '#3D424A');
    lip.addColorStop(1, '#121417');
    ctx.fillStyle = lip;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();

    // Recessed wheel dish
    const dish = ctx.createRadialGradient(cx - 10, cy - 10, R * 0.08, cx, cy, R * 0.78);
    dish.addColorStop(0, '#363B42');
    dish.addColorStop(0.45, '#25292E');
    dish.addColorStop(0.85, '#191C20');
    dish.addColorStop(1, '#101215');
    ctx.fillStyle = dish;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.78, 0, Math.PI * 2);
    ctx.fill();

    // 14 signature circular ventilation holes around the Pride 13-inch steel rim
    const holeCount = 14;
    const holeRingR = R * 0.61;
    for (let i = 0; i < holeCount; i++) {
      const a = (i / holeCount) * Math.PI * 2;
      const hx = cx + Math.cos(a) * holeRingR;
      const hy = cy + Math.sin(a) * holeRingR;
      // Outer stamped rim edge
      ctx.fillStyle = '#3B4047';
      ctx.beginPath();
      ctx.arc(hx, hy, 10.5, 0, Math.PI * 2);
      ctx.fill();
      // Deep dark hole behind wheel
      ctx.fillStyle = '#08090B';
      ctx.beginPath();
      ctx.arc(hx, hy, 8.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Central raised hub stamping ring
    ctx.strokeStyle = '#3E434B';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.36, 0, Math.PI * 2);
    ctx.stroke();

    // 4 lug nuts (4×114.3 Pride bolt pattern)
    const lugR = R * 0.25;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const lx = cx + Math.cos(a) * lugR;
      const ly = cy + Math.sin(a) * lugR;
      ctx.fillStyle = '#0E1012';
      ctx.beginPath();
      ctx.arc(lx, ly, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6D747D';
      ctx.beginPath();
      ctx.arc(lx, ly, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#B8C0C8';
      ctx.beginPath();
      ctx.arc(lx - 1.5, ly - 1.5, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Center axle bore dust cap
    ctx.fillStyle = '#121417';
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2F343A';
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.1, 0, Math.PI * 2);
    ctx.fill();
  });
}

function getTireSidewallTex(): THREE.CanvasTexture | null {
  return makeCanvasTex('pride131_tire_side', 256, 256, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const R = w / 2;
    ctx.fillStyle = '#181A1E';
    ctx.fillRect(0, 0, w, h);
    const g = ctx.createRadialGradient(cx, cy, R * 0.56, cx, cy, R);
    g.addColorStop(0, '#121417');
    g.addColorStop(0.28, '#26292E');
    g.addColorStop(0.65, '#1B1E22');
    g.addColorStop(0.92, '#24282D');
    g.addColorStop(1, '#101215');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();
    // Subtle concentric molded tire bead rings
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 2;
    for (const rr of [0.68, 0.78, 0.88]) {
      ctx.beginPath();
      ctx.arc(cx, cy, R * rr, 0, Math.PI * 2);
      ctx.stroke();
    }
  });
}

function getDashClusterTex(): THREE.CanvasTexture | null {
  return makeCanvasTex('pride131_dash_cluster', 256, 96, (ctx, w, h) => {
    ctx.fillStyle = '#14171B';
    ctx.fillRect(0, 0, w, h);
    // Speedometer + tachometer + temp/fuel dials
    const drawDial = (cx: number, cy: number, r: number, needleAng: number) => {
      ctx.fillStyle = '#1F242A';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6C747E';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = '#D8E0E8';
      ctx.lineWidth = 1.5;
      for (let i = 0; i <= 8; i++) {
        const a = Math.PI * 0.78 + (i / 8) * Math.PI * 1.44;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6));
        ctx.lineTo(cx + Math.cos(a) * (r - 1.5), cy + Math.sin(a) * (r - 1.5));
        ctx.stroke();
      }
      ctx.strokeStyle = '#FF5A2A';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(needleAng) * (r - 7), cy + Math.sin(needleAng) * (r - 7));
      ctx.stroke();
    };
    drawDial(92, 50, 32, Math.PI * 0.92);
    drawDial(168, 50, 32, Math.PI * 0.85);
    drawDial(36, 54, 18, Math.PI * 1.25);
    drawDial(222, 54, 18, Math.PI * 1.6);
  });
}

function getRearGlassDefrostTex(): THREE.CanvasTexture | null {
  return makeCanvasTex('pride131_rear_defrost', 256, 128, (ctx, w, h) => {
    ctx.fillStyle = 'rgba(72, 102, 95, 0.42)';
    ctx.fillRect(0, 0, w, h);
    // Black ceramic frit border around rear glass
    ctx.strokeStyle = 'rgba(14, 17, 20, 0.92)';
    ctx.lineWidth = 10;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    // Thin horizontal rear defroster heating lines
    ctx.strokeStyle = 'rgba(130, 86, 56, 0.36)';
    ctx.lineWidth = 1.3;
    for (let y = 20; y < h - 16; y += 9) {
      ctx.beginPath();
      ctx.moveTo(14, y);
      ctx.lineTo(w - 14, y);
      ctx.stroke();
    }
  });
}

// ---------------------------------------------------------------------------
// Lightweight Geometry Helpers (crisp automotive shaping, low triangle count)
// ---------------------------------------------------------------------------

/** Applies subtle realistic Pride 131 body plan-view taper & lower sill tuck-under in-place. */
function sculptPrideBody(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    let zScale = 1.0;

    // Subtle nose taper forward of front axle (matches image-11 3/4 view)
    if (x > 1.25) {
      const t = Math.min(1, (x - 1.25) / 0.65);
      zScale *= 1 - t * t * 0.055;
    }
    // Subtle rear tail taper behind rear axle (matches image-9 3/4 view)
    if (x < -1.35) {
      const t = Math.min(1, (-1.35 - x) / 0.55);
      zScale *= 1 - t * t * 0.038;
    }
    // Slight inward rocker-sill tuck near bottom edge
    if (y < 0.38) {
      const t = Math.min(1, (0.38 - y) / 0.16);
      zScale *= 1 - t * 0.028;
    }
    // Gentle inward shoulder crown approaching beltline
    if (y > 0.72) {
      const t = Math.min(1, (y - 0.72) / 0.18);
      zScale *= 1 - t * 0.024;
    }
    z *= zScale;
    pos.setZ(i, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Builds a smooth extruded section centered along Z with real wheel-arch cutouts. */
function makeExtrudedCentered(
  shape: THREE.Shape,
  depthZ: number,
  bevel = 0.022,
  curveSegments = 10,
): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: depthZ,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.75,
    bevelSegments: bevel > 0 ? 1 : 0,
    curveSegments,
  });
  geo.translate(0, 0, -depthZ / 2);
  return sculptPrideBody(geo);
}

/** Builds a sleek, curved low-poly quad mesh between 4 corner points (outward normals + UVs). */
function makeQuadMesh(
  pBL: [number, number, number],
  pBR: [number, number, number],
  pTR: [number, number, number],
  pTL: [number, number, number],
  mat: THREE.Material,
  bowOut: [number, number, number] = [0, 0, 0],
): THREE.Mesh {
  const cols = 4;
  const rows = 2;
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const bx = (1 - u) * pBL[0] + u * pBR[0];
      const by = (1 - u) * pBL[1] + u * pBR[1];
      const bz = (1 - u) * pBL[2] + u * pBR[2];
      const tx = (1 - u) * pTL[0] + u * pTR[0];
      const ty = (1 - u) * pTL[1] + u * pTR[1];
      const tz = (1 - u) * pTL[2] + u * pTR[2];
      const crown = Math.sin(u * Math.PI) * (0.45 + 0.55 * Math.sin(v * Math.PI));
      verts.push(
        (1 - v) * bx + v * tx + bowOut[0] * crown,
        (1 - v) * by + v * ty + bowOut[1] * crown,
        (1 - v) * bz + v * tz + bowOut[2] * crown,
      );
      uvs.push(u, v);
    }
  }
  const stride = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const d = (r + 1) * stride + c;
      const e = d + 1;
      indices.push(a, b, e, a, e, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, mat);
}

/** Orients a slim rectangular pillar/bar cleanly from point A to point B. */
function makePillarBetween(
  a: THREE.Vector3,
  b: THREE.Vector3,
  widthX: number,
  thickZ: number,
  mat: THREE.Material,
  castShadow = false,
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(widthX, len, thickZ), mat);
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  return mesh;
}

/** Builds a realistic gently domed Pride 131 roof shell flush with A/B/C pillar headers. */
function makeRoofGeometry(): THREE.BufferGeometry {
  const segX = 6;
  const segZ = 6;
  const xBack = -0.725;
  const xFront = 0.455;
  const halfZ = 0.628;
  const thickness = 0.044;

  const sampleY = (u: number, v: number) => {
    // u: 0 = rear (-0.725), 1 = front (+0.455); v: -1..1 across width
    const crownX = Math.sin(u * Math.PI) * 0.032;
    const frontDrop = u > 0.74 ? -Math.pow((u - 0.74) / 0.26, 2) * 0.016 : 0;
    const rearDrop = u < 0.24 ? -Math.pow((0.24 - u) / 0.24, 2) * 0.014 : 0;
    const crownZ = (1 - v * v) * 0.022;
    return 1.412 + crownX + frontDrop + rearDrop + crownZ;
  };
  const sampleHalfZ = (u: number) => {
    // Gentle header taper staying flush over A & C pillar tops (±0.614 at ends, ±0.628 mid)
    const taper = Math.pow(u - 0.5, 2) * 0.056;
    return halfZ - taper;
  };

  const verts: number[] = [];
  const indices: number[] = [];
  const stride = segZ + 1;
  const layerVerts = (segX + 1) * stride;

  // Top layer (0) & bottom headliner layer (1)
  for (let layer = 0; layer < 2; layer++) {
    const dy = layer === 0 ? 0 : -thickness;
    const zInset = layer === 0 ? 0 : 0.014;
    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX;
      const x = xBack + (xFront - xBack) * u;
      const hz = sampleHalfZ(u) - zInset;
      for (let iz = 0; iz <= segZ; iz++) {
        const v = (iz / segZ) * 2 - 1;
        verts.push(x, sampleY(u, v) + dy, v * hz);
      }
    }
  }

  for (let ix = 0; ix < segX; ix++) {
    for (let iz = 0; iz < segZ; iz++) {
      const a = ix * stride + iz;
      const b = a + 1;
      const c = (ix + 1) * stride + iz;
      const d = c + 1;
      // Top (+Y)
      indices.push(a, b, d, a, d, c);
      // Bottom (-Y)
      const ba = layerVerts + a;
      const bb = layerVerts + b;
      const bc = layerVerts + c;
      const bd = layerVerts + d;
      indices.push(ba, bd, bb, ba, bc, bd);
    }
  }

  // Stitch perimeter edges cleanly
  for (let ix = 0; ix < segX; ix++) {
    // Left side (iz = 0)
    const t0 = ix * stride;
    const t1 = (ix + 1) * stride;
    indices.push(t0, t1, layerVerts + t1, t0, layerVerts + t1, layerVerts + t0);
    // Right side (iz = segZ)
    const r0 = ix * stride + segZ;
    const r1 = (ix + 1) * stride + segZ;
    indices.push(r0, layerVerts + r1, r1, r0, layerVerts + r0, layerVerts + r1);
  }
  for (let iz = 0; iz < segZ; iz++) {
    // Rear edge (ix = 0)
    const t0 = iz;
    const t1 = iz + 1;
    indices.push(t0, layerVerts + t1, t1, t0, layerVerts + t0, layerVerts + t1);
    // Front edge (ix = segX)
    const f0 = segX * stride + iz;
    const f1 = f0 + 1;
    indices.push(f0, f1, layerVerts + f1, f0, layerVerts + f1, layerVerts + f0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Builds a wrap-around U-shaped unpainted matte black bumper (front or rear) with crisp bevels. */
function makeWrapBumper(
  isFront: boolean,
  mat: THREE.Material,
  darkRecessMat: THREE.Material,
  castShadow: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const s = isFront ? 1 : -1;
  const outerX = s * 1.975;
  const innerX = s * 1.815;
  const armEndX = isFront ? 1.505 : -1.485;
  const midW = 1.56;
  const bumperH = isFront ? 0.245 : 0.255;
  const centerY = isFront ? 0.345 : 0.365;

  // Main bumper face bar (1-segment rounded box keeps crisp chamfer with 108 tris instead of 300)
  const face = new THREE.Mesh(
    new RoundedBoxGeometry(Math.abs(outerX - innerX), bumperH, midW, 1, 0.034),
    mat,
  );
  face.position.set((outerX + innerX) * 0.5, centerY, 0);
  face.castShadow = castShadow;
  face.receiveShadow = true;
  g.add(face);

  // Subtle horizontal step-shelf & twin molded rub ribs across bumper face (matches image-9 & image-11)
  const ribTop = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.03, midW - 0.04), mat);
  ribTop.position.set(outerX - s * 0.01, centerY + bumperH * 0.25, 0);
  const ribMid = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.022, midW - 0.06), darkRecessMat);
  ribMid.position.set(outerX - s * 0.012, centerY - 0.005, 0);
  g.add(ribTop, ribMid);

  if (isFront) {
    // Lower front radiator cooling air dam recess
    const lowerDam = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.082, 0.88), darkRecessMat);
    lowerDam.position.set(outerX - 0.022, centerY - 0.072, 0);
    // Side faux intake pockets
    for (const side of [-1, 1]) {
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.062, 0.2), darkRecessMat);
      pocket.position.set(outerX - 0.024, centerY - 0.072, side * 0.58);
      g.add(pocket);
    }
    g.add(lowerDam);
  } else {
    // Rear bumper subtle lower valance tuck
    const valance = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.055, midW - 0.14), darkRecessMat);
    valance.position.set(innerX - 0.04, centerY - bumperH * 0.42, 0);
    g.add(valance);
  }

  // Wrap-around left & right corner wings meeting the wheel-arch edges flush
  const armLen = Math.abs(innerX - armEndX) + 0.06;
  const armMidX = (innerX + armEndX) * 0.5 + s * 0.01;
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(armLen, bumperH * 0.93, 0.1), mat);
    wing.position.set(armMidX, centerY + 0.004, side * 0.744);
    wing.rotation.y = side * (isFront ? -0.055 : 0.045);
    wing.castShadow = castShadow;
    wing.receiveShadow = true;
    g.add(wing);

    // Smooth curved corner joint filler between bumper face & side wing
    const corner = new THREE.Mesh(
      new THREE.CylinderGeometry(0.062, 0.058, bumperH * 0.93, 8),
      mat,
    );
    corner.position.set(outerX - s * 0.066, centerY, side * (midW * 0.5 - 0.044));
    g.add(corner);
  }

  return g;
}

/** Merges static sibling/nested meshes inside a container sharing the exact same Material to minimize draw calls. */
function batchStaticMeshesByMaterial(root: THREE.Group, skip: Set<THREE.Object3D>): void {
  root.updateMatrixWorld(true);
  const invRoot = root.matrixWorld.clone().invert();
  const buckets = new Map<
    string,
    { mat: THREE.Material; cast: boolean; receive: boolean; geos: THREE.BufferGeometry[] }
  >();
  const toRemove: THREE.Mesh[] = [];

  const walk = (node: THREE.Object3D) => {
    if (skip.has(node)) return;
    if ((node as THREE.Mesh).isMesh) {
      const m = node as THREE.Mesh;
      if (Array.isArray(m.material) || !m.geometry) return;
      const mat = m.material;
      // Preserve single textured planes (badges/plates/cluster) individually or group by exact material uuid
      const key = `${mat.uuid}|${m.castShadow ? 1 : 0}|${m.receiveShadow ? 1 : 0}`;
      const relMat = new THREE.Matrix4().multiplyMatrices(invRoot, m.matrixWorld);
      const src = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      src.applyMatrix4(relMat);
      if (!src.attributes.normal) src.computeVertexNormals();
      // Normalize attributes so mergeGeometries never fails when mixing meshes with/without uv
      const keepUv = Boolean((mat as THREE.MeshStandardMaterial).map);
      for (const attr of Object.keys(src.attributes)) {
        if (attr !== 'position' && attr !== 'normal' && !(keepUv && attr === 'uv')) {
          src.deleteAttribute(attr);
        }
      }
      if (keepUv && !src.attributes.uv) {
        src.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(src.attributes.position.count * 2), 2));
      }
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { mat, cast: m.castShadow, receive: m.receiveShadow, geos: [] };
        buckets.set(key, bucket);
      }
      bucket.geos.push(src);
      toRemove.push(m);
      return;
    }
    for (const ch of node.children) walk(ch);
  };
  walk(root);

  for (const [_, b] of buckets) {
    if (b.geos.length < 2) {
      for (const g of b.geos) g.dispose();
      continue;
    }
    const merged = mergeGeometries(b.geos, false);
    for (const g of b.geos) g.dispose();
    if (!merged) continue;
    const batchMesh = new THREE.Mesh(merged, b.mat);
    batchMesh.castShadow = b.cast;
    batchMesh.receiveShadow = b.receive;
    root.add(batchMesh);
    // Mark source meshes of this bucket for removal
    for (const m of toRemove) {
      if (m.material === b.mat && m.castShadow === b.cast && m.receiveShadow === b.receive && m.parent) {
        m.parent.remove(m);
        m.geometry.dispose();
      }
    }
  }
  // Remove empty helper sub-groups left behind after merging
  for (let i = root.children.length - 1; i >= 0; i--) {
    const ch = root.children[i];
    if (!skip.has(ch) && !(ch as THREE.Mesh).isMesh && ch.children.length === 0) {
      root.remove(ch);
    }
  }
}

// ---------------------------------------------------------------------------
// Main Builder: Authentic Lightweight Saipa Pride 131 SE
// Coordinate system: +X = front, +Y = up, -Z = left (driver side), +Z = right
// ---------------------------------------------------------------------------
export function buildPride131Model(opts: Pride131BuildOptions): Pride131BuildResult {
  const L = Math.max(3.1, opts.lengthM);
  const W = Math.max(1.38, opts.widthM);
  const sx = L / 3.95;
  const sz = W / 1.61;
  const ghost = Boolean(opts.ghost);
  const mood: LightingMood = opts.mood ?? 'day';
  const paintHex = opts.paintHex ?? opts.color ?? '#F4F6F9';
  const trimHex = opts.trimHex ?? opts.accent ?? '#24282E';

  const makeMat = (
    params: THREE.MeshStandardMaterialParameters,
  ): THREE.MeshStandardMaterial => {
    const clean: THREE.MeshStandardMaterialParameters = { ...params };
    if (clean.map === undefined) delete clean.map;
    if (ghost) {
      clean.transparent = true;
      clean.opacity = 0.54;
    }
    return new THREE.MeshStandardMaterial(clean);
  };

  // Crisp glossy automotive clearcoat-like white paint
  const paintMat = ghost
    ? makeMat({ color: paintHex, roughness: 0.25, metalness: 0.12 })
    : new THREE.MeshPhysicalMaterial({
        color: paintHex,
        roughness: 0.24,
        metalness: 0.08,
        clearcoat: 0.72,
        clearcoatRoughness: 0.16,
      });

  // Unpainted textured matte dark charcoal polypropylene plastic (bumpers, mirrors, handles, strips)
  const bumperMat = makeMat({ color: trimHex, roughness: 0.74, metalness: 0.06 });
  const blackTrimMat = makeMat({ color: '#1A1D22', roughness: 0.78, metalness: 0.05 });
  const darkRecessMat = makeMat({ color: '#101215', roughness: 0.92, metalness: 0.04 });
  const seamMat = new THREE.MeshBasicMaterial({
    color: '#2B3038',
    transparent: true,
    opacity: ghost ? 0.35 : 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const chromeMat = makeMat({ color: '#DFE5EB', roughness: 0.16, metalness: 0.92 });
  const exhaustMat = makeMat({ color: '#7D848C', roughness: 0.38, metalness: 0.78 });
  const sideAmberMat = makeMat({
    color: '#E8731A',
    emissive: '#B84500',
    emissiveIntensity: mood === 'night' ? 0.45 : 0.12,
    roughness: 0.22,
    metalness: 0.08,
  });

  // Interior materials matching image-10 & image-11 (grey-black dash + light beige-cream seats!)
  const dashMat = makeMat({ color: '#2F343B', roughness: 0.84, metalness: 0.04 });
  const carpetMat = makeMat({ color: '#22252A', roughness: 0.95, metalness: 0.0 });
  const seatBeigeMat = makeMat({ color: '#C8BFA8', roughness: 0.88, metalness: 0.02 });
  const seatSideMat = makeMat({ color: '#8F8776', roughness: 0.9, metalness: 0.02 });
  const headlinerMat = makeMat({ color: '#D8D3C6', roughness: 0.92, metalness: 0.0 });

  // Authentic light factory green-tinted automotive glass (lightweight MeshStandardMaterial)
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#5F847A',
    transparent: true,
    opacity: ghost ? 0.24 : 0.38,
    roughness: 0.08,
    metalness: 0.14,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const rearDefrostTex = !ghost ? getRearGlassDefrostTex() : null;
  const rearGlassMat = rearDefrostTex
    ? new THREE.MeshStandardMaterial({
        map: rearDefrostTex,
        transparent: true,
        opacity: 0.62,
        roughness: 0.09,
        metalness: 0.12,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    : glassMat;

  // Per-car dynamic emissive tail/brake & reverse light materials
  const tailRedTex = !ghost ? getTailRedLensTex() : null;
  const brakeLightMat = makeMat({
    color: tailRedTex ? '#FFFFFF' : '#C4161D',
    map: tailRedTex ?? undefined,
    emissive: '#FF1B1B',
    emissiveIntensity: ghost ? 0.08 : mood === 'night' ? 0.65 : 0.26,
    roughness: 0.16,
    metalness: 0.08,
  });

  const tailRevTex = !ghost ? getTailReverseLensTex() : null;
  const reverseLightMat = makeMat({
    color: tailRevTex ? '#FFFFFF' : '#E5E8EC',
    map: tailRevTex ?? undefined,
    emissive: '#FFFFFF',
    emissiveIntensity: 0,
    roughness: 0.18,
    metalness: 0.05,
  });

  const tailAmberMat = makeMat({
    color: '#C82D1F',
    emissive: '#D84315',
    emissiveIntensity: ghost ? 0.05 : mood === 'night' ? 0.25 : 0.08,
    roughness: 0.18,
    metalness: 0.08,
  });

  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  bodyGroup.scale.set(sx, 1, sz);
  group.add(bodyGroup);

  const cast = opts.castShadow ?? !ghost;
  const frontAxleX = 1.18;
  const rearAxleX = -1.16;
  const wheelR = 0.278;
  const archR = 0.324;
  const bodyZ = 1.535; // + bevels = ~1.58–1.60m exact width

  // =========================================================================
  // 1. UNDERBODY CHASSIS FLOOR PAN, WHEEL-WELL LINERS & ROCKER SILLS
  // =========================================================================
  const floorPan = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.09, 1.48), carpetMat);
  floorPan.position.set(0.01, 0.255, 0);
  floorPan.receiveShadow = true;
  bodyGroup.add(floorPan);

  const chassisRail = new THREE.Mesh(new THREE.BoxGeometry(3.46, 0.075, 1.12), darkRecessMat);
  chassisRail.position.set(0.0, 0.215, 0);
  bodyGroup.add(chassisRail);

  // Dark inner wheel-well housings (upper half-cylinders + half-disks so nothing drops below y=0!)
  const linerGeo = new THREE.CylinderGeometry(archR - 0.008, archR - 0.008, 0.34, 10, 1, false, 0, Math.PI);
  linerGeo.rotateX(Math.PI / 2);
  linerGeo.rotateZ(Math.PI / 2);
  const backDiskGeo = new THREE.CircleGeometry(archR - 0.01, 10, 0, Math.PI);
  for (const ax of [frontAxleX, rearAxleX]) {
    for (const side of [-1, 1]) {
      const liner = new THREE.Mesh(linerGeo, darkRecessMat);
      liner.position.set(ax, wheelR + 0.002, side * 0.61);
      bodyGroup.add(liner);
      // Upper half-circle inner backing plate facing outward behind each wheel (sits strictly y >= wheelR)
      const backDisk = new THREE.Mesh(backDiskGeo, darkRecessMat);
      backDisk.rotation.y = side > 0 ? 0 : Math.PI;
      backDisk.position.set(ax, wheelR + 0.002, side * 0.44);
      bodyGroup.add(backDisk);
    }
  }

  // Painted + dark lower rocker sills between wheel arches
  for (const side of [-1, 1]) {
    const sill = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.068, 0.085), blackTrimMat);
    sill.position.set(0.01, 0.222, side * 0.728);
    bodyGroup.add(sill);
  }

  // Short black rear mudflaps behind rear wheels (visible in image-11)
  for (const side of [-1, 1]) {
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.13, 0.175), blackTrimMat);
    flap.position.set(rearAxleX - archR - 0.025, 0.185, side * 0.695);
    flap.rotation.z = 0.16;
    bodyGroup.add(flap);
  }

  // =========================================================================
  // 2. LOWER THREE-BOX BODY SHELL (Real circular wheel-arch cutouts + hollow cabin!)
  // =========================================================================

  // 2a. Front engine bay / fenders + sloping Pride 131 hood (x: 0.84 -> 1.86)
  const frontShape = new THREE.Shape();
  frontShape.moveTo(0.84, 0.255);
  frontShape.lineTo(frontAxleX - archR, 0.255);
  // Real circular front wheel arch cutout
  frontShape.absarc(frontAxleX, wheelR, archR, Math.PI, 0, true);
  frontShape.lineTo(1.835, 0.285);
  frontShape.lineTo(1.86, 0.49);
  // Slight nose slope up to headlight/hood edge
  frontShape.lineTo(1.835, 0.675);
  frontShape.quadraticCurveTo(1.81, 0.708, 1.74, 0.722);
  // Signature gentle Pride 131 sloping hood up to windshield cowl (matches image-7!)
  frontShape.lineTo(0.92, 0.875);
  frontShape.lineTo(0.84, 0.878);
  frontShape.closePath();

  const frontBody = new THREE.Mesh(makeExtrudedCentered(frontShape, bodyZ, 0.022, 12), paintMat);
  frontBody.castShadow = cast;
  frontBody.receiveShadow = true;
  bodyGroup.add(frontBody);

  // Subtle raised hood center crown panel + crisp hood shut lines (matches image-11)
  const hoodCrown = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.02, 1.18), paintMat);
  hoodCrown.position.set(1.365, 0.804, 0);
  hoodCrown.rotation.z = -0.178;
  hoodCrown.receiveShadow = true;
  bodyGroup.add(hoodCrown);

  for (const side of [-1, 1]) {
    // Hood side shut line
    const hoodSeam = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.008, 0.007), seamMat);
    hoodSeam.position.set(1.365, 0.809, side * 0.605);
    hoodSeam.rotation.z = -0.178;
    bodyGroup.add(hoodSeam);
    // Tiny black windshield washer nozzle on hood (matches image-11)
    const nozzle = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.012, 0.014), blackTrimMat);
    nozzle.position.set(1.06, 0.862, side * 0.26);
    bodyGroup.add(nozzle);
  }

  // Black plastic windshield cowl intake grille at base of windshield
  const cowlVent = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.022, 1.28), blackTrimMat);
  cowlVent.position.set(0.915, 0.876, 0);
  cowlVent.rotation.z = -0.16;
  bodyGroup.add(cowlVent);

  // 2b. Hollow cabin side door panels (left & right doors: x = -0.85 -> +0.86)
  // Keeping interior hollow ensures seats, beige headrests, steering wheel & driver are visible!
  const doorShape = new THREE.Shape();
  doorShape.moveTo(-0.85, 0.255);
  doorShape.lineTo(0.86, 0.255);
  doorShape.lineTo(0.86, 0.878);
  doorShape.lineTo(-0.85, 0.89);
  doorShape.closePath();

  const doorThick = 0.088;
  for (const side of [-1, 1]) {
    const doorGeo = new THREE.ExtrudeGeometry(doorShape, {
      depth: doorThick,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.014,
      bevelSegments: 1,
    });
    doorGeo.translate(0, 0, side > 0 ? bodyZ / 2 - doorThick : -bodyZ / 2);
    sculptPrideBody(doorGeo);
    const doorMesh = new THREE.Mesh(doorGeo, paintMat);
    doorMesh.castShadow = cast;
    doorMesh.receiveShadow = true;
    bodyGroup.add(doorMesh);

    // Interior door trim card (dark grey inside facing cabin)
    const innerCard = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.56, 0.022), dashMat);
    innerCard.position.set(0.0, 0.57, side * (bodyZ / 2 - doorThick - 0.008));
    bodyGroup.add(innerCard);
  }

  // 2c. Rear quarter fenders & classic boxy Pride 131 SE trunk (x: -1.855 -> -0.83)
  const rearShape = new THREE.Shape();
  rearShape.moveTo(-1.845, 0.295);
  rearShape.lineTo(rearAxleX - archR, 0.265);
  // Real circular rear wheel arch cutout
  rearShape.absarc(rearAxleX, wheelR, archR, Math.PI, 0, true);
  rearShape.lineTo(-0.83, 0.255);
  rearShape.lineTo(-0.83, 0.89);
  rearShape.lineTo(-1.08, 0.888);
  // Gentle rear trunk deck slope (matches image-7 & image-9)
  rearShape.lineTo(-1.75, 0.848);
  rearShape.quadraticCurveTo(-1.825, 0.84, -1.845, 0.785);
  rearShape.lineTo(-1.858, 0.48);
  rearShape.closePath();

  const rearBody = new THREE.Mesh(makeExtrudedCentered(rearShape, bodyZ, 0.022, 12), paintMat);
  rearBody.castShadow = cast;
  rearBody.receiveShadow = true;
  bodyGroup.add(rearBody);

  // Subtle raised trunk lid outline & shut seams (exact cut lines matching image-8/9/10!)
  const trunkTopSeamL = new THREE.Mesh(new THREE.BoxGeometry(0.69, 0.008, 0.008), seamMat);
  trunkTopSeamL.position.set(-1.45, 0.886, -0.575);
  trunkTopSeamL.rotation.z = 0.056;
  const trunkTopSeamR = trunkTopSeamL.clone();
  trunkTopSeamR.position.z = 0.575;
  bodyGroup.add(trunkTopSeamL, trunkTopSeamR);

  // Vertical trunk lid shut lines dropping cleanly between rear fender & license plate recess
  for (const side of [-1, 1]) {
    const vUpper = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.14, 0.008), seamMat);
    vUpper.position.set(-1.868, 0.76, side * 0.575);
    const vInner = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.2, 0.008), seamMat);
    vInner.position.set(-1.874, 0.57, side * 0.445);
    bodyGroup.add(vUpper, vInner);
  }
  // Horizontal bottom trunk lid shut line above rear bumper
  const hTrunk = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, 0.9), seamMat);
  hTrunk.position.set(-1.875, 0.495, 0);
  bodyGroup.add(hTrunk);

  // Subtle wheel-arch lip eyebrows (flushed painted ridge around all 4 wheel wells)
  const archLipGeo = new THREE.TorusGeometry(archR + 0.004, 0.014, 4, 12, Math.PI);
  for (const ax of [frontAxleX, rearAxleX]) {
    for (const side of [-1, 1]) {
      const lip = new THREE.Mesh(archLipGeo, paintMat);
      lip.position.set(ax, wheelR, side * 0.785);
      bodyGroup.add(lip);
    }
  }

  // Subtle light-grey character crease material (never sticks out beyond sloping front fender!)
  const creaseMat = makeMat({ color: '#CBD1D9', roughness: 0.42, metalness: 0.06 });

  // =========================================================================
  // 3. SIDE DOORS DETAILING: RUB STRIPS, HANDLES, MIRRORS, INDICATORS, FUEL DOOR
  // =========================================================================
  for (const side of [-1, 1]) {
    const zOut = side * 0.793;

    // Continuous matte-black side protective molding strip (signature Pride 131 line at y=0.45m)
    const stripMid = new THREE.Mesh(new THREE.BoxGeometry(1.70, 0.036, 0.022), blackTrimMat);
    stripMid.position.set(0.01, 0.45, zOut);
    const stripFront = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.036, 0.018), blackTrimMat);
    stripFront.position.set(0.825, 0.45, zOut);
    bodyGroup.add(stripMid, stripFront);

    // Subtle horizontal body shoulder crease spanning doors & rear quarter ONLY (stops flush before sloping front fender)
    const bodyCrease = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.007, 0.005), creaseMat);
    bodyCrease.position.set(-0.46, 0.778, zOut - side * 0.008);
    bodyGroup.add(bodyCrease);

    // Crisp vertical door panel shut lines (front door front edge, B-pillar split, rear door back edge)
    const seamFront = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.59, 0.007), seamMat);
    seamFront.position.set(0.815, 0.565, zOut - side * 0.003);
    const seamB = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.6, 0.007), seamMat);
    seamB.position.set(-0.075, 0.57, zOut - side * 0.003);
    const seamRear = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.34, 0.007), seamMat);
    seamRear.position.set(-0.855, 0.705, zOut - side * 0.003);
    bodyGroup.add(seamFront, seamB, seamRear);

    // Front & rear matte-black flush lift-up door handles (matches image-7 & image-10)
    for (const hx of [0.065, -0.71]) {
      const recess = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.042, 0.01), darkRecessMat);
      recess.position.set(hx, 0.772, zOut - side * 0.003);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.032, 0.022), blackTrimMat);
      handle.position.set(hx, 0.774, zOut + side * 0.005);
      bodyGroup.add(recess, handle);
    }
    // Tiny chrome key cylinder right behind front door handle (visible in image-7!)
    const lockCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.012, 6), chromeMat);
    lockCyl.rotation.x = Math.PI / 2;
    lockCyl.position.set(-0.02, 0.774, zOut + side * 0.002);
    bodyGroup.add(lockCyl);

    // Rectangular amber side-repeater indicator on front fender (matches image-7 & image-11)
    const repeater = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.024, 0.014), sideAmberMat);
    repeater.position.set(1.01, 0.625, zOut - side * 0.003);
    bodyGroup.add(repeater);

    // Matte-black rectangular wing mirror on triangular front door sail mount
    const sail = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.11, 0.028), blackTrimMat);
    sail.position.set(0.71, 0.935, side * 0.755);
    sail.rotation.x = side * -0.24;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.034, 0.06), blackTrimMat);
    arm.position.set(0.675, 0.945, side * 0.79);
    const housing = new THREE.Mesh(
      new RoundedBoxGeometry(0.105, 0.094, 0.142, 1, 0.018),
      blackTrimMat,
    );
    housing.position.set(0.64, 0.952, side * 0.872);
    housing.rotation.y = side * 0.12;
    housing.castShadow = cast;
    const mirrorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.074), chromeMat);
    mirrorGlass.rotation.y = -Math.PI / 2;
    mirrorGlass.position.set(0.585, 0.952, side * 0.874);
    bodyGroup.add(sail, arm, housing, mirrorGlass);
  }

  // Square white fuel-filler flap on LEFT (-Z) rear quarter panel (exact match to image-7 & image-10!)
  const fuelBorder = new THREE.Mesh(new THREE.BoxGeometry(0.148, 0.138, 0.006), seamMat);
  fuelBorder.position.set(-1.47, 0.675, -0.785);
  const fuelFlap = new THREE.Mesh(new THREE.BoxGeometry(0.136, 0.126, 0.01), paintMat);
  fuelFlap.position.set(-1.47, 0.675, -0.787);
  bodyGroup.add(fuelBorder, fuelFlap);

  // =========================================================================
  // 4. GREENHOUSE CABIN WITH REAL INWARD TUMBLEHOME, PILLARS, C-PILLAR VENT & GLASS
  // =========================================================================

  // Curved domed roof panel
  const roofMesh = new THREE.Mesh(makeRoofGeometry(), paintMat);
  roofMesh.castShadow = cast;
  roofMesh.receiveShadow = true;
  bodyGroup.add(roofMesh);

  // Interior soft beige headliner for first-person driving view
  const headliner = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 1.14), headlinerMat);
  headliner.rotation.x = Math.PI / 2;
  headliner.position.set(-0.13, 1.385, 0);
  bodyGroup.add(headliner);

  // Dual narrow black roof drip-rail strips (visible in image-9/10)
  for (const side of [-1, 1]) {
    const drip = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.014, 0.022), blackTrimMat);
    drip.position.set(-0.13, 1.425, side * 0.56);
    bodyGroup.add(drip);
  }

  // Short black roof-front center radio antenna (compact OEM stub matching image-11!)
  const antBase = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.018, 0.024), blackTrimMat);
  antBase.position.set(0.32, 1.434, 0);
  const antMast = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.0055, 0.21, 5), blackTrimMat);
  antMast.position.set(0.24, 1.502, 0);
  antMast.rotation.z = 0.88;
  bodyGroup.add(antBase, antMast);

  // Key greenhouse corner coordinates (true inward tumblehome flush into domed roof: belt ±0.755 -> roof ±0.59!)
  const zBeltF = 0.755;
  const zBeltM = 0.762;
  const zBeltR = 0.745;
  const zRoofF = 0.588;
  const zRoofM = 0.602;
  const zRoofR = 0.582;

  const ventMat = makeMat({ color: '#191C21', roughness: 0.74, side: THREE.DoubleSide });

  for (const side of [-1, 1]) {
    const aBot = new THREE.Vector3(0.875, 0.872, side * zBeltF);
    const aTop = new THREE.Vector3(0.425, 1.402, side * zRoofF);
    const bBot = new THREE.Vector3(-0.075, 0.882, side * zBeltM);
    const bTop = new THREE.Vector3(-0.065, 1.418, side * zRoofM);
    const qDivBot = new THREE.Vector3(-0.625, 0.884, side * (zBeltR + 0.008));
    const qDivTop = new THREE.Vector3(-0.505, 1.408, side * (zRoofR + 0.008));
    const cFrontBot = new THREE.Vector3(-0.84, 0.885, side * (zBeltR - 0.008));
    const cFrontTop = new THREE.Vector3(-0.585, 1.392, side * (zRoofR - 0.008));
    const cRearBot = new THREE.Vector3(-1.065, 0.886, side * (zBeltR - 0.014));
    const cRearTop = new THREE.Vector3(-0.695, 1.388, side * (zRoofR - 0.01));

    // A-pillar (painted white outer + black rubber inner trim)
    bodyGroup.add(makePillarBetween(aBot, aTop, 0.066, 0.056, paintMat, cast));
    bodyGroup.add(
      makePillarBetween(
        aBot.clone().add(new THREE.Vector3(0.025, 0, -side * 0.008)),
        aTop.clone().add(new THREE.Vector3(0.022, 0, -side * 0.006)),
        0.022,
        0.032,
        blackTrimMat,
      ),
    );

    // B-pillar (classic matte-black vertical door-frame pillar — matches image-7!)
    bodyGroup.add(makePillarBetween(bBot, bTop, 0.088, 0.052, blackTrimMat, cast));
    // Thin white seam strip down the center of B-pillar between front & rear door frames
    bodyGroup.add(
      makePillarBetween(
        bBot.clone().add(new THREE.Vector3(0, 0, side * 0.024)),
        bTop.clone().add(new THREE.Vector3(0, 0, side * 0.024)),
        0.01,
        0.01,
        paintMat,
      ),
    );

    // Slim black rear-door vertical quarter-glass divider bar
    bodyGroup.add(makePillarBetween(qDivBot, qDivTop, 0.024, 0.036, blackTrimMat));

    // Wide solid white C-pillar (built as crisp slanted sail panel with thickness!)
    const cOuter = makeQuadMesh(
      [cRearBot.x, cRearBot.y, cRearBot.z],
      [cFrontBot.x, cFrontBot.y, cFrontBot.z],
      [cFrontTop.x, cFrontTop.y, cFrontTop.z],
      [cRearTop.x, cRearTop.y, cRearTop.z],
      paintMat,
      [0, 0, side * 0.01],
    );
    if (side < 0) {
      // Flip winding on left side so normals point outward (-Z)
      const idx = cOuter.geometry.index!;
      for (let i = 0; i < idx.count; i += 3) {
        const tmp = idx.getX(i + 1);
        idx.setX(i + 1, idx.getX(i + 2));
        idx.setX(i + 2, tmp);
      }
      cOuter.geometry.computeVertexNormals();
    }
    cOuter.castShadow = cast;
    cOuter.receiveShadow = true;
    bodyGroup.add(cOuter);

    // Solid white C-pillar edge struts tucked flush beneath roof header
    bodyGroup.add(makePillarBetween(cRearBot, cRearTop, 0.054, 0.044, paintMat, cast));
    bodyGroup.add(makePillarBetween(cFrontBot, cFrontTop, 0.044, 0.036, paintMat, cast));
    // Inner dark backing on C-pillar so it looks solid from inside cabin
    const cInner = makePillarBetween(
      new THREE.Vector3(-0.93, 0.89, side * (zBeltR - 0.032)),
      new THREE.Vector3(-0.63, 1.385, side * (zRoofR - 0.028)),
      0.16,
      0.028,
      dashMat,
    );
    bodyGroup.add(cInner);

    // Signature triangular BLACK C-pillar extractor vent louver proud of cOuter (exact match to image-7!)
    const ventTri = makeQuadMesh(
      [-0.905, 0.908, side * (zBeltR + 0.016)],
      [-0.785, 0.908, side * (zBeltR + 0.017)],
      [-0.588, 1.362, side * (zRoofR + 0.015)],
      [-0.642, 1.362, side * (zRoofR + 0.014)],
      ventMat,
      [0, 0, side * 0.012],
    );
    bodyGroup.add(ventTri);

    // Bottom horizontal black window belt weatherstrip
    const beltStrip = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.022, 0.026), blackTrimMat);
    beltStrip.position.set(0.01, 0.888, side * 0.764);
    bodyGroup.add(beltStrip);

    // Top door-frame black/white arch rail along roof side
    bodyGroup.add(makePillarBetween(aTop, bTop, 0.032, 0.036, paintMat));
    bodyGroup.add(makePillarBetween(bTop, cFrontTop, 0.032, 0.036, paintMat));

    // Side window glass panes (front door + rear door + triangular quarter glass)
    const frontWin = makeQuadMesh(
      [-0.04, 0.89, side * (zBeltM - 0.01)],
      [0.84, 0.885, side * (zBeltF - 0.01)],
      [0.41, 1.395, side * (zRoofF - 0.008)],
      [-0.04, 1.405, side * (zRoofM - 0.008)],
      glassMat,
      [0, 0, side * 0.008],
    );
    const rearWin = makeQuadMesh(
      [-0.77, 0.892, side * (zBeltR - 0.008)],
      [-0.105, 0.89, side * (zBeltM - 0.01)],
      [-0.095, 1.405, side * (zRoofM - 0.008)],
      [-0.57, 1.395, side * (zRoofR - 0.008)],
      glassMat,
      [0, 0, side * 0.008],
    );
    bodyGroup.add(frontWin, rearWin);
  }

  // Front windshield glass (with gentle automotive curvature + black surround seal)
  const windshield = makeQuadMesh(
    [0.895, 0.875, -zBeltF + 0.025],
    [0.895, 0.875, zBeltF - 0.025],
    [0.44, 1.41, zRoofF - 0.015],
    [0.44, 1.41, -zRoofF + 0.015],
    glassMat,
    [0.028, 0.014, 0],
  );
  bodyGroup.add(windshield);

  // Top & bottom windshield black rubber gasket strips
  const wsTopSeal = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.022, zRoofF * 2 - 0.01), blackTrimMat);
  wsTopSeal.position.set(0.445, 1.408, 0);
  bodyGroup.add(wsTopSeal);

  // Small blue/white technical inspection sticker on top passenger corner of windshield (image-11 detail!)
  if (!ghost) {
    const sticker = new THREE.Mesh(
      new THREE.PlaneGeometry(0.068, 0.056),
      new THREE.MeshBasicMaterial({ color: '#DDECF5', side: THREE.DoubleSide }),
    );
    sticker.position.set(0.515, 1.325, 0.445);
    sticker.rotation.y = Math.PI / 2;
    sticker.rotation.x = 0.72;
    bodyGroup.add(sticker);
  }

  // Twin matte-black windshield wipers parked at base of front glass (matches image-11)
  for (const wz of [-0.26, 0.28]) {
    const pivot = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.018, 6), blackTrimMat);
    pivot.position.set(0.905, 0.884, wz);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.014, 0.46), blackTrimMat);
    blade.position.set(0.855, 0.935, wz - 0.16);
    blade.rotation.y = -0.11;
    blade.rotation.z = -0.78;
    bodyGroup.add(pivot, blade);
  }

  // Rear window glass (with subtle horizontal defroster lines & black frit border!)
  const rearGlass = makeQuadMesh(
    [-1.07, 0.888, zBeltR - 0.028],
    [-1.07, 0.888, -zBeltR + 0.028],
    [-0.70, 1.406, -zRoofR + 0.015],
    [-0.70, 1.406, zRoofR - 0.015],
    rearGlassMat,
    [-0.02, 0.01, 0],
  );
  bodyGroup.add(rearGlass);

  const rwTopSeal = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.022, zRoofR * 2), blackTrimMat);
  rwTopSeal.position.set(-0.705, 1.405, 0);
  const rwBotSeal = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.018, zBeltR * 2 - 0.04), blackTrimMat);
  rwBotSeal.position.set(-1.075, 0.888, 0);
  bodyGroup.add(rwTopSeal, rwBotSeal);

  // =========================================================================
  // 5. FRONT FASCIA: PRIDE 131 GRILLE, 3D SAIPA EMBLEM, CRYSTAL HEADLIGHTS, BUMPER & PLATE
  // =========================================================================
  const saipaRedMat = makeMat({ color: '#E04416', roughness: 0.28, metalness: 0.22 });
  const grilleGroup = new THREE.Group();
  grilleGroup.position.set(1.858, 0.598, 0);
  grilleGroup.rotation.z = 0.07;
  const grilleBase = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.172, 0.72), paintMat);
  grilleGroup.add(grilleBase);

  // Subtle top/bottom perimeter recess line
  const grilleTopRim = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.008, 0.72), darkRecessMat);
  grilleTopRim.position.set(0.018, 0.084, 0);
  const grilleBotRim = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.008, 0.72), darkRecessMat);
  grilleBotRim.position.set(0.018, -0.084, 0);
  grilleGroup.add(grilleTopRim, grilleBotRim);

  // Twin recessed black horizontal intake slots on each side of the central Saipa badge (real 3D depth, zero z-fighting)
  for (const side of [-1, 1]) {
    for (const sy of [0.026, -0.026]) {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.024, 0.235), darkRecessMat);
      slot.position.set(0.021, sy, side * 0.205);
      grilleGroup.add(slot);
    }
  }

  // Central chrome-bezeled orange-red Saipa oval emblem (sits cleanly proud of grille face)
  const emblemBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.014, 12), chromeMat);
  emblemBezel.rotation.z = Math.PI / 2;
  emblemBezel.scale.set(0.76, 1, 1.32);
  emblemBezel.position.set(0.022, 0.0, 0);
  const emblemCore = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.016, 12), saipaRedMat);
  emblemCore.rotation.z = Math.PI / 2;
  emblemCore.scale.set(0.74, 1, 1.3);
  emblemCore.position.set(0.024, 0.0, 0);
  grilleGroup.add(emblemBezel, emblemCore);

  const grilleTex = !ghost ? getFrontGrilleTex(paintHex) : null;
  if (grilleTex) {
    const grilleFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.71, 0.164),
      makeMat({ map: grilleTex, roughness: 0.34, metalness: 0.12 }),
    );
    grilleFace.rotation.y = Math.PI / 2;
    grilleFace.position.x = 0.0195;
    grilleGroup.add(grilleFace);
  }
  bodyGroup.add(grilleGroup);

  // Left (-Z) and Right (+Z) Pride 131 crystal headlights flush with hood & grille
  const hlEmissive = ghost ? 0.08 : mood === 'night' ? 1.55 : mood === 'sunset' ? 0.78 : 0.24;
  const hlWrapMat = makeMat({
    color: '#E6EBF0',
    emissive: '#FFBE66',
    emissiveIntensity: mood === 'night' ? 0.45 : 0.1,
    roughness: 0.14,
    metalness: 0.22,
  });
  const hlBowlMat = makeMat({
    color: '#DDE5EC',
    emissive: '#FFF4CC',
    emissiveIntensity: hlEmissive * 0.85,
    roughness: 0.12,
    metalness: 0.65,
  });
  const headlightMats: THREE.MeshStandardMaterial[] = [hlBowlMat];
  for (const side of [-1, 1]) {
    const isLeft = side < 0;
    const hlTex = !ghost ? getHeadlightTex(isLeft) : null;
    const hlFaceMat = makeMat({
      color: hlTex ? '#FFFFFF' : '#EBF0F5',
      map: hlTex ?? undefined,
      emissive: '#FFF4CC',
      emissiveIntensity: hlEmissive,
      roughness: 0.1,
      metalness: 0.26,
    });
    headlightMats.push(hlFaceMat);
    const hlGroup = new THREE.Group();
    hlGroup.position.set(1.842, 0.598, side * 0.542);
    hlGroup.rotation.order = 'YXZ';
    hlGroup.rotation.y = side * -0.075;
    hlGroup.rotation.z = 0.07;

    const hlHousing = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.168, 0.342), blackTrimMat);
    const hlLens = new THREE.Mesh(new THREE.PlaneGeometry(0.326, 0.152), hlFaceMat);
    hlLens.rotation.y = Math.PI / 2;
    hlLens.position.x = 0.034;
    hlGroup.add(hlHousing, hlLens);

    // Subtle crisp 3D inner reflector ring & corner amber reflector hint when canvas unavailable
    if (!hlTex) {
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.008, 12), hlBowlMat);
      bowl.rotation.z = Math.PI / 2;
      bowl.position.set(0.035, 0.0, -side * 0.038);
      const amberBulb = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.138, 0.078), sideAmberMat);
      amberBulb.position.set(0.033, 0.0, side * 0.118);
      hlGroup.add(bowl, amberBulb);
    }
    bodyGroup.add(hlGroup);

    // Subtle wrap-around corner indicator lens curving onto the front fender side
    const sideWrap = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.152, 0.024), hlWrapMat);
    sideWrap.position.set(1.78, 0.596, side * 0.73);
    sideWrap.rotation.y = side * -0.14;
    bodyGroup.add(sideWrap);
  }

  // Front matte-black wrap-around bumper
  bodyGroup.add(makeWrapBumper(true, bumperMat, darkRecessMat, cast));

  // Front Iranian license plate centered on front bumper (PlaneGeometry rotated +PI/2 so Persian digits never mirror!)
  const plateTex = !ghost ? getIranPlateTex() : null;
  const plateMat = plateTex
    ? makeMat({ map: plateTex, roughness: 0.36, metalness: 0.22 })
    : makeMat({ color: '#F3F5F8', roughness: 0.4 });
  const frontPlateBack = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.124, 0.54), blackTrimMat);
  frontPlateBack.position.set(1.981, 0.345, 0);
  const frontPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.112), plateMat);
  frontPlate.rotation.y = Math.PI / 2;
  frontPlate.position.set(1.99, 0.345, 0);
  bodyGroup.add(frontPlateBack, frontPlate);

  // =========================================================================
  // 6. REAR FASCIA: PRIDE 131 SE TAIL LAMPS, BLACK GARNISH, LOCK, BADGES, BUMPER & EXHAUST
  // =========================================================================

  // Black matte horizontal trunk garnish bar above rear plate (exact match to image-8/9/10)
  const trunkGarnish = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.05, 0.59), blackTrimMat);
  trunkGarnish.position.set(-1.874, 0.715, 0);
  bodyGroup.add(trunkGarnish);

  // Round chrome trunk key lock cylinder directly above garnish bar center (image-8 & image-10!)
  const trunkLock = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.019, 0.018, 8), chromeMat);
  trunkLock.rotation.z = Math.PI / 2;
  trunkLock.position.set(-1.872, 0.772, 0);
  const lockSlot = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.012, 0.004), darkRecessMat);
  lockSlot.position.set(-1.881, 0.772, 0);
  bodyGroup.add(trunkLock, lockSlot);

  // Rear Iranian license plate mounted inside recessed black holder (with blue EU-style IR band hint on fallback)
  const plateHolder = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.128, 0.542), blackTrimMat);
  plateHolder.position.set(-1.872, 0.618, 0);
  const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.112), plateMat);
  rearPlate.rotation.y = -Math.PI / 2;
  rearPlate.position.set(-1.881, 0.618, 0);
  bodyGroup.add(plateHolder, rearPlate);

  if (!plateTex) {
    const irBlueMat = makeMat({ color: '#1444A0', roughness: 0.4 });
    const fBlue = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.106, 0.068), irBlueMat);
    fBlue.position.set(1.991, 0.345, 0.222);
    const rBlue = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.106, 0.068), irBlueMat);
    rBlue.position.set(-1.882, 0.618, -0.222);
    bodyGroup.add(fBlue, rBlue);
  }

  // Crisp metallic chrome "SAIPA" (left) & "131 SE" (right) trunk badges (image-8/9/10!)
  if (!ghost) {
    const saipaTex = getTrunkBadgeTex('SAIPA');
    if (saipaTex) {
      const saipaBadge = new THREE.Mesh(
        new THREE.PlaneGeometry(0.155, 0.04),
        new THREE.MeshBasicMaterial({ map: saipaTex, transparent: true, depthWrite: false }),
      );
      saipaBadge.rotation.y = -Math.PI / 2;
      saipaBadge.position.set(-1.878, 0.728, -0.585);
      bodyGroup.add(saipaBadge);
    }
    const seTex = getTrunkBadgeTex('131 SE');
    if (seTex) {
      const seBadge = new THREE.Mesh(
        new THREE.PlaneGeometry(0.155, 0.04),
        new THREE.MeshBasicMaterial({ map: seTex, transparent: true, depthWrite: false }),
      );
      seBadge.rotation.y = -Math.PI / 2;
      seBadge.position.set(-1.878, 0.728, 0.585);
      bodyGroup.add(seBadge);
    }
  }

  // Two-tier Pride 131 SE crystal tail lamps matching image-8/9/10:
  // Upper 62% ruby-red brake/tail band + lower 38% clear fluted reverse/signal band (outer) + red inner tab
  for (const side of [-1, 1]) {
    const tailGroup = new THREE.Group();
    tailGroup.position.set(-1.854, 0.598, side * 0.595);
    tailGroup.rotation.y = side * 0.05;

    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.174, 0.308), blackTrimMat);
    // Upper 62% ruby-red brake/tail lens (glows brightly on braking/drifting!)
    const upperRed = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.104, 0.288), brakeLightMat);
    upperRed.position.set(-0.018, 0.03, 0);

    // Lower 38% split matching image-10: outer clear fluted band + inner ruby-red segment near trunk seam
    const revLens = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.054, 0.184), reverseLightMat);
    revLens.position.set(-0.017, -0.05, side * 0.046);
    const innerRedBot = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.054, 0.094), tailAmberMat);
    innerRedBot.position.set(-0.017, -0.05, -side * 0.094);

    tailGroup.add(housing, upperRed, revLens, innerRedBot);
    bodyGroup.add(tailGroup);

    // Side-wrap corner of red tail light curving slightly onto rear quarter fender (visible in image-7!)
    const sideWrapTail = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.155, 0.022), brakeLightMat);
    sideWrapTail.position.set(-1.815, 0.598, side * 0.742);
    sideWrapTail.rotation.y = side * 0.08;
    bodyGroup.add(sideWrapTail);
  }

  // Rear matte-black wrap-around bumper
  bodyGroup.add(makeWrapBumper(false, bumperMat, darkRecessMat, cast));

  // Short chrome-steel exhaust tailpipe tucked below rear bumper (left/right matching image-9)
  const tailpipe = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.22, 8), exhaustMat);
  tailpipe.rotation.z = Math.PI / 2;
  tailpipe.position.set(-1.90, 0.205, -0.44);
  const pipeHole = new THREE.Mesh(new THREE.CircleGeometry(0.019, 8), darkRecessMat);
  pipeHole.rotation.y = -Math.PI / 2;
  pipeHole.position.set(-2.011, 0.205, -0.44);
  bodyGroup.add(tailpipe, pipeHole);

  // =========================================================================
  // 7. INTERIOR CABIN: DASHBOARD, CLUSTER, ANIMATED STEERING WHEEL, BEIGE SEATS & 3RD BRAKE
  // =========================================================================
  const dashBase = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 1.38), dashMat);
  dashBase.position.set(0.7, 0.79, 0);
  const gaugeHood = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.44), dashMat);
  gaugeHood.position.set(0.66, 0.925, -0.35);
  const centerConsole = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.24, 0.22), blackTrimMat);
  centerConsole.position.set(0.45, 0.44, 0);
  bodyGroup.add(dashBase, gaugeHood, centerConsole);

  // Instrument gauge cluster dial texture visible in 1st-person driving view
  if (!ghost) {
    const clusterTex = getDashClusterTex();
    if (clusterTex) {
      const cluster = new THREE.Mesh(
        new THREE.PlaneGeometry(0.36, 0.095),
        new THREE.MeshBasicMaterial({ map: clusterTex }),
      );
      cluster.rotation.y = -Math.PI / 2;
      cluster.position.set(0.535, 0.92, -0.35);
      bodyGroup.add(cluster);
    }
  }

  // Center dash air vents, stereo fascia & subtle digital clock accent for rich 1st-person cockpit view
  const stereoBezel = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.26), darkRecessMat);
  stereoBezel.position.set(0.488, 0.81, 0);
  const stereoScreen = new THREE.Mesh(
    new THREE.BoxGeometry(0.012, 0.042, 0.17),
    chromeMat,
  );
  stereoScreen.position.set(0.472, 0.79, 0);
  const handbrakeLever = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.024, 0.028), blackTrimMat);
  handbrakeLever.position.set(0.16, 0.56, 0.02);
  handbrakeLever.rotation.z = 0.22;
  bodyGroup.add(stereoBezel, stereoScreen, handbrakeLever);

  // Gear shifter lever & handbrake lever in center console
  const shifter = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.22, 6), blackTrimMat);
  shifter.position.set(0.42, 0.63, 0);
  shifter.rotation.z = -0.14;
  const shiftKnob = new THREE.Mesh(new THREE.SphereGeometry(0.022, 5, 5), blackTrimMat);
  shiftKnob.position.set(0.435, 0.74, 0);
  bodyGroup.add(shifter, shiftKnob);

  // Steering column + stalks + animated steering wheel (turns live with front wheels!)
  const steerCol = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.24, 6), blackTrimMat);
  steerCol.rotation.z = Math.PI / 2 + 0.32;
  steerCol.position.set(0.46, 0.89, -0.35);
  const stalkL = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, 0.11), blackTrimMat);
  stalkL.position.set(0.42, 0.915, -0.45);
  const stalkR = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, 0.11), blackTrimMat);
  stalkR.position.set(0.42, 0.915, -0.25);
  bodyGroup.add(steerCol, stalkL, stalkR);

  // Nested tilt holder so steeringWheelPivot rotates cleanly around its own column axis (local X) without wobble!
  const steerTiltHolder = new THREE.Group();
  steerTiltHolder.position.set(0.36, 0.925, -0.35);
  steerTiltHolder.rotation.z = -0.32;
  const steeringWheelPivot = new THREE.Group();
  const swRim = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.018, 6, 18), blackTrimMat);
  swRim.rotation.y = Math.PI / 2;
  const swHub = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.092, 0.128), dashMat);
  const swBadge = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.026, 0.046), chromeMat);
  swBadge.position.set(-0.024, 0.005, 0);
  const swTopMarker = new THREE.Mesh(
    new THREE.BoxGeometry(0.026, 0.036, 0.028),
    sideAmberMat,
  );
  swTopMarker.position.set(0, 0.155, 0);
  const swSpoke = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.036, 0.29), blackTrimMat);
  const swSpokeLow = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.13, 0.044), blackTrimMat);
  swSpokeLow.position.set(0, -0.075, 0);
  steeringWheelPivot.add(swRim, swHub, swBadge, swTopMarker, swSpoke, swSpokeLow);
  steerTiltHolder.add(steeringWheelPivot);
  bodyGroup.add(steerTiltHolder);

  // Interior rear-view mirror (with reflective glass face) + folded sun visors along roof header
  const intMirrorStem = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.055, 0.018), blackTrimMat);
  intMirrorStem.position.set(0.48, 1.355, 0);
  const intMirror = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.048, 0.19), blackTrimMat);
  intMirror.position.set(0.47, 1.318, 0);
  const intMirrorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.038, 0.172), chromeMat);
  intMirrorGlass.position.set(0.456, 1.318, 0);
  bodyGroup.add(intMirrorStem, intMirror, intMirrorGlass);
  for (const vz of [-0.32, 0.32]) {
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.016, 0.36), headlinerMat);
    visor.position.set(0.34, 1.368, vz);
    visor.rotation.z = -0.18;
    bodyGroup.add(visor);
  }

  // Front bucket seats (light beige/cream upholstery with headrests — visible through glass like image-10/11)
  let driverHeadrest: THREE.Object3D | undefined;
  for (const szSeat of [-0.35, 0.35]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 0.44), seatBeigeMat);
    base.position.set(0.05, 0.43, szSeat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.54, 0.42), seatBeigeMat);
    back.position.set(-0.15, 0.72, szSeat);
    back.rotation.z = 0.2;
    const head = new THREE.Mesh(new RoundedBoxGeometry(0.092, 0.165, 0.205, 1, 0.024), seatSideMat);
    head.position.set(-0.22, 1.07, szSeat);
    if (szSeat < 0) {
      head.name = 'driver_headrest';
      driverHeadrest = head;
    }
    bodyGroup.add(base, back, head);
  }

  // Rear bench seat with dual beige headrests + parcel shelf + high-mount 3rd brake lamp (image-10!)
  const rearCush = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 1.24), seatBeigeMat);
  rearCush.position.set(-0.56, 0.45, 0);
  const rearBack = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.5, 1.24), seatBeigeMat);
  rearBack.position.set(-0.77, 0.74, 0);
  rearBack.rotation.z = 0.2;
  bodyGroup.add(rearCush, rearBack);

  for (const hz of [-0.36, 0.36]) {
    const rHead = new THREE.Mesh(new RoundedBoxGeometry(0.102, 0.152, 0.31, 1, 0.026), seatBeigeMat);
    rHead.position.set(-0.83, 1.045, hz);
    bodyGroup.add(rHead);
  }

  const parcelShelf = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 1.28), dashMat);
  parcelShelf.position.set(-0.92, 0.91, 0);
  const thirdBrakeBox = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.054, 0.19), blackTrimMat);
  thirdBrakeBox.position.set(-0.985, 0.945, 0);
  const thirdBrakeLens = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.034, 0.15), brakeLightMat);
  thirdBrakeLens.position.set(-1.022, 0.945, 0);
  bodyGroup.add(parcelShelf, thirdBrakeBox, thirdBrakeLens);

  // Merge all static bodyGroup meshes that share the exact same Material (cuts ~180 draw calls down to ~18!)
  // Keeps dynamic steeringWheelPivot (inside steerTiltHolder) untouched for smooth live steering animation.
  const skipBatch = new Set<THREE.Object3D>([steerTiltHolder]);
  if (driverHeadrest) skipBatch.add(driverHeadrest);
  batchStaticMeshesByMaterial(bodyGroup, skipBatch);

  // =========================================================================
  // 8. 4 INDEPENDENT ANIMATED 13-INCH WHEELS (165/65 R13 + Matte Black Steel Rims!)
  // =========================================================================
  const wheelW = 0.178;
  const tireTreadMat = makeMat({ color: '#17191D', roughness: 0.92, metalness: 0.02 });
  const tireSideTex = !ghost ? getTireSidewallTex() : null;
  const tireSideMat = makeMat({
    color: tireSideTex ? '#FFFFFF' : '#1E2126',
    map: tireSideTex ?? undefined,
    roughness: 0.86,
    metalness: 0.03,
  });
  const rimTex = !ghost ? getSteelRimTex() : null;
  const steelRimMat = makeMat({
    color: rimTex ? '#FFFFFF' : '#2E343C',
    map: rimTex ?? undefined,
    roughness: 0.48,
    metalness: 0.58,
  });
  const rimEdgeMat = makeMat({ color: '#464E58', roughness: 0.36, metalness: 0.72 });

  // Rounded-shoulder tire lathe profile (realistic sidewall bulge, crisp & lightweight 16 radial segments!)
  const hw = wheelW * 0.5;
  const rimR = wheelR * 0.625;
  const tireProfile = [
    new THREE.Vector2(rimR, -hw + 0.012),
    new THREE.Vector2(wheelR * 0.82, -hw - 0.008),
    new THREE.Vector2(wheelR * 0.96, -hw + 0.005),
    new THREE.Vector2(wheelR, -hw + 0.026),
    new THREE.Vector2(wheelR, hw - 0.026),
    new THREE.Vector2(wheelR * 0.96, hw - 0.005),
    new THREE.Vector2(wheelR * 0.82, hw + 0.008),
    new THREE.Vector2(rimR, hw - 0.012),
  ];
  const tireGeo = new THREE.LatheGeometry(tireProfile, 16);
  tireGeo.rotateX(Math.PI / 2);

  // Outer sidewall ring + recessed matte-black steel rim dish + crisp metallic rim bead ring
  const rimLipGeo = new THREE.CylinderGeometry(rimR + 0.006, rimR + 0.006, wheelW - 0.018, 16, 1, true);
  rimLipGeo.rotateX(Math.PI / 2);
  const rimBeadGeo = new THREE.RingGeometry(rimR - 0.012, rimR + 0.007, 16);
  const rimDiscGeo = new THREE.CircleGeometry(rimR + 0.002, 16);
  const sideRingGeo = new THREE.RingGeometry(rimR + 0.006, wheelR * 0.94, 16);
  const hubCapGeo = new THREE.CylinderGeometry(0.032, 0.038, 0.028, 8);
  hubCapGeo.rotateX(Math.PI / 2);
  const lugGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.014, 5);
  lugGeo.rotateX(Math.PI / 2);

  const frontSteerPivots: THREE.Group[] = [];
  const wheelSpinGroups: THREE.Group[] = [];
  const halfTrackZ = 0.695 * sz;
  const fAxleWorld = frontAxleX * sx;
  const rAxleWorld = rearAxleX * sx;

  const wheelDefs = [
    { x: fAxleWorld, z: -halfTrackZ, side: -1, front: true },
    { x: fAxleWorld, z: halfTrackZ, side: 1, front: true },
    { x: rAxleWorld, z: -halfTrackZ, side: -1, front: false },
    { x: rAxleWorld, z: halfTrackZ, side: 1, front: false },
  ];

  for (const wd of wheelDefs) {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wd.x, wheelR, wd.z);
    const spinPivot = new THREE.Group();

    const tire = new THREE.Mesh(tireGeo, tireTreadMat);
    tire.castShadow = cast;
    tire.receiveShadow = true;
    const lip = new THREE.Mesh(rimLipGeo, rimEdgeMat);

    // Sidewall + stamped black steel wheel face (recessed slightly inside barrel lip)
    const rimFaceOut = new THREE.Mesh(rimDiscGeo, steelRimMat);
    rimFaceOut.position.z = wd.side * (hw - 0.024);
    if (wd.side < 0) rimFaceOut.rotation.y = Math.PI;

    const rimBead = new THREE.Mesh(rimBeadGeo, rimEdgeMat);
    rimBead.position.z = wd.side * (hw - 0.006);
    if (wd.side < 0) rimBead.rotation.y = Math.PI;

    const rimFaceIn = new THREE.Mesh(rimDiscGeo, darkRecessMat);
    rimFaceIn.position.z = -wd.side * (hw - 0.02);
    if (wd.side > 0) rimFaceIn.rotation.y = Math.PI;

    const sideOut = new THREE.Mesh(sideRingGeo, tireSideMat);
    sideOut.position.z = wd.side * (hw + 0.01);
    if (wd.side < 0) sideOut.rotation.y = Math.PI;

    const hub = new THREE.Mesh(hubCapGeo, blackTrimMat);
    hub.position.z = wd.side * (hw - 0.015);

    spinPivot.add(tire, lip, rimFaceOut, rimBead, rimFaceIn, sideOut, hub);
    // 4 real 4x114.3 chrome lug nuts visible as wheels spin
    for (let li = 0; li < 4; li++) {
      const la = (li / 4) * Math.PI * 2 + Math.PI / 4;
      const lug = new THREE.Mesh(lugGeo, chromeMat);
      lug.position.set(Math.cos(la) * 0.056, Math.sin(la) * 0.056, wd.side * (hw - 0.019));
      spinPivot.add(lug);
    }
    steerPivot.add(spinPivot);
    group.add(steerPivot);

    if (wd.front) frontSteerPivots.push(steerPivot);
    wheelSpinGroups.push(spinPivot);
  }

  return {
    group,
    bodyGroup,
    frontSteerPivots,
    wheelSpinGroups,
    steeringWheelPivot,
    brakeLightMat,
    reverseLightMat,
    rearAxleX: rAxleWorld,
    halfTrackZ,
    wheelRadius: wheelR,
    glassMat,
    rearGlassMat,
    headlightMats,
    driverHeadrest,
    driverEyeLocal: { x: -0.06 * sx, y: 1.19, z: -0.35 * sz },
    hoodCamLocal: { x: 0.88 * sx, y: 1.08, z: 0 },
  };
}

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { LightingMood } from '../../shared/protocol';
import { CAR_SPECS, type DrivableCarKind } from '../../shared/carKinds';
import type { Pride131BuildOptions, Pride131BuildResult } from './pride131Model';

export type NewIranCarKind = Exclude<DrivableCarKind, 'pride_car'>;

// ---------------------------------------------------------------------------
// Shared procedural CanvasTexture cache (protected from clearGroup disposal)
// ---------------------------------------------------------------------------
const carTexCache = new Map<string, THREE.CanvasTexture>();

function makeTex(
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

const FA_DIGITS: Record<string, string> = {
  '0': '۰', '1': '۱', '2': '۲', '3': '۳', '4': '۴',
  '5': '۵', '6': '۶', '7': '۷', '8': '۸', '9': '۹',
};
function toFaDigits(s: string): string {
  return s.replace(/[0-9]/g, (d) => FA_DIGITS[d] ?? d);
}

/** Authentic stamped Iranian national license plate with blue flag strip & Persian digits. */
function getIranPlateTex(kind: NewIranCarKind): THREE.CanvasTexture | null {
  const spec = CAR_SPECS[kind];
  return makeTex(`ir_plate_v2_${kind}`, 560, 122, (ctx, w, h) => {
    ctx.fillStyle = '#F7F8FA';
    ctx.fillRect(0, 0, w, h);
    const sheen = ctx.createLinearGradient(0, 0, 0, h);
    sheen.addColorStop(0, 'rgba(255,255,255,0.5)');
    sheen.addColorStop(0.5, 'rgba(220,226,232,0.06)');
    sheen.addColorStop(1, 'rgba(170,178,188,0.22)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, w, h);

    // Blue left strip (flag + I.R. IRAN)
    const blueW = 66;
    ctx.fillStyle = '#1246A6';
    ctx.fillRect(4, 4, blueW, h - 8);
    ctx.fillStyle = '#239F40';
    ctx.fillRect(14, 14, 46, 10);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(14, 24, 46, 10);
    ctx.fillStyle = '#DA0000';
    ctx.fillRect(14, 34, 46, 10);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('I.R.', 4 + blueW / 2, 80);
    ctx.fillText('IRAN', 4 + blueW / 2, 100);

    // Right city-code box
    const regX = w - 104;
    ctx.strokeStyle = '#15181C';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(regX, 4);
    ctx.lineTo(regX, h - 4);
    ctx.stroke();

    ctx.fillStyle = '#111418';
    ctx.font = 'bold 19px Vazirmatn, Tahoma, sans-serif';
    ctx.fillText('ایران', regX + (w - 4 - regX) / 2, 33);
    ctx.font = 'bold 52px Vazirmatn, Tahoma, sans-serif';
    ctx.fillText(toFaDigits(spec.plateRegion), regX + (w - 4 - regX) / 2, 92);

    // Main stamped registration digits + letter
    const leftFa = toFaDigits(spec.plateDigitsLeft);
    const rightFa = toFaDigits(spec.plateDigitsRight);
    ctx.font = 'bold 58px Vazirmatn, Tahoma, sans-serif';
    ctx.fillText(leftFa, 128, 84);
    ctx.font = 'bold 50px Vazirmatn, Tahoma, sans-serif';
    ctx.fillText(spec.plateLetter, 218, 79);
    ctx.font = 'bold 58px Vazirmatn, Tahoma, sans-serif';
    ctx.fillText(rightFa, 344, 84);

    // Embossed frame
    ctx.strokeStyle = '#16191D';
    ctx.lineWidth = 7;
    ctx.strokeRect(3.5, 3.5, w - 7, h - 7);
  });
}

/** Real-photo accurate brand emblem badges. */
function getEmblemTex(kind: NewIranCarKind): THREE.CanvasTexture | null {
  return makeTex(`ir_emblem_v2_${kind}`, 160, 160, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    const chrome = ctx.createLinearGradient(16, 12, w - 16, h - 12);
    chrome.addColorStop(0, '#FFFFFF');
    chrome.addColorStop(0.32, '#DCE3EA');
    chrome.addColorStop(0.55, '#8A949E');
    chrome.addColorStop(0.78, '#EEF2F6');
    chrome.addColorStop(1, '#AAB4BE');

    if (kind === 'peugeot_pars') {
      // Classic Peugeot tapered black shield + chrome bezel + rampant lion
      ctx.beginPath();
      ctx.moveTo(22, 16);
      ctx.lineTo(w - 22, 16);
      ctx.lineTo(w - 30, h - 22);
      ctx.quadraticCurveTo(cx, h - 10, 30, h - 22);
      ctx.closePath();
      ctx.fillStyle = '#13161A';
      ctx.fill();
      ctx.strokeStyle = chrome;
      ctx.lineWidth = 8;
      ctx.stroke();

      // Rampant Peugeot lion silhouette
      ctx.fillStyle = chrome;
      ctx.beginPath();
      ctx.moveTo(52, 126);
      ctx.lineTo(66, 94);
      ctx.lineTo(50, 76);
      ctx.lineTo(44, 60);
      ctx.lineTo(58, 56);
      ctx.lineTo(66, 66);
      ctx.lineTo(62, 46);
      ctx.lineTo(54, 42);
      ctx.lineTo(64, 30);
      ctx.lineTo(84, 28);
      ctx.lineTo(96, 38);
      ctx.lineTo(106, 32);
      ctx.lineTo(108, 44);
      ctx.lineTo(96, 56);
      ctx.lineTo(102, 72);
      ctx.lineTo(116, 62);
      ctx.lineTo(114, 76);
      ctx.lineTo(98, 92);
      ctx.lineTo(108, 124);
      ctx.lineTo(92, 126);
      ctx.lineTo(86, 100);
      ctx.lineTo(74, 126);
      ctx.closePath();
      ctx.fill();
    } else if (kind === 'samand') {
      // Authentic IKCO Samand shield with horse head emblem
      ctx.beginPath();
      ctx.moveTo(26, 18);
      ctx.lineTo(w - 26, 18);
      ctx.lineTo(w - 26, 84);
      ctx.quadraticCurveTo(w - 28, 126, cx, h - 12);
      ctx.quadraticCurveTo(28, 126, 26, 84);
      ctx.closePath();
      ctx.fillStyle = '#181C22';
      ctx.fill();
      ctx.strokeStyle = chrome;
      ctx.lineWidth = 7;
      ctx.stroke();

      // Subtle red-orange accent edge visible on real Samand LX front badge
      ctx.fillStyle = '#B91C1C';
      ctx.beginPath();
      ctx.moveTo(42, 34);
      ctx.lineTo(74, 34);
      ctx.lineTo(56, 110);
      ctx.lineTo(42, 82);
      ctx.closePath();
      ctx.fill();

      // Stylized chrome Samand horse head facing left/up
      ctx.fillStyle = chrome;
      ctx.beginPath();
      ctx.moveTo(56, 126);
      ctx.lineTo(64, 78);
      ctx.lineTo(46, 68);
      ctx.lineTo(48, 52);
      ctx.lineTo(74, 34);
      ctx.lineTo(96, 30);
      ctx.lineTo(114, 48);
      ctx.lineTo(104, 68);
      ctx.lineTo(92, 66);
      ctx.lineTo(96, 122);
      ctx.closePath();
      ctx.fill();
    } else if (kind === 'tiba2') {
      // Authentic SAIPA 3-pronged chrome stylized flower/compass logo
      ctx.fillStyle = chrome;
      ctx.strokeStyle = '#4B5563';
      ctx.lineWidth = 3;
      // Top wing
      ctx.beginPath();
      ctx.moveTo(cx, 18);
      ctx.lineTo(cx + 22, 54);
      ctx.lineTo(cx + 12, 84);
      ctx.lineTo(cx - 12, 84);
      ctx.lineTo(cx - 22, 54);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Left-bottom wing
      ctx.beginPath();
      ctx.moveTo(cx - 8, 72);
      ctx.lineTo(22, 118);
      ctx.lineTo(48, 134);
      ctx.lineTo(cx + 2, 100);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Right-bottom wing
      ctx.beginPath();
      ctx.moveTo(cx + 8, 72);
      ctx.lineTo(w - 22, 118);
      ctx.lineTo(w - 48, 134);
      ctx.lineTo(cx - 2, 100);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Center cut-out chevron
      ctx.fillStyle = '#1E232A';
      ctx.beginPath();
      ctx.moveTo(cx, 56);
      ctx.lineTo(cx + 12, 92);
      ctx.lineTo(cx, 84);
      ctx.lineTo(cx - 12, 92);
      ctx.closePath();
      ctx.fill();
    } else {
      // Authentic 3D faceted Renault diamond lozenge (Tondar L90)
      ctx.beginPath();
      ctx.moveTo(cx, 8);
      ctx.lineTo(w - 28, cy);
      ctx.lineTo(cx, h - 8);
      ctx.lineTo(28, cy);
      ctx.closePath();
      ctx.fillStyle = chrome;
      ctx.fill();
      ctx.strokeStyle = '#525B66';
      ctx.lineWidth = 4;
      ctx.stroke();

      // Inner vertical shadow diamond
      ctx.beginPath();
      ctx.moveTo(cx, 38);
      ctx.lineTo(w - 54, cy);
      ctx.lineTo(cx, h - 38);
      ctx.lineTo(54, cy);
      ctx.closePath();
      ctx.fillStyle = '#1B2026';
      ctx.fill();
    }
  });
}

/** Crisp silver/chrome trunk lettering decal (PEUGEOT, PARS ELX, SAMAND, TIBA 2, RENAULT, TONDAR 90). */
function getChromeTextTex(label: string): THREE.CanvasTexture | null {
  return makeTex(`ir_txt_${label}`, 320, 56, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.font = 'bold 34px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Subtle dark drop shadow so chrome text pops clearly even on white paint!
    ctx.fillStyle = 'rgba(18, 22, 28, 0.72)';
    ctx.fillText(label, w / 2 + 1.5, h / 2 + 2.5);
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = 'rgba(30, 36, 44, 0.65)';
    ctx.strokeText(label, w / 2, h / 2);
    const g = ctx.createLinearGradient(0, 8, 0, h - 8);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.45, '#CFD6DE');
    g.addColorStop(0.65, '#8A94A0');
    g.addColorStop(1, '#F1F5F9');
    ctx.fillStyle = g;
    ctx.fillText(label, w / 2, h / 2);
  });
}

/**
 * Photo-accurate front headlight crystal reflector CanvasTexture.
 * `isLeft` = driver side (-Z, which sits on the RIGHT when viewer faces the front).
 * Inner edge faces grille; outer edge carries the amber turn indicator.
 */
function getHeadlightTex(kind: NewIranCarKind, isLeft: boolean): THREE.CanvasTexture | null {
  return makeTex(`ir_hl_v2_${kind}_${isLeft ? 'L' : 'R'}`, 384, 160, (ctx, w, h) => {
    ctx.save();
    if (isLeft) {
      // Mirror horizontally so outer corner is ALWAYS on the outer fender edge!
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    // From here on: x=0 is OUTER fender edge, x=w is INNER grille edge
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    if (kind === 'samand') {
      // Real Samand LX slightly smoked crystal multi-reflector lens
      bg.addColorStop(0, '#C5CDD6');
      bg.addColorStop(0.42, '#EAEFF4');
      bg.addColorStop(0.75, '#B2BCC6');
      bg.addColorStop(1, '#7D8792');
    } else {
      bg.addColorStop(0, '#E3EAF1');
      bg.addColorStop(0.38, '#FFFFFF');
      bg.addColorStop(0.75, '#CED8E2');
      bg.addColorStop(1, '#9BA7B4');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const drawReflector = (bx: number, by: number, rx: number, ry: number, smoked = false) => {
      ctx.save();
      ctx.translate(bx, by);
      ctx.scale(rx, ry);
      const rg = ctx.createRadialGradient(0, 0, 0.08, 0, 0, 1);
      rg.addColorStop(0, '#FFFFFF');
      rg.addColorStop(0.28, '#E6EDF5');
      rg.addColorStop(0.62, smoked ? '#8E99A5' : '#BCC7D3');
      rg.addColorStop(0.86, smoked ? '#4D5660' : '#6A7684');
      rg.addColorStop(1, '#2D343C');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      // Bulb silver cap
      ctx.fillStyle = '#D5DCE4';
      ctx.beginPath();
      ctx.arc(0, 0, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    if (kind === 'peugeot_pars') {
      // Outer amber subtle indicator glow + crystal dual 406/Pars low/high beam bowls
      const amb = ctx.createLinearGradient(0, 0, w * 0.26, 0);
      amb.addColorStop(0, '#D97706');
      amb.addColorStop(0.55, '#F5B841');
      amb.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = amb;
      ctx.fillRect(0, 0, w * 0.28, h);
      drawReflector(w * 0.14, h * 0.54, w * 0.1, h * 0.34);
      drawReflector(w * 0.44, h * 0.54, w * 0.17, h * 0.42);
      drawReflector(w * 0.77, h * 0.58, w * 0.15, h * 0.37);
      // Chrome inner separator ridge
      ctx.strokeStyle = 'rgba(40,48,58,0.45)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(w * 0.26, 6);
      ctx.lineTo(w * 0.26, h - 6);
      ctx.moveTo(w * 0.61, 6);
      ctx.lineTo(w * 0.61, h - 6);
      ctx.stroke();
    } else if (kind === 'samand') {
      // Samand LX smoked rectangular triple-chamber crystal headlamp
      drawReflector(w * 0.16, h * 0.52, w * 0.12, h * 0.36, true);
      ctx.fillStyle = 'rgba(217, 119, 6, 0.36)';
      ctx.fillRect(6, 8, w * 0.22, h - 16);
      drawReflector(w * 0.49, h * 0.52, w * 0.17, h * 0.42, true);
      drawReflector(w * 0.82, h * 0.52, w * 0.14, h * 0.38, true);
      ctx.strokeStyle = 'rgba(24,28,34,0.55)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(w * 0.29, 0);
      ctx.lineTo(w * 0.29, h);
      ctx.moveTo(w * 0.67, 0);
      ctx.lineTo(w * 0.67, h);
      ctx.stroke();
    } else if (kind === 'tiba2') {
      // Tiba 2 swept teardrop crystal headlamp: amber corner top-outer + big central round main bowl
      const amb = ctx.createRadialGradient(w * 0.16, h * 0.3, 6, w * 0.16, h * 0.3, w * 0.18);
      amb.addColorStop(0, '#F59E0B');
      amb.addColorStop(0.65, '#FCD34D');
      amb.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = amb;
      ctx.fillRect(0, 0, w * 0.36, h * 0.68);
      drawReflector(w * 0.45, h * 0.52, w * 0.21, h * 0.44);
      drawReflector(w * 0.77, h * 0.66, w * 0.13, h * 0.27);
    } else {
      // Tondar L90 big crisp trapezoidal multi-reflector + outer clear/amber turn chamber
      ctx.fillStyle = 'rgba(245, 158, 11, 0.26)';
      ctx.fillRect(6, 10, w * 0.24, h - 20);
      drawReflector(w * 0.15, h * 0.56, w * 0.11, h * 0.34);
      drawReflector(w * 0.58, h * 0.52, w * 0.27, h * 0.45);
      ctx.strokeStyle = 'rgba(45,52,60,0.42)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(w * 0.28, 6);
      ctx.lineTo(w * 0.31, h - 6);
      ctx.stroke();
    }

    // Fine diamond-cut reflector flutes & black rubber perimeter seal
    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.lineWidth = 1.6;
    for (let y = 14; y < h - 8; y += 14) {
      ctx.beginPath();
      ctx.moveTo(6, y);
      ctx.lineTo(w - 6, y);
      ctx.stroke();
    }
    ctx.strokeStyle = '#1E242B';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.restore();
  });
}

/**
 * Photo-accurate front radiator grille panel textures matching real reference images.
 */
function getFrontGrilleTex(kind: NewIranCarKind, paintHex: string): THREE.CanvasTexture | null {
  return makeTex(`ir_grille_v2_${kind}_${paintHex.toLowerCase()}`, 512, 160, (ctx, w, h) => {
    if (kind === 'peugeot_pars') {
      // Body-colored horizontal fascia with twin slim dark air slots left/right & center lion shield
      ctx.fillStyle = paintHex;
      ctx.fillRect(0, 0, w, h);
      const shade = ctx.createLinearGradient(0, 0, 0, h);
      shade.addColorStop(0, 'rgba(255,255,255,0.2)');
      shade.addColorStop(0.5, 'rgba(0,0,0,0)');
      shade.addColorStop(1, 'rgba(0,0,0,0.16)');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, w, h);

      // Slim upper hood gap line & horizontal twin black slats flanking center shield
      const drawBar = (x: number, y: number, bw: number, bh: number) => {
        ctx.fillStyle = '#121519';
        ctx.beginPath();
        ctx.roundRect(x, y, bw, bh, bh / 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.25)';
        ctx.lineWidth = 2;
        ctx.stroke();
      };
      drawBar(14, h * 0.24, w * 0.35, h * 0.14);
      drawBar(22, h * 0.62, w * 0.33, h * 0.18);
      drawBar(w - 14 - w * 0.35, h * 0.24, w * 0.35, h * 0.14);
      drawBar(w - 22 - w * 0.33, h * 0.62, w * 0.33, h * 0.18);
    } else if (kind === 'samand') {
      // Deep black V-shaped horizontal-ribbed radiator grille (real Samand LX!)
      ctx.fillStyle = '#101317';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 8; i++) {
        const y = 10 + i * ((h - 20) / 7);
        ctx.fillStyle = i % 2 === 0 ? '#262B32' : '#1E2329';
        ctx.fillRect(6, y, w - 12, 7);
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.fillRect(6, y, w - 12, 1.8);
      }
      ctx.strokeStyle = '#363D46';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, w - 8, h - 8);
    } else if (kind === 'tiba2') {
      // Compact black trapezoidal SAIPA grille with fine horizontal chrome-tipped slats
      ctx.fillStyle = '#12151A';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 7; i++) {
        const y = 14 + i * ((h - 28) / 6);
        ctx.fillStyle = '#2B3139';
        ctx.fillRect(10, y, w - 20, 8);
        ctx.fillStyle = 'rgba(220,228,236,0.34)';
        ctx.fillRect(12, y + 1, w - 24, 2);
      }
      ctx.strokeStyle = '#1E2329';
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, w - 10, h - 10);
    } else {
      // Real Tondar L90 grille: top chrome brow, 3 slim horizontal body/silver slats, center badge pillar
      ctx.fillStyle = '#14171C';
      ctx.fillRect(0, 0, w, h);
      // 3 crisp horizontal silver/body slats
      for (const frac of [0.28, 0.52, 0.76]) {
        ctx.fillStyle = paintHex;
        ctx.fillRect(6, h * frac - 6, w - 12, 11);
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fillRect(6, h * frac - 6, w - 12, 3);
      }
      // Top bold chrome strip
      const ch = ctx.createLinearGradient(0, 0, 0, 22);
      ch.addColorStop(0, '#FFFFFF');
      ch.addColorStop(0.55, '#CBD5E1');
      ch.addColorStop(1, '#788491');
      ctx.fillStyle = ch;
      ctx.fillRect(0, 0, w, 20);
      // Bottom body frame
      ctx.fillStyle = paintHex;
      ctx.fillRect(0, h - 14, w, 14);
      // Iconic center trapezoidal body-colored Renault lozenge plinth
      ctx.fillStyle = paintHex;
      ctx.beginPath();
      ctx.moveTo(w * 0.39, 14);
      ctx.lineTo(w * 0.61, 14);
      ctx.lineTo(w * 0.575, h - 6);
      ctx.lineTo(w * 0.425, h - 6);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.28)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  });
}

/**
 * Photo-accurate rear taillight cluster CanvasTexture for each Iranian car!
 * `isLeft` = driver side (-Z, LEFT side when viewer looks at the rear of the car).
 * Base drawing assumes x=0 is OUTER edge, x=w is INNER edge (closest to trunk center).
 */
function getTaillightTex(kind: NewIranCarKind, isLeft: boolean): THREE.CanvasTexture | null {
  return makeTex(`ir_tl_v2_${kind}_${isLeft ? 'L' : 'R'}`, 256, 192, (ctx, w, h) => {
    ctx.save();
    if (!isLeft) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    // x = 0 is OUTER corner, x = w is INNER trunk side
    if (kind === 'peugeot_pars') {
      // Iconic Peugeot Pars ELX two-tone smoked-top / ruby-red-bottom taillight!
      const topSmk = ctx.createLinearGradient(0, 0, 0, h * 0.5);
      topSmk.addColorStop(0, '#1B1D21');
      topSmk.addColorStop(0.6, '#2A2C30');
      topSmk.addColorStop(1, '#3A2326');
      ctx.fillStyle = topSmk;
      ctx.fillRect(0, 0, w, h * 0.5);

      const botRed = ctx.createLinearGradient(0, h * 0.5, 0, h);
      botRed.addColorStop(0, '#DC1E1E');
      botRed.addColorStop(0.5, '#B91212');
      botRed.addColorStop(1, '#7A0A0A');
      ctx.fillStyle = botRed;
      ctx.fillRect(0, h * 0.5, w, h * 0.5);

      // Subtle inner reverse lens glow tint under smoked strip
      ctx.fillStyle = 'rgba(220,226,232,0.18)';
      ctx.fillRect(w * 0.42, h * 0.14, w * 0.46, h * 0.26);
      // Subtle amber outer turn tint under smoked strip
      ctx.fillStyle = 'rgba(234,142,24,0.22)';
      ctx.fillRect(10, h * 0.12, w * 0.28, h * 0.28);

      // Horizontal fluted crystal lines
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 2;
      for (let y = 12; y < h; y += 12) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      // Subtle divider seam between fender & trunk lid section
      ctx.strokeStyle = 'rgba(10,10,12,0.75)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(w * 0.52, 0);
      ctx.lineTo(w * 0.52, h);
      ctx.stroke();
    } else if (kind === 'samand') {
      // Iconic Samand LX ruby red wedge taillight with twin slim dark/smoked horizontal band!
      const red = ctx.createLinearGradient(0, 0, 0, h);
      red.addColorStop(0, '#C81414');
      red.addColorStop(0.5, '#A60E0E');
      red.addColorStop(1, '#780A0A');
      ctx.fillStyle = red;
      ctx.fillRect(0, 0, w, h);

      // Slim dark-smoked amber/reverse horizontal band through upper-middle
      ctx.fillStyle = '#2A1A1A';
      ctx.fillRect(0, h * 0.34, w, h * 0.22);
      ctx.fillStyle = 'rgba(235, 240, 244, 0.28)';
      ctx.fillRect(w * 0.52, h * 0.38, w * 0.4, h * 0.14);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.35)';
      ctx.fillRect(14, h * 0.38, w * 0.32, h * 0.14);

      // Trunk/fender vertical division seam
      ctx.strokeStyle = 'rgba(12,14,18,0.82)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(w * 0.56, 0);
      ctx.lineTo(w * 0.56, h);
      ctx.stroke();

      // Fine horizontal lens ribs
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 2;
      for (let y = 10; y < h; y += 11) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    } else if (kind === 'tiba2') {
      // Iconic Tiba 2 hatchback teardrop corner lamp: 2/3 ruby red vertical-ribbed top, 1/3 clear white bottom!
      const red = ctx.createLinearGradient(0, 0, 0, h * 0.66);
      red.addColorStop(0, '#D41919');
      red.addColorStop(0.55, '#B21010');
      red.addColorStop(1, '#8F0C0C');
      ctx.fillStyle = red;
      ctx.fillRect(0, 0, w, h * 0.66);

      // Crisp clear-crystal bottom 1/3 strip (reverse + clear indicator)
      const clr = ctx.createLinearGradient(0, h * 0.66, 0, h);
      clr.addColorStop(0, '#DCE3EA');
      clr.addColorStop(0.5, '#F5F7FA');
      clr.addColorStop(1, '#B4BEC8');
      ctx.fillStyle = clr;
      ctx.fillRect(0, h * 0.66, w, h * 0.34);

      // Fine ruby bottom rim under clear bar (matches real Tiba 2 close-up!)
      ctx.fillStyle = '#9E0E0E';
      ctx.fillRect(0, h * 0.9, w, h * 0.1);

      // Vertical fluted ridges (signature look in Khodro45 rear studio photo!)
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 2;
      for (let x = 10; x < w; x += 12) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
    } else {
      // Iconic Tondar L90 E2 tall vertical pyramid lamp (exact match to real Logan photo!)
      // Top red ribbed brake/tail, middle-inner amber triangle turn, bottom-inner white oval reverse!
      const red = ctx.createLinearGradient(0, 0, w, h);
      red.addColorStop(0, '#C81414');
      red.addColorStop(0.6, '#A80E0E');
      red.addColorStop(1, '#840A0A');
      ctx.fillStyle = red;
      ctx.fillRect(0, 0, w, h);

      // Middle-inner bright amber turn signal block
      const amb = ctx.createLinearGradient(w * 0.36, h * 0.34, w, h * 0.64);
      amb.addColorStop(0, '#D97706');
      amb.addColorStop(0.5, '#F59E0B');
      amb.addColorStop(1, '#B45309');
      ctx.fillStyle = amb;
      ctx.beginPath();
      ctx.roundRect(w * 0.36, h * 0.35, w * 0.6, h * 0.28, 14);
      ctx.fill();

      // Bottom-inner crisp white rounded-oval reverse lens
      const rev = ctx.createLinearGradient(0, h * 0.68, 0, h * 0.92);
      rev.addColorStop(0, '#E2E8F0');
      rev.addColorStop(0.5, '#FFFFFF');
      rev.addColorStop(1, '#CBD5E1');
      ctx.fillStyle = rev;
      ctx.beginPath();
      ctx.roundRect(w * 0.3, h * 0.69, w * 0.6, h * 0.23, 24);
      ctx.fill();

      // Fresnel grid sparkle lines
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1.6;
      for (let x = 8; x < w; x += 10) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 8; y < h; y += 12) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    }

    // Crisp black perimeter gasket border
    ctx.strokeStyle = '#14171B';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.restore();
  });
}

/** Realistic rear windshield horizontal defroster heating wire texture. */
function getRearDefrostTex(): THREE.CanvasTexture | null {
  return makeTex('ir_rear_defrost', 256, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    // Dark ceramic frit border
    ctx.strokeStyle = 'rgba(15, 19, 24, 0.92)';
    ctx.lineWidth = 12;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    // Fine copper/brown defroster wires
    ctx.strokeStyle = 'rgba(110, 72, 46, 0.35)';
    ctx.lineWidth = 1.2;
    for (let y = 20; y < h - 16; y += 9) {
      ctx.beginPath();
      ctx.moveTo(16, y);
      ctx.lineTo(w - 16, y);
      ctx.stroke();
    }
  });
}

/** Authentic front alloy wheel / wheel-cover texture + rubber tire sidewall markings. */
function getTireSidewallTex(): THREE.CanvasTexture | null {
  return makeTex('ir_tire_sidewall', 256, 256, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.fillStyle = '#181B1F';
    ctx.fillRect(0, 0, w, h);
    // Subtle radial rubber sheen rings
    for (const [r, col, lw] of [
      [120, '#22262C', 6],
      [108, '#14171A', 3],
      [96, '#262B32', 4],
      [82, '#1A1E23', 3],
    ] as const) {
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Fine tread-shoulder ticks
    ctx.strokeStyle = '#101215';
    ctx.lineWidth = 2;
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 116, cy + Math.sin(a) * 116);
      ctx.lineTo(cx + Math.cos(a) * 127, cy + Math.sin(a) * 127);
      ctx.stroke();
    }
  });
}

/** Realistic dashboard instrument gauge cluster texture visible through cabin glass. */
function getDashClusterTex(): THREE.CanvasTexture | null {
  return makeTex('ir_dash_cluster', 256, 84, (ctx, w, h) => {
    ctx.fillStyle = '#111418';
    ctx.fillRect(0, 0, w, h);
    for (const [cx, r] of [
      [68, 30],
      [154, 32],
      [218, 19],
    ] as const) {
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, h / 2, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#F97316';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, h / 2);
      ctx.lineTo(cx - r * 0.55, h / 2 + r * 0.4);
      ctx.stroke();
    }
  });
}

// ---------------------------------------------------------------------------
// Geometry sculpting helpers
// ---------------------------------------------------------------------------

/** Normalizes planar UVs of a ShapeGeometry or ExtrudeGeometry cleanly to [0..1]×[0..1]. */
function normalizePlanarUVs(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const dx = Math.max(1e-5, bb.max.x - bb.min.x);
  const dy = Math.max(1e-5, bb.max.y - bb.min.y);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) - bb.min.x) / dx, (pos.getY(i) - bb.min.y) / dy);
  }
  uv.needsUpdate = true;
  return geo;
}

/** Builds a shaped 3D lens/grille plaque in local (u, v) facing +Z with normalized [0..1] UVs. */
function makeShapedPlaqueGeo(
  pts: Array<[number, number]>,
  depth: number,
  bevel = 0.008,
): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.7,
    bevelSegments: 1,
    curveSegments: 8,
  });
  return normalizePlanarUVs(geo);
}

/** Builds a smooth curved quad grid bridging 4 corner points (great for windshields & curved rear glass!). */
function makeCurvedGlassGeo(
  xBot: number,
  yBot: number,
  wBot: number,
  xTop: number,
  yTop: number,
  wTop: number,
  bowX: number,
  segU = 10,
  segV = 4,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const halfW = (wBot * (1 - v) + wTop * v) * 0.5;
    const baseX = xBot * (1 - v) + xTop * v;
    const baseY = yBot * (1 - v) + yTop * v;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const s = u * 2 - 1; // -1..+1 along Z
      const z = s * halfW;
      // Realistic aerodynamic wrap-around curvature (edges sweep back!)
      const arch = 1 - s * s;
      const x = baseX + bowX * arch * (1 - 0.18 * v);
      const y = baseY + 0.018 * arch * Math.sin(v * Math.PI);
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }
  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Builds a double-curved crowned automotive roof panel (no flat cardboard slab!). */
function makeDomedRoofGeo(
  xRear: number,
  xFront: number,
  yEdge: number,
  wRear: number,
  wFront: number,
  crownY: number,
  thick = 0.044,
  segX = 10,
  segZ = 8,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const addLayer = (yOff: number) => {
    const base = positions.length / 3;
    for (let ix = 0; ix <= segX; ix++) {
      const tx = ix / segX;
      const x = xRear + (xFront - xRear) * tx;
      const hw = ((wRear * (1 - tx) + wFront * tx) * 0.5) * (yOff < 0 ? 0.99 : 1);
      const longArch = Math.sin(tx * Math.PI);
      for (let iz = 0; iz <= segZ; iz++) {
        const tz = iz / segZ;
        const sz = tz * 2 - 1;
        const latArch = 1 - sz * sz;
        const y = yEdge + yOff + crownY * (0.68 * latArch + 0.32 * longArch * (0.4 + 0.6 * latArch));
        positions.push(x, y, sz * hw);
      }
    }
    return base;
  };
  const top = addLayer(0);
  const bot = addLayer(-thick);
  const st = segZ + 1;
  for (let ix = 0; ix < segX; ix++) {
    for (let iz = 0; iz < segZ; iz++) {
      const a = top + ix * st + iz;
      indices.push(a, a + 1, a + st, a + 1, a + st + 1, a + st);
      const b = bot + ix * st + iz;
      indices.push(b, b + st, b + 1, b + 1, b + st, b + st + 1);
    }
  }
  // Stitch perimeter edges
  for (let ix = 0; ix < segX; ix++) {
    const tL = top + ix * st;
    const bL = bot + ix * st;
    indices.push(tL, tL + st, bL, bL, tL + st, bL + st);
    const tR = top + ix * st + segZ;
    const bR = bot + ix * st + segZ;
    indices.push(tR, bR, tR + st, bR, bR + st, tR + st);
  }
  for (let iz = 0; iz < segZ; iz++) {
    const tB = top + iz;
    const bB = bot + iz;
    indices.push(tB, bB, tB + 1, bB, bB + 1, tB + 1);
    const tF = top + segX * st + iz;
    const bF = bot + segX * st + iz;
    indices.push(tF, tF + 1, bF, bF, tF + 1, bF + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Builds a smooth curved wrap-around strip/bumper band blending seamlessly from fender width (`sideHalfW`) to nose/tail width (`endHalfW`). */
function makeWrapBandGeo(
  endSign: 1 | -1,
  endX: number,
  wrapBackLen: number,
  yCenter: number,
  height: number,
  endHalfW: number,
  cornerRadius: number,
  thick = 0.045,
  bow = 0.055,
  segCorner = 6,
  sideHalfW?: number,
): THREE.BufferGeometry {
  const outerSideW = sideHalfW ?? endHalfW;
  const innerW = Math.max(0.1, endHalfW - cornerRadius);
  const startX = endX - endSign * wrapBackLen;
  const cornerX = endX - endSign * cornerRadius;
  const pts: Array<[number, number]> = [];
  // Taper side wrap smoothly from fender outerSideW into bumper corner endHalfW
  for (let i = 0; i <= 3; i++) {
    const t = i / 3;
    const x = startX + (cornerX - startX) * t;
    const z = -(outerSideW * (1 - t * t) + endHalfW * (t * t));
    pts.push([x, z]);
  }
  for (let i = 1; i <= segCorner; i++) {
    const a = (i / segCorner) * (Math.PI / 2);
    pts.push([cornerX + endSign * Math.sin(a) * cornerRadius, -innerW - Math.cos(a) * cornerRadius]);
  }
  for (let i = 1; i < 6; i++) {
    const t = (i / 6) * 2 - 1;
    const z = t * innerW;
    const x = endX + endSign * bow * (1 - t * t);
    pts.push([x, z]);
  }
  for (let i = 0; i <= segCorner; i++) {
    const a = (i / segCorner) * (Math.PI / 2);
    pts.push([cornerX + endSign * Math.cos(a) * cornerRadius, innerW + Math.sin(a) * cornerRadius]);
  }
  for (let i = 1; i <= 3; i++) {
    const t = i / 3;
    const x = cornerX + (startX - cornerX) * t;
    const s = 1 - t;
    const z = outerSideW * (1 - s * s) + endHalfW * (s * s);
    pts.push([x, z]);
  }

  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  for (let i = pts.length - 1; i >= 0; i--) {
    const [px, pz] = pts[i];
    const inZ = pz * (1 - thick / Math.max(0.3, Math.abs(pz)));
    const inX = px - endSign * thick * (Math.abs(pz) < innerW + 0.02 ? 1 : 0.45);
    shape.lineTo(inX, inZ);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: Math.min(0.012, height * 0.16),
    bevelSize: 0.008,
    bevelSegments: 1,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, yCenter + height * 0.5, 0);
  geo.computeVertexNormals();
  return geo;
}

/** Applies authentic automotive 3D body sculpting (nose/tail taper, door barrel, sill tuck, hood crown). */
function sculptBodyShell(
  geo: THREE.BufferGeometry,
  params: {
    halfL: number;
    halfW: number;
    frontAxleX: number;
    rearAxleX: number;
    clr: number;
    beltY: number;
    noseTaper: number;
    tailTaper: number;
    sillTuck: number;
    shoulderTuck: number;
    hoodCrown: number;
  },
): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const {
    halfL,
    halfW,
    frontAxleX,
    rearAxleX,
    clr,
    beltY,
    noseTaper,
    tailTaper,
    sillTuck,
    shoulderTuck,
    hoodCrown,
  } = params;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    let zScale = 1.0;

    // Plan-view front nose taper (forward of front wheel center)
    if (x > frontAxleX - 0.1) {
      const t = Math.max(0, Math.min(1, (x - (frontAxleX - 0.1)) / Math.max(0.25, halfL - (frontAxleX - 0.1))));
      zScale *= 1 - t * t * noseTaper;
    }
    // Plan-view rear tail taper (behind rear wheel center)
    if (x < rearAxleX + 0.1) {
      const t = Math.max(0, Math.min(1, (rearAxleX + 0.1 - x) / Math.max(0.25, halfL + rearAxleX + 0.1)));
      zScale *= 1 - t * t * tailTaper;
    }
    // Lower rocker sill tuck-under
    if (y < clr + 0.24) {
      const t = Math.max(0, Math.min(1, (clr + 0.24 - y) / 0.24));
      zScale *= 1 - t * t * sillTuck;
    }
    // Gentle inward shoulder tumblehome near beltline
    if (y > beltY - 0.22) {
      const t = Math.max(0, Math.min(1, (y - (beltY - 0.22)) / 0.24));
      zScale *= 1 - t * t * shoulderTuck;
    }

    z *= zScale;

    // Gentle transverse hood/trunk crown along Z near top surfaces
    if (y > beltY - 0.26) {
      const zn = Math.min(1, Math.abs(z) / Math.max(0.3, halfW));
      const crownFactor = (1 - zn * zn) * Math.max(0, Math.min(1, (y - (beltY - 0.26)) / 0.24));
      y += hoodCrown * crownFactor;
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Builds a photo-accurate wheel assembly with rubber sidewall texture, brake disc, caliper & authentic OEM alloy spokes. */
function buildOEMWheel(
  kind: NewIranCarKind,
  radius: number,
  width: number,
  sideSign: -1 | 1,
  ghost: boolean,
  castShadow: boolean,
): THREE.Group {
  const spin = new THREE.Group();
  const swTex = getTireSidewallTex();

  const treadMat = new THREE.MeshStandardMaterial({
    color: '#171A1E',
    roughness: 0.9,
    metalness: 0.03,
    transparent: ghost,
    opacity: ghost ? 0.54 : 1,
  });
  const sidewallMat = new THREE.MeshStandardMaterial({
    color: '#22262C',
    ...(swTex ? { map: swTex } : {}),
    roughness: 0.84,
    metalness: 0.04,
    transparent: ghost,
    opacity: ghost ? 0.54 : 1,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#DCE2E8',
    roughness: 0.22,
    metalness: 0.84,
    transparent: ghost,
    opacity: ghost ? 0.56 : 1,
  });
  const rimDarkMat = new THREE.MeshStandardMaterial({
    color: '#2A2F36',
    roughness: 0.6,
    metalness: 0.5,
    transparent: ghost,
    opacity: ghost ? 0.45 : 1,
  });
  const rotorMat = new THREE.MeshStandardMaterial({
    color: '#7E8690',
    roughness: 0.36,
    metalness: 0.82,
    transparent: ghost,
    opacity: ghost ? 0.4 : 1,
  });

  // Main tire tread aligned on Z (spins cleanly via rotation.z!)
  const tread = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width * 0.82, 22),
    treadMat,
  );
  tread.rotation.x = Math.PI / 2;
  tread.castShadow = castShadow;
  spin.add(tread);

  // Bulged rounded tire sidewall shoulders
  const swCyl = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.955, radius * 0.955, width, 22),
    [treadMat, sidewallMat, sidewallMat],
  );
  swCyl.rotation.x = Math.PI / 2;
  spin.add(swCyl);

  const rimR = radius * (kind === 'peugeot_pars' || kind === 'samand' ? 0.64 : 0.61);
  // Dark inner wheel well barrel
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(rimR * 0.96, rimR * 0.96, width * 0.92, 18),
    rimDarkMat,
  );
  barrel.rotation.x = Math.PI / 2;
  spin.add(barrel);

  // Inner brake rotor disc
  const rotor = new THREE.Mesh(
    new THREE.CylinderGeometry(rimR * 0.74, rimR * 0.74, 0.02, 14),
    rotorMat,
  );
  rotor.rotation.x = Math.PI / 2;
  rotor.position.z = sideSign * (width * 0.34);
  spin.add(rotor);

  // Outer machined alloy rim lip
  const outerZ = sideSign * (width * 0.485);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(rimR * 0.96, 0.016, 6, 20), rimMat);
  lip.position.z = outerZ;
  spin.add(lip);

  // OEM alloy spoke pattern matching real reference photos!
  // - Peugeot Pars ELX: 5 twin cross/star spokes (رینگ صلیبی / دوبل پارس)
  // - Samand LX: 10 crisp slim radial spokes (رینگ ۱۰ پره سمند LX)
  // - Tiba 2: 6 wide tapered sculpted spokes / 8-slot SAIPA alloy
  // - Tondar L90 E2: 6 paired narrow twin-spokes (12 total — iconic L90 E2 factory alloy!)
  const hubR = rimR * (kind === 'tiba2' ? 0.3 : 0.25);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(hubR, hubR * 1.08, 0.026, 12), rimMat);
  hub.rotation.x = Math.PI / 2;
  hub.position.z = outerZ - sideSign * 0.002;
  spin.add(hub);

  const centerCap = new THREE.Mesh(
    new THREE.CylinderGeometry(hubR * 0.42, hubR * 0.42, 0.03, 10),
    rimDarkMat,
  );
  centerCap.rotation.x = Math.PI / 2;
  centerCap.position.z = outerZ;
  spin.add(centerCap);

  const spokeLen = rimR * 0.84;
  if (kind === 'peugeot_pars') {
    // 5 twin-spoke ELX star alloy
    const geo = new THREE.BoxGeometry(spokeLen, 0.019, 0.018);
    for (let i = 0; i < 5; i++) {
      const baseA = (i / 5) * Math.PI * 2;
      for (const d of [-0.17, 0.17]) {
        const a = baseA + d;
        const sp = new THREE.Mesh(geo, rimMat);
        sp.position.set(Math.cos(a) * spokeLen * 0.49, Math.sin(a) * spokeLen * 0.49, outerZ - sideSign * 0.006);
        sp.rotation.z = a;
        spin.add(sp);
      }
    }
  } else if (kind === 'samand') {
    // 10-spoke Samand LX OEM alloy (matches real side studio photo!)
    const geo = new THREE.BoxGeometry(spokeLen, 0.02, 0.018);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const sp = new THREE.Mesh(geo, rimMat);
      sp.position.set(Math.cos(a) * spokeLen * 0.49, Math.sin(a) * spokeLen * 0.49, outerZ - sideSign * 0.006);
      sp.rotation.z = a;
      spin.add(sp);
    }
  } else if (kind === 'tiba2') {
    // 6-spoke sporty SAIPA Tiba 2 EX alloy (matches real silver & white reference photos!)
    const geo = new THREE.BoxGeometry(spokeLen, 0.031, 0.018);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const sp = new THREE.Mesh(geo, rimMat);
      sp.position.set(Math.cos(a) * spokeLen * 0.49, Math.sin(a) * spokeLen * 0.49, outerZ - sideSign * 0.005);
      sp.rotation.z = a;
      spin.add(sp);
    }
  } else {
    // 6 paired narrow twin-spokes = 12 spokes (iconic Renault Tondar 90 E2 factory alloy!)
    const geo = new THREE.BoxGeometry(spokeLen, 0.014, 0.018);
    for (let i = 0; i < 6; i++) {
      const baseA = (i / 6) * Math.PI * 2;
      for (const d of [-0.14, 0.14]) {
        const a = baseA + d;
        const sp = new THREE.Mesh(geo, rimMat);
        sp.position.set(Math.cos(a) * spokeLen * 0.49, Math.sin(a) * spokeLen * 0.49, outerZ - sideSign * 0.006);
        sp.rotation.z = a;
        spin.add(sp);
      }
    }
  }

  return spin;
}

/**
 * Builds a flush sheared trapezoidal 3D pillar prism whose TOP edge lies strictly horizontal
 * at `yTop` (zero corner horns sticking above the roof!) and BOTTOM edge lies flush at `yBot`.
 */
function addMirroredPillar(
  parent: THREE.Group,
  xBotFront: number,
  xBotRear: number,
  yBot: number,
  zBotMag: number,
  xTopFront: number,
  xTopRear: number,
  yTop: number,
  zTopMag: number,
  thickZ: number,
  mat: THREE.Material,
  castShadow = false,
): void {
  const halfT = thickZ * 0.5;
  for (const sz of [-1, 1] as const) {
    const zoB = sz * (zBotMag + halfT);
    const ziB = sz * (zBotMag - halfT);
    const zoT = sz * (zTopMag + halfT);
    const ziT = sz * (zTopMag - halfT);
    // 8 vertices of flush hexahedron: bottom outer/inner front/rear, top outer/inner front/rear
    const v = new Float32Array([
      // 0..3 bottom
      xBotFront, yBot, zoB,
      xBotRear, yBot, zoB,
      xBotRear, yBot, ziB,
      xBotFront, yBot, ziB,
      // 4..7 top
      xTopFront, yTop, zoT,
      xTopRear, yTop, zoT,
      xTopRear, yTop, ziT,
      xTopFront, yTop, ziT,
    ]);
    const idx = sz === 1
      ? [
          0, 4, 1, 1, 4, 5, // outer (+Z)
          3, 2, 7, 2, 6, 7, // inner (-Z)
          0, 3, 4, 3, 7, 4, // front (+X)
          1, 5, 2, 2, 5, 6, // rear (-X)
          4, 7, 5, 5, 7, 6, // top
          0, 1, 3, 1, 2, 3, // bottom
        ]
      : [
          0, 1, 4, 1, 5, 4, // outer (-Z)
          3, 7, 2, 2, 7, 6, // inner (+Z)
          0, 4, 3, 3, 4, 7, // front (+X)
          1, 2, 5, 2, 6, 5, // rear (-X)
          4, 5, 7, 5, 6, 7, // top
          0, 3, 1, 1, 3, 2, // bottom
        ];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(v, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = castShadow;
    parent.add(m);
  }
}

/** Builds a thin arched fender-flare eyebrow wrapping around the upper wheel arch opening. */
function addFenderFlare(
  parent: THREE.Group,
  axleX: number,
  archCenterY: number,
  archR: number,
  halfW: number,
  flareWidth: number,
  flareProtrude: number,
  mat: THREE.Material,
): void {
  const shape = new THREE.Shape();
  const a0 = -Math.PI * 0.04;
  const a1 = Math.PI * 1.04;
  shape.absarc(0, 0, archR + flareWidth, a0, a1, false);
  shape.absarc(0, 0, archR - 0.005, a1, a0, true);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: flareProtrude,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 1,
    curveSegments: 12,
  });
  for (const sz of [-1, 1] as const) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(
      axleX,
      archCenterY,
      sz === 1 ? halfW - 0.012 : -halfW - flareProtrude + 0.012,
    );
    parent.add(m);
  }
}

// ---------------------------------------------------------------------------
// Photo-accurate per-model dimensional profiles (meters, calibrated to photos)
// ---------------------------------------------------------------------------
interface RealCarProfile {
  wheelRadius: number;
  wheelWidth: number;
  frontAxleFrac: number;
  rearAxleFrac: number;
  clearance: number;
  beltFrontY: number;
  beltRearY: number; // wedge slope upward toward rear (strong on Samand LX!)
  hoodFrontY: number;
  hoodRearY: number;
  roofEdgeY: number;
  roofCrownY: number;
  trunkFrontY: number;
  trunkRearY: number;
  hoodRearFrac: number;
  roofFrontFrac: number;
  roofRearFrac: number;
  trunkFrontFrac: number;
  cabinWidthFrac: number;
  roofWidthFrac: number;
  noseTaper: number;
  tailTaper: number;
  sillTuck: number;
  shoulderTuck: number;
  hoodCrown: number;
  bPillarBodyColor: boolean; // Tiba 2 & L90 have body-colored B-pillars!
  hasQuarterWindow: boolean; // Pars & Samand & Tiba 2 have rear door quarter glass; L90 does NOT!
  doorHandlesBodyColor: boolean; // Pars = body; Samand, Tiba 2, L90 = matte black!
  mirrorsBodyColor: boolean; // Pars & Samand = body; Tiba 2 & L90 = matte black!
  hasMirrorIndicator: boolean; // Pars ELX facelift indicator strip
  exhaustSide: -1 | 1; // -1 = left (-Z), +1 = right (+Z)
  fenderFlareProtrude: number;
  fenderFlareWidth: number;
  seatColor: string;
  dashColor: string;
  antennaLen: number;
  isHatchback: boolean;
}

const REAL_PROFILES: Record<NewIranCarKind, RealCarProfile> = {
  peugeot_pars: {
    // 4.50 × 1.70 × 1.41m — long sleek 405/406 sedan silhouette
    wheelRadius: 0.302,
    wheelWidth: 0.195,
    frontAxleFrac: 0.302,
    rearAxleFrac: -0.295,
    clearance: 0.16,
    beltFrontY: 0.835,
    beltRearY: 0.875,
    hoodFrontY: 0.655,
    hoodRearY: 0.835,
    roofEdgeY: 1.365,
    roofCrownY: 0.048,
    trunkFrontY: 0.885,
    trunkRearY: 0.84,
    hoodRearFrac: 0.168,
    roofFrontFrac: 0.032,
    roofRearFrac: -0.215,
    trunkFrontFrac: -0.352,
    cabinWidthFrac: 0.86,
    roofWidthFrac: 0.74,
    noseTaper: 0.088,
    tailTaper: 0.048,
    sillTuck: 0.04,
    shoulderTuck: 0.032,
    hoodCrown: 0.032,
    bPillarBodyColor: false,
    hasQuarterWindow: true,
    doorHandlesBodyColor: true,
    mirrorsBodyColor: true,
    hasMirrorIndicator: true,
    exhaustSide: -1, // real Pars ELX rear photo: left exhaust!
    fenderFlareProtrude: 0.012,
    fenderFlareWidth: 0.042,
    seatColor: '#C8BDAA', // cream/beige ELX cabin visible in rear photo!
    dashColor: '#2E2B27',
    antennaLen: 0.34,
    isHatchback: false,
  },
  samand: {
    // 4.41 × 1.72 × 1.46m — wide wedged IKCO Samand LX sedan
    wheelRadius: 0.308,
    wheelWidth: 0.2,
    frontAxleFrac: 0.304,
    rearAxleFrac: -0.292,
    clearance: 0.172,
    beltFrontY: 0.855,
    beltRearY: 0.94, // signature upward wedge beltline from real side photo!
    hoodFrontY: 0.675,
    hoodRearY: 0.855,
    roofEdgeY: 1.405,
    roofCrownY: 0.056,
    trunkFrontY: 0.955,
    trunkRearY: 0.915, // high crisp ducktail trunk edge!
    hoodRearFrac: 0.178,
    roofFrontFrac: 0.042,
    roofRearFrac: -0.195,
    trunkFrontFrac: -0.345,
    cabinWidthFrac: 0.865,
    roofWidthFrac: 0.745,
    noseTaper: 0.095,
    tailTaper: 0.058,
    sillTuck: 0.045,
    shoulderTuck: 0.035,
    hoodCrown: 0.036,
    bPillarBodyColor: false,
    hasQuarterWindow: true,
    doorHandlesBodyColor: false, // real Samand LX photos: matte black rectangular handles!
    mirrorsBodyColor: true,
    hasMirrorIndicator: false,
    exhaustSide: -1,
    fenderFlareProtrude: 0.016,
    fenderFlareWidth: 0.048,
    seatColor: '#C9C0AF', // light beige Samand LX seats!
    dashColor: '#36332F',
    antennaLen: 0.28,
    isHatchback: false,
  },
  tiba2: {
    // 3.93 × 1.64 × 1.48m — rounded compact 5-door Saipa Tiba 2 hatchback
    wheelRadius: 0.296,
    wheelWidth: 0.184,
    frontAxleFrac: 0.308,
    rearAxleFrac: -0.302,
    clearance: 0.165,
    beltFrontY: 0.855,
    beltRearY: 0.925,
    hoodFrontY: 0.625, // sleek sloped rounded Tiba nose!
    hoodRearY: 0.855,
    roofEdgeY: 1.418,
    roofCrownY: 0.062, // noticeably arched rounded roof!
    trunkFrontY: 0.915,
    trunkRearY: 0.835,
    hoodRearFrac: 0.165,
    roofFrontFrac: 0.015,
    roofRearFrac: -0.325, // true long hatchback roof!
    trunkFrontFrac: -0.452, // steep sloped hatch rear glass!
    cabinWidthFrac: 0.87,
    roofWidthFrac: 0.755,
    noseTaper: 0.092, // smooth rounded nose without awkward fender step!
    tailTaper: 0.064, // smooth rounded hatch rear corners!
    sillTuck: 0.038,
    shoulderTuck: 0.038,
    hoodCrown: 0.044,
    bPillarBodyColor: true, // real Tiba 2 photos: body-colored B-pillar!
    hasQuarterWindow: true,
    doorHandlesBodyColor: false, // black oval pull handles
    mirrorsBodyColor: false, // black rounded mirrors (matches white Khodro45 photo!)
    hasMirrorIndicator: false,
    exhaustSide: 1, // real Tiba 2 rear photos: exhaust on RIGHT (+Z)!
    fenderFlareProtrude: 0.014,
    fenderFlareWidth: 0.044,
    seatColor: '#484D54',
    dashColor: '#262A30',
    antennaLen: 0.4,
    isHatchback: true,
  },
  l90: {
    // 4.29 × 1.74 × 1.53m — tall boxy Renault Tondar 90 (Logan E2) sedan
    wheelRadius: 0.304,
    wheelWidth: 0.19,
    frontAxleFrac: 0.312,
    rearAxleFrac: -0.298,
    clearance: 0.182,
    beltFrontY: 0.905,
    beltRearY: 0.955,
    hoodFrontY: 0.725,
    hoodRearY: 0.905,
    roofEdgeY: 1.478,
    roofCrownY: 0.058, // tall, flat-crowned cabin!
    trunkFrontY: 1.005, // famously tall boxy Logan trunk!
    trunkRearY: 0.96,
    hoodRearFrac: 0.195,
    roofFrontFrac: 0.068,
    roofRearFrac: -0.228,
    trunkFrontFrac: -0.352,
    cabinWidthFrac: 0.88,
    roofWidthFrac: 0.785,
    noseTaper: 0.072,
    tailTaper: 0.042,
    sillTuck: 0.032,
    shoulderTuck: 0.028,
    hoodCrown: 0.028,
    bPillarBodyColor: true, // real Tondar 90 photos: wide body-colored B-pillar!
    hasQuarterWindow: false, // 2 big tall side windows only!
    doorHandlesBodyColor: false, // black oval lift handles
    mirrorsBodyColor: false, // black classic L90 wing mirrors
    hasMirrorIndicator: false,
    exhaustSide: -1, // real L90 rear photo: left exhaust!
    fenderFlareProtrude: 0.026, // iconic bold flared Logan wheel arches!
    fenderFlareWidth: 0.064,
    seatColor: '#474B52',
    dashColor: '#2B2F36',
    antennaLen: 0.44,
    isHatchback: false,
  },
};

/**
 * Builds a photo-accurate, sculpted, lightweight 3D model for:
 * - `peugeot_pars` — Peugeot Pars ELX (smoked/red 406 tails, body grille + lion, chrome-topped black bumper rub strips)
 * - `samand` — IKCO Samand LX (deep black V-grille + horse shield, wedge beltline, curved red/smoked wedge tails)
 * - `tiba2` — Saipa Tiba 2 Hatchback (teardrop headlamps, center black SAIPA grille, rounded hatch + corner lamps + center rear fog)
 * - `l90` — Renault Tondar 90 / L90 E2 (tall boxy Logan cabin, wide black upper bumper bands, diamond grille, pyramid 3-color tails)
 *
 * Coordinate convention matches `pride131Model.ts`: +X front, +Y up (tires grounded at y=0), -Z left/driver.
 */
export function buildIranCarModel(
  kind: NewIranCarKind,
  opts: Pride131BuildOptions,
): Pride131BuildResult {
  const spec = CAR_SPECS[kind];
  const prof = REAL_PROFILES[kind];

  const L = Math.max(3.1, opts.lengthM || spec.lengthM);
  const W = Math.max(1.42, opts.widthM || spec.widthM);
  const hScale = Math.max(0.86, Math.min(1.16, L / spec.lengthM));

  const paintHex = opts.paintHex ?? opts.color ?? spec.defaultColor;
  const trimHex = opts.trimHex ?? opts.accent ?? spec.defaultAccent;
  const ghost = Boolean(opts.ghost);
  const castShadow = opts.castShadow ?? !ghost;
  const mood: LightingMood = opts.mood ?? 'day';
  const isNight = mood === 'night';
  const isSunset = mood === 'sunset';
  const lightsOn = isNight || isSunset;

  const paintCol = new THREE.Color(paintHex);
  const hsl = { h: 0, s: 0, l: 0 };
  paintCol.getHSL(hsl);
  const isMetallic = hsl.l > 0.12 && hsl.l < 0.85;

  // Glossy automotive clearcoat paint (matching real factory finish & pride131Model.ts!)
  const paintMat = ghost
    ? new THREE.MeshStandardMaterial({
        color: paintHex,
        roughness: 0.25,
        metalness: 0.14,
        transparent: true,
        opacity: 0.54,
      })
    : new THREE.MeshPhysicalMaterial({
        color: paintHex,
        roughness: isMetallic ? 0.2 : 0.22,
        metalness: isMetallic ? 0.44 : 0.08,
        clearcoat: 0.82,
        clearcoatRoughness: 0.13,
      });

  const paintSubtleMat = new THREE.MeshStandardMaterial({
    color: paintCol.clone().multiplyScalar(0.95),
    roughness: 0.28,
    metalness: isMetallic ? 0.36 : 0.08,
    transparent: ghost,
    opacity: ghost ? 0.54 : 1,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: trimHex,
    roughness: 0.78,
    metalness: 0.05,
    transparent: ghost,
    opacity: ghost ? 0.5 : 1,
  });
  const blackPlasticMat = new THREE.MeshStandardMaterial({
    color: '#191C21',
    roughness: 0.8,
    metalness: 0.06,
    transparent: ghost,
    opacity: ghost ? 0.5 : 1,
  });
  const darkRecessMat = new THREE.MeshStandardMaterial({
    color: '#0F1216',
    roughness: 0.94,
    metalness: 0.04,
    transparent: ghost,
    opacity: ghost ? 0.45 : 1,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#E6ECF2',
    roughness: 0.14,
    metalness: 0.94,
    transparent: ghost,
    opacity: ghost ? 0.55 : 1,
  });
  const exhaustMat = new THREE.MeshStandardMaterial({
    color: '#88909A',
    roughness: 0.34,
    metalness: 0.84,
    transparent: ghost,
    opacity: ghost ? 0.5 : 1,
  });
  const seamMat = new THREE.MeshBasicMaterial({
    color: '#252A32',
    transparent: true,
    opacity: ghost ? 0.28 : 0.68,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });

  // Authentic factory light-tinted automotive glass (shows detailed cabin interior!)
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#344E52',
    roughness: 0.07,
    metalness: 0.22,
    transparent: true,
    opacity: ghost ? 0.24 : 0.48,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const defrostTex = getRearDefrostTex();
  const rearGlassMat = new THREE.MeshStandardMaterial({
    color: '#2F484C',
    ...(defrostTex ? { map: defrostTex } : {}),
    roughness: 0.08,
    metalness: 0.22,
    transparent: true,
    opacity: ghost ? 0.24 : 0.54,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const dashMat = new THREE.MeshStandardMaterial({
    color: prof.dashColor,
    roughness: 0.86,
    metalness: 0.04,
    transparent: ghost,
    opacity: ghost ? 0.3 : 1,
  });
  const seatMat = new THREE.MeshStandardMaterial({
    color: prof.seatColor,
    roughness: 0.9,
    metalness: 0.02,
    transparent: ghost,
    opacity: ghost ? 0.3 : 1,
  });
  const headlinerMat = new THREE.MeshStandardMaterial({
    color: '#D5CFC2',
    roughness: 0.94,
    transparent: ghost,
    opacity: ghost ? 0.2 : 1,
  });

  // Animated light materials (controlled live by world3d.ts during braking, reversing & drifting!)
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: '#C81919',
    roughness: 0.16,
    metalness: 0.1,
    emissive: new THREE.Color('#FF1E1E'),
    emissiveIntensity: ghost ? 0.08 : isNight ? 0.68 : 0.26,
    transparent: ghost,
    opacity: ghost ? 0.6 : 1,
  });
  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: '#DDE4EC',
    roughness: 0.16,
    metalness: 0.1,
    emissive: new THREE.Color('#FFFFFF'),
    emissiveIntensity: 0,
    transparent: true,
    opacity: ghost ? 0.35 : kind === 'peugeot_pars' || kind === 'samand' ? 0.32 : 0.72,
  });
  const amberMat = new THREE.MeshStandardMaterial({
    color: '#E07B16',
    roughness: 0.22,
    metalness: 0.08,
    emissive: new THREE.Color('#F59E0B'),
    emissiveIntensity: isNight ? 0.32 : 0.08,
    transparent: ghost,
    opacity: ghost ? 0.56 : 1,
  });
  const fogMat = new THREE.MeshStandardMaterial({
    color: kind === 'samand' ? '#FDE047' : '#F4F7FA',
    roughness: 0.14,
    metalness: 0.18,
    emissive: new THREE.Color(kind === 'samand' ? '#FACC15' : '#FFF4D4'),
    emissiveIntensity: ghost ? 0.08 : isNight ? 1.5 : isSunset ? 0.7 : 0.12,
    transparent: ghost,
    opacity: ghost ? 0.6 : 1,
  });

  const makeHeadlightMat = (isLeft: boolean) => {
    const tex = getHeadlightTex(kind, isLeft);
    return new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      ...(tex ? { map: tex } : {}),
      roughness: 0.1,
      metalness: 0.18,
      emissive: new THREE.Color(lightsOn ? '#FFF5DC' : '#DCE4EC'),
      emissiveIntensity: ghost ? 0.08 : isNight ? 1.85 : isSunset ? 0.85 : 0.08,
      transparent: ghost,
      opacity: ghost ? 0.6 : 1,
    });
  };
  const hlLeftMat = makeHeadlightMat(true);
  const hlRightMat = makeHeadlightMat(false);

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const halfL = L * 0.5;
  const halfW = W * 0.5;
  const wheelR = prof.wheelRadius * hScale;
  const wheelW = prof.wheelWidth;
  const frontAxleX = L * prof.frontAxleFrac;
  const rearAxleX = L * prof.rearAxleFrac;
  const halfTrackZ = halfW - wheelW * 0.44;

  const clr = prof.clearance * hScale;
  const beltFrontY = prof.beltFrontY * hScale;
  const beltRearY = prof.beltRearY * hScale;
  const hoodFrontY = prof.hoodFrontY * hScale;
  const hoodRearY = prof.hoodRearY * hScale;
  const roofEdgeY = prof.roofEdgeY * hScale;
  const roofCrownY = prof.roofCrownY * hScale;
  const trunkFrontY = prof.trunkFrontY * hScale;
  const trunkRearY = prof.trunkRearY * hScale;

  const hoodRearX = L * prof.hoodRearFrac;
  const roofFrontX = L * prof.roofFrontFrac;
  const roofRearX = L * prof.roofRearFrac;
  const trunkFrontX = L * prof.trunkFrontFrac;
  const cabinW = W * prof.cabinWidthFrac;
  const roofW = W * prof.roofWidthFrac;

  // -------------------------------------------------------------------------
  // 1. Sculpted 3D Lower Body Shell with circular wheel-arch cutouts & flares
  // -------------------------------------------------------------------------
  const archR = wheelR + 0.056;
  const archCenterY = wheelR + 0.008;
  const bevel = 0.04;
  const coreDepth = Math.max(0.4, W - bevel * 2);

  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-halfL + 0.09, clr + 0.055);
  bodyShape.lineTo(rearAxleX - archR, clr);
  bodyShape.absarc(rearAxleX, archCenterY, archR, Math.PI * 1.04, -Math.PI * 0.04, true);
  bodyShape.lineTo(frontAxleX - archR, clr);
  bodyShape.absarc(frontAxleX, archCenterY, archR, Math.PI * 1.04, -Math.PI * 0.04, true);
  bodyShape.lineTo(halfL - 0.1, clr + 0.04);

  // Authentic nose profile per car!
  if (kind === 'tiba2') {
    // Rounded sloped egg-like Tiba 2 nose
    bodyShape.quadraticCurveTo(halfL + 0.005, clr + 0.18, halfL - 0.02, hoodFrontY - 0.08);
    bodyShape.quadraticCurveTo(halfL - 0.05, hoodFrontY + 0.04, halfL - 0.24, hoodFrontY + 0.08);
    bodyShape.quadraticCurveTo((halfL - 0.24 + hoodRearX) * 0.5, (hoodFrontY + hoodRearY) * 0.5 + 0.04, hoodRearX, hoodRearY);
  } else if (kind === 'peugeot_pars') {
    // Sleek low long Pars 406 nose
    bodyShape.quadraticCurveTo(halfL - 0.01, clr + 0.15, halfL - 0.02, hoodFrontY - 0.04);
    bodyShape.quadraticCurveTo(halfL - 0.04, hoodFrontY + 0.02, halfL - 0.16, hoodFrontY + 0.035);
    bodyShape.lineTo(hoodRearX, hoodRearY);
  } else if (kind === 'samand') {
    // Bold wedged Samand LX nose dipping gently down to V-grille
    bodyShape.quadraticCurveTo(halfL - 0.01, clr + 0.15, halfL - 0.015, hoodFrontY - 0.03);
    bodyShape.quadraticCurveTo(halfL - 0.04, hoodFrontY + 0.025, halfL - 0.18, hoodFrontY + 0.05);
    bodyShape.lineTo(hoodRearX, hoodRearY);
  } else {
    // Crisp upright Tondar L90 nose
    bodyShape.quadraticCurveTo(halfL - 0.005, clr + 0.16, halfL - 0.015, hoodFrontY - 0.03);
    bodyShape.quadraticCurveTo(halfL - 0.035, hoodFrontY + 0.018, halfL - 0.12, hoodFrontY + 0.03);
    bodyShape.lineTo(hoodRearX, hoodRearY);
  }

  // Waist / beltline + trunk / hatchback tail!
  if (prof.isHatchback) {
    bodyShape.lineTo(trunkFrontX + 0.07, beltRearY);
    bodyShape.quadraticCurveTo(-halfL + 0.05, trunkRearY + 0.04, -halfL + 0.025, trunkRearY - 0.08);
    bodyShape.quadraticCurveTo(-halfL - 0.005, clr + 0.24, -halfL + 0.09, clr + 0.055);
  } else if (kind === 'samand') {
    // Upward wedge to crisp high ducktail lip
    bodyShape.lineTo(trunkFrontX, trunkFrontY);
    bodyShape.lineTo(-halfL + 0.07, trunkRearY + 0.015);
    bodyShape.lineTo(-halfL + 0.03, trunkRearY - 0.12);
    bodyShape.quadraticCurveTo(-halfL + 0.01, clr + 0.2, -halfL + 0.09, clr + 0.055);
  } else if (kind === 'l90') {
    // Famously tall upright boxy Logan trunk!
    bodyShape.lineTo(trunkFrontX, trunkFrontY);
    bodyShape.lineTo(-halfL + 0.055, trunkRearY);
    bodyShape.lineTo(-halfL + 0.02, trunkRearY - 0.18);
    bodyShape.quadraticCurveTo(-halfL + 0.01, clr + 0.2, -halfL + 0.09, clr + 0.055);
  } else {
    // Classic long Peugeot Pars trunk deck
    bodyShape.lineTo(trunkFrontX, trunkFrontY);
    bodyShape.lineTo(-halfL + 0.06, trunkRearY);
    bodyShape.quadraticCurveTo(-halfL + 0.015, trunkRearY - 0.04, -halfL + 0.015, trunkRearY - 0.16);
    bodyShape.quadraticCurveTo(-halfL + 0.01, clr + 0.18, -halfL + 0.09, clr + 0.055);
  }

  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: coreDepth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.72,
    bevelSegments: 2,
    curveSegments: 10,
  });
  bodyGeo.translate(0, 0, -coreDepth * 0.5);
  sculptBodyShell(bodyGeo, {
    halfL,
    halfW,
    frontAxleX,
    rearAxleX,
    clr,
    beltY: (beltFrontY + beltRearY) * 0.5,
    noseTaper: prof.noseTaper,
    tailTaper: prof.tailTaper,
    sillTuck: prof.sillTuck,
    shoulderTuck: prof.shoulderTuck,
    hoodCrown: prof.hoodCrown,
  });
  const bodyMesh = new THREE.Mesh(bodyGeo, paintMat);
  bodyMesh.castShadow = castShadow;
  bodyMesh.receiveShadow = !ghost;
  bodyGroup.add(bodyMesh);

  // Sculpted wheel-arch eyebrow fender flares (especially prominent on Tondar L90!)
  addFenderFlare(
    bodyGroup,
    frontAxleX,
    archCenterY,
    archR,
    halfW * 0.992,
    prof.fenderFlareWidth,
    prof.fenderFlareProtrude,
    paintMat,
  );
  addFenderFlare(
    bodyGroup,
    rearAxleX,
    archCenterY,
    archR,
    halfW * 0.992,
    prof.fenderFlareWidth,
    prof.fenderFlareProtrude,
    paintMat,
  );

  // Dark underbody floor pan & recessed inner wheel-well liners
  const underPan = new THREE.Mesh(
    new THREE.BoxGeometry(L * 0.86, 0.08, W * 0.72),
    darkRecessMat,
  );
  underPan.position.set(0, clr + 0.04, 0);
  bodyGroup.add(underPan);

  const wellGeo = new THREE.CylinderGeometry(
    archR - 0.005,
    archR - 0.005,
    wheelW + 0.09,
    14,
    1,
    false,
    0,
    Math.PI,
  );
  for (const ax of [frontAxleX, rearAxleX]) {
    for (const sz of [-1, 1] as const) {
      const well = new THREE.Mesh(wellGeo, darkRecessMat);
      well.rotation.z = Math.PI / 2;
      well.rotation.y = Math.PI / 2;
      well.position.set(ax, archCenterY, sz * (halfTrackZ - 0.04));
      bodyGroup.add(well);
    }
  }

  // Hood twin character creases + black windshield cowl + twin washer nozzles
  const hoodStartX = hoodRearX + 0.04;
  const hoodEndX = halfL - 0.16;
  const hoodLen = hoodEndX - hoodStartX;
  const hoodMidX = (hoodStartX + hoodEndX) * 0.5;
  const hoodMidY = (hoodFrontY + hoodRearY) * 0.5 + prof.hoodCrown * 0.68 + 0.015;
  const hoodSlope = Math.atan2(hoodRearY - hoodFrontY, hoodLen);
  for (const sz of [-1, 1] as const) {
    // Hood side shut-line seam
    const hSeam = new THREE.Mesh(new THREE.BoxGeometry(hoodLen * 0.96, 0.008, 0.012), seamMat);
    hSeam.position.set(hoodMidX, hoodMidY - 0.012, sz * halfW * (kind === 'tiba2' ? 0.76 : 0.82));
    hSeam.rotation.z = -hoodSlope;
    hSeam.rotation.y = sz * (kind === 'tiba2' ? 0.12 : 0.055);
    bodyGroup.add(hSeam);

    // Sculpted V-lines on Samand & Tiba 2 hoods (visible in real front 3/4 photos!)
    if (kind === 'samand' || kind === 'tiba2') {
      const rib = new THREE.Mesh(
        new THREE.BoxGeometry(hoodLen * 0.82, 0.018, 0.042),
        paintSubtleMat,
      );
      rib.position.set(hoodMidX, hoodMidY + 0.014, sz * W * (kind === 'tiba2' ? 0.19 : 0.23));
      rib.rotation.z = -hoodSlope;
      rib.rotation.y = sz * (kind === 'tiba2' ? 0.16 : 0.095);
      bodyGroup.add(rib);
    }

    // Windshield washer spray nozzles
    const noz = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.012, 0.018), blackPlasticMat);
    noz.position.set(hoodRearX + 0.14, hoodRearY + prof.hoodCrown * 0.82 + 0.008, sz * 0.28);
    bodyGroup.add(noz);
  }
  // Black plastic wiper cowl grille panel at base of windshield
  const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, cabinW * 0.96), blackPlasticMat);
  cowl.position.set(hoodRearX - 0.01, hoodRearY + 0.018, 0);
  bodyGroup.add(cowl);

  // -------------------------------------------------------------------------
  // 2. Open Glazed Greenhouse: Domed Roof, Curved Windshields, Side Windows & True Pillars
  // -------------------------------------------------------------------------
  const roofMesh = new THREE.Mesh(
    makeDomedRoofGeo(
      roofRearX - 0.02,
      roofFrontX + 0.02,
      roofEdgeY,
      roofW * (kind === 'tiba2' ? 0.96 : 0.99),
      roofW,
      roofCrownY,
      0.042,
    ),
    paintMat,
  );
  roofMesh.castShadow = castShadow;
  roofMesh.receiveShadow = !ghost;
  bodyGroup.add(roofMesh);

  // Light headliner underside visible inside cabin
  const liner = new THREE.Mesh(
    new THREE.PlaneGeometry(Math.max(0.5, roofFrontX - roofRearX - 0.08), roofW * 0.86),
    headlinerMat,
  );
  liner.rotation.x = Math.PI / 2;
  liner.position.set((roofFrontX + roofRearX) * 0.5, roofEdgeY - 0.025, 0);
  bodyGroup.add(liner);

  // Dark roof drip-channel trim rails running front-to-back
  const roofSpanX = Math.max(0.5, roofFrontX - roofRearX);
  for (const sz of [-1, 1] as const) {
    const drip = new THREE.Mesh(new THREE.BoxGeometry(roofSpanX, 0.014, 0.02), blackPlasticMat);
    drip.position.set((roofFrontX + roofRearX) * 0.5, roofEdgeY + roofCrownY * 0.3, sz * (roofW * 0.45));
    bodyGroup.add(drip);
  }

  // Curved aerodynamic front windshield (+ black rubber perimeter seal)
  const wsGeo = makeCurvedGlassGeo(
    hoodRearX - 0.01,
    hoodRearY + 0.01,
    cabinW * 0.94,
    roofFrontX + 0.015,
    roofEdgeY - 0.012,
    roofW * 0.95,
    0.055,
  );
  bodyGroup.add(new THREE.Mesh(wsGeo, glassMat));

  // Top & bottom black ceramic frit header bar on front windshield
  const wsTopSeal = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.022, roofW * 0.97), blackPlasticMat);
  wsTopSeal.position.set(roofFrontX + 0.025, roofEdgeY - 0.012, 0);
  bodyGroup.add(wsTopSeal);

  // Curved rear windshield with real defroster heater lines
  const rwBaseY = prof.isHatchback ? beltRearY + 0.025 : trunkFrontY + 0.008;
  const rwGeo = makeCurvedGlassGeo(
    trunkFrontX + 0.015,
    rwBaseY,
    cabinW * (prof.isHatchback ? 0.88 : 0.92),
    roofRearX - 0.015,
    roofEdgeY - 0.018,
    roofW * (prof.isHatchback ? 0.9 : 0.94),
    -0.05,
  );
  bodyGroup.add(new THREE.Mesh(rwGeo, rearGlassMat));

  // Side transparent glass panels (continuous flush tinted pane per side, framed by 3D pillars!)
  const makeSideGlass = (sz: -1 | 1) => {
    const zBot = sz * (cabinW * 0.486);
    const zTop = sz * (roofW * 0.486);
    const positions = new Float32Array([
      hoodRearX - 0.04, beltFrontY + 0.01, zBot,
      roofFrontX + 0.01, roofEdgeY - 0.02, zTop,
      roofRearX - 0.01, roofEdgeY - 0.02, zTop,
      trunkFrontX + 0.05, beltRearY + 0.01, zBot,
    ]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setIndex(sz === 1 ? [0, 3, 1, 1, 3, 2] : [0, 1, 3, 1, 2, 3]);
    g.computeVertexNormals();
    return new THREE.Mesh(g, glassMat);
  };
  bodyGroup.add(makeSideGlass(-1), makeSideGlass(1));

  // Painted / black roof cant-rails (arched side upper window frames!)
  const archSpanX = roofFrontX - roofRearX;
  for (const sz of [-1, 1] as const) {
    const rail = new THREE.Mesh(
      new RoundedBoxGeometry(archSpanX + 0.09, 0.044, 0.052, 1, 0.012),
      paintMat,
    );
    rail.position.set((roofFrontX + roofRearX) * 0.5, roofEdgeY - 0.014, sz * (roofW * 0.495));
    bodyGroup.add(rail);

    // Lower rubber window beltline weather-strip (black hairline at base of side glass)
    const beltLen = hoodRearX - trunkFrontX - 0.02;
    const beltSlope = Math.atan2(beltFrontY - beltRearY, beltLen);
    const weather = new THREE.Mesh(new THREE.BoxGeometry(beltLen, 0.024, 0.026), blackPlasticMat);
    weather.position.set(
      (hoodRearX + trunkFrontX) * 0.5,
      (beltFrontY + beltRearY) * 0.5 + 0.012,
      sz * (cabinW * 0.495),
    );
    weather.rotation.z = beltSlope;
    bodyGroup.add(weather);
  }

  // Real-photo accurate FLUSH A, B, Quarter & C pillars (top edge strictly horizontal = zero roof horns!)
  const bPillarMat = prof.bPillarBodyColor ? paintMat : blackPlasticMat;
  const bX =
    kind === 'tiba2'
      ? (roofFrontX + roofRearX) * 0.5 + 0.14
      : kind === 'l90'
        ? (roofFrontX + roofRearX) * 0.5 + 0.04
        : (roofFrontX + roofRearX) * 0.5 + 0.02;
  const bHalf = (kind === 'l90' ? 0.115 : kind === 'tiba2' ? 0.088 : 0.076) * 0.5;
  const bBaseY = beltFrontY + (beltRearY - beltFrontY) * ((hoodRearX - bX) / (hoodRearX - trunkFrontX));
  const pTopY = roofEdgeY - 0.004;

  // A-pillar (flush painted pillar merging seamlessly into domed roof edge)
  addMirroredPillar(
    bodyGroup,
    hoodRearX + 0.04, hoodRearX - 0.055, beltFrontY - 0.02, cabinW * 0.492,
    roofFrontX + 0.035, roofFrontX - 0.055, pTopY, roofW * 0.492,
    0.056, paintMat, castShadow,
  );
  // B-pillar (black on Pars & Samand; BODY-COLORED on Tiba 2 & L90!)
  addMirroredPillar(
    bodyGroup,
    bX + bHalf, bX - bHalf, bBaseY - 0.015, cabinW * 0.49,
    bX - 0.02 + bHalf * 0.92, bX - 0.02 - bHalf * 0.92, pTopY, roofW * 0.49,
    0.046, bPillarMat,
  );
  if (prof.bPillarBodyColor) {
    addMirroredPillar(
      bodyGroup,
      bX + bHalf + 0.014, bX - bHalf - 0.014, bBaseY - 0.015, cabinW * 0.486,
      bX - 0.02 + bHalf + 0.014, bX - 0.02 - bHalf - 0.014, pTopY, roofW * 0.486,
      0.024, blackPlasticMat,
    );
  }
  // Rear-door triangular quarter-glass divider bar (Pars, Samand, Tiba 2)
  if (prof.hasQuarterWindow) {
    const qTopX = kind === 'tiba2' ? roofRearX + 0.25 : roofRearX + 0.08;
    const qBotX = kind === 'tiba2' ? qTopX + 0.02 : qTopX - 0.06;
    addMirroredPillar(
      bodyGroup,
      qBotX + 0.016, qBotX - 0.016, beltRearY - 0.01, cabinW * 0.488,
      qTopX + 0.016, qTopX - 0.016, pTopY, roofW * 0.488,
      0.026, blackPlasticMat,
    );
  }
  // C-pillar (wide flush trapezoidal sail panel — extra-wide signature L90, sleek wedged Samand, thick hatch Tiba 2!)
  const cBotW = kind === 'l90' ? 0.34 : kind === 'samand' ? 0.28 : kind === 'tiba2' ? 0.28 : 0.23;
  const cTopW = kind === 'l90' ? 0.2 : kind === 'samand' ? 0.16 : kind === 'tiba2' ? 0.16 : 0.14;
  addMirroredPillar(
    bodyGroup,
    trunkFrontX + cBotW, trunkFrontX - 0.01, beltRearY - 0.025, cabinW * 0.494,
    roofRearX + cTopW - 0.02, roofRearX - 0.02, pTopY, roofW * 0.492,
    0.064, paintMat, castShadow,
  );

  // Slanted classic front-center roof radio antenna (all 4 Iranian cars have it right above the windshield!)
  const antBase = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.022, 0.02, 8), blackPlasticMat);
  antBase.position.set(roofFrontX - 0.08, roofEdgeY + roofCrownY * 0.72, 0);
  const antRod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.004, 0.007, prof.antennaLen, 6),
    blackPlasticMat,
  );
  antRod.position.set(
    roofFrontX - 0.08 - prof.antennaLen * 0.34,
    roofEdgeY + roofCrownY * 0.72 + prof.antennaLen * 0.36,
    0,
  );
  antRod.rotation.z = 0.74;
  bodyGroup.add(antBase, antRod);

  // Tiba 2 hatchback integrated roof spoiler + centered 3rd brake light bar
  if (kind === 'tiba2') {
    const wing = new THREE.Mesh(
      new RoundedBoxGeometry(0.16, 0.052, roofW * 0.98, 2, 0.018),
      paintMat,
    );
    wing.position.set(roofRearX - 0.045, roofEdgeY + 0.005, 0);
    wing.rotation.z = 0.2;
    bodyGroup.add(wing);
    const thirdStop = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.026, 0.34), brakeLightMat);
    thirdStop.position.set(roofRearX - 0.12, roofEdgeY + 0.008, 0);
    bodyGroup.add(thirdStop);
  } else {
    // High-mount 3rd brake light inside bottom of rear windshield (Pars, Samand, L90)
    const shelfStop = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.028, 0.22), brakeLightMat);
    shelfStop.position.set(trunkFrontX + 0.14, trunkFrontY + 0.04, 0);
    bodyGroup.add(shelfStop);
  }

  // -------------------------------------------------------------------------
  // 3. Detailed Visible Cabin Interior + Animated Left-Hand Steering Wheel
  // -------------------------------------------------------------------------
  // Matte dark interior cabin deck covering the extruded lower shell top so body paint never peeks inside 1st-person!
  const cabinDeckLen = Math.max(1.1, hoodRearX - trunkFrontX - 0.14);
  const cabinDeck = new THREE.Mesh(
    new THREE.BoxGeometry(cabinDeckLen, 0.03, cabinW * 0.91),
    darkRecessMat,
  );
  cabinDeck.position.set(
    (hoodRearX + trunkFrontX) * 0.5,
    (beltFrontY + beltRearY) * 0.5 - 0.008,
    0,
  );
  cabinDeck.rotation.z = -Math.atan2(beltRearY - beltFrontY, Math.max(0.5, hoodRearX - trunkFrontX));
  bodyGroup.add(cabinDeck);

  // Sculpted upper dashboard cowl & driver instrument binnacle hood
  const swZ = -cabinW * 0.24;
  const dash = new THREE.Mesh(
    new RoundedBoxGeometry(0.36, 0.19, cabinW * 0.9, 1, 0.028),
    dashMat,
  );
  dash.position.set(hoodRearX - 0.2, beltFrontY + 0.055, 0);
  const gaugeHood = new THREE.Mesh(
    new RoundedBoxGeometry(0.24, 0.115, 0.42, 1, 0.025),
    dashMat,
  );
  gaugeHood.position.set(hoodRearX - 0.23, beltFrontY + 0.145, swZ);
  // Center multimedia / air-vent bezel strip for authentic cockpit feel
  const centerDash = new THREE.Mesh(
    new THREE.BoxGeometry(0.055, 0.145, 0.28),
    darkRecessMat,
  );
  centerDash.position.set(hoodRearX - 0.375, beltFrontY + 0.082, 0);
  const stereoDisplay = new THREE.Mesh(
    new THREE.PlaneGeometry(0.18, 0.055),
    new THREE.MeshBasicMaterial({ color: '#38BDF8', transparent: true, opacity: ghost ? 0.2 : 0.72 }),
  );
  stereoDisplay.rotation.y = -Math.PI / 2;
  stereoDisplay.position.set(hoodRearX - 0.404, beltFrontY + 0.088, 0);
  bodyGroup.add(dash, gaugeHood, centerDash, stereoDisplay);

  // Glowing instrument gauge cluster dial texture seated cleanly in front of the dash binnacle!
  const clTex = getDashClusterTex();
  const cluster = new THREE.Mesh(
    new THREE.PlaneGeometry(0.34, 0.095),
    new THREE.MeshBasicMaterial({
      ...(clTex ? { map: clTex } : { color: '#1F2937' }),
      transparent: ghost,
      opacity: ghost ? 0.3 : 0.98,
    }),
  );
  cluster.rotation.y = -Math.PI / 2;
  cluster.position.set(hoodRearX - 0.354, beltFrontY + 0.142, swZ);
  bodyGroup.add(cluster);

  // Raised center console tunnel, gear shifter knob & handbrake lever
  const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.12, 0.19), dashMat);
  consoleBox.position.set(bX + 0.18, beltFrontY - 0.02, 0);
  const shifter = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.014, 0.16, 6), blackPlasticMat);
  shifter.position.set(hoodRearX - 0.48, beltFrontY + 0.06, 0);
  shifter.rotation.z = -0.14;
  const shiftKnob = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), chromeMat);
  shiftKnob.position.set(hoodRearX - 0.465, beltFrontY + 0.14, 0);
  bodyGroup.add(consoleBox, shifter, shiftKnob);

  // Front sculpted bucket seats + headrests + rear bench + headrests
  let driverHeadrest: THREE.Object3D | undefined;
  for (const sz of [-1, 1] as const) {
    const sBack = new THREE.Mesh(
      new RoundedBoxGeometry(0.13, 0.46, 0.44, 1, 0.03),
      seatMat,
    );
    sBack.position.set(bX - 0.06, beltFrontY + 0.08, sz * cabinW * 0.24);
    sBack.rotation.z = 0.2;
    const hr = new THREE.Mesh(new RoundedBoxGeometry(0.085, 0.155, 0.21, 1, 0.028), seatMat);
    hr.position.set(bX - 0.13, beltFrontY + 0.355, sz * cabinW * 0.24);
    if (sz === -1) {
      hr.name = 'driver_headrest';
      driverHeadrest = hr;
    }
    bodyGroup.add(sBack, hr);

    const rHr = new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.13, 0.2, 1, 0.025), seatMat);
    rHr.position.set(roofRearX + 0.06, beltRearY + 0.25, sz * cabinW * 0.26);
    bodyGroup.add(rHr);
  }
  const rearBench = new THREE.Mesh(
    new RoundedBoxGeometry(0.14, 0.38, cabinW * 0.82, 1, 0.03),
    seatMat,
  );
  rearBench.position.set(roofRearX + 0.12, beltRearY + 0.04, 0);
  rearBench.rotation.z = 0.22;
  bodyGroup.add(rearBench);

  // Rear-view mirror (with mounting stem & reflective glass face) + folded sun visors along roof header
  const rvmStem = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.055, 0.018), blackPlasticMat);
  rvmStem.position.set(roofFrontX + 0.025, roofEdgeY - 0.055, 0);
  const rvm = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.045, 0.185, 1, 0.008), blackPlasticMat);
  rvm.position.set(roofFrontX + 0.015, roofEdgeY - 0.095, 0);
  const rvmGlass = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.035, 0.168), chromeMat);
  rvmGlass.position.set(roofFrontX - 0.002, roofEdgeY - 0.095, 0);
  bodyGroup.add(rvmStem, rvm, rvmGlass);

  // Driver steering column + tilted ergonomic steering wheel (-Z = left; pivot.position.z < 0 preserved!)
  const swX = hoodRearX - 0.45;
  const swY = beltFrontY + 0.128;
  const steerCol = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.16, 8), blackPlasticMat);
  steerCol.rotation.z = Math.PI / 2 + 0.3;
  steerCol.position.set(swX + 0.08, swY - 0.025, swZ);
  bodyGroup.add(steerCol);

  const steerTiltHolder = new THREE.Group();
  steerTiltHolder.position.set(swX, swY, 0);
  steerTiltHolder.rotation.z = -0.3;
  const steeringWheelPivot = new THREE.Group();
  steeringWheelPivot.position.set(0, 0, swZ);
  const swRim = new THREE.Mesh(new THREE.TorusGeometry(0.148, 0.018, 7, 20), blackPlasticMat);
  swRim.rotation.y = Math.PI / 2;
  const swBar = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.032, 0.275), blackPlasticMat);
  const swLow = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.125, 0.038), blackPlasticMat);
  swLow.position.y = -0.068;
  const swHub = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.034, 10), dashMat);
  swHub.rotation.z = Math.PI / 2;
  const swEmblem = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.024, 0.032), chromeMat);
  swEmblem.position.set(-0.019, 0.003, 0);
  // Crisp 12-o'clock top drift/centering stripe on wheel rim (super helpful for counter-steering in 1P!)
  const swTopMark = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.034, 0.026), amberMat);
  swTopMark.position.set(0, 0.148, 0);
  steeringWheelPivot.add(swRim, swBar, swLow, swHub, swEmblem, swTopMark);
  steerTiltHolder.add(steeringWheelPivot);
  bodyGroup.add(steerTiltHolder);

  // Front windshield wipers (+ real Tiba 2 rear hatch wiper pointing left->right!)
  for (const wz of [-0.26, 0.19]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.015, 0.44), blackPlasticMat);
    arm.position.set(hoodRearX - 0.01, hoodRearY + 0.038, wz);
    arm.rotation.y = 0.24;
    bodyGroup.add(arm);
  }
  if (kind === 'tiba2') {
    // Matches real Tiba 2 rear photo: pivot center-left, blade sweeping right across rear glass!
    const rwHub = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.025, 8), blackPlasticMat);
    rwHub.rotation.z = Math.PI / 2;
    rwHub.position.set(trunkFrontX - 0.015, rwBaseY + 0.025, -0.06);
    const rwBlade = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.024, 0.38), blackPlasticMat);
    rwBlade.position.set(trunkFrontX - 0.024, rwBaseY + 0.065, 0.12);
    rwBlade.rotation.x = -0.14;
    bodyGroup.add(rwHub, rwBlade);
  }

  // -------------------------------------------------------------------------
  // 4. Exterior Side Body Details (Rub Strips, Seams, Handles, Mirrors, Fuel Flap)
  // -------------------------------------------------------------------------
  const sideSpan = Math.max(0.8, frontAxleX - rearAxleX - archR * 1.92);
  const sideMidX = (frontAxleX + rearAxleX) * 0.5;
  const rubY =
    kind === 'peugeot_pars'
      ? clr + 0.34
      : kind === 'samand'
        ? clr + 0.29
        : kind === 'tiba2'
          ? clr + 0.25
          : clr + 0.29;
  const rubH =
    kind === 'peugeot_pars' ? 0.066 : kind === 'samand' ? 0.056 : kind === 'tiba2' ? 0.044 : 0.04;
  const handleMat = prof.doorHandlesBodyColor ? paintMat : blackPlasticMat;
  const mirrorShellMat = prof.mirrorsBodyColor ? paintMat : blackPlasticMat;

  for (const sz of [-1, 1] as const) {
    const sideZ = sz * (halfW + 0.002);

    // Door rub strip molding (black horizontal protective strip matching all 4 real photos!)
    const strip = new THREE.Mesh(
      new RoundedBoxGeometry(sideSpan, rubH, 0.022, 1, 0.006),
      trimMat,
    );
    strip.position.set(sideMidX, rubY, sideZ);
    bodyGroup.add(strip);

    // On Peugeot Pars, front & rear mini fender rub strip segments align seamlessly with bumpers!
    if (kind === 'peugeot_pars') {
      const fSeg = new THREE.Mesh(new THREE.BoxGeometry(0.14, rubH, 0.02), trimMat);
      fSeg.position.set(frontAxleX - archR - 0.075, rubY, sideZ);
      const rSeg = new THREE.Mesh(new THREE.BoxGeometry(0.12, rubH, 0.02), trimMat);
      rSeg.position.set(rearAxleX + archR + 0.065, rubY, sideZ);
      bodyGroup.add(fSeg, rSeg);
    }

    // Subtle dark rocker sill accent along bottom edge
    const rocker = new THREE.Mesh(new THREE.BoxGeometry(sideSpan + 0.05, 0.036, 0.016), blackPlasticMat);
    rocker.position.set(sideMidX, clr + 0.022, sz * (halfW * (1 - prof.sillTuck) + 0.002));
    bodyGroup.add(rocker);

    // Crisp door shut-line panel seams (front door edge, center B-pillar gap, rear door edge)
    const fDoorX = frontAxleX - archR - 0.05;
    const rDoorX = rearAxleX + archR + 0.04;
    for (const dx of [fDoorX, bX, rDoorX]) {
      const tBelt = Math.max(0, Math.min(1, (hoodRearX - dx) / Math.max(0.2, hoodRearX - trunkFrontX)));
      const topY = beltFrontY + (beltRearY - beltFrontY) * tBelt - 0.02;
      const seamH = Math.max(0.2, topY - clr - 0.06);
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.009, seamH, 0.008), seamMat);
      seam.position.set(dx, clr + 0.05 + seamH * 0.5, sideZ);
      bodyGroup.add(seam);
    }

    // Authentic door handles (positioned near B-pillar & rear door trailing edge)
    const hFrontX = bX + 0.13;
    const hRearX = kind === 'tiba2' ? rDoorX + 0.16 : rDoorX + 0.2;
    const hYFront = beltFrontY - 0.125;
    const hYRear = beltRearY - (kind === 'samand' ? 0.145 : 0.125);
    for (const [hx, hy] of [
      [hFrontX, hYFront],
      [hRearX, hYRear],
    ] as const) {
      // Dark fingernail recess backing
      const recess = new THREE.Mesh(
        new THREE.BoxGeometry(0.115, 0.042, 0.008),
        darkRecessMat,
      );
      recess.position.set(hx, hy - 0.006, sz * (halfW - 0.002));
      const handle = new THREE.Mesh(
        new RoundedBoxGeometry(
          kind === 'l90' || kind === 'tiba2' ? 0.12 : 0.135,
          kind === 'samand' ? 0.038 : 0.03,
          0.028,
          1,
          0.01,
        ),
        handleMat,
      );
      handle.position.set(hx, hy, sz * (halfW + 0.01));
      bodyGroup.add(recess, handle);
    }

    // Small keyhole dot under front door handle
    const lockDot = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.01, 6), chromeMat);
    lockDot.rotation.x = Math.PI / 2;
    lockDot.position.set(hFrontX, hYFront - 0.042, sz * (halfW + 0.004));
    bodyGroup.add(lockDot);

    // Side fender turn-signal repeater (amber on Pars/Samand, clear-amber on Tiba 2/L90)
    const rep = new THREE.Mesh(
      new RoundedBoxGeometry(0.055, 0.022, 0.014, 1, 0.005),
      kind === 'tiba2' || kind === 'l90' ? reverseLightMat : amberMat,
    );
    rep.position.set(
      frontAxleX - archR - 0.14,
      beltFrontY - (kind === 'samand' ? 0.15 : 0.18),
      sideZ,
    );
    bodyGroup.add(rep);

    // Sculpted side wing mirrors mounted on corner triangle of front door window!
    const mirX = hoodRearX - 0.13;
    const mirY = beltFrontY + 0.085;
    const tri = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.03), blackPlasticMat);
    tri.position.set(mirX + 0.02, mirY - 0.015, sz * (cabinW * 0.495));
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.042, 0.095), blackPlasticMat);
    stalk.position.set(mirX, mirY - 0.012, sz * (halfW * 0.94 + 0.04));
    const cap = new THREE.Mesh(
      new RoundedBoxGeometry(0.115, 0.105, 0.175, 2, 0.032),
      mirrorShellMat,
    );
    cap.position.set(mirX - 0.018, mirY + 0.01, sz * (halfW + 0.098));
    cap.rotation.y = sz * -0.14;
    const mirFace = new THREE.Mesh(new THREE.PlaneGeometry(0.145, 0.078), chromeMat);
    mirFace.rotation.y = -Math.PI / 2;
    mirFace.position.set(mirX - 0.076, mirY + 0.01, sz * (halfW + 0.098));
    bodyGroup.add(tri, stalk, cap, mirFace);

    if (prof.hasMirrorIndicator) {
      const mInd = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.018, 0.13), reverseLightMat);
      mInd.position.set(mirX + 0.036, mirY + 0.008, sz * (halfW + 0.105));
      bodyGroup.add(mInd);
    }
  }

  // Fuel filler door flap on right (+Z) rear quarter panel (exact match to Samand & L90 photos!)
  const fuelFlap = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.14, 0.008), seamMat);
  fuelFlap.position.set(rearAxleX - 0.18, beltRearY - 0.2, halfW + 0.001);
  const fuelInner = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.125, 0.01), paintMat);
  fuelInner.position.set(rearAxleX - 0.18, beltRearY - 0.2, halfW + 0.001);
  bodyGroup.add(fuelFlap, fuelInner);

  // Shared license plate & emblem materials
  const plateTex = getIranPlateTex(kind);
  const plateMat = new THREE.MeshStandardMaterial({
    color: '#F6F7F9',
    ...(plateTex ? { map: plateTex } : {}),
    roughness: 0.34,
    metalness: 0.12,
    transparent: ghost,
    opacity: ghost ? 0.56 : 1,
  });
  const embTex = getEmblemTex(kind);
  const embMat = embTex
    ? new THREE.MeshBasicMaterial({ map: embTex, transparent: true, opacity: ghost ? 0.56 : 1 })
    : chromeMat;

  const addRearChromeText = (label: string, x: number, y: number, z: number, widthM: number) => {
    const tex = getChromeTextTex(label);
    if (!tex) return;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(widthM, widthM * 0.185),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: ghost ? 0.5 : 0.96 }),
    );
    m.rotation.y = -Math.PI / 2;
    m.position.set(x, y, z);
    bodyGroup.add(m);
  };

  // Helper to place a front (+X) or rear (-X) shaped plaque symmetrically
  const frontHalfW = halfW * (1 - prof.noseTaper * 0.94);
  const rearHalfW = halfW * (1 - prof.tailTaper * 0.94);
  const grilleTex = getFrontGrilleTex(kind, paintHex);
  const grilleMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    ...(grilleTex ? { map: grilleTex } : { color: '#161A1F' }),
    roughness: kind === 'peugeot_pars' ? 0.28 : 0.55,
    metalness: kind === 'l90' ? 0.25 : 0.1,
    transparent: ghost,
    opacity: ghost ? 0.56 : 1,
  });

  // -------------------------------------------------------------------------
  // 5. MODEL-SPECIFIC PHOTO-ACCURATE FRONT & REAR FASCIAS!
  // -------------------------------------------------------------------------
  if (kind === 'peugeot_pars') {
    // === PEUGEOT PARS ELX FRONT (exact match to white ELX photos!) ===
    // Wrap-around sculpted front bumper blending seamlessly into front fender width
    const fBumpH = 0.34 * hScale;
    const fBumpY = clr + fBumpH * 0.5 + 0.015;
    bodyGroup.add(
      new THREE.Mesh(
        makeWrapBandGeo(1, halfL + 0.015, 0.48, fBumpY, fBumpH, frontHalfW + 0.012, 0.22, 0.06, 0.055, 6, halfW * 0.99),
        paintMat,
      ),
    );
    // Signature thick black wrap-around bumper impact strip + slim CHROME upper trim line!
    bodyGroup.add(
      new THREE.Mesh(
        makeWrapBandGeo(1, halfL + 0.025, 0.5, fBumpY + fBumpH * 0.28, 0.068, frontHalfW + 0.022, 0.22, 0.036, 0.058, 6, halfW * 1.004),
        blackPlasticMat,
      ),
    );
    bodyGroup.add(
      new THREE.Mesh(
        makeWrapBandGeo(1, halfL + 0.028, 0.48, fBumpY + fBumpH * 0.39, 0.014, frontHalfW + 0.024, 0.22, 0.026, 0.058, 6, halfW * 1.006),
        chromeMat,
      ),
    );

    // Wide trapezoidal lower black air dam with horizontal bars + plate mounted on top half
    const damPts: Array<[number, number]> = [
      [-0.46, 0.09], [0.46, 0.09], [0.39, -0.09], [-0.39, -0.09],
    ];
    const dam = new THREE.Mesh(makeShapedPlaqueGeo(damPts, 0.025, 0.006), darkRecessMat);
    dam.name = 'front_airdam';
    dam.rotation.y = Math.PI / 2;
    dam.position.set(halfL + 0.064, clr + 0.145, 0);
    bodyGroup.add(dam);
    for (const dy of [-0.035, 0.015]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.012, 0.78), blackPlasticMat);
      bar.position.set(halfL + 0.091, clr + 0.145 + dy, 0);
      bodyGroup.add(bar);
    }

    // Front Iranian plate right across upper edge of black air dam (exact match to photo 2!)
    const fPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.108), plateMat);
    fPlate.name = 'front_plate';
    fPlate.rotation.y = Math.PI / 2;
    fPlate.position.set(halfL + 0.104, clr + 0.188, 0);
    bodyGroup.add(fPlate);

    // Angled trapezoid crystal fog lamps flanking the air dam
    for (const sz of [-1, 1] as const) {
      const fPts: Array<[number, number]> = sz === 1
        ? [[-0.08, 0.032], [0.09, 0.038], [0.07, -0.032], [-0.07, -0.032]]
        : [[-0.09, 0.038], [0.08, 0.032], [0.07, -0.032], [-0.07, -0.032]];
      const fog = new THREE.Mesh(makeShapedPlaqueGeo(fPts, 0.022, 0.005), fogMat);
      fog.name = sz === -1 ? 'front_fog_L' : 'front_fog_R';
      fog.rotation.y = Math.PI / 2 - sz * 0.2;
      fog.position.set(halfL + 0.044, clr + 0.145, sz * (frontHalfW - 0.21));
      bodyGroup.add(fog);
    }

    // Body-colored Peugeot Pars front grille with twin dark horizontal slots + center black/chrome Lion shield!
    const hlY = hoodFrontY - 0.078;
    const grPts: Array<[number, number]> = [
      [-0.36, 0.065], [0.36, 0.065], [0.32, -0.062], [-0.32, -0.062],
    ];
    const grille = new THREE.Mesh(makeShapedPlaqueGeo(grPts, 0.026, 0.006), grilleMat);
    grille.name = 'front_grille';
    grille.rotation.y = Math.PI / 2;
    grille.position.set(halfL + 0.018, hlY - 0.002, 0);
    bodyGroup.add(grille);

    const fEmb = new THREE.Mesh(new THREE.PlaneGeometry(0.105, 0.115), embMat);
    fEmb.name = 'front_emblem';
    fEmb.rotation.y = Math.PI / 2;
    fEmb.position.set(halfL + 0.056, hlY - 0.002, 0);
    bodyGroup.add(fEmb);

    // Iconic 406/Pars narrow swept trapezoidal crystal headlights (slanted inward edge!)
    for (const sz of [-1, 1] as const) {
      const isLeft = sz === -1;
      const pts: Array<[number, number]> = isLeft
        ? [[-0.22, -0.068], [0.19, -0.068], [0.21, 0.055], [-0.15, 0.068]]
        : [[-0.21, 0.055], [0.15, 0.068], [0.22, -0.068], [-0.19, -0.068]];
      const hl = new THREE.Mesh(makeShapedPlaqueGeo(pts, 0.028, 0.006), isLeft ? hlLeftMat : hlRightMat);
      hl.name = isLeft ? 'headlight_L' : 'headlight_R';
      hl.rotation.y = Math.PI / 2 - sz * 0.14;
      hl.position.set(halfL + 0.004, hlY, sz * (frontHalfW - 0.24));
      bodyGroup.add(hl);
    }

    // === PEUGEOT PARS ELX REAR (exact match to silver ELX rear photo!) ===
    const rBumpH = 0.34 * hScale;
    const rBumpY = clr + rBumpH * 0.5 + 0.025;
    bodyGroup.add(
      new THREE.Mesh(
        makeWrapBandGeo(-1, -halfL - 0.01, 0.48, rBumpY, rBumpH, rearHalfW + 0.012, 0.2, 0.055, 0.038, 6, halfW * 0.992),
        paintMat,
      ),
    );
    // Thick black wrap-around rear bumper strip + thin chrome upper line + chrome corner inserts!
    bodyGroup.add(
      new THREE.Mesh(
        makeWrapBandGeo(-1, -halfL - 0.02, 0.5, rBumpY + rBumpH * 0.28, 0.068, rearHalfW + 0.022, 0.2, 0.034, 0.042, 6, halfW * 1.006),
        blackPlasticMat,
      ),
    );
    bodyGroup.add(
      new THREE.Mesh(
        makeWrapBandGeo(-1, -halfL - 0.023, 0.48, rBumpY + rBumpH * 0.39, 0.014, rearHalfW + 0.024, 0.2, 0.026, 0.042, 6, halfW * 1.008),
        chromeMat,
      ),
    );
    for (const sz of [-1, 1] as const) {
      const cornerChrome = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.036, 0.16), chromeMat);
      cornerChrome.position.set(-halfL - 0.038, rBumpY + rBumpH * 0.28, sz * (rearHalfW - 0.095));
      bodyGroup.add(cornerChrome);
    }
    // 4 subtle parking sensor dots along black rear bumper strip
    for (const pz of [-0.52, -0.2, 0.2, 0.52]) {
      const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.012, 8), darkRecessMat);
      dot.rotation.z = Math.PI / 2;
      dot.position.set(-halfL - 0.072, rBumpY + rBumpH * 0.28, pz);
      bodyGroup.add(dot);
    }

    // Recessed trapezoidal rear license plate pocket + body-colored upper brow!
    const tailY = trunkRearY - 0.135;
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.145, 0.62), paintSubtleMat);
    pocket.position.set(-halfL - 0.018, tailY + 0.005, 0);
    const brow = new THREE.Mesh(new RoundedBoxGeometry(0.026, 0.026, 0.64, 1, 0.007), paintMat);
    brow.position.set(-halfL - 0.024, tailY + 0.086, 0);
    const rPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.108), plateMat);
    rPlate.name = 'rear_plate';
    rPlate.rotation.y = -Math.PI / 2;
    rPlate.position.set(-halfL - 0.038, tailY + 0.005, 0);
    const trunkBtn = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.028, 0.042), chromeMat);
    trunkBtn.position.set(-halfL - 0.026, tailY - 0.088, 0);
    bodyGroup.add(pocket, brow, rPlate, trunkBtn);

    // Center Peugeot Lion shield (mounted ABOVE the license-plate brow!) + left PEUGEOT + right PARS ELX!
    const rEmb = new THREE.Mesh(new THREE.PlaneGeometry(0.088, 0.096), embMat);
    rEmb.name = 'rear_emblem';
    rEmb.rotation.y = -Math.PI / 2;
    rEmb.position.set(-halfL - 0.042, trunkRearY - 0.005, 0);
    bodyGroup.add(rEmb);
    addRearChromeText('PEUGEOT', -halfL - 0.036, trunkRearY - 0.015, -(rearHalfW - 0.26), 0.22);
    addRearChromeText('PARS ELX', -halfL - 0.036, trunkRearY - 0.015, rearHalfW - 0.27, 0.24);

    // Iconic Pars ELX two-tone smoked-top / ruby-red-bottom trapezoidal taillights!
    for (const sz of [-1, 1] as const) {
      const isLeft = sz === -1;
      const tlTex = getTaillightTex('peugeot_pars', isLeft);
      const tlMat = new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        ...(tlTex ? { map: tlTex } : { color: '#991B1B' }),
        roughness: 0.14,
        metalness: 0.16,
        emissive: new THREE.Color('#FF1E1E'),
        emissiveIntensity: isNight ? 0.35 : 0.08,
        transparent: ghost,
        opacity: ghost ? 0.6 : 1,
      });
      const pts: Array<[number, number]> = isLeft
        ? [[-0.2, -0.072], [0.2, -0.072], [0.145, 0.062], [-0.2, 0.076]]
        : [[-0.2, -0.072], [0.2, -0.072], [0.2, 0.076], [-0.145, 0.062]];
      const tl = new THREE.Mesh(makeShapedPlaqueGeo(pts, 0.026, 0.005), tlMat);
      tl.name = isLeft ? 'taillight_L' : 'taillight_R';
      tl.rotation.y = -Math.PI / 2 - sz * 0.06;
      tl.position.set(-halfL - 0.012, tailY - 0.002, sz * (rearHalfW - 0.235));
      bodyGroup.add(tl);

      // Live smoked upper strip (3D two-tone Pars ELX look!) + glowing brake & reverse strips!
      const smkTop = new THREE.Mesh(
        new THREE.BoxGeometry(0.008, 0.055, 0.31),
        new THREE.MeshStandardMaterial({
          color: '#1D2025',
          roughness: 0.12,
          metalness: 0.28,
          transparent: true,
          opacity: ghost ? 0.35 : 0.72,
        }),
      );
      smkTop.position.set(-halfL - 0.042, tailY + 0.032, sz * (rearHalfW - 0.235));
      smkTop.rotation.y = sz * -0.06;
      const bGlow = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.048, 0.31), brakeLightMat);
      bGlow.position.set(-halfL - 0.044, tailY - 0.035, sz * (rearHalfW - 0.235));
      bGlow.rotation.y = sz * -0.06;
      const rGlow = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.022, 0.15), reverseLightMat);
      rGlow.position.set(-halfL - 0.046, tailY + 0.022, sz * (rearHalfW - 0.29));
      rGlow.rotation.y = sz * -0.06;
      bodyGroup.add(smkTop, bGlow, rGlow);
    }
  } else if (kind === 'samand') {
    // === IKCO SAMAND LX FRONT (exact match to real white Samand LX photo!) ===
    const fBumpH = 0.33 * hScale;
    const fBumpY = clr + fBumpH * 0.5 + 0.015;
    bodyGroup.add(
      new THREE.Mesh(
        makeWrapBandGeo(1, halfL + 0.015, 0.48, fBumpY, fBumpH, frontHalfW + 0.012, 0.22, 0.058, 0.055, 6, halfW * 0.99),
        paintMat,
      ),
    );
    // Split left & right black rub strips on front bumper (interrupted by the deep central V-grille!)
    for (const sz of [-1, 1] as const) {
      const seg = new THREE.Mesh(new RoundedBoxGeometry(0.036, 0.058, 0.44, 1, 0.01), blackPlasticMat);
      seg.position.set(halfL + 0.056, fBumpY + fBumpH * 0.26, sz * (frontHalfW - 0.24));
      seg.rotation.y = sz * -0.18;
      const sideSeg = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.056, 0.026), blackPlasticMat);
      sideSeg.position.set(halfL - 0.22, fBumpY + fBumpH * 0.26, sz * (frontHalfW + 0.022));
      bodyGroup.add(seg, sideSeg);
    }

    // Iconic DEEP BLACK V-SHAPED horizontal-ribbed radiator grille (extends down between rub strips!)
    const hlY = hoodFrontY - 0.068;
    const vGrPts: Array<[number, number]> = [
      [-0.36, 0.115], [0.36, 0.115], [0.22, -0.135], [-0.22, -0.135],
    ];
    const vGrille = new THREE.Mesh(makeShapedPlaqueGeo(vGrPts, 0.032, 0.008), grilleMat);
    vGrille.name = 'front_grille';
    vGrille.rotation.y = Math.PI / 2;
    vGrille.position.set(halfL + 0.056, hlY - 0.035, 0);
    bodyGroup.add(vGrille);

    // Center IKCO Samand horse-head shield
    const fEmb = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.125), embMat);
    fEmb.name = 'front_emblem';
    fEmb.rotation.y = Math.PI / 2;
    fEmb.position.set(halfL + 0.102, hlY - 0.025, 0);
    bodyGroup.add(fEmb);

    // Flat wide rectangular smoked-crystal Samand LX headlights
    for (const sz of [-1, 1] as const) {
      const isLeft = sz === -1;
      const pts: Array<[number, number]> = isLeft
        ? [[-0.2, -0.068], [0.2, -0.062], [0.2, 0.066], [-0.18, 0.068]]
        : [[-0.2, -0.062], [0.2, -0.068], [0.18, 0.068], [-0.2, 0.066]];
      const hl = new THREE.Mesh(makeShapedPlaqueGeo(pts, 0.028, 0.006), isLeft ? hlLeftMat : hlRightMat);
      hl.name = isLeft ? 'headlight_L' : 'headlight_R';
      hl.rotation.y = Math.PI / 2 - sz * 0.12;
      hl.position.set(halfL + 0.012, hlY, sz * (frontHalfW - 0.23));
      bodyGroup.add(hl);
    }

    // Lower front bumper: centered plate + slim lower intake slot + yellow rectangular fog lamps!
    const fPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.108), plateMat);
    fPlate.name = 'front_plate';
    fPlate.rotation.y = Math.PI / 2;
    fPlate.position.set(halfL + 0.092, clr + 0.185, 0);
    const lowSlot = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.065, 0.88), darkRecessMat);
    lowSlot.position.set(halfL + 0.072, clr + 0.075, 0);
    bodyGroup.add(fPlate, lowSlot);
    for (const sz of [-1, 1] as const) {
      const fog = new THREE.Mesh(new RoundedBoxGeometry(0.026, 0.052, 0.155, 1, 0.008), fogMat);
      fog.name = sz === -1 ? 'front_fog_L' : 'front_fog_R';
      fog.position.set(halfL + 0.048, clr + 0.078, sz * (frontHalfW - 0.24));
      fog.rotation.y = sz * -0.18;
      bodyGroup.add(fog);
    }

    // === IKCO SAMAND LX REAR (exact match to real white rear 3/4 photo!) ===
    const rBumpH = 0.34 * hScale;
    const rBumpY = clr + rBumpH * 0.5 + 0.025;
    bodyGroup.add(
      new THREE.Mesh(
        makeWrapBandGeo(-1, -halfL - 0.015, 0.5, rBumpY, rBumpH, rearHalfW + 0.012, 0.22, 0.06, 0.044, 6, halfW * 0.992),
        paintMat,
      ),
    );
    // Bold wrap-around black protective strip across upper rear bumper!
    bodyGroup.add(
      new THREE.Mesh(
        makeWrapBandGeo(-1, -halfL - 0.026, 0.52, rBumpY + rBumpH * 0.27, 0.066, rearHalfW + 0.024, 0.22, 0.036, 0.048, 6, halfW * 1.006),
        blackPlasticMat,
      ),
    );

    // Signature Samand LX arched/wedged red-and-smoked wraparound taillights flanking centered license plate!
    const tailY = trunkRearY - 0.175;
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.15, 0.54), paintSubtleMat);
    pocket.position.set(-halfL - 0.014, tailY - 0.01, 0);
    const rPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.49, 0.106), plateMat);
    rPlate.name = 'rear_plate';
    rPlate.rotation.y = -Math.PI / 2;
    rPlate.position.set(-halfL - 0.032, tailY - 0.01, 0);
    const rEmb = new THREE.Mesh(new THREE.PlaneGeometry(0.088, 0.1), embMat);
    rEmb.name = 'rear_emblem';
    rEmb.rotation.y = -Math.PI / 2;
    rEmb.position.set(-halfL - 0.028, trunkRearY - 0.055, 0);
    bodyGroup.add(pocket, rPlate, rEmb);

    addRearChromeText('LX', -halfL - 0.028, tailY - 0.125, -(rearHalfW - 0.38), 0.1);
    addRearChromeText('SAMAND', -halfL - 0.028, tailY - 0.125, rearHalfW - 0.38, 0.21);

    for (const sz of [-1, 1] as const) {
      const isLeft = sz === -1;
      const tlTex = getTaillightTex('samand', isLeft);
      const tlMat = new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        ...(tlTex ? { map: tlTex } : { color: '#B91C1C' }),
        roughness: 0.14,
        metalness: 0.14,
        emissive: new THREE.Color('#FF2020'),
        emissiveIntensity: isNight ? 0.38 : 0.1,
        transparent: ghost,
        opacity: ghost ? 0.6 : 1,
      });
      // Tuck outer tip smoothly inside rear quarter corner (zero overhang!)
      const pts: Array<[number, number]> = isLeft
        ? [[-0.205, -0.07], [0.215, -0.07], [0.215, 0.09], [0.02, 0.07], [-0.125, 0.022]]
        : [[-0.215, -0.07], [0.205, -0.07], [0.125, 0.022], [-0.02, 0.07], [-0.215, 0.09]];
      const tl = new THREE.Mesh(makeShapedPlaqueGeo(pts, 0.024, 0.005), tlMat);
      tl.name = isLeft ? 'taillight_L' : 'taillight_R';
      tl.rotation.y = -Math.PI / 2 - sz * 0.06;
      tl.position.set(-halfL - 0.01, tailY, sz * (rearHalfW - 0.285));
      bodyGroup.add(tl);

      const bGlow = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.04, 0.29), brakeLightMat);
      bGlow.position.set(-halfL - 0.04, tailY - 0.038, sz * (rearHalfW - 0.29));
      bGlow.rotation.y = sz * -0.06;
      const rGlow = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.02, 0.14), reverseLightMat);
      rGlow.position.set(-halfL - 0.042, tailY + 0.012, sz * (rearHalfW - 0.39));
      rGlow.rotation.y = sz * -0.06;
      bodyGroup.add(bGlow, rGlow);
    }
  } else if (kind === 'tiba2') {
    // === SAIPA TIBA 2 HATCHBACK FRONT (exact match to silver & white studio photos!) ===
    const fBumpH = 0.31 * hScale;
    const fBumpY = clr + fBumpH * 0.5 + 0.012;
    bodyGroup.add(
      new THREE.Mesh(
        makeWrapBandGeo(1, halfL + 0.012, 0.46, fBumpY, fBumpH, frontHalfW + 0.008, 0.24, 0.056, 0.062, 6, halfW * 0.992),
        paintMat,
      ),
    );
    const smile = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.01, frontHalfW * 1.45), seamMat);
    smile.position.set(halfL + 0.084, fBumpY + fBumpH * 0.44, 0);
    bodyGroup.add(smile);

    // Compact rounded trapezoidal BLACK radiator grille centered on nose (spaced away from headlamps!)
    const hlY = hoodFrontY - 0.032;
    const grPts: Array<[number, number]> = [
      [-0.255, 0.088], [0.255, 0.088], [0.195, -0.075], [-0.195, -0.075],
    ];
    const grille = new THREE.Mesh(makeShapedPlaqueGeo(grPts, 0.03, 0.012), grilleMat);
    grille.name = 'front_grille';
    grille.rotation.y = Math.PI / 2;
    grille.position.set(halfL + 0.024, hlY + 0.028, 0);
    bodyGroup.add(grille);

    // Centered chrome 3-pronged SAIPA emblem inside grille!
    const fEmb = new THREE.Mesh(new THREE.PlaneGeometry(0.095, 0.095), embMat);
    fEmb.name = 'front_emblem';
    fEmb.rotation.y = Math.PI / 2;
    fEmb.position.set(halfL + 0.072, hlY + 0.028, 0);
    bodyGroup.add(fEmb);

    // Signature swept teardrop/almond crystal headlamps pulled up & back along rounded fenders!
    for (const sz of [-1, 1] as const) {
      const isLeft = sz === -1;
      const pts: Array<[number, number]> = isLeft
        ? [[-0.19, -0.06], [0.17, -0.045], [0.21, 0.085], [0.02, 0.068]]
        : [[-0.21, 0.085], [-0.02, 0.068], [0.19, -0.06], [-0.17, -0.045]];
      const hl = new THREE.Mesh(makeShapedPlaqueGeo(pts, 0.028, 0.008), isLeft ? hlLeftMat : hlRightMat);
      hl.name = isLeft ? 'headlight_L' : 'headlight_R';
      hl.rotation.y = Math.PI / 2 - sz * 0.28;
      hl.position.set(halfL - 0.018, hlY + 0.038, sz * (frontHalfW - 0.195));
      bodyGroup.add(hl);
    }

    // Centered plate + slim lower intake split by a horizontal body-colored bar + round recessed fogs!
    const fPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.49, 0.106), plateMat);
    fPlate.name = 'front_plate';
    fPlate.rotation.y = Math.PI / 2;
    fPlate.position.set(halfL + 0.098, clr + 0.19, 0);
    const lowAir = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.072, 0.7), darkRecessMat);
    lowAir.position.set(halfL + 0.08, clr + 0.085, 0);
    const splitBar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.018, 0.68), paintMat);
    splitBar.position.set(halfL + 0.082, clr + 0.088, 0);
    bodyGroup.add(fPlate, lowAir, splitBar);

    for (const sz of [-1, 1] as const) {
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.007, 6, 14), chromeMat);
      bezel.rotation.y = Math.PI / 2 - sz * 0.24;
      bezel.position.set(halfL + 0.042, clr + 0.102, sz * (frontHalfW - 0.195));
      const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.039, 0.022, 12), fogMat);
      fog.name = sz === -1 ? 'front_fog_L' : 'front_fog_R';
      fog.rotation.z = Math.PI / 2;
      fog.position.set(halfL + 0.034, clr + 0.102, sz * (frontHalfW - 0.195));
      bodyGroup.add(bezel, fog);
    }

    // === SAIPA TIBA 2 HATCHBACK REAR (exact match to Khodro45 studio rear photos!) ===
    const rBumpH = 0.35 * hScale;
    const rBumpY = clr + rBumpH * 0.5 + 0.015;
    bodyGroup.add(
      new THREE.Mesh(
        makeWrapBandGeo(-1, -halfL - 0.008, 0.44, rBumpY, rBumpH, rearHalfW + 0.008, 0.22, 0.054, 0.052, 6, halfW * 0.992),
        paintMat,
      ),
    );

    // Signature wide rounded matte-black lower rear diffuser arch housing the low-mounted plate!
    const diffPts: Array<[number, number]> = [
      [-0.54, -0.115], [0.54, -0.115], [0.44, 0.075], [-0.44, 0.075],
    ];
    const diffuser = new THREE.Mesh(makeShapedPlaqueGeo(diffPts, 0.028, 0.012), blackPlasticMat);
    diffuser.rotation.y = -Math.PI / 2;
    diffuser.position.set(-halfL - 0.056, clr + 0.145, 0);
    bodyGroup.add(diffuser);

    const rPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.49, 0.106), plateMat);
    rPlate.name = 'rear_plate';
    rPlate.rotation.y = -Math.PI / 2;
    rPlate.position.set(-halfL - 0.102, clr + 0.14, 0);
    bodyGroup.add(rPlate);

    // Iconic SINGLE CENTERED RED REAR FOG LAMP sitting on the bumper between tailgate & plate!
    const fogRearPts: Array<[number, number]> = [
      [-0.095, 0.028], [0.095, 0.028], [0.068, -0.026], [-0.068, -0.026],
    ];
    const centerFog = new THREE.Mesh(makeShapedPlaqueGeo(fogRearPts, 0.02, 0.005), brakeLightMat);
    centerFog.name = 'rear_center_fog';
    centerFog.rotation.y = -Math.PI / 2;
    centerFog.position.set(-halfL - 0.068, clr + 0.295, 0);
    bodyGroup.add(centerFog);

    // Left rear tow-hook ring accent inside black diffuser (visible in real photo!)
    const tow = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.007, 6, 10), chromeMat);
    tow.rotation.y = Math.PI / 2;
    tow.position.set(-halfL - 0.096, clr + 0.16, -0.35);
    bodyGroup.add(tow);

    // U-shaped smiling tailgate shut-line seam + clean body-colored hatch + centered SAIPA badge!
    const hatchSeam = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.012, rearHalfW * 1.4), seamMat);
    hatchSeam.position.set(-halfL - 0.022, clr + 0.42, 0);
    bodyGroup.add(hatchSeam);

    const rEmb = new THREE.Mesh(new THREE.PlaneGeometry(0.098, 0.098), embMat);
    rEmb.name = 'rear_emblem';
    rEmb.rotation.y = -Math.PI / 2;
    rEmb.position.set(-halfL - 0.028, trunkRearY - 0.125, 0);
    bodyGroup.add(rEmb);
    addRearChromeText('SAIPA', -halfL - 0.026, trunkRearY - 0.255, -(rearHalfW - 0.26), 0.16);
    addRearChromeText('TIBA 2', -halfL - 0.026, trunkRearY - 0.255, rearHalfW - 0.25, 0.19);

    // Signature compact teardrop corner wrap-around Tiba 2 taillights (2/3 ruby red top, 1/3 clear bottom!)
    const tailY = trunkRearY - 0.055;
    for (const sz of [-1, 1] as const) {
      const isLeft = sz === -1;
      const tlTex = getTaillightTex('tiba2', isLeft);
      const tlMat = new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        ...(tlTex ? { map: tlTex } : { color: '#C81919' }),
        roughness: 0.14,
        metalness: 0.14,
        emissive: new THREE.Color('#FF1E1E'),
        emissiveIntensity: isNight ? 0.36 : 0.08,
        transparent: ghost,
        opacity: ghost ? 0.6 : 1,
      });
      const pts: Array<[number, number]> = isLeft
        ? [[-0.125, -0.075], [0.12, -0.075], [0.138, 0.032], [0.02, 0.095], [-0.115, 0.062]]
        : [[-0.12, -0.075], [0.125, -0.075], [0.115, 0.062], [-0.02, 0.095], [-0.138, 0.032]];
      const tl = new THREE.Mesh(makeShapedPlaqueGeo(pts, 0.032, 0.01), tlMat);
      tl.name = isLeft ? 'taillight_L' : 'taillight_R';
      tl.rotation.y = -Math.PI / 2 - sz * 0.22;
      tl.position.set(-halfL + 0.008, tailY, sz * (rearHalfW - 0.135));
      bodyGroup.add(tl);

      const bGlow = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.068, 0.17), brakeLightMat);
      bGlow.position.set(-halfL - 0.036, tailY + 0.02, sz * (rearHalfW - 0.14));
      bGlow.rotation.y = sz * -0.22;
      const rGlow = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.034, 0.15), reverseLightMat);
      rGlow.position.set(-halfL - 0.036, tailY - 0.044, sz * (rearHalfW - 0.14));
      rGlow.rotation.y = sz * -0.22;
      bodyGroup.add(bGlow, rGlow);
    }
  } else {
    // === RENAULT TONDAR 90 / L90 E2 FRONT (exact match to official Renault Iran photos!) ===
    const fBumpH = 0.36 * hScale;
    const fBumpY = clr + fBumpH * 0.5 + 0.01;
    bodyGroup.add(
      new THREE.Mesh(
        makeWrapBandGeo(1, halfL + 0.015, 0.48, fBumpY - 0.04, fBumpH * 0.66, frontHalfW + 0.012, 0.2, 0.058, 0.048, 6, halfW * 0.992),
        paintMat,
      ),
    );
    // Iconic WIDE BLACK MATTE UPPER BUMPER IMPACT BAND wrapping full width across nose!
    bodyGroup.add(
      new THREE.Mesh(
        makeWrapBandGeo(1, halfL + 0.024, 0.5, fBumpY + fBumpH * 0.24, 0.145, frontHalfW + 0.022, 0.2, 0.046, 0.052, 6, halfW * 1.006),
        blackPlasticMat,
      ),
    );

    // Classic trapezoidal Tondar 90 grille (chrome top brow + 3 horizontal slats + center Renault lozenge!)
    const hlY = hoodFrontY - 0.092;
    const grPts: Array<[number, number]> = [
      [-0.41, 0.088], [0.41, 0.088], [0.32, -0.078], [-0.32, -0.078],
    ];
    const grille = new THREE.Mesh(makeShapedPlaqueGeo(grPts, 0.028, 0.007), grilleMat);
    grille.name = 'front_grille';
    grille.rotation.y = Math.PI / 2;
    grille.position.set(halfL + 0.022, hlY + 0.008, 0);
    bodyGroup.add(grille);

    const fEmb = new THREE.Mesh(new THREE.PlaneGeometry(0.115, 0.132), embMat);
    fEmb.name = 'front_emblem';
    fEmb.rotation.y = Math.PI / 2;
    fEmb.position.set(halfL + 0.062, hlY + 0.006, 0);
    bodyGroup.add(fEmb);

    // Big crisp trapezoidal Tondar L90 crystal headlights (inner edge slanted outward along grille!)
    for (const sz of [-1, 1] as const) {
      const isLeft = sz === -1;
      const pts: Array<[number, number]> = isLeft
        ? [[-0.22, -0.082], [0.19, -0.076], [0.2, 0.082], [-0.14, 0.088]]
        : [[-0.2, 0.082], [0.14, 0.088], [0.22, -0.082], [-0.19, -0.076]];
      const hl = new THREE.Mesh(makeShapedPlaqueGeo(pts, 0.028, 0.006), isLeft ? hlLeftMat : hlRightMat);
      hl.name = isLeft ? 'headlight_L' : 'headlight_R';
      hl.rotation.y = Math.PI / 2 - sz * 0.13;
      hl.position.set(halfL + 0.008, hlY + 0.008, sz * (frontHalfW - 0.22));
      bodyGroup.add(hl);
    }

    // Twin lower bumper intakes divided by a center vertical body-colored pillar + round fogs!
    const fPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.108), plateMat);
    fPlate.name = 'front_plate';
    fPlate.rotation.y = Math.PI / 2;
    fPlate.position.set(halfL + 0.086, clr + 0.195, 0);
    bodyGroup.add(fPlate);

    for (const sz of [-1, 1] as const) {
      const intake = new THREE.Mesh(new RoundedBoxGeometry(0.026, 0.082, 0.34, 1, 0.012), darkRecessMat);
      intake.position.set(halfL + 0.066, clr + 0.092, sz * 0.22);
      bodyGroup.add(intake);

      const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.008, 6, 14), paintSubtleMat);
      bezel.rotation.y = Math.PI / 2 - sz * 0.18;
      bezel.position.set(halfL + 0.044, clr + 0.102, sz * (frontHalfW - 0.21));
      const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.022, 12), fogMat);
      fog.name = sz === -1 ? 'front_fog_L' : 'front_fog_R';
      fog.rotation.z = Math.PI / 2;
      fog.position.set(halfL + 0.036, clr + 0.102, sz * (frontHalfW - 0.21));
      bodyGroup.add(bezel, fog);
    }

    // === RENAULT TONDAR 90 / L90 E2 REAR (exact match to Khodrobank white L90 E2 photo!) ===
    const rBumpH = 0.38 * hScale;
    const rBumpY = clr + rBumpH * 0.5 + 0.015;
    bodyGroup.add(
      new THREE.Mesh(
        makeWrapBandGeo(-1, -halfL - 0.012, 0.48, rBumpY - 0.045, rBumpH * 0.65, rearHalfW + 0.012, 0.18, 0.056, 0.036, 6, halfW * 0.992),
        paintMat,
      ),
    );
    // Iconic WIDE BLACK MATTE UPPER REAR BUMPER BAND wrapping around rear fenders!
    bodyGroup.add(
      new THREE.Mesh(
        makeWrapBandGeo(-1, -halfL - 0.024, 0.52, rBumpY + rBumpH * 0.26, 0.15, rearHalfW + 0.024, 0.18, 0.046, 0.04, 6, halfW * 1.008),
        blackPlasticMat,
      ),
    );

    // Tall flat boxy trunk deck: center horizontal crease + Renault diamond + lock button!
    const deckCrease = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.018, rearHalfW * 1.42), seamMat);
    deckCrease.position.set(-halfL - 0.02, trunkRearY - 0.23, 0);
    const topLip = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.014, rearHalfW * 1.48), paintSubtleMat);
    topLip.position.set(-halfL - 0.02, trunkRearY - 0.035, 0);
    const rEmb = new THREE.Mesh(new THREE.PlaneGeometry(0.095, 0.115), embMat);
    rEmb.name = 'rear_emblem';
    rEmb.rotation.y = -Math.PI / 2;
    rEmb.position.set(-halfL - 0.032, trunkRearY - 0.135, 0);
    const lockBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.016, 10), blackPlasticMat);
    lockBtn.rotation.z = Math.PI / 2;
    lockBtn.position.set(-halfL - 0.024, trunkRearY - 0.24, 0);
    bodyGroup.add(deckCrease, topLip, rEmb, lockBtn);

    addRearChromeText('RENAULT', -halfL - 0.028, trunkRearY - 0.125, -(rearHalfW - 0.34), 0.2);
    addRearChromeText('TONDAR 90', -halfL - 0.028, trunkRearY - 0.125, rearHalfW - 0.36, 0.24);

    // Real L90 E2 mounts the license plate DOWN in the body-colored lower rear bumper!
    const rPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.108), plateMat);
    rPlate.name = 'rear_plate';
    rPlate.rotation.y = -Math.PI / 2;
    rPlate.position.set(-halfL - 0.072, clr + 0.155, 0);
    bodyGroup.add(rPlate);

    // Iconic tall vertical pyramid 3-color L90 E2 corner taillights!
    const tailY = trunkRearY - 0.175;
    for (const sz of [-1, 1] as const) {
      const isLeft = sz === -1;
      const tlTex = getTaillightTex('l90', isLeft);
      const tlMat = new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        ...(tlTex ? { map: tlTex } : { color: '#B91C1C' }),
        roughness: 0.15,
        metalness: 0.12,
        emissive: new THREE.Color('#FF2020'),
        emissiveIntensity: isNight ? 0.36 : 0.08,
        transparent: ghost,
        opacity: ghost ? 0.6 : 1,
      });
      const pts: Array<[number, number]> = isLeft
        ? [[-0.125, -0.17], [0.145, -0.17], [0.055, 0.165], [-0.075, 0.175], [-0.118, 0.08]]
        : [[-0.145, -0.17], [0.125, -0.17], [0.118, 0.08], [0.075, 0.175], [-0.055, 0.165]];
      const tl = new THREE.Mesh(makeShapedPlaqueGeo(pts, 0.032, 0.008), tlMat);
      tl.name = isLeft ? 'taillight_L' : 'taillight_R';
      tl.rotation.y = -Math.PI / 2 - sz * 0.08;
      tl.position.set(-halfL - 0.012, tailY, sz * (rearHalfW - 0.145));
      bodyGroup.add(tl);

      // Live glowing brake (top red), middle-inner amber turn & lower-inner white oval reverse!
      const bGlow = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.095, 0.12), brakeLightMat);
      bGlow.position.set(-halfL - 0.054, tailY + 0.095, sz * (rearHalfW - 0.145));
      bGlow.rotation.y = sz * -0.08;
      const ambGlow = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.072, 0.105), amberMat);
      ambGlow.position.set(-halfL - 0.054, tailY - 0.008, sz * (rearHalfW - 0.18));
      ambGlow.rotation.y = sz * -0.08;
      const rGlow = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.052, 0.1), reverseLightMat);
      rGlow.position.set(-halfL - 0.054, tailY - 0.115, sz * (rearHalfW - 0.175));
      rGlow.rotation.y = sz * -0.08;
      bodyGroup.add(bGlow, ambGlow, rGlow);
    }
  }

  // Real-side chrome exhaust tailpipe (left -Z on Pars/Samand/L90; right +Z on Tiba 2!)
  const exZ = prof.exhaustSide * (rearHalfW * 0.62);
  const exhaustOuter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.03, 0.14, 12),
    exhaustMat,
  );
  exhaustOuter.rotation.z = Math.PI / 2;
  exhaustOuter.position.set(-halfL - 0.025, clr + 0.032, exZ);
  const exhaustHole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, 0.012, 10),
    darkRecessMat,
  );
  exhaustHole.rotation.z = Math.PI / 2;
  exhaustHole.position.set(-halfL - 0.094, clr + 0.032, exZ);
  bodyGroup.add(exhaustOuter, exhaustHole);

  // -------------------------------------------------------------------------
  // 6. Four Grounded OEM Wheels (exact bottom tire contact at y = 0!)
  // -------------------------------------------------------------------------
  const frontSteerPivots: THREE.Group[] = [];
  const wheelSpinGroups: THREE.Group[] = [];

  for (const sz of [-1, 1] as const) {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(frontAxleX, wheelR, sz * halfTrackZ);
    const fSpin = buildOEMWheel(kind, wheelR, wheelW, sz, ghost, castShadow);
    steerPivot.add(fSpin);
    root.add(steerPivot);
    frontSteerPivots.push(steerPivot);
    wheelSpinGroups.push(fSpin);

    const rHolder = new THREE.Group();
    rHolder.position.set(rearAxleX, wheelR, sz * halfTrackZ);
    const rSpin = buildOEMWheel(kind, wheelR, wheelW, sz, ghost, castShadow);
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
    glassMat,
    rearGlassMat,
    headlightMats: [hlLeftMat, hlRightMat],
    driverHeadrest,
    driverEyeLocal: {
      x: Math.min(swX - 0.39, roofFrontX - 0.14),
      y: beltFrontY + (roofEdgeY - beltFrontY) * 0.67,
      z: swZ,
    },
    hoodCamLocal: {
      x: hoodRearX + 0.08,
      y: hoodRearY + 0.24,
      z: 0,
    },
  };
}

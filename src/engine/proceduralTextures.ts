import * as THREE from 'three';
import type { LightingMood } from '../../shared/protocol';
import type { Locale } from '../i18n/translations';
import type { FloorSurfaceType } from '../maps/types';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  bumpMap?: THREE.CanvasTexture;
  normalMap?: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

const normalMapCache = new WeakMap<THREE.CanvasTexture, THREE.CanvasTexture>();

/**
 * Converts a grayscale height/bump CanvasTexture once into a seamless tangent-space NormalMap
 * using a wrapping 3x3 Sobel filter. Eliminates per-pixel `dFdx/dFdy` bump derivative math in the
 * GPU fragment shader while producing crisper, deeper masonry/wood/stone relief!
 */
export function buildNormalMapFromBumpTexture(
  bumpTex: THREE.CanvasTexture,
  strength = 2.4,
): THREE.CanvasTexture {
  const cached = normalMapCache.get(bumpTex);
  if (cached) return cached;
  if (typeof document === 'undefined') return bumpTex;
  const img = bumpTex.image as HTMLCanvasElement | undefined;
  if (!img || !img.width || !img.height || typeof img.getContext !== 'function') return bumpTex;
  const srcCtx = img.getContext('2d');
  if (!srcCtx) return bumpTex;

  const w = img.width;
  const h = img.height;
  const src = srcCtx.getImageData(0, 0, w, h).data;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return bumpTex;
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] * (1 / 255);
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const gx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const gy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const nx = -gx;
      const ny = gy; // Three.js OpenGL tangent-space +Y green channel
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);

      const di = (y * w + x) * 4;
      dst[di] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      dst[di + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      dst[di + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      dst[di + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);

  const nTex = new THREE.CanvasTexture(outCanvas);
  nTex.wrapS = bumpTex.wrapS;
  nTex.wrapT = bumpTex.wrapT;
  nTex.repeat.copy(bumpTex.repeat);
  nTex.offset.copy(bumpTex.offset);
  nTex.anisotropy = bumpTex.anisotropy;
  nTex.colorSpace = THREE.NoColorSpace;
  nTex.needsUpdate = true;
  normalMapCache.set(bumpTex, nTex);
  return nTex;
}

function hash2(x: number, y: number, seed = 1): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function parseHex(hex: string): [number, number, number] {
  const c = hex.replace('#', '');
  if (c.length === 3) {
    return [
      parseInt(c[0] + c[0], 16) || 180,
      parseInt(c[1] + c[1], 16) || 165,
      parseInt(c[2] + c[2], 16) || 145,
    ];
  }
  const n = parseInt(c, 16);
  if (Number.isNaN(n)) return [180, 165, 145];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function shiftRgb(rgb: [number, number, number], delta: number, alpha = 1): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const r = clamp(rgb[0] + delta);
  const g = clamp(rgb[1] + delta * 0.96);
  const b = clamp(rgb[2] + delta * 0.9);
  return alpha >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
}

function isLightColor(hex: string): boolean {
  const [r, g, b] = parseHex(hex);
  return (r * 299 + g * 587 + b * 114) / 1000 > 155;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  aniso: number,
  repeat = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.max(1, Math.min(8, aniso));
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

/** High-resolution 512×512 procedural PBR floor texture set (color + bump + roughness) */
export function buildFloorPBR(
  surface: FloorSurfaceType,
  color: string,
  accent: string,
  aniso: number,
): PBRTextureSet {
  const size = 512;
  const [cCol, ctx] = makeCanvas(size, size);
  const [cBump, btx] = makeCanvas(size, size);
  const [cRough, rtx] = makeCanvas(size, size);

  const baseRgb = parseHex(color);
  const accRgb = parseHex(accent);

  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);
  btx.fillStyle = '#808080';
  btx.fillRect(0, 0, size, size);
  rtx.fillStyle = '#B8B8B8';
  rtx.fillRect(0, 0, size, size);

  if (surface === 'oak' || surface === 'stage_wood') {
    const rows = surface === 'stage_wood' ? 8 : 6;
    const rh = size / rows;
    rtx.fillStyle = surface === 'stage_wood' ? '#7E7E7E' : '#8E8E8E';
    rtx.fillRect(0, 0, size, size);

    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      const seamX = Math.floor(hash2(r, 3, 17) * size * 0.8 + size * 0.1);
      const segs: [number, number, number][] = [
        [0, seamX, r * 2],
        [seamX, size - seamX, r * 2 + 1],
      ];

      for (const [sx, sw, pid] of segs) {
        const tone = (hash2(pid, 1, 7) - 0.5) * 18;
        ctx.fillStyle = shiftRgb(baseRgb, tone);
        ctx.fillRect(sx, y, sw, rh);

        // Soft vertical plank sheen gradient
        const grad = ctx.createLinearGradient(0, y, 0, y + rh);
        grad.addColorStop(0, 'rgba(255,248,236,0.08)');
        grad.addColorStop(0.5, 'rgba(0,0,0,0)');
        grad.addColorStop(1, 'rgba(62,40,20,0.08)');
        ctx.fillStyle = grad;
        ctx.fillRect(sx, y, sw, rh);

        const roughVal = Math.round(115 + hash2(pid, 9, 31) * 42);
        rtx.fillStyle = `rgb(${roughVal},${roughVal},${roughVal})`;
        rtx.fillRect(sx, y, sw, rh);

        // Multi-strand organic wavy wood fibers
        ctx.save();
        ctx.beginPath();
        ctx.rect(sx, y, sw, rh);
        ctx.clip();
        btx.save();
        btx.beginPath();
        btx.rect(sx, y, sw, rh);
        btx.clip();

        const strands = 18;
        const phase = hash2(pid, 4, 13) * Math.PI * 2;
        const amp = 2 + hash2(pid, 5, 19) * 5;
        for (let s = 0; s < strands; s++) {
          const sy = y + ((s + 0.5) / strands) * rh;
          const dark = s % 3 === 0;
          ctx.strokeStyle = dark
            ? shiftRgb(accRgb, -24, 0.22)
            : shiftRgb(baseRgb, 16, 0.14);
          ctx.lineWidth = dark ? 1.3 : 0.9;
          ctx.beginPath();
          btx.strokeStyle = dark ? 'rgba(90,90,90,0.35)' : 'rgba(155,155,155,0.28)';
          btx.lineWidth = 1;
          btx.beginPath();
          for (let px = sx; px <= sx + sw + 16; px += 16) {
            const wy =
              sy +
              Math.sin(px * 0.018 + phase + s * 0.25) * amp +
              Math.cos(px * 0.045 - s * 0.4) * 1.1;
            if (px === sx) {
              ctx.moveTo(px, wy);
              btx.moveTo(px, wy);
            } else {
              ctx.lineTo(px, wy);
              btx.lineTo(px, wy);
            }
          }
          ctx.stroke();
          btx.stroke();
        }

        // Occasional subtle wood knot
        if (hash2(pid, 11, 23) > 0.68 && sw > 90) {
          const kx = sx + sw * (0.28 + hash2(pid, 12, 29) * 0.44);
          const ky = y + rh * (0.32 + hash2(pid, 13, 37) * 0.36);
          const kr = 4 + hash2(pid, 14, 41) * 5;
          const kg = ctx.createRadialGradient(kx, ky, 0.5, kx, ky, kr * 2.2);
          kg.addColorStop(0, shiftRgb(accRgb, -45, 0.42));
          kg.addColorStop(0.5, shiftRgb(accRgb, -18, 0.18));
          kg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = kg;
          ctx.beginPath();
          ctx.ellipse(kx, ky, kr * 2.2, kr * 0.95, 0.08, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
        btx.restore();
      }

      // Crisp chamfered plank seam + micro edge highlight
      ctx.fillStyle = shiftRgb(accRgb, -42, 0.72);
      ctx.fillRect(0, y, size, 2);
      ctx.fillStyle = 'rgba(255,250,242,0.22)';
      ctx.fillRect(0, y + 2, size, 1.2);

      ctx.fillStyle = shiftRgb(accRgb, -42, 0.68);
      ctx.fillRect(seamX, y, 2, rh);

      btx.fillStyle = '#262626';
      btx.fillRect(0, y, size, 2.5);
      btx.fillRect(seamX, y, 2.5, rh);

      rtx.fillStyle = '#E8E8E8';
      rtx.fillRect(0, y, size, 3);
      rtx.fillRect(seamX, y, 3, rh);
    }
  } else if (surface === 'terrazzo') {
    // Architectural satin-polished Venetian terrazzo tiles (2×2 large-format slabs per repeat)
    const grid = 2;
    const tile = size / grid;
    rtx.fillStyle = '#7C7C7C'; // softly polished satin terrazzo
    rtx.fillRect(0, 0, size, size);

    for (let gy = 0; gy < grid; gy++) {
      for (let gx = 0; gx < grid; gx++) {
        const shift = (hash2(gx, gy, 55) - 0.5) * 6;
        ctx.fillStyle = shiftRgb(baseRgb, shift);
        ctx.fillRect(gx * tile, gy * tile, tile, tile);
      }
    }

    // Fine mineral matrix dust
    for (let i = 0; i < 900; i++) {
      const x = hash2(i, 1, 101) * size;
      const y = hash2(i, 2, 101) * size;
      const d = (hash2(i, 3, 101) - 0.5) * 20;
      ctx.fillStyle = shiftRgb(baseRgb, d, 0.32);
      ctx.fillRect(x, y, 2, 2);
      const bv = Math.round(122 + d * 0.6);
      btx.fillStyle = `rgb(${bv},${bv},${bv})`;
      btx.fillRect(x, y, 2, 2);
    }

    // Angular multi-faceted marble & mineral aggregate chips
    const palette = [
      shiftRgb(accRgb, -10, 0.85),
      shiftRgb(accRgb, -30, 0.68),
      'rgba(182, 146, 114, 0.55)',
      'rgba(132, 144, 134, 0.42)',
      'rgba(212, 166, 132, 0.46)',
      'rgba(255, 253, 248, 0.78)',
      'rgba(116, 108, 98, 0.34)',
    ];
    for (let i = 0; i < 240; i++) {
      const cx = hash2(i, 4, 202) * size;
      const cy = hash2(i, 5, 202) * size;
      const rad = 2.4 + Math.pow(hash2(i, 6, 202), 1.8) * 9.5;
      const sides = 4 + Math.floor(hash2(i, 7, 202) * 3);
      const rot = hash2(i, 8, 202) * Math.PI * 2;
      const chipCol = palette[i % palette.length];
      const drawPoly = (target: CanvasRenderingContext2D) => {
        target.beginPath();
        for (let k = 0; k < sides; k++) {
          const a = rot + (k * Math.PI * 2) / sides + (hash2(i, k + 10, 303) - 0.5) * 0.42;
          const rr = rad * (0.62 + hash2(i, k + 20, 303) * 0.52);
          const px = cx + Math.cos(a) * rr;
          const py = cy + Math.sin(a) * rr;
          if (k === 0) target.moveTo(px, py);
          else target.lineTo(px, py);
        }
        target.closePath();
        target.fill();
      };
      ctx.fillStyle = chipCol;
      drawPoly(ctx);
      // Polished marble chips reflect slightly more than matrix
      rtx.fillStyle = i % 2 === 0 ? '#5C5C5C' : '#6A6A6A';
      drawPoly(rtx);
      btx.fillStyle = i % 3 === 0 ? '#8E8E8E' : '#858585';
      drawPoly(btx);
    }

    // Crisp recessed hairline grout joints
    ctx.strokeStyle = shiftRgb(accRgb, -28, 0.65);
    ctx.lineWidth = 2.5;
    btx.strokeStyle = '#383838';
    btx.lineWidth = 3;
    rtx.strokeStyle = '#E6E6E6';
    rtx.lineWidth = 4;
    for (let i = 0; i <= grid; i++) {
      const p = i * tile;
      for (const t of [ctx, btx, rtx]) {
        t.beginPath();
        t.moveTo(p, 0);
        t.lineTo(p, size);
        t.moveTo(0, p);
        t.lineTo(size, p);
        t.stroke();
      }
    }
  } else if (surface === 'stone') {
    // Staggered architectural porcelain / limestone corridor slabs
    const rows = 4;
    const cols = 2;
    const rh = size / rows;
    const cw = size / cols;
    rtx.fillStyle = '#9A9A9A';
    rtx.fillRect(0, 0, size, size);

    for (let r = 0; r < rows; r++) {
      const offX = r % 2 === 1 ? cw / 2 : 0;
      for (let c = -1; c <= cols; c++) {
        const x = c * cw + offX;
        const y = r * rh;
        const delta = (hash2(c + 5, r, 71) - 0.5) * 14;
        ctx.fillStyle = shiftRgb(baseRgb, delta);
        ctx.fillRect(x, y, cw, rh);

        const rv = Math.round(132 + hash2(c + 5, r, 73) * 38);
        rtx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rtx.fillRect(x, y, cw, rh);

        // Subtle stone clouding / mineral veins
        ctx.strokeStyle = shiftRgb(accRgb, -18, 0.16);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        const vy = y + rh * (0.25 + hash2(c + 8, r, 79) * 0.5);
        ctx.moveTo(x + 8, vy);
        ctx.bezierCurveTo(x + cw * 0.35, vy - 12, x + cw * 0.65, vy + 14, x + cw - 8, vy - 4);
        ctx.stroke();

        // Highlight top bevel & dark mortar line
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(x + 2, y + 2, cw - 4, rh - 4);

        ctx.strokeStyle = shiftRgb(accRgb, -34, 0.72);
        ctx.lineWidth = 2.6;
        ctx.strokeRect(x, y, cw, rh);

        btx.strokeStyle = '#303030';
        btx.lineWidth = 3.2;
        btx.strokeRect(x, y, cw, rh);

        rtx.strokeStyle = '#ECECEC';
        rtx.lineWidth = 4;
        rtx.strokeRect(x, y, cw, rh);
      }
    }

    // Fine stone speckles
    for (let i = 0; i < 650; i++) {
      const x = hash2(i, 1, 83) * size;
      const y = hash2(i, 2, 83) * size;
      const d = (hash2(i, 3, 83) - 0.5) * 26;
      ctx.fillStyle = shiftRgb(baseRgb, d, 0.25);
      ctx.fillRect(x, y, 2, 2);
      const bv = Math.round(128 + d * 0.9);
      btx.fillStyle = `rgb(${bv},${bv},${bv})`;
      btx.fillRect(x, y, 2, 2);
    }
  } else if (surface === 'grass' || surface === 'football_turf') {
    // Rich sunlit lawn / stadium turf with unmistakable mowed stripes & dense crisp grass blades
    const isPitch = surface === 'football_turf';
    rtx.fillStyle = isPitch ? '#DCDCDC' : '#E2E2E2';
    rtx.fillRect(0, 0, size, size);

    // Distinct alternating mowed bands
    ctx.fillStyle = shiftRgb(accRgb, isPitch ? -12 : -8, isPitch ? 0.82 : 0.65);
    ctx.fillRect(0, 0, size / 2, size);
    ctx.fillStyle = shiftRgb(baseRgb, isPitch ? 10 : 6, isPitch ? 0.55 : 0.4);
    ctx.fillRect(size / 2, 0, size / 2, size);

    // Subtle organic sun/chlorophyll variation patches
    for (let i = 0; i < 40; i++) {
      const x = hash2(i, 1, 91) * size;
      const y = hash2(i, 2, 91) * size;
      const r = 22 + hash2(i, 3, 91) * 46;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(
        0,
        i % 2 === 0
          ? isPitch
            ? 'rgba(18, 72, 30, 0.16)'
            : 'rgba(38, 102, 34, 0.22)'
          : isPitch
            ? 'rgba(122, 210, 108, 0.12)'
            : 'rgba(148, 206, 98, 0.18)',
      );
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Dense crisp blade strokes for rich close-up & mid-range turf readability
    const bladeCount = isPitch ? 2800 : 2400;
    for (let i = 0; i < bladeCount; i++) {
      const x = hash2(i, 4, 97) * size;
      const y = hash2(i, 5, 97) * size;
      const len = isPitch ? 4 + hash2(i, 6, 97) * 7 : 5 + hash2(i, 6, 97) * 10;
      const lean = (hash2(i, 7, 97) - 0.5) * (isPitch ? 4 : 6);
      const tone = (hash2(i, 8, 97) - 0.5) * 46;
      const inDarkBand = x < size / 2;
      const srcRgb = inDarkBand ? accRgb : baseRgb;
      ctx.strokeStyle = shiftRgb(i % 4 === 0 ? accRgb : srcRgb, tone, 0.72);
      ctx.lineWidth = isPitch ? 1.15 : 1.35;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + lean, y - len);
      ctx.stroke();

      const bv = Math.round(Math.max(40, Math.min(230, 128 + tone * 1.9)));
      btx.strokeStyle = `rgb(${bv},${bv},${bv})`;
      btx.lineWidth = 1.25;
      btx.beginPath();
      btx.moveTo(x, y);
      btx.lineTo(x + lean, y - len);
      btx.stroke();
    }
  } else if (surface === 'sport_court') {
    // Textured outdoor acrylic court coating (sand-grip speckle + crisp micro-roughness)
    rtx.fillStyle = '#B8B8B8';
    rtx.fillRect(0, 0, size, size);
    ctx.fillStyle = shiftRgb(baseRgb, 0, 1);
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 3200; i++) {
      const x = hash2(i, 1, 211) * size;
      const y = hash2(i, 2, 211) * size;
      const sz = 1 + hash2(i, 3, 211) * 1.8;
      const d = (hash2(i, 4, 211) - 0.5) * 28;
      ctx.fillStyle = shiftRgb(baseRgb, d, 0.55);
      ctx.fillRect(x, y, sz, sz);
      const bv = Math.round(128 + d * 2.1);
      btx.fillStyle = `rgb(${bv},${bv},${bv})`;
      btx.fillRect(x, y, sz, sz);
    }
    // Subtle acrylic roller band sheen
    for (let y = 0; y < size; y += 64) {
      ctx.fillStyle = (y / 64) % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.025)';
      ctx.fillRect(0, y, size, 64);
    }
  } else if (surface === 'asphalt') {
    // Authentic Iranian schoolyard dark asphalt / rooftop isogam with mineral aggregate & subtle joints
    rtx.fillStyle = '#DCDCDC';
    rtx.fillRect(0, 0, size, size);
    ctx.fillStyle = shiftRgb(baseRgb, 0, 1);
    ctx.fillRect(0, 0, size, size);

    // Subtle tonal patches (weathered tires/foot traffic)
    for (let i = 0; i < 28; i++) {
      const x = hash2(i, 1, 307) * size;
      const y = hash2(i, 2, 307) * size;
      const r = 28 + hash2(i, 3, 307) * 58;
      const g = ctx.createRadialGradient(x, y, 4, x, y, r);
      g.addColorStop(0, i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.12)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Coarse crushed stone aggregate flecks
    for (let i = 0; i < 4200; i++) {
      const x = hash2(i, 4, 313) * size;
      const y = hash2(i, 5, 313) * size;
      const sz = 1.2 + hash2(i, 6, 313) * 2.6;
      const tone = (hash2(i, 7, 313) - 0.45) * 62;
      ctx.fillStyle = shiftRgb(i % 3 === 0 ? accRgb : baseRgb, tone, 0.78);
      ctx.fillRect(x, y, sz, sz);
      const bv = Math.round(Math.max(25, Math.min(240, 128 + tone * 1.8)));
      btx.fillStyle = `rgb(${bv},${bv},${bv})`;
      btx.fillRect(x, y, sz, sz);
      if (i % 14 === 0) {
        // Tiny mineral mica glint
        ctx.fillStyle = 'rgba(215, 222, 230, 0.34)';
        ctx.fillRect(x, y, 1.4, 1.4);
        rtx.fillStyle = '#707070';
        rtx.fillRect(x, y, 1.6, 1.6);
      }
    }

    // Faint expansion seam every tile
    ctx.strokeStyle = 'rgba(18, 20, 24, 0.38)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.stroke();
    btx.strokeStyle = '#303030';
    btx.lineWidth = 3;
    btx.beginPath();
    btx.moveTo(0, size / 2);
    btx.lineTo(size, size / 2);
    btx.stroke();
  } else if (surface === 'brick_paver') {
    // Interlocking running-bond courtyard brick / cobble paver with crisp sand mortar seams
    rtx.fillStyle = '#D2D2D2';
    rtx.fillRect(0, 0, size, size);
    const mortar = 'rgba(202, 192, 174, 0.92)';
    ctx.fillStyle = mortar;
    ctx.fillRect(0, 0, size, size);
    btx.fillStyle = '#2A2A2A';
    btx.fillRect(0, 0, size, size);
    rtx.fillStyle = '#F0F0F0';
    rtx.fillRect(0, 0, size, size);

    const rows = 12;
    const cols = 6;
    const bh = size / rows;
    const bw = size / cols;
    const gap = 3.2;

    for (let r = 0; r < rows; r++) {
      const shiftX = (r % 2) * (bw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const bx = c * bw + shiftX;
        const by = r * bh;
        const h1 = hash2(c + 10, r + 10, 401);
        const h2 = hash2(c + 20, r + 5, 409);
        const tone = (h1 - 0.5) * 38;
        const src = h2 > 0.62 ? accRgb : baseRgb;
        ctx.fillStyle = shiftRgb(src, tone);
        ctx.fillRect(bx + gap / 2, by + gap / 2, bw - gap, bh - gap);

        // Soft chamfered paver highlight & bottom shadow
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.fillRect(bx + gap / 2, by + gap / 2, bw - gap, 2.2);
        ctx.fillStyle = 'rgba(28,18,12,0.18)';
        ctx.fillRect(bx + gap / 2, by + bh - gap / 2 - 2.4, bw - gap, 2.4);

        const bv = Math.round(168 + (h1 - 0.5) * 32);
        btx.fillStyle = `rgb(${bv},${bv},${bv})`;
        btx.fillRect(bx + gap, by + gap, bw - gap * 2, bh - gap * 2);

        const rv = Math.round(184 + (h2 - 0.5) * 34);
        rtx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rtx.fillRect(bx + gap / 2, by + gap / 2, bw - gap, bh - gap);
      }
    }
    // Fine clay/stone grain speckles
    for (let i = 0; i < 1400; i++) {
      const x = hash2(i, 1, 419) * size;
      const y = hash2(i, 2, 419) * size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.07)';
      ctx.fillRect(x, y, 2, 1.5);
    }
  } else if (surface === 'ceramic') {
    // Sleek glossy large-format porcelain / ceramic tiles with crisp thin grout lines
    const grid = 4;
    const tile = size / grid;
    rtx.fillStyle = '#3A3A3A';
    rtx.fillRect(0, 0, size, size);
    for (let r = 0; r < grid; r++) {
      for (let c = 0; c < grid; c++) {
        const d = (hash2(c, r, 503) - 0.5) * 10;
        const tx = c * tile;
        const ty = r * tile;
        const grad = ctx.createLinearGradient(tx, ty, tx + tile, ty + tile);
        grad.addColorStop(0, shiftRgb(baseRgb, d + 4));
        grad.addColorStop(0.5, shiftRgb(baseRgb, d - 2));
        grad.addColorStop(1, shiftRgb(accRgb, d + 16, 0.35));
        ctx.fillStyle = shiftRgb(baseRgb, d);
        ctx.fillRect(tx, ty, tile, tile);
        ctx.fillStyle = grad;
        ctx.fillRect(tx, ty, tile, tile);

        // Subtle clouding wave inside tile
        ctx.strokeStyle = shiftRgb(accRgb, 4, 0.22);
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(tx + 8, ty + tile * (0.28 + hash2(c, r, 509) * 0.4));
        ctx.quadraticCurveTo(
          tx + tile * 0.5,
          ty + tile * (0.15 + hash2(r, c, 521) * 0.65),
          tx + tile - 8,
          ty + tile * (0.3 + hash2(c + 3, r, 523) * 0.45),
        );
        ctx.stroke();

        // Crisp recessed grout line
        ctx.strokeStyle = shiftRgb(accRgb, -38, 0.72);
        ctx.lineWidth = 2.6;
        ctx.strokeRect(tx, ty, tile, tile);
        btx.fillStyle = '#B8B8B8';
        btx.fillRect(tx + 2, ty + 2, tile - 4, tile - 4);
        btx.strokeStyle = '#242424';
        btx.lineWidth = 3.2;
        btx.strokeRect(tx, ty, tile, tile);
        rtx.strokeStyle = '#E8E8E8';
        rtx.lineWidth = 4;
        rtx.strokeRect(tx, ty, tile, tile);
      }
    }
  } else if (surface === 'marble') {
    // Honed veined architectural marble / granite slabs
    const grid = 2;
    const tile = size / grid;
    rtx.fillStyle = '#4E4E4E';
    rtx.fillRect(0, 0, size, size);
    ctx.fillStyle = shiftRgb(baseRgb, 0);
    ctx.fillRect(0, 0, size, size);

    for (let r = 0; r < grid; r++) {
      for (let c = 0; c < grid; c++) {
        const tx = c * tile;
        const ty = r * tile;
        const d = (hash2(c, r, 601) - 0.5) * 14;
        ctx.fillStyle = shiftRgb(baseRgb, d);
        ctx.fillRect(tx, ty, tile, tile);

        // Soft mineral cloud bands
        ctx.save();
        ctx.beginPath();
        ctx.rect(tx, ty, tile, tile);
        ctx.clip();
        for (let v = 0; v < 7; v++) {
          const sx = tx - 20;
          const sy = ty + hash2(v, c * 4 + r, 607) * tile;
          ctx.strokeStyle = shiftRgb(accRgb, (v % 2 === 0 ? -18 : 10), v % 2 === 0 ? 0.42 : 0.22);
          ctx.lineWidth = v % 3 === 0 ? 3.2 : 1.4;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          let px = sx;
          let py = sy;
          for (let s = 1; s <= 10; s++) {
            px = tx + (s / 10) * (tile + 30);
            py += (hash2(v * 11 + s, c + r * 3, 613) - 0.46) * 34;
            ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
        ctx.restore();

        // Thin polished marble slab seam
        ctx.strokeStyle = shiftRgb(accRgb, -44, 0.72);
        ctx.lineWidth = 2.4;
        ctx.strokeRect(tx, ty, tile, tile);
        btx.strokeStyle = '#343434';
        btx.lineWidth = 2.8;
        btx.strokeRect(tx, ty, tile, tile);
        rtx.strokeStyle = '#D8D8D8';
        rtx.lineWidth = 3.2;
        rtx.strokeRect(tx, ty, tile, tile);
      }
    }
  } else if (surface === 'concrete') {
    // Architectural troweled concrete slabs with subtle expansion grid & pores
    rtx.fillStyle = '#B8B8B8';
    rtx.fillRect(0, 0, size, size);
    ctx.fillStyle = shiftRgb(baseRgb, 0);
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 36; i++) {
      const x = hash2(i, 1, 701) * size;
      const y = hash2(i, 2, 701) * size;
      const r = 34 + hash2(i, 3, 701) * 76;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, i % 2 === 0 ? shiftRgb(accRgb, -10, 0.16) : 'rgba(255,255,255,0.11)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 1800; i++) {
      const x = hash2(i, 4, 709) * size;
      const y = hash2(i, 5, 709) * size;
      const d = (hash2(i, 6, 709) - 0.5) * 32;
      ctx.fillStyle = shiftRgb(baseRgb, d, 0.45);
      ctx.fillRect(x, y, 2, 2);
      const bv = Math.round(128 + d * 1.5);
      btx.fillStyle = `rgb(${bv},${bv},${bv})`;
      btx.fillRect(x, y, 2, 2);
    }
    const grid = 2;
    const cell = size / grid;
    ctx.strokeStyle = shiftRgb(accRgb, -36, 0.65);
    ctx.lineWidth = 2.6;
    btx.strokeStyle = '#3A3A3A';
    btx.lineWidth = 3.2;
    for (let i = 0; i < grid; i++) {
      ctx.beginPath();
      ctx.moveTo(i * cell, 0);
      ctx.lineTo(i * cell, size);
      ctx.moveTo(0, i * cell);
      ctx.lineTo(size, i * cell);
      ctx.stroke();
      btx.beginPath();
      btx.moveTo(i * cell, 0);
      btx.lineTo(i * cell, size);
      btx.moveTo(0, i * cell);
      btx.lineTo(size, i * cell);
      btx.stroke();
    }
  } else if (surface === 'cement_tile') {
    // Uniform single-color pressed cement paving tiles (40x40cm 4x4 grid):
    // Every tile shares the exact same matte cement tone (no per-tile color variation),
    // with crisp dark mortar seams, clean beveled rims, shallow 2x2 anti-slip grooves & fine sand grit.
    // Deep recessed mortar bed
    ctx.fillStyle = shiftRgb(accRgb, -22);
    ctx.fillRect(0, 0, size, size);
    btx.fillStyle = '#202020';
    btx.fillRect(0, 0, size, size);
    rtx.fillStyle = '#F0F0F0';
    rtx.fillRect(0, 0, size, size);

    const grid = 4;
    const tile = size / grid;
    const gap = 4.2;

    for (let r = 0; r < grid; r++) {
      for (let c = 0; c < grid; c++) {
        const tx = c * tile + gap / 2;
        const ty = r * tile + gap / 2;
        const tw = tile - gap;
        const th = tile - gap;

        // Exact uniform base cement color across ALL tiles
        ctx.fillStyle = shiftRgb(baseRgb, 0);
        ctx.fillRect(tx, ty, tw, th);

        // Uniform raised tile height in bump map + consistent matte cement roughness
        btx.fillStyle = 'rgb(178,178,178)';
        btx.fillRect(tx + 2, ty + 2, tw - 4, th - 4);
        rtx.fillStyle = 'rgb(224,224,224)';
        rtx.fillRect(tx, ty, tw, th);

        // Identical subtle chamfered bevel catch-light (top/left) & drop-edge (bottom/right)
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.fillRect(tx, ty, tw, 2.0);
        ctx.fillRect(tx, ty, 2.0, th);
        ctx.fillStyle = 'rgba(12,15,18,0.28)';
        ctx.fillRect(tx, ty + th - 2.4, tw, 2.4);
        ctx.fillRect(tx + tw - 2.4, ty, 2.4, th);

        // Clean pressed tile inset frame + 2x2 anti-slip shallow cross-grooves
        const inset = 11;
        const cxMid = tx + tw / 2;
        const cyMid = ty + th / 2;
        ctx.strokeStyle = shiftRgb(accRgb, -18, 0.56);
        ctx.lineWidth = 2.0;
        ctx.strokeRect(tx + inset, ty + inset, tw - inset * 2, th - inset * 2);

        ctx.beginPath();
        ctx.moveTo(cxMid, ty + 3);
        ctx.lineTo(cxMid, ty + th - 3);
        ctx.moveTo(tx + 3, cyMid);
        ctx.lineTo(tx + tw - 3, cyMid);
        ctx.stroke();

        // Subtle micro catch-light beside grooves so tiles stay legible in semi-dark cement tones
        ctx.strokeStyle = 'rgba(255,255,255,0.09)';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(cxMid + 1.5, ty + 4);
        ctx.lineTo(cxMid + 1.5, ty + th - 4);
        ctx.moveTo(tx + 4, cyMid + 1.5);
        ctx.lineTo(tx + tw - 4, cyMid + 1.5);
        ctx.stroke();

        // Matching shallow groove channels in bump map
        btx.strokeStyle = '#6A6A6A';
        btx.lineWidth = 2.5;
        btx.strokeRect(tx + inset, ty + inset, tw - inset * 2, th - inset * 2);
        btx.beginPath();
        btx.moveTo(cxMid, ty + 2);
        btx.lineTo(cxMid, ty + th - 2);
        btx.moveTo(tx + 2, cyMid);
        btx.lineTo(tx + tw - 2, cyMid);
        btx.stroke();
      }
    }

    // Even, ultra-fine pressed cement mineral grit (keeps every tile visually identical in color)
    for (let i = 0; i < 3200; i++) {
      const x = hash2(i, 1, 751) * size;
      const y = hash2(i, 2, 751) * size;
      const sz = 1 + hash2(i, 3, 751) * 1.4;
      const d = (hash2(i, 4, 751) - 0.5) * 26;
      ctx.fillStyle = shiftRgb(baseRgb, d, 0.28);
      ctx.fillRect(x, y, sz, sz);
      if (i % 2 === 0) {
        const bv = Math.round(Math.max(60, Math.min(225, 174 + d * 1.3)));
        btx.fillStyle = `rgba(${bv},${bv},${bv},0.38)`;
        btx.fillRect(x, y, sz, sz);
      }
    }
  } else if (surface === 'carpet') {
    // Tactile woven bouclé textile carpet
    rtx.fillStyle = '#EAEAEA';
    rtx.fillRect(0, 0, size, size);
    const step = 6;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const alt = ((x / step + y / step) & 1) === 0;
        const j = (hash2(x, y, 44) - 0.5) * 14;
        ctx.fillStyle = shiftRgb(alt ? baseRgb : accRgb, j, alt ? 0.5 : 0.35);
        ctx.fillRect(x, y, step - 1, step - 1);
        const bv = Math.round((alt ? 148 : 108) + j);
        btx.fillStyle = `rgb(${bv},${bv},${bv})`;
        btx.fillRect(x, y, step - 1, step - 1);
      }
    }
  } else if (surface === 'cafe_tile') {
    const grid = 8;
    const tile = size / grid;
    rtx.fillStyle = '#6A6A6A';
    rtx.fillRect(0, 0, size, size);
    for (let r = 0; r < grid; r++) {
      for (let c = 0; c < grid; c++) {
        const alt = (r + c) % 2 === 0;
        const d = (hash2(c, r, 61) - 0.5) * 8;
        ctx.fillStyle = shiftRgb(alt ? accRgb : baseRgb, d);
        ctx.fillRect(c * tile, r * tile, tile, tile);
        ctx.strokeStyle = 'rgba(70,60,50,0.28)';
        ctx.lineWidth = 1.8;
        ctx.strokeRect(c * tile, r * tile, tile, tile);
        btx.strokeStyle = '#383838';
        btx.lineWidth = 2.4;
        btx.strokeRect(c * tile, r * tile, tile, tile);
        rtx.strokeStyle = '#E0E0E0';
        rtx.lineWidth = 3;
        rtx.strokeRect(c * tile, r * tile, tile, tile);
      }
    }
  } else if (surface === 'gravel') {
    rtx.fillStyle = '#EBEBEB';
    rtx.fillRect(0, 0, size, size);
    for (let i = 0; i < 650; i++) {
      const x = hash2(i, 1, 131) * size;
      const y = hash2(i, 2, 131) * size;
      const rx = 2.2 + hash2(i, 3, 131) * 5.2;
      const ry = rx * (0.65 + hash2(i, 4, 131) * 0.35);
      const a = hash2(i, 5, 131) * Math.PI;
      const d = (hash2(i, 6, 131) - 0.5) * 42;
      ctx.fillStyle = shiftRgb(i % 2 === 0 ? baseRgb : accRgb, d, 0.85);
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, a, 0, Math.PI * 2);
      ctx.fill();
      const bv = Math.round(115 + hash2(i, 7, 131) * 90);
      btx.fillStyle = `rgb(${bv},${bv},${bv})`;
      btx.beginPath();
      btx.ellipse(x, y, rx, ry, a, 0, Math.PI * 2);
      btx.fill();
    }
  } else if (surface === 'water') {
    rtx.fillStyle = '#222222';
    rtx.fillRect(0, 0, size, size);
    for (let y = 16; y < size; y += 32) {
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      btx.strokeStyle = 'rgba(180,180,180,0.4)';
      btx.lineWidth = 4;
      btx.beginPath();
      for (let x = 0; x <= size; x += 16) {
        const wy = y + Math.sin((x / size) * Math.PI * 4 + y * 0.1) * 7;
        if (x === 0) {
          ctx.moveTo(x, wy);
          btx.moveTo(x, wy);
        } else {
          ctx.lineTo(x, wy);
          btx.lineTo(x, wy);
        }
      }
      ctx.stroke();
      btx.stroke();
    }
  }

  return {
    map: finalizeTex(cCol, true, aniso),
    bumpMap: finalizeTex(cBump, false, aniso),
    roughnessMap: finalizeTex(cRough, false, aniso),
  };
}

/**
 * Generates a crisp aspect-aware full-field decal CanvasTexture for stadium `football_turf`
 * or painted two-tone `sport_court` floor regions. Markings automatically align along the
 * longer axis of the drawn rectangle so every pitch/court looks sharp & unmistakable!
 */
export function buildPitchOverlayTexture(
  surface: 'football_turf' | 'sport_court',
  widthM: number,
  heightM: number,
  color: string,
  accent: string,
  aniso: number,
): THREE.CanvasTexture {
  const portrait = heightM > widthM * 1.05;
  const longM = Math.max(widthM, heightM, 1);
  const shortM = Math.max(Math.min(widthM, heightM), 1);
  const ratio = Math.min(3.2, Math.max(1.0, longM / shortM));

  const longPx = 1024;
  const shortPx = Math.max(320, Math.round(longPx / ratio));
  const cw = portrait ? shortPx : longPx;
  const ch = portrait ? longPx : shortPx;

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.save();
    if (portrait) {
      // Draw cleanly in landscape coordinates (0..longPx, 0..shortPx), rotated 90 deg
      ctx.translate(cw / 2, ch / 2);
      ctx.rotate(Math.PI / 2);
      ctx.translate(-longPx / 2, -shortPx / 2);
    }

    const W = longPx;
    const H = shortPx;
    const padX = Math.max(22, W * 0.048);
    const padY = Math.max(18, H * 0.068);
    const fx = padX;
    const fy = padY;
    const fw = W - padX * 2;
    const fh = H - padY * 2;
    const midX = W / 2;
    const midY = H / 2;

    if (surface === 'football_turf') {
      // Subtle translucent stadium mowing stripes across the exact pitch length
      const stripeCount = 12;
      const sw = fw / stripeCount;
      for (let i = 0; i < stripeCount; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.075)' : 'rgba(6,36,14,0.11)';
        ctx.fillRect(fx + i * sw, fy, sw, fh);
      }

      // Slightly darker mowed apron border around the outside of touchlines
      ctx.fillStyle = 'rgba(8, 42, 16, 0.22)';
      ctx.fillRect(0, 0, W, fy);
      ctx.fillRect(0, fy + fh, W, H - (fy + fh));
      ctx.fillRect(0, fy, fx, fh);
      ctx.fillRect(fx + fw, fy, W - (fx + fw), fh);

      // Crisp chalk-white FIFA/futsal field lines
      const lw = Math.max(5.5, Math.min(10, Math.min(fw, fh) * 0.0155));
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.98)';
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Outer touchline & goal lines
      ctx.strokeRect(fx, fy, fw, fh);

      // Halfway line
      ctx.beginPath();
      ctx.moveTo(midX, fy);
      ctx.lineTo(midX, fy + fh);
      ctx.stroke();

      // Center circle + kickoff spot
      const centerR = Math.min(fw * 0.11, fh * 0.21);
      ctx.beginPath();
      ctx.arc(midX, midY, centerR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(midX, midY, lw * 0.95, 0, Math.PI * 2);
      ctx.fill();

      // Penalty areas (18-yard boxes), goal areas (6-yard boxes), penalty spots & arcs
      const penW = fw * 0.155;
      const penH = fh * 0.54;
      const goalW = fw * 0.056;
      const goalH = fh * 0.26;
      const penSpotOffset = fw * 0.108;
      const arcR = centerR * 0.85;
      const arcAngle = Math.acos(Math.min(0.95, Math.max(0.1, (penW - penSpotOffset) / arcR)));

      // Left side
      ctx.strokeRect(fx, midY - penH / 2, penW, penH);
      ctx.strokeRect(fx, midY - goalH / 2, goalW, goalH);
      ctx.beginPath();
      ctx.arc(fx + penSpotOffset, midY, lw * 0.82, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(fx + penSpotOffset, midY, arcR, -arcAngle, arcAngle);
      ctx.stroke();

      // Right side
      ctx.strokeRect(fx + fw - penW, midY - penH / 2, penW, penH);
      ctx.strokeRect(fx + fw - goalW, midY - goalH / 2, goalW, goalH);
      ctx.beginPath();
      ctx.arc(fx + fw - penSpotOffset, midY, lw * 0.82, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(fx + fw - penSpotOffset, midY, arcR, Math.PI - arcAngle, Math.PI + arcAngle);
      ctx.stroke();

      // 4 corner quarter-arcs
      const cornerR = Math.max(12, Math.min(fw, fh) * 0.036);
      const drawCorner = (cx: number, cy: number, a0: number, a1: number) => {
        ctx.beginPath();
        ctx.arc(cx, cy, cornerR, a0, a1);
        ctx.stroke();
      };
      drawCorner(fx, fy, 0, Math.PI / 2);
      drawCorner(fx + fw, fy, Math.PI / 2, Math.PI);
      drawCorner(fx + fw, fy + fh, Math.PI, Math.PI * 1.5);
      drawCorner(fx, fy + fh, Math.PI * 1.5, Math.PI * 2);
    } else {
      // Two-tone acrylic basketball / volleyball court: colored inner playing area + warm/contrasting apron
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.88;
      ctx.fillRect(0, 0, W, fy);
      ctx.fillRect(0, fy + fh, W, H - (fy + fh));
      ctx.fillRect(0, fy, fx, fh);
      ctx.fillRect(fx + fw, fy, W - (fx + fw), fh);

      // Painted inner key lanes & center circle in accent contrast
      const keyW = fw * 0.185;
      const keyH = fh * 0.34;
      const ftR = keyH * 0.5;
      const centerR = Math.min(fw * 0.095, fh * 0.19);
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.86;
      ctx.fillRect(fx, midY - keyH / 2, keyW, keyH);
      ctx.fillRect(fx + fw - keyW, midY - keyH / 2, keyW, keyH);
      ctx.beginPath();
      ctx.arc(midX, midY, centerR, 0, Math.PI * 2);
      ctx.fill();

      // Subtle glossy acrylic center inner ring using base color
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.25;
      ctx.beginPath();
      ctx.arc(midX, midY, centerR * 0.45, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 1;
      const lw = Math.max(5.5, Math.min(9.5, Math.min(fw, fh) * 0.015));
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Outer boundary + halfway line + center circle
      ctx.strokeRect(fx, fy, fw, fh);
      ctx.beginPath();
      ctx.moveTo(midX, fy);
      ctx.lineTo(midX, fy + fh);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(midX, midY, centerR, 0, Math.PI * 2);
      ctx.stroke();

      // Key boxes & free-throw circles
      ctx.strokeRect(fx, midY - keyH / 2, keyW, keyH);
      ctx.beginPath();
      ctx.arc(fx + keyW, midY, ftR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeRect(fx + fw - keyW, midY - keyH / 2, keyW, keyH);
      ctx.beginPath();
      ctx.arc(fx + fw - keyW, midY, ftR, 0, Math.PI * 2);
      ctx.stroke();

      // 3-point arcs
      const threeR = Math.min(fh * 0.41, fw * 0.27);
      const hoopOff = fw * 0.045;
      ctx.beginPath();
      ctx.arc(fx + hoopOff, midY, threeR, -Math.PI * 0.43, Math.PI * 0.43);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(fx + fw - hoopOff, midY, threeR, Math.PI - Math.PI * 0.43, Math.PI + Math.PI * 0.43);
      ctx.stroke();

      // Subtle dashed volleyball attack lines (classic Iranian multi-sport schoolyard!)
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 245, 200, 0.58)';
      ctx.lineWidth = lw * 0.65;
      ctx.setLineDash([12, 10]);
      const atkOff = fw * 0.16;
      ctx.beginPath();
      ctx.moveTo(midX - atkOff, fy);
      ctx.lineTo(midX - atkOff, fy + fh);
      ctx.moveTo(midX + atkOff, fy);
      ctx.lineTo(midX + atkOff, fy + fh);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, aniso));
  tex.needsUpdate = true;
  return tex;
}

/** Fine-grain satin furniture wood PBR set (desks, teacher desk, doors, frames, chairs) */
export function buildWoodGrainPBR(color: string, aniso: number): PBRTextureSet {
  const size = 512;
  const [cCol, ctx] = makeCanvas(size, size);
  const [cBump, btx] = makeCanvas(size, size);
  const [cRough, rtx] = makeCanvas(size, size);
  const rgb = parseHex(color);

  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);
  btx.fillStyle = '#808080';
  btx.fillRect(0, 0, size, size);
  rtx.fillStyle = '#868686';
  rtx.fillRect(0, 0, size, size);

  // Broad warm tonal variation bands
  for (let i = 0; i < 8; i++) {
    const y = (i / 8) * size;
    const g = ctx.createLinearGradient(0, y, 0, y + size / 8);
    const d = (hash2(i, 2, 11) - 0.5) * 16;
    g.addColorStop(0, shiftRgb(rgb, d, 0.28));
    g.addColorStop(0.5, shiftRgb(rgb, -d, 0.12));
    g.addColorStop(1, shiftRgb(rgb, d, 0.28));
    ctx.fillStyle = g;
    ctx.fillRect(0, y, size, size / 8);
  }

  // Dense realistic horizontal wood fibers + fine pores
  for (let i = 0; i < 110; i++) {
    const y0 = (i / 110) * size;
    const amp = 2 + hash2(i, 3, 21) * 6;
    const ph = hash2(i, 4, 21) * Math.PI * 2;
    const dark = i % 3 === 0;
    ctx.strokeStyle = dark ? shiftRgb(rgb, -28, 0.22) : shiftRgb(rgb, 18, 0.14);
    ctx.lineWidth = dark ? 1.5 : 0.9;
    btx.strokeStyle = dark ? 'rgba(92,92,92,0.34)' : 'rgba(154,154,154,0.24)';
    btx.lineWidth = 1.1;
    rtx.strokeStyle = dark ? 'rgba(155,155,155,0.25)' : 'rgba(105,105,105,0.22)';
    rtx.lineWidth = 1.2;

    ctx.beginPath();
    btx.beginPath();
    rtx.beginPath();
    for (let x = 0; x <= size; x += 16) {
      const y = y0 + Math.sin((x / size) * Math.PI * 2 + ph) * amp;
      if (x === 0) {
        ctx.moveTo(x, y);
        btx.moveTo(x, y);
        rtx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
        btx.lineTo(x, y);
        rtx.lineTo(x, y);
      }
    }
    ctx.stroke();
    btx.stroke();
    rtx.stroke();
  }

  // Micro wood pores
  for (let i = 0; i < 420; i++) {
    const x = hash2(i, 5, 33) * size;
    const y = hash2(i, 6, 33) * size;
    const w = 4 + hash2(i, 7, 33) * 14;
    ctx.fillStyle = shiftRgb(rgb, -36, 0.14);
    ctx.fillRect(x, y, w, 1);
    btx.fillStyle = 'rgba(65,65,65,0.35)';
    btx.fillRect(x, y, w, 1);
  }

  return {
    map: finalizeTex(cCol, true, aniso),
    bumpMap: finalizeTex(cBump, false, aniso),
    roughnessMap: finalizeTex(cRough, false, aniso),
  };
}

/** Subtle trowel-finished Venetian lime plaster wall texture with soft vertical AO shading */
export function buildPlasterPBR(color: string, aniso: number): PBRTextureSet {
  const size = 512;
  const [cCol, ctx] = makeCanvas(size, size);
  const [cBump, btx] = makeCanvas(size, size);
  const rgb = parseHex(color);

  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);
  btx.fillStyle = '#808080';
  btx.fillRect(0, 0, size, size);

  // Soft cloudy trowel lime plaster patches
  for (let i = 0; i < 90; i++) {
    const x = hash2(i, 1, 401) * size;
    const y = hash2(i, 2, 401) * size;
    const r = 24 + hash2(i, 3, 401) * 72;
    const d = (hash2(i, 4, 401) - 0.5) * 14;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, shiftRgb(rgb, d, 0.24));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    const bv = Math.round(128 + d * 1.8);
    const bg = btx.createRadialGradient(x, y, 2, x, y, r * 0.7);
    bg.addColorStop(0, `rgba(${bv},${bv},${bv},0.28)`);
    bg.addColorStop(1, 'rgba(128,128,128,0)');
    btx.fillStyle = bg;
    btx.beginPath();
    btx.arc(x, y, r * 0.7, 0, Math.PI * 2);
    btx.fill();
  }

  // Fine plaster micro-stipple
  for (let i = 0; i < 2400; i++) {
    const x = hash2(i, 5, 409) * size;
    const y = hash2(i, 6, 409) * size;
    const d = (hash2(i, 7, 409) - 0.5) * 16;
    ctx.fillStyle = shiftRgb(rgb, d, 0.22);
    ctx.fillRect(x, y, 2, 2);
    const bv = Math.round(128 + d * 1.4);
    btx.fillStyle = `rgb(${bv},${bv},${bv})`;
    btx.fillRect(x, y, 2, 2);
  }

  // Gentle vertical contact ambient-occlusion near baseboard & ceiling cornice
  const ao = ctx.createLinearGradient(0, 0, 0, size);
  ao.addColorStop(0, 'rgba(56, 44, 32, 0.085)');
  ao.addColorStop(0.14, 'rgba(255, 255, 255, 0.02)');
  ao.addColorStop(0.84, 'rgba(0, 0, 0, 0)');
  ao.addColorStop(1, 'rgba(56, 44, 32, 0.11)');
  ctx.fillStyle = ao;
  ctx.fillRect(0, 0, size, size);

  const map = finalizeTex(cCol, true, aniso);
  map.wrapT = THREE.ClampToEdgeWrapping;
  const bumpMap = finalizeTex(cBump, false, aniso);
  return { map, bumpMap };
}

/**
 * Seamless tileable troweled gray cement / rendered concrete wall PBR texture set.
 * Wraps cleanly horizontally and vertically so tall & wide exterior/interior walls never stretch or show seams.
 */
export function buildCementWallPBR(color: string, aniso: number): PBRTextureSet {
  const size = 512;
  const [cCol, ctx] = makeCanvas(size, size);
  const [cBump, btx] = makeCanvas(size, size);
  const [cRough, rtx] = makeCanvas(size, size);
  const rgb = parseHex(color);

  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);
  btx.fillStyle = '#848484';
  btx.fillRect(0, 0, size, size);
  rtx.fillStyle = '#E4E4E4';
  rtx.fillRect(0, 0, size, size);

  // Seamless wrap-around radial trowel & curing clouds (drawn across 3x3 torus offsets near edges)
  const drawWrappedBlob = (
    target: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    inner: string,
    outer: string,
  ) => {
    for (let ox = -1; ox <= 1; ox++) {
      const bx = x + ox * size;
      if (bx + r < 0 || bx - r > size) continue;
      for (let oy = -1; oy <= 1; oy++) {
        const by = y + oy * size;
        if (by + r < 0 || by - r > size) continue;
        const g = target.createRadialGradient(bx, by, 2, bx, by, r);
        g.addColorStop(0, inner);
        g.addColorStop(1, outer);
        target.fillStyle = g;
        target.beginPath();
        target.arc(bx, by, r, 0, Math.PI * 2);
        target.fill();
      }
    }
  };

  for (let i = 0; i < 85; i++) {
    const x = hash2(i, 1, 821) * size;
    const y = hash2(i, 2, 821) * size;
    const r = 28 + hash2(i, 3, 821) * 76;
    const d = (hash2(i, 4, 821) - 0.5) * 20;
    drawWrappedBlob(ctx, x, y, r, shiftRgb(rgb, d, 0.22), 'rgba(0,0,0,0)');
    const bv = Math.round(132 + d * 1.9);
    drawWrappedBlob(btx, x, y, r * 0.72, `rgba(${bv},${bv},${bv},0.32)`, 'rgba(132,132,132,0)');
    const rv = Math.round(Math.max(198, Math.min(248, 228 - d * 0.9)));
    drawWrappedBlob(rtx, x, y, r * 0.85, `rgba(${rv},${rv},${rv},0.28)`, 'rgba(228,228,228,0)');
  }

  // Subtle horizontal float / steel-trowel sweep streaks (wrapped seamlessly in X)
  for (let i = 0; i < 42; i++) {
    const y = hash2(i, 1, 827) * size;
    const x = hash2(i, 2, 827) * size;
    const w = 55 + hash2(i, 3, 827) * 140;
    const h = 4 + hash2(i, 4, 827) * 10;
    const d = (hash2(i, 5, 827) - 0.5) * 16;
    const col = shiftRgb(rgb, d, 0.14);
    ctx.fillStyle = col;
    ctx.fillRect(x, y, w, h);
    if (x + w > size) ctx.fillRect(x - size, y, w, h);
    const bv = Math.round(132 + d * 1.5);
    btx.fillStyle = `rgba(${bv},${bv},${bv},0.18)`;
    btx.fillRect(x, y, w, h * 0.7);
    if (x + w > size) btx.fillRect(x - size, y, w, h * 0.7);
  }

  // Dense fine sand-cement aggregate & tiny concrete air-void pinholes
  for (let i = 0; i < 4200; i++) {
    const x = hash2(i, 5, 839) * size;
    const y = hash2(i, 6, 839) * size;
    const sz = i % 9 === 0 ? 2.2 : 1.3;
    const d = (hash2(i, 7, 839) - 0.5) * 34;
    ctx.fillStyle = shiftRgb(rgb, d, 0.34);
    ctx.fillRect(x, y, sz, sz);
    const bv = Math.round(Math.max(38, Math.min(230, 134 + d * 1.9)));
    btx.fillStyle = `rgba(${bv},${bv},${bv},0.55)`;
    btx.fillRect(x, y, sz, sz);
  }

  // Realistic small recessed concrete bug-holes / mineral pits
  for (let i = 0; i < 95; i++) {
    const x = hash2(i, 8, 853) * size;
    const y = hash2(i, 9, 853) * size;
    const r = 0.7 + hash2(i, 10, 853) * 1.35;
    ctx.fillStyle = shiftRgb(rgb, -42, 0.42);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    btx.fillStyle = 'rgba(42,42,42,0.75)';
    btx.beginPath();
    btx.arc(x, y, r, 0, Math.PI * 2);
    btx.fill();
  }

  // Subtle architectural cement render reveal / control joint seams (1 horizontal + 1 vertical per tile)
  const seamPos = size / 2;
  ctx.strokeStyle = shiftRgb(rgb, -34, 0.36);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, seamPos);
  ctx.lineTo(size, seamPos);
  ctx.moveTo(seamPos, 0);
  ctx.lineTo(seamPos, size);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(0, seamPos + 1.5);
  ctx.lineTo(size, seamPos + 1.5);
  ctx.moveTo(seamPos + 1.5, 0);
  ctx.lineTo(seamPos + 1.5, size);
  ctx.stroke();

  btx.strokeStyle = 'rgba(56,56,56,0.68)';
  btx.lineWidth = 2.0;
  btx.beginPath();
  btx.moveTo(0, seamPos);
  btx.lineTo(size, seamPos);
  btx.moveTo(seamPos, 0);
  btx.lineTo(seamPos, size);
  btx.stroke();

  const map = finalizeTex(cCol, true, aniso);
  const bumpMap = finalizeTex(cBump, false, aniso);
  const roughnessMap = finalizeTex(cRough, false, aniso);
  return { map, bumpMap, roughnessMap };
}

/**
 * Seamless tileable running-bond fired school brick wall PBR texture set.
 * Exact integer layout (4 cols x 16 rows on 512x512) wraps seamlessly horizontally & vertically.
 */
export function buildBrickWallPBR(color: string, aniso: number): PBRTextureSet {
  const size = 512;
  const [cCol, ctx] = makeCanvas(size, size);
  const [cBump, btx] = makeCanvas(size, size);
  const [cRough, rtx] = makeCanvas(size, size);
  const rgb = parseHex(color);

  // Adaptive sand-lime cement mortar tone (warm pale stone for red/ochre brick, soft gray for pale/dark brick)
  const lum = (rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114) / 255;
  const mortarR = lum > 0.72 ? 176 : lum < 0.25 ? 112 : 206;
  const mortarG = lum > 0.72 ? 170 : lum < 0.25 ? 109 : 196;
  const mortarB = lum > 0.72 ? 160 : lum < 0.25 ? 104 : 182;
  ctx.fillStyle = `rgb(${mortarR},${mortarG},${mortarB})`;
  ctx.fillRect(0, 0, size, size);

  // Deep recessed mortar bed in bump map + ultra-matte roughness
  btx.fillStyle = '#2A2A2A';
  btx.fillRect(0, 0, size, size);
  rtx.fillStyle = '#F6F6F6';
  rtx.fillRect(0, 0, size, size);

  // Subtle gritty sand texture inside the mortar joints
  for (let i = 0; i < 1400; i++) {
    const x = hash2(i, 1, 701) * size;
    const y = hash2(i, 2, 701) * size;
    const d = (hash2(i, 3, 701) - 0.5) * 24;
    ctx.fillStyle = `rgb(${clampByte(mortarR + d)},${clampByte(mortarG + d)},${clampByte(mortarB + d)})`;
    ctx.fillRect(x, y, 2, 2);
  }

  const cols = 4;
  const rows = 16;
  const cellW = size / cols; // 128px exact
  const cellH = size / rows; // 32px exact
  const jointX = 5;
  const jointY = 4;

  for (let row = 0; row < rows; row++) {
    const stagger = row % 2 === 1 ? cellW / 2 : 0;
    const by = row * cellH + jointY / 2;
    const bh = cellH - jointY;

    for (let c = -1; c <= cols; c++) {
      const wrapCol = ((c % cols) + cols) % cols;
      const bx = c * cellW + stagger + jointX / 2;
      const bw = cellW - jointX;
      if (bx + bw < 0 || bx > size) continue;

      // Kiln-fired per-brick color & roughness variance (consistent across tile seam via wrapCol!)
      const h1 = hash2(wrapCol, row, 719);
      const h2 = hash2(wrapCol, row, 733);
      const h3 = hash2(wrapCol, row, 751);
      const isDarkFired = h3 > 0.87;
      const isWarmLight = h3 < 0.14;
      const deltaBase = (h1 - 0.5) * 32 + (isDarkFired ? -22 : isWarmLight ? 15 : 0);
      const deltaR = deltaBase + (h2 - 0.5) * 14;
      const deltaG = deltaBase * 0.86 + (0.5 - h2) * 8;
      const deltaB = deltaBase * 0.74 - (isWarmLight ? 4 : 0);

      const br = clampByte(rgb[0] + deltaR);
      const bg = clampByte(rgb[1] + deltaG);
      const bb = clampByte(rgb[2] + deltaB);

      // Horizontal kiln gradient across each individual brick
      const grad = ctx.createLinearGradient(bx, by, bx, by + bh);
      grad.addColorStop(0, `rgb(${clampByte(br + 14)},${clampByte(bg + 11)},${clampByte(bb + 9)})`);
      grad.addColorStop(0.18, `rgb(${br},${bg},${bb})`);
      grad.addColorStop(0.84, `rgb(${clampByte(br - 7)},${clampByte(bg - 6)},${clampByte(bb - 5)})`);
      grad.addColorStop(1, `rgb(${clampByte(br - 22)},${clampByte(bg - 19)},${clampByte(bb - 16)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(bx, by, bw, bh);

      // Subtle mottled firing blotch on one side of the brick
      const spotX = bx + (0.2 + h2 * 0.6) * bw;
      const spotY = by + bh * 0.5;
      const sg = ctx.createRadialGradient(spotX, spotY, 2, spotX, spotY, bw * 0.48);
      const blotchShift = h1 > 0.5 ? -18 : 12;
      sg.addColorStop(
        0,
        `rgba(${clampByte(br + blotchShift)},${clampByte(bg + blotchShift * 0.85)},${clampByte(bb + blotchShift * 0.7)},0.28)`,
      );
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(bx, by, bw, bh);

      // Crisp chamfered top sunlit edge & shadow lower lip in both albedo and bump map
      ctx.fillStyle = 'rgba(255, 244, 228, 0.14)';
      ctx.fillRect(bx + 1, by, bw - 2, 2);
      ctx.fillStyle = 'rgba(28, 16, 12, 0.24)';
      ctx.fillRect(bx, by + bh - 2, bw, 2);

      // Subtle recessed brick relief in bump map (varies per brick so wall isn't flat plastic)
      const bumpVal = Math.round(182 + (h1 - 0.5) * 44);
      btx.fillStyle = `rgb(${bumpVal - 36},${bumpVal - 36},${bumpVal - 36})`;
      btx.fillRect(bx, by, bw, bh);
      btx.fillStyle = `rgb(${bumpVal},${bumpVal},${bumpVal})`;
      btx.fillRect(bx + 2, by + 2, bw - 4, bh - 4);

      // Matte clay roughness variation per brick
      const rVal = Math.round(204 + (h2 - 0.5) * 32);
      rtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rtx.fillRect(bx, by, bw, bh);

      // Clay pores / kiln micro-pits across brick surface
      for (let p = 0; p < 18; p++) {
        const px = bx + 2 + hash2(wrapCol * 31 + p, row, 769) * (bw - 4);
        const py = by + 2 + hash2(wrapCol * 31 + p, row, 773) * (bh - 4);
        const pw = 1 + Math.floor(hash2(p, row + wrapCol, 787) * 3);
        const pitDark = hash2(p, wrapCol, 797) > 0.35;
        ctx.fillStyle = pitDark ? 'rgba(28,16,12,0.16)' : 'rgba(255,240,224,0.10)';
        ctx.fillRect(px, py, pw, 1.6);
        btx.fillStyle = pitDark ? 'rgba(60,60,60,0.45)' : 'rgba(240,240,240,0.28)';
        btx.fillRect(px, py, pw, 1.6);
      }
    }
  }

  const map = finalizeTex(cCol, true, aniso);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  const bumpMap = finalizeTex(cBump, false, aniso);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  const roughnessMap = finalizeTex(cRough, false, aniso);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap, roughnessMap };
}

/** Perforated architectural acoustic ceiling tile grid */
export function buildCeilingTilePBR(color: string, aniso: number): PBRTextureSet {
  const size = 512;
  const [cCol, ctx] = makeCanvas(size, size);
  const [cBump, btx] = makeCanvas(size, size);
  const rgb = parseHex(color);

  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);
  btx.fillStyle = '#888888';
  btx.fillRect(0, 0, size, size);

  // Subtle acoustic mineral pinholes
  for (let i = 0; i < 1400; i++) {
    const x = hash2(i, 1, 503) * size;
    const y = hash2(i, 2, 503) * size;
    const r = 0.7 + hash2(i, 3, 503) * 1.1;
    ctx.fillStyle = shiftRgb(rgb, -18, 0.26);
    ctx.fillRect(x, y, r, r);
    btx.fillStyle = 'rgba(72,72,72,0.5)';
    btx.fillRect(x, y, r, r);
  }

  // Crisp beveled T-bar acoustic grid (2×2 panels)
  const step = size / 2;
  ctx.strokeStyle = shiftRgb(rgb, -24, 0.72);
  ctx.lineWidth = 4;
  btx.strokeStyle = '#3A3A3A';
  btx.lineWidth = 5;
  for (let i = 0; i <= 2; i++) {
    const p = i * step;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();

    btx.beginPath();
    btx.moveTo(p, 0);
    btx.lineTo(p, size);
    btx.moveTo(0, p);
    btx.lineTo(size, p);
    btx.stroke();
  }

  return {
    map: finalizeTex(cCol, true, aniso),
    bumpMap: finalizeTex(cBump, false, aniso),
  };
}

/** Organic bark texture for outdoor courtyard trees */
export function buildBarkPBR(color: string, aniso: number): PBRTextureSet {
  const size = 256;
  const [cCol, ctx] = makeCanvas(size, size);
  const [cBump, btx] = makeCanvas(size, size);
  const rgb = parseHex(color);

  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);
  btx.fillStyle = '#808080';
  btx.fillRect(0, 0, size, size);

  for (let i = 0; i < 64; i++) {
    const x = (i / 64) * size;
    const dark = i % 2 === 0;
    ctx.strokeStyle = dark ? shiftRgb(rgb, -28, 0.5) : shiftRgb(rgb, 18, 0.3);
    ctx.lineWidth = 2 + hash2(i, 1, 601) * 3;
    btx.strokeStyle = dark ? '#3B3B3B' : '#B8B8B8';
    btx.lineWidth = 2.5;
    ctx.beginPath();
    btx.beginPath();
    for (let y = 0; y <= size; y += 16) {
      const wx = x + Math.sin(y * 0.06 + i * 0.7) * 3;
      if (y === 0) {
        ctx.moveTo(wx, y);
        btx.moveTo(wx, y);
      } else {
        ctx.lineTo(wx, y);
        btx.lineTo(wx, y);
      }
    }
    ctx.stroke();
    btx.stroke();
  }

  return {
    map: finalizeTex(cCol, true, aniso),
    bumpMap: finalizeTex(cBump, false, aniso),
  };
}

/** Fine knitted/woven fabric bump map for character sweaters, chairs & sofas */
export function buildFabricBumpTexture(aniso: number): THREE.CanvasTexture {
  const size = 128;
  const [c, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 4) {
    for (let x = 0; x < size; x += 4) {
      const alt = ((x + y) >> 2) & 1;
      ctx.fillStyle = alt ? '#A8A8A8' : '#5E5E5E';
      ctx.fillRect(x, y, 3, 2);
      ctx.fillStyle = alt ? '#6A6A6A' : '#9E9E9E';
      ctx.fillRect(x, y + 2, 2, 2);
    }
  }
  const tex = finalizeTex(c, false, aniso);
  tex.repeat.set(4, 4);
  return tex;
}

/** Natural speckled cork board texture */
export function buildCorkTexture(color: string, aniso: number): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const rgb = parseHex(color);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 1800; i++) {
    const x = hash2(i, 1, 701) * size;
    const y = hash2(i, 2, 701) * size;
    const w = 1.5 + hash2(i, 3, 701) * 4;
    const h = 1.5 + hash2(i, 4, 701) * 3;
    const d = (hash2(i, 5, 701) - 0.5) * 46;
    ctx.fillStyle = shiftRgb(rgb, d, 0.55);
    ctx.fillRect(x, y, w, h);
  }
  return finalizeTex(c, true, aniso);
}

/** Crisp open ruled student notebook page texture */
export function buildRuledPaperTexture(aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 192);
  ctx.fillStyle = '#FCF9F2';
  ctx.fillRect(0, 0, 256, 192);

  // Center spine crease shadow
  const spine = ctx.createLinearGradient(116, 0, 140, 0);
  spine.addColorStop(0, 'rgba(0,0,0,0)');
  spine.addColorStop(0.5, 'rgba(70,56,42,0.26)');
  spine.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = spine;
  ctx.fillRect(116, 0, 24, 192);

  // Blue horizontal ruling lines
  ctx.strokeStyle = 'rgba(110, 152, 198, 0.42)';
  ctx.lineWidth = 1;
  for (let y = 22; y < 182; y += 11) {
    ctx.beginPath();
    ctx.moveTo(10, y);
    ctx.lineTo(122, y);
    ctx.moveTo(134, y);
    ctx.lineTo(246, y);
    ctx.stroke();
  }

  // Red vertical margin lines
  ctx.strokeStyle = 'rgba(214, 106, 98, 0.45)';
  ctx.beginPath();
  ctx.moveTo(26, 8);
  ctx.lineTo(26, 184);
  ctx.moveTo(230, 8);
  ctx.lineTo(230, 184);
  ctx.stroke();

  // Miniature stylized ink writing squiggles
  ctx.strokeStyle = 'rgba(42, 54, 72, 0.62)';
  ctx.lineWidth = 1.6;
  for (let r = 0; r < 9; r++) {
    const y = 20 + r * 11;
    const lenL = 32 + hash2(r, 1, 809) * 52;
    ctx.beginPath();
    ctx.moveTo(32, y);
    ctx.lineTo(32 + lenL, y);
    ctx.stroke();
    if (r < 6) {
      const lenR = 28 + hash2(r, 2, 809) * 56;
      ctx.beginPath();
      ctx.moveTo(142, y);
      ctx.lineTo(142 + lenR, y);
      ctx.stroke();
    }
  }

  return finalizeTex(c, true, aniso, false);
}

/** Stylized classroom globe equirectangular texture */
export function buildGlobeTexture(aniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const [c, ctx] = makeCanvas(w, h);
  const og = ctx.createLinearGradient(0, 0, 0, h);
  og.addColorStop(0, '#5A9BB5');
  og.addColorStop(0.5, '#3E82A0');
  og.addColorStop(1, '#5A9BB5');
  ctx.fillStyle = og;
  ctx.fillRect(0, 0, w, h);

  // Subtle lat/lon graticule grid
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Stylized landmass blobs
  const lands: [number, number, number, number, string][] = [
    [118, 92, 54, 34, '#7AA86E'],
    [152, 162, 30, 42, '#88B474'],
    [262, 82, 38, 22, '#7EA970'],
    [274, 142, 36, 42, '#C8B07C'],
    [356, 86, 68, 38, '#7CA56A'],
    [408, 174, 28, 20, '#CCA874'],
    [256, 14, 160, 12, '#EEF4F6'],
    [256, 244, 190, 12, '#EEF4F6'],
  ];
  for (const [lx, ly, rx, ry, col] of lands) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(lx, ly, rx, ry, 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(245, 236, 210, 0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  return finalizeTex(c, true, aniso, false);
}

/** Crisp minimalist analog school wall clock face */
export function buildClockFaceTexture(aniso: number): THREE.CanvasTexture {
  const s = 256;
  const [c, ctx] = makeCanvas(s, s);
  const cx = s / 2;
  const cy = s / 2;

  ctx.fillStyle = '#FCF9F2';
  ctx.fillRect(0, 0, s, s);

  // Subtle dial shadow
  const dg = ctx.createRadialGradient(cx, cy, s * 0.34, cx, cy, s * 0.5);
  dg.addColorStop(0, 'rgba(0,0,0,0)');
  dg.addColorStop(1, 'rgba(40,32,24,0.14)');
  ctx.fillStyle = dg;
  ctx.fillRect(0, 0, s, s);

  for (let i = 0; i < 60; i++) {
    const a = (i * Math.PI * 2) / 60 - Math.PI / 2;
    const major = i % 5 === 0;
    const r0 = major ? 88 : 98;
    const r1 = 110;
    ctx.strokeStyle = major ? '#26221E' : '#857D74';
    ctx.lineWidth = major ? 5 : 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }

  // Hands set to welcoming 10:10
  ctx.strokeStyle = '#1E1B18';
  ctx.lineCap = 'round';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx - 46, cy - 28);
  ctx.stroke();

  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + 66, cy - 38);
  ctx.stroke();

  ctx.strokeStyle = '#D97757';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx - 12, cy + 12);
  ctx.lineTo(cx + 22, cy + 72);
  ctx.stroke();

  ctx.fillStyle = '#D97757';
  ctx.beginPath();
  ctx.arc(cx, cy, 7, 0, Math.PI * 2);
  ctx.fill();

  return finalizeTex(c, true, aniso, false);
}

/** Ultra-crisp 1024×448 chalkboard / whiteboard canvas texture */
export function buildHighResBoardTexture(
  boardColor: string,
  locale: Locale,
  aniso: number,
): THREE.CanvasTexture {
  const w = 1024;
  const h = 448;
  const [c, ctx] = makeCanvas(w, h);
  const light = isLightColor(boardColor);
  const rgb = parseHex(boardColor);

  // Subtle vignette & slate surface gradient
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.45, 60, w * 0.5, h * 0.5, w * 0.62);
  bg.addColorStop(0, shiftRgb(rgb, light ? 6 : 8));
  bg.addColorStop(1, shiftRgb(rgb, light ? -8 : -10));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  if (!light) {
    // Authentic soft diagonal chalk-eraser dust clouds
    for (let i = 0; i < 18; i++) {
      const ex = 60 + hash2(i, 1, 907) * (w - 120);
      const ey = 50 + hash2(i, 2, 907) * (h - 100);
      const er = 48 + hash2(i, 3, 907) * 90;
      const eg = ctx.createRadialGradient(ex, ey, 4, ex, ey, er);
      eg.addColorStop(0, 'rgba(246, 248, 242, 0.042)');
      eg.addColorStop(1, 'rgba(246, 248, 242, 0)');
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.ellipse(ex, ey, er * 1.4, er * 0.72, -0.18, 0, Math.PI * 2);
      ctx.fill();
    }
    // Fine slate grain
    for (let i = 0; i < 900; i++) {
      const gx = hash2(i, 4, 911) * w;
      const gy = hash2(i, 5, 911) * h;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.04)';
      ctx.fillRect(gx, gy, 2, 2);
    }
  } else {
    // Crisp soft glossy marker-board sheen
    const sheen = ctx.createLinearGradient(0, 0, w, h * 0.7);
    sheen.addColorStop(0, 'rgba(255,255,255,0.28)');
    sheen.addColorStop(0.35, 'rgba(255,255,255,0.02)');
    sheen.addColorStop(0.55, 'rgba(255,255,255,0.16)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, w, h);
  }

  const inkMain = light ? 'rgba(28, 42, 62, 0.9)' : 'rgba(250, 248, 240, 0.92)';
  const inkWarm = light ? 'rgba(212, 92, 54, 0.9)' : 'rgba(255, 224, 124, 0.92)';
  const inkMint = light ? 'rgba(42, 124, 92, 0.86)' : 'rgba(164, 228, 212, 0.88)';
  const inkBlue = light ? 'rgba(48, 102, 158, 0.85)' : 'rgba(162, 206, 248, 0.86)';
  const fontFamily =
    locale === 'fa' ? '"Vazirmatn", "Inter", sans-serif' : '"Inter", "Vazirmatn", sans-serif';

  // Lesson title
  ctx.fillStyle = inkMain;
  ctx.font = `600 44px ${fontFamily}`;
  ctx.direction = locale === 'fa' ? 'rtl' : 'ltr';
  ctx.textAlign = 'center';
  ctx.fillText(locale === 'fa' ? 'به کلاس درس خوش آمدید' : 'Welcome to Class', w / 2, 82);

  // Double chalk underline
  ctx.strokeStyle = inkWarm;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(w / 2 - 220, 104);
  ctx.quadraticCurveTo(w / 2, 100, w / 2 + 220, 105);
  ctx.stroke();

  // Left: Coordinate plane + smooth parabola graph
  const ox = 205;
  const oy = 328;
  ctx.strokeStyle = light ? 'rgba(30,45,65,0.12)' : 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 1.5;
  for (let g = -90; g <= 90; g += 30) {
    ctx.beginPath();
    ctx.moveTo(ox + g, oy - 135);
    ctx.lineTo(ox + g, oy + 35);
    ctx.stroke();
  }
  for (let g = -120; g <= 30; g += 30) {
    ctx.beginPath();
    ctx.moveTo(ox - 105, oy + g);
    ctx.lineTo(ox + 105, oy + g);
    ctx.stroke();
  }
  ctx.strokeStyle = inkMint;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(ox - 115, oy);
  ctx.lineTo(ox + 115, oy);
  ctx.moveTo(ox, oy + 42);
  ctx.lineTo(ox, oy - 148);
  ctx.stroke();
  ctx.strokeStyle = inkWarm;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  for (let x = -80; x <= 80; x += 4) {
    const px = ox + x;
    const py = oy - (x * x) * 0.021;
    if (x === -80) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.font = 'italic 24px "Inter", serif';
  ctx.direction = 'ltr';
  ctx.fillStyle = inkWarm;
  ctx.fillText('y = x²', ox + 78, oy - 118);

  // Center: Geometry right triangle & Pythagorean theorem
  ctx.strokeStyle = inkBlue;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(430, 336);
  ctx.lineTo(590, 336);
  ctx.lineTo(430, 212);
  ctx.closePath();
  ctx.stroke();
  ctx.strokeRect(430, 314, 22, 22);
  ctx.fillStyle = inkMain;
  ctx.font = '500 28px "Inter", serif';
  ctx.fillText('a² + b² = c²', 515, 386);
  ctx.font = 'italic 22px "Inter", serif';
  ctx.fillStyle = inkBlue;
  ctx.fillText('a', 410, 280);
  ctx.fillText('b', 508, 360);
  ctx.fillText('c', 524, 260);

  // Right: Lesson checklist / agenda bullets
  const bullets =
    locale === 'fa'
      ? ['۱. مرور درس جلسه قبل', '۲. تمرین گروهی و گفتگو', '۳. پرسش و پاسخ پای تخته']
      : ['1. Review last lesson', '2. Group discussion', '3. Q&A at the board'];
  ctx.fillStyle = inkMain;
  ctx.font = `500 25px ${fontFamily}`;
  ctx.direction = locale === 'fa' ? 'rtl' : 'ltr';
  ctx.textAlign = locale === 'fa' ? 'right' : 'left';
  const bx = locale === 'fa' ? 950 : 685;
  bullets.forEach((line, idx) => {
    ctx.fillText(line, bx, 218 + idx * 56);
  });

  // Subtle top date corner badge
  ctx.fillStyle = inkMint;
  ctx.font = `500 18px ${fontFamily}`;
  ctx.textAlign = locale === 'fa' ? 'left' : 'right';
  ctx.fillText(locale === 'fa' ? 'فیزیک و ریاضی · صدا ۳بعدی' : 'Math & Acoustics · 3D Audio', locale === 'fa' ? 42 : w - 42, 46);

  return finalizeTex(c, true, aniso, false);
}

/** Soft feathered gradient texture for volumetric window sunlight shafts */
export function buildSunbeamTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 256);
  const vg = ctx.createLinearGradient(0, 0, 0, 256);
  vg.addColorStop(0, 'rgba(255, 246, 218, 0.85)');
  vg.addColorStop(0.35, 'rgba(255, 244, 212, 0.42)');
  vg.addColorStop(0.78, 'rgba(255, 240, 200, 0.12)');
  vg.addColorStop(1, 'rgba(255, 240, 200, 0)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, 128, 256);

  // Soft lateral feathering using destination-in
  ctx.globalCompositeOperation = 'destination-in';
  const hg = ctx.createLinearGradient(0, 0, 128, 0);
  hg.addColorStop(0, 'rgba(0,0,0,0)');
  hg.addColorStop(0.22, 'rgba(0,0,0,1)');
  hg.addColorStop(0.78, 'rgba(0,0,0,1)');
  hg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = hg;
  ctx.fillRect(0, 0, 128, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Soft gradient sky dome panorama visible through windows and around campus */
export function buildSkyDomeTexture(mood: LightingMood): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const [c, ctx] = makeCanvas(w, h);
  const g = ctx.createLinearGradient(0, 0, 0, h);

  if (mood === 'day') {
    g.addColorStop(0, '#6DA9DC');
    g.addColorStop(0.28, '#A4CBEB');
    g.addColorStop(0.46, '#DCECF6');
    g.addColorStop(0.54, '#F5EFE4');
    g.addColorStop(1, '#D8D1C5');
  } else if (mood === 'sunset') {
    g.addColorStop(0, '#2B3E68');
    g.addColorStop(0.25, '#6F5878');
    g.addColorStop(0.42, '#DC8560');
    g.addColorStop(0.52, '#FFD59E');
    g.addColorStop(0.62, '#D8B498');
    g.addColorStop(1, '#9E8570');
  } else {
    g.addColorStop(0, '#09101E');
    g.addColorStop(0.32, '#13203A');
    g.addColorStop(0.49, '#243552');
    g.addColorStop(0.58, '#1B2536');
    g.addColorStop(1, '#121822');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  if (mood === 'day' || mood === 'sunset') {
    // Soft sun halo disc in the northern sky so windows catch natural bright daylight
    const sunX = mood === 'day' ? w * 0.34 : w * 0.28;
    const sunY = mood === 'day' ? h * 0.28 : h * 0.43;
    const sg = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, 160);
    sg.addColorStop(0, mood === 'day' ? 'rgba(255,253,242,0.95)' : 'rgba(255,232,175,0.95)');
    sg.addColorStop(0.28, mood === 'day' ? 'rgba(255,246,220,0.42)' : 'rgba(255,176,108,0.48)');
    sg.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 160, 0, Math.PI * 2);
    ctx.fill();

    // Soft wispy painted clouds
    const cloudCol = mood === 'day' ? 'rgba(255,253,249,0.52)' : 'rgba(255,212,174,0.34)';
    for (let i = 0; i < 22; i++) {
      const cx = hash2(i, 1, 991) * w;
      const cy = h * (0.16 + hash2(i, 2, 991) * 0.26);
      const cw = 55 + hash2(i, 3, 991) * 110;
      const ch = 12 + hash2(i, 4, 991) * 20;
      const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, cw);
      cg.addColorStop(0, cloudCol);
      cg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Crisp night stars
    for (let i = 0; i < 260; i++) {
      const sx = hash2(i, 1, 997) * w;
      const sy = hash2(i, 2, 997) * h * 0.46;
      const sr = 0.6 + Math.pow(hash2(i, 3, 997), 2.4) * 1.9;
      const al = 0.35 + hash2(i, 4, 997) * 0.65;
      ctx.fillStyle = i % 7 === 0 ? `rgba(255,232,190,${al})` : `rgba(232,242,255,${al})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Soft multi-lobe volumetric-look cumulus cloud billboard texture (sunlit crown, shaded base) */
export function buildCloudPuffTexture(variant = 0): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const [c, ctx] = makeCanvas(w, h);
  ctx.clearRect(0, 0, w, h);

  const seed = 313 + variant * 97;
  const lobes: Array<[number, number, number, number, number]> = [
    [0.5, 0.52, 0.24, 0.28, 0.95],
    [0.34, 0.58, 0.19, 0.21, 0.9],
    [0.66, 0.57, 0.2, 0.22, 0.9],
    [0.21, 0.65, 0.14, 0.14, 0.78],
    [0.79, 0.64, 0.15, 0.15, 0.78],
    [0.42, 0.44, 0.17, 0.22, 0.96],
    [0.59, 0.46, 0.16, 0.2, 0.94],
  ];
  for (let i = 0; i < 12; i++) {
    const lx = 0.2 + hash2(i, 1, seed) * 0.6;
    const ly = 0.44 + hash2(i, 2, seed) * 0.24;
    const rx = 0.08 + hash2(i, 3, seed) * 0.11;
    const ry = rx * (0.75 + hash2(i, 4, seed) * 0.35);
    lobes.push([lx, ly, rx, ry, 0.55 + hash2(i, 5, seed) * 0.35]);
  }

  // Subtle underside shadow pass
  for (const [lx, ly, rx, ry, alpha] of lobes) {
    const cx = lx * w;
    const cy = (ly + 0.075) * h;
    const rad = Math.max(rx * w, ry * h);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale((rx * w) / rad, (ry * h * 0.78) / rad);
    const g = ctx.createRadialGradient(0, 0, rad * 0.08, 0, 0, rad);
    g.addColorStop(0, `rgba(186, 200, 222, ${alpha * 0.45})`);
    g.addColorStop(0.6, `rgba(176, 192, 214, ${alpha * 0.2})`);
    g.addColorStop(1, 'rgba(176, 192, 214, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Bright sunlit cumulus crown pass
  for (const [lx, ly, rx, ry, alpha] of lobes) {
    const cx = lx * w;
    const cy = ly * h;
    const rad = Math.max(rx * w, ry * h);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale((rx * w) / rad, (ry * h) / rad);
    const g = ctx.createRadialGradient(-rad * 0.08, -rad * 0.22, rad * 0.05, 0, 0, rad);
    g.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
    g.addColorStop(0.48, `rgba(248, 250, 254, ${alpha * 0.82})`);
    g.addColorStop(0.8, `rgba(232, 238, 248, ${alpha * 0.28})`);
    g.addColorStop(1, 'rgba(232, 238, 248, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.globalCompositeOperation = 'destination-out';
  const flatFade = ctx.createLinearGradient(0, h * 0.68, 0, h * 0.9);
  flatFade.addColorStop(0, 'rgba(0,0,0,0)');
  flatFade.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = flatFade;
  ctx.fillRect(0, h * 0.68, w, h * 0.32);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Crisp transparent repeating nylon rope mesh for soccer goals & volleyball nets */
export function buildSportsNetTexture(style: 'diamond' | 'square'): THREE.CanvasTexture {
  const size = 128;
  const [c, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = style === 'diamond' ? 'rgba(248, 250, 253, 0.92)' : 'rgba(24, 27, 32, 0.88)';
  ctx.lineWidth = style === 'diamond' ? 2.8 : 2.6;

  if (style === 'diamond') {
    const step = 32;
    ctx.beginPath();
    for (let i = -size; i <= size * 2; i += step) {
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.moveTo(i, size);
      ctx.lineTo(i + size, 0);
    }
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    for (let y = 0; y <= size; y += step / 2) {
      for (let x = 0; x <= size; x += step / 2) {
        if ((Math.round(x / (step / 2)) + Math.round(y / (step / 2))) % 2 === 0) {
          ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
        }
      }
    }
  } else {
    const step = 16;
    ctx.beginPath();
    for (let i = 0; i <= size; i += step) {
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Real-time photorealistic Rayleigh/Mie atmospheric scattering sky dome shader:
 * - Physical horizon-to-zenith scatter curve
 * - Crisp glowing solar disc + Mie golden corona (day & sunset)
 * - Soft high-altitude drifting procedural FBM cumulus & wispy cirrus clouds
 * - Luminous crescent moon, twinkling multi-layer stars & faint Milky Way (night)
 */
export function buildRealisticSkyShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.32, 0.56, 0.76).normalize() },
      uZenithColor: { value: new THREE.Color('#2364B4') },
      uMidColor: { value: new THREE.Color('#6FAEE3') },
      uHorizonColor: { value: new THREE.Color('#DFECF5') },
      uGroundColor: { value: new THREE.Color('#C8D3BE') },
      uSunColor: { value: new THREE.Color('#FFF8E4') },
      uGlowColor: { value: new THREE.Color('#FFE8B6') },
      uCloudColor: { value: new THREE.Color('#FFFFFF') },
      uCloudShadow: { value: new THREE.Color('#B5CCE0') },
      uNightAmount: { value: 0.0 },
      uSunsetAmount: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vWorldDir;
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uZenithColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      uniform vec3 uSunColor;
      uniform vec3 uGlowColor;
      uniform vec3 uCloudColor;
      uniform vec3 uCloudShadow;
      uniform float uNightAmount;
      uniform float uSunsetAmount;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * noise2(p);
          p = rot * p * 2.04 + vec2(1.7, 9.2);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float elev = dir.y;
        float up = clamp(elev, 0.0, 1.0);

        // Multi-stop Rayleigh atmospheric gradient
        vec3 sky = mix(uHorizonColor, uMidColor, pow(up, 0.42));
        sky = mix(sky, uZenithColor, pow(up, 1.08));

        // Warm Mie forward scattering glow around the sun azimuth & horizon belt
        float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);
        float horizonBand = exp(-abs(elev) * 6.5);
        sky += uGlowColor * pow(sunCos, 5.0) * (0.28 + 0.44 * uSunsetAmount) * (1.0 - uNightAmount * 0.85);
        sky += uGlowColor * horizonBand * (0.14 + 0.38 * uSunsetAmount) * (0.35 + 0.65 * pow(sunCos, 2.0)) * (1.0 - uNightAmount);

        // Crisp solar disc + optical corona (day / sunset)
        if (uNightAmount < 0.85) {
          float sunHalo = pow(sunCos, 64.0) * 0.72 + pow(sunCos, 520.0) * 1.4;
          float sunDisc = smoothstep(0.9985, 0.99945, sunCos) * 2.4;
          sky += uSunColor * (sunHalo + sunDisc) * (1.0 - uNightAmount) * smoothstep(-0.04, 0.06, elev);
        }

        // High-altitude drifting procedural FBM cumulus deck + wispy cirrus streaks
        if (elev > 0.025) {
          vec2 uv = dir.xz / (elev + 0.14);
          vec2 drift1 = vec2(uTime * 0.0042, uTime * 0.0014);
          vec2 drift2 = vec2(-uTime * 0.0021, uTime * 0.0031);

          float n1 = fbm(uv * 0.62 + drift1);
          float n2 = fbm(uv * 1.38 + drift2 + n1 * 0.55);
          float deck = smoothstep(0.49, 0.81, n1 * 0.65 + n2 * 0.35);

          float cirrus = fbm(vec2(uv.x * 1.9, uv.y * 0.55) + drift1 * 1.7);
          cirrus = smoothstep(0.57, 0.86, cirrus) * 0.38;

          float hFade = smoothstep(0.025, 0.24, elev) * (1.0 - smoothstep(0.88, 1.0, elev) * 0.22);
          float cloudAlpha = clamp((deck * 0.64 + cirrus) * hFade * (1.0 - uNightAmount * 0.62), 0.0, 0.80);

          float rim = pow(sunCos, 6.0) * (0.45 + 0.55 * uSunsetAmount);
          float crown = clamp(n2 * 1.15 - n1 * 0.28 + 0.22, 0.0, 1.0);
          vec3 cCol = mix(uCloudShadow, uCloudColor, crown);
          cCol += uSunColor * rim * 0.48 * (1.0 - uNightAmount);
          sky = mix(sky, cCol, cloudAlpha);
        }

        // Twinkling multi-layer starfield, faint Milky Way haze & luminous crescent moon at night
        if (uNightAmount > 0.05 && elev > 0.01) {
          float nFade = uNightAmount * smoothstep(0.01, 0.22, elev);

          float mwDist = abs(dir.x * 0.62 + dir.z * 0.55 - dir.y * 0.48 + 0.12);
          float mwTex = fbm(dir.xz * 4.5 + dir.y * 3.0);
          float mw = exp(-mwDist * 5.2) * (0.4 + 0.6 * mwTex) * 0.15;
          sky += vec3(0.45, 0.58, 0.84) * mw * nFade;

          vec2 sUv = dir.xz / (elev + 0.42);
          for (int layer = 0; layer < 2; layer++) {
            float scale = layer == 0 ? 78.0 : 142.0;
            vec2 g = floor(sUv * scale);
            vec2 f = fract(sUv * scale) - 0.5;
            float rnd = hash21(g + float(layer) * 53.7);
            if (rnd > 0.966) {
              vec2 jitter = vec2(hash21(g + 11.3), hash21(g + 29.1)) - 0.5;
              float d = length(f - jitter * 0.62);
              float twinkle = 0.66 + 0.34 * sin(uTime * (1.8 + fract(rnd * 91.0) * 3.2) + rnd * 60.0);
              float b = smoothstep(0.11, 0.012, d) * twinkle * (layer == 0 ? 1.1 : 0.66);
              vec3 sCol = fract(rnd * 17.0) > 0.78 ? vec3(1.0, 0.88, 0.72) : vec3(0.84, 0.92, 1.0);
              sky += sCol * b * nFade;
            }
          }

          vec3 moonDir = normalize(vec3(-0.36, 0.54, -0.76));
          float mCos = dot(dir, moonDir);
          float mHalo = pow(max(mCos, 0.0), 48.0) * 0.34 + pow(max(mCos, 0.0), 220.0) * 0.48;
          float moonDisc = smoothstep(0.9987, 0.99925, mCos);
          vec3 cutDir = normalize(moonDir + vec3(0.022, 0.012, 0.0));
          float moonCut = smoothstep(0.9988, 0.99935, dot(dir, cutDir));
          float crescent = clamp(moonDisc - moonCut * 0.88, 0.0, 1.0);
          sky += vec3(0.76, 0.86, 1.0) * mHalo * uNightAmount;
          sky += vec3(0.96, 0.97, 1.0) * crescent * 1.5 * uNightAmount;
        }

        // Smooth blend underneath horizon into soft ground bounce color
        if (elev < 0.0) {
          float down = smoothstep(0.0, -0.18, elev);
          sky = mix(uHorizonColor, uGroundColor, down);
        }

        gl_FragColor = vec4(sky, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

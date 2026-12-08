/**
 * Shared validation & sizing helpers for custom wall-mounted `photo_frame` items.
 * Used identically on client (`src/maps/index.ts`, builder UI) and server (`server/rooms.ts`).
 */

export const MAX_PHOTO_DATA_URL_CHARS = 180_000;
export const MAX_PHOTO_HTTP_URL_CHARS = 2048;

export const PHOTO_FRAME_MIN_W_M = 0.35;
export const PHOTO_FRAME_MAX_W_M = 3.6;
export const PHOTO_FRAME_MIN_H_M = 0.28;
export const PHOTO_FRAME_MAX_H_M = 2.8;

/** Sentinel value in `item.accent` indicating edge-to-edge photo (no white inner mat border). */
export const PHOTO_MAT_NONE = 'none';
export const PHOTO_MAT_DEFAULT = '#F6F3EC';

export const PHOTO_FRAME_FINISHES = [
  { hex: '#4B3222', nameFa: 'چوب گردو', nameEn: 'Walnut Wood', metallic: false },
  { hex: '#9D7348', nameFa: 'بلوط طبیعی', nameEn: 'Natural Oak', metallic: false },
  { hex: '#1E2024', nameFa: 'مشکی گالری', nameEn: 'Gallery Black', metallic: false },
  { hex: '#C8A241', nameFa: 'طلایی کلاسیک', nameEn: 'Classic Gold', metallic: true },
  { hex: '#F2EFE8', nameFa: 'سفید مینیمال', nameEn: 'Minimal White', metallic: false },
  { hex: '#B2B8C0', nameFa: 'نقره‌ای برس‌خورده', nameEn: 'Brushed Silver', metallic: true },
] as const;

const DATA_IMG_RE = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

/**
 * Strictly validates a custom photo frame image URL.
 * Allows either safe raster base64 data URLs (jpeg/png/webp/gif — NO svg!) up to 180k chars,
 * or safe `https:`/`http:` URLs up to 2048 chars. Rejects everything else (XSS-safe).
 */
export function sanitizePhotoImageUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  if (/^data:/i.test(trimmed)) {
    const compact = trimmed.replace(/\s+/g, '');
    if (compact.length < 32 || compact.length > MAX_PHOTO_DATA_URL_CHARS) return undefined;
    if (!DATA_IMG_RE.test(compact)) return undefined;
    return compact;
  }

  if (trimmed.length > MAX_PHOTO_HTTP_URL_CHARS) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;
    if (!parsed.hostname || parsed.hostname.length > 253) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

/**
 * Computes neat frame width/height in meters preserving `aspect` (`naturalWidth / naturalHeight`)
 * while staying within wall-friendly bounds.
 */
export function computeFrameDimensionsForAspect(
  targetWidthM: number,
  aspect: number,
): { widthM: number; heightM: number } {
  const safeAspect = Number.isFinite(aspect) && aspect > 0.15 && aspect < 6.5 ? aspect : 4 / 3;
  let w = Math.max(
    PHOTO_FRAME_MIN_W_M,
    Math.min(PHOTO_FRAME_MAX_W_M, Number.isFinite(targetWidthM) ? targetWidthM : 1.15),
  );
  let h = w / safeAspect;

  if (h > PHOTO_FRAME_MAX_H_M) {
    h = PHOTO_FRAME_MAX_H_M;
    w = Math.max(PHOTO_FRAME_MIN_W_M, Math.min(PHOTO_FRAME_MAX_W_M, h * safeAspect));
  } else if (h < PHOTO_FRAME_MIN_H_M) {
    h = PHOTO_FRAME_MIN_H_M;
    w = Math.max(PHOTO_FRAME_MIN_W_M, Math.min(PHOTO_FRAME_MAX_W_M, h * safeAspect));
  }

  return {
    widthM: Number(w.toFixed(2)),
    heightM: Number(h.toFixed(2)),
  };
}

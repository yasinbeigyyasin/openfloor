import { MAX_PHOTO_DATA_URL_CHARS } from '../../shared/photoFrame';

export interface CompressedPhotoResult {
  dataUrl: string;
  width: number;
  height: number;
  aspect: number;
  sizeKB: number;
}

const MAX_INPUT_FILE_BYTES = 18 * 1024 * 1024; // 18 MB raw image upload cap
const TARGET_MAX_DATA_URL_CHARS = Math.min(112_000, MAX_PHOTO_DATA_URL_CHARS - 8_000);

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image_decode_failed'));
    img.src = src;
  });
}

/**
 * Resizes and compresses a user-selected local image file into a crisp, map-embeddable
 * raster data URL (WebP or JPEG, <= ~82 KB raw) so it saves cleanly inside `.openfloor.json`
 * files and syncs fast to every player in the room.
 */
export async function compressPhotoFileToDataUrl(file: File): Promise<CompressedPhotoResult> {
  if (!file || !(file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(file.name))) {
    throw new Error('unsupported_type');
  }
  if (file.size > MAX_INPUT_FILE_BYTES) {
    throw new Error('file_too_large');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const natW = Math.max(1, img.naturalWidth || img.width);
    const natH = Math.max(1, img.naturalHeight || img.height);
    const aspect = natW / natH;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas_unavailable');

    const maxSides = [768, 640, 512, 384];
    const qualities = [0.86, 0.76, 0.66, 0.54, 0.42];
    const mimeCandidates: Array<'image/webp' | 'image/jpeg'> = ['image/webp', 'image/jpeg'];

    let bestUrl = '';
    let bestW = natW;
    let bestH = natH;

    for (const maxSide of maxSides) {
      const scale = Math.min(1, maxSide / Math.max(natW, natH));
      const tw = Math.max(16, Math.round(natW * scale));
      const th = Math.max(16, Math.round(natH * scale));
      canvas.width = tw;
      canvas.height = th;
      // Fill warm gallery paper background first so transparent PNGs stay clean in JPEG fallback
      ctx.fillStyle = '#F6F3EC';
      ctx.fillRect(0, 0, tw, th);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, tw, th);

      for (const mime of mimeCandidates) {
        for (const q of qualities) {
          const url = canvas.toDataURL(mime, q);
          // Some browsers silently fall back from webp to png (huge!) — verify prefix matches
          if (!url.startsWith(`data:${mime};base64,`)) break;
          if (!bestUrl || url.length < bestUrl.length) {
            bestUrl = url;
            bestW = tw;
            bestH = th;
          }
          if (url.length <= TARGET_MAX_DATA_URL_CHARS) {
            const rawBytes = Math.round(((url.length - url.indexOf(',') - 1) * 3) / 4);
            return {
              dataUrl: url,
              width: tw,
              height: th,
              aspect,
              sizeKB: Math.max(1, Math.round(rawBytes / 1024)),
            };
          }
        }
      }
    }

    if (!bestUrl || bestUrl.length > MAX_PHOTO_DATA_URL_CHARS) {
      throw new Error('compress_too_large');
    }
    const rawBytes = Math.round(((bestUrl.length - bestUrl.indexOf(',') - 1) * 3) / 4);
    return {
      dataUrl: bestUrl,
      width: bestW,
      height: bestH,
      aspect,
      sizeKB: Math.max(1, Math.round(rawBytes / 1024)),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

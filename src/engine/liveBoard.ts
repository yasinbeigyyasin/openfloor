export type LiveBoardMediaKind = 'iframe' | 'video' | 'image';

export type LiveBoardResolution = '1080p' | '720p';

export const LIVE_BOARD_ASPECT = 16 / 9;

export const LIVE_BOARD_RESOLUTIONS: Record<
  LiveBoardResolution,
  { width: number; height: number; shortLabel: string }
> = {
  '1080p': { width: 1920, height: 1080, shortLabel: '1920×1080' },
  '720p': { width: 1280, height: 720, shortLabel: '1280×720' },
};

export interface ParsedLiveBoardUrl {
  /** Normalized original user URL (safe http/https) */
  originalUrl: string;
  /** Embed-ready URL for iframe/video/image rendering */
  embedUrl: string;
  /** Clean host label (e.g. "youtube.com", "aparat.com", "example.com") */
  host: string;
  /** How this URL should be rendered */
  mediaKind: LiveBoardMediaKind;
  /** Whether the URL was auto-converted into an embed player */
  convertedEmbed: boolean;
}

export const LIVE_BOARD_KINDS = new Set<string>(['screen', 'free_whiteboard', 'chalkboard']);

export function isLiveBoardKind(kind: string | undefined | null): boolean {
  return typeof kind === 'string' && LIVE_BOARD_KINDS.has(kind);
}

/**
 * Validates and normalizes a user-supplied URL for live board display.
 * Strictly permits only `https:` and `http:` schemes (blocks javascript:, data:, file:, etc.)
 * and automatically converts popular video/slide/design links into embeddable URLs.
 */
export function parseLiveBoardUrl(raw: string): ParsedLiveBoardUrl | null {
  if (typeof raw !== 'string') return null;
  let trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;

  // Reject dangerous schemes explicitly even before prepending https://
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return null;
  }
  // Auto-prepend https:// when user types a bare domain like "wikipedia.org" or "aparat.com/v/abc"
  if (!/^https?:\/\//i.test(trimmed)) {
    if (!trimmed.includes('.') || /\s/.test(trimmed)) return null;
    trimmed = `https://${trimmed}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (!parsed.hostname || parsed.hostname.length > 253) return null;

  const originalUrl = parsed.toString();
  const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
  const path = parsed.pathname;
  const lowerPath = path.toLowerCase();

  // Direct HTML5 video URLs (rendered straight onto 3D VideoTexture!)
  if (/\.(mp4|webm|ogg|m4v)(\?.*)?$/i.test(lowerPath)) {
    return { originalUrl, embedUrl: originalUrl, host, mediaKind: 'video', convertedEmbed: false };
  }

  // Direct image URLs (rendered straight onto 3D CanvasTexture / Texture!)
  if (/\.(png|jpe?g|webp|gif|avif|svg)(\?.*)?$/i.test(lowerPath)) {
    return { originalUrl, embedUrl: originalUrl, host, mediaKind: 'image', convertedEmbed: false };
  }

  // YouTube (watch, shorts, live, youtu.be)
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
    let vid: string | null = null;
    if (path === '/watch') {
      vid = parsed.searchParams.get('v');
    } else {
      const m = path.match(/^\/(shorts|live|embed)\/([a-zA-Z0-9_-]{6,16})/);
      if (m) vid = m[2];
    }
    if (vid && /^[a-zA-Z0-9_-]{6,16}$/.test(vid)) {
      return {
        originalUrl,
        embedUrl: `https://www.youtube.com/embed/${vid}?rel=0&modestbranding=1`,
        host: 'youtube.com',
        mediaKind: 'iframe',
        convertedEmbed: !path.startsWith('/embed/'),
      };
    }
  }
  if (host === 'youtu.be') {
    const m = path.match(/^\/([a-zA-Z0-9_-]{6,16})/);
    if (m) {
      return {
        originalUrl,
        embedUrl: `https://www.youtube.com/embed/${m[1]}?rel=0&modestbranding=1`,
        host: 'youtube.com',
        mediaKind: 'iframe',
        convertedEmbed: true,
      };
    }
  }

  // Aparat (Iranian video platform)
  if (host === 'aparat.com') {
    const m = path.match(/^\/v\/([a-zA-Z0-9_-]{3,20})/);
    if (m) {
      return {
        originalUrl,
        embedUrl: `https://www.aparat.com/video/video/embed/videohash/${m[1]}/vt/frame`,
        host: 'aparat.com',
        mediaKind: 'iframe',
        convertedEmbed: true,
      };
    }
  }

  // Vimeo
  if (host === 'vimeo.com') {
    const m = path.match(/^\/(\d{4,15})/);
    if (m) {
      return {
        originalUrl,
        embedUrl: `https://player.vimeo.com/video/${m[1]}`,
        host: 'vimeo.com',
        mediaKind: 'iframe',
        convertedEmbed: true,
      };
    }
  }

  // Google Slides / Docs / Sheets
  if (host === 'docs.google.com') {
    const slideMatch = path.match(/^\/presentation\/d\/([a-zA-Z0-9_-]+)/);
    if (slideMatch && !path.includes('/embed')) {
      return {
        originalUrl,
        embedUrl: `https://docs.google.com/presentation/d/${slideMatch[1]}/embed?start=false&loop=false&delayms=5000`,
        host,
        mediaKind: 'iframe',
        convertedEmbed: true,
      };
    }
    const docMatch = path.match(/^\/(document|spreadsheets)\/d\/([a-zA-Z0-9_-]+)/);
    if (docMatch && !path.includes('/preview')) {
      return {
        originalUrl,
        embedUrl: `https://docs.google.com/${docMatch[1]}/d/${docMatch[2]}/preview`,
        host,
        mediaKind: 'iframe',
        convertedEmbed: true,
      };
    }
  }

  // Figma
  if (host === 'figma.com' && !path.startsWith('/embed')) {
    return {
      originalUrl,
      embedUrl: `https://www.figma.com/embed?embed_host=openfloor&url=${encodeURIComponent(originalUrl)}`,
      host: 'figma.com',
      mediaKind: 'iframe',
      convertedEmbed: true,
    };
  }

  return {
    originalUrl,
    embedUrl: originalUrl,
    host,
    mediaKind: 'iframe',
    convertedEmbed: false,
  };
}

/**
 * Decorates an embed iframe URL with provider-aware `mute`/`autoplay` query parameters
 * so viewers hear live boards inside the world while the presenter's own board stays
 * muted in-game (zero echo/double audio).
 */
export function buildBoardIframeUrl(
  embedUrl: string,
  opts: { muted: boolean; autoplay?: boolean },
): string {
  if (!embedUrl || typeof embedUrl !== 'string') return embedUrl;
  try {
    const u = new URL(embedUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return embedUrl;
    const host = u.hostname.replace(/^www\./i, '').toLowerCase();

    if ((host === 'youtube.com' || host === 'youtube-nocookie.com') && u.pathname.startsWith('/embed/')) {
      if (opts.autoplay) u.searchParams.set('autoplay', '1');
      if (opts.muted) {
        u.searchParams.set('mute', '1');
      } else {
        u.searchParams.delete('mute');
      }
      u.searchParams.set('playsinline', '1');
      return u.toString();
    }

    if (host === 'player.vimeo.com' && u.pathname.startsWith('/video/')) {
      if (opts.autoplay) u.searchParams.set('autoplay', '1');
      if (opts.muted) {
        u.searchParams.set('muted', '1');
      } else {
        u.searchParams.delete('muted');
      }
      return u.toString();
    }

    if (host === 'aparat.com' && u.pathname.includes('/embed/')) {
      if (opts.autoplay) u.searchParams.set('autoplay', 'true');
      if (opts.muted) {
        u.searchParams.set('muted', 'true');
      } else {
        u.searchParams.delete('muted');
      }
      return u.toString();
    }

    return embedUrl;
  } catch {
    return embedUrl;
  }
}

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Computes a CSS `matrix3d(...)` homography (transform-origin: 0 0) that maps a flat DOM rectangle
 * `(0,0) -> (srcW,0) -> (srcW,srcH) -> (0,srcH)` onto the 4 projected screen-space quad corners
 * `[topLeft, topRight, bottomRight, bottomLeft]` of a 3D display plane.
 * Returns `null` if the quad is degenerate or inverted.
 */
export function computeQuadCssMatrix3d(
  srcW: number,
  srcH: number,
  tl: Point2D,
  tr: Point2D,
  br: Point2D,
  bl: Point2D,
): string | null {
  if (srcW <= 0 || srcH <= 0) return null;
  // Reject tiny / severely skewed / wound-backward quads
  const area2 =
    (tr.x - tl.x) * (br.y - tl.y) -
    (tr.y - tl.y) * (br.x - tl.x) +
    (br.x - tl.x) * (bl.y - tl.y) -
    (br.y - tl.y) * (bl.x - tl.x);
  if (!Number.isFinite(area2) || area2 < 450) return null;

  const sx = [0, srcW, srcW, 0];
  const sy = [0, 0, srcH, srcH];
  const dx = [tl.x, tr.x, br.x, bl.x];
  const dy = [tl.y, tr.y, br.y, bl.y];

  // Solve 8x8 linear system for planar homography H (h33 = 1)
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const x = sx[i];
    const y = sy[i];
    const u = dx[i];
    const v = dy[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }

  for (let col = 0; col < 8; col++) {
    let pivot = col;
    let maxAbs = Math.abs(A[col][col]);
    for (let r = col + 1; r < 8; r++) {
      const av = Math.abs(A[r][col]);
      if (av > maxAbs) {
        maxAbs = av;
        pivot = r;
      }
    }
    if (maxAbs < 1e-10) return null;
    if (pivot !== col) {
      const tmpRow = A[col];
      A[col] = A[pivot];
      A[pivot] = tmpRow;
      const tmpB = b[col];
      b[col] = b[pivot];
      b[pivot] = tmpB;
    }
    const diag = A[col][col];
    for (let r = col + 1; r < 8; r++) {
      const f = A[r][col] / diag;
      if (f === 0) continue;
      for (let c = col; c < 8; c++) A[r][c] -= f * A[col][c];
      b[r] -= f * b[col];
    }
  }

  const h = new Float64Array(8);
  for (let r = 7; r >= 0; r--) {
    let sum = b[r];
    for (let c = r + 1; c < 8; c++) sum -= A[r][c] * h[c];
    h[r] = sum / A[r][r];
    if (!Number.isFinite(h[r])) return null;
  }

  // Column-major 4x4 CSS matrix3d for 2D projective warp
  const m = [
    h[0], h[3], 0, h[6],
    h[1], h[4], 0, h[7],
    0, 0, 1, 0,
    h[2], h[5], 0, 1,
  ];
  return `matrix3d(${m.map((v) => (Math.abs(v) < 1e-12 ? '0' : v.toFixed(7))).join(',')})`;
}

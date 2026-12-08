import type { CustomMapPatch, LightingMood, MapId } from '../../shared/protocol';
import { sanitizePhotoImageUrl } from '../../shared/photoFrame';
import type {
  FloorRegion,
  FloorSurfaceType,
  FurnitureItem,
  FurnitureKind,
  MapDefinition,
  MapZone,
  SeatPoint,
  WallSegment,
} from './types';
import { studioMap } from './studioMap';
import { classroomMap } from './classroomMap';
import { gardenMap } from './gardenMap';
import { blankMap } from './blankMap';

export const MAPS: Record<MapId, MapDefinition> = {
  studio: studioMap,
  classroom: classroomMap,
  garden: gardenMap,
  blank: blankMap,
};

export const MAP_LIST: MapDefinition[] = [classroomMap, studioMap, gardenMap, blankMap];

export function getMap(id: MapId): MapDefinition {
  return MAPS[id] ?? studioMap;
}

export function cloneMap(map: MapDefinition): MapDefinition {
  return {
    ...map,
    lighting: map.lighting ?? 'day',
    outerBounds: { ...map.outerBounds },
    defaultSpawn: { ...map.defaultSpawn },
    floors: map.floors.map((f, i) => ({ ...f, id: f.id ?? `fl_${i}` })),
    zones: map.zones.map((z) => ({
      ...z,
      labelPos: z.labelPos ? { ...z.labelPos } : undefined,
    })),
    walls: map.walls.map((w) => ({
      ...w,
      ...(w.plasters && w.plasters.length > 0
        ? { plasters: w.plasters.map((p) => ({ ...p })) }
        : {}),
    })),
    furniture: map.furniture.map((it) => ({ ...it })),
    seats: map.seats.map((s) => ({ ...s })),
    windows: map.windows.map((w) => ({ ...w })),
    demoSources: map.demoSources.map((d) => ({ ...d })),
    hints: map.hints.map((h) => ({ ...h })),
  };
}

export function toCustomMapPatch(map: MapDefinition): CustomMapPatch {
  return {
    baseMapId: map.id,
    nameFa: map.nameFa,
    nameEn: map.nameEn,
    lighting: map.lighting ?? 'day',
    background: map.background,
    floors: map.floors.map((f, i) => ({ ...f, id: f.id ?? `fl_${i}` })),
    zones: map.zones.map((z) => ({ ...z })),
    walls: map.walls.map((w) => ({
      ...w,
      ...(w.plasters && w.plasters.length > 0
        ? { plasters: w.plasters.map((p) => ({ ...p })) }
        : {}),
    })),
    furniture: map.furniture.map((it) => ({
      id: it.id,
      kind: it.kind,
      x: it.x,
      y: it.y,
      w: it.w,
      h: it.h,
      rotation: it.rotation,
      color: it.color,
      accent: it.accent,
      solid: it.solid,
      ...(it.level === 1 || it.level === 2 ? { level: it.level } : {}),
      ...(typeof it.baseElevM === 'number' && it.baseElevM > 0.001
        ? { baseElevM: Number(it.baseElevM.toFixed(2)) }
        : {}),
      ...(typeof it.heightM === 'number' && Number.isFinite(it.heightM) && it.heightM > 0.05
        ? { heightM: Number(it.heightM.toFixed(2)) }
        : {}),
      ...(typeof it.mountY === 'number' && Number.isFinite(it.mountY) && it.mountY >= 0
        ? { mountY: Number(it.mountY.toFixed(2)) }
        : {}),
      ...(it.doorOpen === false ? { doorOpen: false } : {}),
      ...(() => {
        const img = sanitizePhotoImageUrl(it.imageUrl);
        return img ? { imageUrl: img } : {};
      })(),
    })),
    seats: map.seats.map((s) => ({ ...s })),
  };
}

export interface ExportedMapEnvelope {
  format: 'openfloor-map';
  version: 2;
  title: string;
  exportedAt: string;
  patch: CustomMapPatch;
}

export interface ParsedMapFile {
  title: string;
  patch: CustomMapPatch;
  stats: {
    walls: number;
    furniture: number;
    seats: number;
    floors: number;
    hasSecondFloor: boolean;
  };
}

/** Wraps the current map into a clean portable `.openfloor.json` file string */
export function serializeMapFile(map: MapDefinition, customTitle?: string): string {
  const title = (customTitle?.trim() || map.nameFa || map.nameEn || 'openfloor-map').slice(0, 60);
  const patch = toCustomMapPatch(map);
  if (customTitle?.trim()) {
    patch.nameFa = title;
    patch.nameEn = title;
  }
  const envelope: ExportedMapEnvelope = {
    format: 'openfloor-map',
    version: 2,
    title,
    exportedAt: new Date().toISOString(),
    patch,
  };
  return JSON.stringify(envelope, null, 2);
}

/** Builds a tidy cross-platform download filename for a saved map */
export function buildMapFileName(title?: string): string {
  const raw = (title ?? '').trim();
  const slug = raw
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 42);
  const stamp = new Date().toISOString().slice(0, 10);
  return `${slug || 'my-school'}-${stamp}.openfloor.json`;
}

/** Parses both v2 `.openfloor.json` envelopes and legacy raw `CustomMapPatch` JSON files */
export function parseMapFile(rawText: string): ParsedMapFile | null {
  try {
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;

    const candidate =
      parsed.format === 'openfloor-map' && parsed.patch && typeof parsed.patch === 'object'
        ? (parsed.patch as Record<string, unknown>)
        : parsed;

    if (!Array.isArray(candidate.walls) && !Array.isArray(candidate.furniture) && !Array.isArray(candidate.floors)) {
      return null;
    }

    const rawBase = candidate.baseMapId;
    const baseMapId: MapId =
      rawBase === 'classroom' || rawBase === 'garden' || rawBase === 'blank'
        ? rawBase
        : 'studio';

    const patch: CustomMapPatch = {
      baseMapId,
      nameFa: typeof candidate.nameFa === 'string' && candidate.nameFa.trim() ? candidate.nameFa.slice(0, 48) : 'مپ بارگذاری‌شده',
      nameEn: typeof candidate.nameEn === 'string' && candidate.nameEn.trim() ? candidate.nameEn.slice(0, 48) : 'Imported Map',
      lighting: candidate.lighting === 'sunset' || candidate.lighting === 'night' ? candidate.lighting : 'day',
      background: typeof candidate.background === 'string' ? candidate.background : '#DDE4D4',
      floors: Array.isArray(candidate.floors) ? (candidate.floors as CustomMapPatch['floors']) : [],
      zones: Array.isArray(candidate.zones) ? (candidate.zones as CustomMapPatch['zones']) : [],
      walls: Array.isArray(candidate.walls) ? (candidate.walls as CustomMapPatch['walls']) : [],
      furniture: Array.isArray(candidate.furniture) ? (candidate.furniture as CustomMapPatch['furniture']) : [],
      seats: Array.isArray(candidate.seats) ? (candidate.seats as CustomMapPatch['seats']) : [],
    };

    const title =
      typeof parsed.title === 'string' && parsed.title.trim()
        ? parsed.title.trim().slice(0, 60)
        : patch.nameFa || patch.nameEn;

    const normalized = applyCustomMapPatch(patch);
    const hasSecondFloor =
      normalized.floors.some((f) => f.level === 1) ||
      normalized.walls.some((w) => w.level === 1) ||
      normalized.furniture.some((f) => f.level === 1 || f.kind === 'tall_stairs');

    return {
      title,
      patch: toCustomMapPatch(normalized),
      stats: {
        walls: normalized.walls.length,
        furniture: normalized.furniture.length,
        seats: normalized.seats.length,
        floors: Math.max(0, normalized.floors.length - 1),
        hasSecondFloor,
      },
    };
  } catch {
    return null;
  }
}

const VALID_SURFACES = new Set<FloorSurfaceType>([
  'oak',
  'terrazzo',
  'carpet',
  'cafe_tile',
  'stone',
  'grass',
  'football_turf',
  'sport_court',
  'asphalt',
  'cement_tile',
  'brick_paver',
  'ceramic',
  'marble',
  'concrete',
  'gravel',
  'stage_wood',
  'water',
]);
const VALID_FURNITURE = new Set<FurnitureKind>([
  'rect_table', 'round_table', 'desk', 'sofa', 'pouf', 'plant', 'tree',
  'bookshelf', 'library_shelf', 'library_wall_shelf', 'counter', 'vinyl', 'fountain', 'firepit', 'rug', 'screen',
  'podium', 'umbrella_table', 'bench', 'planter', 'lamp',
  'school_desk', 'single_desk',
  'teacher_desk', 'teacher_desk_sm', 'teacher_desk_lg', 'teacher_desk_l', 'teacher_desk_lectern',
  'single_chair', 'armchair', 'tufted_chair', 'tablet_chair',
  'chalkboard', 'free_whiteboard', 'locker',
  'noticeboard', 'lab_table', 'water_cooler', 'trash_bin',
  'doorway', 'single_door', 'double_door', 'iron_door', 'iron_glass_door', 'iron_double_door',
  'window_frame', 'wall_window', 'radiator_sm', 'radiator_md', 'radiator_lg',
  'stairs', 'tall_stairs', 'step_stairs', 'stone_dais', 'free_stage',
  'platform', 'roof_slab', 'rooftop_deck', 'brick_balcony', 'water_tank', 'ac_unit', 'canopy', 'pillar', 'railing',
  'basketball_hoop', 'soccer_goal', 'volleyball_net',
  'kitchen_counter', 'kitchen_sink', 'fridge', 'stove', 'samovar',
  'microwave', 'upper_cabinet', 'coffee_machine', 'dining_table',
  'pride_car', 'peugeot_pars', 'samand', 'tiba2', 'l90',
  'flag_pole', 'wall_flag', 'photo_frame', 'wall_speaker', 'pa_speaker', 'media_laptop',
]);
const VALID_MOODS = new Set<LightingMood>(['day', 'sunset', 'night']);

export function applyCustomMapPatch(patch: CustomMapPatch): MapDefinition {
  const base = cloneMap(getMap(patch.baseMapId));
  base.nameFa = (patch.nameFa || base.nameFa).slice(0, 48);
  base.nameEn = (patch.nameEn || base.nameEn).slice(0, 48);
  base.lighting = VALID_MOODS.has(patch.lighting) ? patch.lighting : 'day';
  if (typeof patch.background === 'string' && /^#[0-9a-fA-F]{6}$/.test(patch.background)) {
    base.background = patch.background;
  }

  const floors = (patch.floors ?? []).slice(0, 250);
  base.floors = (floors.length > 0 ? floors : base.floors).map((f, i): FloorRegion => ({
    id: typeof f.id === 'string' ? f.id.slice(0, 48) : `fl_${i}`,
    x: clamp(f.x, 0, base.width),
    y: clamp(f.y, 0, base.height),
    w: clamp(f.w, 16, base.width),
    h: clamp(f.h, 16, base.height),
    surface: VALID_SURFACES.has(f.surface as FloorSurfaceType)
      ? (f.surface as FloorSurfaceType)
      : 'oak',
    color: typeof f.color === 'string' ? f.color.slice(0, 32) : '#F1E6D6',
    accentColor: typeof f.accentColor === 'string' ? f.accentColor.slice(0, 32) : undefined,
    rounded: typeof f.rounded === 'number' && Number.isFinite(f.rounded) ? clamp(f.rounded, 0, 200) : undefined,
    level: f.level === 2 ? 2 : f.level === 1 ? 1 : undefined,
    ...(typeof f.elevM === 'number' && Number.isFinite(f.elevM) && f.elevM > 0.005
      ? { elevM: Number(clamp(f.elevM, 0, 2.0).toFixed(2)) }
      : {}),
  }));

  base.zones = (patch.zones ?? []).slice(0, 100).map((z, i): MapZone => ({
    id: typeof z.id === 'string' ? z.id.slice(0, 48) : `zone_${i}`,
    nameFa: String(z.nameFa || 'اتاق خصوصی').slice(0, 36),
    nameEn: String(z.nameEn || 'Private Room').slice(0, 36),
    kind: z.kind === 'stage' ? 'stage' : z.kind === 'ambient' ? 'ambient' : 'private',
    x: clamp(z.x, 0, base.width),
    y: clamp(z.y, 0, base.height),
    w: clamp(z.w, 32, base.width),
    h: clamp(z.h, 32, base.height),
    color: typeof z.color === 'string' ? z.color.slice(0, 48) : 'rgba(74, 124, 89, 0.08)',
    borderColor: typeof z.borderColor === 'string' ? z.borderColor.slice(0, 48) : 'rgba(74, 124, 89, 0.5)',
    labelPos: z.labelPos
      ? { x: clamp(z.labelPos.x, 0, base.width), y: clamp(z.labelPos.y, 0, base.height) }
      : { x: clamp(z.x + z.w / 2, 0, base.width), y: clamp(z.y + 26, 0, base.height) },
    rounded: typeof z.rounded === 'number' && Number.isFinite(z.rounded) ? clamp(z.rounded, 0, 200) : undefined,
  }));

  base.walls = (patch.walls ?? []).slice(0, 600).map((w, i): WallSegment => ({
    id: typeof w.id === 'string' ? w.id.slice(0, 48) : `wall_${i}`,
    x1: clamp(w.x1, 0, base.width),
    y1: clamp(w.y1, 0, base.height),
    x2: clamp(w.x2, 0, base.width),
    y2: clamp(w.y2, 0, base.height),
    thickness: clamp(w.thickness, 6, 40),
    material:
      w.material === 'brick' ||
      w.material === 'cement' ||
      w.material === 'glass' ||
      w.material === 'hedge' ||
      w.material === 'half'
        ? w.material
        : 'solid',
    occlusionHz: clamp(w.occlusionHz, 260, 12000),
    attenuation: clamp(w.attenuation, 0.1, 1),
    color:
      typeof w.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(w.color.trim())
        ? w.color.trim()
        : undefined,
    heightM: typeof w.heightM === 'number' && Number.isFinite(w.heightM) ? clamp(w.heightM, 0.8, 6.5) : undefined,
    level: w.level === 2 ? 2 : w.level === 1 ? 1 : undefined,
    ...(typeof w.baseElevM === 'number' && Number.isFinite(w.baseElevM) && w.baseElevM > 0.005
      ? { baseElevM: Number(clamp(w.baseElevM, 0, 2.0).toFixed(2)) }
      : {}),
    plasters: Array.isArray(w.plasters) && w.plasters.length > 0
      ? w.plasters
          .slice(0, 24)
          .map((p) => {
            const rawU1 = typeof p?.u1 === 'number' && Number.isFinite(p.u1) ? clamp(p.u1, 0, 1) : 0;
            const rawU2 = typeof p?.u2 === 'number' && Number.isFinite(p.u2) ? clamp(p.u2, 0, 1) : 0;
            const u1 = Math.min(rawU1, rawU2);
            const u2 = Math.max(rawU1, rawU2);
            const rawV1 = typeof p?.v1 === 'number' && Number.isFinite(p.v1) ? clamp(p.v1, 0, 1) : 0;
            const rawV2 = typeof p?.v2 === 'number' && Number.isFinite(p.v2) ? clamp(p.v2, 0, 1) : 1;
            const v1 = Math.min(rawV1, rawV2);
            const v2 = Math.max(rawV1, rawV2);
            const color =
              typeof p?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.color.trim())
                ? p.color.trim()
                : '#F4EFE6';
            const side: 'front' | 'back' = p?.side === 'back' ? 'back' : 'front';
            const finish: 'plaster' | 'brick' | undefined = p?.finish === 'brick' ? 'brick' : undefined;
            return {
              side,
              u1: Number(u1.toFixed(4)),
              u2: Number(u2.toFixed(4)),
              ...(v1 > 0.001 || v2 < 0.999
                ? { v1: Number(v1.toFixed(4)), v2: Number(v2.toFixed(4)) }
                : {}),
              color,
              ...(finish ? { finish } : {}),
            };
          })
          .filter((p) => p.u2 - p.u1 >= 0.01 && (p.v2 ?? 1) - (p.v1 ?? 0) >= 0.04)
      : undefined,
    ...(typeof w.winSillM === 'number' && Number.isFinite(w.winSillM)
      ? { winSillM: Number(clamp(w.winSillM, 0.1, 5.0).toFixed(2)) }
      : {}),
    ...(typeof w.winHeightM === 'number' && Number.isFinite(w.winHeightM)
      ? { winHeightM: Number(clamp(w.winHeightM, 0.25, 5.5).toFixed(2)) }
      : {}),
    ...(w.winBaseMaterial === 'brick' || w.winBaseMaterial === 'cement' || w.winBaseMaterial === 'solid'
      ? { winBaseMaterial: w.winBaseMaterial }
      : {}),
    ...(typeof w.winFrameColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(w.winFrameColor.trim())
      ? { winFrameColor: w.winFrameColor.trim() }
      : {}),
  }));

  base.furniture = (patch.furniture ?? []).slice(0, 800).map((it, i): FurnitureItem => ({
    id: typeof it.id === 'string' ? it.id.slice(0, 48) : `f_${i}`,
    kind: VALID_FURNITURE.has(it.kind as FurnitureKind)
      ? (it.kind as FurnitureKind)
      : 'round_table',
    x: clamp(it.x, 0, base.width),
    y: clamp(it.y, 0, base.height),
    w: clamp(it.w, 6, 2400),
    h: clamp(it.h, 4, 2400),
    rotation: typeof it.rotation === 'number' && Number.isFinite(it.rotation) ? it.rotation : 0,
    color: typeof it.color === 'string' ? it.color.slice(0, 32) : undefined,
    accent: typeof it.accent === 'string' ? it.accent.slice(0, 32) : undefined,
    solid: Boolean(it.solid),
    level: it.level === 2 ? 2 : it.level === 1 ? 1 : undefined,
    ...(typeof it.baseElevM === 'number' && Number.isFinite(it.baseElevM) && it.baseElevM > 0.001
      ? { baseElevM: Number(clamp(it.baseElevM, 0, 6).toFixed(2)) }
      : {}),
    ...(typeof it.heightM === 'number' && Number.isFinite(it.heightM) && it.heightM > 0.05
      ? { heightM: Number(clamp(it.heightM, 0.08, 6.5).toFixed(2)) }
      : {}),
    ...(typeof it.mountY === 'number' && Number.isFinite(it.mountY) && it.mountY >= 0
      ? { mountY: Number(clamp(it.mountY, 0, 5.0).toFixed(2)) }
      : {}),
    ...(typeof it.doorOpen === 'boolean' && !it.doorOpen ? { doorOpen: false } : {}),
    ...(() => {
      const img = sanitizePhotoImageUrl(it.imageUrl);
      return img ? { imageUrl: img } : {};
    })(),
  }));

  base.seats = (patch.seats ?? []).slice(0, 400).map((s, i): SeatPoint => ({
    id: typeof s.id === 'string' ? s.id.slice(0, 48) : `seat_${i}`,
    x: clamp(s.x, 0, base.width),
    y: clamp(s.y, 0, base.height),
    facing: typeof s.facing === 'number' && Number.isFinite(s.facing) ? s.facing : 0,
    color: typeof s.color === 'string' ? s.color.slice(0, 32) : '#46423D',
    style:
      s.style === 'stool' || s.style === 'lounge' || s.style === 'cushion' || s.style === 'wood'
        ? s.style
        : 'office',
    level: s.level === 2 ? 2 : s.level === 1 ? 1 : undefined,
  }));

  // Refresh demo source zoneId assignments against newly drawn zones
  base.demoSources = base.demoSources.map((ds) => {
    const matched = base.zones.find(
      (z) => ds.x >= z.x && ds.x <= z.x + z.w && ds.y >= z.y && ds.y <= z.y + z.h,
    );
    return { ...ds, zoneId: matched ? matched.id : null };
  });

  // Clear static preset text hints once user starts building on a blank map
  if (
    patch.baseMapId === 'blank' &&
    (base.walls.length > 0 || base.furniture.length > 0 || base.floors.length > 1 || base.zones.length > 0)
  ) {
    base.hints = [];
  }

  return base;
}

export type ScratchLayout = 'empty' | 'fenced_lot' | 'single_shell';
export type ScratchGround = 'grass' | 'terrazzo' | 'stone' | 'oak';

export interface ScratchMapOptions {
  title?: string;
  layout: ScratchLayout;
  ground: ScratchGround;
  lighting: LightingMood;
  includeTestBot?: boolean;
}

const SCRATCH_GROUNDS: Record<
  ScratchGround,
  { surface: FloorSurfaceType; color: string; accent: string; bg: string }
> = {
  grass: { surface: 'grass', color: '#D8E3C6', accent: '#C5D4AE', bg: '#DDE3D2' },
  terrazzo: { surface: 'terrazzo', color: '#F3EFE5', accent: '#DFD6C7', bg: '#E7E1D6' },
  stone: { surface: 'stone', color: '#E2DBD0', accent: '#CCC3B3', bg: '#DCD5C9' },
  oak: { surface: 'oak', color: '#F1E6D6', accent: '#E3D3BC', bg: '#E7DFD3' },
};

/**
 * Generates a brand-new customizable map from zero (0 clutter) ready for full school design.
 */
export function createScratchMap(opts: ScratchMapOptions): MapDefinition {
  const g = SCRATCH_GROUNDS[opts.ground] ?? SCRATCH_GROUNDS.grass;
  const cleanTitle = opts.title?.trim().slice(0, 32);
  const map = cloneMap(blankMap);
  map.nameFa = cleanTitle || 'مدرسه سفارشی من';
  map.nameEn = cleanTitle || 'My Custom School';
  map.lighting = opts.lighting;
  map.background = g.bg;
  const cx = map.defaultSpawn.x;
  const cy = map.defaultSpawn.y;
  map.floors = [
    {
      id: 'base-floor',
      x: 0,
      y: 0,
      w: map.width,
      h: map.height,
      surface: g.surface,
      color: g.color,
      accentColor: g.accent,
    },
  ];
  map.walls = [];
  map.furniture = [];
  map.seats = [];
  map.zones = [];
  map.windows = [];
  map.hints = [];
  map.demoSources = opts.includeTestBot
    ? [
        {
          id: 'demo-test-voice',
          kind: 'bot_voice_a',
          nameFa: 'ربات تست صدا',
          nameEn: 'Audio Test Bot',
          roleFa: 'دورش دیوار بکش و خفگی صدا رو تست کن',
          roleEn: 'Build walls around to test acoustics',
          x: cx - 224,
          y: cy,
          color: '#3B6E8C',
          emoji: '🎧',
          isPerson: true,
          facing: 0,
          zoneId: null,
          maxDistance: 640,
        },
      ]
    : [];

  const solid = (id: string, x1: number, y1: number, x2: number, y2: number, thickness = 18): WallSegment => ({
    id,
    x1,
    y1,
    x2,
    y2,
    thickness,
    material: 'solid',
    occlusionHz: 520,
    attenuation: 0.34,
  });

  if (opts.layout === 'fenced_lot') {
    // Generous school yard perimeter wall centered on the limitless open world (fully editable/erasable!)
    const lw = 2400;
    const lh = 1600;
    const lx = cx - lw / 2;
    const ly = cy - lh / 2;
    map.walls.push(
      solid('lot_n', lx, ly, lx + lw, ly),
      solid('lot_w', lx, ly, lx, ly + lh),
      solid('lot_e', lx + lw, ly, lx + lw, ly + lh),
      solid('lot_s1', lx, ly + lh, cx - 128, ly + lh),
      solid('lot_s2', cx + 128, ly + lh, lx + lw, ly + lh),
    );
  } else if (opts.layout === 'single_shell') {
    // One clean, completely unfurnished classroom shell centered in the limitless open world
    const rw = 896;
    const rh = 544;
    const rx = cx - rw / 2;
    const ry = cy - rh / 2;
    map.floors.push({
      id: 'shell_fl',
      x: rx,
      y: ry,
      w: rw,
      h: rh,
      surface: 'terrazzo',
      color: '#F4F0E6',
      accentColor: '#DFD6C7',
    });
    map.walls.push(
      // North wall split with 2 glass classroom windows
      solid('sh_n1', rx, ry, rx + 128, ry, 16),
      { id: 'win_sh_1', x1: rx + 128, y1: ry, x2: rx + 352, y2: ry, thickness: 12, material: 'glass', occlusionHz: 1150, attenuation: 0.52 },
      solid('sh_n2', rx + 352, ry, rx + 544, ry, 16),
      { id: 'win_sh_2', x1: rx + 544, y1: ry, x2: rx + 768, y2: ry, thickness: 12, material: 'glass', occlusionHz: 1150, attenuation: 0.52 },
      solid('sh_n3', rx + 768, ry, rx + rw, ry, 16),
      // West & East walls
      solid('sh_w', rx, ry, rx, ry + rh, 16),
      solid('sh_e', rx + rw, ry, rx + rw, ry + rh, 16),
      // South wall with wide doorway opening
      solid('sh_s1', rx, ry + rh, rx + 512, ry + rh, 16),
      solid('sh_s2', rx + 640, ry + rh, rx + rw, ry + rh, 16),
    );
    map.furniture.push({
      id: 'sh_door',
      kind: 'doorway',
      x: rx + 512,
      y: ry + rh - 10,
      w: 128,
      h: 20,
      rotation: 0,
      color: '#8A6340',
      solid: false,
    });
    map.defaultSpawn = { x: cx, y: cy };
  }

  return map;
}

export interface SavedLocalWorld {
  id: string;
  title: string;
  savedAt: number;
  patch: CustomMapPatch;
}

const STORAGE_KEY = 'openfloor:saved-worlds:v1';

export function listSavedWorlds(): SavedLocalWorld[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveWorldLocally(title: string, map: MapDefinition): SavedLocalWorld[] {
  const list = listSavedWorlds();
  const entry: SavedLocalWorld = {
    id: `w_${Date.now().toString(36)}`,
    title: title.trim().slice(0, 40) || map.nameFa,
    savedAt: Date.now(),
    patch: toCustomMapPatch(map),
  };
  const next = [entry, ...list].slice(0, 12);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  return next;
}

export function deleteSavedWorld(id: string): SavedLocalWorld[] {
  const next = listSavedWorlds().filter((w) => w.id !== id);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

/**
 * Returns `true` when two maps have identical architecture, floors, walls, zones,
 * seats, lighting, and furniture properties EXCEPT possibly `doorOpen` flags.
 * Used to skip expensive full 3D `rebuildMap` calls when toggling doors locally or online.
 */
export function areMapsIdenticalExceptDoors(a: MapDefinition, b: MapDefinition): boolean {
  return areMapsIdenticalExceptRuntime(a, b, false);
}

/**
 * Same as `areMapsIdenticalExceptDoors`, plus allows `pride_car` runtime parking pose
 * updates (`x`, `y`, `rotation`) without forcing a full 3D `rebuildMap`.
 */
export function areMapsIdenticalExceptRuntime(
  a: MapDefinition,
  b: MapDefinition,
  allowCarPose = true,
): boolean {
  if (a === b) return true;
  if (
    a.id !== b.id ||
    a.lighting !== b.lighting ||
    a.width !== b.width ||
    a.height !== b.height ||
    a.floors.length !== b.floors.length ||
    a.walls.length !== b.walls.length ||
    a.zones.length !== b.zones.length ||
    a.seats.length !== b.seats.length ||
    a.furniture.length !== b.furniture.length
  ) {
    return false;
  }

  for (let i = 0; i < a.furniture.length; i++) {
    const fa = a.furniture[i];
    const fb = b.furniture[i];
    const isCarPoseOnly =
      allowCarPose &&
      fa.kind === fb.kind &&
      (fa.kind === 'pride_car' ||
        fa.kind === 'peugeot_pars' ||
        fa.kind === 'samand' ||
        fa.kind === 'tiba2' ||
        fa.kind === 'l90');
    if (
      fa.id !== fb.id ||
      fa.kind !== fb.kind ||
      (!isCarPoseOnly && (fa.x !== fb.x || fa.y !== fb.y || (fa.rotation ?? 0) !== (fb.rotation ?? 0))) ||
      fa.w !== fb.w ||
      fa.h !== fb.h ||
      fa.color !== fb.color ||
      fa.accent !== fb.accent ||
      fa.solid !== fb.solid ||
      (fa.level ?? 0) !== (fb.level ?? 0) ||
      fa.baseElevM !== fb.baseElevM ||
      fa.heightM !== fb.heightM ||
      fa.mountY !== fb.mountY ||
      fa.imageUrl !== fb.imageUrl
    ) {
      return false;
    }
  }

  for (let i = 0; i < a.walls.length; i++) {
    const wa = a.walls[i];
    const wb = b.walls[i];
    if (
      wa.id !== wb.id ||
      wa.x1 !== wb.x1 ||
      wa.y1 !== wb.y1 ||
      wa.x2 !== wb.x2 ||
      wa.y2 !== wb.y2 ||
      wa.thickness !== wb.thickness ||
      wa.material !== wb.material ||
      wa.color !== wb.color ||
      wa.heightM !== wb.heightM ||
      wa.baseElevM !== wb.baseElevM ||
      wa.winSillM !== wb.winSillM ||
      wa.winHeightM !== wb.winHeightM ||
      wa.winBaseMaterial !== wb.winBaseMaterial ||
      wa.winFrameColor !== wb.winFrameColor ||
      (wa.level ?? 0) !== (wb.level ?? 0) ||
      (wa.plasters?.length ?? 0) !== (wb.plasters?.length ?? 0)
    ) {
      return false;
    }
    if (wa.plasters && wb.plasters) {
      for (let j = 0; j < wa.plasters.length; j++) {
        const pa = wa.plasters[j];
        const pb = wb.plasters[j];
        if (
          pa.side !== pb.side ||
          pa.u1 !== pb.u1 ||
          pa.u2 !== pb.u2 ||
          pa.v1 !== pb.v1 ||
          pa.v2 !== pb.v2 ||
          pa.color !== pb.color ||
          pa.finish !== pb.finish
        ) {
          return false;
        }
      }
    }
  }

  for (let i = 0; i < a.floors.length; i++) {
    const fla = a.floors[i];
    const flb = b.floors[i];
    if (
      fla.x !== flb.x ||
      fla.y !== flb.y ||
      fla.w !== flb.w ||
      fla.h !== flb.h ||
      fla.surface !== flb.surface ||
      fla.color !== flb.color ||
      fla.accentColor !== flb.accentColor ||
      fla.elevM !== flb.elevM ||
      (fla.level ?? 0) !== (flb.level ?? 0)
    ) {
      return false;
    }
  }

  for (let i = 0; i < a.seats.length; i++) {
    const sa = a.seats[i];
    const sb = b.seats[i];
    if (
      sa.id !== sb.id ||
      sa.x !== sb.x ||
      sa.y !== sb.y ||
      sa.facing !== sb.facing ||
      sa.color !== sb.color ||
      sa.style !== sb.style ||
      (sa.level ?? 0) !== (sb.level ?? 0)
    ) {
      return false;
    }
  }

  for (let i = 0; i < a.zones.length; i++) {
    const za = a.zones[i];
    const zb = b.zones[i];
    if (
      za.id !== zb.id ||
      za.x !== zb.x ||
      za.y !== zb.y ||
      za.w !== zb.w ||
      za.h !== zb.h ||
      za.kind !== zb.kind ||
      za.nameFa !== zb.nameFa ||
      za.nameEn !== zb.nameEn
    ) {
      return false;
    }
  }

  return true;
}

function clamp(v: number, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

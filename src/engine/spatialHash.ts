import type { FloorRegion, FurnitureItem, MapDefinition, StoryLevel, WallSegment } from '../maps/types';

export const SPATIAL_CELL_PX = 256;

export interface MapSpatialHash {
  signature: string;
  cellSize: number;
  wallsByLevel: Map<StoryLevel, Map<number, WallSegment[]>>;
  floorsByLevel: Map<StoryLevel, Map<number, FloorRegion[]>>;
  largeFloorsByLevel: Map<StoryLevel, FloorRegion[]>;
  furnitureByLevel: Map<StoryLevel, Map<number, FurnitureItem[]>>;
  doorsByLevel: Map<StoryLevel, Map<number, FurnitureItem[]>>;
  hasLargeWallByLevel: Map<StoryLevel, WallSegment[]>;
}

const hashCache = new WeakMap<MapDefinition, MapSpatialHash>();

/** Integer cell key supporting open-world coordinates cleanly from -32768..+32767 cells (~±8M px). */
function cellKey(cx: number, cy: number): number {
  return ((cx + 32768) << 16) | ((cy + 32768) & 0xffff);
}

function normLvl(lvl: number | undefined): StoryLevel {
  return lvl === 2 ? 2 : lvl === 1 ? 1 : 0;
}

function isDoorLike(kind: string): boolean {
  return (
    kind === 'doorway' ||
    kind === 'single_door' ||
    kind === 'double_door' ||
    kind === 'iron_door' ||
    kind === 'iron_glass_door' ||
    kind === 'iron_double_door'
  );
}

/**
 * Computes a fast O(1) structural signature so even in-place array mutations (e.g. toggling a door,
 * adding a wall in a unit test, moving a car) automatically invalidate the cached spatial grid!
 */
function computeMapSignature(map: MapDefinition): string {
  const wl = map.walls.length;
  const fl = map.floors.length;
  const ful = map.furniture.length;
  const w0 = wl > 0 ? map.walls[0] : null;
  const wL = wl > 0 ? map.walls[wl - 1] : null;
  const fL = fl > 0 ? map.floors[fl - 1] : null;
  const u0 = ful > 0 ? map.furniture[0] : null;
  const uL = ful > 0 ? map.furniture[ful - 1] : null;
  const uM = ful > 1 ? map.furniture[ful >> 1] : null;
  // Also track lightweight rolling hash of doorOpen flags & positions of movable cars
  let dynHash = 0;
  for (let i = 0; i < ful; i++) {
    const it = map.furniture[i];
    if (isDoorLike(it.kind)) {
      dynHash = (Math.imul(dynHash, 31) + (it.doorOpen === false ? 1 : 2) + ((it.x | 0) ^ (it.y | 0))) | 0;
    } else if (
      it.kind === 'pride_car' ||
      it.kind === 'peugeot_pars' ||
      it.kind === 'samand' ||
      it.kind === 'tiba2' ||
      it.kind === 'l90'
    ) {
      dynHash = (Math.imul(dynHash, 31) + Math.round(it.x) + Math.round(it.y) * 7 + Math.round(it.rotation ?? 0)) | 0;
    }
  }
  return [
    map.id,
    wl,
    fl,
    ful,
    w0 ? `${w0.x1},${w0.y1},${w0.x2},${w0.y2},${w0.level ?? 0}` : '',
    wL ? `${wL.id}:${wL.x1},${wL.y1},${wL.x2},${wL.y2},${wL.material},${wL.level ?? 0}` : '',
    fL ? `${fL.id}:${fL.x},${fL.y},${fL.w},${fL.h},${fL.level ?? 0},${fL.elevM ?? ''}` : '',
    u0 ? `${u0.id}:${u0.x | 0},${u0.y | 0},${u0.rotation ?? 0}` : '',
    uM ? `${uM.id}:${uM.x | 0},${uM.y | 0},${uM.rotation ?? 0}` : '',
    uL ? `${uL.id}:${uL.x | 0},${uL.y | 0},${uL.w | 0},${uL.h | 0},${uL.rotation ?? 0},${uL.level ?? 0}` : '',
    dynHash,
  ].join('|');
}

function insertIntoCells<T>(
  grid: Map<number, T[]>,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  item: T,
  cellSize: number,
) {
  const cx0 = Math.floor(minX / cellSize);
  const cy0 = Math.floor(minY / cellSize);
  const cx1 = Math.floor(maxX / cellSize);
  const cy1 = Math.floor(maxY / cellSize);
  for (let cy = cy0; cy <= cy1; cy++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      const k = cellKey(cx, cy);
      let bucket = grid.get(k);
      if (!bucket) {
        bucket = [];
        grid.set(k, bucket);
      }
      bucket.push(item);
    }
  }
}

export function getMapSpatialHash(map: MapDefinition): MapSpatialHash {
  const sig = computeMapSignature(map);
  const existing = hashCache.get(map);
  if (existing && existing.signature === sig) return existing;

  const cellSize = SPATIAL_CELL_PX;
  const wallsByLevel = new Map<StoryLevel, Map<number, WallSegment[]>>([
    [0, new Map()],
    [1, new Map()],
    [2, new Map()],
  ]);
  const floorsByLevel = new Map<StoryLevel, Map<number, FloorRegion[]>>([
    [0, new Map()],
    [1, new Map()],
    [2, new Map()],
  ]);
  const largeFloorsByLevel = new Map<StoryLevel, FloorRegion[]>([
    [0, []],
    [1, []],
    [2, []],
  ]);
  const furnitureByLevel = new Map<StoryLevel, Map<number, FurnitureItem[]>>([
    [0, new Map()],
    [1, new Map()],
    [2, new Map()],
  ]);
  const doorsByLevel = new Map<StoryLevel, Map<number, FurnitureItem[]>>([
    [0, new Map()],
    [1, new Map()],
    [2, new Map()],
  ]);
  const hasLargeWallByLevel = new Map<StoryLevel, WallSegment[]>([
    [0, []],
    [1, []],
    [2, []],
  ]);

  for (let i = 0; i < map.walls.length; i++) {
    const w = map.walls[i];
    const lvl = normLvl(w.level);
    const pad = (w.thickness || 16) * 0.5 + 8;
    const minX = Math.min(w.x1, w.x2) - pad;
    const maxX = Math.max(w.x1, w.x2) + pad;
    const minY = Math.min(w.y1, w.y2) - pad;
    const maxY = Math.max(w.y1, w.y2) + pad;
    const spanCells = (Math.floor(maxX / cellSize) - Math.floor(minX / cellSize) + 1) *
      (Math.floor(maxY / cellSize) - Math.floor(minY / cellSize) + 1);
    if (spanCells > 64) {
      hasLargeWallByLevel.get(lvl)!.push(w);
    } else {
      insertIntoCells(wallsByLevel.get(lvl)!, minX, minY, maxX, maxY, w, cellSize);
    }
  }

  for (let i = 0; i < map.floors.length; i++) {
    const fl = map.floors[i];
    const lvl = normLvl(fl.level);
    const spanCells =
      (Math.floor((fl.x + fl.w) / cellSize) - Math.floor(fl.x / cellSize) + 1) *
      (Math.floor((fl.y + fl.h) / cellSize) - Math.floor(fl.y / cellSize) + 1);
    if (spanCells > 64) {
      largeFloorsByLevel.get(lvl)!.push(fl);
    } else {
      insertIntoCells(floorsByLevel.get(lvl)!, fl.x, fl.y, fl.x + fl.w, fl.y + fl.h, fl, cellSize);
    }
  }

  for (let i = 0; i < map.furniture.length; i++) {
    const f = map.furniture[i];
    const lvl = normLvl(f.level);
    // Conservative AABB covering both center-anchored circular props & rotated top-left rects
    const maxDim = Math.max(f.w, f.h);
    const cx = f.x + f.w * 0.5;
    const cy = f.y + f.h * 0.5;
    const half = maxDim * 0.72 + 12;
    const minX = Math.min(cx - half, f.x - maxDim * 0.55 - 8);
    const maxX = Math.max(cx + half, f.x + maxDim * 0.55 + 8);
    const minY = Math.min(cy - half, f.y - maxDim * 0.55 - 8);
    const maxY = Math.max(cy + half, f.y + maxDim * 0.55 + 8);
    insertIntoCells(furnitureByLevel.get(lvl)!, minX, minY, maxX, maxY, f, cellSize);
    if (isDoorLike(f.kind)) {
      insertIntoCells(doorsByLevel.get(lvl)!, minX, minY, maxX, maxY, f, cellSize);
    }
  }

  const built: MapSpatialHash = {
    signature: sig,
    cellSize,
    wallsByLevel,
    floorsByLevel,
    largeFloorsByLevel,
    furnitureByLevel,
    doorsByLevel,
    hasLargeWallByLevel,
  };
  hashCache.set(map, built);
  return built;
}

/** Queries deduplicated walls overlapping the AABB on a single story level (O(1) typical). */
export function queryWallsAABB(
  hash: MapSpatialHash,
  level: StoryLevel,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): WallSegment[] {
  const grid = hash.wallsByLevel.get(level)!;
  const large = hash.hasLargeWallByLevel.get(level)!;
  const cs = hash.cellSize;
  const cx0 = Math.floor(minX / cs);
  const cy0 = Math.floor(minY / cs);
  const cx1 = Math.floor(maxX / cs);
  const cy1 = Math.floor(maxY / cs);

  if (cx0 === cx1 && cy0 === cy1 && large.length === 0) {
    return grid.get(cellKey(cx0, cy0)) ?? [];
  }
  const seen = new Set<WallSegment>();
  const out: WallSegment[] = [];
  for (let i = 0; i < large.length; i++) {
    seen.add(large[i]);
    out.push(large[i]);
  }
  for (let cy = cy0; cy <= cy1; cy++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      const b = grid.get(cellKey(cx, cy));
      if (!b) continue;
      for (let i = 0; i < b.length; i++) {
        const w = b[i];
        if (!seen.has(w)) {
          seen.add(w);
          out.push(w);
        }
      }
    }
  }
  return out;
}

/** Queries deduplicated furniture items overlapping the AABB on a single story level (O(1) typical). */
export function queryFurnitureAABB(
  hash: MapSpatialHash,
  level: StoryLevel,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): FurnitureItem[] {
  const grid = hash.furnitureByLevel.get(level)!;
  const cs = hash.cellSize;
  const cx0 = Math.floor(minX / cs);
  const cy0 = Math.floor(minY / cs);
  const cx1 = Math.floor(maxX / cs);
  const cy1 = Math.floor(maxY / cs);

  if (cx0 === cx1 && cy0 === cy1) {
    return grid.get(cellKey(cx0, cy0)) ?? [];
  }
  const seen = new Set<FurnitureItem>();
  const out: FurnitureItem[] = [];
  for (let cy = cy0; cy <= cy1; cy++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      const b = grid.get(cellKey(cx, cy));
      if (!b) continue;
      for (let i = 0; i < b.length; i++) {
        const f = b[i];
        if (!seen.has(f)) {
          seen.add(f);
          out.push(f);
        }
      }
    }
  }
  return out;
}

/** Queries deduplicated hinged doors overlapping the AABB on a single story level. */
export function queryDoorsAABB(
  hash: MapSpatialHash,
  level: StoryLevel,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): FurnitureItem[] {
  const grid = hash.doorsByLevel.get(level)!;
  const cs = hash.cellSize;
  const cx0 = Math.floor(minX / cs);
  const cy0 = Math.floor(minY / cs);
  const cx1 = Math.floor(maxX / cs);
  const cy1 = Math.floor(maxY / cs);

  if (cx0 === cx1 && cy0 === cy1) {
    return grid.get(cellKey(cx0, cy0)) ?? [];
  }
  const seen = new Set<FurnitureItem>();
  const out: FurnitureItem[] = [];
  for (let cy = cy0; cy <= cy1; cy++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      const b = grid.get(cellKey(cx, cy));
      if (!b) continue;
      for (let i = 0; i < b.length; i++) {
        const d = b[i];
        if (!seen.has(d)) {
          seen.add(d);
          out.push(d);
        }
      }
    }
  }
  return out;
}

/** Queries floor regions at point `(px, py)` across the specified level (or all levels when omitted). */
export function queryFloorsAtPoint(
  hash: MapSpatialHash,
  px: number,
  py: number,
  level?: StoryLevel,
): FloorRegion[] {
  const cs = hash.cellSize;
  const k = cellKey(Math.floor(px / cs), Math.floor(py / cs));
  if (level !== undefined) {
    const small = hash.floorsByLevel.get(level)!.get(k);
    const large = hash.largeFloorsByLevel.get(level)!;
    if (!small || small.length === 0) return large;
    if (large.length === 0) return small;
    return [...large, ...small];
  }
  const out: FloorRegion[] = [];
  for (const lvl of [0, 1, 2] as const) {
    const large = hash.largeFloorsByLevel.get(lvl)!;
    for (let i = 0; i < large.length; i++) out.push(large[i]);
    const small = hash.floorsByLevel.get(lvl)!.get(k);
    if (small) {
      for (let i = 0; i < small.length; i++) out.push(small[i]);
    }
  }
  return out;
}

export function invalidateSpatialHash(map: MapDefinition): void {
  hashCache.delete(map);
}

import type { FurnitureItem, MapDefinition, StoryLevel } from '../maps/types';
import { getMapPxPerMeter, isDoorItemKind } from './geometry';

export interface EnclosedRoom {
  id: string;
  level: StoryLevel;
  compId: number;
  doorIds: string[];
  areaM2: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface LevelRoomGrid {
  level: StoryLevel;
  cellPx: number;
  minX: number;
  minY: number;
  cols: number;
  rows: number;
  comp: Int32Array;
  roomByComp: Map<number, EnclosedRoom>;
}

export interface RoomCullingIndex {
  rooms: EnclosedRoom[];
  byLevel: Map<StoryLevel, LevelRoomGrid>;
}

const STRUCTURAL_KINDS = new Set<string>([
  'roof_slab',
  'stairs',
  'tall_stairs',
  'step_stairs',
  'platform',
  'brick_balcony',
  'rooftop_deck',
  'canopy',
  'pillar',
  'pride_car',
  'peugeot_pars',
  'samand',
  'tiba2',
  'l90',
  'wall_flag',
  'flag_pole',
]);

/** Returns true if a furniture item must always stay visible regardless of room-door culling. */
export function isAlwaysVisibleInRoom(item: Pick<FurnitureItem, 'kind'>): boolean {
  return isDoorItemKind(item.kind) || STRUCTURAL_KINDS.has(item.kind);
}

/**
 * Automatically detects enclosed interior rooms (e.g. classrooms, offices, kitchenettes) per story
 * level via fast 2D wall+door flood-fill. Hallways (>3 doors or >220 m²) and open yards stay outside
 * the index so only gated rooms are lazy-built and occluded while their doors are closed.
 */
export function detectEnclosedRooms(map: Pick<MapDefinition, 'walls' | 'furniture' | 'pxPerMeter'>): RoomCullingIndex {
  const ppm = getMapPxPerMeter(map);
  const rooms: EnclosedRoom[] = [];
  const byLevel = new Map<StoryLevel, LevelRoomGrid>();
  const CELL = 16;

  for (const level of [0, 1, 2] as const) {
    const walls = map.walls.filter(
      (w) =>
        ((w.level === 2 ? 2 : w.level === 1 ? 1 : 0) === level) &&
        w.material !== 'half' &&
        w.material !== 'hedge',
    );
    const doors = map.furniture.filter(
      (f) => isDoorItemKind(f.kind) && (f.level === 2 ? 2 : f.level === 1 ? 1 : 0) === level,
    );
    if (walls.length < 3 || doors.length === 0) continue;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      if (w.x1 < minX) minX = w.x1;
      if (w.x2 < minX) minX = w.x2;
      if (w.x1 > maxX) maxX = w.x1;
      if (w.x2 > maxX) maxX = w.x2;
      if (w.y1 < minY) minY = w.y1;
      if (w.y2 < minY) minY = w.y2;
      if (w.y1 > maxY) maxY = w.y1;
      if (w.y2 > maxY) maxY = w.y2;
    }

    const pad = CELL * 4;
    minX = Math.floor((minX - pad) / CELL) * CELL;
    minY = Math.floor((minY - pad) / CELL) * CELL;
    maxX = Math.ceil((maxX + pad) / CELL) * CELL;
    maxY = Math.ceil((maxY + pad) / CELL) * CELL;

    const cols = Math.ceil((maxX - minX) / CELL);
    const rows = Math.ceil((maxY - minY) / CELL);
    // Safety guard against absurdly huge sparse maps (>1.2M cells)
    if (cols <= 2 || rows <= 2 || cols * rows > 1_200_000) continue;

    // 0 = open interior/exterior, 1 = wall/jamb seal, 2 = active door opening
    const grid = new Uint8Array(cols * rows);
    const doorAt = new Int16Array(cols * rows).fill(-1);

    const rasterSeg = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      halfT: number,
      val: 1 | 2,
      dIdx = -1,
    ) => {
      const vx = x2 - x1;
      const vy = y2 - y1;
      const l2 = vx * vx + vy * vy;
      const len = Math.sqrt(l2);
      const steps = Math.max(1, Math.ceil(len / (CELL * 0.45)));
      const rCells = Math.max(0, Math.ceil(halfT / CELL));
      const thresh = halfT + CELL * 0.42;
      const threshSq = thresh * thresh;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const px = x1 + vx * t;
        const py = y1 + vy * t;
        const gx = Math.floor((px - minX) / CELL);
        const gy = Math.floor((py - minY) / CELL);
        for (let dy = -rCells; dy <= rCells; dy++) {
          const ny = gy + dy;
          if (ny < 0 || ny >= rows) continue;
          const ccy = minY + (ny + 0.5) * CELL;
          const rowOff = ny * cols;
          for (let dx = -rCells; dx <= rCells; dx++) {
            const nx = gx + dx;
            if (nx < 0 || nx >= cols) continue;
            const idx = rowOff + nx;
            if (val === 1 && grid[idx] !== 0) continue;
            const ccx = minX + (nx + 0.5) * CELL;
            const u = l2 > 1e-4 ? Math.max(0, Math.min(1, ((ccx - x1) * vx + (ccy - y1) * vy) / l2)) : 0;
            const ex = ccx - (x1 + u * vx);
            const ey = ccy - (y1 + u * vy);
            if (ex * ex + ey * ey <= threshSq) {
              if (val === 2) {
                grid[idx] = 2;
                doorAt[idx] = dIdx;
              } else {
                grid[idx] = 1;
              }
            }
          }
        }
      }
    };

    // 1. Rasterize solid/glass walls
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      rasterSeg(w.x1, w.y1, w.x2, w.y2, Math.max(8, (w.thickness || 16) * 0.5), 1);
    }

    // 2. Seal slight jamb gaps around door frames with wall cells (does NOT register false adjacent doors on corner rooms)
    for (let i = 0; i < doors.length; i++) {
      const d = doors[i];
      const cx = d.x + d.w * 0.5;
      const cy = d.y + d.h * 0.5;
      const r = d.rotation ?? 0;
      const cos = Math.cos(r);
      const sin = Math.sin(r);
      const sealHw = d.w * 0.5 + 10;
      rasterSeg(cx - cos * sealHw, cy - sin * sealHw, cx + cos * sealHw, cy + sin * sealHw, Math.max(9, d.h * 0.5), 1);
    }

    // 3. Mark the central portal opening of each door so flood-fill collects ONLY true doorways into each room
    for (let i = 0; i < doors.length; i++) {
      const d = doors[i];
      const cx = d.x + d.w * 0.5;
      const cy = d.y + d.h * 0.5;
      const r = d.rotation ?? 0;
      const cos = Math.cos(r);
      const sin = Math.sin(r);
      const portalHw = Math.max(6, d.w * 0.5 - 10);
      rasterSeg(
        cx - cos * portalHw,
        cy - sin * portalHw,
        cx + cos * portalHw,
        cy + sin * portalHw,
        Math.max(10, d.h * 0.55),
        2,
        i,
      );
    }

    const total = cols * rows;
    const comp = new Int32Array(total).fill(-1);
    const queue = new Int32Array(total);
    const roomByComp = new Map<number, EnclosedRoom>();
    let compId = 0;

    for (let start = 0; start < total; start++) {
      if (grid[start] !== 0 || comp[start] !== -1) continue;
      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      comp[start] = compId;
      let touchesBorder = false;
      let count = 0;
      let rMinX = cols;
      let rMinY = rows;
      let rMaxX = 0;
      let rMaxY = 0;
      const adjDoors = new Set<string>();

      while (head < tail) {
        const cur = queue[head++];
        const x = cur % cols;
        const y = (cur - x) / cols;
        count++;
        if (x === 0 || y === 0 || x === cols - 1 || y === rows - 1) touchesBorder = true;
        if (x < rMinX) rMinX = x;
        if (x > rMaxX) rMaxX = x;
        if (y < rMinY) rMinY = y;
        if (y > rMaxY) rMaxY = y;

        // 4-connected neighbors
        if (x > 0) {
          const nb = cur - 1;
          if (grid[nb] === 2) adjDoors.add(doors[doorAt[nb]].id);
          else if (grid[nb] === 0 && comp[nb] === -1) {
            comp[nb] = compId;
            queue[tail++] = nb;
          }
        }
        if (x + 1 < cols) {
          const nb = cur + 1;
          if (grid[nb] === 2) adjDoors.add(doors[doorAt[nb]].id);
          else if (grid[nb] === 0 && comp[nb] === -1) {
            comp[nb] = compId;
            queue[tail++] = nb;
          }
        }
        if (y > 0) {
          const nb = cur - cols;
          if (grid[nb] === 2) adjDoors.add(doors[doorAt[nb]].id);
          else if (grid[nb] === 0 && comp[nb] === -1) {
            comp[nb] = compId;
            queue[tail++] = nb;
          }
        }
        if (y + 1 < rows) {
          const nb = cur + cols;
          if (grid[nb] === 2) adjDoors.add(doors[doorAt[nb]].id);
          else if (grid[nb] === 0 && comp[nb] === -1) {
            comp[nb] = compId;
            queue[tail++] = nb;
          }
        }
      }

      const areaM2 = (count * CELL * CELL) / (ppm * ppm);
      // Exclude outdoor yard (touchesBorder), tiny wall voids (<2m²), and main spine hallways (>3 doors or >210m²)
      if (!touchesBorder && adjDoors.size >= 1 && adjDoors.size <= 3 && areaM2 >= 2 && areaM2 <= 340) {
        const room: EnclosedRoom = {
          id: `L${level}_R${compId}`,
          level,
          compId,
          doorIds: [...adjDoors],
          areaM2: Number(areaM2.toFixed(1)),
          minX: minX + rMinX * CELL,
          minY: minY + rMinY * CELL,
          maxX: minX + (rMaxX + 1) * CELL,
          maxY: minY + (rMaxY + 1) * CELL,
        };
        rooms.push(room);
        roomByComp.set(compId, room);
      }
      compId++;
    }

    if (roomByComp.size > 0) {
      byLevel.set(level, { level, cellPx: CELL, minX, minY, cols, rows, comp, roomByComp });
    }
  }

  return { rooms, byLevel };
}

/**
 * Looks up the enclosed room containing world pixel `(px, py)` on `level`.
 * When `neighborRadiusCells > 0`, wall-mounted props sitting directly inside a wall raster cell
 * resolve cleanly to the nearest adjacent enclosed room (e.g. whiteboards, radiators, lockers).
 */
export function findEnclosedRoomAt(
  index: RoomCullingIndex,
  level: StoryLevel,
  px: number,
  py: number,
  neighborRadiusCells = 0,
): EnclosedRoom | null {
  const lg = index.byLevel.get(level);
  if (!lg) return null;
  const gx = Math.floor((px - lg.minX) / lg.cellPx);
  const gy = Math.floor((py - lg.minY) / lg.cellPx);
  if (gx < 0 || gy < 0 || gx >= lg.cols || gy >= lg.rows) return null;

  const directComp = lg.comp[gy * lg.cols + gx];
  if (directComp !== -1) {
    return lg.roomByComp.get(directComp) ?? null;
  }
  if (neighborRadiusCells <= 0) return null;

  let bestComp = -1;
  let bestDistSq = Infinity;
  for (let dy = -neighborRadiusCells; dy <= neighborRadiusCells; dy++) {
    const ny = gy + dy;
    if (ny < 0 || ny >= lg.rows) continue;
    const rowOff = ny * lg.cols;
    for (let dx = -neighborRadiusCells; dx <= neighborRadiusCells; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = gx + dx;
      if (nx < 0 || nx >= lg.cols) continue;
      const c = lg.comp[rowOff + nx];
      if (c === -1) continue;
      const ccx = lg.minX + (nx + 0.5) * lg.cellPx;
      const ccy = lg.minY + (ny + 0.5) * lg.cellPx;
      const dSq = (px - ccx) * (px - ccx) + (py - ccy) * (py - ccy);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestComp = c;
      }
    }
  }
  return bestComp !== -1 ? (lg.roomByComp.get(bestComp) ?? null) : null;
}

/**
 * Resolves the enclosed room owning a furniture piece. Hallway/yard-side wall mounts (e.g. a
 * corridor noticeboard placed on the hallway face of a classroom wall) resolve to `null` because
 * their nearest open flood-fill cell belongs to the hallway rather than the adjacent classroom.
 */
export function findRoomForFurniture(
  index: RoomCullingIndex,
  item: Pick<FurnitureItem, 'x' | 'y' | 'w' | 'h' | 'rotation' | 'level' | 'kind'>,
): EnclosedRoom | null {
  if (isAlwaysVisibleInRoom(item)) return null;
  const lvl: StoryLevel = item.level === 2 ? 2 : item.level === 1 ? 1 : 0;
  const cx = item.x + item.w * 0.5;
  const cy = item.y + item.h * 0.5;
  return findEnclosedRoomAt(index, lvl, cx, cy, 2);
}

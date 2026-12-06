import type { MapDefinition } from '../maps/types';
import { AVATAR_RADIUS, isPointWalkable, raycastWalls } from './geometry';

const CELL_SIZE = 32;
const MAX_FULL_MAP_DIM = 4096;
const WINDOW_PAD = 640;
const MAX_WINDOW_CELLS = 140;

export interface Waypoint {
  x: number;
  y: number;
}

/**
 * Lightweight A* grid router.
 * - For standard maps (<= 4096px), precomputes a compact 32px walkability grid.
 * - For limitless open worlds (> 4096px), computes a fast local windowed grid on demand
 *   around the start/goal pair so editing walls or walking across 16k+ worlds stays instant.
 */
export class NavGrid {
  private cols = 0;
  private rows = 0;
  private blocked: Uint8Array | null = null;
  private map: MapDefinition;
  private windowed: boolean;

  constructor(map: MapDefinition) {
    this.map = map;
    this.windowed = map.width > MAX_FULL_MAP_DIM || map.height > MAX_FULL_MAP_DIM;
    if (!this.windowed) {
      this.cols = Math.ceil(map.width / CELL_SIZE);
      this.rows = Math.ceil(map.height / CELL_SIZE);
      this.blocked = new Uint8Array(this.cols * this.rows);
      for (let r = 0; r < this.rows; r++) {
        const wy = (r + 0.5) * CELL_SIZE;
        for (let c = 0; c < this.cols; c++) {
          const wx = (c + 0.5) * CELL_SIZE;
          if (!isPointWalkable(map, wx, wy, AVATAR_RADIUS - 2)) {
            this.blocked[r * this.cols + c] = 1;
          }
        }
      }
    }
  }

  findPath(startX: number, startY: number, goalX: number, goalY: number): Waypoint[] {
    // Fast direct line-of-sight check first
    if (
      isPointWalkable(this.map, goalX, goalY, AVATAR_RADIUS) &&
      raycastWalls(this.map.walls, startX, startY, goalX, goalY).length === 0 &&
      this.lineWalkable(startX, startY, goalX, goalY)
    ) {
      return [{ x: goalX, y: goalY }];
    }

    if (this.windowed) {
      return this.findPathWindowed(startX, startY, goalX, goalY);
    }
    return this.runAStar(
      this.blocked!,
      this.cols,
      this.rows,
      0,
      0,
      CELL_SIZE,
      startX,
      startY,
      goalX,
      goalY,
    );
  }

  private findPathWindowed(
    startX: number,
    startY: number,
    goalX: number,
    goalY: number,
  ): Waypoint[] {
    const minX = Math.max(0, Math.min(startX, goalX) - WINDOW_PAD);
    const minY = Math.max(0, Math.min(startY, goalY) - WINDOW_PAD);
    const maxX = Math.min(this.map.width, Math.max(startX, goalX) + WINDOW_PAD);
    const maxY = Math.min(this.map.height, Math.max(startY, goalY) + WINDOW_PAD);
    const spanX = Math.max(CELL_SIZE * 4, maxX - minX);
    const spanY = Math.max(CELL_SIZE * 4, maxY - minY);
    const cellSize = Math.max(
      CELL_SIZE,
      Math.ceil(Math.max(spanX, spanY) / MAX_WINDOW_CELLS / 8) * 8,
    );
    const cols = Math.ceil(spanX / cellSize);
    const rows = Math.ceil(spanY / cellSize);
    const blocked = new Uint8Array(cols * rows);
    for (let r = 0; r < rows; r++) {
      const wy = minY + (r + 0.5) * cellSize;
      for (let c = 0; c < cols; c++) {
        const wx = minX + (c + 0.5) * cellSize;
        if (!isPointWalkable(this.map, wx, wy, AVATAR_RADIUS - 2)) {
          blocked[r * cols + c] = 1;
        }
      }
    }
    const path = this.runAStar(blocked, cols, rows, minX, minY, cellSize, startX, startY, goalX, goalY);
    return path.length > 0 ? path : [{ x: goalX, y: goalY }];
  }

  private runAStar(
    blocked: Uint8Array,
    cols: number,
    rows: number,
    originX: number,
    originY: number,
    cellSize: number,
    startX: number,
    startY: number,
    goalX: number,
    goalY: number,
  ): Waypoint[] {
    const startC = Math.floor((startX - originX) / cellSize);
    const startR = Math.floor((startY - originY) / cellSize);
    const goalC = Math.floor((goalX - originX) / cellSize);
    const goalR = Math.floor((goalY - originY) / cellSize);

    const start = this.nearestOpenCell(blocked, cols, rows, startC, startR);
    const goal = this.nearestOpenCell(blocked, cols, rows, goalC, goalR);
    if (!start || !goal) return [];

    const startIdx = start.r * cols + start.c;
    const goalIdx = goal.r * cols + goal.c;
    if (startIdx === goalIdx) {
      return [{ x: goalX, y: goalY }];
    }

    const total = cols * rows;
    const gScore = new Float32Array(total);
    gScore.fill(1e9);
    const fScore = new Float32Array(total);
    fScore.fill(1e9);
    const cameFrom = new Int32Array(total);
    cameFrom.fill(-1);
    const closed = new Uint8Array(total);
    const inOpen = new Uint8Array(total);

    gScore[startIdx] = 0;
    fScore[startIdx] = octile(start.c, start.r, goal.c, goal.r);

    const open: number[] = [startIdx];
    inOpen[startIdx] = 1;

    const dirs = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, 1.414],
      [-1, 1, 1.414],
      [1, -1, 1.414],
      [-1, -1, 1.414],
    ];

    let iterations = 0;
    const maxIterations = 2800;

    while (open.length > 0 && iterations++ < maxIterations) {
      let bestPos = 0;
      let current = open[0];
      let bestF = fScore[current];
      for (let i = 1; i < open.length; i++) {
        const idx = open[i];
        if (fScore[idx] < bestF) {
          bestF = fScore[idx];
          current = idx;
          bestPos = i;
        }
      }

      if (current === goalIdx) {
        return this.smoothPath(
          this.reconstruct(cameFrom, cols, originX, originY, cellSize, current, goalX, goalY),
        );
      }

      open[bestPos] = open[open.length - 1];
      open.pop();
      inOpen[current] = 0;
      closed[current] = 1;

      const cr = Math.floor(current / cols);
      const cc = current % cols;

      for (const [dc, dr, cost] of dirs) {
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
        const nIdx = nr * cols + nc;
        if (closed[nIdx] || blocked[nIdx]) continue;

        if (dc !== 0 && dr !== 0) {
          if (blocked[cr * cols + nc] || blocked[nr * cols + cc]) {
            continue;
          }
        }

        const tentative = gScore[current] + cost;
        if (tentative < gScore[nIdx]) {
          cameFrom[nIdx] = current;
          gScore[nIdx] = tentative;
          fScore[nIdx] = tentative + octile(nc, nr, goal.c, goal.r);
          if (!inOpen[nIdx]) {
            open.push(nIdx);
            inOpen[nIdx] = 1;
          }
        }
      }
    }

    return [];
  }

  private nearestOpenCell(
    blocked: Uint8Array,
    cols: number,
    rows: number,
    c: number,
    r: number,
  ): { c: number; r: number } | null {
    const cc = Math.max(0, Math.min(cols - 1, c));
    const rr = Math.max(0, Math.min(rows - 1, r));
    if (!blocked[rr * cols + cc]) return { c: cc, r: rr };

    for (let radius = 1; radius <= 6; radius++) {
      for (let dr = -radius; dr <= radius; dr++) {
        for (let dc = -radius; dc <= radius; dc++) {
          if (Math.abs(dr) !== radius && Math.abs(dc) !== radius) continue;
          const nc = cc + dc;
          const nr = rr + dr;
          if (nc >= 0 && nr >= 0 && nc < cols && nr < rows) {
            if (!blocked[nr * cols + nc]) return { c: nc, r: nr };
          }
        }
      }
    }
    return null;
  }

  private reconstruct(
    cameFrom: Int32Array,
    cols: number,
    originX: number,
    originY: number,
    cellSize: number,
    goalIdx: number,
    rawGoalX: number,
    rawGoalY: number,
  ): Waypoint[] {
    const pts: Waypoint[] = [];
    let cur = goalIdx;
    while (cur !== -1) {
      const r = Math.floor(cur / cols);
      const c = cur % cols;
      pts.push({
        x: originX + (c + 0.5) * cellSize,
        y: originY + (r + 0.5) * cellSize,
      });
      cur = cameFrom[cur];
    }
    pts.reverse();
    if (pts.length > 0 && isPointWalkable(this.map, rawGoalX, rawGoalY, AVATAR_RADIUS)) {
      pts[pts.length - 1] = { x: rawGoalX, y: rawGoalY };
    }
    if (pts.length > 1) pts.shift();
    return pts;
  }

  private smoothPath(pts: Waypoint[]): Waypoint[] {
    if (pts.length <= 2) return pts;
    const out: Waypoint[] = [];
    let i = 0;
    while (i < pts.length) {
      out.push(pts[i]);
      if (i === pts.length - 1) break;
      let next = i + 1;
      for (let j = pts.length - 1; j > i + 1; j--) {
        if (this.lineWalkable(pts[i].x, pts[i].y, pts[j].x, pts[j].y)) {
          next = j;
          break;
        }
      }
      i = next;
    }
    return out;
  }

  private lineWalkable(x1: number, y1: number, x2: number, y2: number): boolean {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.min(80, Math.max(2, Math.ceil(dist / 22)));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (!isPointWalkable(this.map, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, AVATAR_RADIUS)) {
        return false;
      }
    }
    return true;
  }
}

function octile(c1: number, r1: number, c2: number, r2: number): number {
  const dx = Math.abs(c1 - c2);
  const dy = Math.abs(r1 - r2);
  return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
}

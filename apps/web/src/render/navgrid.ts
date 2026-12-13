/**
 * Walking inside a room: the same grid rules the server enforces (packages/behavior/.../scene.py).
 *
 * The room is centred at the origin on the X/Z floor plane. Furniture boxes and fixed colliders block
 * every grid cell whose centre is closer than the character's radius; the character walks on the
 * remaining cells, 8-connected without cutting corners. Routes are smoothed by dropping waypoints that
 * a straight walk can skip, so the character does not zig-zag along the grid.
 */

export interface Rect {
  cx: number;
  cz: number;
  hx: number;
  hz: number;
}

export interface NavSpec {
  width: number;
  depth: number;
  grid: number;
  agentRadius: number;
  rects: Rect[];
}

export type Cell = [number, number];
export type Point = [number, number];

const EPS = 1e-9;

/** Box of a footprint [w, d] at (x, z), rotated by yaw (90° steps swap w/d; other angles: bounding box). */
export function footprintRect(x: number, z: number, size: [number, number], yawDeg: number): Rect {
  const [w, d] = size;
  const a = (yawDeg * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const s = Math.abs(Math.sin(a));
  return { cx: x, cz: z, hx: (w * c + d * s) / 2, hz: (w * s + d * c) / 2 };
}

function distanceToRect(r: Rect, x: number, z: number): number {
  const dx = Math.max(Math.abs(x - r.cx) - r.hx, 0);
  const dz = Math.max(Math.abs(z - r.cz) - r.hz, 0);
  return Math.hypot(dx, dz);
}

export class NavGrid {
  readonly nx: number;
  readonly nz: number;
  private readonly blocked: Uint8Array;

  constructor(readonly spec: NavSpec) {
    this.nx = Math.max(1, Math.floor(spec.width / spec.grid + EPS));
    this.nz = Math.max(1, Math.floor(spec.depth / spec.grid + EPS));
    this.blocked = new Uint8Array(this.nx * this.nz);
    const hw = spec.width / 2;
    const hd = spec.depth / 2;
    const r = spec.agentRadius;
    for (let i = 0; i < this.nx; i++) {
      for (let k = 0; k < this.nz; k++) {
        const [x, z] = this.center([i, k]);
        const nearWall = hw - Math.abs(x) < r - EPS || hd - Math.abs(z) < r - EPS;
        if (nearWall || spec.rects.some((b) => distanceToRect(b, x, z) < r - EPS)) this.blocked[i * this.nz + k] = 1;
      }
    }
  }

  center([i, k]: Cell): Point {
    const g = this.spec.grid;
    return [-this.spec.width / 2 + (i + 0.5) * g, -this.spec.depth / 2 + (k + 0.5) * g];
  }

  cell(x: number, z: number): Cell {
    const g = this.spec.grid;
    const i = Math.floor((x + this.spec.width / 2) / g);
    const k = Math.floor((z + this.spec.depth / 2) / g);
    return [Math.min(Math.max(i, 0), this.nx - 1), Math.min(Math.max(k, 0), this.nz - 1)];
  }

  free([i, k]: Cell): boolean {
    return i >= 0 && i < this.nx && k >= 0 && k < this.nz && !this.blocked[i * this.nz + k];
  }

  /** The free cell closest to (x, z), searching outward ring by ring (ties: lowest i, then k). */
  nearestFree(x: number, z: number): Cell | null {
    const [ci, ck] = this.cell(x, z);
    if (this.free([ci, ck])) return [ci, ck];
    const maxR = Math.max(this.nx, this.nz);
    for (let rad = 1; rad <= maxR; rad++) {
      let best: Cell | null = null;
      let bestD = Infinity;
      for (let i = ci - rad; i <= ci + rad; i++) {
        for (let k = ck - rad; k <= ck + rad; k++) {
          if (Math.max(Math.abs(i - ci), Math.abs(k - ck)) !== rad || !this.free([i, k])) continue;
          const [px, pz] = this.center([i, k]);
          const d = Math.hypot(px - x, pz - z);
          if (d < bestD - EPS) {
            best = [i, k];
            bestD = d;
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  private *neighbours([i, k]: Cell): Generator<[Cell, number]> {
    for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const n: Cell = [i + di, k + dk];
      if (this.free(n)) yield [n, 1];
    }
    for (const [di, dk] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      const n: Cell = [i + di, k + dk];
      if (this.free(n) && this.free([i + di, k]) && this.free([i, k + dk])) yield [n, Math.SQRT2];
    }
  }

  /** Shortest 8-connected path between two free cells, or null. */
  astar(start: Cell, goal: Cell): Cell[] | null {
    if (!this.free(start) || !this.free(goal)) return null;
    const key = (c: Cell) => c[0] * this.nz + c[1];
    const h = (c: Cell) => {
      const dx = Math.abs(c[0] - goal[0]);
      const dz = Math.abs(c[1] - goal[1]);
      return dx + dz + (Math.SQRT2 - 2) * Math.min(dx, dz);
    };
    const g = new Map<number, number>([[key(start), 0]]);
    const came = new Map<number, Cell>();
    const closed = new Set<number>();
    // Small grids (≤ a few thousand cells): a sorted array is fast enough and keeps ties deterministic.
    const open: { f: number; g: number; c: Cell }[] = [{ f: h(start), g: 0, c: start }];
    while (open.length) {
      open.sort((a, b) => a.f - b.f || a.g - b.g || a.c[0] - b.c[0] || a.c[1] - b.c[1]);
      const cur = open.shift()!;
      const ck = key(cur.c);
      if (closed.has(ck)) continue;
      if (cur.c[0] === goal[0] && cur.c[1] === goal[1]) {
        const path: Cell[] = [cur.c];
        let c = cur.c;
        while (came.has(key(c))) {
          c = came.get(key(c))!;
          path.push(c);
        }
        return path.reverse();
      }
      closed.add(ck);
      for (const [n, cost] of this.neighbours(cur.c)) {
        const ng = cur.g + cost;
        if (ng < (g.get(key(n)) ?? Infinity) - EPS) {
          g.set(key(n), ng);
          came.set(key(n), cur.c);
          open.push({ f: ng + h(n), g: ng, c: n });
        }
      }
    }
    return null;
  }

  /** True when a disc walking straight from a to b stays on free cells (sampled every quarter cell). */
  clear(a: Point, b: Point): boolean {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(len / (this.spec.grid / 4)));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const x = a[0] + (b[0] - a[0]) * t;
      const z = a[1] + (b[1] - a[1]) * t;
      const c = this.cell(x, z);
      if (!this.free(c)) return false;
    }
    return true;
  }

  /**
   * Waypoints from (x, z) to the free spot nearest the goal; the last point is the snapped goal.
   * Returns [] when the goal cannot be reached.
   */
  route(from: Point, to: Point): Point[] {
    const start = this.nearestFree(from[0], from[1]);
    const goal = this.nearestFree(to[0], to[1]);
    if (!start || !goal) return [];
    const cells = this.astar(start, goal);
    if (!cells) return [];
    const pts = cells.map((c) => this.center(c));
    // Keep the exact goal when it is itself walkable, for precise taps.
    const goalCell = this.cell(to[0], to[1]);
    if (this.free(goalCell) && goalCell[0] === goal[0] && goalCell[1] === goal[1]) pts[pts.length - 1] = to;
    // String pulling: from each kept point, jump to the farthest point still in straight sight.
    const out: Point[] = [];
    let anchor: Point = this.free(this.cell(from[0], from[1])) ? from : pts[0];
    let i = 0;
    while (i < pts.length - 1) {
      let j = pts.length - 1;
      while (j > i + 1 && !this.clear(anchor, pts[j])) j--;
      out.push(pts[j]);
      anchor = pts[j];
      i = j;
    }
    if (out.length === 0) out.push(pts[pts.length - 1]);
    return out;
  }
}

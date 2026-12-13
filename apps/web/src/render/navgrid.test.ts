import { describe, expect, it } from "vitest";
import { NavGrid, footprintRect, type Cell, type Rect } from "./navgrid";

const room = (rects: Rect[] = []) => new NavGrid({ width: 6, depth: 6, grid: 0.25, agentRadius: 0.2, rects });

function pathOk(g: NavGrid, path: Cell[]) {
  for (let n = 1; n < path.length; n++) {
    const [a, b] = [path[n - 1], path[n]];
    const di = b[0] - a[0];
    const dk = b[1] - a[1];
    expect(Math.max(Math.abs(di), Math.abs(dk))).toBe(1);
    expect(g.free(b)).toBe(true);
    if (di && dk) expect(g.free([a[0] + di, a[1]]) && g.free([a[0], a[1] + dk])).toBe(true);
  }
}

describe("navgrid (same rules as the server's tla_behavior.scene)", () => {
  it("blocks walls and furniture by the character's radius", () => {
    const g = room([footprintRect(0, 0, [1, 1], 0)]);
    expect(g.free(g.cell(0, 0))).toBe(false);
    expect(g.free(g.cell(0.6, 0))).toBe(false); // within 0.2 m of the box edge at 0.5
    expect(g.free(g.cell(0.8, 0))).toBe(true);
    expect(g.free(g.cell(2.9, 0))).toBe(false); // too close to the wall
  });

  it("rotates footprints in 90° steps", () => {
    const r = footprintRect(0, 0, [2, 0.6], 90);
    expect(r.hx).toBeCloseTo(0.3);
    expect(r.hz).toBeCloseTo(1);
  });

  it("finds valid 8-connected paths without corner cutting, and none through a sealed wall", () => {
    const g = room([footprintRect(0, 0, [4, 0.5], 0)]);
    const p = g.astar(g.cell(0, 2), g.cell(0, -2))!;
    expect(p).toBeTruthy();
    pathOk(g, p);
    const sealed = room([footprintRect(0, 0, [6, 0.5], 0)]);
    expect(sealed.astar(sealed.cell(0, 2), sealed.cell(0, -2))).toBeNull();
    expect(sealed.route([0, 2], [0, -2])).toEqual([]);
  });

  it("smooths routes and keeps a precise walkable goal", () => {
    const g = room();
    expect(g.route([0, 2], [1.3, -1.7])).toEqual([[1.3, -1.7]]); // open floor: one straight walk
    const blocked = room([footprintRect(0, 0, [3, 1], 0)]);
    const r = blocked.route([0, 2], [0, -2]);
    expect(r.length).toBeGreaterThan(1);
    expect(r[r.length - 1]).toEqual([0, -2]);
    for (let i = 1; i < r.length; i++) expect(blocked.clear(r[i - 1], r[i])).toBe(true);
  });

  it("is deterministic", () => {
    const g = room([footprintRect(-1, 0.5, [1.2, 0.8], 0), footprintRect(1, -0.5, [0.8, 1.6], 90)]);
    expect(g.route([2, 2], [-2, -2])).toEqual(g.route([2, 2], [-2, -2]));
    expect(g.nearestFree(-1, 0.5)).toEqual(g.nearestFree(-1, 0.5));
  });
});

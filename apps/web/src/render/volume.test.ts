import { describe, expect, it } from "vitest";
import { boundaryMask, distanceField, shadeVolume } from "./volume";

/** A w x h RGBA image: a filled disc of `fill` with a dark outline ring, transparent outside. */
function disc(w: number, h: number, fill: [number, number, number]): Uint8ClampedArray {
  const d = new Uint8ClampedArray(w * h * 4);
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) / 2 - 2;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      const dist = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (dist > r) continue;
      const edge = dist > r - 3;
      const c = edge ? [138, 90, 94] : fill;
      d[p] = c[0];
      d[p + 1] = c[1];
      d[p + 2] = c[2];
      d[p + 3] = 255;
    }
  return d;
}

const px = (d: Uint8ClampedArray, w: number, x: number, y: number) => {
  const p = (y * w + x) * 4;
  return [d[p], d[p + 1], d[p + 2], d[p + 3]];
};
const lum = (c: number[]) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];

describe("volume shading for painted cut-outs", () => {
  it("finds part edges: transparent pixels and outline strokes", () => {
    const d = disc(40, 40, [255, 200, 220]);
    const m = boundaryMask(d, 40, 40);
    expect(m[0]).toBe(1); // corner: transparent
    expect(m[20 * 40 + 20]).toBe(0); // centre: paint
    expect(m[20 * 40 + 3]).toBe(1); // the outline ring
  });

  it("measures distance in from the edges", () => {
    const d = disc(40, 40, [255, 200, 220]);
    const f = distanceField(boundaryMask(d, 40, 40), 40, 40, 100);
    expect(f[20 * 40 + 20]).toBeGreaterThan(f[20 * 40 + 8]);
    expect(f[20 * 40 + 8]).toBeGreaterThan(0);
    expect(f[0]).toBe(0);
  });

  it("lights a round part from the upper left: the lower right falls into a cel shadow", () => {
    const w = 64;
    const d = disc(w, w, [255, 210, 225]);
    const before = Uint8ClampedArray.from(d);
    shadeVolume(d, w, w, { radius: 12 });
    const upperLeft = lum(px(d, w, 18, 18));
    const lowerRight = lum(px(d, w, 45, 45));
    expect(upperLeft).toBeGreaterThan(lowerRight + 15);
    // Outlines and transparent pixels stay exactly as painted.
    expect(px(d, w, 0, 0)).toEqual(px(before, w, 0, 0));
    expect(px(d, w, 32, 3)).toEqual(px(before, w, 32, 3));
    // Alpha never changes.
    for (let i = 3; i < d.length; i += 4) expect(d[i]).toBe(before[i]);
  });
});

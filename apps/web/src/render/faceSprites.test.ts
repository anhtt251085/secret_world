// @vitest-environment node
import { describe, expect, it } from "vitest";
import { changedBox, cutSprite, faceLayout, sideMeans, silhouette, tintField, type Pixels } from "./faceSprites";

const W = 128;
function canvas(fill = [220, 220, 222]): Pixels {
  const data = new Uint8ClampedArray(W * W * 4);
  for (let i = 0; i < W * W; i++) data.set([...fill, 255], i * 4);
  return { width: W, height: W, data };
}
function rect(p: Pixels, x0: number, y0: number, x1: number, y1: number, rgb: number[]) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) p.data.set([...rgb, 255], (y * W + x) * 4);
}
/** A blob character: body 32..96 x 16..120, eyes and mouth in the upper part. */
function character(eyes: number[] = [40, 30, 30], mouthW = 8): Pixels {
  const p = canvas();
  rect(p, 32, 16, 96, 120, [240, 160, 70]);
  rect(p, 48, 40, 56, 48, eyes);
  rect(p, 72, 40, 80, 48, eyes);
  rect(p, 64 - mouthW / 2, 56, 64 + mouthW / 2, 60, [120, 40, 40]);
  return p;
}

describe("faceSprites", () => {
  it("finds the silhouette against a plain background", () => {
    const s = silhouette(character())!;
    expect(s.u0).toBeCloseTo(32 / W, 1);
    expect(s.v1).toBeCloseTo(120 / W, 1);
  });

  it("locates the face from the differences only", () => {
    const neutral = character();
    const blink = character([240, 160, 70]); // eyes gone
    const talk = character(undefined, 16); // wider mouth
    expect(changedBox(neutral, neutral)).toBeNull();
    const layout = faceLayout(neutral, [blink, talk])!;
    expect(layout.source).toBe("diff");
    const { u0, v0, u1, v1 } = layout.face;
    expect(u0 * W).toBeLessThanOrEqual(48);
    expect(u1 * W).toBeGreaterThanOrEqual(80);
    expect(v0 * W).toBeLessThanOrEqual(40);
    expect(v1 * W).toBeGreaterThanOrEqual(60);
    expect(v1 * W).toBeLessThan(80); // the body below the face is not included
  });

  it("falls back to the head heuristic when the editor redrew everything", () => {
    const neutral = character();
    const shifted = canvas([200, 200, 255]);
    rect(shifted, 30, 14, 94, 118, [250, 120, 90]);
    const layout = faceLayout(neutral, [shifted])!;
    expect(layout.source).toBe("heuristic");
    expect(layout.face.v1).toBeLessThan(layout.silhouette.v1);
  });

  it("cuts sprites with an opaque centre and a soft edge", () => {
    const s = cutSprite(character(), { u0: 0.25, v0: 0.25, u1: 0.75, v1: 0.5 });
    expect([s.width, s.height]).toEqual([64, 32]);
    const alpha = (x: number, y: number) => s.data[(y * s.width + x) * 4 + 3];
    expect(alpha(32, 16)).toBe(255);
    expect(alpha(0, 0)).toBe(0);
  });

  it("matches each side of a sprite to the body's colour and removes a vertical gradient", () => {
    const p = canvas();
    // Lit from above: every channel darker towards the bottom.
    for (let y = 0; y < W; y++) rect(p, 0, y, W, y + 1, [200, 140, 70].map((c) => c * (1 - (0.6 * y) / W)));
    const box = { u0: 0, v0: 0, u1: 1, v1: 1 };
    const from = sideMeans(p, box);
    expect(from.top[0]).toBeGreaterThan(from.bottom[0] + 90);
    const target: [number, number, number] = [180, 120, 60];
    const out = tintField(p, from, { left: target, right: target, top: target, bottom: target });
    const after = sideMeans(out, box);
    expect(Math.abs(after.top[0] - after.bottom[0])).toBeLessThan(20);
    expect(Math.abs(after.left[1] - 120)).toBeLessThan(15);
  });
});

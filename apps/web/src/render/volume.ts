/**
 * Volume for painted cut-outs: makes flat card art read as soft 3D toys, anime cel style.
 *
 * Every part of a painted card is closed by its dark outline. We treat each part as a soft pillow: its height
 * rises from the outline (and the card's transparent edge) toward its middle, like a rounded bevel. From that
 * height we get a surface normal per pixel and light it once, from the upper left and a little in front:
 *  - a cel-shaded shadow band on the far side of every rounded part (two tones, soft edge, lilac tint),
 *  - a small glossy highlight near the lit edge,
 *  - and a little ambient occlusion low on the whole object, where it meets the floor.
 * Cards always face the camera, so light baked into the texture stays right from every view.
 *
 * Pure pixel maths on an RGBA buffer, so it is testable without a browser canvas.
 */

export interface VolumeOptions {
  /** Bevel radius in pixels: how far in from an outline the part keeps rounding. */
  radius?: number;
  /** 0..1: how dark the cel shadow band is. */
  shadow?: number;
  /** 0..1: how bright the gloss highlight is. */
  gloss?: number;
  /** Shadow tint (multiplied in), r g b 0..1. A lilac reads warmer and cuter than grey. */
  tint?: [number, number, number];
}

const OUTLINE_RGB = [138, 90, 94];
const LIGHT = normalize([-0.5, -0.62, 0.6]); // image space: x right, y down, z toward the viewer
const HALF = normalize([LIGHT[0], LIGHT[1], LIGHT[2] + 1]);

function normalize(v: number[]): [number, number, number] {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** True where a part ends: transparent pixels and the dark outline strokes. */
export function boundaryMask(data: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const m = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < m.length; i++, p += 4) {
    if (data[p + 3] < 128) {
      m[i] = 1;
      continue;
    }
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const dOutline = Math.abs(r - OUTLINE_RGB[0]) + Math.abs(g - OUTLINE_RGB[1]) + Math.abs(b - OUTLINE_RGB[2]);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (dOutline < 70 || lum < 60) m[i] = 1;
  }
  return m;
}

/** Chamfer (3-4) distance to the nearest boundary pixel, in pixels, capped at `cap`. */
export function distanceField(mask: Uint8Array, w: number, h: number, cap: number): Float32Array {
  const INF = 1e6;
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = mask[i] ? 0 : INF;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!d[i]) continue;
      d[i] = Math.min(d[i], at(x - 1, y) + 3, at(x, y - 1) + 3, at(x - 1, y - 1) + 4, at(x + 1, y - 1) + 4);
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (!d[i]) continue;
      d[i] = Math.min(d[i], at(x + 1, y) + 3, at(x, y + 1) + 3, at(x + 1, y + 1) + 4, at(x - 1, y + 1) + 4);
    }
  for (let i = 0; i < d.length; i++) d[i] = Math.min(cap, d[i] / 3);
  return d;
}

/** Shade an RGBA buffer in place (see the module notes). Returns the buffer. */
export function shadeVolume(data: Uint8ClampedArray, w: number, h: number, opts: VolumeOptions = {}): Uint8ClampedArray {
  const R = opts.radius ?? Math.max(6, Math.min(34, Math.min(w, h) * 0.085));
  const shadow = opts.shadow ?? 0.68;
  const gloss = opts.gloss ?? 0.5;
  const tint = opts.tint ?? [0.78, 0.7, 0.9];
  const mask = boundaryMask(data, w, h);
  const dist = distanceField(mask, w, h, R);
  // Pillow height: a quarter circle rising from the outline.
  const height = new Float32Array(w * h);
  for (let i = 0; i < height.length; i++) {
    const t = dist[i];
    height[i] = Math.sqrt(Math.max(0, R * R - (R - t) * (R - t)));
  }
  // Where the object is, for the floor occlusion.
  let top = h;
  let bottom = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3] > 128) {
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
  const span = Math.max(1, bottom - top);
  const flatShade = LIGHT[2];
  const H = (x: number, y: number) => height[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const p = i * 4;
      if (mask[i] || data[p + 3] < 8) continue;
      const nx = -(H(x + 1, y) - H(x - 1, y)) / 2;
      const ny = -(H(x, y + 1) - H(x, y - 1)) / 2;
      const n = normalize([nx, ny, 1]);
      const lambert = n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2];
      // Cel shadow on the far side of the rounding, measured against how a flat face is lit.
      const dark = smoothstep(flatShade - 0.05, flatShade - 0.28, lambert) * shadow;
      // A soft light rim on the lit side, and a small hard-ish gloss spot.
      const lift = smoothstep(flatShade + 0.04, flatShade + 0.22, lambert) * 0.12;
      const spec = n[0] * HALF[0] + n[1] * HALF[1] + n[2] * HALF[2];
      const shine = smoothstep(0.955, 0.985, spec) * gloss * (dist[i] < R * 0.9 ? 1 : 0);
      // Floor occlusion: the lowest fifth of the object darkens a little toward the ground.
      const v = (y - top) / span;
      const ao = smoothstep(0.78, 1, v) * 0.16;
      for (let c = 0; c < 3; c++) {
        let col = data[p + c] / 255;
        col = col * (1 - dark + dark * tint[c]);
        col = col * (1 - ao * (c === 2 ? 0.6 : 1));
        col = col + (1 - col) * (lift + shine);
        data[p + c] = Math.round(Math.min(1, col) * 255);
      }
    }
  return data;
}

/** Shade a canvas in place (browser only; a no-op without a 2D context). */
export function shadeCanvas(canvas: HTMLCanvasElement, opts?: VolumeOptions): HTMLCanvasElement {
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) return canvas;
  const img = g.getImageData(0, 0, canvas.width, canvas.height);
  shadeVolume(img.data, canvas.width, canvas.height, opts);
  g.putImageData(img, 0, 0);
  return canvas;
}

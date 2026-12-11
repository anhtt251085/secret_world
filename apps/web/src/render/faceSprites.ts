/**
 * Turn the Factory's expression images into face sprites, automatically.
 *
 * The pipeline returns the neutral concept plus the same picture redrawn with other faces
 * (joy, sad, blink, talk, …). Only the face changes, so the pixels that differ from the
 * neutral image locate the face. Every sprite is then cut with the same box, so switching
 * expressions never moves the face. Pure functions on RGBA pixel data: unit-testable.
 */

export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray; // RGBA
}

/** Normalised image rectangle: 0..1, v grows downwards. */
export interface Box {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

export interface FaceLayout {
  /** Where the character is in the concept image (non-background pixels). */
  silhouette: Box;
  /** The face box shared by every sprite. */
  face: Box;
  /** "diff" when found from the differences, "heuristic" when the images disagreed everywhere. */
  source: "diff" | "heuristic";
}

const px = (p: Pixels, x: number, y: number) => (y * p.width + x) * 4;

/** Background = the average corner colour; the silhouette is everything clearly different from it. */
export function silhouette(p: Pixels, threshold = 28): Box | null {
  const corners = [px(p, 0, 0), px(p, p.width - 1, 0), px(p, 0, p.height - 1), px(p, p.width - 1, p.height - 1)];
  const bg = [0, 1, 2].map((c) => corners.reduce((s, i) => s + p.data[i + c], 0) / 4);
  let x0 = p.width, y0 = p.height, x1 = -1, y1 = -1;
  const step = Math.max(1, Math.floor(Math.min(p.width, p.height) / 256));
  for (let y = 0; y < p.height; y += step)
    for (let x = 0; x < p.width; x += step) {
      const i = px(p, x, y);
      const d = Math.max(Math.abs(p.data[i] - bg[0]), Math.abs(p.data[i + 1] - bg[1]), Math.abs(p.data[i + 2] - bg[2]));
      if (d > threshold) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  if (x1 < 0) return null;
  return { u0: x0 / p.width, v0: y0 / p.height, u1: (x1 + 1) / p.width, v1: (y1 + 1) / p.height };
}

/** Box of the cells that changed between two same-size images (null when nothing changed). */
export function changedBox(a: Pixels, b: Pixels, opts: { cell?: number; pixel?: number; share?: number } = {}): Box | null {
  if (a.width !== b.width || a.height !== b.height) throw new Error("images differ in size");
  const cell = opts.cell ?? Math.max(4, Math.round(a.width / 64));
  const pixelT = opts.pixel ?? 40;
  const shareT = opts.share ?? 0.2;
  let cx0 = Infinity, cy0 = Infinity, cx1 = -1, cy1 = -1;
  for (let cy = 0; cy * cell < a.height; cy++)
    for (let cx = 0; cx * cell < a.width; cx++) {
      let changed = 0, n = 0;
      for (let y = cy * cell; y < Math.min(a.height, (cy + 1) * cell); y++)
        for (let x = cx * cell; x < Math.min(a.width, (cx + 1) * cell); x++) {
          const i = px(a, x, y);
          const d = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]));
          if (d > pixelT) changed++;
          n++;
        }
      if (changed / n > shareT) {
        cx0 = Math.min(cx0, cx);
        cy0 = Math.min(cy0, cy);
        cx1 = Math.max(cx1, cx);
        cy1 = Math.max(cy1, cy);
      }
    }
  if (cx1 < 0) return null;
  return {
    u0: (cx0 * cell) / a.width,
    v0: (cy0 * cell) / a.height,
    u1: Math.min(1, ((cx1 + 1) * cell) / a.width),
    v1: Math.min(1, ((cy1 + 1) * cell) / a.height),
  };
}

const union = (a: Box, b: Box): Box => ({ u0: Math.min(a.u0, b.u0), v0: Math.min(a.v0, b.v0), u1: Math.max(a.u1, b.u1), v1: Math.max(a.v1, b.v1) });
const area = (b: Box) => Math.max(0, b.u1 - b.u0) * Math.max(0, b.v1 - b.v0);
const clamp01 = (b: Box): Box => ({ u0: Math.max(0, b.u0), v0: Math.max(0, b.v0), u1: Math.min(1, b.u1), v1: Math.min(1, b.v1) });

/** Where the face of a front-view chubby character usually is, relative to its silhouette. */
export function heuristicFace(s: Box): Box {
  const w = s.u1 - s.u0, h = s.v1 - s.v0;
  return { u0: s.u0 + 0.22 * w, v0: s.v0 + 0.14 * h, u1: s.u1 - 0.22 * w, v1: s.v0 + 0.44 * h };
}

/**
 * Find the shared face box. Differences outside the head (the top 60% of the silhouette) are
 * ignored. If an image differs almost everywhere (the editor re-rendered the whole picture),
 * the heuristic box is used instead.
 */
export function faceLayout(neutral: Pixels, variants: Pixels[], pad = 0.08): FaceLayout | null {
  const s = silhouette(neutral);
  if (!s) return null;
  const head: Box = { ...s, v1: s.v0 + 0.6 * (s.v1 - s.v0) };
  let box: Box | null = null;
  for (const v of variants) {
    const c = changedBox(neutral, v);
    if (!c) continue;
    const clipped = clamp01({ u0: Math.max(c.u0, head.u0), v0: Math.max(c.v0, head.v0), u1: Math.min(c.u1, head.u1), v1: Math.min(c.v1, head.v1) });
    if (area(clipped) <= 0) continue;
    box = box ? union(box, clipped) : clipped;
  }
  if (!box || area(box) > 0.6 * area(head)) return { silhouette: s, face: heuristicFace(s), source: "heuristic" };
  const w = box.u1 - box.u0, h = box.v1 - box.v0;
  return { silhouette: s, face: clamp01({ u0: box.u0 - pad * w, v0: box.v0 - pad * h, u1: box.u1 + pad * w, v1: box.v1 + pad * h }), source: "diff" };
}

/** Cut a box out of an image with a soft (feathered) elliptical-rect edge in the alpha channel. */
export function cutSprite(p: Pixels, box: Box, feather = 0.18): Pixels {
  const x0 = Math.floor(box.u0 * p.width), y0 = Math.floor(box.v0 * p.height);
  const w = Math.max(1, Math.ceil(box.u1 * p.width) - x0), h = Math.max(1, Math.ceil(box.v1 * p.height) - y0);
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const si = px(p, x0 + x, y0 + y), di = (y * w + x) * 4;
      out[di] = p.data[si];
      out[di + 1] = p.data[si + 1];
      out[di + 2] = p.data[si + 2];
      // Distance to the edge in units of the feather width, using a superellipse for soft corners.
      const nx = Math.abs((x + 0.5) / w - 0.5) * 2, ny = Math.abs((y + 0.5) / h - 0.5) * 2;
      const r = Math.pow(Math.pow(nx, 4) + Math.pow(ny, 4), 0.25);
      const a = Math.min(1, Math.max(0, (1 - r) / feather));
      out[di + 3] = Math.round(a * a * (3 - 2 * a) * (p.data[si + 3] ?? 255));
    }
  return { width: w, height: h, data: out };
}

export type RGB = [number, number, number];
export interface Sides {
  left: RGB;
  right: RGB;
  top: RGB;
  bottom: RGB;
}

/** Mean colour of each edge strip of a box (the skin around the face on each side). */
export function sideMeans(p: Pixels, box: Box, ring = 0.1): Sides {
  const x0 = Math.floor(box.u0 * p.width), x1 = Math.ceil(box.u1 * p.width);
  const y0 = Math.floor(box.v0 * p.height), y1 = Math.ceil(box.v1 * p.height);
  const rx = Math.max(1, Math.round((x1 - x0) * ring)), ry = Math.max(1, Math.round((y1 - y0) * ring));
  const mean = (ax: number, bx: number, ay: number, by: number): RGB => {
    const s = [0, 0, 0];
    let n = 0;
    for (let y = ay; y < by; y++)
      for (let x = ax; x < bx; x++) {
        const i = px(p, x, y);
        s[0] += p.data[i];
        s[1] += p.data[i + 1];
        s[2] += p.data[i + 2];
        n++;
      }
    return [s[0] / n, s[1] / n, s[2] / n];
  };
  return {
    left: mean(x0, x0 + rx, y0, y1),
    right: mean(x1 - rx, x1, y0, y1),
    top: mean(x0, x1, y0, y0 + ry),
    bottom: mean(x0, x1, y1 - ry, y1),
  };
}

/**
 * Tint with a smooth gain field: each side's colour in the concept maps to the body's colour on
 * that side, blended across the sprite. This also removes the concept's lighting gradient
 * (bright forehead, shaded chin), since the decal is lit again by the scene.
 */
export function tintField(p: Pixels, from: Sides, to: Sides): Pixels {
  // One colour gain for the whole sprite (hue and saturation), times a brightness-only field
  // that removes the concept's lighting gradient. The field is separable, so a purely vertical
  // gradient (light from above) is removed exactly, and it never shifts hue.
  const lum = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const mean = (cs: RGB[]) => [0, 1, 2].map((c) => cs.reduce((sum, x) => sum + x[c], 0) / cs.length) as RGB;
  const fromAll = mean([from.left, from.right, from.top, from.bottom]);
  const toAll = mean([to.left, to.right, to.top, to.bottom]);
  const gc = fromAll.map((f, c) => Math.min(2.5, Math.max(0.4, toAll[c] / Math.max(1, f))));
  const base = lum(toAll) / Math.max(1, lum(fromAll));
  const r = (side: keyof Sides) => lum(to[side]) / Math.max(1, lum(from[side])) / base;
  const [sl, sr, st, sb] = [r("left"), r("right"), r("top"), r("bottom")];
  const out = new Uint8ClampedArray(p.data);
  for (let y = 0; y < p.height; y++) {
    const v = p.height > 1 ? y / (p.height - 1) : 0.5;
    const fy = st + (sb - st) * v;
    for (let x = 0; x < p.width; x++) {
      const u = p.width > 1 ? x / (p.width - 1) : 0.5;
      const field = Math.min(1.6, Math.max(0.6, (sl + (sr - sl) * u) * fy));
      const i = px(p, x, y);
      for (let c = 0; c < 3; c++) out[i + c] = p.data[i + c] * gc[c] * field;
    }
  }
  return { width: p.width, height: p.height, data: out };
}

/**
 * Procedural animal characters (cat, dog, bunny, bear) in a goofy cartoon style: big googly
 * 3D eyes that follow you and dart about, heavy lids and thick brows that act, toothy grins,
 * bold colours, and the catalog's clothes (tee, hoodie, skirt, straw hat, glasses, sneakers)
 * worn on the animal. Built from simple shapes, so it is ours (no third-party licence), light,
 * and easy to customise.
 *
 * Expressiveness comes from:
 * - eyes: pupils aim at the camera with random darts, lids set the attitude (wide, squint,
 *   unimpressed half-lid, blink), brows tilt and lift, X-eyes when made dizzy;
 * - mouth: a canvas face (grin with teeth, O, frown, flat, smirk with a fang) that talks;
 * - body language: ears and tail react to mood (perk, droop, fast wag, slow sway);
 * - motion: wave, nod, head shake, think, laugh, hop, walk cycle, breathing, dizzy wobble.
 *
 * It implements the same `Avatar` interface as the VRM avatar, so the room, effects and
 * speech bubble work unchanged.
 */
import * as THREE from "three";
import type { Avatar, GesturePlayback } from "./avatar";
import { GESTURE_SECONDS, hopCurve } from "./avatar";

export type Species = "cat" | "dog" | "bunny" | "bear";
export type Pattern = "solid" | "socks" | "eye_patch" | "stripes";
export type FaceExpression = "neutral" | "joy" | "surprise" | "sadness" | "curious" | "calm";

export const SPECIES: Species[] = ["cat", "dog", "bunny", "bear"];
export const PATTERNS: Pattern[] = ["solid", "stripes", "socks", "eye_patch"];

export const FAMILY_SPECIES: Record<string, Species> = {
  pet_cat_v1: "cat",
  pet_dog_v1: "dog",
  pet_bunny_v1: "bunny",
  pet_bear_v1: "bear",
};
export const SPECIES_FAMILY: Record<Species, string> = {
  cat: "pet_cat_v1",
  dog: "pet_dog_v1",
  bunny: "pet_bunny_v1",
  bear: "pet_bear_v1",
};

/** Ear shapes. "default" is each species' own shape; the others come from assembled looks. */
export type EarStyle = "default" | "fold" | "long" | "lop" | "small" | "perk";
export type EyeStyle = "round" | "sparkle" | "sleepy" | "star";
export type TuftStyle = "none" | "curl" | "spiky" | "fringe";
/** "grin" is the goofy toothy default; the others come from assembled looks. */
export type MouthStyle = "grin" | "smile" | "w" | "fang" | "tiny";
export type CheekStyle = "none" | "blush" | "freckle";
export type NoseStyle = "default" | "button" | "triangle";
/** "default" is the species' own tail; curl and plume come from assembled looks. */
export type TailStyle = "default" | "curl" | "plume";
export type BodyShape = "default" | "round" | "slim";
export type HeadShape = "default" | "round" | "bean";
export const HEAD_SHAPES: HeadShape[] = ["default", "round", "bean"];
/** Shape sliders from CharacterDNA, each within [-1, 1] (the part library narrows the range). */
export interface LookMorphs {
  head_width?: number;
  cheek_roundness?: number;
  eye_size?: number;
  body_height?: number;
}
export const NOSE_STYLES: NoseStyle[] = ["default", "button", "triangle"];
export const TAIL_STYLES: TailStyle[] = ["default", "curl", "plume"];
export const BODY_SHAPES: BodyShape[] = ["default", "round", "slim"];
export const MOUTH_STYLES: MouthStyle[] = ["grin", "smile", "w", "fang", "tiny"];
export const CHEEK_STYLES: CheekStyle[] = ["none", "blush", "freckle"];
export const EAR_STYLES: EarStyle[] = ["default", "fold", "long", "lop", "small", "perk"];
export const EYE_STYLES: EyeStyle[] = ["round", "sparkle", "sleepy", "star"];
export const TUFT_STYLES: TuftStyle[] = ["none", "curl", "spiky", "fringe"];

export interface AnimalLook {
  species: Species;
  fur?: string;
  accent?: string;
  pattern?: Pattern;
  ears?: EarStyle;
  eyes?: EyeStyle;
  tuft?: TuftStyle;
  /** Iris colour. */
  eyeColor?: string;
  mouth?: MouthStyle;
  cheeks?: CheekStyle;
  cheekColor?: string;
  nose?: NoseStyle;
  noseColor?: string;
  tail?: TailStyle;
  body?: BodyShape;
  head?: HeadShape;
  morphs?: LookMorphs;
}

/** Skull proportions per head shape (x wide, y tall, z deep). */
const HEAD_SHAPE: Record<HeadShape, [number, number, number]> = {
  default: [1.1, 0.95, 0.95],
  round: [1.03, 1.0, 0.98],
  bean: [1.25, 0.85, 0.92],
};

/** Torso proportions per body shape: torso and tummy scale, tummy depth, shoulder and hip spacing. */
const BODY_SHAPE: Record<
  BodyShape,
  { torso: [number, number, number]; tummy: [number, number, number]; tummyZ: number; armX: number; legX: number }
> = {
  default: { torso: [1, 1.05, 0.9], tummy: [1, 1.1, 0.5], tummyZ: 0.12, armX: 0.17, legX: 0.09 },
  round: { torso: [1.16, 1.0, 1.02], tummy: [1.18, 1.05, 0.55], tummyZ: 0.135, armX: 0.2, legX: 0.1 },
  slim: { torso: [0.8, 1.14, 0.8], tummy: [0.74, 1.08, 0.4], tummyZ: 0.118, armX: 0.138, legX: 0.07 },
};

/** Ears that hang and swing (instead of standing up and tilting). */
export function floppyEars(look: Pick<AnimalLook, "species" | "ears">): boolean {
  const ears = look.ears ?? "default";
  return ears === "lop" || (look.species === "dog" && ears === "default");
}

/** Default palette per species, and bold fur swatches for onboarding. */
export const SPECIES_STYLE: Record<
  Species,
  { fur: string; accent: string; nose: string; swatches: string[] }
> = {
  cat: { fur: "#ff8a2b", accent: "#fff1de", nose: "#ff5d8f", swatches: ["#ff8a2b", "#8e6cf0", "#2bc4b4", "#3a3540", "#ff6fae"] },
  dog: { fur: "#e9a64f", accent: "#fff3e0", nose: "#2d2326", swatches: ["#e9a64f", "#3d7bff", "#ffd23f", "#ff5a5f", "#f5efe6"] },
  bunny: { fur: "#b79cff", accent: "#fff0f6", nose: "#ff5d8f", swatches: ["#b79cff", "#ff8fc8", "#7fd3ff", "#b8f04a", "#f7f2ee"] },
  bear: { fur: "#a8693f", accent: "#f6dcb8", nose: "#2d2326", swatches: ["#a8693f", "#3a3a48", "#ff9f43", "#56c271", "#f4ead9"] },
};

const EMOTION_TO_FACE: Record<string, FaceExpression> = {
  neutral: "neutral",
  joy: "joy",
  surprise: "surprise",
  sadness: "sadness",
  curious: "curious",
  calm: "calm",
};

/** Ear and tail behaviour per expression: ear lift (+up / -droop), tail wag speed and size. */
export const MOOD_BODY: Record<FaceExpression, { ears: number; wagSpeed: number; wagSize: number }> = {
  neutral: { ears: 0, wagSpeed: 2.2, wagSize: 0.25 },
  joy: { ears: 0.15, wagSpeed: 9, wagSize: 0.6 },
  surprise: { ears: 0.3, wagSpeed: 0.5, wagSize: 0.05 },
  sadness: { ears: -0.55, wagSpeed: 0.8, wagSize: 0.08 },
  curious: { ears: 0.1, wagSpeed: 3.5, wagSize: 0.3 },
  calm: { ears: -0.1, wagSpeed: 1.2, wagSize: 0.15 },
};

/**
 * Eye acting per expression. Lid angle: -1.4 wide open … 0 half-lidded … π/2 shut.
 * Brow tilt: + inner ends down (cross / unimpressed), - inner ends up (worried).
 * Brow lift in metres. Pupil size as a fraction of the eyeball radius.
 * `[left, right]` pairs allow lopsided looks.
 */
export const EYE_ACTING: Record<
  FaceExpression,
  { lid: [number, number]; tilt: [number, number]; lift: [number, number]; pupil: number }
> = {
  neutral: { lid: [-1.0, -1.0], tilt: [0.05, 0.05], lift: [0, 0], pupil: 0.46 },
  joy: { lid: [-1.35, -1.35], tilt: [-0.2, -0.2], lift: [0.02, 0.02], pupil: 0.52 },
  surprise: { lid: [-1.5, -1.5], tilt: [-0.05, -0.05], lift: [0.045, 0.045], pupil: 0.3 },
  sadness: { lid: [-0.25, -0.25], tilt: [-0.45, -0.45], lift: [0.012, 0.012], pupil: 0.5 },
  curious: { lid: [-1.4, -0.15], tilt: [-0.15, 0.3], lift: [0.04, -0.012], pupil: 0.44 },
  calm: { lid: [0.25, 0.3], tilt: [0.28, 0.28], lift: [-0.012, -0.012], pupil: 0.42 },
};

/** Catalog wearables this avatar knows how to draw (others are ignored). */
export const WEARABLE_SKUS = [
  "tee_white",
  "hoodie_mint",
  "skirt_pleated",
  "hat_straw",
  "glasses_round",
  "sneakers_canvas",
] as const;

// ---------------------------------------------------------------------------------------------
// Face (canvas): mouth and markings. The eyes are 3D.

const FACE_W = 256;
const FACE_H = 192;
const INK = "#2a1d22";
const MOUTH = "#6b1f33";
const TONGUE = "#ff6f8a";

export interface FaceState {
  expression: FaceExpression;
  blink: boolean;
  mouthOpen: boolean;
  dizzy: boolean;
}

function teeth(ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number, h: number, n: number) {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(x0, y - 2, x1 - x0, h + 2);
  ctx.strokeStyle = "#d8cfd2";
  ctx.lineWidth = 2;
  for (let i = 1; i < n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + h);
    ctx.stroke();
  }
}

function drawFace(ctx: CanvasRenderingContext2D, look: Required<AnimalLook>, s: FaceState) {
  const cx = FACE_W / 2;
  const eyeY = 72;
  const eyeDX = 46;
  ctx.clearRect(0, 0, FACE_W, FACE_H);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Muzzle (dogs and bears have a lighter snout) and an optional eye patch.
  if (look.species === "dog" || look.species === "bear") {
    ctx.fillStyle = look.accent;
    ctx.beginPath();
    ctx.ellipse(cx, 132, 58, 40, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (look.pattern === "eye_patch") {
    ctx.fillStyle = markingColor(look.fur);
    ctx.beginPath();
    ctx.ellipse(cx + eyeDX + 4, eyeY - 2, 62, 54, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  drawCheeks(ctx, look, s, cx);

  const e = s.expression;
  const my = 128; // just under the 3D nose
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  const outline = () => {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.stroke();
  };

  if (s.dizzy) {
    // Wobbly line with the tongue lolling out.
    ctx.fillStyle = TONGUE;
    ctx.beginPath();
    ctx.ellipse(cx + 12, my + 14, 11, 14, 0.2, 0, Math.PI * 2);
    ctx.fill();
    outline();
    ctx.beginPath();
    ctx.moveTo(cx - 34, my + 4);
    for (let i = 1; i <= 8; i++) ctx.lineTo(cx - 34 + i * 8.5, my + 4 + (i % 2 ? -6 : 6));
    outline();
  } else if (s.mouthOpen || e === "surprise") {
    // Big "O" with top teeth.
    const k = look.mouth === "tiny" ? 0.6 : look.mouth === "w" || look.mouth === "smile" ? 0.8 : 1;
    const w = (s.mouthOpen ? 26 : 20) * k;
    const h = (s.mouthOpen ? 24 : 30) * k;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, my + 18, w, h, 0, 0, Math.PI * 2);
    ctx.fillStyle = MOUTH;
    ctx.fill();
    ctx.clip();
    teeth(ctx, cx - w, cx + w, my + 18 - h, 10, 4);
    ctx.fillStyle = TONGUE;
    ctx.beginPath();
    ctx.ellipse(cx, my + 18 + h, w * 0.8, h * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.ellipse(cx, my + 18, w, h, 0, 0, Math.PI * 2);
    outline();
  } else if ((e === "joy" || e === "neutral" || e === "curious") && look.mouth !== "grin") {
    drawStyledMouth(ctx, look.mouth, e, cx, my);
  } else if (e === "joy" || e === "neutral" || e === "curious") {
    // Wide toothy grin (smaller for neutral, lopsided for curious).
    const W = e === "joy" ? 58 : e === "curious" ? 38 : 46;
    const D = e === "joy" ? 66 : e === "curious" ? 34 : 42;
    const lean = e === "curious" ? -10 : 0;
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(cx - W, my + lean);
      ctx.quadraticCurveTo(cx, my + 8, cx + W, my - lean);
      ctx.quadraticCurveTo(cx + 4, my + D, cx - W, my + lean);
      ctx.closePath();
    };
    ctx.save();
    path();
    ctx.fillStyle = MOUTH;
    ctx.fill();
    ctx.clip();
    teeth(ctx, cx - W, cx + W, my - 12, 22, e === "joy" ? 6 : 5);
    ctx.fillStyle = TONGUE;
    ctx.beginPath();
    ctx.ellipse(cx + 4, my + D - 4, W * 0.5, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    path();
    outline();
    if (e === "curious") {
      // one pointy fang poking out of the closed side
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(cx - W + 4, my + lean + 2);
      ctx.lineTo(cx - W + 16, my + lean + 2);
      ctx.lineTo(cx - W + 9, my + lean + 16);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  } else if (e === "sadness") {
    // Wobbly frown with one tooth showing.
    ctx.beginPath();
    ctx.moveTo(cx - 28, my + 22);
    ctx.quadraticCurveTo(cx - 14, my + 4, cx, my + 8);
    ctx.quadraticCurveTo(cx + 14, my + 2, cx + 28, my + 22);
    outline();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(cx + 4, my + 7, 9, 9);
    ctx.lineWidth = 3;
    ctx.strokeRect(cx + 4, my + 7, 9, 9);
  } else {
    // calm: flat, unimpressed line, slightly off-centre.
    ctx.beginPath();
    ctx.moveTo(cx - 26, my + 10);
    ctx.lineTo(cx + 22, my + 7);
    outline();
  }

  if (look.species === "bunny" && !s.dizzy && (e === "calm" || e === "sadness")) {
    // goofy buck teeth
    ctx.fillStyle = "#ffffff";
    ctx.lineWidth = 3;
    for (const x of [cx - 10, cx + 1]) {
      ctx.fillRect(x, my + 10, 9, 13);
      ctx.strokeRect(x, my + 10, 9, 13);
    }
  }
  if (look.species === "cat") {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    for (const side of [-1, 1]) {
      for (const dy of [-6, 5]) {
        ctx.beginPath();
        ctx.moveTo(cx + side * 56, my - 6 + dy * 0.5);
        ctx.lineTo(cx + side * 92, my - 12 + dy * 1.8);
        ctx.stroke();
      }
    }
  }
}

/** Blush ovals with shine strokes, or freckle dots, under the eyes. Joy makes the blush glow. */
function drawCheeks(ctx: CanvasRenderingContext2D, look: Required<AnimalLook>, s: FaceState, cx: number) {
  if (look.cheeks === "none") return;
  const y = 114;
  for (const side of [-1, 1]) {
    const x = cx + side * 74;
    if (look.cheeks === "blush") {
      ctx.save();
      ctx.globalAlpha = s.expression === "joy" ? 0.95 : 0.75;
      ctx.fillStyle = look.cheekColor;
      ctx.beginPath();
      ctx.ellipse(x, y, 28, 17, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      ctx.lineWidth = 3;
      for (const dx of [-10, 0, 10]) {
        ctx.beginPath();
        ctx.moveTo(x + dx - 4, y + 7);
        ctx.lineTo(x + dx + 4, y - 7);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = shade(look.cheekColor, -0.25);
      for (const [dx, dy] of [
        [-13, -4],
        [0, 5],
        [14, -5],
        [5, -12],
      ]) {
        ctx.beginPath();
        ctx.arc(x + side * dx, y + dy, 4.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

/** Resting / happy mouths for the assembled-look mouth parts (talking, surprise, sadness stay shared). */
function drawStyledMouth(
  ctx: CanvasRenderingContext2D,
  style: Exclude<MouthStyle, "grin">,
  e: FaceExpression,
  cx: number,
  my: number,
) {
  const joy = e === "joy";
  const stroke = (w = 5) => {
    ctx.strokeStyle = INK;
    ctx.lineWidth = w;
    ctx.stroke();
  };
  const openSmile = (W: number, D: number, y: number) => {
    // A D-shaped open smile with a tongue, no teeth.
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(cx - W, y);
      ctx.quadraticCurveTo(cx, y + 6, cx + W, y);
      ctx.quadraticCurveTo(cx, y + D, cx - W, y);
      ctx.closePath();
    };
    ctx.save();
    path();
    ctx.fillStyle = MOUTH;
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = TONGUE;
    ctx.beginPath();
    ctx.ellipse(cx, y + D * 0.8, W * 0.6, D * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    path();
    stroke();
  };
  if (style === "smile") {
    if (joy || e === "curious") openSmile(joy ? 40 : 30, joy ? 46 : 32, my + 4);
    else {
      ctx.beginPath();
      ctx.moveTo(cx - 32, my + 4);
      ctx.quadraticCurveTo(cx, my + 34, cx + 32, my + 4);
      stroke();
    }
  } else if (style === "w") {
    // Cat-like ω under the nose; opens a little when happy.
    if (joy) openSmile(16, 26, my + 14);
    ctx.beginPath();
    ctx.moveTo(cx - 26, my + 4);
    ctx.quadraticCurveTo(cx - 13, my + 22, cx, my + 6);
    ctx.quadraticCurveTo(cx + 13, my + 22, cx + 26, my + 4);
    stroke();
  } else if (style === "fang") {
    // Cheeky lopsided smirk with a fang that always shows.
    if (joy) openSmile(36, 40, my + 2);
    else {
      ctx.beginPath();
      ctx.moveTo(cx - 30, my + 12);
      ctx.quadraticCurveTo(cx + 2, my + 22, cx + 30, my);
      stroke();
    }
    const fx = cx - 18;
    const fy = joy ? my + 5 : my + 14;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(fx - 6, fy);
    ctx.lineTo(fx + 6, fy);
    ctx.lineTo(fx, fy + 13);
    ctx.closePath();
    ctx.fill();
    stroke(3);
  } else {
    // tiny: a small dainty "u", a small open oval when happy.
    if (joy) {
      ctx.beginPath();
      ctx.ellipse(cx, my + 14, 10, 11, 0, 0, Math.PI * 2);
      ctx.fillStyle = MOUTH;
      ctx.fill();
      stroke(4);
    } else {
      ctx.beginPath();
      ctx.moveTo(cx - 12, my + 8);
      ctx.quadraticCurveTo(cx, my + 20, cx + 12, my + 8);
      stroke(4);
    }
  }
}

function lightness(hex: string): number {
  const hsl = { h: 0, s: 0, l: 0 };
  new THREE.Color(hex).getHSL(hsl);
  return hsl.l;
}

/** Colour for markings (stripes, patches): darker fur, or lighter on very dark fur. */
export function markingColor(fur: string): string {
  return lightness(fur) < 0.3 ? shade(fur, 0.3) : shade(fur, -0.33);
}

/** Brows are ink on most fur, and light on very dark fur so they still read. */
export function browColor(fur: string): string {
  return lightness(fur) < 0.25 ? "#f3ece4" : INK;
}

function shade(hex: string, amount: number): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, THREE.MathUtils.clamp(hsl.l + amount, 0, 1));
  return `#${c.getHexString()}`;
}

/** Fur texture for the "stripes" pattern (tiger-style strokes), wrapped on sphere UVs. */
function stripeTexture(fur: string): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = fur;
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = markingColor(fur);
  // On a SphereGeometry u=0.25 faces front: three short forehead stripes, the rest on the sides.
  for (const u of [0.205, 0.25, 0.295]) {
    const x = u * 512;
    ctx.beginPath();
    ctx.moveTo(x - 13, 0);
    ctx.lineTo(x + 13, 0);
    ctx.lineTo(x, u === 0.25 ? 92 : 72);
    ctx.closePath();
    ctx.fill();
  }
  for (let i = 0; i < 18; i++) {
    const u = (i + 0.5) / 18;
    if (u > 0.16 && u < 0.34) continue;
    const x = u * 512;
    const fromTop = i % 2 === 0;
    const y0 = fromTop ? 20 : 236;
    const len = 90 + (i % 3) * 18;
    const dir = fromTop ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(x - 16, y0);
    ctx.lineTo(x + 8, y0 + dir * len * 0.45);
    ctx.lineTo(x - 5, y0 + dir * len * 0.55);
    ctx.lineTo(x + 2, y0 + dir * len);
    ctx.lineTo(x + 16, y0);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

// ---------------------------------------------------------------------------------------------
// Building blocks

let gradientMap: THREE.DataTexture | null = null;
function toonGradient(): THREE.DataTexture {
  if (!gradientMap) {
    gradientMap = new THREE.DataTexture(new Uint8Array([140, 205, 255]), 3, 1, THREE.RedFormat);
    gradientMap.minFilter = gradientMap.magFilter = THREE.NearestFilter;
    gradientMap.needsUpdate = true;
  }
  return gradientMap;
}

interface PartOpts {
  outline?: boolean | number;
  map?: THREE.Texture | null;
  side?: THREE.Side;
  flat?: boolean;
}

/** A toon-shaded mesh with an inverted-hull ink outline, wrapped in a group. */
function part(geometry: THREE.BufferGeometry, color: string, name: string, opts: PartOpts = {}): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  if (opts.flat) {
    // Faceted look (pleats, star facets): unshared vertices give per-face normals.
    geometry = geometry.toNonIndexed();
    geometry.computeVertexNormals();
  }
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshToonMaterial({
      color: opts.map ? "#ffffff" : color,
      map: opts.map ?? null,
      gradientMap: toonGradient(),
      side: opts.side ?? THREE.FrontSide,
    }),
  );
  mesh.name = `${name}_mesh`;
  g.add(mesh);
  const outline = opts.outline ?? true;
  if (outline) {
    const hull = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }));
    hull.scale.setScalar(typeof outline === "number" ? outline : 1.06);
    hull.name = `${name}_outline`;
    g.add(hull);
  }
  return g;
}

/** A pivot group whose child hangs from it, so rotating the pivot swings the limb. */
function pivot(name: string, at: [number, number, number], child: THREE.Object3D): THREE.Group {
  const p = new THREE.Group();
  p.name = name;
  p.position.set(...at);
  p.add(child);
  return p;
}

interface Eye {
  side: 1 | -1;
  radius: number;
  group: THREE.Group;
  pupil: THREE.Group;
  pupilDisc: THREE.Object3D;
  lid: THREE.Group;
  brow: THREE.Group;
  browBase: THREE.Vector3;
  cross: THREE.Group;
  /** Added to the lid angle at rest (sleepy eyes sit half-closed). */
  lidBias: number;
}

export interface Rig {
  root: THREE.Group;
  body: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  skull: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  feet: THREE.Group[];
  earL: THREE.Group;
  earR: THREE.Group;
  tail: THREE.Group[];
  eyes: Eye[];
  /** Hair tuft on the crown (hidden under hats). */
  tuft: THREE.Group;
  /** Skull proportions for this look (head shape and head width). */
  skullScale: THREE.Vector3;
  /** How far the body-height slider raised everything above the hips (metres, body space). */
  lift: number;
  /** Top of the skull in body space; avatar height is fitted to this. */
  headTop: number;
  stars: THREE.Group;
  top: THREE.Object3D;
  face: THREE.Mesh;
}

const HEAD_R = 0.26;
const SKULL_Y = 0.234; // skull centre in head space
const HEAD_Y = 0.48; // neck in body space
const SKULL_SCALE = new THREE.Vector3(1.1, 0.95, 0.95);

/** Point on the skull surface in head space, for features that sit on the face. */
function onSkull(x: number, y: number, inset = 0, sk: THREE.Vector3 = SKULL_SCALE): THREE.Vector3 {
  const rx = HEAD_R * sk.x;
  const ry = HEAD_R * sk.y;
  const rz = HEAD_R * sk.z;
  const z = rz * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2 - (y / ry) ** 2));
  return new THREE.Vector3(x, SKULL_Y + y, z - inset);
}

function starShape(points = 5, outer = 1, inner = 0.45): THREE.Shape {
  const shape = new THREE.Shape();
  for (let i = 0; i <= points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = Math.PI / 2 + (i * Math.PI) / points;
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return shape;
}

function buildEye(
  side: 1 | -1,
  radius: number,
  at: THREE.Vector3,
  lidColor: string,
  brows = INK,
  style: EyeStyle = "round",
  irisColor = "#141016",
): Eye {
  const group = new THREE.Group();
  group.name = side > 0 ? "eyeL" : "eyeR";
  group.position.copy(at);
  const ball = part(new THREE.SphereGeometry(radius, 32, 24), "#ffffff", "eyeball", { outline: 1.09 });
  group.add(ball);

  // Pupil (with a highlight) on a pivot, so it can roll around the eyeball.
  const pupil = new THREE.Group();
  pupil.name = "pupil";
  const disc = new THREE.Group();
  const iris = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ color: irisColor }));
  iris.scale.set(1, 1, 0.35);
  disc.add(iris);
  if (style === "star") {
    // A bright star in each eye instead of a round highlight.
    const star = new THREE.Mesh(new THREE.ShapeGeometry(starShape()), new THREE.MeshBasicMaterial({ color: "#fff6c2" }));
    star.name = "eye_star";
    star.scale.setScalar(0.62);
    star.position.z = 0.37;
    disc.add(star);
  } else {
    const shine = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 8), new THREE.MeshBasicMaterial({ color: "#ffffff" }));
    shine.position.set(0.38, 0.38, 0.32);
    disc.add(shine);
  }
  if (style === "sparkle") {
    // Big anime sparkle: a second, smaller highlight low on the other side, and a lighter ring.
    const small = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), new THREE.MeshBasicMaterial({ color: "#ffffff" }));
    small.name = "eye_sparkle";
    small.position.set(-0.36, -0.34, 0.33);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 0.86, 32),
      new THREE.MeshBasicMaterial({ color: shade(irisColor, 0.45), transparent: true, opacity: 0.8 }),
    );
    ring.position.z = 0.36;
    disc.add(small, ring);
  }
  disc.position.z = radius * 0.93;
  disc.scale.setScalar(radius * 0.46);
  pupil.add(disc);
  group.add(pupil);

  // X marks for dizzy.
  const cross = new THREE.Group();
  cross.name = "x_eyes";
  for (const a of [Math.PI / 4, -Math.PI / 4]) {
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(radius * 1.25, radius * 0.24, radius * 0.1),
      new THREE.MeshBasicMaterial({ color: "#141016" }),
    );
    bar.rotation.z = a;
    cross.add(bar);
  }
  cross.position.z = radius * 0.98;
  cross.visible = false;
  group.add(cross);

  // Lid: an upper hemisphere shell; rotating it about x slides it down over the eye.
  const lid = part(
    new THREE.SphereGeometry(radius * 1.07, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    lidColor,
    "lid",
    { outline: false, side: THREE.DoubleSide },
  );
  lid.rotation.x = -1;
  group.add(lid);

  // Thick brow above the eye (in head space, so it can lift independently).
  const brow = part(new THREE.CapsuleGeometry(radius * 0.2, radius * 0.95, 6, 12), brows, "brow", { outline: false });
  brow.rotation.order = "ZXY";
  const browBase = at.clone().add(new THREE.Vector3(side * 0.005, radius + 0.03, -radius * 0.25));
  brow.position.copy(browBase);
  const lidBias = style === "sleepy" ? 0.85 : 0;
  return { side, radius, group, pupil, pupilDisc: disc, lid, brow, browBase, cross, lidBias };
}

function buildRig(look: Required<AnimalLook>): Rig {
  const { fur, accent, species } = look;
  const nose = SPECIES_STYLE[species].nose;
  const furMap = look.pattern === "stripes" ? stripeTexture(fur) : null;
  const root = new THREE.Group();
  root.name = "avatar";
  const body = new THREE.Group();
  body.name = "body";
  root.add(body);

  // Torso and tummy: small, round body under a big head.
  const shape = BODY_SHAPE[look.body];
  const m = look.morphs;
  const clamp1 = (v: number | undefined) => THREE.MathUtils.clamp(v ?? 0, -1, 1);
  const hs = HEAD_SHAPE[look.head];
  const headWidth = clamp1(m.head_width);
  const sk = new THREE.Vector3(hs[0] * (1 + 0.24 * headWidth), hs[1], hs[2] * (1 + 0.08 * headWidth));
  const atSkull = (x: number, y: number, inset = 0) => onSkull(x, y, inset, sk);
  const lift = 0.15 * clamp1(m.body_height); // longer legs and body; the head is fitted to height later
  const eyeK = 1 + 0.55 * clamp1(m.eye_size);
  const cheekK = clamp1(m.cheek_roundness);
  const torso = part(new THREE.SphereGeometry(0.2, 32, 24), fur, "torso", { map: furMap });
  torso.scale.set(...shape.torso);
  torso.position.y = 0.32 + lift;
  const tummy = part(new THREE.SphereGeometry(0.14, 24, 16), accent, "tummy", { outline: false });
  tummy.scale.set(...shape.tummy);
  tummy.position.set(0, 0.3 + lift, shape.tummyZ);
  body.add(torso, tummy);

  // Legs with big flat feet, and arms (paws): stubby capsules hanging from pivots.
  const paw = look.pattern === "socks" ? accent : fur;
  const legGeo = new THREE.CapsuleGeometry(0.065, 0.05, 6, 16);
  const footGeo = new THREE.SphereGeometry(0.07, 20, 14);
  const feet: THREE.Group[] = [];
  const mkLeg = (side: number) => {
    const g = new THREE.Group();
    const leg = part(legGeo, fur, "leg");
    leg.position.y = -0.07 - lift / 2;
    leg.scale.y = (0.18 + lift) / 0.18; // the body-height slider lengthens the legs
    const foot = part(footGeo, paw, "foot");
    foot.scale.set(1.05, 0.6, 1.45);
    foot.position.set(0, -0.13 - lift, 0.035);
    feet.push(foot);
    g.add(leg, foot);
    if (look.pattern === "socks") {
      // A sock cuff above the paw so the pattern reads from every side, not only from the front.
      const sock = part(new THREE.CylinderGeometry(0.067, 0.069, 0.07, 18), accent, "sock", { outline: 1.06 });
      sock.position.y = -0.085 - lift;
      g.add(sock);
    }
    return pivot(side > 0 ? "legL" : "legR", [side * shape.legX, 0.17 + lift, 0], g);
  };
  const legL = mkLeg(1);
  const legR = mkLeg(-1);
  const armGeo = new THREE.CapsuleGeometry(0.055, 0.1, 6, 16);
  const handGeo = new THREE.SphereGeometry(0.066, 16, 12);
  const mkArm = (side: number) => {
    const g = new THREE.Group();
    const arm = part(armGeo, fur, "arm");
    arm.position.y = -0.08;
    const hand = part(handGeo, paw, "paw");
    hand.position.y = -0.17;
    g.add(arm, hand);
    const p = pivot(side > 0 ? "armL" : "armR", [side * shape.armX, 0.45 + lift, 0.02], g);
    p.rotation.z = side * 0.35;
    return p;
  };
  const armL = mkArm(1);
  const armR = mkArm(-1);
  body.add(legL, legR, armL, armR);

  // Head: skull with a canvas face cap (mouth, muzzle, markings), 3D nose and googly eyes.
  const head = new THREE.Group();
  head.name = "head";
  head.position.y = HEAD_Y + lift;
  const skull = part(new THREE.SphereGeometry(HEAD_R, 40, 28), fur, "skull", { map: furMap });
  skull.scale.copy(sk);
  skull.position.y = SKULL_Y;
  head.add(skull);
  const faceGeo = new THREE.SphereGeometry(HEAD_R * 1.012, 48, 32, Math.PI / 2 - 0.95, 1.9, Math.PI / 2 - 0.72, 1.44);
  const face = new THREE.Mesh(faceGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
  face.name = "face";
  face.renderOrder = 1;
  skull.add(face);

  const big = species === "dog" || species === "bear";
  const noseColor = look.noseColor || nose;
  let noseMesh: THREE.Group;
  const noseShine = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), new THREE.MeshBasicMaterial({ color: "#ffffff" }));
  if (look.nose === "triangle") {
    // A soft upside-down triangle.
    noseMesh = part(new THREE.ConeGeometry(0.042, 0.05, 3), noseColor, "nose", { outline: 1.12, flat: true });
    noseMesh.rotation.set(-Math.PI / 2 + 0.25, 0, 0);
    noseMesh.rotateY(Math.PI); // flat side up, point down
    noseMesh.scale.set(1.25, 0.75, 1);
    noseMesh.position.copy(atSkull(0, -0.022, 0.012));
    noseShine.position.set(0.01, 0.01, 0.016);
  } else if (look.nose === "button") {
    // A round button nose, a little bigger and shinier.
    const r = big ? 0.048 : 0.042;
    noseMesh = part(new THREE.SphereGeometry(r, 18, 14), noseColor, "nose", { outline: 1.12 });
    noseMesh.scale.set(1, 0.95, 0.8);
    noseMesh.position.copy(atSkull(0, -0.03, 0.008));
    noseShine.position.set(r * 0.35, r * 0.4, r * 0.8);
    noseShine.scale.setScalar(1.3);
  } else {
    noseMesh = part(new THREE.SphereGeometry(big ? 0.04 : 0.03, 16, 12), noseColor, "nose", { outline: 1.12 });
    noseMesh.scale.set(1.35, 0.85, 0.8);
    noseMesh.position.copy(atSkull(0, -0.03, 0.006));
    noseShine.position.set(0.012, 0.012, big ? 0.03 : 0.022);
  }
  noseMesh.add(noseShine);
  head.add(noseMesh);

  // Cheek-roundness slider: soft fur puffs that widen the lower face.
  if (cheekK > 0.25) {
    for (const side of [-1, 1]) {
      // A thin outline, sunk into the skull: it reads as a fuller lower face, not a separate lump.
      const r = 0.07 + 0.06 * cheekK;
      const puff = part(new THREE.SphereGeometry(r, 24, 16), fur, "cheek_puff", { map: furMap, outline: 1.035 });
      puff.scale.set(1.1, 0.8, 0.75);
      puff.position.copy(atSkull(side * HEAD_R * sk.x * 0.6, -0.085, r * 1.05));
      head.add(puff);
    }
  }

  // Slightly mismatched eyes read as goofier than a perfect pair.
  const lidColor = look.pattern === "eye_patch" ? markingColor(fur) : shade(fur, -0.06);
  const eyes: Eye[] = [];
  const eyeScale = { round: 1, sparkle: 1.13, sleepy: 0.96, star: 1.06 }[look.eyes];
  for (const [side, r0, dy] of [
    [1, 0.082, 0.05],
    [-1, 0.07, 0.04],
  ] as const) {
    const r = r0 * eyeScale * eyeK;
    const at = atSkull(side * 0.092 * Math.sqrt(sk.x / SKULL_SCALE.x), dy, r * 0.3);
    const lid = side > 0 ? lidColor : shade(fur, -0.06);
    const eye = buildEye(side, r, at, lid, browColor(fur), look.eyes, look.eyeColor);
    head.add(eye.group, eye.brow);
    eyes.push(eye);
  }

  // Ears per species, on pivots so they can perk, droop and twitch.
  const earPivot = (side: number, child: THREE.Object3D, at: [number, number, number]) => {
    const p = pivot(side > 0 ? "earL" : "earR", at, child);
    p.scale.set(SKULL_SCALE.x / sk.x, SKULL_SCALE.y / sk.y, SKULL_SCALE.z / sk.z);
    skull.add(p);
    return p;
  };
  let earL: THREE.Group;
  let earR: THREE.Group;
  const mkEars = (make: (side: number) => THREE.Object3D, at: (side: number) => [number, number, number]) => {
    earL = earPivot(1, make(1), at(1));
    earR = earPivot(-1, make(-1), at(-1));
  };
  const earStyle = look.ears;
  if (earStyle === "fold") {
    // Small ears folded forward over the head.
    mkEars(
      (side) => {
        const g = new THREE.Group();
        const outer = part(new THREE.ConeGeometry(0.1, 0.12, 24), fur, "ear");
        outer.scale.z = 0.55;
        const inner = part(new THREE.ConeGeometry(0.06, 0.075, 24), accent, "ear_inner", { outline: false });
        inner.scale.z = 0.35;
        inner.position.set(0, -0.014, 0.028);
        g.add(outer, inner);
        g.position.y = 0.05;
        g.rotation.set(0.75, 0, side * -0.55);
        return g;
      },
      (side) => [side * 0.16, 0.19, 0.03],
    );
  } else if (earStyle === "long") {
    // Tall, straight bunny ears.
    mkEars(
      (side) => {
        const g = new THREE.Group();
        const outer = part(new THREE.CapsuleGeometry(0.05, 0.32, 8, 16), fur, "ear");
        outer.scale.z = 0.5;
        const inner = part(new THREE.CapsuleGeometry(0.029, 0.25, 8, 16), accent, "ear_inner", { outline: false });
        inner.scale.z = 0.35;
        inner.position.z = 0.022;
        g.add(outer, inner);
        g.position.y = 0.2;
        g.rotation.z = side * -0.07;
        return g;
      },
      (side) => [side * 0.075, 0.2, -0.03],
    );
  } else if (earStyle === "lop") {
    // Lop ears hanging down beside the face.
    mkEars(
      (side) => {
        const g = new THREE.Group();
        const outer = part(new THREE.CapsuleGeometry(0.07, 0.2, 8, 16), fur, "ear");
        outer.scale.x = 0.6;
        const inner = part(new THREE.CapsuleGeometry(0.042, 0.15, 8, 16), accent, "ear_inner", { outline: false });
        inner.scale.x = 0.35;
        inner.position.x = side * 0.03;
        g.add(outer, inner);
        g.position.y = -0.13;
        g.rotation.z = side * 0.22;
        return g;
      },
      (side) => [side * 0.255, 0.12, 0.03],
    );
  } else if (earStyle === "perk") {
    // Pointed, upright dog ears.
    mkEars(
      (side) => {
        const g = new THREE.Group();
        const outer = part(new THREE.ConeGeometry(0.095, 0.19, 24), shade(fur, -0.12), "ear");
        outer.scale.z = 0.5;
        const inner = part(new THREE.ConeGeometry(0.055, 0.12, 24), accent, "ear_inner", { outline: false });
        inner.scale.z = 0.35;
        inner.position.set(0, -0.02, 0.026);
        g.add(outer, inner);
        g.position.y = 0.08;
        g.rotation.z = side * -0.2;
        return g;
      },
      (side) => [side * 0.15, 0.17, -0.02],
    );
  } else if (species === "cat") {
    mkEars(
      (side) => {
        const g = new THREE.Group();
        const outer = part(new THREE.ConeGeometry(0.1, 0.17, 24), fur, "ear");
        outer.scale.z = 0.5;
        const inner = part(new THREE.ConeGeometry(0.06, 0.11, 24), accent, "ear_inner", { outline: false });
        inner.scale.z = 0.35;
        inner.position.set(0, -0.015, 0.026);
        g.add(outer, inner);
        g.position.y = 0.07;
        g.rotation.z = side * -0.32;
        return g;
      },
      (side) => [side * 0.14, 0.17, -0.02],
    );
  } else if (species === "bunny") {
    mkEars(
      (side) => {
        const g = new THREE.Group();
        const outer = part(new THREE.CapsuleGeometry(0.05, 0.24, 8, 16), fur, "ear");
        outer.scale.z = 0.5;
        const inner = part(new THREE.CapsuleGeometry(0.029, 0.18, 8, 16), accent, "ear_inner", { outline: false });
        inner.scale.z = 0.35;
        inner.position.z = 0.022;
        g.add(outer, inner);
        g.position.y = 0.16;
        // one ear flops over: goofier
        g.rotation.z = side > 0 ? -0.15 : 0.12;
        return g;
      },
      (side) => [side * 0.08, 0.2, -0.03],
    );
  } else if (species === "dog") {
    mkEars(
      (side) => {
        const ear = part(new THREE.SphereGeometry(0.085, 20, 14), shade(fur, -0.18), "ear");
        ear.scale.set(0.7, 1.5, 0.42);
        ear.position.y = -0.09;
        ear.rotation.z = side * 0.25;
        return ear;
      },
      (side) => [side * 0.23, 0.1, -0.01],
    );
  } else {
    mkEars(
      (side) => {
        const g = new THREE.Group();
        const outer = part(new THREE.SphereGeometry(0.08, 20, 14), fur, "ear");
        outer.scale.z = 0.6;
        const inner = part(new THREE.SphereGeometry(0.048, 16, 12), accent, "ear_inner", { outline: false });
        inner.scale.z = 0.3;
        inner.position.z = 0.032;
        g.add(outer, inner);
        g.rotation.z = side * -0.2;
        if (earStyle === "small") g.scale.setScalar(0.55);
        return g;
      },
      (side) => (earStyle === "small" ? [side * 0.15, 0.205, -0.02] : [side * 0.18, 0.17, -0.02]),
    );
  }
  body.add(head);

  // Hair tuft on the crown or forehead.
  const tuft = new THREE.Group();
  tuft.name = "tuft";
  const hair = shade(fur, -0.08);
  if (look.tuft === "curl") {
    // A cowlick: a loop facing forward on top of the head.
    const curl = part(new THREE.TorusGeometry(0.042, 0.017, 10, 28, Math.PI * 1.65), hair, "tuft_curl");
    curl.rotation.set(-0.25, 0, -0.9);
    curl.position.set(0.01, SKULL_Y + HEAD_R * sk.y + 0.035, 0.03);
    tuft.add(curl);
  } else if (look.tuft === "spiky") {
    for (const [x, tilt, h] of [
      [-0.045, 0.45, 0.09],
      [0, 0, 0.12],
      [0.045, -0.45, 0.09],
    ] as const) {
      const spike = part(new THREE.ConeGeometry(0.03, h, 12), hair, "tuft_spike");
      spike.position.set(x, SKULL_Y + HEAD_R * sk.y + h * 0.35, 0.01);
      spike.rotation.z = tilt;
      tuft.add(spike);
    }
  } else if (look.tuft === "fringe") {
    for (const x of [-0.11, -0.04, 0.04, 0.11]) {
      const lock = part(new THREE.SphereGeometry(0.05, 14, 10), hair, "tuft_fringe");
      lock.scale.set(0.85, 1.25, 0.5);
      lock.position.copy(atSkull(x, 0.18, -0.004));
      lock.rotation.z = -x * 1.6;
      tuft.add(lock);
    }
  }
  head.add(tuft);

  // Tail: a chain of segments that wag (cat: long and curly, dog: short, bunny/bear: pompom).
  const tail: THREE.Group[] = [];
  const tailBase = new THREE.Group();
  tailBase.name = "tail";
  tailBase.position.set(0, 0.22 + lift, -0.16);
  body.add(tailBase);
  const tailStyle = look.tail;
  const segments =
    tailStyle === "curl" ? 6 : tailStyle === "plume" ? 5 : species === "cat" ? 7 : species === "dog" ? 4 : 1;
  let parent: THREE.Object3D = tailBase;
  for (let i = 0; i < segments; i++) {
    let r = species === "bunny" ? 0.075 : species === "bear" ? 0.05 : 0.048 - i * 0.003;
    let step = species === "cat" ? 0.065 : 0.05;
    let bend = species === "cat" ? -0.35 : species === "dog" ? -0.5 : 0;
    let color = species === "bunny" ? accent : fur;
    if (tailStyle === "curl") {
      // Tight curl over the back, like a spitz.
      r = 0.05 - i * 0.004;
      step = 0.05;
      bend = 0.6;
    } else if (tailStyle === "plume") {
      // Big fluffy plume, swelling then tapering, with a light tip.
      r = [0.045, 0.06, 0.068, 0.062, 0.05][i];
      step = 0.062;
      bend = 0.14;
      if (i === segments - 1) color = accent;
    }
    // Coat patterns carry on down the tail: ringed stripes, or a sock-coloured tip.
    if (species !== "bunny" && species !== "bear") {
      if (look.pattern === "stripes" && i % 2 === 1) color = markingColor(fur);
      if (look.pattern === "socks" && i === segments - 1) color = accent;
    }
    const seg = new THREE.Group();
    seg.name = `tail_${i}`;
    if (i > 0) seg.position.y = step;
    const ball = part(new THREE.SphereGeometry(r, 14, 10), color, "tail_seg");
    seg.add(ball);
    seg.rotation.x = bend;
    parent.add(seg);
    parent = seg;
    tail.push(seg);
  }
  if (tailStyle === "curl") tailBase.rotation.x = -1.3; // out the back, then looping up and over
  else if (tailStyle === "plume") tailBase.rotation.x = -0.75; // held high and swept back
  else if (species === "cat" || species === "dog") tailBase.rotation.x = -0.9; // tail points back and up

  // Little stars circling the head when dizzy.
  const stars = new THREE.Group();
  stars.name = "dizzy_stars";
  stars.position.y = SKULL_Y + HEAD_R * sk.y + 0.06;
  for (let i = 0; i < 3; i++) {
    const star = part(new THREE.OctahedronGeometry(0.035), "#ffd23f", "star", { outline: 1.15, flat: true });
    const a = (i / 3) * Math.PI * 2;
    star.position.set(Math.cos(a) * 0.22, 0, Math.sin(a) * 0.22);
    stars.add(star);
  }
  stars.visible = false;
  head.add(stars);

  const top = new THREE.Object3D();
  top.name = "head_top";
  top.position.y = species === "bunny" ? 0.75 : 0.6;
  head.add(top);

  return {
    root, body, torso, head, skull, armL, armR, legL, legR, feet,
    earL: earL!, earR: earR!, tail, eyes, tuft, stars, top, face,
    skullScale: sk, lift, headTop: HEAD_Y + lift + SKULL_Y + HEAD_R * sk.y,
  };
}

// ---------------------------------------------------------------------------------------------
// Clothes (catalog wearables drawn on the animal)

/** Build one wearable; returns the objects it added (to remove later) and feet to hide. */
interface Worn {
  added: THREE.Object3D[];
  hidesFeet?: boolean;
  coversTummy?: boolean;
}

function buildWearable(sku: string, rig: Rig): Worn | null {
  const added: THREE.Object3D[] = [];
  const add = (parent: THREE.Object3D, o: THREE.Object3D) => {
    o.userData.wearable = sku;
    parent.add(o);
    added.push(o);
  };
  // Shells over the torso inherit its (non-uniform) scale, so they hug the body.
  const shell = (color: string, from: number, to: number) => {
    const g = part(new THREE.SphereGeometry(0.212, 32, 20, 0, Math.PI * 2, from, to - from), color, "shell", {
      outline: false,
      side: THREE.DoubleSide,
    });
    const r = 0.214 * Math.sin(to);
    const hem = part(new THREE.TorusGeometry(r, 0.012, 8, 32), shade(color, -0.12), "hem", { outline: false });
    hem.rotation.x = Math.PI / 2;
    hem.position.y = 0.214 * Math.cos(to);
    g.add(hem);
    return g;
  };
  const sleeves = (color: string, length: number) => {
    for (const arm of [rig.armL, rig.armR]) {
      const s = part(new THREE.CylinderGeometry(0.07, 0.074, length, 16, 1, true), color, "sleeve", {
        outline: 1.08,
        side: THREE.DoubleSide,
      });
      s.position.y = -0.01 - length / 2;
      const cuff = part(new THREE.TorusGeometry(0.073, 0.012, 8, 24), shade(color, -0.12), "cuff", { outline: false });
      cuff.rotation.x = Math.PI / 2;
      cuff.position.y = -length / 2;
      s.add(cuff);
      add(arm.children[0], s);
    }
  };

  switch (sku) {
    case "tee_white": {
      add(rig.torso, shell("#fbfbf8", 0.5, 2.15));
      const logo = part(new THREE.CircleGeometry(0.045, 24), "#ff4d5e", "logo", { outline: false });
      logo.position.copy(onBody(0, 0.36, -0.006, rig.torso.scale, rig.lift));
      logo.rotation.x = -Math.asin((0.36 - 0.32) / (0.212 * rig.torso.scale.y));
      add(rig.body, logo);
      sleeves("#fbfbf8", 0.07);
      return { added, coversTummy: true };
    }
    case "hoodie_mint": {
      const mint = "#6fe0c0";
      add(rig.torso, shell(mint, 0.42, 2.3));
      sleeves(mint, 0.15);
      const hood = part(new THREE.TorusGeometry(0.13, 0.055, 14, 28), shade(mint, -0.05), "hood");
      hood.position.set(0, HEAD_Y + rig.lift + 0.02, -0.06);
      hood.rotation.x = Math.PI / 2 - 0.35;
      hood.scale.set(1.15, 1, 0.8);
      add(rig.body, hood);
      const pocket = part(new THREE.BoxGeometry(0.2, 0.075, 0.03), shade(mint, -0.08), "pocket", { outline: 1.08 });
      pocket.position.copy(onBody(0, 0.25, 0.0, rig.torso.scale, rig.lift));
      pocket.rotation.x = -0.25;
      add(rig.body, pocket);
      for (const x of [-0.035, 0.035]) {
        const string = part(new THREE.CylinderGeometry(0.006, 0.006, 0.08, 6), "#ffffff", "drawstring", { outline: false });
        string.position.copy(onBody(x, 0.44, -0.004, rig.torso.scale, rig.lift));
        add(rig.body, string);
      }
      return { added, coversTummy: true };
    }
    case "skirt_pleated": {
      const skirt = part(new THREE.CylinderGeometry(0.175, 0.26, 0.13, 14, 1, true), "#ff5c93", "skirt", {
        flat: true,
        side: THREE.DoubleSide,
        outline: 1.04,
      });
      skirt.position.y = 0.19 + rig.lift;
      skirt.scale.set(rig.torso.scale.x, 1, rig.torso.scale.z / 0.9);
      add(rig.body, skirt);
      return { added };
    }
    case "hat_straw": {
      const hat = new THREE.Group();
      hat.name = "hat";
      const straw = "#f2cf6b";
      const brim = part(new THREE.CylinderGeometry(0.33, 0.33, 0.016, 40), straw, "brim", { outline: 1.03 });
      const crown = part(new THREE.CylinderGeometry(0.15, 0.175, 0.13, 32), straw, "crown");
      crown.position.y = 0.07;
      const band = part(new THREE.CylinderGeometry(0.177, 0.177, 0.035, 32, 1, true), "#ff4d5e", "band", {
        outline: false,
        side: THREE.DoubleSide,
      });
      band.position.y = 0.025;
      hat.add(brim, crown, band);
      hat.position.set(0.02, SKULL_Y + HEAD_R * rig.skullScale.y * 0.84, -0.02);
      hat.scale.setScalar(rig.skullScale.x / SKULL_SCALE.x);
      hat.rotation.set(-0.18, 0, -0.16);
      add(rig.head, hat);
      return { added };
    }
    case "glasses_round": {
      const frames = new THREE.Group();
      frames.name = "glasses";
      const red = "#ff3b5c";
      const centres: THREE.Vector3[] = [];
      for (const eye of rig.eyes) {
        const rim = part(new THREE.TorusGeometry(eye.radius * 1.12, 0.009, 10, 32), red, "rim", { outline: false });
        rim.position.copy(eye.group.position).add(new THREE.Vector3(0, 0, eye.radius * 0.95));
        frames.add(rim);
        centres.push(rim.position.clone());
      }
      const bridge = part(new THREE.CylinderGeometry(0.008, 0.008, 0.03, 8), red, "bridge", { outline: false });
      bridge.rotation.z = Math.PI / 2;
      bridge.position.lerpVectors(centres[0], centres[1], 0.5);
      bridge.position.y += 0.02;
      frames.add(bridge);
      add(rig.head, frames);
      return { added };
    }
    case "sneakers_canvas": {
      for (const leg of [rig.legL, rig.legR]) {
        const shoe = new THREE.Group();
        shoe.name = "sneaker";
        const upper = part(new THREE.SphereGeometry(0.08, 20, 14), "#ff4d6d", "shoe");
        upper.scale.set(1.05, 0.72, 1.55);
        const sole = part(new THREE.CylinderGeometry(0.085, 0.085, 0.03, 24), "#ffffff", "sole", { outline: 1.05 });
        sole.scale.set(1.05, 1, 1.55);
        sole.position.y = -0.035;
        const toe = part(new THREE.SphereGeometry(0.05, 14, 10), "#ffffff", "toe", { outline: false });
        toe.scale.set(1.2, 0.7, 0.8);
        toe.position.set(0, -0.01, 0.085);
        const laces = part(new THREE.BoxGeometry(0.07, 0.012, 0.05), "#ffffff", "laces", { outline: false });
        laces.position.set(0, 0.055, 0.02);
        shoe.add(upper, sole, toe, laces);
        shoe.position.set(0, -0.12, 0.04);
        add(leg.children[0], shoe);
      }
      return { added, hidesFeet: true };
    }
    default:
      return null;
  }
}

/** Point on the front of the torso in body space. */
function onBody(x: number, y: number, inset: number, sc: THREE.Vector3 = DEFAULT_TORSO, lift = 0): THREE.Vector3 {
  const rx = 0.212 * sc.x;
  const ry = 0.212 * sc.y;
  const rz = 0.212 * sc.z;
  const dy = y - 0.32;
  const z = rz * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2 - (dy / ry) ** 2));
  return new THREE.Vector3(x, y + lift, z - inset + 0.004);
}

const DEFAULT_TORSO = new THREE.Vector3(...BODY_SHAPE.default.torso);

// ---------------------------------------------------------------------------------------------
// Avatar

export interface AnimalAvatar extends Avatar {
  readonly look: Required<AnimalLook>;
  /** Current face state (for tests and debugging). */
  readonly faceState: FaceState;
  readonly rig: Rig;
  /** Wearables currently drawn (catalog SKUs). */
  readonly outfit: string[];
  /** Dress the animal in these catalog SKUs; unknown ones are ignored. */
  setOutfit(skus: readonly string[]): void;
}

const BLINK_EVERY_S = [2.2, 5.5];
/** This many hops (taps) within the window makes the animal dizzy. */
export const DIZZY_TAPS = 4;
const DIZZY_WINDOW_S = 2.5;
const DIZZY_SECONDS = 2.4;

export function createAnimalAvatar(input: AnimalLook, opts: { height?: number } = {}): AnimalAvatar {
  const style = SPECIES_STYLE[input.species];
  const look: Required<AnimalLook> = {
    species: input.species,
    fur: input.fur ?? style.fur,
    accent: input.accent ?? style.accent,
    pattern: input.pattern ?? "solid",
    ears: input.ears ?? "default",
    eyes: input.eyes ?? "round",
    tuft: input.tuft ?? "none",
    eyeColor: input.eyeColor ?? "#141016",
    mouth: input.mouth ?? "grin",
    cheeks: input.cheeks ?? "none",
    cheekColor: input.cheekColor ?? "#ff9bb8",
    nose: input.nose ?? "default",
    noseColor: input.noseColor ?? style.nose,
    tail: input.tail ?? "default",
    body: input.body ?? "default",
    head: input.head ?? "default",
    morphs: input.morphs ?? {},
  };
  const rig = buildRig(look);
  // Scale by the head top (not the ears) so every species reads at the same size.
  if (opts.height) rig.body.scale.setScalar(opts.height / rig.headTop);
  const baseScale = rig.body.scale.x;
  const baseY = rig.body.position.y;

  // Face texture (skipped where there is no canvas, e.g. headless tests).
  const canvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  const ctx = canvas?.getContext("2d") ?? null;
  let texture: THREE.CanvasTexture | null = null;
  if (canvas && ctx) {
    canvas.width = FACE_W;
    canvas.height = FACE_H;
    texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    (rig.face.material as THREE.MeshBasicMaterial).map = texture;
  }
  const face: FaceState = { expression: "neutral", blink: false, mouthOpen: false, dizzy: false };
  let drawn = "";
  const redraw = () => {
    const key = `${face.expression}|${face.mouthOpen}|${face.dizzy}`;
    if (key === drawn) return;
    drawn = key;
    if (ctx && texture) {
      drawFace(ctx, look, face);
      texture.needsUpdate = true;
    }
  };
  redraw();

  // Clothes.
  const worn = new Map<string, Worn>();
  const tummy = rig.body.getObjectByName("tummy");
  const setOutfit = (skus: readonly string[]) => {
    const want = new Set(skus.filter((s) => (WEARABLE_SKUS as readonly string[]).includes(s)));
    for (const [sku, w] of worn) {
      if (want.has(sku)) continue;
      for (const o of w.added) {
        o.removeFromParent();
        disposeTree(o);
      }
      worn.delete(sku);
    }
    for (const sku of want) {
      if (worn.has(sku)) continue;
      const w = buildWearable(sku, rig);
      if (w) worn.set(sku, w);
    }
    rig.tuft.visible = !worn.has("hat_straw");
    const shod = [...worn.values()].some((w) => w.hidesFeet);
    rig.feet.forEach((f) => (f.visible = !shod));
    if (tummy) tummy.visible = ![...worn.values()].some((w) => w.coversTummy);
  };

  let t = 0;
  let blinkIn = BLINK_EVERY_S[0];
  let blinkT = -1;
  let speakLeft = 0;
  let gesture: { name: string; t: number } | null = null;
  let walkPhase = 0;
  let wagPhase = 0;
  const lastPos = new THREE.Vector3();
  const pos = new THREE.Vector3();
  let havePos = false;
  let earTwitch = { side: 1, at: 3 };
  let lookTarget: THREE.Object3D | null = null;
  const dart = { x: 0, y: 0, until: 1.5 };
  let hops: number[] = [];
  let dizzyUntil = -1;
  const tmp = new THREE.Vector3();
  const lids = rig.eyes.map(() => -1);

  const avatar: AnimalAvatar = {
    kind: "animal",
    object: rig.root,
    look,
    rig,
    get faceState() {
      return { ...face };
    },
    get outfit() {
      return [...worn.keys()];
    },
    setOutfit,
    update(dt) {
      t += dt;
      if (gesture) {
        gesture.t += dt;
        if (gesture.t > (GESTURE_SECONDS[gesture.name] ?? 0)) gesture = null;
      }
      face.dizzy = t < dizzyUntil;
      const mood = MOOD_BODY[face.expression];
      const acting = EYE_ACTING[face.expression];

      // Walking: detected from how fast the room moves us.
      rig.root.getWorldPosition(pos);
      const speed = havePos ? pos.distanceTo(lastPos) / Math.max(dt, 1e-3) : 0;
      lastPos.copy(pos);
      havePos = true;
      const walking = speed > 0.08;
      walkPhase += dt * (walking ? 10 : 0);
      const stride = walking ? Math.sin(walkPhase) * 0.5 : 0;
      rig.legL.rotation.x = stride;
      rig.legR.rotation.x = -stride;

      // Body: breathing, walk bob, hop with squash & stretch, laugh bounce, dizzy sway.
      const g = gesture?.name;
      const k = gesture?.t ?? 0;
      const [lift, sy] = g === "hop" ? hopCurve(k) : [0, 1];
      const bounce = g === "laugh" ? Math.abs(Math.sin(k * Math.PI * 5)) * 0.03 : 0;
      const breathe = 1 + Math.sin(t * 2) * 0.012;
      rig.body.position.y = baseY + lift + bounce + (walking ? Math.abs(Math.sin(walkPhase)) * 0.02 : 0);
      rig.body.scale.set(baseScale / Math.sqrt(sy), baseScale * sy * breathe, baseScale / Math.sqrt(sy));
      rig.body.rotation.z = face.dizzy ? Math.sin(t * 5) * 0.12 : 0;

      // Arms: rest slightly out, swing when walking, gestures override.
      let armL = 0.35;
      let armR = -0.35;
      let armRx = 0;
      if (walking) {
        rig.armL.rotation.x = -stride * 0.6;
        rig.armR.rotation.x = stride * 0.6;
      } else {
        rig.armL.rotation.x = 0;
      }
      if (g === "wave") {
        const w = Math.min(1, k / 0.25, (GESTURE_SECONDS.wave - k) / 0.3);
        armR = THREE.MathUtils.lerp(-0.35, -2.7 + Math.sin(k * Math.PI * 4) * 0.35, Math.max(0, w));
      } else if (g === "hop") {
        const w = Math.min(1, k / 0.15, (GESTURE_SECONDS.hop - k) / 0.2);
        armL = THREE.MathUtils.lerp(0.35, 2.4, Math.max(0, w));
        armR = THREE.MathUtils.lerp(-0.35, -2.4, Math.max(0, w));
      } else if (g === "think") {
        const w = Math.min(1, k / 0.3, (GESTURE_SECONDS.think - k) / 0.3);
        armRx = THREE.MathUtils.lerp(0, -1.9, Math.max(0, w)); // paw to chin
        armR = THREE.MathUtils.lerp(-0.35, 0.25, Math.max(0, w));
      } else if (g === "laugh") {
        armL = 0.35 + Math.abs(Math.sin(k * Math.PI * 5)) * 0.5;
        armR = -0.35 - Math.abs(Math.sin(k * Math.PI * 5)) * 0.5;
      }
      if (face.dizzy) {
        armL = 0.9 + Math.sin(t * 5) * 0.3;
        armR = -0.9 + Math.sin(t * 5) * 0.3;
      }
      rig.armL.rotation.z = armL;
      rig.armR.rotation.z = armR;
      if (!walking) rig.armR.rotation.x = armRx;

      // Head: idle sway, curious tilt, nod / shake / laugh / think, dizzy circles.
      let hx = Math.sin(t * 1.3) * 0.03;
      let hy = 0;
      let hz = Math.sin(t * 0.7) * 0.04 + (face.expression === "curious" ? 0.22 : 0);
      if (g === "nod" || g === "laugh") hx += Math.sin(k * Math.PI * 4) * 0.25;
      if (g === "shake_head") hy += Math.sin(k * Math.PI * 5) * 0.4;
      if (g === "think") hz += 0.2;
      if (face.expression === "sadness") hx += 0.18;
      if (face.dizzy) {
        hx += Math.sin(t * 7) * 0.15;
        hz += Math.cos(t * 7) * 0.15;
      }
      rig.head.rotation.set(hx, hy, hz);
      rig.stars.visible = face.dizzy;
      rig.stars.rotation.y = t * 4;

      // Ears: mood lift, plus an occasional twitch of one ear.
      if (t > earTwitch.at + 0.25) earTwitch = { side: Math.random() < 0.5 ? 1 : -1, at: t + 3 + Math.random() * 4 };
      const twitch = t > earTwitch.at && t < earTwitch.at + 0.25 ? Math.sin(((t - earTwitch.at) / 0.25) * Math.PI) * 0.35 : 0;
      const floppy = floppyEars(look);
      for (const [ear, side] of [
        [rig.earL, 1],
        [rig.earR, -1],
      ] as const) {
        const up = mood.ears + (earTwitch.side === side ? twitch : 0);
        // Upright ears tilt outward when drooping; floppy ears swing out when perky.
        ear.rotation.z = floppy ? side * (up * 0.8 + (walking ? Math.sin(walkPhase * 2) * 0.1 : 0)) : side * -up * 0.9;
        ear.rotation.x = floppy ? 0 : -Math.min(0, up) * 0.6;
      }

      // Tail: wag speed and size follow the mood.
      wagPhase += dt * mood.wagSpeed;
      rig.tail.forEach((seg, i) => {
        seg.rotation.z = Math.sin(wagPhase - i * 0.5) * mood.wagSize * (i === 0 ? 1 : 0.6);
      });

      // Blink.
      blinkIn -= dt;
      if (blinkIn <= 0 && blinkT < 0) blinkT = 0;
      if (blinkT >= 0) {
        blinkT += dt;
        if (blinkT > 0.14) {
          blinkT = -1;
          blinkIn = BLINK_EVERY_S[0] + Math.random() * (BLINK_EVERY_S[1] - BLINK_EVERY_S[0]);
        }
      }
      face.blink = blinkT >= 0 && !face.dizzy;

      // Eyes: pupils look at the camera with random darts; lids and brows act the mood.
      if (t > dart.until) {
        const still = Math.random() < 0.45;
        dart.x = still ? 0 : (Math.random() - 0.5) * 0.8;
        dart.y = still ? 0 : (Math.random() - 0.5) * 0.5;
        dart.until = t + 0.4 + Math.random() * 2.2;
      }
      const ease = Math.min(1, dt * 18);
      rig.eyes.forEach((eye, i) => {
        let yaw = 0;
        let pitch = 0;
        if (lookTarget) {
          lookTarget.getWorldPosition(tmp);
          eye.group.worldToLocal(tmp);
          yaw = Math.atan2(tmp.x, tmp.z);
          pitch = -Math.atan2(tmp.y, Math.hypot(tmp.x, tmp.z));
        }
        if (face.expression === "sadness") pitch += 0.35; // look down
        yaw = THREE.MathUtils.clamp(yaw + dart.x, -0.6, 0.6);
        pitch = THREE.MathUtils.clamp(pitch + dart.y, -0.5, 0.5);
        eye.pupil.rotation.y += (yaw - eye.pupil.rotation.y) * ease;
        eye.pupil.rotation.x += (pitch - eye.pupil.rotation.x) * ease;
        eye.pupilDisc.scale.setScalar(eye.radius * acting.pupil);
        eye.pupil.visible = !face.dizzy;
        eye.cross.visible = face.dizzy;
        eye.cross.rotation.z = face.dizzy ? t * 3 * eye.side : 0;

        const j = eye.side > 0 ? 0 : 1;
        const rest = Math.min(Math.PI / 2 - 0.35, acting.lid[j] + eye.lidBias);
        const lidWant = face.blink ? Math.PI / 2 : face.dizzy ? -0.4 : rest;
        lids[i] += (lidWant - lids[i]) * Math.min(1, dt * (face.blink ? 40 : 12));
        eye.lid.rotation.x = lids[i];

        const tilt = face.dizzy ? Math.sin(t * 6 + i) * 0.4 : acting.tilt[j];
        const raise = (face.dizzy ? 0.02 : acting.lift[j]) + (g === "laugh" || g === "hop" ? 0.012 : 0);
        eye.brow.rotation.z = Math.PI / 2 + eye.side * tilt;
        eye.brow.position.copy(eye.browBase).setY(eye.browBase.y + raise);
      });

      // Talk.
      speakLeft = Math.max(0, speakLeft - dt);
      face.mouthOpen = speakLeft > 0 && Math.sin(t * 22) > 0;
      redraw();
    },
    setEmotion(emotion) {
      face.expression = EMOTION_TO_FACE[emotion] ?? "neutral";
      redraw();
    },
    playGesture(name): GesturePlayback {
      if (name === "dizzy") {
        dizzyUntil = t + DIZZY_SECONDS;
        face.dizzy = true;
        return "procedural";
      }
      if (name in GESTURE_SECONDS) {
        gesture = { name, t: 0 };
        if (name === "laugh") face.expression = "joy";
        if (name === "hop") {
          // Poke it too many times and it gets dizzy.
          hops = [...hops.filter((h) => t - h < DIZZY_WINDOW_S), t];
          if (hops.length >= DIZZY_TAPS) {
            hops = [];
            dizzyUntil = t + DIZZY_SECONDS;
            face.dizzy = true;
          }
        }
        return "procedural";
      }
      return "none";
    },
    speak(seconds) {
      speakLeft = Math.min(6, seconds);
    },
    headTop(v) {
      return rig.top.getWorldPosition(v);
    },
    lookAt(target) {
      lookTarget = target;
    },
    dispose() {
      disposeTree(rig.root);
      texture?.dispose();
    },
  };
  return avatar;
}

function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => {
        (x as THREE.MeshToonMaterial).map?.dispose();
        x.dispose();
      });
    }
  });
}

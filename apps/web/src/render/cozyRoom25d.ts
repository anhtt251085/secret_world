/**
 * v2.0: the cozy starter room (`room.cozy.v1`) as a painted 2.5D scene.
 *
 * Walls and floor are flat planes with illustrated textures (painted light, shade and details), the
 * furniture and toys are painted cut-out cards that stand on the floor and always face the camera, and
 * the camera holds one three-quarter view (zoom only). It is drawn unlit, like an illustration, to match
 * the chibi cut-out characters. Walking rules (the server's grid, A* routes) are the same as the 3D room.
 * The art is drawn in code to fix structure and scale; an illustrator's paintings replace it piece by piece.
 */
import * as THREE from "three";
import type { CameraSpec, Environment, Mood } from "./environment";
import { COZY_MOOD, cozyWalking, WALL_H } from "./cozyRoom";
import { shadeCanvas, type VolumeOptions } from "./volume";

export const PX = 256; // texture pixels per metre
export const WINDOW = { x: 0, w: 1.7, bottom: 0.8, top: 2.0 };
export const DOOR = { z: 1.5, w: 0.95, h: 1.85 };

/** One fixed three-quarter view; the player can zoom but not orbit. */
export const COZY25_CAMERA: CameraSpec = {
  follow: false,
  fov: 34,
  start: [2.75, 3.75, 6.75],
  target: [-0.3, 0.55, -0.35],
  minDistance: 5.2,
  maxDistance: 10.5,
  minPolar: 0.98,
  maxPolar: 1.02,
  azimuth: [0.39, 0.39],
};

export type Owned = { dispose(): void };
export type Ctx = CanvasRenderingContext2D;

export function painted(w: number, h: number, draw: (g: Ctx, w: number, h: number) => void, owned: Owned[]): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (g) draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  owned.push(t);
  return t;
}

export function flat(map: THREE.Texture | null, owned: Owned[], opts: THREE.MeshBasicMaterialParameters = {}) {
  const m = new THREE.MeshBasicMaterial({ map, toneMapped: false, ...opts });
  owned.push(m);
  return m;
}

export function plane(w: number, h: number, mat: THREE.Material, owned: Owned[]): THREE.Mesh {
  const g = new THREE.PlaneGeometry(w, h);
  owned.push(g);
  return new THREE.Mesh(g, mat);
}

export const rr = (g: Ctx, x: number, y: number, w: number, h: number, r: number) => {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
};
export const vgrad = (g: Ctx, y0: number, y1: number, stops: [number, string][]) => {
  const gr = g.createLinearGradient(0, y0, 0, y1);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
};
export const OUTLINE = "#8a5a5e";

// ---- painted walls and floor ------------------------------------------------------------------------

function paintWallpaper(g: Ctx, w: number, h: number, base: string, dots: string, stripes: boolean) {
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  if (stripes) {
    g.fillStyle = dots;
    for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 22, h);
  } else {
    g.fillStyle = dots;
    for (let y = 30, row = 0; y < h; y += 52, row++)
      for (let x = row % 2 ? 26 : 0; x < w; x += 52) {
        // tiny hearts
        g.beginPath();
        g.moveTo(x, y + 4);
        g.bezierCurveTo(x - 7, y - 2, x - 3, y - 8, x, y - 3);
        g.bezierCurveTo(x + 3, y - 8, x + 7, y - 2, x, y + 4);
        g.fill();
      }
  }
}

function paintWainscot(g: Ctx, w: number, h: number) {
  const top = h - 0.7 * PX;
  g.fillStyle = "#bfe6d6";
  g.fillRect(0, top, w, h - top);
  g.strokeStyle = "rgba(80,140,120,0.25)";
  g.lineWidth = 3;
  for (let x = 40; x < w; x += 96) {
    rr(g, x, top + 26, 70, 0.7 * PX - 70, 10);
    g.stroke();
  }
  g.fillStyle = "#ffffff";
  g.fillRect(0, top - 10, w, 22);
  g.fillStyle = "rgba(0,0,0,0.06)";
  g.fillRect(0, top + 12, w, 6);
  // baseboard
  g.fillStyle = "#fff7f2";
  g.fillRect(0, h - 26, w, 26);
}

export function paintShade(g: Ctx, w: number, h: number, side: "left" | "right" | null, amount: number) {
  // ceiling and floor contact shadows, plus a corner shadow
  g.fillStyle = vgrad(g, 0, 60, [
    [0, "rgba(120,70,90,0.18)"],
    [1, "rgba(120,70,90,0)"],
  ]);
  g.fillRect(0, 0, w, 60);
  g.fillStyle = vgrad(g, h - 50, h, [
    [0, "rgba(120,70,90,0)"],
    [1, "rgba(120,70,90,0.16)"],
  ]);
  g.fillRect(0, h - 50, w, 50);
  if (side) {
    const x0 = side === "left" ? 0 : w - 120;
    const gr = g.createLinearGradient(side === "left" ? 0 : w, 0, side === "left" ? 120 : w - 120, 0);
    gr.addColorStop(0, "rgba(120,70,90,0.22)");
    gr.addColorStop(1, "rgba(120,70,90,0)");
    g.fillStyle = gr;
    g.fillRect(x0, 0, 120, h);
  }
  if (amount) {
    g.fillStyle = `rgba(120,80,120,${amount})`;
    g.fillRect(0, 0, w, h);
  }
}

function paintWindow(g: Ctx, cx: number, h: number, mood: Mood) {
  const x0 = cx - (WINDOW.w / 2) * PX;
  const y0 = h - WINDOW.top * PX;
  const ww = WINDOW.w * PX;
  const wh = (WINDOW.top - WINDOW.bottom) * PX;
  // sky, sun, clouds, hills
  g.save();
  rr(g, x0, y0, ww, wh, 26);
  g.clip();
  g.fillStyle = vgrad(g, y0, y0 + wh, [
    [0, mood.sky[0]],
    [0.6, mood.sky[1]],
    [1, mood.sky[2]],
  ]);
  g.fillRect(x0, y0, ww, wh);
  g.fillStyle = "rgba(255,244,200,0.9)";
  g.beginPath();
  g.arc(x0 + ww * 0.78, y0 + wh * 0.28, 34, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#ffffff";
  for (const [x, y, s] of [
    [0.22, 0.25, 1],
    [0.55, 0.15, 0.8],
    [0.4, 0.42, 0.7],
  ]) {
    for (const [dx, dy, r] of [
      [0, 0, 26],
      [26, -10, 22],
      [50, 2, 20],
      [-22, 6, 18],
    ]) {
      g.beginPath();
      g.arc(x0 + ww * x + dx * s, y0 + wh * y + dy * s, r * s, 0, Math.PI * 2);
      g.fill();
    }
  }
  const hill = (y: number, c: string, amp: number, ph: number) => {
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(x0, y0 + wh);
    for (let x = 0; x <= ww; x += 8) g.lineTo(x0 + x, y0 + y + Math.sin(x / 70 + ph) * amp);
    g.lineTo(x0 + ww, y0 + wh);
    g.fill();
  };
  hill(wh * 0.72, "#bfe9b4", 14, 1);
  hill(wh * 0.82, "#8fd69a", 10, 3);
  // little trees
  g.fillStyle = "#5fbf7a";
  for (const tx of [0.15, 0.3, 0.62, 0.85]) {
    g.beginPath();
    g.arc(x0 + ww * tx, y0 + wh * 0.8, 14, 0, Math.PI * 2);
    g.fill();
  }
  // glass sheen
  g.fillStyle = "rgba(255,255,255,0.25)";
  g.beginPath();
  g.moveTo(x0 + 30, y0 + wh);
  g.lineTo(x0 + 120, y0);
  g.lineTo(x0 + 170, y0);
  g.lineTo(x0 + 80, y0 + wh);
  g.fill();
  g.restore();
  // frame and mullions
  g.lineWidth = 16;
  g.strokeStyle = "#ffffff";
  rr(g, x0, y0, ww, wh, 26);
  g.stroke();
  g.lineWidth = 10;
  g.beginPath();
  g.moveTo(cx, y0);
  g.lineTo(cx, y0 + wh);
  g.moveTo(x0, y0 + wh * 0.45);
  g.lineTo(x0 + ww, y0 + wh * 0.45);
  g.stroke();
  g.lineWidth = 3;
  g.strokeStyle = OUTLINE;
  rr(g, x0 - 8, y0 - 8, ww + 16, wh + 16, 32);
  g.stroke();
  // sill
  g.fillStyle = "#ffffff";
  rr(g, x0 - 30, y0 + wh + 4, ww + 60, 22, 10);
  g.fill();
  g.strokeStyle = OUTLINE;
  g.stroke();
  // curtains with folds and tie-backs
  for (const s of [-1, 1]) {
    const edge = s < 0 ? x0 - 40 : x0 + ww + 40;
    const inner = s < 0 ? x0 + 46 : x0 + ww - 46;
    g.fillStyle = "#ff9fbf";
    g.beginPath();
    g.moveTo(edge, y0 - 50);
    g.lineTo(inner, y0 - 50);
    g.quadraticCurveTo(inner - s * 10, y0 + wh * 0.4, edge + s * 4, y0 + wh * 0.55);
    g.quadraticCurveTo(edge - s * 20, y0 + wh * 0.8, edge - s * 6, y0 + wh + 40);
    g.lineTo(edge - s * 26, y0 + wh + 40);
    g.lineTo(edge - s * 26, y0 - 50);
    g.closePath();
    g.fill();
    g.strokeStyle = "rgba(200,80,120,0.35)";
    g.lineWidth = 3;
    for (let k = 1; k < 4; k++) {
      g.beginPath();
      g.moveTo(edge - s * 20 + ((inner - edge) * k) / 5, y0 - 40);
      g.quadraticCurveTo(edge + ((inner - edge) * k) / 8, y0 + wh * 0.4, edge - s * 8, y0 + wh * 0.55);
      g.stroke();
    }
    g.fillStyle = "#ffd36b";
    g.beginPath();
    g.arc(edge + s * 2, y0 + wh * 0.55, 9, 0, Math.PI * 2);
    g.fill();
  }
  // valance with scallops
  g.fillStyle = "#ffb8cf";
  g.beginPath();
  g.moveTo(x0 - 70, y0 - 70);
  g.lineTo(x0 + ww + 70, y0 - 70);
  g.lineTo(x0 + ww + 70, y0 - 30);
  for (let x = x0 + ww + 70; x > x0 - 70; x -= 40) g.quadraticCurveTo(x - 20, y0 - 5, x - 40, y0 - 30);
  g.closePath();
  g.fill();
  g.strokeStyle = OUTLINE;
  g.lineWidth = 3;
  g.stroke();
}

function paintFairyLights(g: Ctx, w: number) {
  const cols = ["#ffd36b", "#ff9fbf", "#a9dcff", "#b9ecd6", "#d8c4ff"];
  g.strokeStyle = "rgba(120,90,90,0.5)";
  g.lineWidth = 2;
  g.beginPath();
  for (let x = 0; x <= w; x += 6) g.lineTo(x, 34 + Math.abs(Math.sin((x / w) * Math.PI * 4)) * 26);
  g.stroke();
  for (let i = 0, x = 30; x < w; x += 58, i++) {
    const y = 34 + Math.abs(Math.sin((x / w) * Math.PI * 4)) * 26 + 8;
    g.fillStyle = cols[i % cols.length];
    g.shadowColor = cols[i % cols.length];
    g.shadowBlur = 14;
    g.beginPath();
    g.ellipse(x, y, 6, 9, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.shadowBlur = 0;
}

function paintShelf(g: Ctx, x: number, y: number) {
  g.fillStyle = "#e8b98c";
  rr(g, x, y, 220, 18, 6);
  g.fill();
  g.strokeStyle = OUTLINE;
  g.lineWidth = 3;
  g.stroke();
  const books = ["#a9dcff", "#ffd36b", "#ff9fbf", "#b9ecd6"];
  books.forEach((c, i) => {
    g.fillStyle = c;
    rr(g, x + 16 + i * 22, y - 56 + (i % 2) * 8, 18, 56 - (i % 2) * 8, 4);
    g.fill();
    g.stroke();
  });
  // pot plant
  g.fillStyle = "#ffcfa8";
  rr(g, x + 140, y - 34, 44, 34, 8);
  g.fill();
  g.stroke();
  g.fillStyle = "#7fcf8f";
  for (const [dx, dy, r] of [
    [162, -52, 18],
    [146, -44, 13],
    [180, -44, 13],
  ]) {
    g.beginPath();
    g.arc(x + dx, y + dy, r, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
}

function paintFrame(g: Ctx, x: number, y: number) {
  g.fillStyle = "#ffffff";
  rr(g, x, y, 110, 130, 10);
  g.fill();
  g.strokeStyle = "#e8b98c";
  g.lineWidth = 10;
  g.stroke();
  g.fillStyle = "#d8c4ff";
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? 16 : 36;
    g.lineTo(x + 55 + Math.cos(a) * r, y + 68 + Math.sin(a) * r);
  }
  g.fill();
}

function paintClock(g: Ctx, x: number, y: number) {
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.arc(x, y, 46, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "#e8b98c";
  g.lineWidth = 10;
  g.stroke();
  g.strokeStyle = OUTLINE;
  g.lineWidth = 5;
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x, y - 28);
  g.moveTo(x, y);
  g.lineTo(x + 20, y + 6);
  g.stroke();
}

export function paintDoor(g: Ctx, cx: number, h: number) {
  const dw = DOOR.w * PX;
  const dh = DOOR.h * PX;
  const x0 = cx - dw / 2;
  const y0 = h - dh;
  g.fillStyle = "#ffffff";
  rr(g, x0 - 18, y0 - 18, dw + 36, dh + 18, 20);
  g.fill();
  g.fillStyle = "#a9d4f5";
  rr(g, x0, y0, dw, dh, 14);
  g.fill();
  g.strokeStyle = OUTLINE;
  g.lineWidth = 3;
  g.stroke();
  g.strokeStyle = "rgba(60,100,140,0.25)";
  g.lineWidth = 4;
  rr(g, x0 + 26, y0 + dh * 0.45, dw - 52, dh * 0.45, 10);
  g.stroke();
  g.fillStyle = "#fff6e8";
  g.beginPath();
  g.arc(cx, y0 + dh * 0.22, 36, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "#ffffff";
  g.lineWidth = 8;
  g.stroke();
  g.fillStyle = "#ffd36b";
  g.beginPath();
  g.arc(x0 + dw - 34, y0 + dh * 0.55, 10, 0, Math.PI * 2);
  g.fill();
}

function paintFloor(g: Ctx, w: number, h: number) {
  const plank = 0.32 * PX;
  for (let i = 0, y = 0; y < h; y += plank, i++) {
    g.fillStyle = i % 2 ? "#f2c9a0" : "#eebf93";
    g.fillRect(0, y, w, plank);
    g.fillStyle = "rgba(150,90,50,0.18)";
    g.fillRect(0, y, w, 3);
    for (let x = ((i * 397) % 600) - 600; x < w; x += 600) g.fillRect(x, y, 3, plank);
    g.strokeStyle = "rgba(150,90,50,0.07)";
    g.lineWidth = 2;
    for (let k = 0; k < 3; k++) {
      g.beginPath();
      const yy = y + 18 + k * 22;
      g.moveTo(0, yy);
      for (let x = 0; x < w; x += 40) g.lineTo(x, yy + Math.sin(x / 90 + i + k) * 3);
      g.stroke();
    }
  }
  // sunlight from the window (back wall, centre)
  g.save();
  g.globalCompositeOperation = "lighter";
  // Stacked, narrowing layers: the beam is brightest in its middle and its sides fade out (no hard edges).
  const LAYERS = 7;
  for (let i = 0; i < LAYERS; i++) {
    const inset = (i / LAYERS) * 0.55 * PX;
    const sun = g.createLinearGradient(0, 0, 0, h * 0.55);
    sun.addColorStop(0, `rgba(255,240,200,${0.35 / LAYERS})`);
    sun.addColorStop(1, "rgba(255,240,200,0)");
    g.fillStyle = sun;
    g.beginPath();
    g.moveTo(w / 2 - 0.9 * PX + inset, 0);
    g.lineTo(w / 2 + 0.9 * PX - inset, 0);
    g.lineTo(w / 2 + 1.6 * PX - inset * 1.4, h * 0.55);
    g.lineTo(w / 2 - 0.2 * PX + inset * 1.4, h * 0.55);
    g.fill();
  }
  g.restore();
  // round rug
  const cx = w / 2 + 0.1 * PX;
  const cy = h / 2 + 0.3 * PX;
  const rings = ["#c7f0dc", "#fff4ea", "#ffb3c8", "#fff4ea", "#d8c4ff"];
  g.fillStyle = "rgba(120,70,90,0.12)";
  g.beginPath();
  g.ellipse(cx + 8, cy + 10, 1.25 * PX, 1.25 * PX, 0, 0, Math.PI * 2);
  g.fill();
  rings.forEach((c, i) => {
    g.fillStyle = c;
    g.beginPath();
    g.arc(cx, cy, (1.22 - i * 0.24) * PX, 0, Math.PI * 2);
    g.fill();
  });
  g.strokeStyle = "rgba(255,255,255,0.7)";
  g.setLineDash([10, 12]);
  g.lineWidth = 4;
  g.beginPath();
  g.arc(cx, cy, 1.12 * PX, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);
  // contact shadow along the back and left walls (ambient occlusion, painted)
  const back = g.createLinearGradient(0, 0, 0, 0.5 * PX);
  back.addColorStop(0, "rgba(120,70,90,0.22)");
  back.addColorStop(1, "rgba(120,70,90,0)");
  g.fillStyle = back;
  g.fillRect(0, 0, w, 0.5 * PX);
  const left = g.createLinearGradient(0, 0, 0.5 * PX, 0);
  left.addColorStop(0, "rgba(120,70,90,0.2)");
  left.addColorStop(1, "rgba(120,70,90,0)");
  g.fillStyle = left;
  g.fillRect(0, 0, 0.5 * PX, h);
  // a soft vignette toward the open sides
  const v = g.createRadialGradient(w * 0.4, h * 0.4, w * 0.3, w * 0.5, h * 0.5, w * 0.75);
  v.addColorStop(0, "rgba(255,230,220,0)");
  v.addColorStop(1, "rgba(255,200,210,0.25)");
  g.fillStyle = v;
  g.fillRect(0, 0, w, h);
}

/**
 * What a painted room looks like: its two walls (window and door included), its floor, the diorama's cut
 * edge and, optionally, something drifting in the air. Every theme shares the same layout space, walking
 * rules and furniture cards, so a room can switch themes without moving anything.
 */
export interface RoomTheme {
  id: string;
  /** Back wall, canvas `w` x `h` px (PX per metre); the window is centred, WINDOW gives its size. */
  back(g: Ctx, w: number, h: number, mood: Mood): void;
  /** Left wall: canvas left is the front of the room; `doorX` is the door's centre in px. */
  left(g: Ctx, w: number, h: number, mood: Mood, doorX: number): void;
  floor(g: Ctx, w: number, h: number): void;
  /** Cut edge of the diorama, top to bottom. */
  edge: [string, string];
  particles?: ParticleSpec;
}

/** Things drifting in the room's air: petals, bubbles, snow past the window, sparkles. */
export interface ParticleSpec {
  kind: "petal" | "bubble" | "snow" | "sparkle" | "firefly" | "leaf" | "sprinkle";
  colors: string[];
  count: number;
  /** Metres per second, down (positive) or up (negative). */
  fall: number;
  /** Sprite size in metres. */
  size: number;
  /** Side-to-side sway in metres. */
  sway?: number;
  /** Where they live, in room fractions [x0, x1, y0, y1, z0, z1] (x/z from -0.5 to 0.5, y from 0 to 1). */
  box?: [number, number, number, number, number, number];
  /** Glowing sprites, blended additively and twinkling. */
  glow?: boolean;
}

export const COZY_THEME: RoomTheme = {
  id: "cozy",
  back(g, w, h, mood) {
    paintWallpaper(g, w, h, "#fff0e6", "#ffe0d6", false);
    paintWainscot(g, w, h);
    paintWindow(g, w / 2 + WINDOW.x * PX, h, mood);
    paintShelf(g, w / 2 - 2.2 * PX, h - 1.55 * PX);
    paintFrame(g, w / 2 + 1.25 * PX, h - 1.95 * PX);
    paintClock(g, w / 2 + 2.3 * PX, h - 1.75 * PX);
    paintFairyLights(g, w);
    paintShade(g, w, h, "left", 0);
  },
  left(g, w, h, _mood, doorX) {
    paintWallpaper(g, w, h, "#ffe6ea", "#ffd9e0", true);
    paintWainscot(g, w, h);
    paintDoor(g, doorX, h);
    paintFrame(g, w / 2 + 0.6 * PX, h - 1.9 * PX);
    paintShade(g, w, h, "right", 0.06);
  },
  floor: paintFloor,
  edge: ["#f7c6d4", "#e9a9bd"],
};

function buildShell(width: number, depth: number, mood: Mood, theme: RoomTheme, owned: Owned[]): THREE.Group {
  const shell = new THREE.Group();
  shell.name = `room.${theme.id}.v2:shell`;
  const hw = width / 2;
  const hd = depth / 2;

  const floor = plane(width, depth, flat(painted(width * PX, depth * PX, theme.floor, owned), owned), owned);
  floor.rotation.x = -Math.PI / 2;
  floor.name = "col_floor";
  shell.add(floor);

  const backTex = painted(width * PX, WALL_H * PX, (g, w, h) => theme.back(g, w, h, mood), owned);
  const back = plane(width, WALL_H, flat(backTex, owned), owned);
  back.position.set(0, WALL_H / 2, -hd);
  back.name = "wall_back";
  shell.add(back);

  // Left wall: canvas left is the front of the room (z = +hd), right is the back corner.
  const leftTex = painted(depth * PX, WALL_H * PX, (g, w, h) => theme.left(g, w, h, mood, (hd - DOOR.z) * PX), owned);
  const left = plane(depth, WALL_H, flat(leftTex, owned), owned);
  left.rotation.y = Math.PI / 2;
  left.position.set(-hw, WALL_H / 2, 0);
  left.name = "wall_left";
  shell.add(left);

  // The diorama's cut edge: a soft base under the floor's open sides.
  const edgeTex = painted(256, 64, (g, w, h) => {
    g.fillStyle = vgrad(g, 0, h, [
      [0, theme.edge[0]],
      [1, theme.edge[1]],
    ]);
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, w, 8);
  }, owned);
  const front = plane(width, 0.3, flat(edgeTex, owned), owned);
  front.position.set(0, -0.15, hd);
  shell.add(front);
  const right = plane(depth, 0.3, flat(edgeTex, owned, { color: 0xeedde3 }), owned);
  right.rotation.y = Math.PI / 2;
  right.position.set(hw, -0.15, 0);
  shell.add(right);
  return shell;
}

// ---- painted furniture cards ----------------------------------------------------------------------

/** Card art per catalog item: SVG drawn in a view box, shown `w` metres wide, standing on the floor. */
export interface CardArt {
  w: number;
  h: number;
  box: [number, number];
  svg: string;
}

const O = `stroke="${OUTLINE}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"`;

export const CARD_ART: Record<string, CardArt> = {
  bed_basic: {
    w: 1.9,
    h: 1.35,
    box: [380, 270],
    svg: `<path d="M48 150V64Q48 22 92 22H288Q332 22 332 64V150Z" fill="#ffcfa8" ${O}/>
<path d="M190 58c-14-14-34 0-20 16l20 18 20-18c14-16-6-30-20-16z" fill="#ff9fbf" ${O}/>
<path d="M30 168L62 118H340L360 168Z" fill="#fff6e8" ${O}/>
<rect x="110" y="104" width="150" height="34" rx="16" fill="#ffffff" ${O}/>
<path d="M26 182Q24 150 50 140H352Q366 150 364 182Z" fill="#d8c4ff" ${O}/>
<path d="M60 150Q190 136 344 150" fill="none" stroke="#ffffff" stroke-width="5" opacity=".6"/>
<rect x="22" y="180" width="346" height="58" rx="18" fill="#e8b98c" ${O}/>
<path d="M40 200H352" stroke="#c98f62" stroke-width="4" opacity=".5"/>
<rect x="34" y="236" width="20" height="22" rx="6" fill="#c98f62" ${O}/><rect x="336" y="236" width="20" height="22" rx="6" fill="#c98f62" ${O}/>`,
  },
  chair_wood: {
    w: 0.85,
    h: 0.95,
    box: [170, 190],
    svg: `<path d="M28 110V58Q28 14 85 14Q142 14 142 58V110Z" fill="#b9ecd6" ${O}/>
<path d="M44 96V62Q44 32 85 32Q126 32 126 62V96Z" fill="#a6e0c8"/>
<rect x="24" y="104" width="122" height="54" rx="24" fill="#b9ecd6" ${O}/>
<ellipse cx="85" cy="108" rx="48" ry="16" fill="#fff6e8" ${O}/>
<rect x="10" y="84" width="32" height="70" rx="16" fill="#a6e0c8" ${O}/><rect x="128" y="84" width="32" height="70" rx="16" fill="#a6e0c8" ${O}/>
<rect x="36" y="156" width="14" height="22" rx="5" fill="#c98f62" ${O}/><rect x="120" y="156" width="14" height="22" rx="5" fill="#c98f62" ${O}/>`,
  },
  lamp_moon: {
    w: 0.6,
    h: 1.65,
    box: [120, 330],
    svg: `<circle cx="60" cy="70" r="56" fill="#fff2c4" opacity=".45"/>
<path d="M60 26A40 40 0 1 0 98 82A32 32 0 1 1 60 26Z" fill="#ffe39a" ${O}/>
<circle cx="52" cy="66" r="5" fill="#f2c96a"/><circle cx="44" cy="88" r="3.5" fill="#f2c96a"/>
<rect x="56" y="108" width="8" height="196" rx="4" fill="#ffffff" ${O}/>
<ellipse cx="60" cy="310" rx="34" ry="12" fill="#c98f62" ${O}/>`,
  },
  sofa_cloud: {
    w: 1.6,
    h: 1.0,
    box: [320, 200],
    svg: `<g fill="#ffffff" ${O}><circle cx="96" cy="70" r="50"/><circle cx="170" cy="54" r="56"/><circle cx="240" cy="72" r="48"/></g>
<g fill="#ffffff" ${O}><ellipse cx="68" cy="138" rx="56" ry="46"/><ellipse cx="160" cy="142" rx="64" ry="48"/><ellipse cx="252" cy="138" rx="56" ry="46"/></g>
<path d="M30 150Q160 190 292 150" fill="none" stroke="#dbe8ff" stroke-width="10" stroke-linecap="round"/>
<ellipse cx="120" cy="118" rx="22" ry="8" fill="#eaf2ff"/><ellipse cx="220" cy="118" rx="22" ry="8" fill="#eaf2ff"/>`,
  },
  book_picture: {
    w: 0.5,
    h: 0.5,
    box: [100, 100],
    svg: `<ellipse cx="50" cy="66" rx="38" ry="26" fill="#ffcfa8" ${O}/><path d="M12 62Q50 78 88 62" fill="none" stroke="#f2b083" stroke-width="4"/>
<path d="M50 44Q32 34 16 42V54Q32 46 50 56Q68 46 84 54V42Q68 34 50 44Z" fill="#ffffff" ${O}/>
<path d="M50 44V56" stroke="${OUTLINE}" stroke-width="3"/><circle cx="34" cy="46" r="4" fill="#ff9fbf"/><circle cx="66" cy="46" r="4" fill="#a9dcff"/>`,
  },
  novel_stars: {
    w: 0.5,
    h: 0.62,
    box: [100, 124],
    svg: `<ellipse cx="50" cy="92" rx="38" ry="24" fill="#d8c4ff" ${O}/>
<rect x="24" y="62" width="52" height="14" rx="4" fill="#a9dcff" ${O}/><rect x="28" y="48" width="46" height="14" rx="4" fill="#ffd36b" ${O}/><rect x="26" y="34" width="48" height="14" rx="4" fill="#ff9fbf" ${O}/>
<path d="M50 6l5 10 11 2-8 8 2 11-10-5-10 5 2-11-8-8 11-2z" fill="#ffd36b" ${O}/>`,
  },
  ball_red: {
    w: 0.32,
    h: 0.32,
    box: [64, 64],
    svg: `<circle cx="32" cy="32" r="26" fill="#ff7a8a" ${O}/><path d="M8 26Q32 44 56 26" fill="none" stroke="#ffffff" stroke-width="7"/><ellipse cx="22" cy="20" rx="7" ry="4" fill="#ffffff" opacity=".7"/>`,
  },
  _generic: {
    w: 0.6,
    h: 0.6,
    box: [120, 120],
    svg: `<rect x="16" y="46" width="88" height="66" rx="10" fill="#ffcfa8" ${O}/><rect x="10" y="32" width="100" height="22" rx="8" fill="#ffb3c8" ${O}/>
<path d="M60 32V112" stroke="#ff9fbf" stroke-width="12"/><path d="M60 32C40 6 22 22 44 32M60 32C80 6 98 22 76 32" fill="#ff9fbf" ${O}/>`,
  },
};

export function cardSvg(art: CardArt): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${art.box[0] * 2}" height="${art.box[1] * 2}" viewBox="0 0 ${art.box[0]} ${art.box[1]}">${art.svg}</svg>`;
}

const UP = new THREE.Vector3(0, 1, 0);

/**
 * One texture per card art and environment (scenery repeats the same tree many times): the SVG is drawn
 * once, given volume (soft cel-shaded rounding, see volume.ts) and shared by every card that uses it.
 */
const cardTextures = new WeakMap<Owned[], Map<string, Promise<THREE.CanvasTexture>>>();
export function cardTexture(art: CardArt, owned: Owned[], volume: VolumeOptions | false = {}): Promise<THREE.CanvasTexture> {
  let cache = cardTextures.get(owned);
  if (!cache) cardTextures.set(owned, (cache = new Map()));
  const key = `${volume ? JSON.stringify(volume) : "flat"}|${art.box.join("x")}|${art.svg}`;
  let tex = cache.get(key);
  if (!tex) {
    tex = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = art.box[0] * 2;
        c.height = art.box[1] * 2;
        c.getContext("2d", { willReadFrequently: true })?.drawImage(img, 0, 0, c.width, c.height);
        if (volume) shadeCanvas(c, volume);
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        owned.push(t);
        resolve(t);
      };
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cardSvg(art))}`;
    });
    cache.set(key, tex);
  }
  return tex;
}

/** Whether a card is painted (not see-through) where a ray hit it, so taps go through its empty corners. */
export function opaqueAt(mesh: THREE.Mesh, uv: THREE.Vector2 | undefined): boolean {
  const map = (mesh.material as THREE.MeshBasicMaterial).map;
  const c = map?.image as HTMLCanvasElement | undefined;
  if (!uv || !c?.getContext) return true;
  const x = Math.min(c.width - 1, Math.max(0, Math.floor(uv.x * c.width)));
  const y = Math.min(c.height - 1, Math.max(0, Math.floor((1 - uv.y) * c.height)));
  const a = c.getContext("2d", { willReadFrequently: true })?.getImageData(x, y, 1, 1).data[3];
  return a === undefined || a > 40;
}

const TILT_AXIS = new THREE.Vector3(0, 0, 1);
/**
 * Billboard around the vertical axis: the card faces the camera whatever its parents' rotation is. A card can
 * still lean in its own plane (`card.userData.tilt`, radians), which is how props wobble when touched by magic.
 */
export function faceCamera(card: THREE.Object3D): void {
  const q = new THREE.Quaternion();
  const lean = new THREE.Quaternion();
  const camPos = new THREE.Vector3();
  const here = new THREE.Vector3();
  card.onBeforeRender = (_r, _s, camera) => {
    const parent = card.parent;
    if (!parent) return;
    camera.getWorldPosition(camPos);
    card.getWorldPosition(here);
    const yaw = Math.atan2(camPos.x - here.x, camPos.z - here.z);
    parent.getWorldQuaternion(q).invert();
    card.quaternion.setFromAxisAngle(UP, yaw).premultiply(q);
    const tilt = card.userData.tilt as number | undefined;
    if (tilt) card.quaternion.multiply(lean.setFromAxisAngle(TILT_AXIS, tilt));
    card.updateMatrixWorld();
    card.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, card.matrixWorld);
  };
}

/** A painted cut-out that stands at its footprint and turns to face the camera every frame. */
export function cardProp(sku: string, owned: Owned[]): THREE.Object3D {
  return billboard(CARD_ART[sku] ?? CARD_ART._generic, sku, owned);
}

/** A cut-out card of any art, named `prop:<name>` with its card `card:<name>`, standing on a soft shadow. */
export function billboard(art: CardArt, sku: string, owned: Owned[]): THREE.Object3D {
  const g = new THREE.Group();
  g.name = `prop:${sku}`;
  // Soft painted contact shadow on the floor.
  // Painted round on a square texture and fading to nothing before every edge, so no edge of the texture
  // ever shows; the flat ellipse comes from the plane's shape.
  const shadowTex = painted(128, 128, (c, w, h) => {
    const r = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2 - 2);
    r.addColorStop(0, "rgba(120,60,80,0.32)");
    r.addColorStop(0.55, "rgba(120,60,80,0.18)");
    r.addColorStop(1, "rgba(120,60,80,0)");
    c.fillStyle = r;
    c.fillRect(0, 0, w, h);
  }, owned);
  const shadow = plane(art.w * 1.1, art.w * 0.55, flat(shadowTex, owned, { transparent: true, depthWrite: false }), owned);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.004;
  shadow.renderOrder = 1;
  g.add(shadow);

  const mat = flat(null, owned, { transparent: true, alphaTest: 0.08, side: THREE.DoubleSide });
  mat.visible = false;
  const card = plane(art.w, art.h, mat, owned);
  card.name = `card:${sku}`;
  card.geometry.translate(0, art.h / 2, 0);
  cardTexture(art, owned).then((tex) => {
    mat.map = tex;
    mat.visible = true;
    mat.needsUpdate = true;
  });
  faceCamera(card);
  g.add(card);
  return g;
}

/** Sprite for one particle kind and colour (64 px, drawn once). */
function particleSprite(kind: ParticleSpec["kind"], color: string, owned: Owned[]): THREE.CanvasTexture {
  return painted(64, 64, (g) => {
    g.translate(32, 32);
    g.fillStyle = color;
    g.strokeStyle = color;
    switch (kind) {
      case "petal":
        g.rotate(0.6);
        g.beginPath();
        g.moveTo(0, -24);
        g.bezierCurveTo(20, -14, 18, 16, 0, 24);
        g.bezierCurveTo(-18, 16, -20, -14, 0, -24);
        g.fill();
        g.fillStyle = "rgba(255,255,255,0.5)";
        g.beginPath();
        g.ellipse(-4, -6, 4, 10, 0.2, 0, Math.PI * 2);
        g.fill();
        break;
      case "leaf":
        g.rotate(-0.5);
        g.beginPath();
        g.moveTo(0, -26);
        g.quadraticCurveTo(22, 0, 0, 26);
        g.quadraticCurveTo(-22, 0, 0, -26);
        g.fill();
        g.strokeStyle = "rgba(255,255,255,0.55)";
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(0, -20);
        g.lineTo(0, 22);
        g.stroke();
        break;
      case "bubble":
        g.lineWidth = 4;
        g.beginPath();
        g.arc(0, 0, 24, 0, Math.PI * 2);
        g.stroke();
        g.fillStyle = "rgba(255,255,255,0.18)";
        g.fill();
        g.fillStyle = "rgba(255,255,255,0.9)";
        g.beginPath();
        g.ellipse(-9, -10, 6, 4, -0.6, 0, Math.PI * 2);
        g.fill();
        break;
      case "snow":
        g.lineWidth = 4;
        g.lineCap = "round";
        for (let i = 0; i < 6; i++) {
          g.rotate(Math.PI / 3);
          g.beginPath();
          g.moveTo(0, 0);
          g.lineTo(0, -24);
          g.moveTo(0, -14);
          g.lineTo(7, -20);
          g.moveTo(0, -14);
          g.lineTo(-7, -20);
          g.stroke();
        }
        break;
      case "sprinkle":
        g.rotate(0.8);
        rr(g, -6, -20, 12, 40, 6);
        g.fill();
        break;
      case "sparkle":
      case "firefly": {
        const r = g.createRadialGradient(0, 0, 0, 0, 0, 30);
        r.addColorStop(0, "rgba(255,255,255,1)");
        r.addColorStop(0.25, color);
        r.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = r;
        g.fillRect(-32, -32, 64, 64);
        if (kind === "sparkle") {
          g.fillStyle = "#ffffff";
          g.beginPath();
          g.moveTo(0, -30);
          g.quadraticCurveTo(3, -3, 30, 0);
          g.quadraticCurveTo(3, 3, 0, 30);
          g.quadraticCurveTo(-3, 3, -30, 0);
          g.quadraticCurveTo(-3, -3, 0, -30);
          g.fill();
        }
        break;
      }
    }
  }, owned);
}

/** The room's drifting particles: one point cloud per colour, wrapped round inside their box. */
export function buildParticles(spec: ParticleSpec, width: number, depth: number, owned: Owned[], height = WALL_H) {
  const group = new THREE.Group();
  group.name = `particles:${spec.kind}`;
  const [x0, x1, y0, y1, z0, z1] = spec.box ?? [-0.5, 0.5, 0, 1, -0.5, 0.5];
  const lo = new THREE.Vector3(x0 * width, y0 * height, z0 * depth);
  const hi = new THREE.Vector3(x1 * width, y1 * height, z1 * depth);
  let seed = 1234;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const clouds = spec.colors.map((color) => {
    const n = Math.max(1, Math.round(spec.count / spec.colors.length));
    const pos = new Float32Array(n * 3);
    const phase = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = lo.x + rnd() * (hi.x - lo.x);
      pos[i * 3 + 1] = lo.y + rnd() * (hi.y - lo.y);
      pos[i * 3 + 2] = lo.z + rnd() * (hi.z - lo.z);
      phase[i] = rnd() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    owned.push(geo);
    const mat = new THREE.PointsMaterial({
      map: particleSprite(spec.kind, color, owned),
      size: spec.size,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      alphaTest: spec.glow ? 0 : 0.05,
      blending: spec.glow ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    owned.push(mat);
    const pts = new THREE.Points(geo, mat);
    pts.renderOrder = 5;
    pts.frustumCulled = false;
    group.add(pts);
    return { pos, phase, geo, mat };
  });
  const sway = spec.sway ?? 0.15;
  const update = (dt: number, t: number) => {
    clouds.forEach(({ pos, phase, geo, mat }, k) => {
      for (let i = 0; i < phase.length; i++) {
        const j = i * 3;
        const speed = spec.fall * (0.7 + 0.6 * ((phase[i] * 7) % 1));
        pos[j + 1] -= speed * dt;
        pos[j] += Math.cos(t * 0.9 + phase[i]) * sway * dt;
        pos[j + 2] += Math.sin(t * 0.7 + phase[i] * 1.3) * sway * 0.5 * dt;
        if (pos[j + 1] < lo.y) pos[j + 1] = hi.y;
        if (pos[j + 1] > hi.y) pos[j + 1] = lo.y;
        if (pos[j] < lo.x) pos[j] = hi.x;
        if (pos[j] > hi.x) pos[j] = lo.x;
        if (pos[j + 2] < lo.z) pos[j + 2] = hi.z;
        if (pos[j + 2] > hi.z) pos[j + 2] = lo.z;
      }
      geo.attributes.position.needsUpdate = true;
      if (spec.glow) mat.opacity = 0.55 + 0.45 * Math.sin(t * 2.2 + k * 2.1);
    });
  };
  return { group, update };
}

export function buildCozyRoom25D(width: number, depth: number, mood: Mood = COZY_MOOD, theme: RoomTheme = COZY_THEME): Environment {
  const owned: Owned[] = [];
  const object = new THREE.Group();
  object.name = theme === COZY_THEME ? "environment:room.cozy.v2" : `environment:room.${theme.id}.v2`;
  object.add(buildShell(width, depth, mood, theme, owned));
  const air = theme.particles ? buildParticles(theme.particles, width, depth, owned) : null;
  if (air) object.add(air.group);
  return {
    kind: "room",
    object,
    ...cozyWalking(width, depth),
    piece: () => null,
    lights: [],
    kit: false,
    mood,
    camera: COZY25_CAMERA,
    itemSpread: 1,
    itemProp: (sku: string) => cardProp(sku, owned),
    update: air ? (dt, elapsed) => air.update(dt, elapsed) : undefined,
    dispose() {
      for (const o of owned) o.dispose();
    },
  };
}

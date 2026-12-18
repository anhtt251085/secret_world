/**
 * v2.0: more painted 2.5D rooms. Each is a RoomTheme for the cozy room's shell (see cozyRoom25d.ts):
 * the same layout space, walking rules and furniture cards, with its own walls, window view, door, floor
 * and something drifting in the air. The design notes are in docs/v2_rooms.md.
 *
 * Everything is painted in code on canvases (PX pixels per metre); an illustrator's paintings can replace
 * a theme's painters one at a time.
 */
import type { Mood } from "./environment";
import { DOOR, OUTLINE, PX, paintShade, rr, vgrad, WINDOW, type Ctx, type RoomTheme } from "./cozyRoom25d";

// ---- shared painting helpers ----------------------------------------------------------------------------

type Shape = "rect" | "arch" | "round";
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The window on the back wall (centred), in canvas pixels. */
const windowBox = (w: number, h: number): Box => ({
  x: w / 2 + WINDOW.x * PX - (WINDOW.w / 2) * PX,
  y: h - WINDOW.top * PX,
  w: WINDOW.w * PX,
  h: (WINDOW.top - WINDOW.bottom) * PX,
});
/** The door on the left wall, in canvas pixels. */
const doorBox = (cx: number, h: number): Box => ({ x: cx - (DOOR.w / 2) * PX, y: h - DOOR.h * PX, w: DOOR.w * PX, h: DOOR.h * PX });

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function shapePath(g: Ctx, shape: Shape, b: Box) {
  g.beginPath();
  if (shape === "round") g.ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, 0, 0, Math.PI * 2);
  else if (shape === "arch") {
    const r = b.w / 2;
    g.moveTo(b.x, b.y + b.h);
    g.lineTo(b.x, b.y + r);
    g.arc(b.x + r, b.y + r, r, Math.PI, 0);
    g.lineTo(b.x + b.w, b.y + b.h);
    g.closePath();
  } else g.roundRect(b.x, b.y, b.w, b.h, 22);
}

/** A window or door: the inside painted by `inside` (clipped), then a frame, a dark outline and a soft shadow. */
function opening(g: Ctx, shape: Shape, b: Box, frame: string, inside: (b: Box) => void, frameW = 16) {
  g.save();
  g.fillStyle = "rgba(60,30,50,0.16)";
  g.translate(6, 8);
  shapePath(g, shape, { x: b.x - frameW / 2, y: b.y - frameW / 2, w: b.w + frameW, h: b.h + frameW });
  g.fill();
  g.restore();
  g.save();
  shapePath(g, shape, b);
  g.clip();
  inside(b);
  g.restore();
  g.lineWidth = frameW;
  g.strokeStyle = frame;
  shapePath(g, shape, b);
  g.stroke();
  g.lineWidth = 3;
  g.strokeStyle = OUTLINE;
  shapePath(g, shape, { x: b.x - frameW / 2, y: b.y - frameW / 2, w: b.w + frameW, h: b.h + frameW });
  g.stroke();
}

const circle = (g: Ctx, x: number, y: number, r: number, fill: string) => {
  g.fillStyle = fill;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
};
function starPath(g: Ctx, x: number, y: number, r: number, inner = 0.45, points = 5, rot = 0) {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + rot + (i * Math.PI) / points;
    const rr2 = i % 2 ? r * inner : r;
    g.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2);
  }
  g.closePath();
}
function heartPath(g: Ctx, x: number, y: number, s: number) {
  g.beginPath();
  g.moveTo(x, y + s * 0.9);
  g.bezierCurveTo(x - s * 1.6, y - s * 0.1, x - s * 0.9, y - s * 1.4, x, y - s * 0.5);
  g.bezierCurveTo(x + s * 0.9, y - s * 1.4, x + s * 1.6, y - s * 0.1, x, y + s * 0.9);
  g.closePath();
}
function glow(g: Ctx, x: number, y: number, r: number, color: string, alpha = 0.6) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, color);
  gr.addColorStop(1, "rgba(0,0,0,0)");
  g.save();
  g.globalAlpha = alpha;
  g.globalCompositeOperation = "lighter";
  g.fillStyle = gr;
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.restore();
}
function cloud(g: Ctx, x: number, y: number, s: number, fill: string) {
  for (const [dx, dy, r] of [
    [0, 0, 26],
    [26, -10, 22],
    [50, 2, 20],
    [-22, 6, 18],
  ]) circle(g, x + dx * s, y + dy * s, r * s, fill);
}
/** A five-petal blossom. */
function blossom(g: Ctx, x: number, y: number, r: number, petal: string, centre: string) {
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    circle(g, x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, r * 0.5, petal);
  }
  circle(g, x, y, r * 0.3, centre);
}
/** A staggered grid of motifs over the whole canvas. */
function scatter(w: number, h: number, step: number, draw: (x: number, y: number, i: number) => void) {
  for (let y = step / 2, row = 0, i = 0; y < h; y += step, row++)
    for (let x = row % 2 ? step / 2 : 0; x < w + step; x += step, i++) draw(x, y, i);
}
function baseboard(g: Ctx, w: number, h: number, color: string, height = 26) {
  g.fillStyle = color;
  g.fillRect(0, h - height, w, height);
  g.fillStyle = "rgba(0,0,0,0.08)";
  g.fillRect(0, h - height, w, 4);
}
/** A panelled dado (lower wall) with a rail on top. */
function dado(g: Ctx, w: number, h: number, fill: string, rail: string, line: string, height = 0.7 * PX) {
  const top = h - height;
  g.fillStyle = fill;
  g.fillRect(0, top, w, height);
  g.strokeStyle = line;
  g.lineWidth = 3;
  for (let x = 40; x < w; x += 96) {
    rr(g, x, top + 26, 70, height - 70, 10);
    g.stroke();
  }
  g.fillStyle = rail;
  g.fillRect(0, top - 10, w, 22);
  g.fillStyle = "rgba(0,0,0,0.06)";
  g.fillRect(0, top + 12, w, 6);
}
function planks(g: Ctx, w: number, h: number, a: string, b: string, size = 0.32 * PX, seam = "rgba(90,50,30,0.18)") {
  for (let i = 0, y = 0; y < h; y += size, i++) {
    g.fillStyle = i % 2 ? a : b;
    g.fillRect(0, y, w, size);
    g.fillStyle = seam;
    g.fillRect(0, y, w, 3);
    for (let x = ((i * 397) % 600) - 600; x < w; x += 600) g.fillRect(x, y, 3, size);
  }
}
/** Painted contact shadows where the floor meets the back and left walls, and a soft vignette. */
function floorShade(g: Ctx, w: number, h: number, tint = "120,70,90", edge = "rgba(255,200,210,0.22)") {
  const back = g.createLinearGradient(0, 0, 0, 0.5 * PX);
  back.addColorStop(0, `rgba(${tint},0.24)`);
  back.addColorStop(1, `rgba(${tint},0)`);
  g.fillStyle = back;
  g.fillRect(0, 0, w, 0.5 * PX);
  const left = g.createLinearGradient(0, 0, 0.5 * PX, 0);
  left.addColorStop(0, `rgba(${tint},0.2)`);
  left.addColorStop(1, `rgba(${tint},0)`);
  g.fillStyle = left;
  g.fillRect(0, 0, 0.5 * PX, h);
  const v = g.createRadialGradient(w * 0.4, h * 0.4, w * 0.3, w * 0.5, h * 0.5, w * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, edge);
  g.fillStyle = v;
  g.fillRect(0, 0, w, h);
}
/** A round rug of rings, centred a little in front of the middle of the room. */
function ringRug(g: Ctx, w: number, h: number, rings: string[], dash = "rgba(255,255,255,0.7)") {
  const cx = w / 2 + 0.1 * PX;
  const cy = h / 2 + 0.3 * PX;
  g.fillStyle = "rgba(60,30,50,0.14)";
  g.beginPath();
  g.ellipse(cx + 8, cy + 10, 1.25 * PX, 1.25 * PX, 0, 0, Math.PI * 2);
  g.fill();
  rings.forEach((c, i) => circle(g, cx, cy, (1.22 - i * (1.1 / rings.length)) * PX, c));
  g.strokeStyle = dash;
  g.setLineDash([10, 12]);
  g.lineWidth = 4;
  g.beginPath();
  g.arc(cx, cy, 1.12 * PX, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);
  return [cx, cy] as const;
}
function skyFill(g: Ctx, b: Box, stops: string[]) {
  g.fillStyle = vgrad(
    g,
    b.y,
    b.y + b.h,
    stops.map((c, i) => [i / Math.max(1, stops.length - 1), c] as [number, string]),
  );
  g.fillRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8);
}
function sheen(g: Ctx, b: Box) {
  g.fillStyle = "rgba(255,255,255,0.2)";
  g.beginPath();
  g.moveTo(b.x + 30, b.y + b.h);
  g.lineTo(b.x + 120, b.y);
  g.lineTo(b.x + 170, b.y);
  g.lineTo(b.x + 80, b.y + b.h);
  g.fill();
}
function hills(g: Ctx, b: Box, y: number, color: string, amp: number, ph: number) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(b.x, b.y + b.h);
  for (let x = 0; x <= b.w; x += 8) g.lineTo(b.x + x, b.y + y + Math.sin(x / 70 + ph) * amp);
  g.lineTo(b.x + b.w, b.y + b.h);
  g.fill();
}
function sill(g: Ctx, b: Box, color: string) {
  g.fillStyle = color;
  rr(g, b.x - 30, b.y + b.h + 4, b.w + 60, 22, 10);
  g.fill();
  g.strokeStyle = OUTLINE;
  g.lineWidth = 3;
  g.stroke();
}
function stroke(g: Ctx, color: string, width: number) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.stroke();
}
/** A hanging string of little shapes across the top of a wall. */
function garland(g: Ctx, w: number, colors: string[], draw: (x: number, y: number, c: string) => void, sag = 26, y0 = 30) {
  g.strokeStyle = "rgba(110,80,90,0.5)";
  g.lineWidth = 2;
  g.beginPath();
  for (let x = 0; x <= w; x += 6) g.lineTo(x, y0 + Math.abs(Math.sin((x / w) * Math.PI * 4)) * sag);
  g.stroke();
  for (let i = 0, x = 30; x < w; x += 58, i++) draw(x, y0 + Math.abs(Math.sin((x / w) * Math.PI * 4)) * sag + 8, colors[i % colors.length]);
}

// ---- 1. Starlight Bedroom ------------------------------------------------------------------------------

const STARLIGHT: RoomTheme = {
  id: "starlight",
  back(g, w, h) {
    g.fillStyle = vgrad(g, 0, h, [
      [0, "#2a2868"],
      [1, "#3f3a86"],
    ]);
    g.fillRect(0, 0, w, h);
    scatter(w, h, 64, (x, y, i) => {
      g.fillStyle = i % 5 ? "rgba(255,224,140,0.55)" : "rgba(255,255,255,0.7)";
      starPath(g, x, y, i % 3 ? 5 : 8);
      g.fill();
    });
    dado(g, w, h, "#55509e", "#c9b8ff", "rgba(255,255,255,0.12)");
    baseboard(g, w, h, "#2a2868");
    const b = windowBox(w, h);
    opening(g, "arch", b, "#fff3d6", (b) => {
      skyFill(g, b, ["#0d1140", "#29286e", "#6a4f9e"]);
      const r = rng(3);
      for (let i = 0; i < 60; i++) circle(g, b.x + r() * b.w, b.y + r() * b.h * 0.7, r() < 0.2 ? 2.2 : 1.2, "#ffffff");
      // crescent moon with a sleepy face
      circle(g, b.x + b.w * 0.7, b.y + b.h * 0.32, 46, "#fff3b0");
      circle(g, b.x + b.w * 0.7 + 22, b.y + b.h * 0.32 - 12, 42, "#1d1d58");
      glow(g, b.x + b.w * 0.66, b.y + b.h * 0.32, 110, "#fff3b0", 0.35);
      // shooting star
      g.beginPath();
      g.moveTo(b.x + b.w * 0.12, b.y + b.h * 0.18);
      g.lineTo(b.x + b.w * 0.34, b.y + b.h * 0.3);
      stroke(g, "rgba(255,255,255,0.7)", 3);
      g.fillStyle = "#ffffff";
      starPath(g, b.x + b.w * 0.34, b.y + b.h * 0.3, 9);
      g.fill();
      hills(g, b, b.h * 0.78, "#2c3f6e", 12, 1);
      hills(g, b, b.h * 0.86, "#203058", 9, 3);
      // little lit windows of a far village
      for (const tx of [0.2, 0.28, 0.55, 0.8]) {
        g.fillStyle = "#3a4a7a";
        g.fillRect(b.x + b.w * tx, b.y + b.h * 0.8, 22, 20);
        g.fillStyle = "#ffd36b";
        g.fillRect(b.x + b.w * tx + 7, b.y + b.h * 0.8 + 6, 8, 8);
      }
      sheen(g, b);
    });
    sill(g, b, "#fff3d6");
    // constellations painted on the wall: dots joined by thin lines, softly glowing
    const cons = [
      [w / 2 - 2.3 * PX, h - 2.0 * PX, [[0, 0], [40, -30], [90, -20], [130, -50], [110, 10]]],
      [w / 2 + 1.6 * PX, h - 1.95 * PX, [[0, 0], [30, 40], [80, 30], [110, 70], [60, 90], [30, 40]]],
    ] as const;
    for (const [cx, cy, pts] of cons) {
      g.beginPath();
      pts.forEach(([dx, dy], i) => (i ? g.lineTo(cx + dx, cy + dy) : g.moveTo(cx + dx, cy + dy)));
      stroke(g, "rgba(255,240,180,0.45)", 2.5);
      for (const [dx, dy] of pts) {
        glow(g, cx + dx, cy + dy, 22, "#fff3b0", 0.6);
        circle(g, cx + dx, cy + dy, 5, "#fff6cc");
      }
    }
    // a moon night-light on the wall
    const mx = w / 2 + 2.45 * PX;
    const my = h - 1.45 * PX;
    glow(g, mx, my, 150, "#ffe08a", 0.55);
    circle(g, mx, my, 44, "#ffe7a0");
    circle(g, mx + 20, my - 12, 40, "#3f3a86");
    // paper star garland
    garland(g, w, ["#ffd36b", "#ffffff", "#b9a8ff"], (x, y, c) => {
      g.fillStyle = c;
      starPath(g, x, y + 6, 13);
      g.fill();
      glow(g, x, y + 6, 24, c, 0.35);
    });
    paintShade(g, w, h, "left", 0.04);
  },
  left(g, w, h, _m, doorX) {
    g.fillStyle = "#332f78";
    g.fillRect(0, 0, w, h);
    scatter(w, h, 70, (x, y, i) => {
      g.fillStyle = "rgba(255,224,140,0.4)";
      if (i % 4 === 0) {
        circle(g, x, y, 7, "rgba(255,224,140,0.45)");
        circle(g, x + 4, y - 3, 6, "#332f78");
      } else {
        starPath(g, x, y, 4);
        g.fill();
      }
    });
    dado(g, w, h, "#4c4794", "#c9b8ff", "rgba(255,255,255,0.12)");
    baseboard(g, w, h, "#2a2868");
    opening(g, "arch", doorBox(doorX, h), "#fff3d6", (b) => {
      g.fillStyle = "#7d6ad6";
      g.fillRect(b.x, b.y, b.w, b.h);
      g.fillStyle = "#ffe08a";
      starPath(g, b.x + b.w / 2, b.y + b.h * 0.28, 34);
      g.fill();
      rr(g, b.x + 26, b.y + b.h * 0.5, b.w - 52, b.h * 0.4, 12);
      stroke(g, "rgba(255,255,255,0.25)", 4);
      circle(g, b.x + b.w - 30, b.y + b.h * 0.58, 10, "#ffd36b");
    });
    // planet poster
    const px = w / 2 + 0.7 * PX;
    const py = h - 1.75 * PX;
    g.fillStyle = "#1b1a4a";
    rr(g, px, py, 130, 150, 10);
    g.fill();
    g.strokeStyle = "#fff3d6";
    g.lineWidth = 8;
    g.stroke();
    circle(g, px + 65, py + 75, 34, "#ffb3c8");
    g.beginPath();
    g.ellipse(px + 65, py + 75, 58, 14, -0.3, 0, Math.PI * 2);
    stroke(g, "#ffd36b", 5);
    paintShade(g, w, h, "right", 0.08);
  },
  floor(g, w, h) {
    planks(g, w, h, "#7a5b8e", "#6f5284", 0.32 * PX, "rgba(30,10,40,0.25)");
    const [cx, cy] = ringRug(g, w, h, ["#2f2b70", "#4b44a0", "#2f2b70", "#ffe08a", "#2f2b70"], "rgba(255,240,180,0.6)");
    g.fillStyle = "#ffe08a";
    starPath(g, cx, cy, 0.42 * PX);
    g.fill();
    // moonlight from the window
    g.save();
    g.globalCompositeOperation = "lighter";
    const moon = g.createLinearGradient(0, 0, 0, h * 0.55);
    moon.addColorStop(0, "rgba(160,170,255,0.25)");
    moon.addColorStop(1, "rgba(160,170,255,0)");
    g.fillStyle = moon;
    g.beginPath();
    g.moveTo(w / 2 - 0.9 * PX, 0);
    g.lineTo(w / 2 + 0.9 * PX, 0);
    g.lineTo(w / 2 + 1.6 * PX, h * 0.55);
    g.lineTo(w / 2 - 0.2 * PX, h * 0.55);
    g.fill();
    g.restore();
    floorShade(g, w, h, "20,10,50", "rgba(20,10,60,0.3)");
  },
  edge: ["#4b44a0", "#2a2868"],
  particles: { kind: "firefly", colors: ["#ffe08a", "#fff6cc", "#b9a8ff"], count: 36, fall: -0.03, size: 0.12, sway: 0.25, glow: true },
};

// ---- 2. Sakura Tea Room ---------------------------------------------------------------------------------

const SAKURA: RoomTheme = {
  id: "sakura",
  back(g, w, h) {
    // plaster above, wooden posts and a low wooden panel: a tea room's frame
    g.fillStyle = "#fbf1e2";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(200,170,130,0.08)";
    scatter(w, h, 18, (x, y) => g.fillRect(x, y, 2, 2));
    g.fillStyle = "#b07a4e";
    g.fillRect(0, 40, w, 18); // head rail
    for (let x = 60; x < w; x += 420) {
      g.fillStyle = "#b07a4e";
      g.fillRect(x, 0, 26, h);
      g.fillStyle = "rgba(0,0,0,0.12)";
      g.fillRect(x + 20, 0, 6, h);
    }
    g.fillStyle = "#c98f5e";
    g.fillRect(0, h - 0.45 * PX, w, 0.45 * PX);
    g.fillStyle = "#a36c40";
    g.fillRect(0, h - 0.45 * PX, w, 8);
    // round window (marumado) onto a sakura tree
    const b0 = windowBox(w, h);
    const d = b0.h + 40;
    const b = { x: w / 2 - d / 2, y: b0.y - 20, w: d, h: d };
    opening(g, "round", b, "#b07a4e", (b) => {
      skyFill(g, b, ["#9fd8ff", "#dff3ff", "#ffeef2"]);
      // a soft blue mountain
      g.fillStyle = "#b9cdf0";
      g.beginPath();
      g.moveTo(b.x, b.y + b.h * 0.72);
      g.lineTo(b.x + b.w * 0.45, b.y + b.h * 0.42);
      g.lineTo(b.x + b.w, b.y + b.h * 0.7);
      g.lineTo(b.x + b.w, b.y + b.h);
      g.lineTo(b.x, b.y + b.h);
      g.fill();
      hills(g, b, b.h * 0.8, "#a8dca0", 8, 2);
      // the tree: a dark trunk and clouds of blossom
      g.beginPath();
      g.moveTo(b.x + b.w * 0.15, b.y + b.h);
      g.quadraticCurveTo(b.x + b.w * 0.25, b.y + b.h * 0.6, b.x + b.w * 0.5, b.y + b.h * 0.35);
      g.moveTo(b.x + b.w * 0.3, b.y + b.h * 0.62);
      g.quadraticCurveTo(b.x + b.w * 0.55, b.y + b.h * 0.55, b.x + b.w * 0.82, b.y + b.h * 0.3);
      stroke(g, "#6b4048", 12);
      const r = rng(8);
      for (let i = 0; i < 26; i++) {
        const x = b.x + b.w * (0.2 + r() * 0.7);
        const y = b.y + b.h * (0.15 + r() * 0.45);
        circle(g, x, y, 22 + r() * 18, i % 3 ? "#ffc2d6" : "#ffd9e6");
      }
      for (let i = 0; i < 20; i++) blossom(g, b.x + b.w * (0.2 + r() * 0.7), b.y + b.h * (0.15 + r() * 0.45), 9, "#ffffff", "#ff8fb8");
    }, 20);
    // the alcove scroll: a single painted branch
    const sx = w / 2 - 2.3 * PX;
    const sy = h - 2.05 * PX;
    g.fillStyle = "#e9dfc9";
    g.fillRect(sx - 6, sy, 132, 300);
    g.fillStyle = "#fffaf0";
    g.fillRect(sx + 8, sy + 20, 104, 250);
    g.fillStyle = "#6b4048";
    g.fillRect(sx - 12, sy - 8, 144, 12);
    g.fillRect(sx - 12, sy + 296, 144, 12);
    g.beginPath();
    g.moveTo(sx + 20, sy + 240);
    g.quadraticCurveTo(sx + 50, sy + 150, sx + 96, sy + 70);
    stroke(g, "#6b4048", 4);
    for (const [dx, dy] of [
      [44, 170],
      [62, 132],
      [80, 98],
      [96, 70],
      [36, 200],
    ])
      blossom(g, sx + dx, sy + dy, 10, "#ff9fbf", "#ffd36b");
    // a paper floor lamp painted on the right
    const lx = w / 2 + 2.2 * PX;
    const ly = h - 1.2 * PX;
    glow(g, lx + 40, ly + 60, 150, "#ffe7b0", 0.5);
    g.fillStyle = "#fff6e0";
    rr(g, lx, ly, 80, 120, 8);
    g.fill();
    g.strokeStyle = "#b07a4e";
    g.lineWidth = 5;
    g.stroke();
    for (let k = 1; k < 4; k++) {
      g.beginPath();
      g.moveTo(lx, ly + k * 30);
      g.lineTo(lx + 80, ly + k * 30);
      stroke(g, "rgba(176,122,78,0.6)", 2);
    }
    g.fillStyle = "#b07a4e";
    g.fillRect(lx + 6, ly + 120, 8, 60);
    g.fillRect(lx + 66, ly + 120, 8, 60);
    paintShade(g, w, h, "left", 0);
  },
  left(g, w, h, _m, doorX) {
    g.fillStyle = "#f6ead6";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#b07a4e";
    g.fillRect(0, 40, w, 18);
    g.fillStyle = "#c98f5e";
    g.fillRect(0, h - 0.45 * PX, w, 0.45 * PX);
    // a sliding paper door (shoji)
    const b = doorBox(doorX, h);
    b.x -= 20;
    b.w += 40;
    g.fillStyle = "rgba(60,30,20,0.15)";
    g.fillRect(b.x + 6, b.y + 8, b.w, b.h);
    g.fillStyle = "#fffaf0";
    g.fillRect(b.x, b.y, b.w, b.h);
    g.strokeStyle = "#b07a4e";
    g.lineWidth = 5;
    for (let k = 1; k < 4; k++) {
      g.beginPath();
      g.moveTo(b.x + (b.w * k) / 4, b.y);
      g.lineTo(b.x + (b.w * k) / 4, b.y + b.h);
      g.stroke();
    }
    for (let k = 1; k < 7; k++) {
      g.beginPath();
      g.moveTo(b.x, b.y + (b.h * k) / 7);
      g.lineTo(b.x + b.w, b.y + (b.h * k) / 7);
      g.stroke();
    }
    g.lineWidth = 14;
    g.strokeRect(b.x, b.y, b.w, b.h);
    g.lineWidth = 3;
    g.strokeStyle = OUTLINE;
    g.strokeRect(b.x - 7, b.y - 7, b.w + 14, b.h + 14);
    // a blossom twig shadow on the paper
    g.beginPath();
    g.moveTo(b.x + b.w, b.y + 60);
    g.quadraticCurveTo(b.x + b.w * 0.6, b.y + 90, b.x + b.w * 0.3, b.y + 70);
    stroke(g, "rgba(150,110,130,0.25)", 6);
    for (const t of [0.35, 0.55, 0.75]) circle(g, b.x + b.w * t, b.y + 80 - t * 10, 12, "rgba(255,150,180,0.25)");
    // a fan on the wall
    const fx = w / 2 + 0.8 * PX;
    const fy = h - 1.45 * PX;
    g.fillStyle = "#ff9fbf";
    g.beginPath();
    g.moveTo(fx, fy);
    g.arc(fx, fy, 90, Math.PI * 1.15, Math.PI * 1.85);
    g.closePath();
    g.fill();
    g.strokeStyle = OUTLINE;
    g.lineWidth = 3;
    g.stroke();
    for (let k = 0; k < 8; k++) {
      const a = Math.PI * (1.15 + (k * 0.7) / 7);
      g.beginPath();
      g.moveTo(fx, fy);
      g.lineTo(fx + Math.cos(a) * 90, fy + Math.sin(a) * 90);
      stroke(g, "rgba(255,255,255,0.6)", 2);
    }
    blossom(g, fx + 10, fy - 55, 14, "#ffffff", "#ffd36b");
    paintShade(g, w, h, "right", 0.05);
  },
  floor(g, w, h) {
    // tatami mats: straw green with dark cloth borders, laid in a pattern
    const mw = 0.9 * PX;
    const mh = 1.8 * PX;
    for (let y = 0, row = 0; y < h; y += mh, row++)
      for (let x = row % 2 ? -mw / 2 : 0; x < w; x += mw) {
        g.fillStyle = "#d9d79a";
        g.fillRect(x, y, mw, mh);
        g.strokeStyle = "rgba(140,140,70,0.25)";
        g.lineWidth = 2;
        for (let k = 8; k < mw; k += 10) {
          g.beginPath();
          g.moveTo(x + k, y);
          g.lineTo(x + k, y + mh);
          g.stroke();
        }
        g.strokeStyle = "#4a5a3a";
        g.lineWidth = 10;
        g.strokeRect(x + 5, y, mw - 10, mh);
      }
    // a low round cushion mat
    const [cx, cy] = ringRug(g, w, h, ["#ffb3c8", "#ffd9e6", "#ffb3c8", "#fff4ea"]);
    blossom(g, cx, cy, 0.35 * PX, "#ff8fb8", "#ffd36b");
    floorShade(g, w, h, "90,70,40", "rgba(255,210,220,0.2)");
  },
  edge: ["#c98f5e", "#9a6640"],
  particles: { kind: "petal", colors: ["#ffb3cb", "#ffd1e0", "#ffffff"], count: 48, fall: 0.22, size: 0.09, sway: 0.35 },
};

// ---- 3. Under the Sea -----------------------------------------------------------------------------------

const OCEAN: RoomTheme = {
  id: "ocean",
  back(g, w, h) {
    g.fillStyle = vgrad(g, 0, h, [
      [0, "#3fb8d8"],
      [1, "#1f7fb0"],
    ]);
    g.fillRect(0, 0, w, h);
    // dancing light from the surface
    g.strokeStyle = "rgba(255,255,255,0.12)";
    g.lineWidth = 5;
    const r = rng(5);
    for (let i = 0; i < 40; i++) {
      const x = r() * w;
      const y = r() * h * 0.6;
      g.beginPath();
      g.moveTo(x, y);
      g.bezierCurveTo(x + 20, y - 14, x + 50, y + 14, x + 70, y);
      g.stroke();
    }
    scatter(w, h, 90, (x, y, i) => {
      g.strokeStyle = "rgba(255,255,255,0.25)";
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x, y, i % 3 ? 5 : 9, 0, Math.PI * 2);
      g.stroke();
    });
    // a coral reef along the bottom of the wall
    const reef = ["#ff8fa3", "#ffb36b", "#c79bff", "#ff6f91"];
    for (let x = 0, i = 0; x < w; x += 70, i++) {
      g.fillStyle = reef[i % reef.length];
      const top = h - 90 - (i % 3) * 22;
      g.beginPath();
      g.moveTo(x, h);
      g.quadraticCurveTo(x + 10, top, x + 34, top + 10);
      g.quadraticCurveTo(x + 60, top - 20, x + 70, h);
      g.fill();
      circle(g, x + 34, top + 4, 12, reef[(i + 1) % reef.length]);
    }
    // swaying seaweed
    for (const x of [w / 2 - 2.6 * PX, w / 2 - 1.3 * PX, w / 2 + 1.25 * PX, w / 2 + 2.6 * PX]) {
      g.beginPath();
      g.moveTo(x, h);
      for (let y = 0; y < 300; y += 20) g.lineTo(x + Math.sin(y / 30) * 18, h - y);
      stroke(g, "#3fbf7f", 16);
    }
    // a big brass porthole onto the reef
    const b0 = windowBox(w, h);
    const d = b0.h + 30;
    const b = { x: w / 2 - d / 2, y: b0.y - 15, w: d, h: d };
    opening(g, "round", b, "#e0a948", (b) => {
      skyFill(g, b, ["#5fd3f0", "#1e8fc7", "#135e94"]);
      for (let i = 0; i < 5; i++) {
        g.fillStyle = "rgba(255,255,255,0.12)";
        g.beginPath();
        g.moveTo(b.x + b.w * (0.1 + i * 0.2), b.y);
        g.lineTo(b.x + b.w * (0.2 + i * 0.2), b.y);
        g.lineTo(b.x + b.w * (0.05 + i * 0.2), b.y + b.h);
        g.lineTo(b.x + b.w * (-0.05 + i * 0.2), b.y + b.h);
        g.fill();
      }
      const fish = (x: number, y: number, s: number, c: string, flip = 1) => {
        g.save();
        g.translate(x, y);
        g.scale(flip * s, s);
        g.fillStyle = c;
        g.beginPath();
        g.ellipse(0, 0, 26, 16, 0, 0, Math.PI * 2);
        g.fill();
        g.beginPath();
        g.moveTo(22, 0);
        g.lineTo(42, -14);
        g.lineTo(42, 14);
        g.fill();
        g.fillStyle = "#ffffff";
        g.fillRect(-4, -15, 6, 30);
        circle(g, -14, -4, 5, "#ffffff");
        circle(g, -15, -4, 2.5, "#22304a");
        g.restore();
      };
      fish(b.x + b.w * 0.3, b.y + b.h * 0.35, 1, "#ff9a3d");
      fish(b.x + b.w * 0.68, b.y + b.h * 0.55, 0.8, "#ffd84d", -1);
      fish(b.x + b.w * 0.45, b.y + b.h * 0.7, 0.6, "#ff6f91");
      // a jellyfish
      const jx = b.x + b.w * 0.72;
      const jy = b.y + b.h * 0.25;
      g.fillStyle = "rgba(255,200,240,0.85)";
      g.beginPath();
      g.arc(jx, jy, 26, Math.PI, 0);
      g.closePath();
      g.fill();
      for (let k = -2; k <= 2; k++) {
        g.beginPath();
        g.moveTo(jx + k * 9, jy);
        g.quadraticCurveTo(jx + k * 9 + 8, jy + 24, jx + k * 9, jy + 48);
        stroke(g, "rgba(255,200,240,0.7)", 3);
      }
      g.fillStyle = "#f2d9a8";
      g.beginPath();
      g.moveTo(b.x, b.y + b.h);
      for (let x = 0; x <= b.w; x += 10) g.lineTo(b.x + x, b.y + b.h * 0.86 + Math.sin(x / 40) * 6);
      g.lineTo(b.x + b.w, b.y + b.h);
      g.fill();
      sheen(g, b);
    }, 26);
    // rivets round the porthole
    for (let k = 0; k < 12; k++) {
      const a = (k * Math.PI) / 6;
      circle(g, b.x + b.w / 2 + Math.cos(a) * (d / 2 + 2), b.y + b.h / 2 + Math.sin(a) * (d / 2 + 2), 5, "#b9822a");
    }
    // jellyfish lamps hanging from the ceiling
    for (const x of [w / 2 - 1.9 * PX, w / 2 + 1.9 * PX]) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, 90);
      stroke(g, "rgba(255,255,255,0.6)", 2);
      glow(g, x, 110, 90, "#ffc8f0", 0.6);
      g.fillStyle = "#ffd6f2";
      g.beginPath();
      g.arc(x, 112, 34, Math.PI, 0);
      g.closePath();
      g.fill();
      for (let k = -2; k <= 2; k++) {
        g.beginPath();
        g.moveTo(x + k * 11, 112);
        g.quadraticCurveTo(x + k * 11 + 8, 140, x + k * 11, 168);
        stroke(g, "rgba(255,214,242,0.8)", 4);
      }
      circle(g, x - 10, 100, 4, "#22304a");
      circle(g, x + 10, 100, 4, "#22304a");
    }
    paintShade(g, w, h, "left", 0);
  },
  left(g, w, h, _m, doorX) {
    g.fillStyle = vgrad(g, 0, h, [
      [0, "#3aaed0"],
      [1, "#1d78a8"],
    ]);
    g.fillRect(0, 0, w, h);
    scatter(w, h, 80, (x, y) => {
      g.strokeStyle = "rgba(255,255,255,0.22)";
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x, y, 6, 0, Math.PI * 2);
      g.stroke();
    });
    // a round hatch door with a wheel
    const b = doorBox(doorX, h);
    opening(g, "arch", b, "#e0a948", (b) => {
      g.fillStyle = "#7fd0e8";
      g.fillRect(b.x, b.y, b.w, b.h);
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h * 0.45;
      g.beginPath();
      g.arc(cx, cy, 52, 0, Math.PI * 2);
      stroke(g, "#b9822a", 10);
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 4;
        g.beginPath();
        g.moveTo(cx - Math.cos(a) * 62, cy - Math.sin(a) * 62);
        g.lineTo(cx + Math.cos(a) * 62, cy + Math.sin(a) * 62);
        stroke(g, "#b9822a", 8);
      }
      circle(g, cx, cy, 14, "#e0a948");
    }, 20);
    // a starfish and a shell on the wall
    const sx = w / 2 + 0.8 * PX;
    const sy = h - 1.5 * PX;
    g.fillStyle = "#ff9a6b";
    starPath(g, sx, sy, 56, 0.45, 5, 0.2);
    g.fill();
    g.strokeStyle = OUTLINE;
    g.lineWidth = 3;
    g.stroke();
    for (let k = 0; k < 9; k++) circle(g, sx + Math.cos(k) * 18, sy + Math.sin(k * 2) * 18, 3, "#ffe0c8");
    paintShade(g, w, h, "right", 0.06);
  },
  floor(g, w, h) {
    g.fillStyle = "#f3dcb0";
    g.fillRect(0, 0, w, h);
    const r = rng(11);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = r() < 0.5 ? "rgba(200,160,100,0.25)" : "rgba(255,255,255,0.35)";
      g.fillRect(r() * w, r() * h, 3, 3);
    }
    // sand ripples and caustic light
    g.strokeStyle = "rgba(200,160,100,0.3)";
    g.lineWidth = 3;
    for (let y = 30; y < h; y += 60) {
      g.beginPath();
      for (let x = 0; x <= w; x += 20) g.lineTo(x, y + Math.sin(x / 60 + y) * 8);
      g.stroke();
    }
    g.save();
    g.globalCompositeOperation = "lighter";
    g.strokeStyle = "rgba(160,230,255,0.25)";
    g.lineWidth = 4;
    for (let i = 0; i < 60; i++) {
      const x = r() * w;
      const y = r() * h;
      g.beginPath();
      g.ellipse(x, y, 40 + r() * 30, 20 + r() * 20, r() * 3, 0, Math.PI * 1.4);
      g.stroke();
    }
    g.restore();
    // a scallop-shell rug
    const cx = w / 2 + 0.1 * PX;
    const cy = h / 2 + 0.4 * PX;
    g.fillStyle = "rgba(60,40,30,0.12)";
    g.beginPath();
    g.arc(cx + 8, cy + 10, 1.2 * PX, Math.PI, 0);
    g.closePath();
    g.fill();
    for (let k = 0; k < 9; k++) {
      const a0 = Math.PI + (k * Math.PI) / 9;
      g.fillStyle = k % 2 ? "#ffc8d8" : "#ffdde8";
      g.beginPath();
      g.moveTo(cx, cy);
      g.arc(cx, cy, 1.2 * PX, a0, a0 + Math.PI / 9);
      g.closePath();
      g.fill();
    }
    g.fillStyle = "#ffb3c8";
    rr(g, cx - 0.3 * PX, cy - 10, 0.6 * PX, 50, 20);
    g.fill();
    // shells and starfish
    for (const [x, y, c] of [
      [0.15, 0.75, "#ff9a6b"],
      [0.85, 0.3, "#ffd36b"],
      [0.75, 0.85, "#c79bff"],
    ] as const) {
      g.fillStyle = c;
      starPath(g, w * x, h * y, 26, 0.45, 5, 0.3);
      g.fill();
    }
    floorShade(g, w, h, "40,80,110", "rgba(60,150,200,0.25)");
  },
  edge: ["#f3dcb0", "#d8b880"],
  particles: { kind: "bubble", colors: ["#e8fbff", "#bff0ff"], count: 40, fall: -0.32, size: 0.1, sway: 0.12 },
};

// ---- 4. Candy Café ---------------------------------------------------------------------------------------

/** A dripping icing frieze along the top of a wall. */
function icing(g: Ctx, w: number, color: string) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(w, 0);
  g.lineTo(w, 40);
  const r = rng(4);
  for (let x = w; x > 0; x -= 46) {
    const drip = 40 + r() * 46;
    g.quadraticCurveTo(x - 8, 40, x - 12, drip);
    g.arc(x - 23, drip, 11, 0, Math.PI);
    g.quadraticCurveTo(x - 38, 40, x - 46, 40);
  }
  g.closePath();
  g.fill();
  g.strokeStyle = "rgba(180,90,110,0.3)";
  g.lineWidth = 3;
  g.stroke();
  const cols = ["#ff6f91", "#6fd3ff", "#ffd84d", "#8fe3a0", "#c79bff"];
  for (let i = 0; i < w / 20; i++) {
    g.save();
    g.translate(r() * w, 8 + r() * 26);
    g.rotate(r() * 3);
    g.fillStyle = cols[i % cols.length];
    rr(g, -2.5, -8, 5, 16, 3);
    g.fill();
    g.restore();
  }
}
function cupcake(g: Ctx, x: number, y: number, frost: string) {
  g.fillStyle = "#e8a26b";
  g.beginPath();
  g.moveTo(x - 22, y - 30);
  g.lineTo(x + 22, y - 30);
  g.lineTo(x + 16, y);
  g.lineTo(x - 16, y);
  g.closePath();
  g.fill();
  g.strokeStyle = OUTLINE;
  g.lineWidth = 2.5;
  g.stroke();
  for (const [dx, dy, rr2] of [
    [-12, -36, 14],
    [10, -36, 14],
    [0, -48, 14],
  ]) circle(g, x + dx, y + dy, rr2, frost);
  circle(g, x, y - 62, 7, "#ff3b5c");
}

const CANDY: RoomTheme = {
  id: "candy",
  back(g, w, h) {
    for (let x = 0, i = 0; x < w; x += 48, i++) {
      g.fillStyle = i % 2 ? "#c9f2df" : "#fff6ee";
      g.fillRect(x, 0, 48, h);
    }
    // chocolate-bar panelling
    const top = h - 0.7 * PX;
    g.fillStyle = "#8a5236";
    g.fillRect(0, top, w, h - top);
    for (let x = 12; x < w; x += 90)
      for (let y = top + 14; y < h - 30; y += 60) {
        g.fillStyle = "#9c6043";
        rr(g, x, y, 78, 50, 8);
        g.fill();
        g.fillStyle = "rgba(255,255,255,0.12)";
        g.fillRect(x + 6, y + 4, 66, 6);
      }
    g.fillStyle = "#ff9fbf";
    g.fillRect(0, top - 12, w, 20);
    icing(g, w, "#ffd1e3");
    const b = windowBox(w, h);
    opening(g, "arch", b, "#ff9fbf", (b) => {
      skyFill(g, b, ["#c9b8ff", "#ffd1ec", "#fff1dc"]);
      // a rainbow, cotton-candy clouds and lollipop trees
      const cols = ["#ff8fa3", "#ffc36b", "#fff07a", "#8fe3a0", "#7fc8ff", "#b99bff"];
      cols.forEach((c, i) => {
        g.beginPath();
        g.arc(b.x + b.w * 0.5, b.y + b.h * 0.95, b.w * 0.42 - i * 10, Math.PI, 0);
        stroke(g, c, 10);
      });
      cloud(g, b.x + b.w * 0.2, b.y + b.h * 0.3, 1, "#ffd1ec");
      cloud(g, b.x + b.w * 0.7, b.y + b.h * 0.22, 0.8, "#e6d8ff");
      hills(g, b, b.h * 0.8, "#ffc2dc", 10, 0.5);
      for (const [tx, c] of [
        [0.15, "#ff6f91"],
        [0.4, "#6fd3ff"],
        [0.8, "#ffd84d"],
      ] as const) {
        g.fillStyle = "#ffffff";
        g.fillRect(b.x + b.w * tx - 3, b.y + b.h * 0.62, 6, b.h * 0.3);
        circle(g, b.x + b.w * tx, b.y + b.h * 0.6, 26, c);
        g.beginPath();
        g.arc(b.x + b.w * tx, b.y + b.h * 0.6, 14, 0, Math.PI * 1.6);
        stroke(g, "#ffffff", 5);
      }
      sheen(g, b);
    });
    sill(g, b, "#ffffff");
    // a shelf of cupcakes
    const sx = w / 2 - 2.4 * PX;
    const sy = h - 1.45 * PX;
    g.fillStyle = "#ffffff";
    rr(g, sx, sy, 230, 16, 6);
    g.fill();
    g.strokeStyle = OUTLINE;
    g.lineWidth = 3;
    g.stroke();
    ["#ffb3cb", "#c9f2df", "#e6d8ff", "#fff07a"].forEach((c, i) => cupcake(g, sx + 30 + i * 56, sy, c));
    // a donut clock
    const cx = w / 2 + 2.2 * PX;
    const cy = h - 1.75 * PX;
    circle(g, cx, cy, 56, "#e8a26b");
    circle(g, cx, cy, 50, "#ff8fb8");
    const r = rng(9);
    for (let i = 0; i < 18; i++) {
      const a = r() * Math.PI * 2;
      const d = 24 + r() * 22;
      g.fillStyle = ["#ffffff", "#ffd84d", "#6fd3ff"][i % 3];
      g.fillRect(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 4, 10);
    }
    circle(g, cx, cy, 18, "#fff6ee");
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx, cy - 40);
    g.moveTo(cx, cy);
    g.lineTo(cx + 28, cy + 8);
    stroke(g, "#5a3020", 5);
    // macaron garland
    garland(g, w, ["#ffb3cb", "#c9f2df", "#e6d8ff", "#fff07a"], (x, y, c) => {
      g.fillStyle = c;
      rr(g, x - 13, y - 4, 26, 9, 5);
      g.fill();
      rr(g, x - 13, y + 7, 26, 9, 5);
      g.fill();
      g.fillStyle = "#fff6ee";
      g.fillRect(x - 11, y + 4, 22, 3);
    }, 22, 70);
    paintShade(g, w, h, "left", 0);
  },
  left(g, w, h, _m, doorX) {
    for (let y = 0, i = 0; y < h; y += 40, i++) {
      g.fillStyle = i % 2 ? "#ffe3ee" : "#fff6ee";
      g.fillRect(0, y, w, 40);
    }
    scatter(w, h, 70, (x, y, i) => {
      g.fillStyle = ["#ff8fb8", "#6fd3ff", "#ffd84d"][i % 3];
      heartPath(g, x, y, 6);
      g.fill();
    });
    icing(g, w, "#ffd1e3");
    // a gingerbread door with icing
    opening(g, "arch", doorBox(doorX, h), "#ffffff", (b) => {
      g.fillStyle = "#c98552";
      g.fillRect(b.x, b.y, b.w, b.h);
      g.beginPath();
      for (let x = b.x; x <= b.x + b.w; x += 20) g.lineTo(x, b.y + b.h * 0.42 + ((x - b.x) / 20) % 2 * 12);
      stroke(g, "#ffffff", 6);
      for (const [dx, c] of [
        [0.3, "#ff6f91"],
        [0.5, "#8fe3a0"],
        [0.7, "#6fd3ff"],
      ] as const)
        circle(g, b.x + b.w * dx, b.y + b.h * 0.3, 12, c);
      circle(g, b.x + b.w - 30, b.y + b.h * 0.6, 10, "#ffffff");
    });
    // a lollipop sign
    const px = w / 2 + 0.75 * PX;
    const py = h - 1.6 * PX;
    g.fillStyle = "#ffffff";
    g.fillRect(px - 4, py, 8, 130);
    circle(g, px, py, 58, "#ff8fb8");
    for (let k = 0; k < 3; k++) {
      g.beginPath();
      g.arc(px, py, 16 + k * 14, k, k + Math.PI * 1.4);
      stroke(g, "#ffffff", 7);
    }
    paintShade(g, w, h, "right", 0.05);
  },
  floor(g, w, h) {
    const s = 0.5 * PX;
    for (let y = 0, i = 0; y < h; y += s, i++)
      for (let x = 0, j = 0; x < w; x += s, j++) {
        g.fillStyle = (i + j) % 2 ? "#ffd1e3" : "#fff6ee";
        g.fillRect(x, y, s, s);
      }
    const [cx, cy] = ringRug(g, w, h, ["#8fe3a0", "#fff6ee", "#6fd3ff", "#fff6ee", "#ffd84d"]);
    g.fillStyle = "#ff8fb8";
    heartPath(g, cx, cy, 0.28 * PX);
    g.fill();
    floorShade(g, w, h, "140,70,100", "rgba(255,190,220,0.25)");
  },
  edge: ["#ffd1e3", "#f5a7c4"],
  particles: { kind: "sprinkle", colors: ["#ff6f91", "#6fd3ff", "#ffd84d", "#8fe3a0", "#c79bff"], count: 45, fall: 0.25, size: 0.06, sway: 0.2 },
};

// ---- 5. Snowy Cabin --------------------------------------------------------------------------------------

function logs(g: Ctx, w: number, h: number) {
  const lh = 46;
  for (let y = 0, i = 0; y < h; y += lh, i++) {
    g.fillStyle = vgrad(g, y, y + lh, [
      [0, i % 2 ? "#c98b5a" : "#c48455"],
      [0.5, i % 2 ? "#d99c68" : "#d39462"],
      [1, "#9a6038"],
    ]);
    g.fillRect(0, y, w, lh);
    g.strokeStyle = "rgba(90,50,20,0.25)";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, y + lh * 0.45);
    for (let x = 0; x < w; x += 40) g.lineTo(x, y + lh * 0.45 + Math.sin(x / 50 + i) * 3);
    g.stroke();
  }
}

const CABIN: RoomTheme = {
  id: "cabin",
  back(g, w, h, mood) {
    logs(g, w, h);
    baseboard(g, w, h, "#7a4a2a", 20);
    const b = windowBox(w, h);
    opening(g, "rect", b, "#fff6ea", (b) => {
      skyFill(g, b, mood.sky);
      const r = rng(21);
      for (let i = 0; i < 40; i++) circle(g, b.x + r() * b.w, b.y + r() * b.h, 2 + r() * 2.5, "rgba(255,255,255,0.9)");
      hills(g, b, b.h * 0.7, "#ffffff", 12, 1);
      // snowy pines
      for (const [tx, s] of [
        [0.12, 1],
        [0.28, 0.75],
        [0.62, 0.9],
        [0.85, 1.1],
      ] as const) {
        const x = b.x + b.w * tx;
        const base = b.y + b.h * 0.85;
        for (let k = 0; k < 3; k++) {
          g.fillStyle = "#3f7f6a";
          g.beginPath();
          g.moveTo(x, base - (60 + k * 30) * s);
          g.lineTo(x - (40 - k * 10) * s, base - k * 30 * s);
          g.lineTo(x + (40 - k * 10) * s, base - k * 30 * s);
          g.fill();
          g.fillStyle = "#ffffff";
          g.beginPath();
          g.moveTo(x, base - (60 + k * 30) * s);
          g.lineTo(x - 14 * s, base - (40 + k * 30) * s);
          g.lineTo(x + 14 * s, base - (40 + k * 30) * s);
          g.fill();
        }
      }
      hills(g, b, b.h * 0.88, "#f2f6ff", 6, 2);
      // frost in the corners
      for (const [x, y] of [
        [b.x, b.y],
        [b.x + b.w, b.y],
        [b.x, b.y + b.h],
        [b.x + b.w, b.y + b.h],
      ]) {
        const gr = g.createRadialGradient(x, y, 0, x, y, 70);
        gr.addColorStop(0, "rgba(255,255,255,0.85)");
        gr.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = gr;
        g.fillRect(x - 70, y - 70, 140, 140);
      }
      sheen(g, b);
    });
    g.lineWidth = 10;
    g.strokeStyle = "#fff6ea";
    g.beginPath();
    g.moveTo(b.x + b.w / 2, b.y);
    g.lineTo(b.x + b.w / 2, b.y + b.h);
    g.moveTo(b.x, b.y + b.h / 2);
    g.lineTo(b.x + b.w, b.y + b.h / 2);
    g.stroke();
    // a snow pile on the sill
    sill(g, b, "#e8b98c");
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.ellipse(b.x + b.w / 2, b.y + b.h + 6, b.w / 2 + 20, 10, 0, Math.PI, 0);
    g.fill();
    // a wreath and a shelf of mugs
    const wx = w / 2 + 2.2 * PX;
    const wy = h - 1.7 * PX;
    for (let k = 0; k < 18; k++) {
      const a = (k * Math.PI) / 9;
      circle(g, wx + Math.cos(a) * 50, wy + Math.sin(a) * 50, 20, k % 2 ? "#3f8f6a" : "#4fa07a");
    }
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3 + 0.4;
      circle(g, wx + Math.cos(a) * 52, wy + Math.sin(a) * 52, 7, "#e8364f");
    }
    g.fillStyle = "#e8364f";
    g.beginPath();
    g.moveTo(wx, wy + 52);
    g.lineTo(wx - 26, wy + 38);
    g.lineTo(wx - 26, wy + 66);
    g.lineTo(wx + 26, wy + 38);
    g.lineTo(wx + 26, wy + 66);
    g.closePath();
    g.fill();
    const sx = w / 2 - 2.5 * PX;
    const sy = h - 1.4 * PX;
    g.fillStyle = "#8a5232";
    rr(g, sx, sy, 230, 16, 4);
    g.fill();
    ["#e8505f", "#fffaf2", "#7fb8ff", "#ffd36b"].forEach((c, i) => {
      g.fillStyle = c;
      rr(g, sx + 18 + i * 52, sy - 40, 34, 40, 6);
      g.fill();
      g.strokeStyle = OUTLINE;
      g.lineWidth = 2.5;
      g.stroke();
      g.beginPath();
      g.arc(sx + 18 + i * 52 + 36, sy - 22, 9, -Math.PI / 2, Math.PI / 2);
      stroke(g, c, 5);
    });
    paintShade(g, w, h, "left", 0);
  },
  left(g, w, h, _m, doorX) {
    logs(g, w, h);
    baseboard(g, w, h, "#7a4a2a", 20);
    opening(g, "rect", doorBox(doorX, h), "#8a5232", (b) => {
      for (let x = b.x, i = 0; x < b.x + b.w; x += 40, i++) {
        g.fillStyle = i % 2 ? "#b07040" : "#a8683a";
        g.fillRect(x, b.y, 40, b.h);
      }
      g.fillStyle = "#6b3f22";
      g.fillRect(b.x, b.y + b.h * 0.25, b.w, 16);
      g.fillRect(b.x, b.y + b.h * 0.7, b.w, 16);
      circle(g, b.x + b.w - 30, b.y + b.h * 0.5, 10, "#ffd36b");
    }, 18);
    // a stone fireplace with a cheerful fire
    const fx = w / 2 + 0.75 * PX;
    const fw = 1.1 * PX;
    const fh = 1.3 * PX;
    const fy = h - fh;
    glow(g, fx, fy + fh * 0.7, 260, "#ffb050", 0.55);
    g.fillStyle = "#b8aca0";
    rr(g, fx - fw / 2, fy, fw, fh, 14);
    g.fill();
    const r = rng(17);
    for (let y = fy + 10; y < h - 10; y += 34)
      for (let x = fx - fw / 2 + ((y / 34) % 2) * 20; x < fx + fw / 2 - 30; x += 52) {
        g.fillStyle = ["#a89c90", "#c9bdb0", "#b0a498"][Math.floor(r() * 3)];
        rr(g, x + 4, y + 3, 44, 28, 8);
        g.fill();
      }
    g.fillStyle = "#3a2420";
    g.beginPath();
    g.moveTo(fx - fw * 0.3, h - 20);
    g.lineTo(fx - fw * 0.3, h - fh * 0.5);
    g.arc(fx, h - fh * 0.5, fw * 0.3, Math.PI, 0);
    g.lineTo(fx + fw * 0.3, h - 20);
    g.fill();
    // flames
    for (const [dx, s, c] of [
      [0, 1, "#ff7a2e"],
      [-22, 0.7, "#ff9a3d"],
      [22, 0.75, "#ff9a3d"],
      [0, 0.55, "#ffd84d"],
    ] as const) {
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(fx + dx - 26 * s, h - 30);
      g.quadraticCurveTo(fx + dx - 30 * s, h - 80 * s, fx + dx, h - 120 * s);
      g.quadraticCurveTo(fx + dx + 30 * s, h - 80 * s, fx + dx + 26 * s, h - 30);
      g.fill();
    }
    g.fillStyle = "#7a4a2a";
    rr(g, fx - 50, h - 34, 100, 16, 8);
    g.fill();
    // mantel and stockings
    g.fillStyle = "#8a5232";
    rr(g, fx - fw / 2 - 20, fy - 6, fw + 40, 22, 6);
    g.fill();
    ["#e8364f", "#3f8f6a"].forEach((c, i) => {
      const x = fx - 50 + i * 80;
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(x, fy + 16);
      g.lineTo(x + 26, fy + 16);
      g.lineTo(x + 26, fy + 66);
      g.quadraticCurveTo(x + 26, fy + 86, x + 6, fy + 86);
      g.lineTo(x - 14, fy + 86);
      g.quadraticCurveTo(x - 20, fy + 70, x, fy + 66);
      g.closePath();
      g.fill();
      g.fillStyle = "#fffaf2";
      g.fillRect(x - 2, fy + 14, 30, 12);
    });
    paintShade(g, w, h, "right", 0.06);
  },
  floor(g, w, h) {
    planks(g, w, h, "#c98b5a", "#bd8050", 0.4 * PX);
    // a red knitted rug with a white snowflake band
    const cx = w / 2 + 0.1 * PX;
    const cy = h / 2 + 0.3 * PX;
    g.fillStyle = "rgba(60,30,20,0.18)";
    rr(g, cx - 1.3 * PX + 10, cy - 0.85 * PX + 12, 2.6 * PX, 1.7 * PX, 30);
    g.fill();
    g.fillStyle = "#d8404f";
    rr(g, cx - 1.3 * PX, cy - 0.85 * PX, 2.6 * PX, 1.7 * PX, 30);
    g.fill();
    g.fillStyle = "#fffaf2";
    g.fillRect(cx - 1.3 * PX, cy - 22, 2.6 * PX, 44);
    for (let x = cx - 1.2 * PX; x < cx + 1.2 * PX; x += 60) {
      g.fillStyle = "#d8404f";
      starPath(g, x + 30, cy, 14, 0.4, 4);
      g.fill();
    }
    g.strokeStyle = "#fffaf2";
    g.lineWidth = 6;
    g.setLineDash([14, 10]);
    rr(g, cx - 1.2 * PX, cy - 0.75 * PX, 2.4 * PX, 1.5 * PX, 24);
    g.stroke();
    g.setLineDash([]);
    // warm firelight from the left
    const fire = g.createRadialGradient(0, h * 0.35, 0, 0, h * 0.35, 2.2 * PX);
    fire.addColorStop(0, "rgba(255,170,80,0.3)");
    fire.addColorStop(1, "rgba(255,170,80,0)");
    g.fillStyle = fire;
    g.fillRect(0, 0, w, h);
    floorShade(g, w, h, "80,40,20", "rgba(255,220,200,0.2)");
  },
  edge: ["#bd8050", "#8a5232"],
  // snow falling past the window (a thin slab just in front of the glass)
  particles: { kind: "snow", colors: ["#ffffff"], count: 40, fall: 0.25, size: 0.07, sway: 0.1, box: [-0.13, 0.13, 0.36, 0.86, -0.499, -0.495] },
};

// ---- 6. Star Station ------------------------------------------------------------------------------------

const STATION: RoomTheme = {
  id: "station",
  back(g, w, h) {
    g.fillStyle = "#eef0ff";
    g.fillRect(0, 0, w, h);
    // rounded panels with rivets and a glowing light strip
    for (let x = 10; x < w; x += 200)
      for (const [y, ph] of [
        [20, h * 0.45],
        [h * 0.45 + 30, h * 0.55 - 60],
      ]) {
        g.fillStyle = "#f8f8ff";
        rr(g, x, y, 186, ph, 24);
        g.fill();
        g.strokeStyle = "#c8cbe8";
        g.lineWidth = 3;
        g.stroke();
        for (const [dx, dy] of [
          [14, 14],
          [172, 14],
          [14, ph - 14],
          [172, ph - 14],
        ])
          circle(g, x + dx, y + dy, 4, "#c8cbe8");
      }
    g.fillStyle = "#29e6ff";
    g.fillRect(0, h * 0.45 + 8, w, 10);
    glow(g, w * 0.25, h * 0.45 + 13, 120, "#29e6ff", 0.25);
    glow(g, w * 0.75, h * 0.45 + 13, 120, "#29e6ff", 0.25);
    // a wide viewport onto space
    const b0 = windowBox(w, h);
    const b = { x: b0.x - 80, y: b0.y, w: b0.w + 160, h: b0.h };
    opening(g, "rect", b, "#d0d4f0", (b) => {
      skyFill(g, b, ["#0a0826", "#1c1450", "#3a1f6a"]);
      const nb = g.createRadialGradient(b.x + b.w * 0.3, b.y + b.h * 0.6, 0, b.x + b.w * 0.3, b.y + b.h * 0.6, 200);
      nb.addColorStop(0, "rgba(255,120,200,0.45)");
      nb.addColorStop(1, "rgba(255,120,200,0)");
      g.fillStyle = nb;
      g.fillRect(b.x, b.y, b.w, b.h);
      const r = rng(31);
      for (let i = 0; i < 90; i++) circle(g, b.x + r() * b.w, b.y + r() * b.h, r() < 0.15 ? 2.4 : 1.1, "#ffffff");
      // a ringed planet and a small blue world with a moon
      const px = b.x + b.w * 0.72;
      const py = b.y + b.h * 0.45;
      g.beginPath();
      g.ellipse(px, py, 110, 26, -0.25, Math.PI, 0);
      stroke(g, "#ffd36b", 10);
      circle(g, px, py, 62, "#ff9fbf");
      g.fillStyle = "rgba(255,255,255,0.3)";
      g.fillRect(px - 60, py - 14, 120, 10);
      g.fillStyle = "rgba(180,60,120,0.25)";
      g.fillRect(px - 60, py + 14, 120, 12);
      g.beginPath();
      g.ellipse(px, py, 110, 26, -0.25, 0, Math.PI);
      stroke(g, "#ffd36b", 10);
      circle(g, b.x + b.w * 0.2, b.y + b.h * 0.3, 34, "#6fb8ff");
      circle(g, b.x + b.w * 0.2 - 8, b.y + b.h * 0.3 - 6, 16, "#8fe3a0");
      circle(g, b.x + b.w * 0.3, b.y + b.h * 0.2, 9, "#e8e8f8");
      // a tiny rocket
      g.save();
      g.translate(b.x + b.w * 0.45, b.y + b.h * 0.72);
      g.rotate(-0.6);
      g.fillStyle = "#ffffff";
      rr(g, -10, -26, 20, 44, 10);
      g.fill();
      circle(g, 0, -8, 5, "#6fb8ff");
      g.fillStyle = "#ff6f91";
      g.beginPath();
      g.moveTo(-10, 10);
      g.lineTo(-18, 22);
      g.lineTo(18, 22);
      g.lineTo(10, 10);
      g.fill();
      g.fillStyle = "#ffd36b";
      g.beginPath();
      g.moveTo(-6, 22);
      g.lineTo(0, 40);
      g.lineTo(6, 22);
      g.fill();
      g.restore();
      sheen(g, b);
    }, 22);
    // a control panel with blinking buttons
    const cx = w / 2 - 2.5 * PX;
    const cy = h - 1.25 * PX;
    g.fillStyle = "#d0d4f0";
    rr(g, cx, cy, 240, 110, 16);
    g.fill();
    g.strokeStyle = OUTLINE;
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = "#1c1450";
    rr(g, cx + 14, cy + 12, 110, 60, 10);
    g.fill();
    g.beginPath();
    for (let x = 0; x < 100; x += 4) g.lineTo(cx + 20 + x, cy + 42 + Math.sin(x / 8) * 14);
    stroke(g, "#29e6ff", 3);
    ["#ff6f91", "#ffd36b", "#8fe3a0", "#6fb8ff", "#c79bff", "#ff9a3d"].forEach((c, i) => {
      circle(g, cx + 150 + (i % 3) * 28, cy + 28 + Math.floor(i / 3) * 34, 10, c);
      glow(g, cx + 150 + (i % 3) * 28, cy + 28 + Math.floor(i / 3) * 34, 22, c, 0.4);
    });
    // a mission patch
    const mx = w / 2 + 2.4 * PX;
    const my = h - 1.6 * PX;
    circle(g, mx, my, 60, "#1c1450");
    circle(g, mx, my, 50, "#3a1f6a");
    g.fillStyle = "#ffd36b";
    starPath(g, mx, my, 34);
    g.fill();
    g.beginPath();
    g.arc(mx, my, 60, 0, Math.PI * 2);
    stroke(g, "#ff9fbf", 6);
    paintShade(g, w, h, "left", 0);
  },
  left(g, w, h, _m, doorX) {
    g.fillStyle = "#e6e8fb";
    g.fillRect(0, 0, w, h);
    for (let x = 10; x < w; x += 200) {
      g.fillStyle = "#f4f4ff";
      rr(g, x, 20, 186, h - 60, 24);
      g.fill();
      g.strokeStyle = "#c8cbe8";
      g.lineWidth = 3;
      g.stroke();
    }
    g.fillStyle = "#29e6ff";
    g.fillRect(0, h * 0.45 + 8, w, 10);
    // a sliding door with warning stripes
    const b = doorBox(doorX, h);
    opening(g, "rect", b, "#c8cbe8", (b) => {
      g.fillStyle = "#b9bde8";
      g.fillRect(b.x, b.y, b.w, b.h);
      g.fillStyle = "#a6abe0";
      g.fillRect(b.x + b.w / 2 - 3, b.y, 6, b.h);
      g.save();
      g.beginPath();
      g.rect(b.x, b.y + b.h - 60, b.w, 60);
      g.clip();
      for (let x = b.x - 60; x < b.x + b.w + 60; x += 40) {
        g.fillStyle = "#ffd36b";
        g.beginPath();
        g.moveTo(x, b.y + b.h);
        g.lineTo(x + 20, b.y + b.h);
        g.lineTo(x + 50, b.y + b.h - 60);
        g.lineTo(x + 30, b.y + b.h - 60);
        g.fill();
      }
      g.restore();
      circle(g, b.x + b.w / 2, b.y + b.h * 0.3, 30, "#1c1450");
      g.fillStyle = "#29e6ff";
      starPath(g, b.x + b.w / 2, b.y + b.h * 0.3, 18);
      g.fill();
    }, 18);
    // a round porthole
    const px = w / 2 + 0.75 * PX;
    const py = h - 1.55 * PX;
    opening(g, "round", { x: px - 70, y: py - 70, w: 140, h: 140 }, "#d0d4f0", (b) => {
      skyFill(g, b, ["#0a0826", "#2a1a5a"]);
      const r = rng(2);
      for (let i = 0; i < 20; i++) circle(g, b.x + r() * b.w, b.y + r() * b.h, 1.4, "#ffffff");
      circle(g, b.x + b.w * 0.6, b.y + b.h * 0.6, 26, "#ffd36b");
      circle(g, b.x + b.w * 0.6 - 8, b.y + b.h * 0.6 - 8, 6, "#e8b040");
    }, 16);
    paintShade(g, w, h, "right", 0.06);
  },
  floor(g, w, h) {
    const s = 0.6 * PX;
    for (let y = 0; y < h; y += s)
      for (let x = 0; x < w; x += s) {
        g.fillStyle = "#cfd2ee";
        g.fillRect(x, y, s, s);
        g.fillStyle = "#dcdff7";
        rr(g, x + 6, y + 6, s - 12, s - 12, 10);
        g.fill();
        for (const [dx, dy] of [
          [16, 16],
          [s - 16, 16],
          [16, s - 16],
          [s - 16, s - 16],
        ])
          circle(g, x + dx, y + dy, 3, "#b9bde0");
      }
    // glowing guide lines and a landing-pad rug
    g.fillStyle = "#29e6ff";
    g.fillRect(0, h * 0.15, w, 6);
    g.fillRect(w * 0.12, 0, 6, h);
    const [cx, cy] = ringRug(g, w, h, ["#3a1f6a", "#5a3a9a", "#3a1f6a", "#29e6ff", "#3a1f6a"], "rgba(255,211,107,0.8)");
    g.fillStyle = "#ffd36b";
    g.font = `bold ${0.4 * PX}px sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("H", cx, cy);
    floorShade(g, w, h, "50,40,100", "rgba(120,110,220,0.25)");
  },
  edge: ["#cfd2ee", "#9fa4d8"],
  particles: { kind: "sparkle", colors: ["#ffffff", "#9ff3ff", "#ffd36b"], count: 30, fall: 0.02, size: 0.1, sway: 0.18, glow: true },
};

// ---- 7. Wizard's Library --------------------------------------------------------------------------------

function bookcase(g: Ctx, x: number, y: number, bw: number, bh: number, seed: number) {
  g.fillStyle = "#6b3f2e";
  rr(g, x - 12, y - 12, bw + 24, bh + 24, 10);
  g.fill();
  g.strokeStyle = OUTLINE;
  g.lineWidth = 3;
  g.stroke();
  g.fillStyle = "#3e2220";
  g.fillRect(x, y, bw, bh);
  const r = rng(seed);
  const cols = ["#c0283f", "#3f6fc0", "#3f8f6a", "#d9a23d", "#7a4ab0", "#e86f8f"];
  const shelf = 92;
  for (let sy = y; sy + shelf <= y + bh + 1; sy += shelf) {
    let bx = x + 6;
    while (bx < x + bw - 22) {
      const bk = 16 + r() * 12;
      const tall = shelf - 14 - r() * 22;
      g.fillStyle = cols[Math.floor(r() * cols.length)];
      if (r() < 0.12) {
        // a leaning book
        g.save();
        g.translate(bx, sy + shelf - 6);
        g.rotate(-0.25);
        g.fillRect(0, -tall, bk, tall);
        g.restore();
        bx += bk + 12;
      } else {
        g.fillRect(bx, sy + shelf - 6 - tall, bk, tall);
        g.fillStyle = "rgba(255,220,140,0.6)";
        g.fillRect(bx + 3, sy + shelf - 6 - tall * 0.7, bk - 6, 3);
        bx += bk + 2;
      }
    }
    g.fillStyle = "#6b3f2e";
    g.fillRect(x, sy + shelf - 6, bw, 10);
  }
}
function candle(g: Ctx, x: number, y: number) {
  glow(g, x, y - 26, 70, "#ffd07a", 0.55);
  g.fillStyle = "#fff6e0";
  rr(g, x - 9, y - 20, 18, 46, 5);
  g.fill();
  g.fillStyle = "#ffb050";
  g.beginPath();
  g.moveTo(x, y - 46);
  g.quadraticCurveTo(x + 9, y - 30, x, y - 22);
  g.quadraticCurveTo(x - 9, y - 30, x, y - 46);
  g.fill();
  circle(g, x, y - 30, 3, "#fff6cc");
}

const LIBRARY: RoomTheme = {
  id: "library",
  back(g, w, h) {
    g.fillStyle = "#4a2a5e";
    g.fillRect(0, 0, w, h);
    // gold filigree diamonds
    g.strokeStyle = "rgba(255,210,120,0.22)";
    g.lineWidth = 2;
    scatter(w, h, 60, (x, y) => {
      g.beginPath();
      g.moveTo(x, y - 18);
      g.lineTo(x + 14, y);
      g.lineTo(x, y + 18);
      g.lineTo(x - 14, y);
      g.closePath();
      g.stroke();
    });
    dado(g, w, h, "#3a2050", "#d9a23d", "rgba(255,210,120,0.18)", 0.55 * PX);
    // tall bookcases either side of an arched window
    bookcase(g, w / 2 - 2.75 * PX, h - 2.05 * PX, 1.55 * PX, 1.95 * PX, 3);
    bookcase(g, w / 2 + 1.2 * PX, h - 2.05 * PX, 1.55 * PX, 1.95 * PX, 7);
    const b = windowBox(w, h);
    opening(g, "arch", b, "#d9a23d", (b) => {
      skyFill(g, b, ["#130c3a", "#3a2470", "#8a5aa8"]);
      const r = rng(40);
      for (let i = 0; i < 50; i++) circle(g, b.x + r() * b.w, b.y + r() * b.h * 0.7, r() < 0.2 ? 2 : 1, "#ffffff");
      circle(g, b.x + b.w * 0.5, b.y + b.h * 0.38, 56, "#fff3d0");
      glow(g, b.x + b.w * 0.5, b.y + b.h * 0.38, 140, "#fff3d0", 0.4);
      circle(g, b.x + b.w * 0.44, b.y + b.h * 0.34, 9, "rgba(220,200,160,0.5)");
      circle(g, b.x + b.w * 0.56, b.y + b.h * 0.44, 12, "rgba(220,200,160,0.5)");
      // castle towers in silhouette
      g.fillStyle = "#24164a";
      const base = b.y + b.h;
      for (const [tx, tw, th] of [
        [0.08, 40, 120],
        [0.22, 60, 90],
        [0.7, 50, 140],
        [0.84, 44, 100],
      ] as const) {
        const x = b.x + b.w * tx;
        g.fillRect(x, base - th, tw, th);
        g.beginPath();
        g.moveTo(x - 6, base - th);
        g.lineTo(x + tw / 2, base - th - 40);
        g.lineTo(x + tw + 6, base - th);
        g.fill();
        g.fillStyle = "#ffd36b";
        g.fillRect(x + tw / 2 - 5, base - th + 24, 10, 14);
        g.fillStyle = "#24164a";
      }
      // a little witch on a broom crossing the moon
      g.save();
      g.translate(b.x + b.w * 0.5, b.y + b.h * 0.4);
      g.fillStyle = "#24164a";
      g.fillRect(-36, 2, 64, 4);
      g.beginPath();
      g.moveTo(28, -2);
      g.lineTo(44, -8);
      g.lineTo(44, 16);
      g.lineTo(28, 10);
      g.fill();
      circle(g, -4, -10, 8, "#24164a");
      g.beginPath();
      g.moveTo(-14, -14);
      g.lineTo(-2, -34);
      g.lineTo(6, -14);
      g.fill();
      g.beginPath();
      g.moveTo(-10, -4);
      g.lineTo(6, 4);
      g.lineTo(-14, 6);
      g.fill();
      g.restore();
      sheen(g, b);
    }, 18);
    // floating candles
    for (const [x, y] of [
      [w / 2 - 0.55 * PX, 110],
      [w / 2 + 0.6 * PX, 90],
      [w / 2 - 1.05 * PX, 60],
      [w / 2 + 1.05 * PX, 130],
    ])
      candle(g, x, y);
    paintShade(g, w, h, "left", 0);
  },
  left(g, w, h, _m, doorX) {
    g.fillStyle = "#43265a";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(255,210,120,0.2)";
    g.lineWidth = 2;
    scatter(w, h, 60, (x, y) => {
      g.beginPath();
      g.moveTo(x, y - 18);
      g.lineTo(x + 14, y);
      g.lineTo(x, y + 18);
      g.lineTo(x - 14, y);
      g.closePath();
      g.stroke();
    });
    dado(g, w, h, "#3a2050", "#d9a23d", "rgba(255,210,120,0.18)", 0.55 * PX);
    opening(g, "arch", doorBox(doorX, h), "#d9a23d", (b) => {
      for (let x = b.x, i = 0; x < b.x + b.w; x += 30, i++) {
        g.fillStyle = i % 2 ? "#7a4a32" : "#704430";
        g.fillRect(x, b.y, 30, b.h);
      }
      g.fillStyle = "#2a1a1a";
      for (const y of [0.35, 0.75]) g.fillRect(b.x, b.y + b.h * y, b.w, 12);
      circle(g, b.x + b.w - 34, b.y + b.h * 0.55, 12, "#d9a23d");
      g.fillStyle = "#ffd36b";
      starPath(g, b.x + b.w / 2, b.y + b.h * 0.18, 20);
      g.fill();
    }, 18);
    // a potion shelf
    const sx = w / 2 + 0.25 * PX;
    const sy = h - 1.4 * PX;
    g.fillStyle = "#6b3f2e";
    rr(g, sx, sy, 260, 16, 4);
    g.fill();
    ["#8fe3a0", "#ff8fb8", "#6fd3ff", "#ffd36b"].forEach((c, i) => {
      const x = sx + 34 + i * 62;
      glow(g, x, sy - 24, 40, c, 0.5);
      circle(g, x, sy - 22, 20, c);
      g.fillStyle = "rgba(255,255,255,0.5)";
      g.fillRect(x - 6, sy - 58, 12, 20);
      circle(g, x - 6, sy - 28, 5, "rgba(255,255,255,0.7)");
      g.fillStyle = "#a07040";
      g.fillRect(x - 7, sy - 64, 14, 8);
    });
    candle(g, sx + 280, sy);
    paintShade(g, w, h, "right", 0.06);
  },
  floor(g, w, h) {
    // basket-weave parquet: squares of three planks, turned every other square
    const sq = 0.48 * PX;
    const pl = sq / 3;
    for (let y = 0, i = 0; y < h; y += sq, i++)
      for (let x = 0, j = 0; x < w; x += sq, j++)
        for (let k = 0; k < 3; k++) {
          const across = (i + j) % 2 === 0;
          g.fillStyle = ["#8a5a3e", "#7e5136", "#946244"][(k + i + j) % 3];
          if (across) g.fillRect(x, y + k * pl, sq, pl);
          else g.fillRect(x + k * pl, y, pl, sq);
          g.strokeStyle = "rgba(40,20,10,0.3)";
          g.lineWidth = 2;
          if (across) g.strokeRect(x, y + k * pl, sq, pl);
          else g.strokeRect(x + k * pl, y, pl, sq);
        }
    // a round rug with a moon-and-stars circle (a friendly charm, not a spell)
    const [cx, cy] = ringRug(g, w, h, ["#3a2470", "#5a3a9a", "#3a2470", "#d9a23d", "#3a2470"], "rgba(255,211,107,0.7)");
    circle(g, cx, cy, 0.4 * PX, "#ffe7a0");
    circle(g, cx + 26, cy - 14, 0.36 * PX, "#3a2470");
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      g.fillStyle = "#ffd36b";
      starPath(g, cx + Math.cos(a) * 0.75 * PX, cy + Math.sin(a) * 0.75 * PX, 14);
      g.fill();
    }
    floorShade(g, w, h, "30,10,40", "rgba(60,20,80,0.3)");
  },
  edge: ["#6b3f2e", "#3e2220"],
  particles: { kind: "sparkle", colors: ["#ffd36b", "#ffe7a0", "#c9a8ff"], count: 34, fall: -0.08, size: 0.09, sway: 0.15, glow: true },
};

// ---- 8. Tết Home (Vietnamese New Year) ------------------------------------------------------------------

function lantern(g: Ctx, x: number, y: number, s: number) {
  g.beginPath();
  g.moveTo(x, 0);
  g.lineTo(x, y - 40 * s);
  stroke(g, "#8a5232", 2);
  glow(g, x, y, 90 * s, "#ff8040", 0.45);
  g.fillStyle = "#e8263d";
  g.beginPath();
  g.ellipse(x, y, 40 * s, 34 * s, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "#ffd54a";
  g.lineWidth = 2;
  for (const k of [-0.5, 0, 0.5]) {
    g.beginPath();
    g.ellipse(x, y, 40 * s * Math.abs(k || 0.05), 34 * s, 0, 0, Math.PI * 2);
    g.stroke();
  }
  g.fillStyle = "#ffd54a";
  g.fillRect(x - 18 * s, y - 40 * s, 36 * s, 8 * s);
  g.fillRect(x - 18 * s, y + 32 * s, 36 * s, 8 * s);
  for (let k = -2; k <= 2; k++) g.fillRect(x + k * 6 * s - 1, y + 40 * s, 2.5, 26 * s);
}
function maiBranch(g: Ctx, x: number, y: number, dir: number, len: number, seed: number) {
  const r = rng(seed);
  g.beginPath();
  g.moveTo(x, y);
  g.quadraticCurveTo(x + dir * len * 0.4, y - len * 0.1, x + dir * len, y - len * 0.35);
  stroke(g, "#5a3424", 8);
  for (let i = 0; i < 4; i++) {
    const t = 0.25 + i * 0.2;
    const bx = x + dir * len * t;
    const by = y - len * 0.35 * t * t;
    g.beginPath();
    g.moveTo(bx, by);
    g.lineTo(bx + dir * 30, by - 40 + r() * 20);
    stroke(g, "#5a3424", 4);
    blossom(g, bx + dir * 30, by - 40, 13, "#ffd23d", "#e86f1c");
  }
  for (let i = 0; i < 12; i++) {
    const t = r();
    blossom(g, x + dir * len * t + (r() - 0.5) * 30, y - len * 0.35 * t * t + (r() - 0.5) * 30, 9 + r() * 5, "#ffd23d", "#e86f1c");
  }
}

const TET: RoomTheme = {
  id: "tet",
  back(g, w, h) {
    g.fillStyle = "#fff1c9";
    g.fillRect(0, 0, w, h);
    scatter(w, h, 80, (x, y) => blossom(g, x, y, 8, "rgba(240,190,80,0.25)", "rgba(220,140,60,0.25)"));
    // red lacquered lower wall with a gold line
    const top = h - 0.6 * PX;
    g.fillStyle = "#b8202e";
    g.fillRect(0, top, w, h - top);
    g.strokeStyle = "#ffd54a";
    g.lineWidth = 3;
    for (let x = 30; x < w; x += 120) {
      rr(g, x, top + 18, 96, 0.6 * PX - 52, 8);
      g.stroke();
    }
    g.fillStyle = "#ffd54a";
    g.fillRect(0, top - 8, w, 10);
    const b = windowBox(w, h);
    opening(g, "rect", b, "#8a3a2a", (b) => {
      skyFill(g, b, ["#9fd8ff", "#dff3ff", "#fff1dc"]);
      cloud(g, b.x + b.w * 0.25, b.y + b.h * 0.3, 0.9, "#ffffff");
      hills(g, b, b.h * 0.78, "#a8dca0", 10, 1);
      // rooftops of the neighbourhood with lanterns strung between them
      g.fillStyle = "#c2553a";
      for (const tx of [0.05, 0.35, 0.65]) {
        g.beginPath();
        g.moveTo(b.x + b.w * tx, b.y + b.h * 0.85);
        g.lineTo(b.x + b.w * (tx + 0.13), b.y + b.h * 0.68);
        g.lineTo(b.x + b.w * (tx + 0.26), b.y + b.h * 0.85);
        g.fill();
      }
      g.beginPath();
      g.moveTo(b.x, b.y + b.h * 0.45);
      g.quadraticCurveTo(b.x + b.w / 2, b.y + b.h * 0.62, b.x + b.w, b.y + b.h * 0.45);
      stroke(g, "rgba(90,50,40,0.6)", 2);
      for (let k = 1; k < 6; k++) {
        const t = k / 6;
        const x = b.x + b.w * t;
        const y = b.y + b.h * (0.45 + 0.17 * 4 * t * (1 - t)) + 12;
        g.fillStyle = "#e8263d";
        g.beginPath();
        g.ellipse(x, y, 11, 9, 0, 0, Math.PI * 2);
        g.fill();
      }
      maiBranch(g, b.x - 10, b.y + b.h * 0.42, 1, b.w * 0.55, 6);
      sheen(g, b);
    }, 18);
    sill(g, b, "#8a3a2a");
    // a red banner with New Year wishes, gold text
    const bx = w / 2 - 1.1 * PX;
    g.fillStyle = "#c8202e";
    rr(g, bx, 18, 2.2 * PX, 52, 8);
    g.fill();
    g.strokeStyle = "#ffd54a";
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = "#ffd54a";
    g.font = "bold 34px serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("Chúc Mừng Năm Mới", w / 2, 45);
    // vertical red couplet scrolls with gold blossoms, and lanterns
    for (const x of [w / 2 - 1.55 * PX, w / 2 + 1.35 * PX]) {
      g.fillStyle = "#c8202e";
      g.fillRect(x, 100, 50, 280);
      g.strokeStyle = "#ffd54a";
      g.lineWidth = 2;
      g.strokeRect(x + 5, 105, 40, 270);
      for (let k = 0; k < 5; k++) blossom(g, x + 25, 140 + k * 52, 12, "#ffd54a", "#e86f1c");
    }
    lantern(g, w / 2 - 2.35 * PX, 160, 1.1);
    lantern(g, w / 2 + 2.35 * PX, 170, 1.1);
    // a little altar shelf with a fruit tray (five fruits) and a kumquat pot
    const sx = w / 2 - 2.7 * PX;
    const sy = h - 0.95 * PX;
    g.fillStyle = "#8a3a2a";
    rr(g, sx, sy, 0.95 * PX, 16, 4);
    g.fill();
    for (const [dx, c, r] of [
      [40, "#ffd23d", 18],
      [70, "#8fcf5a", 20],
      [100, "#ff8a3d", 16],
      [124, "#e8263d", 14],
      [84, "#ffe08a", 15],
    ] as const)
      circle(g, sx + dx, sy - r, r, c);
    const kx = w / 2 + 2.45 * PX;
    g.fillStyle = "#3a6ab0";
    rr(g, kx - 34, sy - 40, 68, 56, 10);
    g.fill();
    for (let k = 0; k < 14; k++) circle(g, kx + Math.cos(k * 2.4) * 40, sy - 80 + Math.sin(k * 1.7) * 32, 16, "#4f9a5a");
    for (let k = 0; k < 9; k++) circle(g, kx + Math.cos(k * 1.9) * 34, sy - 80 + Math.sin(k * 2.7) * 26, 7, "#ff9a1f");
    paintShade(g, w, h, "left", 0);
  },
  left(g, w, h, _m, doorX) {
    g.fillStyle = "#fde8b8";
    g.fillRect(0, 0, w, h);
    scatter(w, h, 80, (x, y) => blossom(g, x, y, 8, "rgba(240,190,80,0.25)", "rgba(220,140,60,0.25)"));
    const top = h - 0.6 * PX;
    g.fillStyle = "#b8202e";
    g.fillRect(0, top, w, h - top);
    g.fillStyle = "#ffd54a";
    g.fillRect(0, top - 8, w, 10);
    opening(g, "rect", doorBox(doorX, h), "#8a3a2a", (b) => {
      g.fillStyle = "#c8202e";
      g.fillRect(b.x, b.y, b.w, b.h);
      g.fillStyle = "#b01a28";
      g.fillRect(b.x + b.w / 2 - 2, b.y, 4, b.h);
      for (const dx of [0.25, 0.75]) {
        g.strokeStyle = "#ffd54a";
        g.lineWidth = 3;
        rr(g, b.x + b.w * dx - 36, b.y + 30, 72, b.h * 0.4, 6);
        g.stroke();
        rr(g, b.x + b.w * dx - 36, b.y + b.h * 0.55, 72, b.h * 0.35, 6);
        g.stroke();
        circle(g, b.x + b.w * dx + (dx < 0.5 ? 26 : -26), b.y + b.h * 0.52, 7, "#ffd54a");
      }
      // a paper "phúc" diamond on the door (a lucky blessing), with a blossom
      g.save();
      g.translate(b.x + b.w / 2, b.y + b.h * 0.25);
      g.rotate(Math.PI / 4);
      g.fillStyle = "#ffd54a";
      g.fillRect(-34, -34, 68, 68);
      g.restore();
      blossom(g, b.x + b.w / 2, b.y + b.h * 0.25, 20, "#e8263d", "#ffd54a");
    }, 18);
    // a peach blossom vase on a stand, painted on the wall side
    const vx = w / 2 + 0.85 * PX;
    const vy = h - 0.55 * PX;
    g.fillStyle = "#3a6ab0";
    g.beginPath();
    g.moveTo(vx - 30, vy);
    g.quadraticCurveTo(vx - 50, vy - 70, vx - 16, vy - 100);
    g.lineTo(vx + 16, vy - 100);
    g.quadraticCurveTo(vx + 50, vy - 70, vx + 30, vy);
    g.closePath();
    g.fill();
    g.strokeStyle = "#ffffff";
    g.lineWidth = 3;
    g.beginPath();
    g.arc(vx, vy - 56, 16, 0, Math.PI * 2);
    g.stroke();
    const r = rng(14);
    for (const [ex, ey] of [
      [-120, -300],
      [-20, -340],
      [100, -280],
      [-70, -200],
      [60, -210],
    ]) {
      g.beginPath();
      g.moveTo(vx, vy - 100);
      g.quadraticCurveTo(vx + ex * 0.3, vy - 160, vx + ex, vy + ey);
      stroke(g, "#5a3424", 5);
      for (let k = 0; k < 5; k++) {
        const t = 0.4 + r() * 0.6;
        blossom(g, vx + ex * t + (r() - 0.5) * 20, vy - 100 + (ey + 100) * t + (r() - 0.5) * 20, 10, "#ff9fbf", "#e8364f");
      }
    }
    paintShade(g, w, h, "right", 0.05);
  },
  floor(g, w, h) {
    // terracotta tiles
    const s = 0.4 * PX;
    for (let y = 0, i = 0; y < h; y += s, i++)
      for (let x = 0, j = 0; x < w; x += s, j++) {
        g.fillStyle = (i * 7 + j * 3) % 5 ? "#d9774f" : "#d06e48";
        g.fillRect(x, y, s, s);
        g.fillStyle = "rgba(255,255,255,0.08)";
        g.fillRect(x + 6, y + 6, s - 12, 8);
        g.strokeStyle = "#f2c9a0";
        g.lineWidth = 4;
        g.strokeRect(x, y, s, s);
      }
    // a round woven bamboo mat
    const cx = w / 2 + 0.1 * PX;
    const cy = h / 2 + 0.3 * PX;
    g.fillStyle = "rgba(80,30,20,0.18)";
    g.beginPath();
    g.arc(cx + 8, cy + 10, 1.2 * PX, 0, Math.PI * 2);
    g.fill();
    circle(g, cx, cy, 1.2 * PX, "#e8c77a");
    g.strokeStyle = "rgba(150,110,40,0.4)";
    g.lineWidth = 3;
    for (let k = 1; k < 12; k++) {
      g.beginPath();
      g.arc(cx, cy, k * 0.1 * PX, 0, Math.PI * 2);
      g.stroke();
    }
    g.strokeStyle = "#c8202e";
    g.lineWidth = 12;
    g.beginPath();
    g.arc(cx, cy, 1.12 * PX, 0, Math.PI * 2);
    g.stroke();
    blossom(g, cx, cy, 0.3 * PX, "#ffd23d", "#e86f1c");
    floorShade(g, w, h, "110,40,20", "rgba(255,200,150,0.2)");
  },
  edge: ["#d9774f", "#a8502f"],
  particles: { kind: "petal", colors: ["#ffd23d", "#ffe27a", "#ff9fbf"], count: 40, fall: 0.2, size: 0.085, sway: 0.3 },
};

// ---- 9. Treehouse ---------------------------------------------------------------------------------------

function vines(g: Ctx, w: number, seed: number) {
  const r = rng(seed);
  for (let x = 40; x < w; x += 180 + r() * 120) {
    const len = 120 + r() * 160;
    g.beginPath();
    g.moveTo(x, 0);
    for (let y = 0; y < len; y += 10) g.lineTo(x + Math.sin(y / 24 + x) * 10, y);
    stroke(g, "#4f9a5a", 4);
    for (let y = 20; y < len; y += 26) {
      const lx = x + Math.sin(y / 24 + x) * 10;
      g.fillStyle = y % 52 ? "#6fcf7f" : "#4fb06a";
      g.beginPath();
      g.ellipse(lx + (y % 52 ? 12 : -12), y, 12, 7, y % 52 ? 0.5 : -0.5, 0, Math.PI * 2);
      g.fill();
    }
  }
}
function boards(g: Ctx, w: number, h: number) {
  for (let x = 0, i = 0; x < w; x += 64, i++) {
    g.fillStyle = ["#e2b27e", "#d9a873", "#e8bb88"][i % 3];
    g.fillRect(x, 0, 64, h);
    g.fillStyle = "rgba(120,70,30,0.25)";
    g.fillRect(x, 0, 3, h);
    circle(g, x + 32, 30, 4, "#a87040");
    circle(g, x + 32, h - 40, 4, "#a87040");
    g.strokeStyle = "rgba(150,90,40,0.15)";
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(x + 30, 200 + ((i * 137) % 300), 8, 18, 0, 0, Math.PI * 2);
    g.stroke();
  }
}

const TREEHOUSE: RoomTheme = {
  id: "treehouse",
  back(g, w, h) {
    boards(g, w, h);
    // a big round-cornered opening onto the forest canopy
    const b0 = windowBox(w, h);
    const b = { x: b0.x - 40, y: b0.y - 10, w: b0.w + 80, h: b0.h + 20 };
    opening(g, "arch", b, "#8a5a32", (b) => {
      skyFill(g, b, ["#a8e6ff", "#e0f6ff", "#fff8e0"]);
      cloud(g, b.x + b.w * 0.3, b.y + b.h * 0.25, 0.8, "#ffffff");
      const r = rng(50);
      for (let i = 0; i < 30; i++)
        circle(g, b.x + r() * b.w, b.y + b.h * (0.55 + r() * 0.45), 30 + r() * 30, ["#6fcf7f", "#4fb06a", "#8fdc8f"][i % 3]);
      // a bird on a branch
      g.beginPath();
      g.moveTo(b.x + b.w, b.y + b.h * 0.45);
      g.lineTo(b.x + b.w * 0.6, b.y + b.h * 0.52);
      stroke(g, "#6b4028", 9);
      const bx = b.x + b.w * 0.7;
      const by = b.y + b.h * 0.46;
      g.fillStyle = "#6fb8ff";
      g.beginPath();
      g.ellipse(bx, by, 18, 14, 0, 0, Math.PI * 2);
      g.fill();
      circle(g, bx - 14, by - 10, 10, "#6fb8ff");
      circle(g, bx - 17, by - 12, 2.5, "#22304a");
      g.fillStyle = "#ffb03d";
      g.beginPath();
      g.moveTo(bx - 24, by - 10);
      g.lineTo(bx - 32, by - 7);
      g.lineTo(bx - 24, by - 5);
      g.fill();
      g.fillStyle = "#ffd6d6";
      g.beginPath();
      g.ellipse(bx - 2, by + 4, 9, 7, 0, 0, Math.PI * 2);
      g.fill();
      sheen(g, b);
    }, 22);
    // leaves growing in round the frame
    const r = rng(9);
    for (let i = 0; i < 24; i++) {
      const a = Math.PI + r() * Math.PI;
      const x = b.x + b.w / 2 + Math.cos(a) * (b.w / 2 + 8);
      const y = b.y + b.w / 2 + Math.sin(a) * (b.w / 2 + 8);
      g.fillStyle = ["#6fcf7f", "#4fb06a"][i % 2];
      g.beginPath();
      g.ellipse(x, Math.max(y, b.y - 10), 16, 9, a, 0, Math.PI * 2);
      g.fill();
    }
    vines(g, w, 3);
    // jar lanterns with fireflies, and a little birdhouse
    for (const x of [w / 2 - 1.75 * PX, w / 2 + 1.8 * PX]) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, 120);
      stroke(g, "#8a5a32", 3);
      glow(g, x, 160, 90, "#e8ff8a", 0.5);
      g.fillStyle = "rgba(220,255,240,0.5)";
      rr(g, x - 26, 120, 52, 70, 14);
      g.fill();
      g.strokeStyle = OUTLINE;
      g.lineWidth = 2.5;
      g.stroke();
      g.fillStyle = "#8a5a32";
      g.fillRect(x - 28, 114, 56, 10);
      for (const [dx, dy] of [
        [-8, 150],
        [10, 162],
        [0, 176],
      ])
        circle(g, x + dx, dy, 4, "#f4ff9a");
    }
    const hx = w / 2 + 2.55 * PX;
    const hy = h - 1.55 * PX;
    g.fillStyle = "#ff9a6b";
    rr(g, hx - 40, hy, 80, 80, 8);
    g.fill();
    g.fillStyle = "#c0503a";
    g.beginPath();
    g.moveTo(hx - 54, hy + 4);
    g.lineTo(hx, hy - 40);
    g.lineTo(hx + 54, hy + 4);
    g.fill();
    circle(g, hx, hy + 36, 14, "#5a3424");
    g.fillStyle = "#8a5a32";
    g.fillRect(hx - 3, hy + 56, 6, 20);
    paintShade(g, w, h, "left", 0);
  },
  left(g, w, h, _m, doorX) {
    boards(g, w, h);
    vines(g, w, 6);
    // a round wooden door
    opening(g, "arch", doorBox(doorX, h), "#8a5a32", (b) => {
      for (let x = b.x, i = 0; x < b.x + b.w; x += 34, i++) {
        g.fillStyle = i % 2 ? "#a86a3a" : "#9c6034";
        g.fillRect(x, b.y, 34, b.h);
      }
      opening(g, "round", { x: b.x + b.w / 2 - 34, y: b.y + 50, w: 68, h: 68 }, "#6b4028", (o) => skyFill(g, o, ["#a8e6ff", "#6fcf7f"]), 8);
      circle(g, b.x + b.w - 30, b.y + b.h * 0.58, 10, "#ffd36b");
    }, 18);
    // a rope ladder going up through a hatch
    const lx = w / 2 + 0.85 * PX;
    g.fillStyle = "#6b4028";
    rr(g, lx - 70, 0, 140, 26, 6);
    g.fill();
    for (const dx of [-40, 40]) {
      g.beginPath();
      g.moveTo(lx + dx, 20);
      g.lineTo(lx + dx, h - 0.6 * PX);
      stroke(g, "#c9a06a", 6);
    }
    for (let y = 70; y < h - 0.6 * PX; y += 52) {
      g.fillStyle = "#a86a3a";
      rr(g, lx - 48, y, 96, 14, 6);
      g.fill();
    }
    paintShade(g, w, h, "right", 0.05);
  },
  floor(g, w, h) {
    planks(g, w, h, "#d9a873", "#cf9e68", 0.36 * PX);
    // a big leaf rug
    const cx = w / 2 + 0.1 * PX;
    const cy = h / 2 + 0.3 * PX;
    g.fillStyle = "rgba(60,40,20,0.15)";
    g.beginPath();
    g.ellipse(cx + 10, cy + 12, 1.35 * PX, 0.95 * PX, -0.3, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#7fcf8f";
    g.beginPath();
    g.ellipse(cx, cy, 1.35 * PX, 0.95 * PX, -0.3, 0, Math.PI * 2);
    g.fill();
    g.save();
    g.translate(cx, cy);
    g.rotate(-0.3);
    g.beginPath();
    g.moveTo(-1.3 * PX, 0);
    g.lineTo(1.3 * PX, 0);
    stroke(g, "#5fb070", 8);
    for (let k = -4; k <= 4; k++) {
      g.beginPath();
      g.moveTo(k * 0.25 * PX, 0);
      g.lineTo(k * 0.25 * PX + 0.2 * PX, -0.6 * PX);
      g.moveTo(k * 0.25 * PX, 0);
      g.lineTo(k * 0.25 * PX + 0.2 * PX, 0.6 * PX);
      stroke(g, "#5fb070", 4);
    }
    g.restore();
    // dappled sunlight through the leaves
    g.save();
    g.globalCompositeOperation = "lighter";
    const r = rng(60);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = "rgba(255,250,200,0.12)";
      g.beginPath();
      g.ellipse(r() * w, r() * h * 0.8, 20 + r() * 40, 12 + r() * 20, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    floorShade(g, w, h, "80,50,20", "rgba(200,240,190,0.2)");
  },
  edge: ["#8fd69a", "#5fb070"],
  particles: { kind: "leaf", colors: ["#7fcf8f", "#a8dc6f", "#ffc36b"], count: 26, fall: 0.18, size: 0.1, sway: 0.4 },
};

/** Every painted room theme, by id. */
export const ROOM_THEMES: Record<string, RoomTheme> = {
  starlight: STARLIGHT,
  sakura: SAKURA,
  ocean: OCEAN,
  candy: CANDY,
  cabin: CABIN,
  station: STATION,
  library: LIBRARY,
  tet: TET,
  treehouse: TREEHOUSE,
};

/** Moods (backdrop, bloom, the window sky where a theme uses it) to go with the rooms. */
export const ROOM_MOODS: Record<string, Partial<Mood>> = {
  starlight: { sky: ["#0d1140", "#29286e", "#6a4f9e"], backdrop: ["#2a2350", "#493a78"], bloom: 0.45, stars: true },
  sakura: { sky: ["#9fd8ff", "#dff3ff", "#ffeef2"], backdrop: ["#fff3f6", "#ffdbe8"], bloom: 0.15 },
  ocean: { sky: ["#5fd3f0", "#1e8fc7", "#135e94"], backdrop: ["#2a8fc0", "#0f5d8c"], bloom: 0.3 },
  candy: { sky: ["#c9b8ff", "#ffd1ec", "#fff1dc"], backdrop: ["#fff0f7", "#ffd6ea"], bloom: 0.15 },
  cabin: { sky: ["#b8c8e8", "#dfe8f6", "#f4f7ff"], backdrop: ["#e8eef8", "#cdd8ec"], bloom: 0.25 },
  station: { sky: ["#0a0826", "#1c1450", "#3a1f6a"], backdrop: ["#140c34", "#3a1f6a"], bloom: 0.5, stars: true },
  library: { sky: ["#130c3a", "#3a2470", "#8a5aa8"], backdrop: ["#1e1230", "#3a2050"], bloom: 0.5 },
  tet: { sky: ["#9fd8ff", "#dff3ff", "#fff1dc"], backdrop: ["#fff3d6", "#ffd9a0"], bloom: 0.2 },
  treehouse: { sky: ["#a8e6ff", "#e0f6ff", "#fff8e0"], backdrop: ["#e8f8e0", "#bfe6b0"], bloom: 0.18 },
};

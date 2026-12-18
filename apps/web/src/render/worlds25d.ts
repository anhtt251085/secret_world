/**
 * v2.0: painted 2.5D open worlds. A world is a round plaza the character walks on, a painted ground that
 * runs out to the horizon, a painted panorama all the way round, scenery as cut-out cards that face the
 * camera, and something drifting in the air. The camera follows the character, like the neon district.
 * The design notes are in docs/v2_rooms.md.
 *
 * Everything is painted in code (canvas and SVG) to fix structure and scale; an illustrator's paintings can
 * replace any card, ground or panorama one at a time.
 */
import * as THREE from "three";
import { billboard, buildParticles, cardProp, flat, OUTLINE, painted, plane, vgrad, type CardArt, type Ctx, type Owned, type ParticleSpec } from "./cozyRoom25d";
import type { CameraSpec, Environment, Mood } from "./environment";

/** The walkable plaza's radius (m). */
export const PLAZA = 9;
const GROUND_M = 56; // painted ground (m), centred on the plaza
const GPX = 24; // ground texture pixels per metre
const HORIZON_R = 75; // panorama cylinder radius (m)

export const WORLD25_CAMERA: CameraSpec = {
  follow: true,
  fov: 46,
  start: [0, 2.3, 6.6],
  target: [0, 1.1, 0],
  minDistance: 4,
  maxDistance: 16,
  minPolar: 0.95,
  maxPolar: 1.38,
  azimuth: null,
};

export interface Scenery {
  art: string;
  x: number;
  z: number;
  /** Size multiplier. */
  s?: number;
  /** Keep-out radius on the plaza (m); scenery off the plaza needs none. */
  r?: number;
}

export interface WorldTheme {
  id: string;
  /** Painted round the horizon (2048 x 512 px canvas, the left and right edges meet). */
  panorama(g: Ctx, w: number, h: number): void;
  /** The ground: GROUND_M metres square, GPX pixels per metre, the plaza at the centre. */
  ground(g: Ctx, w: number, h: number): void;
  /** Ground beyond the painted square, out to the horizon. */
  far: string;
  scenery: Scenery[];
  particles?: ParticleSpec;
  fog?: { color: number; density: number };
}

// ---- helpers ----------------------------------------------------------------------------------------------

const O = `stroke="${OUTLINE}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"`;
const card = (w: number, box: [number, number], svg: string): CardArt => ({ w, h: (w * box[1]) / box[0], box, svg });
function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
const blob = (cx: number, cy: number, r: number, fill: string, n = 7, seed = 1) => {
  const rnd = rng(seed);
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const rr = r * (0.42 + rnd() * 0.12);
    return `<circle cx="${(cx + Math.cos(a) * r * 0.55).toFixed(1)}" cy="${(cy + Math.sin(a) * r * 0.45).toFixed(1)}" r="${rr.toFixed(1)}" fill="${fill}"/>`;
  }).join("") + `<circle cx="${cx}" cy="${cy}" r="${(r * 0.6).toFixed(1)}" fill="${fill}"/>`;
};
/** A fluffy crown: an outlined pass under a fill pass so only the outer edge is outlined. */
const crown = (cx: number, cy: number, r: number, fill: string, light: string, seed = 1) =>
  `<g ${O}>${blob(cx, cy, r, fill, 7, seed)}</g>${blob(cx, cy, r, fill, 7, seed)}${blob(cx - r * 0.18, cy - r * 0.2, r * 0.55, light, 5, seed + 3)}`;
const flower = (x: number, y: number, r: number, petal: string, centre: string) =>
  Array.from({ length: 5 }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    return `<circle cx="${(x + Math.cos(a) * r * 0.6).toFixed(1)}" cy="${(y + Math.sin(a) * r * 0.6).toFixed(1)}" r="${(r * 0.5).toFixed(1)}" fill="${petal}"/>`;
  }).join("") + `<circle cx="${x}" cy="${y}" r="${(r * 0.3).toFixed(1)}" fill="${centre}"/>`;
const star = (x: number, y: number, r: number, fill: string) => {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    return `${(x + Math.cos(a) * rr).toFixed(1)} ${(y + Math.sin(a) * rr).toFixed(1)}`;
  });
  return `<path d="M${pts.join("L")}Z" fill="${fill}" ${O}/>`;
};
const lanternSvg = (x: number, y: number, s: number, c = "#e8263d") =>
  `<ellipse cx="${x}" cy="${y}" rx="${16 * s}" ry="${13 * s}" fill="${c}" ${O}/><rect x="${x - 8 * s}" y="${y - 17 * s}" width="${16 * s}" height="5" fill="#ffd54a"/><rect x="${x - 8 * s}" y="${y + 12 * s}" width="${16 * s}" height="5" fill="#ffd54a"/><path d="M${x} ${y + 17 * s}v${12 * s}" stroke="#ffd54a" stroke-width="3"/>`;

// ---- scenery cards ---------------------------------------------------------------------------------------

const TREE = (crownFill: string, light: string, extra = "", trunk = "#a8704a") =>
  `<path d="M140 380L146 240Q150 200 130 170M146 250Q160 210 190 190" fill="none" stroke="${OUTLINE}" stroke-width="26" stroke-linecap="round"/><path d="M140 380L146 240Q150 200 130 170M146 250Q160 210 190 190" fill="none" stroke="${trunk}" stroke-width="18" stroke-linecap="round"/>${crown(150, 130, 120, crownFill, light, 4)}${extra}`;

export const SCENERY: Record<string, CardArt> = {
  tree_sakura: card(3.6, [300, 380], TREE("#ffc2d6", "#ffe0ea", [80, 120, 170, 210, 140, 110, 190].map((x, i) => flower(x, 90 + (i % 3) * 40, 11, "#ffffff", "#ff8fb8")).join(""), "#6b4048")),
  tree_round: card(3.4, [300, 380], TREE("#7fcf8f", "#a8e6a8", flower(110, 110, 9, "#ffffff", "#ffd36b") + flower(190, 150, 9, "#ffffff", "#ffd36b"))),
  tree_autumn: card(3.4, [300, 380], TREE("#ffb36b", "#ffd08a")),
  pine_snow: card(2.6, [200, 360], `<rect x="88" y="300" width="24" height="60" fill="#8a5a3a" ${O}/>${[0, 1, 2]
    .map((k) => `<path d="M100 ${40 + k * 70}L${30 + k * -10} ${150 + k * 70}H${170 + k * 10}Z" fill="#3f8f6a" ${O}/><path d="M100 ${40 + k * 70}L${70 - k * 4} ${90 + k * 70}Q100 ${102 + k * 70} ${130 + k * 4} ${90 + k * 70}Z" fill="#ffffff"/>`)
    .join("")}`),
  palm: card(3.4, [300, 400], `<path d="M150 400Q140 280 170 150" fill="none" stroke="${OUTLINE}" stroke-width="26" stroke-linecap="round"/><path d="M150 400Q140 280 170 150" fill="none" stroke="#c99a5a" stroke-width="18" stroke-linecap="round" stroke-dasharray="14 4"/>${[
    [-1, -0.3],
    [1, -0.2],
    [-1, 0.5],
    [1, 0.6],
    [0.1, -1],
  ]
    .map(([dx, dy]) => `<path d="M170 150Q${170 + dx * 70} ${150 + dy * 60 - 40} ${170 + dx * 130} ${150 + dy * 90 + 30}Q${170 + dx * 60} ${150 + dy * 40} 170 150Z" fill="#4fb06a" ${O}/>`)
    .join("")}<circle cx="160" cy="165" r="12" fill="#8a5a3a" ${O}/><circle cx="182" cy="168" r="12" fill="#8a5a3a" ${O}/>`),
  lollipop_tree: card(2.4, [200, 380], `<rect x="92" y="160" width="16" height="220" fill="#ffffff" ${O}/><circle cx="100" cy="100" r="90" fill="#ff8fb8" ${O}/><path d="M100 100m-60 0a60 60 0 1 1 120 0a40 40 0 1 1 -80 0a20 20 0 1 1 40 0" fill="none" stroke="#ffffff" stroke-width="12" stroke-linecap="round"/>`),
  lollipop_blue: card(2.0, [200, 380], `<rect x="92" y="160" width="16" height="220" fill="#ffffff" ${O}/><circle cx="100" cy="100" r="90" fill="#7fc8ff" ${O}/><path d="M30 70Q100 20 170 70M20 110Q100 60 180 110M30 150Q100 100 170 150" fill="none" stroke="#ffffff" stroke-width="12"/>`),
  candy_cane: card(1.2, [120, 380], `<path d="M60 380V90Q60 30 100 40Q118 46 112 80" fill="none" stroke="${OUTLINE}" stroke-width="34" stroke-linecap="round"/><path d="M60 380V90Q60 30 100 40Q118 46 112 80" fill="none" stroke="#ffffff" stroke-width="26" stroke-linecap="round"/><path d="M60 380V90Q60 30 100 40Q118 46 112 80" fill="none" stroke="#ff3b5c" stroke-width="26" stroke-dasharray="18 18"/>`),
  gumdrop: card(1.3, [200, 160], `<path d="M20 150Q10 30 100 20Q190 30 180 150Z" fill="#8fe3a0" ${O}/><circle cx="70" cy="60" r="10" fill="#ffffff" opacity=".7"/>${[50, 90, 130, 150, 70].map((x, i) => `<circle cx="${x}" cy="${80 + (i % 3) * 22}" r="4" fill="#ffffff"/>`).join("")}`),
  cupcake_house: card(3.6, [320, 360], `<path d="M50 200L80 350H240L270 200Z" fill="#e8a26b" ${O}/>${[90, 130, 170, 210].map((x) => `<path d="M${x} 205L${x + 8} 350" stroke="${OUTLINE}" stroke-width="3" opacity=".4"/>`).join("")}<rect x="130" y="270" width="60" height="80" rx="30" fill="#ff8fb8" ${O}/><circle cx="100" cy="250" r="18" fill="#fff6cc" ${O}/><circle cx="220" cy="250" r="18" fill="#fff6cc" ${O}/>${crown(160, 160, 150, "#ffd1e3", "#ffffff", 9)}<circle cx="160" cy="40" r="22" fill="#ff3b5c" ${O}/>`),
  house_cottage: card(4.0, [360, 340], `<rect x="60" y="150" width="240" height="190" fill="#fff4e6" ${O}/><path d="M30 165L180 40L330 165Z" fill="#ff8f8f" ${O}/><rect x="150" y="240" width="60" height="100" rx="28" fill="#a9d4f5" ${O}/><rect x="80" y="190" width="50" height="50" rx="8" fill="#fff6cc" ${O}/><rect x="230" y="190" width="50" height="50" rx="8" fill="#fff6cc" ${O}/><rect x="240" y="60" width="30" height="60" fill="#c9a06a" ${O}/>${flower(90, 330, 12, "#ff9fbf", "#ffd36b")}${flower(270, 330, 12, "#ffd36b", "#ff8a3d")}`),
  cabin_snow: card(4.0, [360, 340], `<rect x="60" y="150" width="240" height="190" fill="#c98b5a" ${O}/>${[180, 215, 250, 285, 320].map((y) => `<path d="M60 ${y}H300" stroke="#9a6038" stroke-width="4"/>`).join("")}<path d="M30 170L180 40L330 170Z" fill="#8a5232" ${O}/><path d="M30 170L180 40L330 170L310 176L180 66L50 176Z" fill="#ffffff" ${O}/><rect x="150" y="240" width="60" height="100" fill="#7a4a2a" ${O}/><rect x="80" y="200" width="50" height="45" fill="#ffd36b" ${O}/><rect x="230" y="200" width="50" height="45" fill="#ffd36b" ${O}/><rect x="240" y="40" width="30" height="70" fill="#a89c90" ${O}/><circle cx="262" cy="22" r="14" fill="#ffffff" opacity=".8"/>`),
  snowman: card(1.5, [160, 240], `<circle cx="80" cy="180" r="56" fill="#ffffff" ${O}/><circle cx="80" cy="90" r="40" fill="#ffffff" ${O}/><circle cx="66" cy="82" r="5" fill="#2e1a24"/><circle cx="94" cy="82" r="5" fill="#2e1a24"/><path d="M80 94L106 100L80 102Z" fill="#ff9a3d"/><path d="M44 116Q80 132 116 116L112 130Q80 144 48 130Z" fill="#e8505f" ${O}/><rect x="54" y="30" width="52" height="16" rx="4" fill="#3a6ab0" ${O}/><path d="M60 30V8H100V30" fill="#3a6ab0" ${O}/>`),
  xmas_tree: card(3.4, [260, 400], `<rect x="116" y="340" width="28" height="50" fill="#8a5a3a" ${O}/>${[0, 1, 2, 3]
    .map((k) => `<path d="M130 ${30 + k * 70}L${50 - k * 14} ${140 + k * 70}H${210 + k * 14}Z" fill="#3f8f6a" ${O}/>`)
    .join("")}${[
    [100, 140, "#e8364f"],
    [160, 170, "#ffd36b"],
    [90, 230, "#7fc8ff"],
    [170, 250, "#ff8fb8"],
    [120, 300, "#ffd36b"],
    [190, 320, "#e8364f"],
    [70, 320, "#7fc8ff"],
  ]
    .map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="10" fill="${c}" ${O}/>`)
    .join("")}${star(130, 30, 26, "#ffd36b")}`),
  stone_lantern: card(1.1, [140, 260], `<rect x="40" y="220" width="60" height="30" fill="#b8b0a8" ${O}/><rect x="60" y="150" width="20" height="70" fill="#c9c1b8" ${O}/><rect x="30" y="100" width="80" height="54" rx="6" fill="#c9c1b8" ${O}/><rect x="52" y="112" width="36" height="30" fill="#ffd77a"/><path d="M14 104L70 60L126 104Z" fill="#a89c90" ${O}/><circle cx="70" cy="54" r="10" fill="#a89c90" ${O}/>`),
  red_gate: card(5.0, [400, 340], `<rect x="80" y="70" width="26" height="270" fill="#e8363f" ${O}/><rect x="294" y="70" width="26" height="270" fill="#e8363f" ${O}/><path d="M20 40Q200 70 380 40L376 66Q200 92 24 66Z" fill="#3a2a2a" ${O}/><rect x="50" y="64" width="300" height="20" fill="#e8363f" ${O}/><rect x="60" y="120" width="280" height="18" fill="#e8363f" ${O}/><rect x="180" y="84" width="40" height="36" fill="#3a2a2a" ${O}/>`),
  bridge_red: card(5.5, [440, 200], `<path d="M10 180Q220 40 430 180" fill="none" stroke="${OUTLINE}" stroke-width="30"/><path d="M10 180Q220 40 430 180" fill="none" stroke="#e8363f" stroke-width="22"/><path d="M20 140Q220 0 420 140" fill="none" stroke="#e8363f" stroke-width="8"/>${[60, 120, 180, 240, 300, 360].map((x) => `<path d="M${x} ${160 - Math.sin(((x - 10) / 420) * Math.PI) * 120}v-30" stroke="#e8363f" stroke-width="8"/>`).join("")}`),
  coral_pink: card(2.0, [200, 260], `<path d="M100 260V160M100 180Q60 150 50 90M100 170Q140 140 150 70M60 120Q30 100 30 60M140 110Q170 90 170 50" fill="none" stroke="${OUTLINE}" stroke-width="30" stroke-linecap="round"/><path d="M100 260V160M100 180Q60 150 50 90M100 170Q140 140 150 70M60 120Q30 100 30 60M140 110Q170 90 170 50" fill="none" stroke="#ff8fa3" stroke-width="22" stroke-linecap="round"/>${[
    [50, 90],
    [150, 70],
    [30, 60],
    [170, 50],
  ]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6" fill="#ffd1dc"/>`)
    .join("")}`),
  coral_fan: card(2.2, [240, 220], `<path d="M120 220L120 150" stroke="${OUTLINE}" stroke-width="14"/>${crown(120, 100, 100, "#c79bff", "#e6d8ff", 12)}${[60, 100, 140, 180].map((x) => `<path d="M120 160L${x} 40" stroke="#a37ae0" stroke-width="3"/>`).join("")}`),
  kelp: card(1.2, [120, 420], `${[40, 80]
    .map((x, k) => `<path d="M${x} 420${Array.from({ length: 8 }, (_, i) => `Q${x + (i % 2 ? 26 : -26)} ${400 - i * 50 - 25} ${x} ${400 - (i + 1) * 50}`).join("")}" fill="none" stroke="${OUTLINE}" stroke-width="${22 - k * 4}" stroke-linecap="round"/><path d="M${x} 420${Array.from({ length: 8 }, (_, i) => `Q${x + (i % 2 ? 26 : -26)} ${400 - i * 50 - 25} ${x} ${400 - (i + 1) * 50}`).join("")}" fill="none" stroke="#3fbf7f" stroke-width="${14 - k * 4}" stroke-linecap="round"/>`)
    .join("")}`),
  shell_giant: card(1.8, [220, 180], `<path d="M110 170L20 120Q20 20 110 10Q200 20 200 120Z" fill="#ffc8d8" ${O}/>${[40, 70, 110, 150, 180].map((x) => `<path d="M110 168L${x} 40" stroke="#ff9fbf" stroke-width="6"/>`).join("")}<circle cx="110" cy="120" r="18" fill="#ffffff" ${O}/>`),
  chest: card(1.4, [200, 160], `<rect x="20" y="70" width="160" height="80" rx="8" fill="#a8683a" ${O}/><path d="M20 70Q100 0 180 70Z" fill="#c98552" ${O}/><rect x="88" y="62" width="24" height="34" rx="4" fill="#ffd36b" ${O}/>${[50, 150].map((x) => `<rect x="${x - 6}" y="40" width="12" height="110" fill="#ffd36b" opacity=".8"/>`).join("")}<circle cx="60" cy="60" r="8" fill="#ffe7a0"/><circle cx="140" cy="54" r="6" fill="#ffffff"/>`),
  house_lantern: card(4.6, [400, 360], `<rect x="40" y="140" width="320" height="220" fill="#ffd56b" ${O}/><path d="M10 150Q200 110 390 150L370 96Q200 70 30 96Z" fill="#a8502f" ${O}/>${[60, 110, 160, 210, 260, 310].map((x) => `<path d="M${x} 100Q${x + 20} 130 ${x} 150" stroke="#7a3820" stroke-width="3" fill="none"/>`).join("")}<rect x="160" y="250" width="80" height="110" fill="#6b3f22" ${O}/><rect x="60" y="200" width="70" height="60" fill="#8a5a32" ${O}/><rect x="270" y="200" width="70" height="60" fill="#8a5a32" ${O}/>${[80, 200, 320].map((x, i) => lanternSvg(x, 175, 1, ["#e8263d", "#ffb13b", "#b46bff"][i])).join("")}`),
  lantern_post: card(1.4, [140, 360], `<rect x="64" y="60" width="12" height="300" fill="#6b3f22" ${O}/><path d="M70 70H130" stroke="#6b3f22" stroke-width="10"/>${lanternSvg(122, 110, 1.4, "#ffb13b")}${lanternSvg(40, 140, 1.1, "#e8263d")}<path d="M70 110H40" stroke="#6b3f22" stroke-width="6"/>`),
  boat_paper: card(1.6, [220, 120], `<path d="M10 60H210L170 110H50Z" fill="#ffffff" ${O}/><path d="M110 60L110 10L160 60Z" fill="#ffd56b" ${O}/><circle cx="110" cy="40" r="20" fill="#ffb13b" opacity=".35"/>`),
  mushroom_giant: card(3.2, [300, 380], `<path d="M120 380Q110 240 130 180H170Q190 240 180 380Z" fill="#fff4e6" ${O}/><rect x="138" y="300" width="28" height="44" rx="14" fill="#a8683a" ${O}/><circle cx="152" cy="250" r="10" fill="#fff6cc" ${O}/><path d="M10 190Q10 40 150 30Q290 40 290 190Q150 220 10 190Z" fill="#c26be0" ${O}/>${[
    [80, 110, 22],
    [160, 80, 18],
    [220, 140, 16],
    [120, 160, 12],
    [240, 90, 10],
  ]
    .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff6cc"/>`)
    .join("")}`),
  mushroom_red: card(1.4, [160, 180], `<rect x="60" y="90" width="40" height="90" rx="16" fill="#fff4e6" ${O}/><path d="M10 100Q10 10 80 10Q150 10 150 100Z" fill="#ff5a6a" ${O}/>${[
    [50, 50],
    [100, 40],
    [110, 80],
    [40, 85],
  ]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="10" fill="#ffffff"/>`)
    .join("")}`),
  fern: card(1.4, [200, 160], `${[-60, -30, 0, 30, 60]
    .map((a) => `<path d="M100 160Q${100 + a} 90 ${100 + a * 1.6} ${40 + Math.abs(a) * 0.6}" fill="none" stroke="${OUTLINE}" stroke-width="16" stroke-linecap="round"/><path d="M100 160Q${100 + a} 90 ${100 + a * 1.6} ${40 + Math.abs(a) * 0.6}" fill="none" stroke="#4fb06a" stroke-width="10" stroke-linecap="round" stroke-dasharray="6 3"/>`)
    .join("")}`),
  flowers: card(1.2, [200, 110], `<path d="M10 110Q100 70 190 110Z" fill="#6fcf7f" ${O}/>${[
    [40, 70, "#ff9fbf"],
    [80, 55, "#ffd36b"],
    [120, 65, "#c79bff"],
    [160, 72, "#ffffff"],
    [100, 85, "#ff8a3d"],
  ]
    .map(([x, y, c]) => flower(x as number, y as number, 16, c as string, "#ffd36b"))
    .join("")}`),
  cloud_puff: card(3.0, [300, 200], crown(150, 110, 130, "#ffffff", "#f4f0ff", 21)),
  rainbow: card(7.0, [500, 280], ["#ff8fa3", "#ffc36b", "#fff07a", "#8fe3a0", "#7fc8ff", "#b99bff"]
    .map((c, i) => `<path d="M${30 + i * 18} 280A${220 - i * 18} ${220 - i * 18} 0 0 1 ${470 - i * 18} 280" fill="none" stroke="${c}" stroke-width="18"/>`)
    .join("") + crown(50, 250, 80, "#ffffff", "#f4f0ff", 2) + crown(450, 250, 80, "#ffffff", "#f4f0ff", 5)),
  sky_island: card(4.0, [360, 320], `<path d="M40 160Q180 330 320 160Z" fill="#c9a06a" ${O}/><path d="M40 160Q180 200 320 160Q300 130 180 120Q60 130 40 160Z" fill="#8fe3a0" ${O}/>${crown(130, 90, 90, "#7fcf8f", "#a8e6a8", 8)}<rect x="220" y="80" width="60" height="60" fill="#fff4e6" ${O}/><path d="M210 86L250 50L290 86Z" fill="#b99bff" ${O}/><path d="M180 260Q170 300 190 320" stroke="#7fc8ff" stroke-width="8" fill="none"/>`),
  star_lamp: card(1.2, [120, 340], `<rect x="54" y="90" width="12" height="250" fill="#e6d8ff" ${O}/>${star(60, 70, 50, "#ffd36b")}`),
  palace_clouds: card(6.0, [480, 380], `<rect x="120" y="150" width="240" height="200" fill="#fff6fb" ${O}/>${[
    [100, 120, 60],
    [380, 120, 60],
    [240, 60, 80],
  ]
    .map(([x, y, w]) => `<rect x="${x - w / 2}" y="${y}" width="${w}" height="${350 - y}" fill="#ffffff" ${O}/><path d="M${x - w / 2 - 10} ${y}L${x} ${y - 70}L${x + w / 2 + 10} ${y}Z" fill="#b99bff" ${O}/>`)
    .join("")}<rect x="210" y="260" width="60" height="90" rx="30" fill="#ffd1e3" ${O}/>${crown(240, 350, 260, "#ffffff", "#f4f0ff", 13)}`),
  umbrella: card(2.4, [240, 300], `<rect x="116" y="80" width="8" height="220" fill="#ffffff" ${O}/><path d="M10 110Q120 -20 230 110Z" fill="#ff8fa3" ${O}/><path d="M120 20L80 110M120 20L160 110" stroke="#ffffff" stroke-width="16"/>`),
  sandcastle: card(1.8, [240, 200], `<rect x="40" y="90" width="160" height="110" fill="#f2c98a" ${O}/>${[40, 100, 160].map((x) => `<rect x="${x}" y="60" width="40" height="40" fill="#f2c98a" ${O}/>`).join("")}<rect x="100" y="140" width="40" height="60" rx="20" fill="#c99a5a" ${O}/><path d="M120 60V10L150 22L120 34" fill="#ff8fa3" ${O}/>`),
  surfboard: card(0.8, [100, 300], `<path d="M50 10Q90 120 80 290H20Q10 120 50 10Z" fill="#7fc8ff" ${O}/><path d="M50 20V280" stroke="#ffffff" stroke-width="8"/>`),
  bench: card(2.0, [240, 140], `<rect x="20" y="40" width="200" height="22" rx="6" fill="#c98b5a" ${O}/><rect x="20" y="78" width="200" height="18" rx="6" fill="#c98b5a" ${O}/><rect x="36" y="96" width="14" height="44" fill="#6b4028" ${O}/><rect x="190" y="96" width="14" height="44" fill="#6b4028" ${O}/>`),
  fountain: card(3.2, [320, 260], `<ellipse cx="160" cy="220" rx="150" ry="36" fill="#c9c1d8" ${O}/><ellipse cx="160" cy="212" rx="128" ry="26" fill="#7fd0f0"/><rect x="146" y="110" width="28" height="100" fill="#e6e0f0" ${O}/><ellipse cx="160" cy="110" rx="60" ry="16" fill="#c9c1d8" ${O}/><path d="M160 100Q130 40 110 110M160 100Q190 40 210 110M160 100V20" fill="none" stroke="#9fe6ff" stroke-width="8" stroke-linecap="round"/>`),
};

// ---- painting helpers ----------------------------------------------------------------------------------

/** Sky with an optional sun or moon and a band of hills at `y` (fraction of the panorama height). */
function sky(g: Ctx, w: number, h: number, stops: string[]) {
  g.fillStyle = vgrad(
    g,
    0,
    h,
    stops.map((c, i) => [i / Math.max(1, stops.length - 1), c] as [number, string]),
  );
  g.fillRect(0, 0, w, h);
}
function ridge(g: Ctx, w: number, h: number, y: number, amp: number, color: string, freq = 3, seed = 0) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, h);
  for (let x = 0; x <= w; x += 8) {
    const t = (x / w) * Math.PI * 2;
    g.lineTo(x, h * y - (Math.sin(t * freq + seed) * 0.6 + Math.sin(t * freq * 2.3 + seed * 2) * 0.4) * amp);
  }
  g.lineTo(w, h);
  g.fill();
}
function disc(g: Ctx, x: number, y: number, r: number, fill: string) {
  g.fillStyle = fill;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}
function halo(g: Ctx, x: number, y: number, r: number, color: string, a = 0.5) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, color);
  gr.addColorStop(1, "rgba(0,0,0,0)");
  g.save();
  g.globalAlpha = a;
  g.fillStyle = gr;
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.restore();
}
function clouds(g: Ctx, w: number, y: number, fill: string, n = 9, seed = 2) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const cx = r() * w;
    const cy = y + r() * 40;
    const s = 0.6 + r() * 0.8;
    for (const [dx, dy, rr] of [
      [0, 0, 30],
      [32, -12, 26],
      [60, 2, 24],
      [-28, 6, 22],
    ])
      disc(g, cx + dx * s, cy + dy * s, rr * s, fill);
  }
}
function stars(g: Ctx, w: number, h: number, n: number, seed = 5) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) disc(g, r() * w, r() * h, r() < 0.15 ? 2 : 1, "rgba(255,255,255,0.85)");
}
/** Fill the ground and paint the round plaza at the centre with a border and soft grass/sand round it. */
function plaza(g: Ctx, w: number, h: number, base: string, paving: string, border: string, tiles?: string, paths: [number, number, string][] = []) {
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  for (const [angle, width, color] of paths) path(g, w, h, angle, width, color);
  const cx = w / 2;
  const cy = h / 2;
  const R = PLAZA * GPX;
  g.fillStyle = "rgba(0,0,0,0.08)";
  g.beginPath();
  g.arc(cx + 6, cy + 8, R + 14, 0, Math.PI * 2);
  g.fill();
  disc(g, cx, cy, R + 12, border);
  disc(g, cx, cy, R, paving);
  if (tiles) {
    g.save();
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.clip();
    g.strokeStyle = tiles;
    g.lineWidth = 2;
    for (let k = 2; k < 9; k += 2) {
      g.beginPath();
      g.arc(cx, cy, (R * k) / 9, 0, Math.PI * 2);
      g.stroke();
    }
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * R * 0.22, cy + Math.sin(a) * R * 0.22);
      g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
      g.stroke();
    }
    g.restore();
  }
}
/** Speckles of texture over the whole ground (grass tufts, sand grains, snow sparkle). */
function speckle(g: Ctx, w: number, h: number, colors: string[], n: number, size = 3, seed = 7) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[i % colors.length];
    g.fillRect(r() * w, r() * h, size, size);
  }
}
/** A path leading out of the plaza toward the horizon (angle in radians, 0 = +x). */
function path(g: Ctx, w: number, h: number, angle: number, width: number, color: string) {
  g.strokeStyle = color;
  g.lineWidth = width * GPX;
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(w / 2, h / 2);
  g.lineTo(w / 2 + Math.cos(angle) * w, h / 2 + Math.sin(angle) * w);
  g.stroke();
}
/** Grass tufts and little flowers scattered outside the plaza. */
function meadow(g: Ctx, w: number, h: number, flowers: string[], seed = 3) {
  const r = rng(seed);
  for (let i = 0; i < 500; i++) {
    const x = r() * w;
    const y = r() * h;
    if (Math.hypot(x - w / 2, y - h / 2) < (PLAZA + 1) * GPX) continue;
    if (i % 4) {
      g.strokeStyle = "rgba(40,120,60,0.35)";
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x - 3, y - 7);
      g.moveTo(x + 3, y);
      g.lineTo(x + 5, y - 6);
      g.stroke();
    } else disc(g, x, y, 3, flowers[i % flowers.length]);
  }
}

/** Scenery scattered in a ring round the plaza (deterministic). */
function ring(arts: string[], n: number, r0: number, r1: number, seed: number, s: [number, number] = [0.85, 1.2]): Scenery[] {
  const r = rng(seed);
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + r() * 0.5;
    const d = r0 + r() * (r1 - r0);
    return { art: arts[i % arts.length], x: Math.cos(a) * d, z: Math.sin(a) * d, s: s[0] + r() * (s[1] - s[0]) };
  });
}
/** Small things at the plaza's edge that the character walks round. */
function edge(arts: string[], n: number, seed: number, r = PLAZA - 0.6): Scenery[] {
  const rnd = rng(seed);
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + 0.3 + rnd() * 0.2;
    return { art: arts[i % arts.length], x: Math.cos(a) * r, z: Math.sin(a) * r, r: 0.5 };
  });
}

// ---- the worlds -----------------------------------------------------------------------------------------

const SAKURA_HILLS: WorldTheme = {
  id: "sakura",
  panorama(g, w, h) {
    sky(g, w, h, ["#9fd8ff", "#dff3ff", "#ffeef2"]);
    disc(g, w * 0.3, h * 0.25, 40, "#fff6d0");
    clouds(g, w, h * 0.2, "rgba(255,255,255,0.9)");
    // a snow-capped mountain and soft blue ranges
    g.fillStyle = "#b9cdf0";
    g.beginPath();
    g.moveTo(w * 0.55, h * 0.72);
    g.lineTo(w * 0.66, h * 0.33);
    g.lineTo(w * 0.77, h * 0.72);
    g.fill();
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.moveTo(w * 0.635, h * 0.42);
    g.lineTo(w * 0.66, h * 0.33);
    g.lineTo(w * 0.685, h * 0.42);
    g.lineTo(w * 0.67, h * 0.4);
    g.lineTo(w * 0.66, h * 0.43);
    g.lineTo(w * 0.65, h * 0.4);
    g.fill();
    ridge(g, w, h, 0.7, 30, "#c8d8f4", 4, 1);
    ridge(g, w, h, 0.78, 22, "#ffd1e0", 6, 2);
    ridge(g, w, h, 0.86, 14, "#a8dca0", 9, 3);
    // pink tree tops along the far hills
    const r = rng(4);
    for (let i = 0; i < 70; i++) disc(g, r() * w, h * (0.8 + r() * 0.05), 10 + r() * 10, i % 2 ? "#ffc2d6" : "#ffd9e6");
    g.fillStyle = "#a8dca0";
    g.fillRect(0, h * 0.88, w, h * 0.12);
  },
  ground(g, w, h) {
    plaza(g, w, h, "#a8dca0", "#e8e0d0", "#c9c1b8", "rgba(150,140,120,0.3)", [[-Math.PI / 2, 2.2, "#e8e0d0"]]);
    meadow(g, w, h, ["#ffc2d6", "#ffffff", "#ffd36b"]);
    // fallen petals on the paving
    speckle(g, w, h, ["rgba(255,180,200,0.7)", "rgba(255,255,255,0.7)"], 400, 4);
  },
  far: "#a8dca0",
  scenery: [
    { art: "red_gate", x: 0, z: -12, s: 1.1 },
    { art: "bridge_red", x: 14, z: -16 },
    ...ring(["tree_sakura", "tree_sakura", "tree_round", "house_cottage", "tree_sakura"], 22, 11, 26, 3),
    ...edge(["stone_lantern"], 6, 4),
    { art: "bench", x: -4, z: -6.5, r: 0.8 },
  ],
  particles: { kind: "petal", colors: ["#ffb3cb", "#ffd1e0", "#ffffff"], count: 90, fall: 0.35, size: 0.16, sway: 0.5 },
};

const CANDY_KINGDOM: WorldTheme = {
  id: "candy",
  panorama(g, w, h) {
    sky(g, w, h, ["#c9b8ff", "#ffd1ec", "#fff1dc"]);
    clouds(g, w, h * 0.15, "rgba(255,214,236,0.95)", 11);
    // a candy castle
    const cx = w * 0.4;
    for (const [dx, tw, th, c] of [
      [-70, 40, 160, "#ffb3cb"],
      [70, 40, 160, "#ffb3cb"],
      [0, 70, 220, "#e6d8ff"],
    ] as const) {
      g.fillStyle = c;
      g.fillRect(cx + dx - tw / 2, h * 0.8 - th, tw, th);
      g.fillStyle = "#ff8fb8";
      g.beginPath();
      g.moveTo(cx + dx - tw / 2 - 8, h * 0.8 - th);
      g.lineTo(cx + dx, h * 0.8 - th - 60);
      g.lineTo(cx + dx + tw / 2 + 8, h * 0.8 - th);
      g.fill();
    }
    // gumdrop hills
    const r = rng(6);
    for (let i = 0; i < 40; i++) {
      const x = r() * w;
      const s = 30 + r() * 40;
      g.fillStyle = ["#8fe3a0", "#ffd84d", "#ff8fa3", "#7fc8ff", "#c79bff"][i % 5];
      g.beginPath();
      g.moveTo(x - s, h * 0.86);
      g.quadraticCurveTo(x - s, h * 0.86 - s * 1.6, x, h * 0.86 - s * 1.6);
      g.quadraticCurveTo(x + s, h * 0.86 - s * 1.6, x + s, h * 0.86);
      g.fill();
    }
    ridge(g, w, h, 0.88, 10, "#ffd1e3", 8, 1);
    g.fillStyle = "#ffd1e3";
    g.fillRect(0, h * 0.9, w, h * 0.1);
  },
  ground(g, w, h) {
    g.fillStyle = "#ffd1e3";
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, ["#ff6f91", "#6fd3ff", "#ffd84d", "#8fe3a0", "#ffffff"], 1400, 4);
    path(g, w, h, Math.PI / 2, 2.4, "#8a5236");
    path(g, w, h, -Math.PI / 6, 2.0, "#8a5236");
    // a checkerboard plaza of icing and chocolate
    const cx = w / 2;
    const cy = h / 2;
    const R = PLAZA * GPX;
    disc(g, cx, cy, R + 14, "#ffffff");
    g.save();
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.clip();
    const s = GPX * 1.2;
    for (let y = cy - R, i = 0; y < cy + R; y += s, i++)
      for (let x = cx - R, j = 0; x < cx + R; x += s, j++) {
        g.fillStyle = (i + j) % 2 ? "#fff6ee" : "#ffb3cb";
        g.fillRect(x, y, s, s);
      }
    g.restore();
  },
  far: "#ffd1e3",
  scenery: [
    { art: "cupcake_house", x: -8, z: -14, s: 1.2 },
    { art: "cupcake_house", x: 10, z: -15 },
    { art: "rainbow", x: 2, z: -24, s: 1.6 },
    ...ring(["lollipop_tree", "gumdrop", "lollipop_blue", "candy_cane", "gumdrop"], 26, 11, 26, 7),
    ...edge(["candy_cane", "gumdrop"], 8, 8),
  ],
  particles: { kind: "sprinkle", colors: ["#ff6f91", "#6fd3ff", "#ffd84d", "#8fe3a0", "#c79bff"], count: 90, fall: 0.5, size: 0.1, sway: 0.3 },
};

const CORAL_REEF: WorldTheme = {
  id: "reef",
  panorama(g, w, h) {
    sky(g, w, h, ["#5fd3f0", "#2aa0d0", "#16679c"]);
    // light rays from the surface
    g.save();
    g.globalCompositeOperation = "lighter";
    for (let i = 0; i < 16; i++) {
      g.fillStyle = "rgba(255,255,255,0.06)";
      const x = (i / 16) * w;
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + 50, 0);
      g.lineTo(x + 10, h * 0.8);
      g.lineTo(x - 60, h * 0.8);
      g.fill();
    }
    g.restore();
    // distant kelp and reef silhouettes
    const r = rng(8);
    for (let i = 0; i < 60; i++) {
      const x = r() * w;
      const top = h * (0.4 + r() * 0.3);
      g.strokeStyle = "rgba(40,140,130,0.5)";
      g.lineWidth = 8;
      g.beginPath();
      g.moveTo(x, h * 0.85);
      for (let y = h * 0.85; y > top; y -= 16) g.lineTo(x + Math.sin(y / 20 + i) * 8, y);
      g.stroke();
    }
    ridge(g, w, h, 0.84, 20, "#3a8fb0", 7, 2);
    ridge(g, w, h, 0.9, 10, "#e8d4a8", 9, 1);
    g.fillStyle = "#e8d4a8";
    g.fillRect(0, h * 0.92, w, h * 0.08);
  },
  ground(g, w, h) {
    plaza(g, w, h, "#e8d4a8", "#f3e2bd", "#ffc8d8");
    speckle(g, w, h, ["rgba(200,160,100,0.35)", "rgba(255,255,255,0.45)"], 2500, 3);
    // caustic light
    g.save();
    g.globalCompositeOperation = "lighter";
    g.strokeStyle = "rgba(160,230,255,0.12)";
    g.lineWidth = 3;
    const r = rng(12);
    for (let i = 0; i < 160; i++) {
      g.beginPath();
      g.ellipse(r() * w, r() * h, 16 + r() * 20, 8 + r() * 10, r() * 3, 0, Math.PI * 1.4);
      g.stroke();
    }
    g.restore();
  },
  far: "#e8d4a8",
  fog: { color: 0x2a90c0, density: 0.025 },
  scenery: [
    { art: "chest", x: 3, z: -6.8, r: 0.7 },
    { art: "shell_giant", x: -5.5, z: -5.5, r: 0.8 },
    ...ring(["coral_pink", "kelp", "coral_fan", "kelp", "shell_giant", "coral_pink"], 30, 10, 24, 9),
    ...edge(["coral_fan", "kelp"], 6, 10),
  ],
  particles: { kind: "bubble", colors: ["#e8fbff", "#bff0ff"], count: 70, fall: -0.5, size: 0.16, sway: 0.15 },
};

const LANTERN_TOWN: WorldTheme = {
  id: "lantern",
  panorama(g, w, h) {
    sky(g, w, h, ["#2a2a6e", "#7a4a8e", "#ff9a6b"]);
    stars(g, w, h * 0.4, 60);
    disc(g, w * 0.7, h * 0.3, 34, "#fff3d0");
    // a row of old town houses along the river, lanterns lit
    const r = rng(9);
    for (let x = 0; x < w; x += 90 + r() * 40) {
      const hh = 60 + r() * 40;
      g.fillStyle = r() < 0.7 ? "#e8b84a" : "#c98a4a";
      g.fillRect(x, h * 0.78 - hh, 80, hh);
      g.fillStyle = "#7a3820";
      g.beginPath();
      g.moveTo(x - 10, h * 0.78 - hh);
      g.lineTo(x + 40, h * 0.78 - hh - 24);
      g.lineTo(x + 90, h * 0.78 - hh);
      g.fill();
      for (let k = 0; k < 3; k++) {
        halo(g, x + 15 + k * 25, h * 0.78 - hh + 20, 26, "#ffb050", 0.6);
        disc(g, x + 15 + k * 25, h * 0.78 - hh + 20, 7, ["#e8263d", "#ffb13b", "#b46bff"][k]);
      }
    }
    // the river with lantern reflections
    g.fillStyle = "#2a3a6e";
    g.fillRect(0, h * 0.78, w, h * 0.1);
    for (let i = 0; i < 50; i++) {
      g.fillStyle = "rgba(255,180,80,0.5)";
      g.fillRect(r() * w, h * (0.79 + r() * 0.08), 18, 3);
    }
    g.fillStyle = "#8a7a6a";
    g.fillRect(0, h * 0.88, w, h * 0.12);
  },
  ground(g, w, h) {
    // stone-paved streets
    g.fillStyle = "#9a8a7a";
    g.fillRect(0, 0, w, h);
    const s = GPX * 0.9;
    for (let y = 0, i = 0; y < h; y += s * 0.6, i++)
      for (let x = (i % 2) * (s / 2); x < w; x += s) {
        g.fillStyle = (i * 3 + x) % 5 ? "#a89888" : "#b0a090";
        g.fillRect(x + 2, y + 2, s - 4, s * 0.6 - 4);
      }
    // warm lantern light pooling on the plaza
    const cx = w / 2;
    const cy = h / 2;
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, PLAZA * GPX * 1.2);
    gr.addColorStop(0, "rgba(255,190,110,0.35)");
    gr.addColorStop(1, "rgba(255,190,110,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#c9b8a0";
    g.lineWidth = 10;
    g.beginPath();
    g.arc(cx, cy, PLAZA * GPX, 0, Math.PI * 2);
    g.stroke();
    // the river crossing behind the plaza
    g.fillStyle = "#2a3a6e";
    g.fillRect(0, cy - (PLAZA + 6) * GPX, w, 4 * GPX);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = "rgba(255,180,80,0.45)";
      g.fillRect((i * 97) % w, cy - (PLAZA + 6) * GPX + ((i * 31) % (4 * GPX)), 24, 3);
    }
  },
  far: "#8a7a6a",
  scenery: [
    ...ring(["house_lantern"], 10, 15, 20, 11, [1.3, 1.5]),
    { art: "boat_paper", x: -5, z: -13 },
    { art: "boat_paper", x: 6, z: -12.5, s: 0.8 },
    { art: "boat_paper", x: 0, z: -13.5, s: 0.7 },
    ...ring(["tree_round", "lantern_post"], 10, 11, 14, 12),
    ...edge(["lantern_post"], 8, 13),
  ],
  // little lanterns rising into the evening sky
  particles: { kind: "firefly", colors: ["#ffb050", "#ff6f6f", "#ffd84d"], count: 40, fall: -0.25, size: 0.3, sway: 0.2, glow: true },
};

const SNOW_VILLAGE: WorldTheme = {
  id: "snow",
  panorama(g, w, h) {
    sky(g, w, h, ["#a8c0e8", "#dfe8f6", "#f4f7ff"]);
    clouds(g, w, h * 0.15, "rgba(255,255,255,0.9)");
    ridge(g, w, h, 0.68, 40, "#dfe8f6", 3, 1);
    ridge(g, w, h, 0.76, 26, "#eef3fb", 5, 2);
    const r = rng(14);
    for (let i = 0; i < 90; i++) {
      const x = r() * w;
      const y = h * (0.78 + r() * 0.06);
      const s = 10 + r() * 12;
      g.fillStyle = "#3f7f6a";
      g.beginPath();
      g.moveTo(x, y - s * 2.4);
      g.lineTo(x - s, y);
      g.lineTo(x + s, y);
      g.fill();
      g.fillStyle = "#ffffff";
      g.beginPath();
      g.moveTo(x, y - s * 2.4);
      g.lineTo(x - s * 0.4, y - s * 1.4);
      g.lineTo(x + s * 0.4, y - s * 1.4);
      g.fill();
    }
    g.fillStyle = "#f4f7ff";
    g.fillRect(0, h * 0.86, w, h * 0.14);
  },
  ground(g, w, h) {
    plaza(g, w, h, "#f4f7ff", "#e4ecf8", "#ffffff", "rgba(160,180,220,0.35)", [[-Math.PI / 2, 2, "#dfe6f2"]]);
    speckle(g, w, h, ["rgba(170,190,230,0.4)", "rgba(255,255,255,1)"], 1500, 3);
    // footprints in the snow
    for (let k = 0; k < 14; k++) {
      g.fillStyle = "rgba(150,170,210,0.45)";
      g.beginPath();
      g.ellipse(w / 2 + (k % 2 ? 8 : -8), h / 2 + PLAZA * GPX + 30 + k * 26, 5, 8, 0, 0, Math.PI * 2);
      g.fill();
    }
  },
  far: "#f4f7ff",
  fog: { color: 0xe8eef8, density: 0.018 },
  scenery: [
    { art: "xmas_tree", x: 0, z: -3.2, r: 1.1 },
    { art: "snowman", x: 4.5, z: -4.5, r: 0.6 },
    { art: "cabin_snow", x: -9, z: -14 },
    { art: "cabin_snow", x: 9, z: -13, s: 0.9 },
    { art: "cabin_snow", x: -15, z: 4, s: 0.85 },
    ...ring(["pine_snow", "pine_snow", "pine_snow", "snowman"], 28, 11, 26, 15),
    ...edge(["stone_lantern"], 5, 16),
  ],
  particles: { kind: "snow", colors: ["#ffffff"], count: 120, fall: 0.6, size: 0.12, sway: 0.25 },
};

const MUSHROOM_FOREST: WorldTheme = {
  id: "mushroom",
  panorama(g, w, h) {
    sky(g, w, h, ["#2a1f5a", "#5a3a8a", "#c08ac8"]);
    stars(g, w, h * 0.45, 80, 9);
    disc(g, w * 0.2, h * 0.3, 30, "#fff3d0");
    halo(g, w * 0.2, h * 0.3, 90, "#fff3d0", 0.3);
    // a silhouette forest with giant glowing mushrooms
    const r = rng(16);
    for (let i = 0; i < 50; i++) {
      const x = r() * w;
      const top = h * (0.45 + r() * 0.25);
      g.fillStyle = "#2a3a4e";
      g.beginPath();
      g.arc(x, top, 30 + r() * 30, 0, Math.PI * 2);
      g.fill();
      g.fillRect(x - 6, top, 12, h);
    }
    for (let i = 0; i < 18; i++) {
      const x = r() * w;
      const y = h * (0.7 + r() * 0.08);
      const s = 20 + r() * 20;
      g.fillStyle = "#e6e0f0";
      g.fillRect(x - s * 0.15, y, s * 0.3, s);
      halo(g, x, y, s * 2, ["#ff8fd8", "#7fe8ff", "#c79bff"][i % 3], 0.4);
      g.fillStyle = ["#ff8fd8", "#7fe8ff", "#c79bff"][i % 3];
      g.beginPath();
      g.arc(x, y, s, Math.PI, 0);
      g.fill();
    }
    ridge(g, w, h, 0.86, 10, "#3a5a4a", 9, 1);
    g.fillStyle = "#3a5a4a";
    g.fillRect(0, h * 0.88, w, h * 0.12);
  },
  ground(g, w, h) {
    plaza(g, w, h, "#4f8a5e", "#7fae6a", "#a8d48f", "rgba(50,90,60,0.25)", [[-Math.PI / 2, 2, "#6f9a5e"]]);
    meadow(g, w, h, ["#ff8fd8", "#7fe8ff", "#fff6cc"], 6);
    // a fairy ring of little mushrooms round the plaza
    const cx = w / 2;
    const cy = h / 2;
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      const x = cx + Math.cos(a) * (PLAZA + 0.4) * GPX;
      const y = cy + Math.sin(a) * (PLAZA + 0.4) * GPX;
      g.fillStyle = k % 2 ? "#ff5a6a" : "#ffb3cb";
      g.beginPath();
      g.arc(x, y, 7, Math.PI, 0);
      g.fill();
      disc(g, x, y - 3, 1.6, "#ffffff");
    }
    // glowing moss patches
    const r = rng(18);
    g.save();
    g.globalCompositeOperation = "lighter";
    for (let i = 0; i < 30; i++) halo(g, r() * w, r() * h, 30 + r() * 40, "#7fe8ff", 0.15);
    g.restore();
  },
  far: "#3a5a4a",
  fog: { color: 0x3a2f6a, density: 0.022 },
  scenery: [
    { art: "mushroom_giant", x: -7, z: -12, s: 1.4 },
    { art: "mushroom_giant", x: 9, z: -14, s: 1.2 },
    ...ring(["mushroom_giant", "fern", "mushroom_red", "tree_round", "fern", "mushroom_red"], 30, 10.5, 25, 19),
    ...edge(["mushroom_red", "flowers"], 8, 20),
  ],
  particles: { kind: "firefly", colors: ["#e8ff8a", "#7fe8ff", "#ff8fd8"], count: 70, fall: -0.05, size: 0.2, sway: 0.4, glow: true },
};

const CLOUD_KINGDOM: WorldTheme = {
  id: "clouds",
  panorama(g, w, h) {
    sky(g, w, h, ["#7fb8ff", "#c8e2ff", "#ffe8f4"]);
    disc(g, w * 0.55, h * 0.22, 46, "#fff6d0");
    halo(g, w * 0.55, h * 0.22, 140, "#fff6d0", 0.5);
    // floating islands far away
    const r = rng(20);
    for (let i = 0; i < 9; i++) {
      const x = r() * w;
      const y = h * (0.3 + r() * 0.3);
      const s = 20 + r() * 30;
      g.fillStyle = "#c9a06a";
      g.beginPath();
      g.moveTo(x - s * 1.4, y);
      g.quadraticCurveTo(x, y + s * 2, x + s * 1.4, y);
      g.fill();
      g.fillStyle = "#8fe3a0";
      g.fillRect(x - s * 1.4, y - 6, s * 2.8, 8);
      disc(g, x - s * 0.4, y - s * 0.6, s * 0.6, "#7fcf8f");
    }
    // a sea of clouds below
    clouds(g, w, h * 0.72, "#ffffff", 40, 3);
    clouds(g, w, h * 0.8, "#f4f0ff", 40, 4);
    g.fillStyle = "#ffffff";
    g.fillRect(0, h * 0.86, w, h * 0.14);
  },
  ground(g, w, h) {
    g.fillStyle = "#fbf8ff";
    g.fillRect(0, 0, w, h);
    const r = rng(22);
    for (let i = 0; i < 260; i++) disc(g, r() * w, r() * h, 20 + r() * 30, i % 2 ? "#ffffff" : "#f0ecff");
    // a rainbow path and a pearl-white plaza
    const cols = ["#ff8fa3", "#ffc36b", "#fff07a", "#8fe3a0", "#7fc8ff", "#b99bff"];
    cols.forEach((c, i) => {
      g.strokeStyle = c;
      g.lineWidth = 10;
      g.beginPath();
      g.moveTo(w / 2 - 25 + i * 10, h / 2);
      g.lineTo(w / 2 - 25 + i * 10, h);
      g.stroke();
    });
    plaza(g, w, h, "rgba(0,0,0,0)", "#fff6fb", "#e6d8ff", "rgba(185,155,255,0.3)");
  },
  far: "#ffffff",
  scenery: [
    { art: "palace_clouds", x: 0, z: -12.5, s: 1.25 },
    { art: "rainbow", x: -14, z: -10, s: 1.2 },
    // keep the view to the palace (straight ahead, -z) clear
    ...ring(["cloud_puff", "sky_island", "cloud_puff", "star_lamp"], 22, 11, 26, 23).filter((p) => !(p.z < -8 && Math.abs(p.x) < 7)),
    ...edge(["star_lamp"], 6, 24),
  ],
  particles: { kind: "sparkle", colors: ["#ffffff", "#ffd36b", "#ffb3cb"], count: 60, fall: 0.05, size: 0.18, sway: 0.3, glow: true },
};

const SUNSET_BEACH: WorldTheme = {
  id: "beach",
  panorama(g, w, h) {
    sky(g, w, h, ["#6a5ab0", "#ff8fa3", "#ffd08a"]);
    disc(g, w * 0.5, h * 0.66, 70, "#fff0b0");
    halo(g, w * 0.5, h * 0.66, 220, "#ffd08a", 0.6);
    clouds(g, w, h * 0.3, "rgba(255,200,210,0.8)", 8, 7);
    // the sea, a glittering path under the sun and a distant island
    g.fillStyle = "#4a6ab8";
    g.fillRect(0, h * 0.7, w, h * 0.16);
    const gl = rng(30);
    for (let i = 0; i < 70; i++) {
      const y = h * (0.705 + gl() * 0.15);
      const spread = 20 + (y - h * 0.7) * 1.6;
      g.fillStyle = `rgba(255,230,170,${(0.4 + gl() * 0.5).toFixed(2)})`;
      g.fillRect(w * 0.5 + (gl() - 0.5) * spread * 2, y, 6 + gl() * 22, 2 + gl() * 2);
    }
    g.fillStyle = "#3a5a4a";
    g.beginPath();
    g.ellipse(w * 0.15, h * 0.7, 80, 20, 0, Math.PI, 0);
    g.fill();
    g.fillStyle = "#f2d9a8";
    g.fillRect(0, h * 0.86, w, h * 0.14);
  },
  ground(g, w, h) {
    g.fillStyle = "#f2d9a8";
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, ["rgba(200,160,100,0.35)", "rgba(255,255,255,0.5)"], 2500, 3);
    // the sea's edge behind the plaza, with foam
    const sea = h / 2 - (PLAZA + 4) * GPX;
    g.fillStyle = "#5a8ad0";
    g.fillRect(0, 0, w, sea);
    g.strokeStyle = "#ffffff";
    g.lineWidth = 8;
    g.beginPath();
    for (let x = 0; x <= w; x += 16) g.lineTo(x, sea + Math.sin(x / 40) * 8);
    g.stroke();
    // a big beach towel as the plaza
    const cx = w / 2;
    const cy = h / 2;
    g.save();
    g.beginPath();
    g.arc(cx, cy, PLAZA * GPX, 0, Math.PI * 2);
    g.clip();
    for (let k = 0; k < 18; k++) {
      g.fillStyle = k % 2 ? "#ffffff" : "#7fc8ff";
      g.fillRect(cx - PLAZA * GPX + k * GPX, cy - PLAZA * GPX, GPX, PLAZA * 2 * GPX);
    }
    g.restore();
    g.globalAlpha = 0.25;
    disc(g, cx, cy, PLAZA * GPX, "#f2d9a8");
    g.globalAlpha = 1;
    g.strokeStyle = "#ff8fa3";
    g.lineWidth = 8;
    g.beginPath();
    g.arc(cx, cy, PLAZA * GPX, 0, Math.PI * 2);
    g.stroke();
    // shells and starfish
    const r = rng(25);
    for (let i = 0; i < 40; i++) disc(g, r() * w, sea + 20 + r() * (h - sea), 4, ["#ff9a6b", "#ffc8d8", "#ffffff"][i % 3]);
  },
  far: "#f2d9a8",
  scenery: [
    { art: "umbrella", x: -4, z: -5, r: 0.5 },
    { art: "sandcastle", x: 4.5, z: -5.5, r: 0.8 },
    { art: "surfboard", x: 7, z: -2, r: 0.4 },
    ...ring(["palm", "palm", "umbrella", "shell_giant"], 16, 11, 22, 26),
  ],
  particles: { kind: "sparkle", colors: ["#fff0b0", "#ffffff"], count: 30, fall: 0.02, size: 0.14, sway: 0.25, glow: true },
};

export const WORLD_THEMES: Record<string, WorldTheme> = {
  sakura: SAKURA_HILLS,
  candy: CANDY_KINGDOM,
  reef: CORAL_REEF,
  lantern: LANTERN_TOWN,
  snow: SNOW_VILLAGE,
  mushroom: MUSHROOM_FOREST,
  clouds: CLOUD_KINGDOM,
  beach: SUNSET_BEACH,
};

export const WORLD_MOODS: Record<string, Partial<Mood>> = {
  sakura: { backdrop: ["#9fd8ff", "#ffeef2"], bloom: 0.15 },
  candy: { backdrop: ["#c9b8ff", "#fff1dc"], bloom: 0.15 },
  reef: { backdrop: ["#5fd3f0", "#16679c"], bloom: 0.3 },
  lantern: { backdrop: ["#2a2a6e", "#ff9a6b"], bloom: 0.55 },
  snow: { backdrop: ["#a8c0e8", "#f4f7ff"], bloom: 0.2 },
  mushroom: { backdrop: ["#2a1f5a", "#c08ac8"], bloom: 0.55 },
  clouds: { backdrop: ["#7fb8ff", "#ffe8f4"], bloom: 0.3 },
  beach: { backdrop: ["#6a5ab0", "#ffd08a"], bloom: 0.35 },
};

/** Scenery right in front of the camera fades so it never hides the character. */
const FADE_NEAR = 2.2;
const FADE_FAR = 5;
function fadeNearCamera(card: THREE.Mesh | undefined) {
  if (!card) return;
  const mat = card.material as THREE.MeshBasicMaterial;
  const billboardFacing = card.onBeforeRender;
  const cam = new THREE.Vector3();
  const here = new THREE.Vector3();
  card.onBeforeRender = function (...args) {
    billboardFacing.apply(this, args);
    args[2].getWorldPosition(cam);
    card.getWorldPosition(here);
    const d = Math.hypot(cam.x - here.x, cam.z - here.z);
    mat.opacity = THREE.MathUtils.clamp(0.2 + (0.8 * (d - FADE_NEAR)) / (FADE_FAR - FADE_NEAR), 0.2, 1);
  };
}

// ---- builder ------------------------------------------------------------------------------------------

export function buildWorld25D(theme: WorldTheme, mood: Mood): Environment {
  const owned: Owned[] = [];
  const object = new THREE.Group();
  object.name = `world:${theme.id}.v2`;

  // Far ground out to the horizon, then the painted ground square on top of it.
  const far = new THREE.Mesh(new THREE.CircleGeometry(HORIZON_R + 5, 48), flat(null, owned, { color: new THREE.Color(theme.far) }));
  owned.push(far.geometry);
  far.rotation.x = -Math.PI / 2;
  far.position.y = -0.02;
  far.name = "ground_far";
  object.add(far);
  const groundTex = painted(GROUND_M * GPX, GROUND_M * GPX, theme.ground, owned);
  const ground = plane(GROUND_M, GROUND_M, flat(groundTex, owned, { transparent: false }), owned);
  ground.rotation.x = -Math.PI / 2;
  ground.name = "col_floor";
  object.add(ground);
  // Soften the square's edge into the far ground with a ring that fades out.
  const fadeTex = painted(512, 512, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, w * 0.32, w / 2, h / 2, w * 0.5);
    r.addColorStop(0, "rgba(0,0,0,0)");
    r.addColorStop(1, theme.far);
    g.fillStyle = r;
    g.fillRect(0, 0, w, h);
  }, owned);
  const fade = plane(GROUND_M + 0.5, GROUND_M + 0.5, flat(fadeTex, owned, { transparent: true, depthWrite: false }), owned);
  fade.rotation.x = -Math.PI / 2;
  fade.position.y = 0.01;
  object.add(fade);

  // The panorama: a painted cylinder all the way round.
  const panoTex = painted(2048, 512, theme.panorama, owned);
  panoTex.wrapS = THREE.RepeatWrapping;
  const panoGeo = new THREE.CylinderGeometry(HORIZON_R, HORIZON_R, 38, 64, 1, true);
  owned.push(panoGeo);
  const pano = new THREE.Mesh(panoGeo, flat(panoTex, owned, { side: THREE.BackSide, fog: false }));
  pano.position.y = 38 / 2 - 4;
  pano.name = "panorama";
  object.add(pano);

  // Scenery cut-outs; those on the plaza are obstacles.
  const obstacles: { x: number; z: number; r: number }[] = [];
  const scenery = new THREE.Group();
  scenery.name = "scenery";
  for (const [i, s] of theme.scenery.entries()) {
    const art = SCENERY[s.art];
    if (!art) continue;
    const k = s.s ?? 1;
    const prop = billboard({ ...art, w: art.w * k, h: art.h * k }, `${s.art}#${i}`, owned);
    prop.position.set(s.x, 0, s.z);
    fadeNearCamera(prop.getObjectByName(`card:${s.art}#${i}`) as THREE.Mesh | undefined);
    scenery.add(prop);
    if (s.r) obstacles.push({ x: s.x, z: s.z, r: s.r * k });
  }
  object.add(scenery);

  // The air: particles in a box that travels with the character.
  const air = theme.particles ? buildParticles(theme.particles, 22, 22, owned, 9) : null;
  if (air) object.add(air.group);

  const walk = new THREE.Box2(new THREE.Vector2(-PLAZA + 0.5, -PLAZA + 0.5), new THREE.Vector2(PLAZA - 0.5, PLAZA - 0.5));
  const clamp = (target: THREE.Vector3, radius = 0.3) => {
    const r = Math.hypot(target.x, target.z);
    const max = PLAZA - 0.5;
    if (r > max) target.multiplyScalar(max / r);
    for (let pass = 0; pass < 3; pass++)
      for (const o of obstacles) {
        const min = o.r + radius;
        const dx = target.x - o.x;
        const dz = target.z - o.z;
        const d = Math.hypot(dx, dz);
        if (d >= min) continue;
        const ux = d > 1e-4 ? dx / d : 0;
        const uz = d > 1e-4 ? dz / d : 1;
        target.x = o.x + ux * (min + 0.01);
        target.z = o.z + uz * (min + 0.01);
      }
    target.y = 0;
    return target;
  };

  return {
    kind: "city",
    object,
    walk,
    obstacles,
    lights: [],
    kit: false,
    mood,
    camera: WORLD25_CAMERA,
    itemSpread: 2,
    fog: theme.fog ? new THREE.FogExp2(theme.fog.color, theme.fog.density) : undefined,
    piece: () => null,
    itemProp: (sku) => cardProp(sku, owned),
    clamp,
    spawnPoint: () => new THREE.Vector3(0, 0, 3),
    update(dt, t, focus) {
      if (air) {
        air.group.position.set(focus.x, 0, focus.z);
        air.update(dt, t);
      }
    },
    dispose() {
      for (const o of owned) o.dispose();
    },
  };
}

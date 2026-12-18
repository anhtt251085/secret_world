/**
 * v2.0: the chibi's drawn wardrobe (see docs/v2_wardrobe.md for the design brief).
 *
 * Items are grouped by where they are drawn; chibi2d.ts decides the layering:
 *  - DRESS_STYLES: dresses and robes (top slot) as data: colours, collar, hem, motif, silhouette.
 *  - WINGS: the left wing in drawing space with its root at (184, 300); the renderer mirrors it, puts each wing
 *    on its own bone (wingL/wingR) and flutters them.
 *  - CAPES: capes behind the body (back slot), with or without a hood.
 *  - HEADWEAR: head space (face centre (200, 200), chin at (200, 300)). "hat" items hide the ahoge and let the
 *    ears poke out in front; "band" items (halo, horns, crowns) sit on the hair.
 *  - FACEWEAR: head space, drawn over the hair and ears; eye openings stay clear.
 *  - HANDHELD: arm space of the right arm (shoulder at the origin, the hand at (0, 50)); props hang outward and
 *    move with the arm, so a wave waves them.
 *  - SHOES and NECKWEAR (accessory slot).
 */
import { line, mix, n, shade } from "./chibiArt";

const S = (c: string, w = 3) => `stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
const star5 = (x: number, y: number, r: number, fill: string, stroke = "", w = 2) => {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    return `${n(x + Math.cos(a) * rr)} ${n(y + Math.sin(a) * rr)}`;
  });
  return `<path d="M${pts.join("L")}Z" fill="${fill}" ${stroke ? S(stroke, w) : ""}/>`;
};
const heart = (x: number, y: number, r: number, fill: string, stroke = "") =>
  `<path d="M${x} ${n(y + r * 0.9)}C${n(x - r * 1.6)} ${n(y - r * 0.1)} ${n(x - r * 0.9)} ${n(y - r * 1.4)} ${x} ${n(y - r * 0.5)}C${n(x + r * 0.9)} ${n(y - r * 1.4)} ${n(x + r * 1.6)} ${n(y - r * 0.1)} ${x} ${n(y + r * 0.9)}Z" fill="${fill}" ${stroke ? S(stroke, 1.8) : ""}/>`;
const flower5 = (x: number, y: number, r: number, petal: string, centre: string) =>
  Array.from({ length: 5 }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    return `<circle cx="${n(x + Math.cos(a) * r * 0.62)}" cy="${n(y + Math.sin(a) * r * 0.62)}" r="${n(r * 0.48)}" fill="${petal}"/>`;
  }).join("") + `<circle cx="${x}" cy="${y}" r="${n(r * 0.3)}" fill="${centre}"/>`;
const sparkle = (x: number, y: number, r: number, fill: string) =>
  `<path d="M${x} ${n(y - r)}Q${n(x + r * 0.18)} ${n(y - r * 0.18)} ${n(x + r)} ${y}Q${n(x + r * 0.18)} ${n(y + r * 0.18)} ${x} ${n(y + r)}Q${n(x - r * 0.18)} ${n(y + r * 0.18)} ${n(x - r)} ${y}Q${n(x - r * 0.18)} ${n(y - r * 0.18)} ${x} ${n(y - r)}Z" fill="${fill}"/>`;

// ---- dresses ------------------------------------------------------------------------------------------

export type Motif = "stars" | "hearts" | "sparkles" | "morningGlory" | "blossoms";
export interface DressStyle {
  top: string;
  skirt: string;
  /** Petticoat and cuffs. */
  lace: string;
  bow: string;
  /** Waist ribbon (defaults to the bow colour). */
  ribbon?: string;
  button: string;
  collar: "peter" | "pointed" | "sailor" | "leaf" | "mandarin" | "kimono";
  collarColor: string;
  hem: "lace" | "points" | "petals" | "stripe";
  /** A line along the hem (gold trim, a sailor stripe). */
  trim?: string;
  motif?: Motif;
  motifColor?: string;
  silhouette: "dress" | "robe" | "aodai";
  sleeve: "puff" | "wide" | "long";
  /** Trousers under an áo dài. */
  pants?: string;
  /** Obi sash of a yukata. */
  obi?: string;
}

export const DRESS_STYLES: Record<string, DressStyle> = {
  dress_witch: {
    top: "#6a4bb0",
    skirt: "#6a4bb0",
    lace: "#e6d8ff",
    bow: "#ff9f43",
    button: "#ffd84d",
    collar: "pointed",
    collarColor: "#e6d8ff",
    hem: "points",
    motif: "stars",
    motifColor: "#ffd84d",
    silhouette: "dress",
    sleeve: "puff",
  },
  dress_devil: {
    top: "#2f2536",
    skirt: "#2f2536",
    lace: "#ff9ab3",
    bow: "#e8364f",
    button: "#ff5d8f",
    collar: "pointed",
    collarColor: "#ffd1dc",
    hem: "points",
    motif: "hearts",
    motifColor: "#ff5d8f",
    silhouette: "dress",
    sleeve: "puff",
  },
  dress_fairy: {
    top: "#8fdcab",
    skirt: "#ffc2dc",
    lace: "#fff4fb",
    bow: "#ff8fc0",
    ribbon: "#6cc28a",
    button: "#ffffff",
    collar: "leaf",
    collarColor: "#6cc28a",
    hem: "petals",
    motif: "sparkles",
    motifColor: "#ffffff",
    silhouette: "dress",
    sleeve: "puff",
  },
  dress_angel: {
    top: "#fffdf8",
    skirt: "#fffaf0",
    lace: "#fff3cf",
    bow: "#8fd3ff",
    ribbon: "#ffd54a",
    button: "#ffd54a",
    collar: "peter",
    collarColor: "#ffffff",
    hem: "lace",
    trim: "#ffd54a",
    motif: "sparkles",
    motifColor: "#ffd54a",
    silhouette: "dress",
    sleeve: "puff",
  },
  dress_sailor: {
    top: "#ffffff",
    skirt: "#2a3f6e",
    lace: "#ffffff",
    bow: "#e0405c",
    ribbon: "#2a3f6e",
    button: "#ffd84d",
    collar: "sailor",
    collarColor: "#2a3f6e",
    hem: "stripe",
    trim: "#ffffff",
    silhouette: "dress",
    sleeve: "puff",
  },
  yukata: {
    top: "#2f4a8a",
    skirt: "#2f4a8a",
    lace: "#ffffff",
    bow: "#e8364f",
    button: "#ffffff",
    collar: "kimono",
    collarColor: "#ffffff",
    hem: "lace",
    motif: "morningGlory",
    motifColor: "#ffffff",
    silhouette: "robe",
    sleeve: "wide",
    obi: "#e8364f",
  },
  ao_dai: {
    top: "#d7263d",
    skirt: "#d7263d",
    lace: "#ffffff",
    bow: "#ffd54a",
    button: "#ffd54a",
    collar: "mandarin",
    collarColor: "#ffd54a",
    hem: "lace",
    motif: "blossoms",
    motifColor: "#ffd54a",
    silhouette: "aodai",
    sleeve: "long",
    pants: "#ffffff",
  },
};

/** A small motif at (x, y) in drawing space. */
export function motif(kind: Motif, color: string, x: number, y: number, r: number): string {
  switch (kind) {
    case "stars":
      return star5(x, y, 5 * r, color);
    case "hearts":
      return heart(x, y, 5 * r, color);
    case "sparkles":
      return sparkle(x, y, 5 * r, color);
    case "morningGlory":
      return `<circle cx="${x}" cy="${y}" r="${n(7 * r)}" fill="${color}"/><circle cx="${x}" cy="${y}" r="${n(4.2 * r)}" fill="#ff9ccf"/><path d="M${x} ${n(y - 7 * r)}V${n(y + 7 * r)}M${n(x - 7 * r)} ${y}H${n(x + 7 * r)}" stroke="#ffd6ec" stroke-width="${n(r)}"/><circle cx="${x}" cy="${y}" r="${n(1.6 * r)}" fill="#ffffff"/>`;
    case "blossoms":
      return flower5(x, y, 7 * r, color, "#e86f1c");
  }
}

// ---- wings (left wing, root at (184, 300)) --------------------------------------------------------------

export const WINGS: Record<string, (p: string) => string> = {
  wings_bat: () => {
    const W = "#4e2d72";
    return `<path d="M184 298C164 266 110 248 52 254Q70 278 68 318Q86 310 100 334Q118 316 140 332Q158 314 182 318Z" fill="${W}" ${S(line(W))}/><path d="M176 300C156 278 116 266 72 266Q82 286 80 310Q94 306 104 322Q120 310 138 320Q154 308 172 310Z" fill="#8d63c4" opacity=".55"/><path d="M182 302L58 258M180 306Q122 300 72 314M180 310Q140 316 104 330" fill="none" stroke="${shade(W, -0.25)}" stroke-width="3" stroke-linecap="round"/><path d="M172 288C150 272 112 262 70 262" fill="none" stroke="#b896e8" stroke-width="3.5" stroke-linecap="round" opacity=".8"/>${heart(118, 288, 6, "#ff8fb8")}`;
  },
  wings_devil: () => {
    const W = "#2f2536";
    const M = "#e8364f";
    return `<path d="M184 300C172 270 140 246 92 232L80 222L84 240C70 244 62 254 58 266L80 270L66 292L96 296L88 318L120 312L122 332L150 318Q168 318 184 318Z" fill="${W}" ${S(line(W))}/><path d="M176 302C162 280 134 262 96 252Q86 266 86 280L104 284L98 302L124 302L126 318L148 310Q164 310 176 312Z" fill="${M}" ${S(line(M), 1.5)}/>${heart(138, 290, 7, "#ffd1dc")}<path d="M90 236C120 246 150 262 172 288" fill="none" stroke="#5a4766" stroke-width="3" stroke-linecap="round"/>`;
  },
  wings_fairy: (p) =>
    `<defs><linearGradient id="${p}fw" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b8f5ff"/><stop offset=".5" stop-color="#e8d4ff"/><stop offset="1" stop-color="#ffd1ec"/></linearGradient></defs>` +
    `<path d="M182 298C160 238 86 196 58 228C38 252 70 290 182 304Z" fill="url(#${p}fw)" fill-opacity=".78" ${S("#9a8ad8", 2.5)}/>` +
    `<path d="M182 308C142 314 94 348 104 372C114 392 160 356 184 314Z" fill="url(#${p}fw)" fill-opacity=".78" ${S("#9a8ad8", 2.5)}/>` +
    `<path d="M180 300C150 272 110 248 76 236M178 302C140 292 104 282 70 266M182 310C156 330 128 352 112 368" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" opacity=".9"/>` +
    `<path d="M74 232C96 226 128 240 150 262" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round" opacity=".7"/>` +
    sparkle(96, 252, 7, "#ffffff") +
    sparkle(126, 346, 5, "#fff6b0") +
    `<circle cx="140" cy="276" r="3" fill="#ffffff"/>`,
  wings_angel: () => {
    const F = "#fffdf8";
    const L = "#b9c3e0";
    const feathers = [
      [84, 300, 15],
      [104, 312, 15],
      [126, 320, 14],
      [148, 322, 13],
      [168, 318, 12],
    ]
      .map(([x, y, r]) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r + 5}" fill="${F}" ${S(L, 2.5)}/>`)
      .join("");
    const tips = [
      [66, 262, 34],
      [70, 280, 22],
    ]
      .map(([x, y, a]) => `<ellipse cx="${x}" cy="${y}" rx="22" ry="10" transform="rotate(${a} ${x} ${y})" fill="${F}" ${S(L, 2.5)}/>`)
      .join("");
    return `${tips}<path d="M184 302C168 258 116 236 62 244C52 268 70 292 84 304C110 318 156 322 184 316Z" fill="${F}" ${S(L)}/>${feathers}<path d="M170 290C146 270 112 258 78 256" fill="none" stroke="#dfe6f7" stroke-width="5" stroke-linecap="round"/><path d="M120 280q10 -6 18 0M146 292q8 -5 14 0" fill="none" stroke="${L}" stroke-width="2" stroke-linecap="round"/>`;
  },
};

// ---- capes ------------------------------------------------------------------------------------------------

export interface CapeStyle {
  outer: string;
  lining: string;
  hood: boolean;
  /** A fluffy spotted (ermine-style, faux) trim along the hem and the collar. */
  ermine?: boolean;
}
export const CAPES: Record<string, CapeStyle> = {
  cape_hooded: { outer: "#5b74c4", lining: "#ffd6e4", hood: true },
  cape_royal: { outer: "#c0283f", lining: "#ffe7a8", hood: false, ermine: true },
};

// ---- headwear (head space) --------------------------------------------------------------------------------

export interface Headwear {
  kind: "hat" | "band";
  draw(p: string): string;
}
export const HEADWEAR: Record<string, Headwear> = {
  halo: {
    kind: "band",
    draw: () =>
      `<ellipse cx="200" cy="-22" rx="74" ry="17" fill="none" stroke="#c99a1a" stroke-width="14"/><ellipse cx="200" cy="-22" rx="74" ry="17" fill="none" stroke="#ffd54a" stroke-width="9"/><path d="M142 -32Q170 -40 204 -39" fill="none" stroke="#fff6c4" stroke-width="4" stroke-linecap="round"/>${sparkle(284, -40, 9, "#fff3a0")}${sparkle(118, -8, 6, "#fff3a0")}`,
  },
  horns_devil: {
    kind: "band",
    draw: (p) => {
      const R = "#e8364f";
      const horn = `<path d="M134 74C126 44 132 16 150 0C152 22 160 44 172 60Z" fill="url(#${p}horn)" ${S(line(R))}/><path d="M146 12C142 30 144 46 150 60" fill="none" stroke="#ffb3c0" stroke-width="4" stroke-linecap="round"/>`;
      return `<defs><linearGradient id="${p}horn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff8a9b"/><stop offset="1" stop-color="${R}"/></linearGradient></defs>${horn}<g transform="translate(400 0) scale(-1 1)">${horn}</g>${heart(270, 82, 9, "#ff5d8f", line("#ff5d8f"))}<circle cx="270" cy="72" r="3" fill="#ffd84d"/>`;
    },
  },
  crown_flower: {
    kind: "band",
    draw: () => {
      const spots = Array.from({ length: 9 }, (_, i) => {
        const x = 96 + i * 26;
        const y = 70 - 34 * (1 - ((x - 200) / 112) ** 2);
        return [x, n(y)] as const;
      });
      const leaves = spots
        .map(([x, y], i) => `<ellipse cx="${x + 13}" cy="${y + 6}" rx="10" ry="5" transform="rotate(${i % 2 ? 20 : -20} ${x + 13} ${y + 6})" fill="#6cc28a" ${S("#3f8a5a", 1.5)}/>`)
        .join("");
      const flowers = spots
        .map(([x, y], i) =>
          i % 2
            ? flower5(x, y, 13, "#ff9cc4", "#ffd84d")
            : Array.from({ length: 8 }, (_, k) => `<ellipse cx="${x}" cy="${y - 8}" rx="3.6" ry="8" transform="rotate(${k * 45} ${x} ${y})" fill="#ffffff" ${S("#e2d6dc", 1)}/>`).join("") +
              `<circle cx="${x}" cy="${y}" r="5" fill="#ffd84d"/>`,
        )
        .join("");
      return leaves + flowers;
    },
  },
  tiara: {
    kind: "band",
    draw: () =>
      `<path d="M134 80Q200 60 266 80L262 64L246 72L232 48L216 66L200 30L184 66L168 48L154 72L138 64Z" fill="#e4eaf4" ${S("#8a93a8", 2.5)}/><path d="M140 76Q200 58 260 76" fill="none" stroke="#ffffff" stroke-width="3" opacity=".8"/>${star5(200, 54, 11, "#ffd84d", "#c9932a")}<circle cx="168" cy="60" r="5" fill="#ff8fc0" ${S("#c0306a", 1.5)}/><circle cx="232" cy="60" r="5" fill="#8fd3ff" ${S("#3a7fb0", 1.5)}/>`,
  },
  hat_nonla: {
    kind: "hat",
    draw: () => {
      const ribs = Array.from({ length: 9 }, (_, i) => {
        const x = 62 + i * 34.5;
        return `<path d="M200 -66L${n(x)} 100" stroke="#d6b56a" stroke-width="2" opacity=".8"/>`;
      }).join("");
      return `<g transform="rotate(-6 200 90)"><path d="M48 100L200 -70L352 100Q200 128 48 100Z" fill="#f2dea4" ${S("#a88738")}/>${ribs}<path d="M88 74Q200 92 312 74L322 86Q200 106 78 86Z" fill="#e8364f" ${S(line("#e8364f"), 2)}/><path d="M48 100Q200 128 352 100" fill="none" stroke="#a88738" stroke-width="3"/><path d="M200 -66L150 20" stroke="#fff6d8" stroke-width="5" stroke-linecap="round" opacity=".7"/></g>`;
    },
  },
  beanie_pompom: {
    kind: "hat",
    draw: () => {
      const R = "#e8505f";
      const knit = Array.from({ length: 7 }, (_, i) => `<path d="M${112 + i * 30} 60q6 8 12 0" fill="none" stroke="${shade(R, -0.2)}" stroke-width="2.5"/>`).join("");
      const cuffRibs = Array.from({ length: 13 }, (_, i) => `<path d="M${96 + i * 17} 94V114" stroke="#e8dccf" stroke-width="2.5"/>`).join("");
      // A fluffy pompom: an outlined pass under a fill pass, so the outline only shows around the edge.
      const puffs = (attrs: string) =>
        Array.from({ length: 10 }, (_, i) => {
          const a = (i * Math.PI) / 5;
          return `<circle cx="${n(200 + Math.cos(a) * 16)}" cy="${n(32 + Math.sin(a) * 16)}" r="12" ${attrs}/>`;
        }).join("");
      const pom = puffs(`fill="#ffe3e6" ${S("#c98a92", 5)}`) + puffs(`fill="#ffe3e6"`) + `<circle cx="200" cy="32" r="18" fill="#ffe3e6"/><circle cx="192" cy="24" r="6" fill="#ffffff"/>`;
      return `<g transform="rotate(-5 200 96)"><path d="M88 104C86 24 314 24 312 104Z" fill="${R}" ${S(line(R))}/>${knit}<path d="M130 42Q200 20 270 42" fill="none" stroke="#ff8a96" stroke-width="6" stroke-linecap="round" opacity=".7"/><rect x="84" y="90" width="232" height="28" rx="14" fill="#fffaf2" ${S("#cbb9a6", 2.5)}/>${cuffRibs}${pom}</g>`;
    },
  },
  beret_sailor: {
    kind: "hat",
    draw: () =>
      `<g transform="rotate(-10 210 80)"><ellipse cx="212" cy="62" rx="112" ry="42" fill="#ffffff" ${S("#a7b3cc")}/><path d="M118 70Q210 50 300 64" fill="none" stroke="#e6ebf5" stroke-width="10" stroke-linecap="round"/><path d="M110 88Q210 112 314 84L312 98Q210 126 112 102Z" fill="#2a3f6e" ${S(line("#2a3f6e"), 2)}/><circle cx="212" cy="20" r="7" fill="#2a3f6e"/><path d="M300 94L322 140L308 138L300 152L292 100Z" fill="#2a3f6e" ${S(line("#2a3f6e"), 2)}/><g transform="translate(150 100)" fill="none" stroke="#ffd84d" stroke-width="3" stroke-linecap="round"><path d="M0 -12V8M-7 -6H7M-10 2Q0 14 10 2"/><circle cy="-14" r="3"/></g></g>`,
  },
};

// ---- face (head space; eyes at (150, 214) and (250, 214)) --------------------------------------------------

const EYE_HOLES = "M194 216a44 48 0 1 0 -88 0a44 48 0 1 0 88 0ZM294 216a44 48 0 1 0 -88 0a44 48 0 1 0 88 0Z";
export const FACEWEAR: Record<string, (p: string) => string> = {
  mask_fairy: (p) => {
    const half = "M200 206C178 150 104 128 76 162C58 186 84 214 96 228C84 250 106 280 136 272C162 264 186 248 200 232Z";
    return `<defs><linearGradient id="${p}mask" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c9b6ff"/><stop offset="1" stop-color="#ffb8dc"/></linearGradient></defs><path d="${half}M200 206C222 150 296 128 324 162C342 186 316 214 304 228C316 250 294 280 264 272C238 264 214 248 200 232Z${EYE_HOLES}" fill="url(#${p}mask)" fill-rule="evenodd" ${S("#8a6cc0", 2.5)}/><circle cx="96" cy="172" r="5" fill="#8fe9ff" ${S("#4aa0c0", 1.5)}/><circle cx="304" cy="172" r="5" fill="#8fe9ff" ${S("#4aa0c0", 1.5)}/><circle cx="200" cy="218" r="6" fill="#ff8fc0" ${S("#c0306a", 1.5)}/><path d="M196 206C190 180 178 168 168 166M204 206C210 180 222 168 232 166" fill="none" stroke="#8a6cc0" stroke-width="2.5" stroke-linecap="round"/><circle cx="166" cy="166" r="4" fill="#8a6cc0"/><circle cx="234" cy="166" r="4" fill="#8a6cc0"/>${sparkle(110, 256, 6, "#ffffff")}${sparkle(292, 254, 6, "#ffffff")}`;
  },
  mask_fox: () =>
    `<g transform="rotate(24 292 98)"><path d="M250 76L254 34L276 60L308 60L330 34L334 76C340 104 322 136 292 140C262 136 244 104 250 76Z" fill="#fffdf8" ${S("#c0a9a0")}/><path d="M258 46L262 64L272 60ZM326 46L322 64L312 60Z" fill="#e8364f"/><path d="M266 94q10 -8 20 0M298 94q10 -8 20 0" fill="none" stroke="#e8364f" stroke-width="4" stroke-linecap="round"/><path d="M262 80q8 4 14 0M308 80q8 4 14 0" fill="none" stroke="#e8364f" stroke-width="3" stroke-linecap="round"/><ellipse cx="292" cy="122" rx="5" ry="4" fill="#3a2a2a"/><path d="M286 112Q292 104 298 112" fill="none" stroke="#e8364f" stroke-width="3"/><path d="M252 78Q236 92 240 120" fill="none" stroke="#e8364f" stroke-width="3" stroke-linecap="round"/></g>`,
  glasses_heart: () => {
    const lens = (x: number) =>
      `<path d="M${x} 252C${x - 64} 222 ${x - 46} 168 ${x} 192C${x + 46} 168 ${x + 64} 222 ${x} 252Z" fill="#ff8fc0" fill-opacity=".22" stroke="#ff4f8b" stroke-width="6" stroke-linejoin="round"/>`;
    return `${lens(150)}${lens(250)}<path d="M186 200Q200 192 214 200" fill="none" stroke="#ff4f8b" stroke-width="5" stroke-linecap="round"/><path d="M120 198Q128 190 138 190" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round" opacity=".85"/>`;
  },
  stickers_star: () => `${star5(118, 266, 12, "#ffd84d", "#d9a52a")}${heart(284, 262, 9, "#ff7fae", "#d04a80")}${sparkle(274, 166, 7, "#9fe6ff")}`,
};

// ---- hand props (right arm space: hand at (0, 50)) ----------------------------------------------------------

const stick = (len: number, c: string, w = 5) => `<path d="M-2 40L${n(0.5 * len)} ${n(50 + 0.87 * len)}" stroke="${line(c)}" stroke-width="${w + 3}" stroke-linecap="round"/><path d="M-2 40L${n(0.5 * len)} ${n(50 + 0.87 * len)}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
const tip = (len: number): [number, number] => [n(0.5 * len), n(50 + 0.87 * len)];
export const HANDHELD: Record<string, () => string> = {
  wand_star: () => {
    const [x, y] = tip(46);
    return `${stick(46, "#f7f1ff")}<path d="M${x - 2} ${y}q-14 10 -6 24M${x + 2} ${y}q12 12 2 22" fill="none" stroke="#ff8fc0" stroke-width="3" stroke-linecap="round"/>${star5(x, y, 15, "#ffd84d", "#c9932a", 2.5)}${sparkle(x + 20, y - 14, 5, "#fff6b0")}`;
  },
  lollipop_heart: () => {
    const [x, y] = tip(40);
    return `${stick(40, "#ffffff", 4)}${heart(x, y + 2, 15, "#ff5d8f", line("#ff5d8f"))}<path d="M${x - 8} ${y - 2}q8 -8 14 2q-4 10 -12 4" fill="none" stroke="#ffd1dc" stroke-width="3.5" stroke-linecap="round"/>`;
  },
  fan_uchiwa: () => {
    const [x, y] = tip(34);
    const fish = (fx: number, fy: number, a: number) =>
      `<g transform="translate(${fx} ${fy}) rotate(${a})"><ellipse rx="7" ry="4.5" fill="#ff6a3d"/><path d="M6 0l7 -5v10z" fill="#ff6a3d"/><circle cx="-3" cy="-1" r="1.2" fill="#2a1a1a"/></g>`;
    return `${stick(30, "#d9b27a", 5)}<circle cx="${x + 4}" cy="${y + 14}" r="28" fill="#eaf7ff" ${S("#8fb8d8", 2.5)}/><path d="M${x - 18} ${y + 26}q10 -6 20 0t20 0" fill="none" stroke="#9fd8ff" stroke-width="3"/>${fish(x - 4, y + 6, -20)}${fish(x + 12, y + 18, 15)}`;
  },
  envelope_lixi: () =>
    `<g transform="rotate(-12 6 60)"><rect x="-8" y="44" width="28" height="36" rx="3" fill="#e8263d" ${S("#9a1424", 2)}/><path d="M-8 52L6 62L20 52" fill="none" stroke="#ffd54a" stroke-width="2"/>${flower5(6, 70, 9, "#ffd54a", "#e86f1c")}</g>`,
  lantern_star: () => {
    const [x, y] = tip(40);
    return `${stick(40, "#c49a5a", 4)}${star5(x, y + 18, 26, "#ff3b4e", "#9a1424", 2.5)}${star5(x, y + 18, 12, "#ffd54a")}<path d="M${x - 14} ${y + 38}v14M${x} ${y + 42}v16M${x + 14} ${y + 38}v14" stroke="#ffd54a" stroke-width="3" stroke-linecap="round"/>`;
  },
  mug_cocoa: () =>
    `<g transform="translate(6 52)"><path d="M14 -2q14 0 14 12t-14 12" fill="none" stroke="#e8505f" stroke-width="5"/><rect x="-12" y="-8" width="28" height="30" rx="5" fill="#e8505f" ${S(line("#e8505f"), 2)}/><ellipse cx="2" cy="-8" rx="14" ry="4" fill="#8a5232"/><rect x="-6" y="-14" width="7" height="7" rx="2" fill="#ffffff" ${S("#e2d6dc", 1.5)}/><rect x="3" y="-13" width="7" height="7" rx="2" fill="#fff0f6" ${S("#e2d6dc", 1.5)}/><path d="M-4 -22q-4 -6 0 -12M6 -22q4 -6 0 -12" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" opacity=".8"/>${heart(2, 8, 5, "#ffffff")}</g>`,
};

// ---- shoes (one foot at leg x, mirrored by s) ----------------------------------------------------------

const FOOT = "M-10 426Q-12 442 3 442Q18 442 14 430Q3 421 -10 426Z";
export const SHOES: Record<string, (x: number, s: number, skin: string) => string> = {
  shoes_petal: (x, s) =>
    `<g transform="translate(${x} 0) scale(${s} 1)"><path d="${FOOT}" fill="#ffc2dc" ${S("#c0688e", 2.5)}/><path d="M2 424Q10 420 16 428Q10 434 2 432Z" fill="#ff9cc4" ${S("#c0688e", 1.5)}/><circle cx="12" cy="430" r="4.5" fill="#ffffff" ${S("#e2b6c8", 1.5)}/></g>`,
  shoes_geta: (x, s, skin) =>
    `<g transform="translate(${x} 0) scale(${s} 1)"><path d="${FOOT}" fill="${skin}" ${S(mix(skin, "#7a3a2a", 0.4), 2)}/><rect x="-12" y="437" width="28" height="5" rx="2" fill="#d9b27a" ${S("#8a6a3a", 2)}/><rect x="-8" y="442" width="5" height="3" fill="#8a6a3a"/><rect x="8" y="442" width="5" height="3" fill="#8a6a3a"/><path d="M-6 432L4 426L12 434" fill="none" stroke="#e8364f" stroke-width="3.5" stroke-linecap="round"/></g>`,
  boots_fur: (x, s) =>
    `<g transform="translate(${x} 0) scale(${s} 1)"><path d="M-9 404H9V428Q18 432 16 440Q4 444 -10 442Q-12 434 -9 428Z" fill="#c9875a" ${S("#7a4a2a", 2.5)}/><ellipse cx="0" cy="404" rx="12" ry="6" fill="#fffaf2" ${S("#cbb9a6", 2)}/><circle cx="-6" cy="402" r="4" fill="#ffffff"/><circle cx="5" cy="403" r="4" fill="#ffffff"/><path d="M-4 418H8" stroke="#7a4a2a" stroke-width="2"/></g>`,
};

// ---- neckwear (accessory slot; drawing space, `u` adds the body height) ---------------------------------

export const NECKWEAR: Record<string, (u: (y: number) => number, sx: (x: number) => number) => string> = {
  scarf_knit: (u, sx) => {
    const R = "#e8505f";
    const stripes = [0, 1, 2].map((i) => `<rect x="${sx(212)}" y="${u(284 + i * 12)}" width="16" height="5" fill="#fffaf2"/>`).join("");
    const fringe = [0, 1, 2, 3].map((i) => `<path d="M${n(sx(213) + i * 4.5)} ${u(322)}v9" stroke="${R}" stroke-width="3" stroke-linecap="round"/>`).join("");
    return `<rect x="${sx(212)}" y="${u(270)}" width="16" height="52" rx="5" fill="${R}" ${S(line(R), 2.5)}/>${stripes}${fringe}<path d="M${sx(168)} ${u(258)}Q200 ${u(276)} ${sx(232)} ${u(258)}L${sx(234)} ${u(274)}Q200 ${u(294)} ${sx(166)} ${u(274)}Z" fill="${R}" ${S(line(R), 2.5)}/><path d="M${sx(172)} ${u(266)}Q200 ${u(282)} ${sx(228)} ${u(266)}" fill="none" stroke="#fffaf2" stroke-width="4"/><path d="M${sx(178)} ${u(262)}v10M${sx(192)} ${u(266)}v10M${sx(208)} ${u(266)}v10M${sx(222)} ${u(262)}v10" stroke="${shade(R, -0.2)}" stroke-width="2"/>`;
  },
};

/** Every SKU the wardrobe draws (beyond the original six and the witch hat, straw hat and pumpkin hat). */
export const WARDROBE_SKUS = [
  ...Object.keys(DRESS_STYLES),
  ...Object.keys(WINGS),
  ...Object.keys(CAPES),
  ...Object.keys(HEADWEAR),
  ...Object.keys(FACEWEAR),
  ...Object.keys(HANDHELD),
  ...Object.keys(SHOES),
  ...Object.keys(NECKWEAR),
];

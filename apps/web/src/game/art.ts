/**
 * Sparkle Quest art, drawn in code like the rest of v2 (SVG in a view box, shown as cut-out cards that get
 * the same soft 3D volume as the furniture). Original designs: the Grumbles are round, grumpy-cute
 * creatures that cheer up when your magic reaches them, the pets are tiny round companions, and the rewards
 * are chunky shiny pickups.
 */
import { OUTLINE, type CardArt } from "../render/cozyRoom25d";
import type { MonsterKind, PetId } from "./rules";

const O = `stroke="${OUTLINE}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"`;
const thin = `stroke="${OUTLINE}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"`;

export type Face = "grumpy" | "angry" | "hurt" | "happy";

/** Eyes, brows, cheeks and mouth, centred at (x, y); `s` scales it. */
function face(kind: Face, x: number, y: number, s = 1): string {
  const ex = 22 * s;
  const ink = "#3a2230";
  const cheeks = `<ellipse cx="${x - ex - 12 * s}" cy="${y + 14 * s}" rx="${10 * s}" ry="${6 * s}" fill="#ff7aa2" opacity=".55"/><ellipse cx="${x + ex + 12 * s}" cy="${y + 14 * s}" rx="${10 * s}" ry="${6 * s}" fill="#ff7aa2" opacity=".55"/>`;
  if (kind === "hurt") {
    // >< eyes and a little "o" mouth
    const x1 = x - ex;
    const x2 = x + ex;
    const k = 8 * s;
    return `${cheeks}<path d="M${x1 - k} ${y - k}L${x1 + k} ${y}L${x1 - k} ${y + k}M${x2 + k} ${y - k}L${x2 - k} ${y}L${x2 + k} ${y + k}" fill="none" stroke="${ink}" stroke-width="${5 * s}" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="${x}" cy="${y + 20 * s}" rx="${7 * s}" ry="${8 * s}" fill="${ink}"/>`;
  }
  if (kind === "happy") {
    // ^^ eyes and a wide smile: calmed down
    const arc = (cx: number) => `<path d="M${cx - 9 * s} ${y + 3 * s}Q${cx} ${y - 10 * s} ${cx + 9 * s} ${y + 3 * s}" fill="none" stroke="${ink}" stroke-width="${5 * s}" stroke-linecap="round"/>`;
    return `${cheeks}${arc(x - ex)}${arc(x + ex)}<path d="M${x - 11 * s} ${y + 14 * s}Q${x} ${y + 28 * s} ${x + 11 * s} ${y + 14 * s}Z" fill="#ff6f8a" stroke="${ink}" stroke-width="${3.5 * s}" stroke-linejoin="round"/>`;
  }
  const eye = (cx: number) =>
    `<ellipse cx="${cx}" cy="${y}" rx="${9 * s}" ry="${11 * s}" fill="${ink}"/><circle cx="${cx - 3 * s}" cy="${y - 4 * s}" r="${3.6 * s}" fill="#fff"/><circle cx="${cx + 3 * s}" cy="${y + 4 * s}" r="${1.6 * s}" fill="#fff"/>`;
  const angry = kind === "angry";
  const tilt = angry ? 9 : 5;
  const brows = `<path d="M${x - ex - 12 * s} ${y - (17 + tilt) * s}L${x - ex + 10 * s} ${y - 15 * s}M${x + ex + 12 * s} ${y - (17 + tilt) * s}L${x + ex - 10 * s} ${y - 15 * s}" stroke="${ink}" stroke-width="${5 * s}" stroke-linecap="round"/>`;
  const mouth = angry
    ? `<path d="M${x - 10 * s} ${y + 22 * s}Q${x} ${y + 12 * s} ${x + 10 * s} ${y + 22 * s}Z" fill="#ff6f8a" stroke="${ink}" stroke-width="${3.5 * s}" stroke-linejoin="round"/><path d="M${x - 5 * s} ${y + 18 * s}l2 ${5 * s}l3-${5 * s}" fill="#fff"/>`
    : `<path d="M${x - 8 * s} ${y + 20 * s}Q${x - 4 * s} ${y + 15 * s} ${x} ${y + 19 * s}Q${x + 4 * s} ${y + 15 * s} ${x + 8 * s} ${y + 20 * s}" fill="none" stroke="${ink}" stroke-width="${4 * s}" stroke-linecap="round"/>`;
  return `${cheeks}${eye(x - ex)}${eye(x + ex)}${brows}${mouth}`;
}

const shine = (x: number, y: number, rx = 14, ry = 9, rot = -30) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" transform="rotate(${rot} ${x} ${y})" fill="#ffffff" opacity=".75"/>`;
const circles = (pts: [number, number, number][], fill: string, stroke = O) => pts.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${stroke}/>`).join("");
const feet = (fill: string, y = 186) => `<ellipse cx="72" cy="${y}" rx="18" ry="10" fill="${fill}" ${thin}/><ellipse cx="128" cy="${y}" rx="18" ry="10" fill="${fill}" ${thin}/>`;

/** A monster body (200 x 200 box, standing on y = 195) with its face, and where the face sits. */
/** Where a crown sits on each body (y of the head's top in the 200 x 200 box). */
const HEAD_TOP: Record<MonsterKind["body"], number> = { blob: 54, gummy: 46, puffer: 44, lantern: 28, snow: 40, shroom: 30, cloud: 42, crab: 72, glitch: 46 };

function body(kind: MonsterKind["body"], c: string, a: string): { svg: string; fx: number; fy: number; fs: number } {
  switch (kind) {
    case "blob":
      return {
        svg: `<path d="M24 190Q8 120 52 72Q100 26 148 72Q192 120 176 190Z" fill="${c}" ${O}/><path d="M100 46Q86 18 70 26Q88 30 100 46Q112 18 132 22Q112 34 100 46Z" fill="${a}" ${thin}/>${shine(68, 86)}`,
        fx: 100, fy: 124, fs: 1,
      };
    case "gummy":
      return {
        svg: `${circles([[56, 62, 22], [144, 62, 22]], c)}<rect x="34" y="58" width="132" height="132" rx="56" fill="${c}" ${O}/><ellipse cx="100" cy="150" rx="34" ry="26" fill="#ffffff" opacity=".35"/>${feet(c, 190)}${shine(66, 86, 16, 10)}<circle cx="100" cy="166" r="6" fill="${a}"/>`,
        fx: 100, fy: 114, fs: 1,
      };
    case "puffer": {
      const spikes = Array.from({ length: 14 }, (_, i) => {
        const t = (i / 14) * Math.PI * 2;
        const x2 = 100 + Math.cos(t) * 90;
        const y2 = 112 + Math.sin(t) * 88;
        const n = 0.13;
        return `<path d="M${100 + Math.cos(t - n) * 70} ${112 + Math.sin(t - n) * 68}L${x2} ${y2}L${100 + Math.cos(t + n) * 70} ${112 + Math.sin(t + n) * 68}Z" fill="${a}" ${thin}/>`;
      }).join("");
      return {
        svg: `${spikes}<circle cx="100" cy="112" r="72" fill="${c}" ${O}/><path d="M40 140Q100 186 160 140" fill="#fff4d6" opacity=".8"/><path d="M168 96L194 80L190 120Z" fill="${a}" ${thin}/>${shine(68, 80, 16, 10)}`,
        fx: 96, fy: 110, fs: 1,
      };
    }
    case "lantern":
      return {
        svg: `<circle cx="100" cy="108" r="88" fill="${c}" opacity=".25"/><rect x="74" y="22" width="52" height="18" rx="6" fill="#6b3f22" ${thin}/><ellipse cx="100" cy="106" rx="70" ry="66" fill="${c}" ${O}/>${[-40, 0, 40].map((dx) => `<path d="M${100 + dx} 42Q${100 + dx * 1.6} 106 ${100 + dx} 170" fill="none" stroke="${a}" stroke-width="4" opacity=".6"/>`).join("")}<rect x="78" y="168" width="44" height="14" rx="5" fill="#6b3f22" ${thin}/><path d="M100 182V196" stroke="${a}" stroke-width="6" stroke-linecap="round"/>${shine(66, 74, 14, 9)}`,
        fx: 100, fy: 106, fs: 0.95,
      };
    case "snow":
      return {
        svg: `${circles([[60, 120, 44], [140, 120, 44], [100, 82, 50], [100, 150, 48]], c)}<circle cx="100" cy="122" r="62" fill="${c}"/><path d="M44 72Q100 40 156 72" fill="none" stroke="${a}" stroke-width="10" stroke-linecap="round"/>${circles([[40, 86, 18], [160, 86, 18]], a, thin)}<path d="M56 168Q100 184 144 168L148 182Q100 198 52 182Z" fill="${a}" ${thin}/>${shine(70, 96)}`,
        fx: 100, fy: 124, fs: 1,
      };
    case "shroom":
      return {
        svg: `<path d="M58 120Q52 186 70 190H130Q148 186 142 120Z" fill="${a}" ${O}/><path d="M10 116Q12 26 100 22Q188 26 190 116Q100 136 10 116Z" fill="${c}" ${O}/>${circles([[60, 66, 14], [112, 48, 12], [150, 84, 13], [90, 92, 9]], "#fff4e6", thin)}${feet("#c98f62", 190)}${shine(48, 64, 12, 8)}`,
        fx: 100, fy: 150, fs: 0.8,
      };
    case "cloud":
      return {
        svg: `${circles([[52, 116, 40], [100, 86, 52], [148, 116, 40], [80, 146, 38], [124, 146, 38]], c)}<ellipse cx="100" cy="124" rx="70" ry="44" fill="${c}"/><path d="M92 172L80 196L100 186L92 200" fill="none" stroke="${a}" stroke-width="7" stroke-linejoin="round"/>${shine(78, 70, 16, 9)}`,
        fx: 100, fy: 120, fs: 1,
      };
    case "crab":
      return {
        svg: `<path d="M46 110Q14 70 34 40Q50 60 58 50Q60 86 70 108" fill="${c}" ${O}/><path d="M154 110Q186 70 166 40Q150 60 142 50Q140 86 130 108" fill="${c}" ${O}/>${[54, 76, 124, 146].map((x) => `<path d="M${x} 168L${x + (x < 100 ? -16 : 16)} 192" stroke="${OUTLINE}" stroke-width="12" stroke-linecap="round"/><path d="M${x} 168L${x + (x < 100 ? -16 : 16)} 192" stroke="${c}" stroke-width="6" stroke-linecap="round"/>`).join("")}<ellipse cx="100" cy="138" rx="74" ry="50" fill="${c}" ${O}/>${circles([[80, 78, 12], [120, 78, 12]], "#ffffff", thin)}<path d="M80 90V104M120 90V104" stroke="${OUTLINE}" stroke-width="5"/><path d="M60 156Q100 176 140 156" fill="none" stroke="${a}" stroke-width="6" stroke-linecap="round"/>${shine(64, 116)}`,
        fx: 100, fy: 132, fs: 0.95,
      };
    case "glitch":
      return {
        svg: `<rect x="30" y="44" width="140" height="140" rx="30" fill="${c}" ${O}/>${[60, 84, 108, 132, 156].map((y) => `<path d="M38 ${y}H162" stroke="#ffffff" stroke-width="3" opacity=".25"/>`).join("")}<rect x="12" y="70" width="18" height="18" fill="${a}" ${thin}/><rect x="170" y="110" width="16" height="16" fill="${a}" ${thin}/><rect x="150" y="22" width="14" height="14" fill="${c}" ${thin}/><path d="M100 44V20" stroke="${OUTLINE}" stroke-width="5"/><circle cx="100" cy="16" r="9" fill="${a}" ${thin}/>${feet(a, 190)}${shine(62, 66, 14, 8, -20)}`,
        fx: 100, fy: 112, fs: 1,
      };
  }
}

const crown = `<path d="M62 30L70 2L86 20L100 0L114 20L130 2L138 30Z" fill="#ffd36b" ${O}/>${circles([[86, 20, 5], [114, 20, 5], [100, 8, 5]], "#ff6f9a", thin)}`;
const luckySparkles = `${[[26, 40], [178, 60], [20, 150]].map(([x, y]) => `<path d="M${x} ${y - 12}Q${x + 2} ${y - 2} ${x + 12} ${y}Q${x + 2} ${y + 2} ${x} ${y + 12}Q${x - 2} ${y + 2} ${x - 12} ${y}Q${x - 2} ${y - 2} ${x} ${y - 12}Z" fill="#fff6b0" ${thin}/>`).join("")}`;

/** A Grumble card: `w` metres wide; bosses wear a crown, Lucky Grumbles are gold and sparkly. */
export function monsterArt(kind: MonsterKind, faceKind: Face, opts: { boss?: boolean; lucky?: boolean } = {}): CardArt {
  const c = opts.lucky ? "#ffd84f" : kind.color;
  const a = opts.lucky ? "#ffffff" : kind.accent;
  const b = body(kind.body, c, a);
  const top = opts.boss ? 34 : 0;
  const crownAt = top + HEAD_TOP[kind.body] - 26;
  const svg = `<g transform="translate(0 ${top})">${b.svg}${face(faceKind, b.fx, b.fy, b.fs)}</g>${opts.boss ? `<g transform="translate(0 ${crownAt})">${crown}</g>` : ""}${opts.lucky ? luckySparkles : ""}`;
  const box: [number, number] = [200, 200 + top];
  const w = 0.82;
  return { w, h: (w * box[1]) / box[0], box, svg };
}

// ---- pets --------------------------------------------------------------------------------------------------------

function petBody(id: PetId): { svg: string; fx: number; fy: number } {
  switch (id) {
    case "puffbun":
      return {
        svg: `<path d="M62 70Q44 6 62 4Q80 6 80 64" fill="#ffffff" ${O}/><path d="M66 56Q56 18 64 14Q72 18 74 56" fill="#ffc2d6"/><path d="M138 70Q156 6 138 4Q120 6 120 64" fill="#ffffff" ${O}/><path d="M134 56Q144 18 136 14Q128 18 126 56" fill="#ffc2d6"/>${circles([[60, 120, 38], [140, 120, 38], [100, 96, 46], [100, 140, 44]], "#ffffff")}<ellipse cx="100" cy="122" rx="62" ry="44" fill="#ffffff"/>${circles([[150, 150, 14]], "#ffe0ea", thin)}${shine(74, 84)}`,
        fx: 100, fy: 118,
      };
    case "kitsune":
      return {
        svg: `<path d="M150 150Q196 120 182 70Q172 110 140 120Z" fill="#ffa24a" ${O}/><path d="M182 70Q178 92 166 104" stroke="#fff4e6" stroke-width="10" stroke-linecap="round" fill="none"/><path d="M40 70L50 14L86 52Z" fill="#ffa24a" ${O}/><path d="M160 70L150 14L114 52Z" fill="#ffa24a" ${O}/><path d="M52 52L56 28L72 46Z" fill="#fff4e6"/><path d="M148 52L144 28L128 46Z" fill="#fff4e6"/><ellipse cx="100" cy="112" rx="66" ry="60" fill="#ffa24a" ${O}/><path d="M48 124Q100 102 152 124Q150 170 100 172Q50 170 48 124Z" fill="#fff4e6"/><circle cx="100" cy="132" r="6" fill="#3a2230"/>${shine(70, 80)}`,
        fx: 100, fy: 112,
      };
    case "dragonling":
      return {
        svg: `<path d="M34 100Q4 70 18 48Q34 76 56 82Z" fill="#b9a8ff" ${O}/><path d="M166 100Q196 70 182 48Q166 76 144 82Z" fill="#b9a8ff" ${O}/><path d="M66 50L72 24L86 46Z" fill="#fff4b0" ${thin}/><path d="M134 50L128 24L114 46Z" fill="#fff4b0" ${thin}/><ellipse cx="100" cy="114" rx="64" ry="62" fill="#8fe3c0" ${O}/><ellipse cx="100" cy="146" rx="38" ry="24" fill="#e9fff4"/><path d="M164 160Q192 170 186 140" fill="none" stroke="${OUTLINE}" stroke-width="16" stroke-linecap="round"/><path d="M164 160Q192 170 186 140" fill="none" stroke="#8fe3c0" stroke-width="9" stroke-linecap="round"/>${shine(72, 80)}`,
        fx: 100, fy: 112,
      };
    case "chick":
      return {
        svg: `<path d="M100 36Q92 8 110 10Q100 22 112 30" fill="#ffd84f" ${thin}/><ellipse cx="100" cy="112" rx="68" ry="66" fill="#ffe36b" ${O}/><path d="M38 118Q20 120 26 140Q40 136 44 128" fill="#ffd84f" ${thin}/><path d="M162 118Q180 120 174 140Q160 136 156 128" fill="#ffd84f" ${thin}/><path d="M90 128L100 142L110 128Z" fill="#ff9a3d" ${thin}/>${feet("#ff9a3d", 182)}${shine(72, 78)}`,
        fx: 100, fy: 110,
      };
  }
}

function petFace(happy: boolean, x: number, y: number): string {
  const ink = "#3a2230";
  const cheeks = `<ellipse cx="${x - 36}" cy="${y + 14}" rx="10" ry="6" fill="#ff7aa2" opacity=".6"/><ellipse cx="${x + 36}" cy="${y + 14}" rx="10" ry="6" fill="#ff7aa2" opacity=".6"/>`;
  if (happy)
    return `${cheeks}${[-20, 20].map((dx) => `<path d="M${x + dx - 9} ${y + 3}Q${x + dx} ${y - 9} ${x + dx + 9} ${y + 3}" fill="none" stroke="${ink}" stroke-width="5" stroke-linecap="round"/>`).join("")}<path d="M${x - 7} ${y + 14}Q${x} ${y + 22} ${x + 7} ${y + 14}" fill="none" stroke="${ink}" stroke-width="3.5" stroke-linecap="round"/>`;
  return `${cheeks}${[-20, 20].map((dx) => `<ellipse cx="${x + dx}" cy="${y}" rx="8" ry="10" fill="${ink}"/><circle cx="${x + dx - 3}" cy="${y - 4}" r="3.4" fill="#fff"/>`).join("")}<path d="M${x - 6} ${y + 14}Q${x - 3} ${y + 18} ${x} ${y + 14}Q${x + 3} ${y + 18} ${x + 6} ${y + 14}" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`;
}

export function petArt(id: PetId, happy = false): CardArt {
  const b = petBody(id);
  const box: [number, number] = [200, 190];
  const w = 0.5;
  return { w, h: (w * box[1]) / box[0], box, svg: `${b.svg}${petFace(happy, b.fx, b.fy)}` };
}

// ---- rewards -----------------------------------------------------------------------------------------------------

const star5 = (cx: number, cy: number, r: number, inner = 0.45) =>
  Array.from({ length: 10 }, (_, i) => {
    const t = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * inner : r;
    return `${i ? "L" : "M"}${(cx + Math.cos(t) * rr).toFixed(1)} ${(cy + Math.sin(t) * rr).toFixed(1)}`;
  }).join("") + "Z";

export const PICKUP_ART: Record<"coin" | "gem" | "heart" | "mana" | "star", CardArt> = {
  coin: { w: 0.32, h: 0.32, box: [100, 100], svg: `<circle cx="50" cy="50" r="42" fill="#ffd84f" ${O}/><circle cx="50" cy="50" r="30" fill="#ffe98a" stroke="#f2b13b" stroke-width="4"/><path d="${star5(50, 52, 18)}" fill="#f2b13b"/>${shine(34, 30, 10, 6)}` },
  gem: { w: 0.34, h: 0.34, box: [100, 100], svg: `<path d="M50 8L88 38L50 94L12 38Z" fill="#ff7ad0" ${O}/><path d="M12 38H88M50 8L34 38L50 94L66 38Z" fill="none" stroke="#ffffff" stroke-width="3" opacity=".7"/>${shine(36, 28, 8, 5)}` },
  heart: { w: 0.34, h: 0.34, box: [100, 100], svg: `<path d="M50 88C14 62 8 40 18 26C30 10 46 16 50 30C54 16 70 10 82 26C92 40 86 62 50 88Z" fill="#ff5a7e" ${O}/>${shine(32, 34, 10, 6)}` },
  mana: { w: 0.32, h: 0.32, box: [100, 100], svg: `<path d="M50 6Q86 52 80 66A30 30 0 0 1 20 66Q14 52 50 6Z" fill="#6fc3ff" ${O}/><path d="M50 30Q66 54 62 64" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round" opacity=".8"/>` },
  star: { w: 0.7, h: 0.7, box: [100, 100], svg: `<circle cx="50" cy="52" r="46" fill="#fff3b0" opacity=".5"/><path d="${star5(50, 54, 44, 0.48)}" fill="#ffd84f" ${O}/>${face("happy", 50, 52, 0.55)}` },
};

// ---- the story's cast (docs/v2_story.md) --------------------------------------------------------------------------

const roundStar = (cx: number, cy: number, r: number) =>
  Array.from({ length: 5 }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    const b = a + Math.PI / 5;
    const o = (t: number, rr: number) => `${(cx + Math.cos(t) * rr).toFixed(1)} ${(cy + Math.sin(t) * rr).toFixed(1)}`;
    return `${i ? "" : `M${o(a - 0.18, r * 0.92)}`}Q${o(a, r * 1.08)} ${o(a + 0.18, r * 0.92)}Q${o(b, r * 0.5)} ${o(b + Math.PI / 5 - 0.18, r * 0.92)}`;
  }).join("") + "Z";

/** Pip, the fallen wish-star: round points, a plaster on one of them, and a big chatty face. */
export function pipArt(happy = true): CardArt {
  const box: [number, number] = [200, 200];
  const svg =
    `<circle cx="100" cy="104" r="92" fill="#fff6c2" opacity=".55"/>` +
    `<path d="${roundStar(100, 108, 84)}" fill="#ffd84f" ${O}/>` +
    `<path d="${roundStar(100, 108, 62)}" fill="#ffe98a" opacity=".7"/>` +
    // a plaster on the upper right point: it crashed through a window
    `<g transform="rotate(35 160 70)"><rect x="142" y="62" width="36" height="16" rx="7" fill="#ffd9c2" ${thin}/><path d="M156 66v8M164 66v8" stroke="#e8a88a" stroke-width="3" stroke-linecap="round"/></g>` +
    face(happy ? "happy" : "grumpy", 100, 112, 0.85) +
    shine(70, 74, 12, 7);
  return { w: 0.42, h: 0.42, box, svg };
}

/** Lull, the little moth with no colour of its own (grey until the finale gives it one). */
export function lullArt(color: string | null = null, mood: "shy" | "happy" = "shy", bag = false): CardArt {
  const box: [number, number] = [220, 200];
  const wing = color ?? "#c9c5d2";
  const wing2 = color ? "#ffffff" : "#b3aebe";
  const body = color ? "#fff4fa" : "#dcd8e2";
  const svg =
    // feathery antennae
    `<path d="M98 52Q84 18 66 14M122 52Q136 18 154 14" fill="none" ${thin}/>` +
    `<path d="M70 16q-6 8 2 12M80 22q-6 8 2 12M150 16q6 8-2 12M140 22q6 8-2 12" fill="none" stroke="${OUTLINE}" stroke-width="3" stroke-linecap="round"/>` +
    // four soft wings
    `<path d="M96 96Q40 40 18 78Q8 120 60 122Q84 120 96 108Z" fill="${wing}" ${O}/>` +
    `<path d="M124 96Q180 40 202 78Q212 120 160 122Q136 120 124 108Z" fill="${wing}" ${O}/>` +
    `<path d="M98 116Q54 130 52 160Q60 186 92 160Z" fill="${wing2}" ${O}/>` +
    `<path d="M122 116Q166 130 168 160Q160 186 128 160Z" fill="${wing2}" ${O}/>` +
    `<circle cx="52" cy="88" r="11" fill="${color ? "#ffffff" : "#e6e3ea"}" opacity=".8"/><circle cx="168" cy="88" r="11" fill="${color ? "#ffffff" : "#e6e3ea"}" opacity=".8"/>` +
    // fluffy body and ruff
    `<ellipse cx="110" cy="112" rx="34" ry="50" fill="${body}" ${O}/>` +
    `<path d="M80 84q10 10 20 2q10 10 20 0q10 10 20-2" fill="none" stroke="${OUTLINE}" stroke-width="3" stroke-linecap="round"/>` +
    face(mood === "happy" ? "happy" : "hurt", 110, 104, 0.62) +
    (bag
      ? `<path d="M142 132q30-6 32 22q-2 26-30 24q-22-2-18-26q2-14 16-20Z" fill="#f2e6d8" ${O}/><circle cx="150" cy="150" r="6" fill="#ff8fb8"/><circle cx="162" cy="160" r="6" fill="#7fc8ff"/><circle cx="148" cy="166" r="6" fill="#8fe3a0"/><circle cx="160" cy="146" r="5" fill="#ffd36b"/>`
      : "") +
    shine(98, 80, 8, 5);
  return { w: 0.8, h: (0.8 * box[1]) / box[0], box, svg };
}

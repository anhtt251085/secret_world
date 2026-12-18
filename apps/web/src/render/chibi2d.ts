/**
 * v2.0 character art: a chibi anime kid with animal ears and a tail (kemonomimi), drawn as layered SVG.
 *
 * Same idea as the v1 layered animal (layered2d.ts): every look slot and every wearable is a layer, and
 * layers hang on bones (joints) so the character can be animated as a cut-out puppet. The species picks the
 * ears and the tail; hair (v2 slot), eyes, mouth, cheeks, nose, ahoge, markings, body and head shape and the
 * shape sliders come from the saved look; skin is a palette colour the user picks. Faces are drawn per
 * expression (neutral, joy, surprise, sadness, curious, calm, dizzy) with blink and talking variants, and
 * manga emotes (heart, sparkle, sweat drop, !, ?, note, anger, swirl) sit on their own layer.
 *
 * Characters are children: child proportions and modest default clothes, always.
 * The drawings are made in code to fix the structure; an illustrator's art replaces them layer for layer.
 */
import type { AnimalLook } from "./animal";
import { type DnaLike, dnaLook, partId } from "./dnaLook";
import { both, clamp1, lightness, line, mirrorX, mix, n, shade } from "./chibiArt";
import { CAPES, DRESS_STYLES, FACEWEAR, HANDHELD, HEADWEAR, motif, NECKWEAR, SHOES, WARDROBE_SKUS, WINGS } from "./chibiWardrobe";
import { type ChibiClip, CLIPS, restPose, STAGE_REACTIONS } from "./chibiMotion";

export type Expression = "neutral" | "joy" | "surprise" | "sadness" | "curious" | "calm" | "dizzy" | "shy" | "sleepy";
export const EXPRESSIONS: Expression[] = ["neutral", "joy", "surprise", "sadness", "curious", "calm", "dizzy", "shy", "sleepy"];
export type Emote = "heart" | "sparkle" | "sweat" | "exclaim" | "question" | "note" | "anger" | "swirl" | "zzz";
export const EMOTES: Emote[] = ["heart", "sparkle", "sweat", "exclaim", "question", "note", "anger", "swirl", "zzz"];
export type HairStyle = "bob" | "twintails" | "long" | "short" | "ponytail" | "buns";
export const HAIR_STYLES: HairStyle[] = ["bob", "twintails", "long", "short", "ponytail", "buns"];

/** Curated skin tones, light to deep; the user picks one (never inferred from anything). */
export const SKIN_TONES = ["#ffe6d6", "#ffd8c0", "#f3c19d", "#dca17a", "#b97c56", "#8e5b3c", "#6a412b"];
export const DEFAULT_SKIN = SKIN_TONES[0];

export type ChibiLook = Required<Omit<AnimalLook, "morphs">> & {
  morphs: NonNullable<AnimalLook["morphs"]>;
  hair: HairStyle;
  skin: string;
  /** Colour of the default outfit. */
  outfitColor: string;
};

export interface Face {
  expression?: Expression;
  blink?: boolean;
  talk?: boolean;
  /** The character's left eye (on the viewer's right) closes in a playful wink. */
  wink?: boolean;
  /** Where the eyes glance: -1 to the viewer's left, 1 to the right. */
  look?: number;
}

export type ChibiBone =
  | "wingL"
  | "wingR"
  | "hairBack"
  | "lockL"
  | "lockR"
  | "cape"
  | "tail"
  | "legL"
  | "legR"
  | "body"
  | "armL"
  | "head"
  | "face"
  | "earL"
  | "earR"
  | "hairFront"
  | "ahoge"
  | "armR"
  | "emote";

/** Draw order, back to front. Hair and ears belong to the head; locks and the ahoge swing on springs. */
export const CHIBI_BONES: ChibiBone[] = ["wingL", "wingR", "hairBack", "lockL", "lockR", "cape", "tail", "legL", "legR", "body", "armL", "head", "face", "earL", "earR", "hairFront", "ahoge", "armR", "emote"];

/** Bones that turn with the head. */
export const HEAD_GROUP = new Set<ChibiBone>(["head", "face", "earL", "earR", "hairFront", "ahoge"]);

export interface Piece {
  id: string;
  bone: ChibiBone;
  svg: string;
}

const SPECIES_HAIR: Record<string, { hair: string; outfit: string; cheek: string; eye: string }> = {
  cat: { hair: "#ffb36b", outfit: "#ff8fb1", cheek: "#ff9bb8", eye: "#5a3a6b" },
  bunny: { hair: "#cdb8ff", outfit: "#7fd3ff", cheek: "#ffa3c7", eye: "#4a3a8a" },
  bear: { hair: "#c98d5f", outfit: "#8fd18f", cheek: "#ff9f9f", eye: "#5a3a2a" },
  dog: { hair: "#f2c27b", outfit: "#7fb8ff", cheek: "#ffa8a8", eye: "#3a4a8a" },
};

/** The v2 look for a saved CharacterDNA (null for an unknown species). */
export function dnaChibi(dna: DnaLike): ChibiLook | null {
  const a = dnaLook(dna);
  if (!a) return null;
  const hair = partId(dna.parts.hair)?.replace(/^hair_|_\d+$/g, "") as HairStyle | undefined;
  return toChibi(a, {
    hair: hair && HAIR_STYLES.includes(hair) ? hair : undefined,
    skin: dna.palette.skin,
    outfitColor: dna.palette.accent,
  });
}

export function toChibi(a: AnimalLook, extra: { hair?: HairStyle; skin?: string; outfitColor?: string } = {}): ChibiLook {
  const d = SPECIES_HAIR[a.species];
  return {
    species: a.species,
    fur: a.fur ?? d.hair,
    accent: a.accent ?? "#fff3e4",
    pattern: a.pattern ?? "solid",
    ears: a.ears ?? "default",
    eyes: a.eyes ?? "round",
    tuft: a.tuft ?? "none",
    eyeColor: a.eyeColor ?? d.eye,
    mouth: a.mouth ?? "grin",
    cheeks: a.cheeks ?? "blush",
    cheekColor: a.cheekColor ?? d.cheek,
    nose: a.nose ?? "default",
    noseColor: a.noseColor ?? "#e8887a",
    tail: a.tail ?? "default",
    body: a.body ?? "default",
    head: a.head ?? "default",
    morphs: a.morphs ?? {},
    hair: extra.hair ?? "bob",
    skin: extra.skin ?? DEFAULT_SKIN,
    outfitColor: extra.outfitColor ?? d.outfit,
  };
}

export const GROUND = 440;
/**
 * The head is drawn in its own "head space" (face centre about (200, 200), chin at (200, 300)) and placed on
 * the body scaled down, so the figure is about 2.3 heads tall: big head, slender child body.
 */
const HEAD_K = 0.74;
const CHIN = 254;
const FACE =
  "M200 78C284 78 318 138 318 198C318 244 298 276 254 290C234 297 216 300 200 300C184 300 166 297 146 290C102 276 82 244 82 198C82 138 116 78 200 78Z";
const HEAD_SHAPE = { default: [1, 1], round: [0.97, 1.03], bean: [1.07, 0.95] } as const;
const BODY_WIDTH = { default: 1, round: 1.16, slim: 0.86 } as const;
const EYES: [number, number][] = [[150, 214], [250, 214]];
/** Resting arm angles (degrees): open, a little away from the body. */
export const ARM_REST = 24;

function headScale(look: ChibiLook): [number, number] {
  const hs = HEAD_SHAPE[look.head];
  return [hs[0] * (1 + 0.14 * clamp1(look.morphs.head_width)) * HEAD_K, hs[1] * HEAD_K];
}

/** The transform that places head space on the body. */
export function headTransform(look: ChibiLook): string {
  const [sx, sy] = headScale(look);
  const up = chibiJoints(look).up;
  return `translate(0 ${n(CHIN + up - 300)}) translate(200 300) scale(${n(sx)} ${n(sy)}) translate(-200 -300)`;
}

/** A head-space point in drawing space. */
export function headPoint(look: ChibiLook, p: readonly number[]): [number, number] {
  const [sx, sy] = headScale(look);
  const up = chibiJoints(look).up;
  return [200 + (p[0] - 200) * sx, CHIN + up + (p[1] - 300) * sy];
}

/**
 * Joint positions (drawing units; the view box is 0 -40 400 500, ground at y = 440). Ears, ahoge and hair
 * locks are head-space points (they live inside the head's transform); use headPoint for drawing space.
 */
export function chibiJoints(look: ChibiLook) {
  const up = -14 * clamp1(look.morphs.body_height); // a taller body lifts everything above the legs
  const bw = BODY_WIDTH[look.body];
  const ear = earBase(look);
  return {
    up,
    bw,
    headTop: CHIN - 250 * HEAD_K + up,
    neck: [200, 252 + up] as const,
    hipL: [191, 348 + up] as const,
    hipR: [209, 348 + up] as const,
    shoulderL: [200 - 23 * bw, 268 + up] as const,
    shoulderR: [200 + 23 * bw, 268 + up] as const,
    tail: [212, 334 + up] as const,
    /** Where the cape hangs from (it flares and sways about this point). */
    cape: [200, 262 + up] as const,
    /** Bat wing roots on the back (they flap about these points). */
    wingL: [184, 300 + up] as const,
    wingR: [216, 300 + up] as const,
    earL: [ear[0], ear[1]] as const,
    earR: [400 - ear[0], ear[1]] as const,
    ahoge: [204, 58] as const,
    lockL: lockTie(look),
    lockR: [400 - lockTie(look)[0], lockTie(look)[1]] as const,
    emote: [298, 72 + up] as const,
  };
}

function earStyle(look: ChibiLook): string {
  if (look.ears !== "default") return look.ears;
  return { cat: "pointy", bunny: "long", bear: "round", dog: "floppy" }[look.species] ?? "pointy";
}
function earBase(look: ChibiLook): [number, number] {
  const s = earStyle(look);
  if (s === "lop" || s === "floppy") return [92, 128];
  if (s === "long") return [150, 82];
  return [134, 94];
}
function lockTie(look: ChibiLook): [number, number] {
  return look.hair === "ponytail" ? [104, 104] : [94, 124];
}

/** Spiky anime bangs: the scalp arc, then strands from right to left alternating valley and tip. */
function strands(points: [number, number][]): string {
  let d = "M80 206C72 118 124 56 200 54C276 56 328 118 320 206";
  let prev: [number, number] = [320, 206];
  for (const pt of points) {
    const mx = (prev[0] + pt[0]) / 2 + (pt[0] < 200 ? -4 : 4);
    const my = (prev[1] + pt[1]) / 2;
    d += `Q${n(mx)} ${n(my)} ${pt[0]} ${pt[1]}`;
    prev = pt;
  }
  return `${d}Q82 190 80 206Z`;
}
const SWEPT: [number, number][] = [
  [304, 146], [290, 198], [276, 128], [258, 180], [242, 122], [222, 172], [206, 116], [190, 180],
  [170, 120], [150, 170], [134, 126], [114, 194], [100, 146],
];
const BLUNT: [number, number][] = [
  [306, 154], [296, 188], [284, 160], [262, 174], [246, 160], [224, 172], [206, 160], [186, 172],
  [168, 160], [148, 174], [132, 160], [110, 190], [96, 156],
];
const VALLEYS = (pts: [number, number][]) => pts.filter((_, i) => i % 2 === 0);

/** Back hair: down the sides to `len` (head space), ending in pointed strands. */
function backHair(len: number, flare: number): string {
  const r = 342 + flare;
  const tips = [
    [r - 10, len], [r - 26, len - 22], [r - 36, len + 4], [r - 56, len - 20], [r - 66, len - 2],
  ];
  const right = tips.map(([x, y]) => `L${n(x)} ${n(y)}`).join("");
  const left = [...tips].reverse().map(([x, y]) => `L${n(400 - x)} ${n(y)}`).join("");
  return `M200 48C304 48 346 124 344 212C344 ${n(len * 0.55 + 120)} ${r + 4} ${n(len - 60)} ${r - 10} ${len}${right}L${n(r - 80)} ${n(len - 40)}L${n(480 - r)} ${n(len - 40)}${left}C${n(400 - r - 4)} ${n(len - 60)} 56 ${n(len * 0.55 + 120)} 56 212C54 124 96 48 200 48Z`;
}
const BACK_LEN: Record<HairStyle, [number, number]> = {
  bob: [316, 0],
  long: [520, 14],
  short: [268, -10],
  twintails: [292, -4],
  ponytail: [276, -8],
  buns: [284, -6],
};

export function chibiPieces(look: ChibiLook, p: string, outfit: readonly string[] = [], face: Face = {}) {
  const h = look.fur;
  const hd = shade(h, -0.22);
  const hl = shade(h, 0.55);
  const hol = line(h);
  const sk = look.skin;
  const skd = mix(sk, "#d0566e", 0.26);
  const sol = line(mix(sk, "#c0566a", 0.3));
  const wear = new Set(outfit);
  const out: Piece[] = [];
  const add = (id: string, bone: ChibiBone, svg: string | undefined) => {
    if (svg) out.push({ id, bone, svg });
  };
  const J = chibiJoints(look);
  const S = (c: string, w = 3) => `stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
  const bowC = lightness(look.accent) > 0.8 ? "#ff6f91" : look.accent;
  const bangPts = look.tuft === "fringe" ? BLUNT : SWEPT;
  const BANGS = strands(bangPts);
  const defs = `<defs>
<linearGradient id="${p}hair" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(h, -0.08)}"/><stop offset=".45" stop-color="${h}"/><stop offset="1" stop-color="${shade(h, 0.16)}"/></linearGradient>
<linearGradient id="${p}back" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(h, -0.16)}"/><stop offset="1" stop-color="${shade(h, -0.3)}"/></linearGradient>
<linearGradient id="${p}iris" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${mix(look.eyeColor, "#12060f", 0.62)}"/><stop offset=".5" stop-color="${look.eyeColor}"/><stop offset="1" stop-color="${mix(look.eyeColor, "#fff6c8", 0.62)}"/></linearGradient>
<radialGradient id="${p}blush"><stop offset="0" stop-color="${look.cheekColor}" stop-opacity=".85"/><stop offset="1" stop-color="${look.cheekColor}" stop-opacity="0"/></radialGradient>
<clipPath id="${p}face"><path d="${FACE}"/></clipPath><clipPath id="${p}bangs"><path d="${BANGS}"/></clipPath></defs>`;
  const H = `fill="url(#${p}hair)"`;

  // ---- back hair, locks and buns (behind everything) -----------------------------------------------
  const [len, hairFlare] = BACK_LEN[look.hair];
  const bun = (x: number) =>
    `<circle cx="${x}" cy="84" r="36" ${H} ${S(hol)}/><path d="M${x - 22} 78Q${x - 4} 56 ${x + 18} 72M${x - 18} 96Q${x + 4} 104 ${x + 22} 88" fill="none" stroke="${hd}" stroke-width="3"/><path d="M${x - 14} 66Q${x} 58 ${x + 12} 64" fill="none" stroke="${hl}" stroke-width="5" stroke-linecap="round" opacity=".8"/>`;
  add("hairBack", "hairBack", `${look.hair === "buns" ? bun(116) + bun(284) : ""}<path d="${backHair(len, hairFlare)}" fill="url(#${p}back)" ${S(hol)}/>`);

  // ---- wardrobe: what is worn from the drawn wardrobe (chibiWardrobe.ts) ---------------------------
  const worn = <T>(table: Record<string, T>): T | null => {
    for (const sku of outfit) if (Object.hasOwn(table, sku)) return table[sku];
    return null;
  };
  const dressStyle = worn(DRESS_STYLES);
  const capeS = worn(CAPES);
  const headW = worn(HEADWEAR);
  const witchHat = wear.has("hat_witch");
  const pumpkin = wear.has("hat_pumpkin");
  const anyHead = witchHat || pumpkin || wear.has("hat_straw") || !!headW;
  const cape = !!capeS;
  // The hood goes up only when nothing else is on the head.
  const hoodUp = !!capeS?.hood && !anyHead;
  const CAPE = capeS?.outer ?? "#5b74c4";
  const capeD = shade(CAPE, -0.2);
  const capeL = line(CAPE);
  const LINING = capeS?.lining ?? "#ffd6e4";
  // Hood up: the back of the hood sits behind the head (over the back hair); its rim frames the face later.
  if (hoodUp)
    add(
      "hood",
      "hairBack",
      `<path d="M200 6C298 6 344 96 342 196C340 262 318 318 284 346L116 346C82 318 60 262 58 196C56 96 102 6 200 6Z" fill="${CAPE}" ${S(capeL)}/><path d="M200 30C282 30 318 110 316 200C314 258 296 300 270 326L130 326C104 300 86 258 84 200C82 110 118 30 200 30Z" fill="${shade(LINING, -0.12)}"/>`,
    );

  const LOCK = "M98 114C40 146 20 250 34 350C44 420 38 480 24 536L40 518L48 540L60 514C80 452 86 392 78 324C70 250 84 176 118 132Z";
  const lockShade = `<path d="M84 160C60 230 58 320 66 400C70 440 64 490 54 520" fill="none" stroke="${hd}" stroke-width="7" stroke-linecap="round" opacity=".55"/><path d="M92 150C78 200 76 250 80 290" fill="none" stroke="${hl}" stroke-width="5" stroke-linecap="round" opacity=".7"/>`;
  const tie = (x: number, y: number) =>
    `<g transform="translate(${x} ${y})"><path d="M0 0L-20 -12Q-26 0 -20 12ZM0 0L20 -12Q26 0 20 12Z" fill="${bowC}" ${S(line(bowC), 2.5)}/><circle r="6" fill="${shade(bowC, -0.1)}" ${S(line(bowC), 2.5)}/></g>`;
  if (look.hair === "twintails") {
    add("lockL", "lockL", `<path d="${LOCK}" ${H} ${S(hol)}/>${lockShade}${tie(96, 122)}`);
    add("lockR", "lockR", mirrorX(`<path d="${LOCK}" ${H} ${S(hol)}/>${lockShade}${tie(96, 122)}`));
  } else if (look.hair === "ponytail") {
    add(
      "lockR",
      "lockR",
      mirrorX(`<path d="M106 98C44 112 24 214 40 310C50 370 46 420 34 470L50 454L58 478L70 452C86 400 88 340 80 290C72 224 92 150 128 116Z" ${H} ${S(hol)}/>${lockShade}${tie(104, 104)}`),
    );
  }

  // ---- head: neck, face skin with painted shadows ---------------------------------------------------
  const foreheadShadow = `<g clip-path="url(#${p}face)"><path d="${BANGS}" transform="translate(3 12)" fill="${skd}" opacity=".55"/></g>`;
  const neck = `<path d="M188 270H212V330Q200 336 188 330Z" fill="${sk}" ${S(sol)}/><path d="M188 282Q200 304 212 282V300Q200 312 188 300Z" fill="${skd}" opacity=".7"/>`;
  add("head", "head", `${neck}<path d="${FACE}" fill="${sk}" ${S(sol)}/>${foreheadShadow}`);

  // ---- face -----------------------------------------------------------------------------------------
  add("face", "face", drawFace(look, p, face.expression ?? "neutral", !!face.blink, !!face.talk, !!face.wink, face.look ?? 0));

  // ---- animal ears ----------------------------------------------------------------------------------
  const style = earStyle(look);
  const inner = look.pattern === "socks" ? "#ffffff" : mix(look.cheekColor, "#ffffff", 0.25);
  const tip = look.pattern === "socks" ? "#ffffff" : null;
  const stripe = look.pattern === "stripes" ? hd : null;
  const fluff = `<path d="M118 96l8 -20M128 98l5 -22M138 98l2 -16" stroke="#ffffff" stroke-width="3" stroke-linecap="round" opacity=".9"/>`;
  const EAR: Record<string, string> = {
    pointy: `<path d="M98 120Q94 52 112 12Q150 32 180 86Z" ${H} ${S(hol)}/><path d="M110 104Q110 60 118 36Q144 56 162 88Z" fill="${inner}"/>${fluff}${tip ? `<path d="M106 40Q110 22 112 12Q124 20 134 28Q118 30 106 40Z" fill="${tip}"/>` : ""}${stripe ? `<path d="M100 80L120 72M98 96L114 92" stroke="${stripe}" stroke-width="6" stroke-linecap="round"/>` : ""}`,
    perk: `<path d="M98 122Q92 56 114 22Q156 42 182 90Z" ${H} ${S(hol)}/><path d="M112 106Q110 64 120 44Q148 62 164 92Z" fill="${shade(h, 0.4)}"/>${fluff}`,
    fold: `<path d="M98 118Q100 74 118 58Q156 64 180 92Z" ${H} ${S(hol)}/><path d="M118 58Q130 86 156 88Q156 68 118 58Z" fill="${hd}" ${S(hol, 2.5)}/>`,
    long: `<g transform="rotate(-10 150 82)"><path d="M150 84C122 84 116 20 124 -40C130 -90 170 -90 176 -40C184 20 178 84 150 84Z" ${H} ${S(hol)}/><path d="M150 70C136 70 134 20 138 -30C142 -64 158 -64 162 -30C166 20 164 70 150 70Z" fill="${inner}"/>${tip ? `<path d="M126 -50C134 -86 166 -86 174 -50Q150 -60 126 -50Z" fill="${tip}"/>` : ""}</g>`,
    lop: `<g transform="rotate(16 92 128)"><path d="M92 120C64 120 58 190 66 236C72 268 104 270 110 236C118 190 118 120 92 120Z" ${H} ${S(hol)}/><path d="M92 142C78 142 76 196 80 226C84 246 98 246 100 226C104 196 104 142 92 142Z" fill="${inner}" opacity=".85"/></g>`,
    floppy: `<path d="M100 118C62 116 44 186 56 236C64 270 92 254 104 214C114 178 118 122 100 118Z" fill="${hd}" ${S(hol)}/><path d="M92 136C72 150 64 196 70 226" fill="none" stroke="${shade(h, -0.35)}" stroke-width="3" opacity=".6"/>`,
    round: `<circle cx="126" cy="82" r="32" ${H} ${S(hol)}/><circle cx="128" cy="86" r="17" fill="${inner}"/>`,
    small: `<circle cx="134" cy="88" r="22" ${H} ${S(hol)}/><circle cx="135" cy="90" r="11" fill="${inner}"/>`,
  };
  const earSvg = EAR[style] ?? EAR.pointy;
  add("earL", "earL", earSvg);
  add("earR", "earR", mirrorX(earSvg));

  // ---- front hair: bangs with cel shading and a shine ring, face-framing side locks ----------------
  const hat = wear.has("hat_straw") || witchHat || pumpkin || hoodUp || headW?.kind === "hat";
  const sideLen = look.hair === "short" ? 270 : look.hair === "bob" ? 318 : 336;
  const side = `<path d="M90 138C70 196 66 262 82 ${sideLen}L90 ${sideLen - 16}L98 ${sideLen + 4}C104 ${sideLen - 50} 110 230 122 176Z" ${H} ${S(hol)}/><path d="M92 170C84 220 84 262 90 ${sideLen - 30}" fill="none" stroke="${hd}" stroke-width="4" opacity=".55"/>`;
  const cuts = VALLEYS(bangPts)
    .map(([x, y]) => `<path d="M${x - 5} ${y - 2}L${x + 5} ${y - 2}L${x + (x < 200 ? -3 : 3)} ${y + 34}Z" fill="${hd}" opacity=".7"/>`)
    .join("");
  const parting = VALLEYS(bangPts)
    .map(([x, y]) => `<path d="M${x} ${y}Q${n(x + (200 - x) * 0.25)} ${y - 30} ${n(x + (200 - x) * 0.45)} ${y - 56}" fill="none" stroke="${hol}" stroke-width="2" opacity=".45"/>`)
    .join("");
  const ring = Array.from({ length: 15 }, (_, i) => {
    const x = 118 + i * 12;
    const y = 104 + ((x - 200) / 82) ** 2 * 18;
    return `<path d="M${x - 2} ${n(y - 7)}L${x + 2} ${n(y + 9)}" stroke="${hl}" stroke-width="${i % 3 ? 4 : 6}" stroke-linecap="round"/>`;
  }).join("") + `<path d="M112 108Q200 82 288 108L286 116Q200 92 114 116Z" fill="${hl}" opacity=".45"/>`;
  const streak =
    look.pattern === "eye_patch" ? `<path d="M232 60C256 70 274 96 278 132L262 128C258 104 246 84 228 72Z" fill="${shade(h, 0.6)}" opacity=".9"/>` : "";
  const bangs: Piece = {
    id: "hairFront",
    bone: "hairFront",
    svg: `${both(side)}<path d="${BANGS}" ${H} ${S(hol)}/><g clip-path="url(#${p}bangs)">${cuts}<path d="M80 60H320V96Q200 76 80 96Z" fill="${hd}" opacity=".35"/>${ring}${streak}</g>${parting}`,
  };
  const hangingEars = style === "lop" || style === "floppy";
  if (hangingEars) out.splice(out.length - 2, 0, bangs);
  else out.push(bangs);

  // Ahoge or spikes.
  if (!hat && (look.tuft === "curl" || look.tuft === "spiky")) {
    const AH = "M204 60C196 30 212 8 234 12C252 16 248 40 230 38";
    add(
      "ahoge",
      "ahoge",
      look.tuft === "curl"
        ? `<path d="${AH}" fill="none" stroke="${hol}" stroke-width="12" stroke-linecap="round"/><path d="${AH}" fill="none" stroke="${h}" stroke-width="6.5" stroke-linecap="round"/>`
        : `<path d="M172 66L182 26L196 58L206 16L218 58L234 30L236 68Z" ${H} ${S(hol)}/>`,
    );
  }
  if (hoodUp) {
    // The hood's rim over the crown, soft and fluffy at the edge, with a slit where each ear comes through.
    const [ex, ey] = J.earL;
    const slit = (x: number) => `<ellipse cx="${x}" cy="${n(Math.max(ey + 8, 40))}" rx="20" ry="9" fill="${capeD}" ${S(capeL, 2.5)}/>`;
    add(
      "hat",
      "hairFront",
      `<path d="M64 206C58 96 118 18 200 16C282 18 342 96 336 206L312 200C310 112 266 60 200 58C134 60 90 112 88 200Z" fill="${CAPE}" ${S(capeL)}/><path d="M90 200C92 114 136 64 200 62C264 64 308 114 310 200" fill="none" stroke="${line("#fff4e6")}" stroke-width="15" stroke-linecap="round"/><path d="M90 200C92 114 136 64 200 62C264 64 308 114 310 200" fill="none" stroke="#fff4e6" stroke-width="11" stroke-linecap="round"/><path d="M92 196C94 116 138 68 200 66C262 68 306 116 308 196" fill="none" stroke="#f1dcc6" stroke-width="3" stroke-dasharray="2 7" stroke-linecap="round"/><path d="M120 50Q200 14 280 50" fill="none" stroke="${shade(CAPE, 0.35)}" stroke-width="6" stroke-linecap="round" opacity=".7"/>${hangingEars ? "" : slit(ex) + slit(400 - ex)}`,
    );
  } else if (witchHat) {
    // A floppy pointed hat: the tip droops to one side and a little star charm hangs from it.
    const W = "#5a3c9e";
    const wl = line(W);
    add(
      "hat",
      "hairFront",
      `<g transform="rotate(-6 200 96)"><path d="M136 98C150 44 176 4 204 -36C222 -62 256 -70 278 -50C290 -40 298 -26 302 -8L292 -6C284 -24 270 -32 256 -30C244 0 252 52 266 98Z" fill="${W}" ${S(wl)}/><path d="M214 -30C232 -52 258 -54 274 -40" fill="none" stroke="${shade(W, 0.4)}" stroke-width="5" stroke-linecap="round" opacity=".8"/><path d="M160 60Q170 20 194 -14" fill="none" stroke="${shade(W, 0.3)}" stroke-width="6" stroke-linecap="round" opacity=".6"/><path d="M140 78Q200 64 262 78L266 96Q200 82 136 96Z" fill="#ff9f43" ${S(line("#ff9f43"), 2.5)}/><path d="M232 76l3 7 7 .5-5.5 4.5 2 7-6.5-4-6.5 4 2-7-5.5-4.5 7-.5z" fill="#ffd84d" ${S("#c9932a", 1.8)}/><ellipse cx="200" cy="100" rx="136" ry="24" fill="${W}" ${S(wl)}/><path d="M74 104Q200 124 326 104" fill="none" stroke="${shade(W, -0.25)}" stroke-width="3"/><path d="M110 92Q200 80 290 92" fill="none" stroke="${shade(W, 0.35)}" stroke-width="4" stroke-linecap="round" opacity=".6"/><path d="M298 -8V14" stroke="#c9932a" stroke-width="2"/><path d="M298 12l4.5 9 10 1.2-7.4 6.8 2 9.8-9.1-5-9.1 5 2-9.8-7.4-6.8 10-1.2z" fill="#ffd84d" ${S("#c9932a", 2)}/></g>`,
    );
  } else if (pumpkin) {
    // A round pumpkin hat sitting a little askew: three lobes, a curly stem with a leaf, a tiny smile.
    const O = "#ff9b3d";
    const od = "#e8721c";
    const ol = line(O);
    const lobe = (cx: number, rx: number, fill: string) => `<ellipse cx="${cx}" cy="58" rx="${rx}" ry="50" fill="${fill}" ${S(ol)}/>`;
    add(
      "hat",
      "hairFront",
      `<g transform="rotate(-8 200 96)">${lobe(146, 56, od)}${lobe(254, 56, od)}${lobe(200, 60, O)}<path d="M120 40Q132 26 148 22" fill="none" stroke="#ffc98a" stroke-width="6" stroke-linecap="round" opacity=".8"/><path d="M176 30Q188 20 202 18" fill="none" stroke="#ffd9a8" stroke-width="7" stroke-linecap="round"/><path d="M150 100Q200 114 250 100L248 110Q200 122 152 110Z" fill="#6b3fa0" ${S(line("#6b3fa0"), 2.5)}/><path d="M184 66q6 -7 12 0M204 66q6 -7 12 0" fill="none" stroke="#7a3410" stroke-width="3.5" stroke-linecap="round"/><path d="M190 78q10 9 20 0" fill="none" stroke="#7a3410" stroke-width="3.5" stroke-linecap="round"/><ellipse cx="180" cy="76" rx="7" ry="4" fill="#ff6f6f" opacity=".5"/><ellipse cx="222" cy="76" rx="7" ry="4" fill="#ff6f6f" opacity=".5"/><path d="M196 12Q194 -6 206 -16" fill="none" stroke="#5a7a2a" stroke-width="10" stroke-linecap="round"/><path d="M206 -6Q232 -24 246 -4Q226 4 206 -6Z" fill="#7cc35a" ${S(line("#7cc35a"), 2.5)}/><path d="M210 -6Q226 -10 240 -6" fill="none" stroke="#5a9a3a" stroke-width="2"/><path d="M190 -2q-14 -4 -12 -16q4 -8 10 -2" fill="none" stroke="#5a9a3a" stroke-width="3" stroke-linecap="round"/></g>`,
    );
  } else if (headW?.kind === "hat") {
    add("hat", "hairFront", headW.draw(p));
  } else if (wear.has("hat_straw")) {
    add(
      "hat",
      "hairFront",
      `<g transform="rotate(-7 200 92)"><path d="M130 98Q132 40 200 38Q268 40 270 98Z" fill="#f4d27a" ${S("#9a7430")}/><path d="M134 76Q200 66 266 76L268 92Q200 82 132 92Z" fill="${bowC}"/><ellipse cx="200" cy="100" rx="132" ry="26" fill="#f4d27a" ${S("#9a7430")}/><path d="M88 104Q200 122 312 104" fill="none" stroke="#d9b24f" stroke-width="3"/><path d="M156 50Q200 42 244 50" fill="none" stroke="#fff3c4" stroke-width="5" stroke-linecap="round" opacity=".8"/>${tie(262, 84)}</g>`,
    );
  }
  if (hat) {
    // Ears poke out in front of the hat (or through the hood).
    const hatPiece = out.pop()!;
    const ears = out.filter((x) => x.bone === "earL" || x.bone === "earR");
    for (const e of ears) out.splice(out.indexOf(e), 1);
    out.push(hatPiece, ...ears);
  }
  if (wear.has("glasses_round"))
    add(
      "glasses",
      "hairFront",
      `<g fill="#ffffff" fill-opacity=".14" stroke="#e0405c" stroke-width="5">${EYES.map(([x, y]) => `<circle cx="${x}" cy="${y + 4}" r="40"/>`).join("")}</g><path d="M190 212Q200 204 210 212" fill="none" stroke="#e0405c" stroke-width="5" stroke-linecap="round"/><path d="M126 196Q136 186 148 186" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round" opacity=".8"/>`,
    );

  // Headbands (halo, horns, crowns) sit on the hair; face items go over hair and ears, eyes left clear.
  if (headW?.kind === "band") add("headband", "hairFront", headW.draw(p));
  const faceW = worn(FACEWEAR);
  if (faceW) add("faceItem", "hairFront", faceW(p));

  // ---- body: legs, dress or tops and bottoms, arms ------------------------------------------------
  const bw = J.bw;
  const sx = (x: number) => n(200 + (x - 200) * bw);
  const u = (y: number) => n(y + J.up);
  // One top at a time: a wardrobe dress or robe wins over a hoodie or tee worn with it.
  const st = dressStyle;
  const hoodie = !st && wear.has("hoodie_mint");
  const tee = !st && wear.has("tee_white");
  const dress = !!st || (!hoodie && !tee);
  const robe = st?.silhouette === "robe";
  const aodai = st?.silhouette === "aodai";
  const top = st ? st.top : hoodie ? "#7fe3c6" : tee ? "#fbfaf7" : look.outfitColor;
  const topD = shade(top, -0.16);
  const tol = line(top);
  const skirtC = st ? st.skirt : wear.has("skirt_pleated") ? "#e5486f" : look.outfitColor;
  // Wardrobe dresses bring their own petticoat, bow and ribbon colours; the basic dress keeps white lace and the accent bow.
  const lace = st?.lace ?? "#ffffff";
  const laceL = line(st ? shade(st.lace, -0.14) : "#f2d6de");
  const bowD = st?.bow ?? bowC;
  const ribbonC = st?.ribbon ?? bowD;
  const shoe = wear.has("sneakers_canvas") ? "#ffffff" : mix(look.outfitColor, "#3a1424", 0.62);
  const shoeSku = outfit.find((s) => Object.hasOwn(SHOES, s));
  const scarf = worn(NECKWEAR);

  const legSvg = (x: number, s: number) => {
    const y0 = u(336);
    const legLen = 428 - (336 + J.up);
    let sock = `<path d="M${x - 7} 398H${x + 7}V428H${x - 7}Z" fill="#ffffff" ${S(sol, 2)}/><path d="M${x - 8} 398Q${x - 4} 393 ${x} 398Q${x + 4} 393 ${x + 8} 398" fill="#ffffff" ${S(sol, 2)}/>`;
    if (look.pattern === "stripes") {
      const bands = Array.from({ length: Math.floor((428 - 362) / 9) }, (_, i) => `<rect x="${x - 7}" y="${362 + i * 9}" width="14" height="4.5" fill="${shade(h, -0.1)}"/>`).join("");
      sock = `<rect x="${x - 7}" y="360" width="14" height="68" fill="#fff6ea" ${S(sol, 2)}/>${bands}`;
    } else if (look.pattern === "socks") sock = `<rect x="${x - 7}" y="364" width="14" height="64" rx="3" fill="#ffffff" ${S(sol, 2)}/>`;
    // Geta are worn barefoot; áo dài trousers cover the socks.
    if (shoeSku === "shoes_geta" || st?.pants) sock = "";
    const pants = st?.pants
      ? `<path d="M${x - 10} ${y0}H${x + 10}L${x + 13} 428H${x - 13}Z" fill="${st.pants}" ${S(line(st.pants), 2)}/><path d="M${x + s * 4} ${u(352)}L${x + s * 6} 424" stroke="${shade(st.pants, -0.08)}" stroke-width="2"/>`
      : "";
    const shoeShape = "M-10 426Q-12 442 3 442Q18 442 14 430Q3 421 -10 426Z";
    const shoes = shoeSku
      ? SHOES[shoeSku](x, s, sk)
      : wear.has("sneakers_canvas")
        ? `<g transform="translate(${x} 0) scale(${s} 1)"><path d="${shoeShape}" fill="#ffffff" ${S("#b23a52", 2.5)}/><path d="M-11 437H15" stroke="#ff4d6d" stroke-width="4"/></g>`
        : `<g transform="translate(${x} 0) scale(${s} 1)"><path d="${shoeShape}" fill="${shoe}" ${S(line(shoe), 2.5)}/><path d="M-7 428H8" stroke="${line(shoe)}" stroke-width="2.5"/><ellipse cx="7" cy="433" rx="4" ry="2" fill="#ffffff" opacity=".55"/></g>`;
    return `<rect x="${x - 6.5}" y="${y0}" width="13" height="${n(legLen + 2)}" rx="6" fill="${sk}" ${S(sol, 2)}/>${sock}${pants}${shoes}`;
  };
  add("legL", "legL", legSvg(191, -1));
  add("legR", "legR", legSvg(209, 1));

  // Motifs scattered over a skirt or a robe (drawing space before the body-width squeeze).
  const scatter = (pts: number[][]) =>
    st?.motif ? pts.map(([x, y, r]) => motif(st.motif!, st.motifColor ?? "#ffffff", sx(x), u(y), r)).join("") : "";

  let bodySvg = "";
  // Hood down (a hat is on): it folds behind the neck. A royal cape has a fluffy collar instead.
  if (cape && !hoodUp && !capeS?.ermine)
    bodySvg += `<path d="M160 ${u(256)}Q200 ${u(234)} 240 ${u(256)}L232 ${u(280)}Q200 ${u(266)} 168 ${u(280)}Z" fill="${CAPE}" ${S(capeL)}/><path d="M174 ${u(262)}Q200 ${u(250)} 226 ${u(262)}" fill="none" stroke="${LINING}" stroke-width="5" stroke-linecap="round"/>`;
  if (hoodie) bodySvg += `<path d="M168 ${u(258)}Q200 ${u(240)} 232 ${u(258)}L226 ${u(276)}Q200 ${u(266)} 174 ${u(276)}Z" fill="${topD}" ${S(tol)}/>`;
  // Bottoms (or a whole robe).
  const flare = look.body === "round" ? 8 : 0;
  if (robe && st) {
    // Yukata: a straight robe to the ankles, the left side over the right, a wide obi with a bow.
    const hemY = u(412);
    bodySvg += `<path d="M${sx(176)} ${u(262)}Q200 ${u(256)} ${sx(224)} ${u(262)}L${sx(238 + flare)} ${hemY}Q200 ${u(418)} ${sx(162 - flare)} ${hemY}Z" fill="${top}" ${S(tol)}/>`;
    bodySvg += `<path d="M${sx(224)} ${u(264)}L${sx(238 + flare)} ${hemY}L${sx(222)} ${u(414)}L${sx(214)} ${u(300)}Z" fill="${topD}" opacity=".5"/>`;
    bodySvg += scatter([[180, 282, 1], [218, 352, 1.1], [176, 372, 0.9], [212, 396, 0.8], [190, 340, 0.7]]);
    // The front edge of the top (left) panel and the hem band.
    bodySvg += `<path d="M${sx(186)} ${u(322)}L${sx(178)} ${u(414)}" stroke="${tol}" stroke-width="2.5" fill="none"/><path d="M${sx(164 - flare)} ${u(404)}Q200 ${u(410)} ${sx(236 + flare)} ${u(404)}" fill="none" stroke="${shade(top, -0.25)}" stroke-width="5" opacity=".6"/>`;
    // Collar: the right side first, the left side crossing over it.
    const band = (x0: number, x1: number, y1: number) =>
      `<path d="M${sx(x0)} ${u(260)}L${sx(x1)} ${u(y1)}" stroke="${tol}" stroke-width="11" stroke-linecap="round"/><path d="M${sx(x0)} ${u(260)}L${sx(x1)} ${u(y1)}" stroke="${st.collarColor}" stroke-width="7" stroke-linecap="round"/>`;
    bodySvg += band(184, 208, 302) + band(216, 188, 306);
    const obi = st.obi ?? bowD;
    bodySvg += `<rect x="${sx(170)}" y="${u(302)}" width="${n(60 * bw)}" height="22" rx="4" fill="${obi}" ${S(line(obi), 2.5)}/><path d="M${sx(172)} ${u(312)}H${sx(228)}" stroke="#ffe08a" stroke-width="2.5"/>`;
    bodySvg += `<g transform="translate(${sx(222)} ${u(312)})"><path d="M0 0L16 -12Q24 0 16 12ZM0 0L-14 -10Q-20 0 -14 10Z" fill="${obi}" ${S(line(obi), 2)}/><path d="M2 4L10 26L4 24ZM-2 4L-6 24L-1 22Z" fill="${obi}" ${S(line(obi), 1.5)}/><ellipse rx="5" ry="6" fill="${shade(obi, -0.12)}" ${S(line(obi), 2)}/></g>`;
  } else if (aodai && st) {
    // Áo dài: a fitted top with a mandarin collar, long front and back panels over white trousers, slits at the hips.
    bodySvg += `<path d="M${sx(180)} ${u(326)}Q200 ${u(330)} ${sx(220)} ${u(326)}L${sx(216)} ${u(418)}Q200 ${u(424)} ${sx(184)} ${u(418)}Z" fill="${top}" ${S(tol)}/>`;
    bodySvg += `<path d="M${sx(212)} ${u(330)}L${sx(216)} ${u(418)}L${sx(206)} ${u(420)}Z" fill="${topD}" opacity=".5"/>`;
    bodySvg += scatter([[196, 356, 0.8], [206, 390, 0.9], [194, 406, 0.6]]);
    bodySvg += `<path d="M${sx(178)} ${u(262)}Q200 ${u(256)} ${sx(222)} ${u(262)}L${sx(226)} ${u(312)}Q${sx(222)} ${u(326)} ${sx(220)} ${u(330)}Q200 ${u(334)} ${sx(180)} ${u(330)}Q${sx(178)} ${u(326)} ${sx(174)} ${u(312)}Z" fill="${top}" ${S(tol)}/>`;
    bodySvg += `<path d="M${sx(220)} ${u(264)}L${sx(225)} ${u(312)}L${sx(212)} ${u(318)}Z" fill="${topD}" opacity=".6"/>`;
    bodySvg += scatter([[186, 290, 0.7], [214, 304, 0.8]]);
    // The closure runs from the collar to under the right arm, with small buttons.
    bodySvg += `<path d="M200 ${u(266)}Q${sx(212)} ${u(268)} ${sx(222)} ${u(282)}" fill="none" stroke="${shade(top, -0.3)}" stroke-width="2.5"/><circle cx="${sx(208)}" cy="${u(268)}" r="2.4" fill="${st.button}"/><circle cx="${sx(217)}" cy="${u(275)}" r="2.4" fill="${st.button}"/>`;
  } else if (dress && (st || !wear.has("skirt_pleated"))) {
    const hem = u(376);
    const hemKind = st?.hem ?? "lace";
    if (hemKind !== "stripe") {
      bodySvg += `<path d="M${sx(136 - flare)} ${hem}Q200 ${u(388)} ${sx(264 + flare)} ${hem}L${sx(268 + flare)} ${u(382)}Q200 ${u(396)} ${sx(132 - flare)} ${u(382)}Z" fill="${lace}" ${S(laceL)}/>`;
      bodySvg += `<path d="M${sx(134 - flare)} ${u(382)}` + Array.from({ length: 12 }, () => `q5.5 7 11 0`).join("") + `" fill="${lace}" ${S(laceL, 2)}/>`;
    }
    bodySvg += `<path d="M${sx(174)} ${u(318)}Q200 ${u(312)} ${sx(226)} ${u(318)}C${sx(244)} ${u(336)} ${sx(258 + flare)} ${u(356)} ${sx(266 + flare)} ${hem}Q200 ${u(388)} ${sx(134 - flare)} ${hem}C${sx(142 - flare)} ${u(356)} ${sx(156)} ${u(336)} ${sx(174)} ${u(318)}Z" fill="${skirtC}" ${S(line(skirtC))}/>`;
    bodySvg += `<path d="M${sx(188)} ${u(326)}Q${sx(180)} ${u(352)} ${sx(168)} ${u(380)}M${sx(212)} ${u(326)}Q${sx(220)} ${u(352)} ${sx(232)} ${u(380)}M200 ${u(328)}V${u(384)}" fill="none" stroke="${shade(skirtC, -0.2)}" stroke-width="2.5" opacity=".7"/>`;
    bodySvg += `<path d="M${sx(226)} ${u(320)}C${sx(244)} ${u(338)} ${sx(258 + flare)} ${u(358)} ${sx(266 + flare)} ${hem}Q${sx(250)} ${u(382)} ${sx(236)} ${u(384)}C${sx(234)} ${u(356)} ${sx(228)} ${u(336)} ${sx(218)} ${u(322)}Z" fill="${shade(skirtC, -0.25)}" opacity=".35"/>`;
    if (hemKind === "points") {
      // Pointed hem tips over the petticoat.
      bodySvg += `<path d="M${sx(140 - flare)} ${u(372)}L${sx(152 - flare)} ${u(390)}L${sx(166)} ${u(378)}ZM${sx(260 + flare)} ${u(372)}L${sx(248 + flare)} ${u(390)}L${sx(234)} ${u(378)}ZM${sx(188)} ${u(382)}L200 ${u(396)}L${sx(212)} ${u(382)}Z" fill="${skirtC}" ${S(line(skirtC), 2.5)}/>`;
    } else if (hemKind === "petals") {
      // Rounded petals overlapping the hem, a lighter tip on each.
      const petals = [146, 172, 200, 228, 254].map((x, i) => {
        const y = 380 + (i % 2) * 4;
        return `<path d="M${sx(x - 15)} ${u(370)}Q${sx(x - 14)} ${u(y + 10)} ${sx(x)} ${u(y + 12)}Q${sx(x + 14)} ${u(y + 10)} ${sx(x + 15)} ${u(370)}Z" fill="${shade(skirtC, i % 2 ? 0.12 : -0.04)}" ${S(line(skirtC), 2)}/>`;
      });
      bodySvg += petals.join("");
    } else if (hemKind === "stripe") {
      bodySvg += `<path d="M${sx(140 - flare)} ${u(364)}Q200 ${u(376)} ${sx(260 + flare)} ${u(364)}M${sx(137 - flare)} ${u(370)}Q200 ${u(382)} ${sx(263 + flare)} ${u(370)}" fill="none" stroke="${st?.trim ?? "#ffffff"}" stroke-width="3"/>`;
    }
    if (st?.trim && hemKind !== "stripe")
      bodySvg += `<path d="M${sx(137 - flare)} ${u(371)}Q200 ${u(383)} ${sx(263 + flare)} ${u(371)}" fill="none" stroke="${st.trim}" stroke-width="3" stroke-linecap="round"/>`;
    bodySvg += scatter([[170, 346, 1.1], [222, 338, 0.9], [244, 362, 1], [190, 368, 0.8], [158, 366, 0.7]]);
    // The witch dress keeps its little moon.
    if (st?.motif === "stars") bodySvg += `<path d="M${sx(208)} ${u(358)}a6 6 0 1 0 6 8a5 5 0 1 1 -6 -8z" fill="#fff3b0"/>`;
  } else if (wear.has("skirt_pleated")) {
    bodySvg += `<path d="M${sx(172)} ${u(318)}L${sx(228)} ${u(318)}L${sx(258)} ${u(370)}Q200 ${u(380)} ${sx(142)} ${u(370)}Z" fill="${skirtC}" ${S(line(skirtC))}/>`;
    bodySvg += `<path d="M${sx(186)} ${u(320)}L${sx(170)} ${u(374)}M${sx(200)} ${u(320)}V${u(377)}M${sx(214)} ${u(320)}L${sx(230)} ${u(374)}M${sx(178)} ${u(340)}H${sx(222)}" fill="none" stroke="${shade(skirtC, -0.25)}" stroke-width="2.5"/><path d="M${sx(146)} ${u(362)}Q200 ${u(372)} ${sx(254)} ${u(362)}" fill="none" stroke="#ffffff" stroke-width="3" opacity=".7"/>`;
  } else {
    const sh = shade(look.outfitColor, -0.3);
    bodySvg += `<path d="M${sx(172)} ${u(316)}L${sx(228)} ${u(316)}L${sx(234)} ${u(350)}L${sx(206)} ${u(350)}L200 ${u(338)}L${sx(194)} ${u(350)}L${sx(166)} ${u(350)}Z" fill="${sh}" ${S(line(sh))}/>`;
  }
  // Tops.
  if (hoodie) {
    bodySvg += `<path d="M${sx(176)} ${u(262)}Q200 ${u(256)} ${sx(224)} ${u(262)}L${sx(232)} ${u(330)}Q200 ${u(336)} ${sx(168)} ${u(330)}Z" fill="${top}" ${S(tol)}/>`;
    bodySvg += `<path d="M188 ${u(268)}v22M212 ${u(268)}v22" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/><circle cx="188" cy="${u(292)}" r="3" fill="#ffffff"/><circle cx="212" cy="${u(292)}" r="3" fill="#ffffff"/><path d="M${sx(180)} ${u(304)}H${sx(220)}L${sx(216)} ${u(322)}H${sx(184)}Z" fill="${topD}" ${S(tol, 2)}/>`;
  } else if (tee) {
    bodySvg += `<path d="M${sx(176)} ${u(262)}Q200 ${u(256)} ${sx(224)} ${u(262)}L${sx(228)} ${u(322)}Q200 ${u(326)} ${sx(172)} ${u(322)}Z" fill="${top}" ${S(line("#d9cfd2"))}/>`;
    bodySvg += `<path d="M190 ${u(262)}Q200 ${u(272)} 210 ${u(262)}" fill="none" stroke="#d9cfd2" stroke-width="3"/><path d="M200 ${u(282)}l4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1z" fill="#ffcf4d" ${S("#c9932a", 2)}/>`;
  } else if (!robe && !aodai) {
    // Dress bodice with a collar, a big bow, buttons and a waist ribbon.
    bodySvg += `<path d="M${sx(178)} ${u(262)}Q200 ${u(256)} ${sx(222)} ${u(262)}L${sx(226)} ${u(322)}Q200 ${u(326)} ${sx(174)} ${u(322)}Z" fill="${top}" ${S(tol)}/>`;
    bodySvg += `<path d="M${sx(220)} ${u(264)}L${sx(225)} ${u(320)}L${sx(212)} ${u(322)}Z" fill="${topD}" opacity=".6"/>`;
    bodySvg += `<rect x="${sx(173)}" y="${u(314)}" width="${n(54 * bw)}" height="9" rx="4" fill="${ribbonC}" ${S(line(ribbonC), 2)}/>`;
    const btn = st?.button ?? "#ffffff";
    bodySvg += `<circle cx="200" cy="${u(292)}" r="2.8" fill="${btn}" ${S(tol, 1.5)}/><circle cx="200" cy="${u(304)}" r="2.8" fill="${btn}" ${S(tol, 1.5)}/>`;
  }
  // Collar and bow for every top but the hoodie (robes and the áo dài draw their own collars).
  const collarKind = st?.collar ?? "peter";
  if (!hoodie && collarKind !== "kimono") {
    const cc = st?.collarColor ?? "#ffffff";
    const ccL = line(st ? shade(cc, -0.1) : "#e6d6dc");
    if (collarKind === "mandarin") {
      bodySvg += `<rect x="${sx(185)}" y="${u(253)}" width="${n(30 * bw)}" height="11" rx="4" fill="${cc}" ${S(line(cc), 2)}/>`;
    } else if (collarKind === "sailor") {
      // A big square sailor collar with a stripe and a knotted neckerchief.
      bodySvg += `<path d="M${sx(172)} ${u(260)}Q200 ${u(254)} ${sx(228)} ${u(260)}L${sx(232)} ${u(282)}L200 ${u(304)}L${sx(168)} ${u(282)}Z" fill="${cc}" ${S(line(cc), 2.5)}/>`;
      bodySvg += `<path d="M${sx(186)} ${u(261)}L200 ${u(288)}L${sx(214)} ${u(261)}Z" fill="${top}"/><path d="M${sx(174)} ${u(278)}L200 ${u(296)}L${sx(226)} ${u(278)}" fill="none" stroke="${st?.trim ?? "#ffffff"}" stroke-width="2.5"/>`;
      bodySvg += `<g transform="translate(200 ${u(292)})"><path d="M-3 2L-12 24L-4 21L0 27ZM3 2L12 24L4 21L0 27Z" fill="${bowD}" ${S(line(bowD), 2)}/><ellipse rx="7" ry="6" fill="${bowD}" ${S(line(bowD), 2.5)}/></g>`;
    } else {
      const shape =
        collarKind === "pointed"
          ? `<path d="M200 ${u(262)}Q186 ${u(258)} 174 ${u(262)}L170 ${u(284)}L186 ${u(276)}Q198 ${u(276)} 200 ${u(266)}Z" fill="${cc}" ${S(ccL, 2.5)}/>`
          : collarKind === "leaf"
            ? `<path d="M200 ${u(264)}Q184 ${u(252)} 166 ${u(268)}Q182 ${u(286)} 200 ${u(270)}Z" fill="${cc}" ${S(line(cc), 2.5)}/><path d="M198 ${u(267)}Q184 ${u(266)} 172 ${u(269)}" fill="none" stroke="${shade(cc, 0.35)}" stroke-width="2"/>`
            : `<path d="M200 ${u(262)}Q186 ${u(258)} 176 ${u(262)}Q172 ${u(278)} 188 ${u(280)}Q198 ${u(278)} 200 ${u(266)}Z" fill="${cc}" ${S(ccL, 2.5)}/>`;
      bodySvg += shape + mirrorX(shape);
      // The cape's clasp and a scarf take the place of the collar bow.
      if (!cape && !scarf)
        bodySvg += `<g transform="translate(200 ${u(270)})"><path d="M0 0L-20 -10Q-28 2 -20 12ZM0 0L20 -10Q28 2 20 12Z" fill="${bowD}" ${S(line(bowD), 2.5)}/><path d="M-3 3L-10 24L-4 22L0 28ZM3 3L10 24L4 22L0 28Z" fill="${bowD}" ${S(line(bowD), 2)}/><ellipse rx="6" ry="5.5" fill="${shade(bowD, -0.12)}" ${S(line(bowD), 2.5)}/><path d="M-16 -4Q-12 -6 -8 -3" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" opacity=".8"/></g>`;
    }
  }
  if (scarf) bodySvg += scarf(u, sx);
  const ermine = (d: string, w: number) =>
    `<path d="${d}" fill="none" stroke="${line("#fffaf2")}" stroke-width="${w + 4}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#fffaf2" stroke-width="${w}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#3a2a30" stroke-width="3" stroke-dasharray="2 16" stroke-linecap="round"/>`;
  if (cape) {
    if (capeS?.ermine) bodySvg += ermine(`M${sx(166)} ${u(262)}Q200 ${u(280)} ${sx(234)} ${u(262)}`, 13);
    // Cape ties: a ribbon bow with a little gold star clasp at the throat, the ribbon tails hanging down.
    bodySvg += `<path d="M${sx(178)} ${u(260)}Q200 ${u(270)} ${sx(222)} ${u(260)}" fill="none" stroke="${capeD}" stroke-width="7" stroke-linecap="round"/>`;
    bodySvg += `<g transform="translate(200 ${u(268)})"><path d="M-2 2L-12 30L-5 27L-1 34ZM2 2L12 30L5 27L1 34Z" fill="${LINING}" ${S(line(LINING), 2)}/><path d="M0 0L-18 -9Q-25 2 -18 11ZM0 0L18 -9Q25 2 18 11Z" fill="${LINING}" ${S(line(LINING), 2.5)}/><path d="M0 -8l2.4 5.2 5.6.6-4.2 3.8 1.2 5.6-5-2.9-5 2.9 1.2-5.6-4.2-3.8 5.6-.6z" fill="#ffd84d" ${S("#c9932a", 2)}/></g>`;
  }
  add("body", "body", bodySvg);
  const wingArt = worn(WINGS);
  if (wingArt) {
    // Wings behind everything, each on its own bone so they can flutter.
    const wing = `<g transform="translate(0 ${n(J.up)}) rotate(14 184 300)">${wingArt(p)}</g>`;
    add("wingL", "wingL", wing);
    add("wingR", "wingR", mirrorX(wing));
  }
  if (cape) {
    // The cape hangs behind the body and legs: lining inside, the outside turned out at the front edges.
    const top0 = u(258);
    const hemY = u(408);
    const outer = `M${sx(170)} ${top0}Q200 ${u(250)} ${sx(230)} ${top0}C${sx(262)} ${u(290)} ${sx(284)} ${u(350)} ${sx(296)} ${hemY}Q200 ${u(424)} ${sx(104)} ${hemY}C${sx(116)} ${u(350)} ${sx(138)} ${u(290)} ${sx(170)} ${top0}Z`;
    const edge = (k: number) =>
      `<path d="M${sx(200 + k * 30)} ${top0}C${sx(200 + k * 62)} ${u(290)} ${sx(200 + k * 84)} ${u(350)} ${sx(200 + k * 96)} ${hemY}Q${sx(200 + k * 80)} ${u(414)} ${sx(200 + k * 62)} ${u(416)}C${sx(200 + k * 58)} ${u(350)} ${sx(200 + k * 46)} ${u(300)} ${sx(200 + k * 22)} ${u(264)}Z" fill="${CAPE}" ${S(capeL, 2.5)}/><path d="M${sx(200 + k * 50)} ${u(300)}C${sx(200 + k * 64)} ${u(340)} ${sx(200 + k * 74)} ${u(372)} ${sx(200 + k * 80)} ${u(404)}" fill="none" stroke="${shade(CAPE, 0.3)}" stroke-width="4" stroke-linecap="round" opacity=".6"/>`;
    const trim = capeS?.ermine ? ermine(`M${sx(108)} ${u(406)}Q${sx(130)} ${u(414)} ${sx(140)} ${u(415)}M${sx(260)} ${u(415)}Q${sx(270)} ${u(414)} ${sx(292)} ${u(406)}`, 12) : "";
    add("cape", "cape", `<path d="${outer}" fill="${LINING}" ${S(capeL)}/><path d="M${sx(150)} ${u(330)}Q200 ${u(320)} ${sx(250)} ${u(330)}L${sx(270)} ${u(404)}Q200 ${u(416)} ${sx(130)} ${u(404)}Z" fill="${shade(LINING, -0.1)}" opacity=".6"/>${edge(-1)}${edge(1)}${trim}`);
  }

  // Arms: sleeves by style, slim forearms, little mitten hands; the right hand holds a prop.
  const prop = worn(HANDHELD);
  const arm = (s: number) => {
    const hand = `${s === 1 && prop ? prop() : ""}<circle cx="0" cy="50" r="7.5" fill="${sk}" ${S(sol, 2)}/><ellipse cx="${s * 6}" cy="46" rx="3.2" ry="4.5" fill="${sk}" ${S(sol, 1.8)}/>`;
    if (hoodie)
      return `<rect x="-8.5" y="-6" width="17" height="48" rx="8" fill="${top}" ${S(tol, 2.5)}/><rect x="-8.5" y="36" width="17" height="7" rx="3" fill="${topD}" ${S(tol, 2)}/>${hand}`;
    if (st?.sleeve === "long")
      return `<rect x="-7.5" y="-6" width="15" height="49" rx="7" fill="${top}" ${S(tol, 2.5)}/><path d="M${-s * 3} 0V38" stroke="${topD}" stroke-width="2.5"/>${hand}`;
    if (st?.sleeve === "wide")
      return `<rect x="-5" y="12" width="10" height="38" rx="5" fill="${sk}" ${S(sol, 2)}/><path d="M-11 -6H11L${s * 4 + 13} 34Q${s * 4 + 13} 42 ${s * 4 + 4} 42H${s * 4 - 13}Q${s * 4 - 17} 42 ${s * 4 - 15} 32Z" fill="${top}" ${S(tol, 2.5)}/>${st.motif ? motif(st.motif, st.motifColor ?? "#ffffff", s * 4, 24, 0.7) : ""}${hand}`;
    const sleeve = tee
      ? `<path d="M-11 -6H11L12 16H-12Z" fill="${top}" ${S(line("#d9cfd2"), 2.5)}/>`
      : `<ellipse cx="0" cy="6" rx="13" ry="13" fill="${top}" ${S(tol, 2.5)}/><ellipse cx="0" cy="17" rx="10" ry="4" fill="${lace}" ${S(st ? laceL : line("#e6d6dc"), 2)}/><path d="M${-s * 6} -2Q${-s * 2} 4 ${-s * 4} 12" fill="none" stroke="${topD}" stroke-width="2.5"/>`;
    return `<rect x="-5" y="12" width="10" height="38" rx="5" fill="${sk}" ${S(sol, 2)}/>${sleeve}${hand}`;
  };
  add("armL", "armL", arm(-1));
  add("armR", "armR", arm(1));

  // ---- tail ---------------------------------------------------------------------------------------
  const tailKind = look.tail !== "default" ? look.tail : ({ cat: "long", bunny: "puff", bear: "nub", dog: "wag" } as Record<string, string>)[look.species];
  const stroked = (d: string, w: number, extra = "") =>
    `<path d="${d}" fill="none" stroke="${hol}" stroke-width="${w + 6}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${h}" stroke-width="${w}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${hl}" stroke-width="${n(w * 0.25)}" stroke-linecap="round" opacity=".5" transform="translate(-2 -2)"/>${extra}`;
  const tx = (d: string) => d.replace(/(-?\d+(\.\d+)?) (-?\d+(\.\d+)?)/g, (_, a, _b, c) => `${a} ${n(Number(c) + J.up)}`);
  const tailSvg: Record<string, string> = {
    long: stroked(
      tx("M212 334C270 342 296 300 282 252C276 232 288 220 300 226"),
      13,
      (look.pattern === "stripes" ? `<path d="${tx("M286 300l-16 -2M288 278l-16 2")}" stroke="${hd}" stroke-width="5" stroke-linecap="round"/>` : "") +
        (look.pattern === "socks" ? `<circle cx="298" cy="${u(227)}" r="7" fill="#ffffff"/>` : ""),
    ),
    curl: stroked(tx("M212 332C262 334 280 296 264 274C252 258 232 270 240 286C246 296 260 290 258 280"), 12),
    plume: `<path d="${tx("M212 334C250 344 292 318 290 270C288 248 272 240 262 252C276 270 262 300 230 312Z")}" ${H} ${S(hol)}/><path d="${tx("M282 262C286 252 278 244 270 250")}" fill="none" stroke="#ffffff" stroke-width="6" stroke-linecap="round"/>`,
    wag: stroked(tx("M212 334C246 334 264 316 268 290"), 13, `<circle cx="268" cy="${u(288)}" r="7" fill="${shade(h, 0.5)}"/>`),
    puff: `<g ${S(hol, 2.5)} fill="#ffffff"><circle cx="232" cy="${u(340)}" r="14"/><circle cx="244" cy="${u(330)}" r="12"/><circle cx="246" cy="${u(346)}" r="11"/></g><circle cx="236" cy="${u(334)}" r="5" fill="#fff0f6"/>`,
    nub: `<circle cx="226" cy="${u(340)}" r="12" ${H} ${S(hol, 2.5)}/>`,
  };
  add("tail", "tail", tailSvg[tailKind] ?? tailSvg.wag);

  // Draw order: back hair and locks, tail, legs, body, left arm, the head group (as built above), right arm.
  const rank = (b: ChibiBone) =>
    HEAD_GROUP.has(b) ? 5 : ({ wingL: -1, wingR: -1, hairBack: 0, lockL: 0, lockR: 0, cape: 0.5, tail: 1, legL: 2, legR: 2, body: 3, armL: 4, armR: 6, emote: 7 } as Record<string, number>)[b];
  const pieces = out
    .map((x, i) => ({ x, i }))
    .sort((a, b) => rank(a.x.bone) - rank(b.x.bone) || a.i - b.i)
    .map((o) => o.x);
  return { defs, pieces };
}

/** Eyes, brows, nose, mouth and cheeks for one expression (head space). */
function drawFace(look: ChibiLook, p: string, expr: Expression, blink: boolean, talk: boolean, wink = false, glance = 0): string {
  const ek = 1 + 0.4 * clamp1(look.morphs.eye_size);
  const cr = clamp1(look.morphs.cheek_roundness);
  const lash = mix(look.eyeColor, "#1c0a16", 0.72);
  const darkI = mix(look.eyeColor, "#0a0410", 0.75);
  // One eye in local coordinates with its outer corner at -x; the right eye is mirrored.
  const eye = ([x, y]: [number, number], i: number) => {
    const mirror = i === 1 ? "scale(-1 1)" : "";
    const big = expr === "curious" && i === 1 ? 1.08 : 1;
    const tilt = expr === "sadness" ? -9 : expr === "surprise" ? 0 : 0;
    const g = (s: string) => `<g transform="translate(${x} ${y}) ${mirror} scale(${n(ek * big)}) rotate(${tilt})">${s}</g>`;
    if (wink && i === 1 && expr !== "dizzy")
      return g(
        `<path d="M-26 6Q0 -20 26 6" fill="none" stroke="${lash}" stroke-width="7" stroke-linecap="round"/><path d="M-24 0l-11 -5M-22 8l-10 4" stroke="${lash}" stroke-width="3.5" stroke-linecap="round"/>`,
      );
    if (expr === "dizzy")
      return g(`<path d="M0 0m-2 0a2 2 0 1 1 4 0a7 7 0 1 1 -14 0a12 12 0 1 1 24 0a17 17 0 1 1 -34 0" fill="none" stroke="${lash}" stroke-width="3.5" stroke-linecap="round"/>`);
    const closed = (blink && !wink) || expr === "joy" || expr === "calm" || expr === "sleepy";
    if (closed) {
      if (expr === "joy" && !blink) return g(`<path d="M-26 10Q0 -24 26 10" fill="none" stroke="${lash}" stroke-width="7" stroke-linecap="round"/><path d="M-24 4l-10 -4" stroke="${lash}" stroke-width="4" stroke-linecap="round"/>`);
      // Sleepy: heavy closed lids and a little yawn tear in the corner.
      if (expr === "sleepy")
        return g(
          `<path d="M-28 6Q0 16 28 6" fill="none" stroke="${lash}" stroke-width="6" stroke-linecap="round"/><path d="M-26 -6Q0 -14 24 -6" fill="none" stroke="${lash}" stroke-width="2.2" stroke-linecap="round" opacity=".5"/><path d="M-30 12q-6 8 0 12q6 -4 0 -12z" fill="#bfe9ff" stroke="#7fc4ec" stroke-width="1.5"/>`,
        );
      return g(
        `<path d="M-28 2Q0 18 28 2" fill="none" stroke="${lash}" stroke-width="6" stroke-linecap="round"/><path d="M-24 8l-8 7M-14 13l-4 8" stroke="${lash}" stroke-width="3" stroke-linecap="round"/>`,
      );
    }
    const surprised = expr === "surprise";
    const irisR = surprised ? [15, 19] : [23, 31];
    const sleepy = look.eyes === "sleepy" && !surprised;
    const clip = `${p}eye${i}`;
    // The irises and highlights move together; the right eye is mirrored, so its x shift flips.
    const gx = (glance * 9 + (expr === "shy" ? -5 : 0)) * (i === 1 ? -1 : 1);
    const gy = expr === "shy" ? 6 : 0;
    const shift = (s: string) => (gx || gy ? `<g transform="translate(${n(gx)} ${gy})">${s}</g>` : s);
    const ball = "M-27 -14C-28 -34 22 -38 27 -18C31 8 25 38 0 39C-23 39 -31 12 -27 -14Z";
    const hiMain =
      look.eyes === "star"
        ? `<path d="M-8 -18l3.5 8 8.5 1.5-6.5 5.5 2 8.5-7.5-4.5-7.5 4.5 2-8.5-6.5-5.5 8.5-1.5z" fill="#ffffff"/>`
        : `<ellipse cx="-8" cy="-10" rx="8" ry="10.5" fill="#ffffff"/>`;
    const extra =
      look.eyes === "sparkle"
        ? `<path d="M12 -18l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#ffffff"/><circle cx="-12" cy="18" r="2.5" fill="#ffffff"/>`
        : `<circle cx="13" cy="-14" r="2.6" fill="#ffffff"/>`;
    const lid = sleepy ? `<path d="M-32 -40H32V-4Q0 -12 -32 -4Z" fill="${look.skin}"/>` : "";
    const tears = expr === "sadness" ? `<path d="M-20 30Q0 40 22 28" fill="none" stroke="#9fe0ff" stroke-width="5" stroke-linecap="round" opacity=".9"/><circle cx="-18" cy="20" r="3" fill="#ffffff"/>` : "";
    return g(
      `<clipPath id="${clip}"><path d="${ball}"/></clipPath>` +
        `<path d="${ball}" fill="#ffffff"/>` +
        `<g clip-path="url(#${clip})">` +
        shift(
          `<ellipse cx="1" cy="${surprised ? 2 : 5}" rx="${irisR[0]}" ry="${irisR[1]}" fill="url(#${p}iris)" stroke="${darkI}" stroke-width="2"/>` +
            `<ellipse cx="1" cy="${surprised ? 0 : 2}" rx="${n(irisR[0] * 0.42)}" ry="${n(irisR[1] * 0.46)}" fill="${darkI}"/>` +
            `<ellipse cx="2" cy="${surprised ? 14 : 26}" rx="${surprised ? 9 : 14}" ry="7" fill="${mix(look.eyeColor, "#ffffff", 0.7)}" opacity=".75"/>`,
        ) +
        `<path d="M-34 -40H34V-8Q0 0 -34 -8Z" fill="${darkI}" opacity=".42"/>` +
        `</g>` +
        shift(hiMain + `<circle cx="11" cy="${surprised ? 10 : 17}" r="4.2" fill="#ffffff"/>` + extra) +
        lid +
        // Thick upper lash with an outer flick, thin lower lash, eyelid crease.
        `<path d="${sleepy ? "M30 -6C20 -18 -16 -20 -32 -6L-40 -12L-35 -2L-30 0C-16 -12 16 -12 28 0Z" : "M30 -14C22 -40 -16 -46 -32 -20L-42 -30L-37 -14L-43 -10L-30 -8C-17 -30 14 -31 27 -9Z"}" fill="${lash}"/>` +
        `<path d="M-25 24Q-19 33 -9 37" fill="none" stroke="${lash}" stroke-width="2.2" stroke-linecap="round"/>` +
        (sleepy ? "" : `<path d="M-24 -42Q0 -52 22 -42" fill="none" stroke="${lash}" stroke-width="2" opacity=".35"/>`) +
        tears,
    );
  };
  const brow = ([x, y]: [number, number], i: number) => {
    const side = i ? 1 : -1;
    const by = y - 58 - (expr === "surprise" ? 8 : 0);
    // Positive tilt lowers the outer end: soft, raised inner brows read as gentle (sad when strong).
    const tilt = expr === "sadness" ? side * 6 : expr === "shy" ? side * 4 : expr === "sleepy" ? side * 2 : expr === "curious" && i === 1 ? -5 : expr === "calm" || expr === "surprise" ? 0 : side * 1.5;
    return `<path d="M${x - 13} ${by - tilt}Q${x} ${by - 5} ${x + 13} ${by + tilt}" fill="none" stroke="${line(look.fur)}" stroke-width="3" stroke-linecap="round" opacity=".85"/>`;
  };
  const bk = 1 + 0.3 * cr;
  const blushOn = look.cheeks !== "none" || expr === "joy" || expr === "shy";
  const blush = both(
    `<ellipse cx="134" cy="254" rx="${n(24 * bk)}" ry="${n(12 * bk)}" fill="url(#${p}blush)" opacity="${expr === "joy" || expr === "calm" || expr === "shy" ? 1 : 0.8}"/>` +
      `<path d="M124 250l-4 8M132 250l-4 8M140 250l-4 8" stroke="${mix(look.cheekColor, "#c0306a", 0.45)}" stroke-width="2" stroke-linecap="round" opacity=".6"/>`,
  );
  const freckles = both(`<g fill="${mix(look.skin, "#7a3a2a", 0.4)}"><circle cx="126" cy="246" r="2.2"/><circle cx="136" cy="252" r="2.2"/><circle cx="144" cy="244" r="2.2"/></g>`);
  const flush = expr === "shy" ? `<path d="M168 244l-5 9M178 244l-5 9M222 244l5 9M232 244l5 9" stroke="${mix(look.cheekColor, "#c0306a", 0.5)}" stroke-width="2.4" stroke-linecap="round" opacity=".7"/>` : "";
  const cheeks = (look.cheeks === "freckle" ? freckles + blush : blushOn ? blush : "") + flush;
  const noseC = mix(look.skin, "#b04a5a", 0.5);
  const nose =
    look.nose === "button"
      ? `<ellipse cx="200" cy="250" rx="3" ry="2.2" fill="${noseC}"/>`
      : look.nose === "triangle"
        ? `<path d="M197 247h6l-3 4z" fill="${noseC}"/>`
        : `<path d="M199 246l2 4" stroke="${noseC}" stroke-width="2.2" stroke-linecap="round"/>`;
  const MOUTH = "#9e2f48";
  const ink = mix(look.skin, "#3a0f1e", 0.75);
  const smileOpen = (w: number, d: number) =>
    `<path d="M${200 - w} 264Q200 ${266 - 1} ${200 + w} 264Q${200 + w * 0.7} ${264 + d} 200 ${264 + d + 1}Q${200 - w * 0.7} ${264 + d} ${200 - w} 264Z" fill="${MOUTH}" stroke="${ink}" stroke-width="2.2" stroke-linejoin="round"/><path d="M${200 - w * 0.55} ${264 + d * 0.75}Q200 ${264 + d * 0.35} ${200 + w * 0.55} ${264 + d * 0.75}Q200 ${264 + d + 1} ${200 - w * 0.55} ${264 + d * 0.75}Z" fill="#ff8fa6"/>`;
  const MOUTHS: Record<string, string> = {
    grin: smileOpen(9, 11),
    smile: `<path d="M192 264Q200 271 208 264" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`,
    w: `<path d="M189 263Q194.5 270 200 264Q205.5 270 211 263" fill="none" stroke="${ink}" stroke-width="2.8" stroke-linecap="round"/>`,
    fang: `<path d="M189 263Q194.5 270 200 264Q205.5 270 211 263" fill="none" stroke="${ink}" stroke-width="2.8" stroke-linecap="round"/><path d="M203 265l2.5 6 2.5 -5z" fill="#ffffff" stroke="${ink}" stroke-width="1.4" stroke-linejoin="round"/>`,
    tiny: `<ellipse cx="200" cy="266" rx="3.5" ry="4" fill="${MOUTH}"/>`,
  };
  let mouth = MOUTHS[look.mouth] ?? MOUTHS.grin;
  if (expr === "joy") mouth = smileOpen(13, 16);
  if (expr === "surprise") mouth = `<ellipse cx="200" cy="270" rx="6.5" ry="8.5" fill="${MOUTH}" stroke="${ink}" stroke-width="2.2"/><ellipse cx="200" cy="274" rx="4" ry="3" fill="#ff8fa6"/>`;
  if (expr === "sadness") mouth = `<path d="M192 270Q196 263 200 266Q204 263 208 270" fill="none" stroke="${ink}" stroke-width="2.8" stroke-linecap="round"/>`;
  if (expr === "curious") mouth = `<ellipse cx="205" cy="267" rx="4" ry="4.5" fill="${MOUTH}"/>`;
  if (expr === "calm") mouth = MOUTHS.smile;
  if (expr === "shy") mouth = `<path d="M192 266q2 -3 4 0t4 0t4 0t4 0" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/>`;
  if (expr === "sleepy") mouth = `<ellipse cx="200" cy="270" rx="8" ry="11" fill="${MOUTH}" stroke="${ink}" stroke-width="2.2"/><ellipse cx="200" cy="276" rx="5" ry="4" fill="#ff8fa6"/>`;
  if (expr === "dizzy") mouth = `<path d="M187 268q4.3 -6 8.6 0t8.6 0t8.6 0" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/>`;
  if (wink && (expr === "neutral" || expr === "curious")) mouth = smileOpen(10, 12);
  if (talk && expr !== "joy" && expr !== "surprise" && expr !== "sleepy") mouth = smileOpen(8, 12);
  const showBrows = expr !== "joy" && expr !== "calm";
  return `${cheeks}${EYES.map(eye).join("")}${showBrows ? EYES.map(brow).join("") : ""}${nose}${mouth}`;
}

/** A manga emote symbol, centred on the emote joint. */
export function emoteSvg(kind: Emote, at: readonly number[]): string {
  const [x, y] = at;
  const ol = `stroke="#2e1a24" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;
  switch (kind) {
    case "heart":
      return `<path d="M${x} ${y + 16}C${x - 26} ${y - 2} ${x - 16} ${y - 24} ${x} ${y - 10}C${x + 16} ${y - 24} ${x + 26} ${y - 2} ${x} ${y + 16}Z" fill="#ff5d8f" ${ol}/><circle cx="${x - 8}" cy="${y - 8}" r="3.5" fill="#fff"/>`;
    case "sparkle":
      return `<path d="M${x} ${y - 22}l5 16 16 6-16 6-5 16-5-16-16-6 16-6z" fill="#ffe066" ${ol}/><path d="M${x + 22} ${y - 18}l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" fill="#fff" ${ol}/>`;
    case "sweat":
      return `<path d="M${x - 30} ${y + 50}C${x - 42} ${y + 72} ${x - 30} ${y + 84} ${x - 20} ${y + 78}C${x - 12} ${y + 72} ${x - 18} ${y + 62} ${x - 30} ${y + 50}Z" fill="#9fdcff" ${ol}/><path d="M${x - 26} ${y + 70}q-2 4 2 6" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
    case "exclaim":
      return `<path d="M${x - 6} ${y - 24}h12l-3 28h-6z" fill="#ff4d5e" ${ol}/><circle cx="${x}" cy="${y + 14}" r="6" fill="#ff4d5e" ${ol}/>`;
    case "question":
      return `<path d="M${x - 12} ${y - 10}C${x - 12} ${y - 28} ${x + 14} ${y - 28} ${x + 14} ${y - 12}C${x + 14} ${y} ${x} ${y} ${x} ${y + 8}" fill="none" stroke="#2e1a24" stroke-width="11" stroke-linecap="round"/><path d="M${x - 12} ${y - 10}C${x - 12} ${y - 28} ${x + 14} ${y - 28} ${x + 14} ${y - 12}C${x + 14} ${y} ${x} ${y} ${x} ${y + 8}" fill="none" stroke="#7fb8ff" stroke-width="6" stroke-linecap="round"/><circle cx="${x}" cy="${y + 20}" r="5" fill="#7fb8ff" ${ol}/>`;
    case "note":
      return `<path d="M${x - 4} ${y + 12}V${y - 20}L${x + 16} ${y - 14}V${y + 4}" fill="none" stroke="#2e1a24" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="${x - 10}" cy="${y + 14}" rx="8" ry="6" fill="#b39dff" ${ol}/><ellipse cx="${x + 10}" cy="${y + 6}" rx="8" ry="6" fill="#b39dff" ${ol}/>`;
    case "anger":
      return `<g fill="none" stroke="#ff3b4e" stroke-width="5" stroke-linecap="round"><path d="M${x - 14} ${y - 4}q6 -2 6 -10M${x + 14} ${y - 4}q-6 -2 -6 -10M${x - 14} ${y + 4}q6 2 6 10M${x + 14} ${y + 4}q-6 2 -6 10"/></g>`;
    case "zzz": {
      const z = (zx: number, zy: number, s: number) =>
        `<path d="M${zx - 7 * s} ${zy - 7 * s}h${14 * s}l${-14 * s} ${14 * s}h${14 * s}" fill="none" stroke="#2e1a24" stroke-width="${n(7 * s)}" stroke-linecap="round" stroke-linejoin="round"/><path d="M${zx - 7 * s} ${zy - 7 * s}h${14 * s}l${-14 * s} ${14 * s}h${14 * s}" fill="none" stroke="#a9c8ff" stroke-width="${n(3.6 * s)}" stroke-linecap="round" stroke-linejoin="round"/>`;
      return z(x - 12, y + 10, 1) + z(x + 8, y - 8, 0.8) + z(x + 22, y - 24, 0.6);
    }
    case "swirl":
      return `<path d="M${x} ${y}m-2 0a2 2 0 1 1 4 0a7 7 0 1 1 -14 0a12 12 0 1 1 24 0" fill="none" stroke="#b39dff" stroke-width="4" stroke-linecap="round"/>`;
  }
}

/** Rest transforms of the bones, so a full SVG shows the character standing. */
export function chibiMarkup(
  look: ChibiLook,
  p: string,
  outfit: readonly string[] = [],
  face: Face = {},
  opts: { bones?: ChibiBone[]; emote?: Emote | null; shadow?: boolean } = {},
): string {
  const { defs, pieces } = chibiPieces(look, p, outfit, face);
  const J = chibiJoints(look);
  const headT = headTransform(look);
  const want = (b: ChibiBone) => !opts.bones || opts.bones.includes(b);
  const headBones = new Set<ChibiBone>(["hairBack", "lockL", "lockR", ...HEAD_GROUP]);
  // Each piece: rest pose, then motion groups the live stage moves (root > head > the piece's own bone).
  const body = pieces
    .filter((x) => want(x.bone))
    .map((x) => {
      const inner = `<g data-move="${x.bone}"><g data-layer="${x.id}" data-bone="${x.bone}">${x.svg}</g></g>`;
      if (x.bone === "armL" || x.bone === "armR") {
        const [ax, ay] = x.bone === "armL" ? J.shoulderL : J.shoulderR;
        return `<g transform="translate(${n(ax)} ${n(ay)}) rotate(${x.bone === "armL" ? ARM_REST : -ARM_REST})">${inner}</g>`;
      }
      return headBones.has(x.bone) ? `<g data-move="neck"><g transform="${headT}">${inner}</g></g>` : inner;
    })
    .join("");
  const emote = opts.emote && want("emote") ? `<g data-move="emote"><g data-layer="emote" data-bone="emote">${emoteSvg(opts.emote, J.emote)}</g></g>` : "";
  const shadow = opts.shadow === false || opts.bones ? "" : `<ellipse cx="200" cy="443" rx="62" ry="9" fill="#7a3456" opacity=".16"/>`;
  return `${defs}${shadow}<g data-move="root">${body}${emote}</g>`;
}

export const CHIBI_VIEWBOX = "0 -40 400 500";

/** A standalone SVG image of a look (thumbnails, option buttons). */
export function chibiDataUrl(look: ChibiLook, outfit: readonly string[] = [], face: Face = {}): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="10 -30 380 485">${chibiMarkup(look, "t", outfit, face)}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** One bone's layers as a standalone SVG, painted into a texture for the room's cut-out puppet. */
export function chibiBoneSvg(look: ChibiLook, bones: ChibiBone[], outfit: readonly string[] = [], face: Face = {}, emote: Emote | null = null): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="640" viewBox="${CHIBI_VIEWBOX}">${chibiMarkup(look, "b", outfit, face, { bones, emote })}</svg>`;
}

// --- Live preview -------------------------------------------------------------------------------------

export interface ChibiStage {
  show(dna: DnaLike | null): void;
  wear(skus: readonly string[]): void;
  snapshot(dna: DnaLike): string | null;
  /** Play the next reaction (wave, surprise jump, curious tilt, happy hop). */
  react(): void;
  setSkin(skin: string | null): void;
  readonly showing: string | null;
  readonly wearing: readonly string[];
  readonly face: Face & { emote: Emote | null };
  dispose(): void;
}

export const WEARABLES_CHIBI = [
  "tee_white",
  "hoodie_mint",
  "skirt_pleated",
  "hat_straw",
  "glasses_round",
  "sneakers_canvas",
  "dress_witch",
  "hat_witch",
  "cape_hooded",
  "wings_bat",
  "hat_pumpkin",
  ...WARDROBE_SKUS.filter((s) => !["dress_witch", "cape_hooded", "wings_bat"].includes(s)),
];

/** A damped spring: hair, ears, tail and the ahoge lag behind the head and settle (anime follow-through). */
export class Spring {
  x = 0;
  v = 0;
  constructor(
    public k = 90,
    public damp = 9,
  ) {}
  step(target: number, dt: number): number {
    const a = this.k * (target - this.x) - this.damp * this.v;
    this.v += a * dt;
    this.x += this.v * dt;
    return this.x;
  }
}

const SVG_NS = "http://www.w3.org/2000/svg";

/** The look picker's live chibi: breathes, blinks, sways; hair and ears follow on springs; a tap plays a reaction. */
export function createChibiStage(host: HTMLElement, opts: { reducedMotion?: boolean } = {}): ChibiStage {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "10 -70 380 525");
  svg.setAttribute("class", "layered-canvas chibi-canvas");
  svg.setAttribute("role", "img");
  host.appendChild(svg);
  let dna: DnaLike | null = null;
  let look: ChibiLook | null = null;
  let skin: string | null = null;
  let outfit: string[] = [];
  let key: string | null = null;
  let drawn = "";
  let nextReaction = 0;
  let reaction: ChibiClip | null = null;
  let reactStart = -10;
  let nextBlink = 2;
  let blinking = false;
  let earTwitch = -10;
  let nextGlance = 5;
  const armHome = new WeakMap<Element, ChildNode | null>();
  const face: Face & { emote: Emote | null } = { expression: "neutral", blink: false, talk: false, emote: null, look: 0 };
  const t0 = performance.now();
  const still = !!opts.reducedMotion;
  const springs = { neck: new Spring(60, 8), ear: new Spring(120, 7), hair: new Spring(50, 5), tail: new Spring(40, 4), ahoge: new Spring(140, 5), cape: new Spring(45, 5) };

  const draw = () => {
    const sig = look ? JSON.stringify([key, skin, outfit, face]) : "";
    if (sig === drawn) return;
    drawn = sig;
    svg.innerHTML = look ? chibiMarkup(look, "s", outfit, face, { emote: face.emote }) : "";
    svg.dataset.wearing = outfit.join(",");
    svg.dataset.expression = face.expression ?? "neutral";
    svg.dataset.emote = face.emote ?? "";
  };
  const relook = () => {
    look = dna ? dnaChibi(skin ? { ...dna, palette: { ...dna.palette, skin } } : dna) : null;
    drawn = "";
    draw();
  };
  const react = () => {
    reaction = CLIPS[STAGE_REACTIONS[nextReaction++ % STAGE_REACTIONS.length]];
    reactStart = (performance.now() - t0) / 1000;
  };
  const show = (next: DnaLike | null) => {
    const k = next ? JSON.stringify([next.species, next.parts, next.palette, next.morphs ?? {}]) : null;
    if (k === key) return;
    key = k;
    dna = next;
    nextReaction = 0;
    relook();
    if (look) react();
  };
  svg.addEventListener("click", react);

  const moves = (name: string) => svg.querySelectorAll<SVGGElement>(`[data-move="${name}"]`);
  const set = (name: string, tf: string) => {
    for (const g of moves(name)) g.setAttribute("transform", tf);
  };
  let last = 0;
  let frame = 0;
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    if (!look) return;
    const t = (now - t0) / 1000;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    const J = chibiJoints(look);
    const r = reaction;
    const w = t - reactStart;
    const active = r && w < r.seconds ? r : null;
    if (!active && reaction) reaction = null;

    // Idle: breathing, a slow sway of the head, and now and then a glance to one side.
    const breathe = still ? 0 : Math.sin(t * 2.2);
    const pose = restPose();
    pose.sx = 1 + breathe * 0.008;
    pose.sy = 1 - breathe * 0.01;
    pose.head = still ? 0 : Math.sin(t * 1.1) * 2;
    pose.armR = -10 - breathe * 2;
    pose.armL = 10 + breathe * 2;
    if (t > nextGlance + 1.1) nextGlance = t + 5 + Math.random() * 5;
    const idleLook = !still && t > nextGlance ? (Math.floor(nextGlance) % 2 ? 1 : -1) : 0;
    // A reaction clip poses the body (unless motion is reduced) and drives the face.
    const cue = active ? active.sample(w, still ? restPose() : pose) : {};

    blinking = !active && t > nextBlink && t < nextBlink + 0.13;
    if (t > nextBlink + 0.13) nextBlink = t + 2 + Math.random() * 3;
    face.expression = cue.expression ?? "neutral";
    face.emote = cue.emote ?? null;
    face.blink = cue.blink ?? blinking;
    face.wink = !!cue.wink;
    face.look = cue.look ?? idleLook;
    draw();

    const { lift, sx, sy, lean, turn, headDrop, legL, legR } = pose;
    const y = -lift;
    const headTilt = pose.head;
    const armL = pose.armL;
    const armR = pose.armR;
    set("root", `translate(0 ${n(y)}) translate(200 ${GROUND}) rotate(${n(lean)}) scale(${n(sx * turn)} ${n(sy)}) translate(-200 ${-GROUND})`);
    // Followers lag on springs: they swing opposite to the head's motion and bounce with the body.
    const neck = springs.neck.step(headTilt, dt);
    const [nx, ny] = J.neck;
    set("neck", `translate(0 ${n(headDrop)}) rotate(${n(neck)} ${nx} ${ny})`);
    const bounce = (sy - 1) * 120 + (y < -1 ? 6 : 0);
    if (t > earTwitch + 4 + Math.random() * 30) earTwitch = t;
    const twitch = still ? 0 : t - earTwitch < 0.25 ? Math.sin(((t - earTwitch) / 0.25) * Math.PI) * 14 : 0;
    const ear = springs.ear.step(-headTilt * 0.6 + bounce * 0.4 + twitch, dt);
    set("earL", `rotate(${n(-ear * 0.6 - twitch)} ${J.earL[0]} ${J.earL[1]})`);
    set("earR", `rotate(${n(ear)} ${J.earR[0]} ${J.earR[1]})`);
    const hair = springs.hair.step(-headTilt * 0.9 - (still ? 0 : Math.sin(t * 1.3) * 2), dt);
    set("lockL", `rotate(${n(hair)} ${J.lockL[0]} ${J.lockL[1]})`);
    set("lockR", `rotate(${n(hair)} ${J.lockR[0]} ${J.lockR[1]})`);
    const ah = springs.ahoge.step(-headTilt * 1.5 + bounce, dt);
    set("ahoge", `rotate(${n(ah)} ${J.ahoge[0]} ${J.ahoge[1]})`);
    const tail = springs.tail.step((still ? 0 : Math.sin(t * 1.6) * 10) + (face.expression === "joy" ? Math.sin(t * 12) * 14 : 0), dt);
    set("tail", `rotate(${n(tail)} ${J.tail[0]} ${J.tail[1]})`);
    set("legL", `rotate(${n(legL)} ${J.hipL[0]} ${J.hipL[1]})`);
    set("legR", `rotate(${n(legR)} ${J.hipR[0]} ${J.hipR[1]})`);
    // The cape lags behind like the hair and flares out on a bounce or a jump.
    const capeSwing = springs.cape.step(-headTilt * 0.25 + Math.abs(bounce) * 0.02, dt);
    const [cx, cy] = J.cape;
    set("cape", `rotate(${n(-headTilt * 0.15 + hair * 0.2)} ${cx} ${cy}) translate(${cx} ${cy}) scale(${n(1 + Math.max(0, capeSwing) * 0.12)} 1) translate(${-cx} ${-cy})`);
    // Bat wings flutter gently, and fast while the body is in the air.
    const flutter = still ? 0 : Math.sin(t * 6) * 7 + (lift > 2 ? Math.sin(t * 24) * 16 : 0) + bounce * 0.15;
    set("wingL", `rotate(${n(flutter)} ${J.wingL[0]} ${J.wingL[1]})`);
    set("wingR", `rotate(${n(-flutter)} ${J.wingR[0]} ${J.wingR[1]})`);
    set("armL", `rotate(${n(armL - 10)})`);
    set("armR", `rotate(${n(armR + 10)})`);
    // A raised or crossing left arm comes in front of the hair and head (the right arm always is).
    const wrap = svg.querySelector('[data-move="armL"]')?.parentElement;
    const rootG = svg.querySelector('[data-move="root"]');
    if (wrap && rootG) {
      const inFront = pose.front.includes("armL") || armL > 70;
      if (inFront && !armHome.has(wrap)) {
        armHome.set(wrap, wrap.nextSibling);
        rootG.insertBefore(wrap, rootG.querySelector(':scope > [data-move="emote"]'));
      } else if (!inFront && armHome.has(wrap)) {
        rootG.insertBefore(wrap, armHome.get(wrap) ?? null);
        armHome.delete(wrap);
      }
    }
    if (face.emote) set("emote", `translate(0 ${n(still ? 0 : -Math.min(1, w * 3) * 10)})`);
  };
  frame = requestAnimationFrame(tick);

  return {
    show,
    wear(skus) {
      outfit = skus.filter((s) => WEARABLES_CHIBI.includes(s));
      draw();
    },
    snapshot(d) {
      const l = dnaChibi(skin ? { ...d, palette: { ...d.palette, skin } } : d);
      return l ? chibiDataUrl(l) : null;
    },
    react,
    setSkin(next) {
      if (next === skin) return;
      skin = next;
      relook();
    },
    get showing() {
      return dna ? key : null;
    },
    get wearing() {
      return outfit;
    },
    get face() {
      return face;
    },
    dispose() {
      cancelAnimationFrame(frame);
      svg.remove();
    },
  };
}

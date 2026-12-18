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
import { mix } from "./layered2d";

export type Expression = "neutral" | "joy" | "surprise" | "sadness" | "curious" | "calm" | "dizzy";
export const EXPRESSIONS: Expression[] = ["neutral", "joy", "surprise", "sadness", "curious", "calm", "dizzy"];
export type Emote = "heart" | "sparkle" | "sweat" | "exclaim" | "question" | "note" | "anger" | "swirl";
export const EMOTES: Emote[] = ["heart", "sparkle", "sweat", "exclaim", "question", "note", "anger", "swirl"];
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
}

export type ChibiBone =
  | "hairBack"
  | "lockL"
  | "lockR"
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
export const CHIBI_BONES: ChibiBone[] = ["hairBack", "lockL", "lockR", "tail", "legL", "legR", "body", "armL", "head", "face", "earL", "earR", "hairFront", "ahoge", "armR", "emote"];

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

const shade = (c: string, t: number) => (t < 0 ? mix(c, "#2b1420", -t) : mix(c, "#ffffff", t));
const clamp1 = (v: number | undefined) => Math.max(-1, Math.min(1, v ?? 0));
const n = (v: number) => +v.toFixed(2);
const mirrorX = (s: string) => `<g transform="translate(400 0) scale(-1 1)">${s}</g>`;
const both = (s: string) => s + mirrorX(s);

export const GROUND = 440;
const FACE = "M200 74C282 74 318 132 318 190C318 246 280 290 200 294C120 290 82 246 82 190C82 132 118 74 200 74Z";
const HEAD_SHAPE = { default: [1, 1], round: [0.97, 1.02], bean: [1.08, 0.94] } as const;
const BODY_WIDTH = { default: 1, round: 1.14, slim: 0.88 } as const;
const EYES: [number, number][] = [[154, 206], [246, 206]];

/** Joint positions for this look (drawing units; the view box is 0 -40 400 500, ground at y = 440). */
export function chibiJoints(look: ChibiLook) {
  const up = -16 * clamp1(look.morphs.body_height); // a taller body lifts everything above the legs
  const bw = BODY_WIDTH[look.body];
  const ear = earBase(look);
  return {
    up,
    bw,
    headTop: 60 + up,
    neck: [200, 300 + up] as const,
    hipL: [186, 392 + up] as const,
    hipR: [214, 392 + up] as const,
    shoulderL: [200 - 46 * bw, 320 + up] as const,
    shoulderR: [200 + 46 * bw, 320 + up] as const,
    tail: [222, 396 + up] as const,
    // Head-local pivots (inside the head's own transform, so not lifted by the body height).
    earL: [ear[0], ear[1]] as const,
    earR: [400 - ear[0], ear[1]] as const,
    ahoge: [204, 62] as const,
    lockL: lockTie(look),
    lockR: [400 - lockTie(look)[0], lockTie(look)[1]] as const,
    emote: [300, 70 + up] as const,
  };
}

function earStyle(look: ChibiLook): string {
  if (look.ears !== "default") return look.ears;
  return { cat: "pointy", bunny: "long", bear: "round", dog: "floppy" }[look.species] ?? "pointy";
}
function earBase(look: ChibiLook): [number, number] {
  const s = earStyle(look);
  if (s === "lop" || s === "floppy") return [96, 122];
  if (s === "long") return [154, 84];
  return [136, 96];
}
function lockTie(look: ChibiLook): [number, number] {
  return look.hair === "ponytail" ? [100, 108] : [96, 150];
}

export function chibiPieces(look: ChibiLook, p: string, outfit: readonly string[] = [], face: Face = {}) {
  const h = look.fur;
  const hd = shade(h, -0.2);
  const hl = shade(h, 0.45);
  const hol = mix(h, "#2b1420", 0.62);
  const sk = look.skin;
  const skd = mix(sk, "#c0566a", 0.22);
  const sol = mix(sk, "#5a2a30", 0.55);
  const ink = "#2e1a24";
  const S = (c: string, w = 4) => `stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
  const wear = new Set(outfit);
  const out: Piece[] = [];
  const add = (id: string, bone: ChibiBone, svg: string | undefined) => {
    if (svg) out.push({ id, bone, svg });
  };
  const J = chibiJoints(look);
  const defs = `<defs>
<linearGradient id="${p}hair" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(h, 0.12)}"/><stop offset="1" stop-color="${shade(h, -0.1)}"/></linearGradient>
<linearGradient id="${p}iris" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${mix(look.eyeColor, "#1a0f1a", 0.55)}"/><stop offset=".55" stop-color="${look.eyeColor}"/><stop offset="1" stop-color="${mix(look.eyeColor, "#bfe6ff", 0.65)}"/></linearGradient>
<clipPath id="${p}face"><path d="${FACE}"/></clipPath></defs>`;
  const H = `fill="url(#${p}hair)"`;

  // Hair -------------------------------------------------------------------------------------
  const BANGS =
    look.tuft === "fringe"
      ? "M84 178C80 114 124 64 200 62C276 64 320 114 316 178Q306 150 292 164Q282 142 266 160Q254 138 236 158Q220 136 200 156Q180 136 164 158Q146 138 134 160Q118 142 108 164Q94 150 84 178Z"
      : "M82 190C78 120 122 64 200 62C278 64 322 120 318 190C312 170 304 150 292 136C288 160 276 172 262 178C262 152 254 132 242 120C236 150 220 166 202 172C204 146 196 126 184 116C176 146 158 164 138 170C142 150 138 134 128 124C118 146 104 166 82 190Z";
  const SIDE = "M84 170C74 222 80 266 100 296C108 264 110 226 112 186Z";
  const BACK: Record<HairStyle, string> = {
    bob: "M200 50C300 50 342 124 340 206C339 254 328 286 308 302L92 302C72 286 61 254 60 206C58 124 100 50 200 50Z",
    long: "M200 50C300 50 342 124 342 212C344 302 334 372 324 414Q304 402 288 416Q270 400 252 412L148 412Q130 400 112 416Q96 402 76 414C66 372 56 302 58 212C58 124 100 50 200 50Z",
    short: "M200 52C296 52 334 120 332 198C332 234 322 258 308 270L92 270C78 258 68 234 68 198C66 120 104 52 200 52Z",
    twintails: "M200 50C300 50 340 124 338 200C337 240 326 268 308 282L92 282C74 268 63 240 62 200C60 124 100 50 200 50Z",
    ponytail: "M200 52C296 52 334 120 332 198C332 234 322 258 308 270L92 270C78 258 68 234 68 198C66 120 104 52 200 52Z",
    buns: "M200 52C296 52 334 120 332 198C332 238 322 262 308 276L92 276C78 262 68 238 68 198C66 120 104 52 200 52Z",
  };
  const buns =
    look.hair === "buns" ? both(`<circle cx="112" cy="92" r="34" ${H} ${S(hol)}/><path d="M92 80Q110 66 128 74" fill="none" stroke="${hl}" stroke-width="5" stroke-linecap="round" opacity=".7"/>`) : "";
  const streak = look.pattern === "eye_patch" ? `<path d="M226 66C252 74 270 96 276 124L262 120C256 100 244 84 226 76Z" fill="${look.accent === "#fff3e4" ? shade(h, 0.5) : shade(h, 0.55)}"/>` : "";
  const shine = `<path d="M118 112Q160 84 200 84Q240 84 282 112" fill="none" stroke="${hl}" stroke-width="7" stroke-linecap="round" stroke-dasharray="26 14" opacity=".75"/>`;
  const strands = `<path d="M200 66C196 96 188 112 184 116M200 66C210 96 236 112 242 120M200 66C170 82 140 104 128 124" fill="none" stroke="${hd}" stroke-width="2.5" opacity=".6"/>`;
  // The face (skin) piece carries the back hair, so both turn with the head.
  const skinShadow = `<g clip-path="url(#${p}face)"><path d="M82 168C120 158 160 186 200 182C240 186 280 158 318 168L318 140L82 140Z" fill="${skd}" opacity=".55"/></g>`;
  const neck = `<path d="M186 270H214V312Q200 318 186 312Z" fill="${sk}" ${S(sol, 3)}/><path d="M186 286Q200 300 214 286V296Q200 306 186 296Z" fill="${skd}" opacity=".6"/>`;
  add("hairBack", "hairBack", `${buns}<path d="${BACK[look.hair]}" ${H} ${S(hol)}/>`);
  add("head", "head", `${neck}<path d="${FACE}" fill="${sk}" ${S(sol)}/>${skinShadow}`);

  // Face -------------------------------------------------------------------------------------
  const expr: Expression = face.expression ?? "neutral";
  add("face", "face", drawFace(look, p, expr, !!face.blink, !!face.talk, ink));

  // Ears (animal), drawn in front of the back hair; hanging ears in front of the side hair.
  const style = earStyle(look);
  const inner = look.pattern === "socks" ? look.accent : look.cheekColor;
  const tip = look.pattern === "socks" ? `fill="${look.accent}"` : "";
  const stripe = look.pattern === "stripes" ? hd : null;
  const EAR: Record<string, string> = {
    pointy: `<path d="M114 110Q116 54 132 30Q162 52 176 86Z" ${H} ${S(hol)}/><path d="M126 96Q128 62 136 46Q154 62 162 86Z" fill="${inner}" opacity=".85"/>${tip ? `<path d="M124 52Q130 38 132 30Q142 38 150 46Q136 44 124 52Z" ${tip}/>` : ""}${stripe ? `<path d="M118 84L140 78M116 98L132 94" stroke="${stripe}" stroke-width="5" stroke-linecap="round"/>` : ""}`,
    perk: `<path d="M112 112Q110 58 130 34Q166 54 178 88Z" ${H} ${S(hol)}/><path d="M124 98Q124 64 134 50Q156 64 164 88Z" fill="${shade(h, 0.4)}"/>`,
    fold: `<path d="M112 110Q114 70 130 56Q162 64 178 90Z" ${H} ${S(hol)}/><path d="M130 56Q140 80 160 84Q160 66 130 56Z" fill="${hd}" ${S(hol, 3)}/>`,
    long: `<g transform="rotate(-12 154 84)"><ellipse cx="154" cy="16" rx="21" ry="68" ${H} ${S(hol)}/><ellipse cx="154" cy="22" rx="10" ry="50" fill="${inner}" opacity=".8"/></g>`,
    lop: `<g transform="rotate(14 96 122)"><ellipse cx="88" cy="186" rx="22" ry="62" ${H} ${S(hol)}/><ellipse cx="90" cy="192" rx="10" ry="44" fill="${inner}" opacity=".7"/></g>`,
    floppy: `<path d="M102 116C70 118 56 186 72 222C84 248 104 220 112 172C116 146 114 118 102 116Z" fill="${hd}" ${S(hol)}/>`,
    round: `<circle cx="124" cy="88" r="28" ${H} ${S(hol)}/><circle cx="127" cy="91" r="15" fill="${inner}" opacity=".75"/>`,
    small: `<circle cx="132" cy="92" r="21" ${H} ${S(hol)}/><circle cx="134" cy="94" r="11" fill="${inner}" opacity=".75"/>`,
  };
  const earSvg = EAR[style] ?? EAR.pointy;
  add("earL", "earL", earSvg);
  add("earR", "earR", mirrorX(earSvg));

  // Front hair (bangs and side locks) rides on the ahoge bone's parent (the head); drawn after the ears.
  const hat = wear.has("hat_straw");
  const front = `<path d="${look.hair === "short" ? "M84 170C78 196 82 214 92 230C98 210 102 196 106 182Z" : SIDE}" ${H} ${S(hol)}/>`;
  const hangingEars = style === "lop" || style === "floppy";
  // Bangs sit in front of standing ears' roots; hanging ears go in front of the bangs.
  const bangs: Piece = { id: "hairFront", bone: "hairFront", svg: `${both(front)}<path d="${BANGS}" ${H} ${S(hol)}/>${strands}${shine}${streak}` };
  if (hangingEars) out.splice(out.length - 2, 0, bangs);
  else out.push(bangs);

  // Ahoge (the anime antenna strand) or spikes.
  if (!hat && (look.tuft === "curl" || look.tuft === "spiky")) {
    add(
      "ahoge",
      "ahoge",
      look.tuft === "curl"
        ? `<path d="M204 64C198 36 214 18 232 22C248 26 244 46 228 44" fill="none" stroke="${hol}" stroke-width="11" stroke-linecap="round"/><path d="M204 64C198 36 214 18 232 22C248 26 244 46 228 44" fill="none" stroke="${shade(h, 0.08)}" stroke-width="6" stroke-linecap="round"/>`
        : `<path d="M176 70L184 34L198 64L206 26L216 64L230 38L232 72Z" ${H} ${S(hol)}/>`,
    );
  }
  if (hat)
    add(
      "hat",
      "hairFront",
      `<g transform="rotate(-6 200 92)"><path d="M132 96Q136 46 200 44Q264 46 268 96Z" fill="#f2cf6b" ${S("#9a7430")}/><path d="M134 82H266" stroke="#ff5d7a" stroke-width="12"/><ellipse cx="200" cy="98" rx="122" ry="22" fill="#f2cf6b" ${S("#9a7430")}/><path d="M100 98Q200 112 300 98" fill="none" stroke="#d9b24f" stroke-width="3"/></g>`,
    );
  if (hat) {
    // A straw hat sits over the bangs; ears poke out in front of it.
    const hatPiece = out.pop()!;
    const ears = out.filter((x) => x.bone === "earL" || x.bone === "earR");
    for (const e of ears) out.splice(out.indexOf(e), 1);
    out.push(hatPiece, ...ears);
  }
  if (wear.has("glasses_round"))
    add(
      "glasses",
      "hairFront",
      `<g fill="#fff" fill-opacity=".15" stroke="#ff3b5c" stroke-width="4.5">${EYES.map(([x, y]) => `<circle cx="${x}" cy="${y + 4}" r="34"/>`).join("")}</g><path d="M182 200Q200 192 218 200" fill="none" stroke="#ff3b5c" stroke-width="4.5" stroke-linecap="round"/>`,
    );

  // Body ---------------------------------------------------------------------------------------
  const top = wear.has("hoodie_mint") ? "#6fe0c0" : wear.has("tee_white") ? "#fbfbf8" : look.outfitColor;
  const topD = shade(top, -0.16);
  const tol = mix(top, "#2b1420", 0.55);
  const bottom = wear.has("skirt_pleated") ? "#ff5c93" : shade(look.outfitColor, -0.35);
  const bol = mix(bottom, "#2b1420", 0.5);
  const legSvg = (x: number) => {
    const shoe = wear.has("sneakers_canvas")
      ? `<ellipse cx="${x}" cy="436" rx="20" ry="11" fill="#ff4d6d" ${S("#8a2038", 3.5)}/><path d="M${x - 18} 440Q${x} 448 ${x + 18} 440" fill="none" stroke="#fff" stroke-width="5"/>`
      : `<ellipse cx="${x}" cy="436" rx="18" ry="10" fill="${shade(look.outfitColor, -0.45)}" ${S("#2b1420", 3)}/><ellipse cx="${x - 5}" cy="432" rx="5" ry="2.5" fill="#fff" opacity=".5"/>`;
    const sock = look.pattern === "socks" ? `<rect x="${x - 11}" y="404" width="22" height="24" rx="6" fill="#ffffff" ${S(sol, 2.5)}/>` : "";
    return `<rect x="${x - 10}" y="${380 + J.up}" width="20" height="${n(56 - J.up)}" rx="10" fill="${sk}" ${S(sol, 3)}/>${sock}${shoe}`;
  };
  add("legL", "legL", legSvg(186));
  add("legR", "legR", legSvg(214));

  const bw = J.bw;
  const sx = (x: number) => n(200 + (x - 200) * bw);
  const u = (y: number) => n(y + J.up);
  let torso = `<path d="M200 ${u(300)}C${sx(234)} ${u(300)} ${sx(250)} ${u(318)} ${sx(252)} ${u(340)}L${sx(256)} ${u(392)}Q200 ${u(402)} ${sx(144)} ${u(392)}L${sx(148)} ${u(340)}C${sx(150)} ${u(318)} ${sx(166)} ${u(300)} 200 ${u(300)}Z" fill="${top}" ${S(tol)}/>`;
  if (wear.has("hoodie_mint"))
    torso += `<path d="M170 ${u(304)}Q200 ${u(330)} 230 ${u(304)}" fill="none" stroke="${topD}" stroke-width="10" stroke-linecap="round"/><path d="M192 ${u(318)}v22M208 ${u(318)}v22" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/><path d="M${sx(166)} ${u(356)}h${n(68 * bw)}l-4 22h${n(-60 * bw)}z" fill="${topD}"/>`;
  else if (wear.has("tee_white"))
    torso += `<path d="M184 ${u(302)}Q200 ${u(316)} 216 ${u(302)}" fill="none" stroke="#e2dad6" stroke-width="4"/><circle cx="200" cy="${u(348)}" r="12" fill="#ff4d5e"/><path d="M194 ${u(348)}l4 4 8-8" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`;
  else
    torso += `<path d="M176 ${u(302)}L200 ${u(326)}L224 ${u(302)}" fill="#fff" ${S(tol, 3)}/><path d="M200 ${u(326)}L188 ${u(318)}L188 ${u(336)}Z M200 ${u(326)}L212 ${u(318)}L212 ${u(336)}Z" fill="${shade(look.outfitColor, -0.3)}" ${S(tol, 2.5)}/><circle cx="200" cy="${u(326)}" r="4" fill="${shade(look.outfitColor, -0.3)}"/>`;
  const bottomSvg = wear.has("skirt_pleated")
    ? `<path d="M${sx(146)} ${u(376)}L${sx(254)} ${u(376)}L${sx(272)} ${u(414)}Q200 ${u(426)} ${sx(128)} ${u(414)}Z" fill="${bottom}" ${S(bol)}/><path d="M${sx(170)} ${u(378)}L${sx(160)} ${u(418)}M${sx(200)} ${u(378)}V${u(422)}M${sx(230)} ${u(378)}L${sx(240)} ${u(418)}" stroke="${shade(bottom, -0.2)}" stroke-width="3"/>`
    : `<path d="M${sx(146)} ${u(378)}L${sx(254)} ${u(378)}L${sx(258)} ${u(406)}L${sx(208)} ${u(406)}L200 ${u(398)}L${sx(192)} ${u(406)}L${sx(142)} ${u(406)}Z" fill="${bottom}" ${S(bol)}/>`;
  add("body", "body", `${bottomSvg}${torso}`);

  const sleeve = top;
  const arm = (side: number) =>
    `<rect x="-11" y="-8" width="22" height="30" rx="11" fill="${sleeve}" ${S(tol, 3.5)}/><rect x="-8" y="18" width="16" height="30" rx="8" fill="${sk}" ${S(sol, 3)}/><circle cx="${side * 1}" cy="50" r="10" fill="${sk}" ${S(sol, 3)}/>`;
  add("armL", "armL", arm(-1));
  add("armR", "armR", arm(1));

  // Tail -----------------------------------------------------------------------------------------
  const tailKind = look.tail !== "default" ? look.tail : ({ cat: "long", bunny: "puff", bear: "nub", dog: "wag" } as Record<string, string>)[look.species];
  const stroked = (d: string, w: number, extra = "") =>
    `<path d="${d}" fill="none" stroke="${hol}" stroke-width="${w + 8}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${shade(h, 0.05)}" stroke-width="${w}" stroke-linecap="round"/>${extra}`;
  const tx = (d: string) => d.replace(/(\d+(\.\d+)?) (\d+(\.\d+)?)/g, (_, a, _b, c) => `${a} ${n(Number(c) + J.up)}`);
  const tailSvg: Record<string, string> = {
    long: stroked(
      tx("M222 396C282 404 304 352 284 304"),
      14,
      (look.pattern === "stripes" ? tx(`<path d="M296 356l-16 2M296 334l-16 -2" stroke="${hd}" stroke-width="5" stroke-linecap="round"/>`) : "") +
        (look.pattern === "socks" ? `<circle cx="284" cy="${u(306)}" r="7" fill="${look.accent}"/>` : ""),
    ),
    curl: stroked(tx("M222 392C266 396 282 356 266 334C254 318 234 330 242 346C248 356 262 350 260 340"), 12),
    plume: stroked(tx("M222 394C268 392 290 356 282 314"), 22, `<circle cx="282" cy="${u(316)}" r="11" fill="${look.accent}"/>`),
    wag: stroked(tx("M222 396C250 396 266 382 270 360"), 12),
    puff: `<circle cx="244" cy="${u(398)}" r="20" fill="#fff" ${S(hol, 3.5)}/><circle cx="238" cy="${u(392)}" r="6" fill="#fff" opacity=".8"/>`,
    nub: `<circle cx="236" cy="${u(400)}" r="13" ${H} ${S(hol, 3.5)}/>`,
  };
  add("tail", "tail", tailSvg[tailKind] ?? tailSvg.wag);

  // Hair locks (twin tails, ponytail) swing on their own bones.
  const LOCK = "M96 140C44 170 34 258 54 328C62 358 74 372 70 394C98 372 104 332 96 292C88 244 96 194 116 164Z";
  const tie = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="9" fill="${look.outfitColor}" ${S(tol, 3)}/>`;
  if (look.hair === "twintails") {
    add("lockL", "lockL", `<path d="${LOCK}" ${H} ${S(hol)}/>${tie(100, 150)}`);
    add("lockR", "lockR", mirrorX(`<path d="${LOCK}" ${H} ${S(hol)}/>${tie(100, 150)}`));
  } else if (look.hair === "ponytail") {
    add("lockR", "lockR", mirrorX(`<path d="M104 104C40 124 28 226 50 302C58 330 56 352 48 372C82 352 90 312 84 272C78 222 92 150 122 122Z" ${H} ${S(hol)}/>${tie(104, 110)}`));
  }

  // Draw order: back locks, tail, legs, body, left arm, the head group (in the order built above), right arm.
  const rank = (b: ChibiBone) => (HEAD_GROUP.has(b) ? 5 : ({ hairBack: 0, lockL: 0, lockR: 0, tail: 1, legL: 2, legR: 2, body: 3, armL: 4, armR: 6, emote: 7 } as Record<string, number>)[b]);
  const pieces = out.map((x, i) => ({ x, i })).sort((a, b) => rank(a.x.bone) - rank(b.x.bone) || a.i - b.i).map((o) => o.x);
  return { defs, pieces };

}

/** Eyes, brows, nose, mouth and cheeks for one expression. */
function drawFace(look: ChibiLook, p: string, expr: Expression, blink: boolean, talk: boolean, ink: string): string {
  const ek = 1 + 0.5 * clamp1(look.morphs.eye_size);
  const cr = clamp1(look.morphs.cheek_roundness);
  const lash = ink;
  const closed = blink || expr === "joy" || expr === "calm";
  const eye = ([x, y]: [number, number], i: number) => {
    const side = i ? 1 : -1;
    const g = (s: string) => `<g transform="translate(${x} ${y}) scale(${n(ek)}) translate(${-x} ${-y})">${s}</g>`;
    if (expr === "dizzy")
      return g(`<path d="M${x} ${y}m-2 0a2 2 0 1 1 4 0a6 6 0 1 1 -12 0a10 10 0 1 1 20 0a14 14 0 1 1 -28 0" fill="none" stroke="${lash}" stroke-width="3.5" stroke-linecap="round"/>`);
    if (closed) {
      const happyArc = `<path d="M${x - 20} ${y + 6}Q${x} ${y - 16} ${x + 20} ${y + 6}" fill="none" stroke="${lash}" stroke-width="5.5" stroke-linecap="round"/>`;
      const shut = `<path d="M${x - 22} ${y + 2}Q${x} ${y + 14} ${x + 22} ${y + 2}" fill="none" stroke="${lash}" stroke-width="5" stroke-linecap="round"/><path d="M${x + side * 22} ${y + 2}l${side * 6} -4" stroke="${lash}" stroke-width="4" stroke-linecap="round"/>`;
      return g(expr === "joy" ? happyArc : shut);
    }
    const sleepy = look.eyes === "sleepy" && expr !== "surprise";
    const small = expr === "surprise";
    const ry = small ? 30 : 31;
    const irisR = small ? [9, 11] : [19, 24];
    const lift = expr === "curious" && i === 1 ? 1.1 : 1;
    const lid = sleepy ? `<path d="M${x - 27} ${y - 4}Q${x} ${y - 14} ${x + 27} ${y - 4}L${x + 27} ${y - 36}L${x - 27} ${y - 36}Z" fill="${look.skin}"/>` : "";
    const glints =
      look.eyes === "star"
        ? `<path d="M${x - 7} ${y - 16}l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#fff"/><circle cx="${x + 8}" cy="${y + 12}" r="3.5" fill="#fff"/>`
        : look.eyes === "sparkle"
          ? `<ellipse cx="${x - 7}" cy="${y - 9}" rx="8" ry="10" fill="#fff"/><circle cx="${x + 9}" cy="${y + 11}" r="4.5" fill="#fff"/><circle cx="${x + 10}" cy="${y - 12}" r="2.5" fill="#fff"/><path d="M${x - 12} ${y + 18}Q${x} ${y + 24} ${x + 12} ${y + 18}" fill="none" stroke="#fff" stroke-width="2.5" opacity=".7"/>`
          : `<ellipse cx="${x - 7}" cy="${y - 9}" rx="7" ry="9" fill="#fff"/><circle cx="${x + 8}" cy="${y + 11}" r="3.5" fill="#fff"/>`;
    const tears = expr === "sadness" ? `<path d="M${x - 16} ${y + 22}Q${x} ${y + 30} ${x + 16} ${y + 22}" fill="none" stroke="#8fd3ff" stroke-width="4" stroke-linecap="round" opacity=".9"/>` : "";
    return g(
      `<g transform="translate(${x} ${y}) scale(1 ${lift}) translate(${-x} ${-y})">` +
        `<ellipse cx="${x}" cy="${y + 2}" rx="25" ry="${ry}" fill="#fff" stroke="${lash}" stroke-width="1.5"/>` +
        `<ellipse cx="${x}" cy="${y + 6}" rx="${irisR[0]}" ry="${irisR[1]}" fill="url(#${p}iris)"/>` +
        `<ellipse cx="${x}" cy="${y + 8}" rx="${irisR[0] * 0.45}" ry="${irisR[1] * 0.45}" fill="${mix(look.eyeColor, "#0a0610", 0.7)}"/>` +
        glints +
        lid +
        `<path d="M${x - 27} ${y - (sleepy ? 6 : 14)}Q${x} ${y - (sleepy ? 16 : 34)} ${x + 27} ${y - (sleepy ? 6 : 14)}" fill="none" stroke="${lash}" stroke-width="6" stroke-linecap="round"/>` +
        `<path d="M${x + side * 26} ${y - (sleepy ? 7 : 16)}l${side * 8} -6" stroke="${lash}" stroke-width="4" stroke-linecap="round"/>` +
        `<path d="M${x - 10} ${y + 32}Q${x} ${y + 34} ${x + 10} ${y + 32}" fill="none" stroke="${lash}" stroke-width="2" opacity=".5"/>` +
        tears +
        `</g>`,
    );
  };
  const brow = ([x, y]: [number, number], i: number) => {
    const side = i ? 1 : -1;
    const by = y - 40 - (expr === "surprise" ? 8 : 0);
    // Positive tilt lowers the outer end: soft, raised inner brows read as gentle (sad when strong).
    const tilt = expr === "sadness" ? side * 6 : expr === "curious" && i === 1 ? -6 : expr === "calm" || expr === "surprise" ? 0 : side * 1.5;
    return `<path d="M${x - 12} ${by - tilt}Q${x} ${by - 5} ${x + 12} ${by + tilt}" fill="none" stroke="${mix(look.fur, "#2b1420", 0.55)}" stroke-width="3.5" stroke-linecap="round"/>`;
  };
  // Cheeks: blush, blush lines, freckles; rounder cheeks make the blush larger.
  const bk = 1 + 0.35 * cr;
  const blush = both(
    `<ellipse cx="136" cy="246" rx="${n(20 * bk)}" ry="${n(10 * bk)}" fill="${look.cheekColor}" opacity="${expr === "joy" || expr === "calm" ? 0.75 : 0.55}"/>` +
      `<path d="M126 242l-5 8M134 242l-5 8M142 242l-5 8" stroke="${mix(look.cheekColor, "#c0306a", 0.4)}" stroke-width="2.2" stroke-linecap="round" opacity=".7"/>`,
  );
  const freckles = both(`<g fill="${mix(look.skin, "#7a3a2a", 0.4)}"><circle cx="128" cy="240" r="2.5"/><circle cx="138" cy="246" r="2.5"/><circle cx="146" cy="238" r="2.5"/></g>`);
  const cheeks = look.cheeks === "freckle" ? freckles : look.cheeks === "none" && expr !== "joy" ? "" : blush;
  const nose =
    look.nose === "button"
      ? `<ellipse cx="200" cy="236" rx="4" ry="3" fill="${mix(look.skin, "#c0566a", 0.45)}"/>`
      : look.nose === "triangle"
        ? `<path d="M196 232h8l-4 6z" fill="${mix(look.skin, "#c0566a", 0.45)}"/>`
        : `<path d="M199 232l3 6" stroke="${mix(look.skin, "#9a4a50", 0.5)}" stroke-width="2.5" stroke-linecap="round"/>`;
  const MOUTH = "#8a2a3e";
  const openSmile = `<path d="M188 254Q200 252 212 254Q210 270 200 272Q190 270 188 254Z" fill="${MOUTH}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/><path d="M192 266Q200 260 208 266Q200 272 192 266Z" fill="#ff8aa0"/>`;
  const MOUTHS: Record<string, string> = {
    grin: openSmile,
    smile: `<path d="M190 256Q200 264 210 256" fill="none" stroke="${ink}" stroke-width="3.5" stroke-linecap="round"/>`,
    w: `<path d="M186 254Q193 262 200 255Q207 262 214 254" fill="none" stroke="${ink}" stroke-width="3.2" stroke-linecap="round"/>`,
    fang: `<path d="M186 254Q193 262 200 255Q207 262 214 254" fill="none" stroke="${ink}" stroke-width="3.2" stroke-linecap="round"/><path d="M204 257l3 7 3-6z" fill="#fff" stroke="${ink}" stroke-width="1.5" stroke-linejoin="round"/>`,
    tiny: `<ellipse cx="200" cy="258" rx="4" ry="4.5" fill="${MOUTH}"/>`,
  };
  let mouth = MOUTHS[look.mouth] ?? openSmile;
  if (expr === "joy") mouth = `<path d="M184 252Q200 250 216 252Q214 276 200 278Q186 276 184 252Z" fill="${MOUTH}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/><path d="M190 270Q200 262 210 270Q200 278 190 270Z" fill="#ff8aa0"/>`;
  if (expr === "surprise") mouth = `<ellipse cx="200" cy="262" rx="8" ry="10" fill="${MOUTH}" stroke="${ink}" stroke-width="2.5"/>`;
  if (expr === "sadness") mouth = `<path d="M190 264Q195 256 200 260Q205 256 210 264" fill="none" stroke="${ink}" stroke-width="3.2" stroke-linecap="round"/>`;
  if (expr === "curious") mouth = `<ellipse cx="206" cy="260" rx="4.5" ry="5" fill="${MOUTH}"/>`;
  if (expr === "calm") mouth = MOUTHS.smile;
  if (expr === "dizzy") mouth = `<path d="M186 260q4.5 -6 9 0t9 0t9 0" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`;
  if (talk && expr !== "joy" && expr !== "surprise") mouth = openSmile;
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
  const hs = HEAD_SHAPE[look.head];
  const hx = hs[0] * (1 + 0.16 * clamp1(look.morphs.head_width));
  const headT = `translate(0 ${n(J.up)}) translate(200 190) scale(${n(hx)} ${n(hs[1])}) translate(-200 -190)`;
  const want = (b: ChibiBone) => !opts.bones || opts.bones.includes(b);
  const headBones = new Set<ChibiBone>(["hairBack", "lockL", "lockR", ...HEAD_GROUP]);
  // Each piece: rest pose, then motion groups the live stage moves (root > head > the piece's own bone).
  const body = pieces
    .filter((x) => want(x.bone))
    .map((x) => {
      const inner = `<g data-move="${x.bone}"><g data-layer="${x.id}" data-bone="${x.bone}">${x.svg}</g></g>`;
      if (x.bone === "armL" || x.bone === "armR") {
        const [ax, ay] = x.bone === "armL" ? J.shoulderL : J.shoulderR;
        return `<g transform="translate(${n(ax)} ${n(ay)}) rotate(${x.bone === "armL" ? 10 : -10})">${inner}</g>`;
      }
      return headBones.has(x.bone) ? `<g data-move="neck"><g transform="${headT}">${inner}</g></g>` : inner;
    })
    .join("");
  const emote = opts.emote && want("emote") ? `<g data-move="emote"><g data-layer="emote" data-bone="emote">${emoteSvg(opts.emote, J.emote)}</g></g>` : "";
  const shadow = opts.shadow === false || opts.bones ? "" : `<ellipse cx="200" cy="444" rx="80" ry="11" fill="#7a3456" opacity=".16"/>`;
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

export const WEARABLES_CHIBI = ["tee_white", "hoodie_mint", "skirt_pleated", "hat_straw", "glasses_round", "sneakers_canvas"];

interface Reaction {
  expression: Expression;
  emote: Emote;
  motion: "wave" | "jump" | "tilt" | "hop";
  seconds: number;
}
const REACTIONS: Reaction[] = [
  { expression: "joy", emote: "sparkle", motion: "wave", seconds: 1.8 },
  { expression: "surprise", emote: "exclaim", motion: "jump", seconds: 1.3 },
  { expression: "curious", emote: "question", motion: "tilt", seconds: 1.6 },
  { expression: "joy", emote: "heart", motion: "hop", seconds: 1.6 },
  { expression: "calm", emote: "note", motion: "tilt", seconds: 1.8 },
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
  let reaction: Reaction | null = null;
  let reactStart = -10;
  let nextBlink = 2;
  let blinking = false;
  let earTwitch = -10;
  const face: Face & { emote: Emote | null } = { expression: "neutral", blink: false, talk: false, emote: null };
  const t0 = performance.now();
  const still = !!opts.reducedMotion;
  const springs = { neck: new Spring(60, 8), ear: new Spring(120, 7), hair: new Spring(50, 5), tail: new Spring(40, 4), ahoge: new Spring(140, 5) };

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
    reaction = REACTIONS[nextReaction++ % REACTIONS.length];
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

    // Face: reaction expression and emote, otherwise neutral with blinks.
    blinking = !active && t > nextBlink && t < nextBlink + 0.13;
    if (t > nextBlink + 0.13) nextBlink = t + 2 + Math.random() * 3;
    face.expression = active?.expression ?? "neutral";
    face.emote = active ? active.emote : null;
    face.blink = blinking;
    draw();

    const breathe = still ? 0 : Math.sin(t * 2.2);
    // Root: squash and stretch, anticipation before jumps.
    let y = 0;
    let sx = 1 + breathe * 0.008;
    let sy = 1 - breathe * 0.01;
    let headTilt = still ? 0 : Math.sin(t * 1.1) * 2;
    let armR = -10 - breathe * 2;
    let armL = 10 + breathe * 2;
    if (active && !still) {
      const p = w / active.seconds;
      if (active.motion === "jump" || active.motion === "hop") {
        const hops = active.motion === "hop" ? 2 : 1;
        const local = (p * hops) % 1;
        if (local < 0.18) {
          const q = local / 0.18; // anticipation: crouch
          sy = 1 - 0.12 * Math.sin(q * Math.PI * 0.5);
          sx = 1 + 0.08 * Math.sin(q * Math.PI * 0.5);
        } else if (local < 0.8) {
          const q = (local - 0.18) / 0.62; // airborne: stretch then round
          y = -Math.sin(q * Math.PI) * (active.motion === "jump" ? 46 : 30);
          sy = 1 + 0.1 * Math.cos(q * Math.PI);
          sx = 1 - 0.06 * Math.cos(q * Math.PI);
        } else {
          const q = (local - 0.8) / 0.2; // landing squash
          sy = 1 - 0.1 * Math.sin(q * Math.PI);
          sx = 1 + 0.07 * Math.sin(q * Math.PI);
        }
        armL = active.motion === "jump" ? 70 : 40;
        armR = active.motion === "jump" ? -70 : -40;
      } else if (active.motion === "wave") {
        armR = -150 + Math.sin(w * 13) * 22;
        headTilt = 6;
      } else {
        headTilt = 14 * Math.sin(Math.min(1, p * 4) * Math.PI * 0.5);
        armL = 30;
      }
    }
    set("root", `translate(0 ${n(y)}) translate(200 ${GROUND}) scale(${n(sx)} ${n(sy)}) translate(-200 ${-GROUND})`);
    // Followers lag on springs: they swing opposite to the head's motion and bounce with the body.
    const neck = springs.neck.step(headTilt, dt);
    const [nx, ny] = J.neck;
    set("neck", `rotate(${n(neck)} ${nx} ${ny})`);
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
    const tail = springs.tail.step((still ? 0 : Math.sin(t * 1.6) * 10) + (active?.expression === "joy" ? Math.sin(t * 12) * 14 : 0), dt);
    set("tail", `rotate(${n(tail)} ${J.tail[0]} ${J.tail[1]})`);
    set("armL", `rotate(${n(armL - 10)})`);
    set("armR", `rotate(${n(armR + 10)})`);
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

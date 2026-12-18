/**
 * 2D layered character: the look drawn as stacked SVG layers (back to front), the format a 2D illustrator
 * would deliver. Every look slot (ears, eyes, mouth, cheeks, nose, coat pattern, tail, tuft, head and body
 * shape, shape sliders) and every wearable is one layer, so a saved look needs no change to be drawn this way.
 *
 * The art here is drawn in code to prove the structure; shipping art replaces the drawings, not the slots.
 * The stage animates by moving bones (breathing, head bob, tail sway, blinking, a wave); a production rig
 * (Live2D, Spine) would bend the layers as meshes instead.
 */
import type { AnimalLook } from "./animal";
import { type DnaLike, dnaLook } from "./dnaLook";

export type Look2D = Required<Omit<AnimalLook, "morphs">> & { morphs: NonNullable<AnimalLook["morphs"]> };

export interface Layer {
  id: string;
  bone: "tail" | "body" | "armL" | "armR" | "head";
  svg: string;
}

/** Wearables this renderer can draw (the same catalog SKUs as the 3D avatar). */
export const WEARABLES_2D = ["tee_white", "hoodie_mint", "skirt_pleated", "hat_straw", "glasses_round", "sneakers_canvas"];

const SPECIES_FUR: Record<string, { fur: string; belly: string; nose: string; cheek: string; eye: string }> = {
  cat: { fur: "#ffb36b", belly: "#fff3e4", nose: "#ff6f91", cheek: "#ff9bb8", eye: "#3b2a3f" },
  bunny: { fur: "#cdb8ff", belly: "#fff4fa", nose: "#ff7aa8", cheek: "#ffa3c7", eye: "#33284a" },
  bear: { fur: "#c98d5f", belly: "#f7e2c6", nose: "#3a2a2a", cheek: "#ff9f9f", eye: "#2e2226" },
  dog: { fur: "#f2c27b", belly: "#fff6e8", nose: "#2d2326", cheek: "#ffa8a8", eye: "#2c2430" },
};

/** The 2D look for a saved CharacterDNA (null for a species this renderer does not know). */
export function dnaLook2D(dna: DnaLike): Look2D | null {
  const a = dnaLook(dna);
  return a ? toLook2D(a) : null;
}

/** Any animal look (assembled, or the older fur/pattern presets) with species defaults filled in. */
export function toLook2D(a: AnimalLook): Look2D {
  const d = SPECIES_FUR[a.species];
  return {
    species: a.species,
    fur: a.fur ?? d.fur,
    accent: a.accent ?? d.belly,
    pattern: a.pattern ?? "solid",
    ears: a.ears ?? "default",
    eyes: a.eyes ?? "round",
    tuft: a.tuft ?? "none",
    eyeColor: a.eyeColor ?? d.eye,
    mouth: a.mouth ?? "grin",
    cheeks: a.cheeks ?? "none",
    cheekColor: a.cheekColor ?? d.cheek,
    nose: a.nose ?? "default",
    noseColor: a.noseColor ?? d.nose,
    tail: a.tail ?? "default",
    body: a.body ?? "default",
    head: a.head ?? "default",
    morphs: a.morphs ?? {},
  };
}

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
export function mix(a: string, b: string, t: number): string {
  const x = hex(a);
  const y = hex(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}
function lightness(c: string): number {
  const [r, g, b] = hex(c).map((v) => v / 255);
  return (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
}
const shade = (c: string, t: number) => (t < 0 ? mix(c, "#2b1420", -t) : mix(c, "#ffffff", t));
const mirror = (s: string) => `${s}<g transform="translate(400 0) scale(-1 1)">${s}</g>`;
const clamp1 = (v: number | undefined) => Math.max(-1, Math.min(1, v ?? 0));
const n = (v: number) => +v.toFixed(3);

const HEAD = "M200 86C294 86 334 140 334 200C334 264 280 300 200 300C120 300 66 264 66 200C66 140 106 86 200 86Z";
const BODY = "M200 268C254 268 272 326 270 368C268 410 246 428 200 428C154 428 132 410 130 368C128 326 146 268 200 268Z";
const TOP = "M200 270C254 270 271 326 270 362Q268 390 262 396L138 396Q132 390 130 362C129 326 146 270 200 270Z";
const EYES: [number, number][] = [[150, 204], [250, 204]];
const HEAD_SHAPE = { default: [1, 1], round: [0.96, 1.02], bean: [1.1, 0.92] } as const;
const BODY_WIDTH = { default: 1, round: 1.12, slim: 0.86 } as const;
const GROUND = 428;

/** Where the moving parts sit for this look (body shape and sliders move the shoulders and the neck). */
export function rigOf(look: Look2D) {
  const bx = BODY_WIDTH[look.body];
  const by = 1 + 0.3 * clamp1(look.morphs.body_height);
  const neck = -(by - 1) * (GROUND - 268); // a taller body lifts the head
  return { bx, by, neck, shoulderL: [200 - 52 * bx, GROUND - 128 * by], shoulderR: [200 + 52 * bx, GROUND - 128 * by] };
}

export interface FaceOpts {
  happy?: boolean;
  blink?: boolean;
  talk?: boolean;
}

export function layers(look: Look2D, p: string, outfit: readonly string[] = [], opts: FaceOpts = {}) {
  const f = look.fur;
  const b = look.accent;
  const ck = look.cheekColor;
  const darkFur = lightness(f) < 0.42;
  const ol = darkFur ? "#160910" : mix(f, "#3b1d2c", 0.68);
  const dk = darkFur ? shade(f, 0.3) : shade(f, -0.3); // markings: darker fur, or lighter on very dark fur
  const Sw = (w: number) => `stroke="${ol}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
  const S = Sw(5);
  const F = `fill="url(#${p}fur)"`;
  const socks = look.pattern === "socks";
  const wear = new Set(outfit);
  const out: Layer[] = [];
  const add = (id: string, bone: Layer["bone"], svg: string | undefined) => {
    if (svg) out.push({ id, bone, svg });
  };
  const defs = `<defs>
<linearGradient id="${p}fur" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(f, 0.16)}"/><stop offset="1" stop-color="${shade(f, -0.07)}"/></linearGradient>
<linearGradient id="${p}eye" x1="0" y1="0" x2="0" y2="1"><stop offset=".35" stop-color="${look.eyeColor}"/><stop offset="1" stop-color="${mix(look.eyeColor, "#8fb8ff", 0.6)}"/></linearGradient>
<clipPath id="${p}hc"><path d="${HEAD}"/></clipPath><clipPath id="${p}bc"><path d="${BODY}"/></clipPath></defs>`;

  // Tail ------------------------------------------------------------------------------------
  const species = look.species;
  const tail = look.tail !== "default" ? look.tail : ({ cat: "long", bunny: "puff", bear: "nub", dog: "wag" } as const)[species];
  const stroked = (d: string, w: number, color: string) =>
    `<path d="${d}" fill="none" stroke="${ol}" stroke-width="${w + 10}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>`;
  if (tail === "long") {
    let tip = "";
    if (socks) tip = `<circle cx="306" cy="298" r="10" fill="${b}"/>`;
    if (look.pattern === "stripes") tip = `<path d="M318 340l-20 4M322 318l-20 2" stroke="${dk}" stroke-width="6" stroke-linecap="round"/>`;
    add("tail", "tail", stroked("M250 400C322 412 340 336 306 296", 20, shade(f, 0.05)) + tip);
  } else if (tail === "curl") {
    add("tail", "tail", stroked("M250 392C302 398 320 350 302 324C288 306 262 320 272 340C280 354 298 346 294 334", 17, shade(f, 0.05)));
  } else if (tail === "wag") {
    add("tail", "tail", stroked("M250 398C282 398 298 380 302 356", 16, shade(f, 0.05)));
  } else if (tail === "plume") {
    add("tail", "tail", stroked("M248 396C304 394 326 352 314 302", 30, shade(f, 0.05)) + `<circle cx="314" cy="304" r="15" fill="${b}"/>`);
  } else if (tail === "puff") {
    add("tail", "tail", `<circle cx="290" cy="392" r="25" fill="${b}" ${S}/><circle cx="283" cy="384" r="7" fill="#fff" opacity=".7"/>`);
  } else {
    add("tail", "tail", `<circle cx="262" cy="402" r="17" ${F} ${S}/>`);
  }

  // Body ------------------------------------------------------------------------------------
  const footFill = socks ? b : `url(#${p}fur)`;
  add(
    "feet",
    "body",
    [164, 236]
      .map((x) =>
        wear.has("sneakers_canvas")
          ? `<ellipse cx="${x}" cy="428" rx="35" ry="21" fill="#ff4d6d" ${S}/><path d="M${x - 33} 436Q${x} 452 ${x + 33} 436" fill="none" stroke="#fff" stroke-width="7"/><path d="M${x - 10} 418h20" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`
          : `<ellipse cx="${x}" cy="430" rx="32" ry="19" fill="${footFill}" ${S}/><path d="M${x - 8} 438v-6M${x + 8} 438v-6" stroke="${ol}" stroke-width="3" stroke-linecap="round" opacity=".5"/>`,
      )
      .join(""),
  );
  add("body", "body", `<path d="${BODY}" ${F} ${S}/><g clip-path="url(#${p}bc)"><ellipse cx="200" cy="280" rx="80" ry="20" fill="${dk}" opacity=".28"/></g>`);
  add("belly", "body", `<ellipse cx="200" cy="372" rx="47" ry="41" fill="${b}"/>`);
  const bodyPattern = look.pattern === "stripes" ? mirror(`<path d="M128 322L166 330L130 340Z M128 356L162 362L132 372Z" fill="${dk}"/>`) : undefined;
  if (bodyPattern) add("bodyPattern", "body", `<g clip-path="url(#${p}bc)">${bodyPattern}</g>`);
  let sleeve: string | undefined;
  if (wear.has("hoodie_mint")) {
    const c = "#6fe0c0";
    const d = shade(c, -0.18);
    sleeve = c;
    add(
      "top",
      "body",
      `<ellipse cx="200" cy="284" rx="80" ry="26" fill="${d}" ${S}/><path d="${TOP}" fill="${c}" ${S}/><path d="M134 384H266" stroke="${d}" stroke-width="12"/><path d="M168 350h64q7 0 6 8l-5 22h-66l-5-22q-1-8 6-8z" fill="${d}"/><path d="M190 294v30M210 294v30" stroke="#fff" stroke-width="4" stroke-linecap="round"/><circle cx="190" cy="326" r="4" fill="#fff"/><circle cx="210" cy="326" r="4" fill="#fff"/>`,
    );
  } else if (wear.has("tee_white")) {
    sleeve = "#fbfbf8";
    add("top", "body", `<path d="${TOP}" fill="#fbfbf8" ${S}/><path d="M176 278Q200 296 224 278" fill="none" stroke="#e4ddd8" stroke-width="5"/><circle cx="200" cy="334" r="15" fill="#ff4d5e"/><path d="M193 334l5 5 9-10" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  if (wear.has("skirt_pleated")) {
    add(
      "bottom",
      "body",
      `<path d="M138 362L262 362L286 414Q200 432 114 414Z" fill="#ff5c93" ${S}/><path d="M160 364L150 418M186 364L182 424M214 364L218 424M240 364L250 418" stroke="${shade("#ff5c93", -0.2)}" stroke-width="3"/>`,
    );
  }

  const paw = socks ? b : `url(#${p}fur)`;
  const arm = `<rect x="-17" y="-6" width="34" height="62" rx="17" ${F} ${S}/>${sleeve ? `<path d="M-17 11a17 17 0 0 1 34 0v20h-34z" fill="${sleeve}" ${S}/>` : ""}<circle cx="0" cy="52" r="17" fill="${paw}" ${S}/>`;
  add("armL", "armL", arm);
  add("armR", "armR", arm);

  // Head ------------------------------------------------------------------------------------
  const earStyle =
    look.ears !== "default"
      ? look.ears
      : ({ cat: "pointy", bunny: "long", bear: "round", dog: "floppy" } as const)[species];
  const EAR: Record<string, { back?: string; front?: string }> = {
    pointy: { back: mirror(`<path d="M106 142Q90 66 112 46Q148 58 180 100Z" ${F} ${S}/><path d="M116 124Q108 80 120 68Q142 78 162 102Z" fill="${ck}" opacity=".85"/>`) },
    perk: { back: mirror(`<path d="M108 140Q96 62 118 44Q150 60 178 100Z" ${F} ${S}/><path d="M118 122Q112 78 124 66Q144 80 160 102Z" fill="${shade(f, 0.35)}"/>`) },
    fold: { back: mirror(`<path d="M108 138Q100 92 118 76Q150 82 178 104Z" ${F} ${S}/><path d="M118 78Q126 104 148 102Q150 88 118 78Z" fill="${shade(f, -0.12)}" ${Sw(3.5)}/>`) },
    round: { back: mirror(`<circle cx="104" cy="112" r="38" ${F} ${S}/><circle cx="108" cy="116" r="21" fill="${ck}" opacity=".75"/>`) },
    small: { back: mirror(`<circle cx="114" cy="112" r="26" ${F} ${S}/><circle cx="117" cy="115" r="13" fill="${ck}" opacity=".75"/>`) },
    long: { back: mirror(`<g transform="rotate(-10 158 118)"><ellipse cx="158" cy="40" rx="26" ry="74" ${F} ${S}/><ellipse cx="158" cy="48" rx="12" ry="54" fill="${ck}" opacity=".8"/></g>`) },
    lop: { front: mirror(`<g transform="rotate(18 98 140)"><ellipse cx="96" cy="206" rx="26" ry="66" ${F} ${S}/><ellipse cx="98" cy="214" rx="12" ry="48" fill="${ck}" opacity=".7"/></g>`) },
    floppy: { front: mirror(`<path d="M106 116C60 120 44 204 68 240C86 264 114 228 124 170C128 146 122 120 106 116Z" fill="${shade(f, -0.14)}" ${S}/>`) },
  };
  const ear = EAR[earStyle] ?? EAR.pointy;
  add("earsBack", "head", ear.back);
  add("head", "head", `<path d="${HEAD}" ${F} ${S}/><path d="M118 142Q148 106 196 102" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" opacity=".45"/>`);
  const headPattern =
    look.pattern === "stripes"
      ? [176, 200, 224].map((x) => `<path d="M${x - 10} 86L${x + 10} 86L${x} ${x === 200 ? 140 : 124}Z" fill="${dk}"/>`).join("") +
        mirror(`<path d="M64 186L106 196L64 208Z M68 226L102 230L74 244Z" fill="${dk}"/>`)
      : look.pattern === "eye_patch"
        ? `<ellipse cx="256" cy="198" rx="50" ry="44" fill="${dk}" opacity=".85"/>`
        : undefined;
  if (headPattern) add("headPattern", "head", `<g clip-path="url(#${p}hc)">${headPattern}</g>`);
  const muzzle = species === "dog" || species === "bear";
  if (muzzle) add("muzzle", "head", `<ellipse cx="200" cy="248" rx="40" ry="27" fill="${b}"/>`);
  const cr = clamp1(look.morphs.cheek_roundness);
  const crx = n(22 * (1 + 0.35 * cr));
  if (look.cheeks === "blush")
    add("cheeks", "head", mirror(`<ellipse cx="114" cy="242" rx="${crx}" ry="${n(13 * (1 + 0.35 * cr))}" fill="${ck}" opacity=".8"/><circle cx="108" cy="238" r="3" fill="#fff" opacity=".8"/>`));
  else if (look.cheeks === "freckle")
    add("cheeks", "head", mirror(`<g fill="${mix(f, "#6a3a2a", 0.5)}"><circle cx="106" cy="238" r="3"/><circle cx="118" cy="244" r="3"/><circle cx="128" cy="236" r="3"/></g>`));
  const ek = 1 + 0.6 * clamp1(look.morphs.eye_size);
  const eye = ([x, y]: [number, number], i: number) => {
    const scale = (s: string) => `<g transform="translate(${x} ${y}) scale(${n(ek)}) translate(${-x} ${-y})">${s}</g>`;
    if (opts.happy || look.eyes === "sleepy") {
      const happy = `<path d="M${x - 18} ${y + 6}Q${x} ${y - 16} ${x + 18} ${y + 6}" fill="none" stroke="${ol}" stroke-width="6.5" stroke-linecap="round"/>`;
      const sleepy = `<path d="M${x - 18} ${y}Q${x} ${y + 13} ${x + 18} ${y}" fill="none" stroke="${ol}" stroke-width="6" stroke-linecap="round"/><path d="M${x + (i ? 18 : -18)} ${y}l${i ? 6 : -6} -5" stroke="${ol}" stroke-width="4" stroke-linecap="round"/>`;
      return scale(opts.happy ? happy : sleepy);
    }
    const ball = `<ellipse cx="${x}" cy="${y}" rx="22" ry="27" fill="url(#${p}eye)"/>`;
    const glints =
      look.eyes === "star"
        ? `<path d="M${x - 7} ${y - 21}l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#fff"/><circle cx="${x + 8}" cy="${y + 10}" r="3.6" fill="#fff"/>`
        : look.eyes === "sparkle"
          ? `<circle cx="${x - 6}" cy="${y - 9}" r="10" fill="#fff"/><circle cx="${x + 9}" cy="${y + 9}" r="4.5" fill="#fff"/><circle cx="${x + 10}" cy="${y - 12}" r="2.5" fill="#fff"/><path d="M${x - 14} ${y + 14}Q${x} ${y + 24} ${x + 14} ${y + 14}" fill="none" stroke="#fff" stroke-width="2.5" opacity=".6"/>`
          : `<circle cx="${x - 7}" cy="${y - 10}" r="8.5" fill="#fff"/><circle cx="${x + 8}" cy="${y + 10}" r="3.6" fill="#fff"/>`;
    const shut = opts.blink ? ` transform="translate(${x} ${y}) scale(1 .1) translate(${-x} ${-y})"` : "";
    return scale(`<g class="eye" data-c="${x},${y}"${shut}>${ball}${glints}</g>`);
  };
  add("eyes", "head", EYES.map(eye).join(""));
  const nc = look.noseColor;
  const noseSvg =
    look.nose === "button"
      ? `<ellipse cx="200" cy="236" rx="11" ry="9" fill="${nc}" ${Sw(3)}/><circle cx="196" cy="233" r="3" fill="#fff" opacity=".7"/>`
      : look.nose === "triangle"
        ? `<path d="M188 230H212L200 246Z" fill="${nc}" ${Sw(3)}/>`
        : muzzle
          ? `<path d="M185 232Q200 222 215 232Q212 246 200 249Q188 246 185 232Z" fill="${nc}" ${Sw(3)}/><ellipse cx="195" cy="231" rx="5" ry="2.5" fill="#fff" opacity=".6"/>`
          : `<path d="M190 234Q200 228 210 234Q207 242 200 245Q193 242 190 234Z" fill="${nc}" ${Sw(2.5)}/>`;
  add("nose", "head", noseSvg);
  const my = muzzle ? 4 : 0;
  const w = `<path d="M183 ${251 + my}Q191 ${262 + my} 200 ${252 + my}Q209 ${262 + my} 217 ${251 + my}" fill="none" stroke="${ol}" stroke-width="4" stroke-linecap="round"/>`;
  const grin = `<path d="M182 ${253 + my}Q200 ${280 + my} 218 ${253 + my}Z" fill="#7a2f43" ${Sw(3.5)}/><path d="M190 ${266 + my}Q200 ${258 + my} 210 ${266 + my}Q200 ${274 + my} 190 ${266 + my}Z" fill="#ff7a95"/>`;
  const mouth = opts.happy || opts.talk
    ? grin
    : {
        grin,
        smile: `<path d="M184 ${254 + my}Q200 ${268 + my} 216 ${254 + my}" fill="none" stroke="${ol}" stroke-width="4.5" stroke-linecap="round"/>`,
        w,
        fang: `${w}<path d="M204 ${255 + my}L208 ${265 + my}L212 ${255 + my}Z" fill="#fff" stroke="${ol}" stroke-width="1.5" stroke-linejoin="round"/>`,
        tiny: `<ellipse cx="200" cy="${262 + my}" rx="7" ry="8" fill="#7a2f43" ${Sw(3)}/>`,
      }[look.mouth];
  add("mouth", "head", mouth);
  add("earsFront", "head", ear.front);
  const hat = wear.has("hat_straw");
  if (!hat) {
    const tuft = {
      curl: `<path d="M194 92C182 66 216 56 214 76C212 88 196 84 200 74" fill="none" stroke="${ol}" stroke-width="13" stroke-linecap="round"/><path d="M194 92C182 66 216 56 214 76C212 88 196 84 200 74" fill="none" stroke="${shade(f, 0.12)}" stroke-width="7" stroke-linecap="round"/>`,
      spiky: `<path d="M172 96L180 66L192 92L200 60L208 92L220 66L228 96Z" ${F} ${S}/>`,
      fringe: `<path d="M146 116Q166 146 184 114Q200 148 216 114Q234 146 254 116Q240 92 200 90Q160 92 146 116Z" ${F} ${S}/>`,
    }[look.tuft as "curl" | "spiky" | "fringe"];
    add("tuft", "head", tuft);
  }
  if (hat)
    add("hat", "head", `<g transform="rotate(-8 200 116)"><path d="M140 114Q142 66 200 64Q258 66 260 114Z" fill="#f2cf6b" ${S}/><path d="M142 100H258" stroke="#ff4d5e" stroke-width="12"/><ellipse cx="200" cy="116" rx="112" ry="20" fill="#f2cf6b" ${S}/></g>`);
  if (wear.has("glasses_round"))
    add("glasses", "head", `<g fill="#fff" fill-opacity=".18" stroke="#ff3b5c" stroke-width="5">${EYES.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${n(33 * Math.max(1, ek))}"/>`).join("")}</g><path d="M183 196Q200 186 217 196" fill="none" stroke="#ff3b5c" stroke-width="5" stroke-linecap="round"/>`);
  return { defs, layers: out };
}

/** The inner markup of a 400x470 SVG: bones in draw order, each holding its layers. */
export function layeredMarkup(
  look: Look2D,
  p: string,
  outfit: readonly string[] = [],
  opts: FaceOpts & { only?: string; bones?: Layer["bone"][] } = {},
): string {
  const { defs, layers: all } = layers(look, p, outfit, opts);
  const pick = all.filter((l) => (!opts.only || l.id === opts.only) && (!opts.bones || opts.bones.includes(l.bone)));
  const rig = rigOf(look);
  const hs = HEAD_SHAPE[look.head];
  const hx = hs[0] * (1 + 0.2 * clamp1(look.morphs.head_width));
  const of = (bone: Layer["bone"]) => pick.filter((l) => l.bone === bone).map((l) => `<g data-layer="${l.id}">${l.svg}</g>`).join("");
  const arm = (bone: "armL" | "armR", [x, y]: number[], r: number) =>
    `<g id="${p}${bone}" transform="translate(${n(x)} ${n(y)}) rotate(${r})">${of(bone)}</g>`;
  return `${defs}${opts.only || opts.bones ? "" : `<ellipse cx="200" cy="446" rx="118" ry="14" fill="#7a3456" opacity=".14"/>`}
<g id="${p}tail">${of("tail")}</g>
<g id="${p}bodyMove"><g transform="translate(200 ${GROUND}) scale(${n(rig.bx)} ${n(rig.by)}) translate(-200 ${-GROUND})">${of("body")}</g>${arm("armL", rig.shoulderL, 20)}${arm("armR", rig.shoulderR, -20)}</g>
<g id="${p}head"><g transform="translate(0 ${n(rig.neck)}) translate(200 200) scale(${n(hx)} ${n(hs[1])}) translate(-200 -200)">${of("head")}</g></g>`;
}

/** Joints of the cut-out rig, in drawing units (400 x 470, ground at y = 428). */
export function jointsOf(look: Look2D) {
  const rig = rigOf(look);
  return {
    ground: GROUND,
    headTop: 86 + rig.neck,
    neck: [200, 296 + rig.neck] as const,
    shoulderL: rig.shoulderL,
    shoulderR: rig.shoulderR,
    tail: [252, 400] as const,
  };
}

/** One bone's layers as a standalone SVG (a cut-out piece for the room's 2D avatar). */
export function boneSvg(look: Look2D, bone: Layer["bone"], outfit: readonly string[] = [], face: FaceOpts = {}): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="602" viewBox="0 0 400 470">${layeredMarkup(look, "b", outfit, { ...face, bones: [bone] })}</svg>`;
}

/** A standalone SVG image (for thumbnails and option buttons). */
export function layeredDataUrl(look: Look2D, outfit: readonly string[] = []): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="10 10 380 450">${layeredMarkup(look, "t", outfit)}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export interface LayeredStage {
  show(dna: DnaLike | null): void;
  wear(skus: readonly string[]): void;
  snapshot(dna: DnaLike): string | null;
  wave(): void;
  readonly showing: string | null;
  readonly wearing: readonly string[];
  dispose(): void;
}

const SVG_NS = "http://www.w3.org/2000/svg";

/** A live 2D preview: the look breathes, blinks and sways; a tap (or a new look) makes it wave. */
export function createLayeredStage(host: HTMLElement, opts: { reducedMotion?: boolean } = {}): LayeredStage {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 400 470");
  svg.setAttribute("class", "layered-canvas");
  svg.setAttribute("role", "img");
  host.appendChild(svg);
  let dna: DnaLike | null = null;
  let look: Look2D | null = null;
  let outfit: string[] = [];
  let key: string | null = null;
  let waveStart = -10;
  let nextBlink = 2;
  let happy = false;
  const t0 = performance.now();
  const still = !!opts.reducedMotion;

  const draw = () => {
    svg.innerHTML = look ? layeredMarkup(look, "s", outfit, { happy }) : "";
    svg.dataset.wearing = outfit.join(",");
  };
  const wave = () => {
    waveStart = (performance.now() - t0) / 1000;
  };
  const show = (next: DnaLike | null) => {
    const k = next ? JSON.stringify([next.species, next.parts, next.palette, next.morphs ?? {}]) : null;
    if (k === key) return;
    key = k;
    dna = next;
    look = next ? dnaLook2D(next) : null;
    happy = false;
    draw();
    if (look) wave();
  };
  svg.addEventListener("click", wave);

  let frame = 0;
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    if (!look) return;
    const t = (now - t0) / 1000;
    const rig = rigOf(look);
    const w = t - waveStart;
    const waving = w < 1.8;
    if (waving !== happy) {
      happy = waving; // happy eyes and an open smile while waving
      draw();
    }
    const $ = (id: string) => svg.querySelector<SVGGElement>(`#s${id}`);
    const head = $("head");
    const body = $("bodyMove");
    const armL = $("armL");
    const armR = $("armR");
    const s = still ? 0 : Math.sin(t * 2.1);
    head?.setAttribute("transform", `translate(0 ${n(s * 2.4)}) rotate(${n(still ? 0 : Math.sin(t * 1.1) * 1.8)} 200 296)`);
    body?.setAttribute("transform", `translate(200 448) scale(${n(1 + s * 0.01)} ${n(1 - s * 0.013)}) translate(-200 -448)`);
    $("tail")?.setAttribute("transform", `rotate(${n(still ? 0 : Math.sin(t * 1.7) * 8)} 252 400)`);
    armL?.setAttribute("transform", `translate(${n(rig.shoulderL[0])} ${n(rig.shoulderL[1])}) rotate(${n(20 + s * 3)})`);
    if (armR && body) {
      // A raised arm is drawn in front of the head, then goes back behind it.
      if (waving && armR.parentNode !== svg) svg.appendChild(armR);
      if (!waving && armR.parentNode === svg) body.appendChild(armR);
      const r = waving ? -128 + (still ? 0 : Math.sin(w * 14) * 20) : -20 - s * 3;
      armR.setAttribute("transform", `translate(${n(rig.shoulderR[0])} ${n(rig.shoulderR[1])}) rotate(${n(r)})`);
    }
    const blink = !happy && t > nextBlink && t < nextBlink + 0.14;
    if (t > nextBlink + 0.14) nextBlink = t + 2 + Math.random() * 3;
    for (const e of svg.querySelectorAll<SVGGElement>(".eye")) {
      const [x, y] = (e.dataset.c ?? "0,0").split(",").map(Number);
      e.setAttribute("transform", blink ? `translate(${x} ${y}) scale(1 .1) translate(${-x} ${-y})` : "");
    }
  };
  frame = requestAnimationFrame(tick);

  return {
    show,
    wear(skus) {
      outfit = skus.filter((s) => WEARABLES_2D.includes(s));
      draw();
    },
    snapshot(d) {
      const l = dnaLook2D(d);
      return l ? layeredDataUrl(l) : null;
    },
    wave,
    get showing() {
      return dna ? key : null;
    },
    get wearing() {
      return outfit;
    },
    dispose() {
      cancelAnimationFrame(frame);
      svg.remove();
    },
  };
}

/**
 * CharacterDNA (`tla.character.v1`) -> what the current renderer can draw.
 *
 * Until the commissioned chibi parts arrive, an assembled look is drawn with the procedural animal as a
 * placeholder: species, head and body shape, shape sliders, ears, eyes, nose, mouth, cheeks, hair tuft, tail, the palette and
 * the coat pattern. The DNA itself keeps every chosen part, so nothing has to change on the server when the real
 * parts replace the placeholder.
 */
import type {
  AnimalLook,
  BodyShape,
  HeadShape,
  CheekStyle,
  EarStyle,
  EyeStyle,
  MouthStyle,
  NoseStyle,
  Pattern,
  Species,
  TailStyle,
  TuftStyle,
} from "./animal";
import { SPECIES } from "./animal";

export interface DnaLike {
  species: string;
  parts: Partial<Record<string, string>>;
  palette: Partial<Record<string, string>>;
  morphs?: Partial<Record<string, number>>;
}

const PATTERN_BY_PART: Record<string, Pattern> = {
  pattern_solid_01: "solid",
  pattern_socks_01: "socks",
  pattern_patch_01: "eye_patch",
  pattern_stripes_01: "stripes",
};

const EARS_BY_PART: Record<string, EarStyle> = {
  ears_cat_01: "default",
  ears_cat_fold_01: "fold",
  ears_bunny_long_01: "long",
  ears_bunny_lop_01: "lop",
  ears_bear_round_01: "default",
  ears_bear_small_01: "small",
  ears_dog_flop_01: "default",
  ears_dog_perk_01: "perk",
};

const EYES_BY_PART: Record<string, EyeStyle> = {
  eyes_round_01: "round",
  eyes_sparkle_01: "sparkle",
  eyes_sleepy_01: "sleepy",
  eyes_star_01: "star",
};

const TUFT_BY_PART: Record<string, TuftStyle> = {
  tuft_curl_01: "curl",
  tuft_spiky_01: "spiky",
  tuft_fringe_01: "fringe",
};

const MOUTH_BY_PART: Record<string, MouthStyle> = {
  mouth_smile_01: "smile",
  mouth_w_01: "w",
  mouth_fang_01: "fang",
  mouth_tiny_01: "tiny",
};

const CHEEKS_BY_PART: Record<string, CheekStyle> = {
  cheeks_blush_01: "blush",
  cheeks_freckle_01: "freckle",
};

const NOSE_BY_PART: Record<string, NoseStyle> = {
  nose_button_01: "button",
  nose_triangle_01: "triangle",
};

/** Cat, bunny and bear have one tail each: their species tail. Dogs choose between two. */
const TAIL_BY_PART: Record<string, TailStyle> = {
  tail_cat_01: "default",
  tail_bunny_puff_01: "default",
  tail_bear_nub_01: "default",
  tail_dog_curl_01: "curl",
  tail_dog_plume_01: "plume",
};

const BODY_BY_PART: Record<string, BodyShape> = {
  body_soft_01: "round",
  body_slim_01: "slim",
};

const HEAD_BY_PART: Record<string, HeadShape> = {
  head_round_01: "round",
  head_bean_01: "bean",
};

export function partId(ref: string | undefined): string | undefined {
  return ref?.split("@")[0];
}

export function dnaLook(dna: DnaLike): AnimalLook | null {
  if (!SPECIES.includes(dna.species as Species)) return null;
  return {
    species: dna.species as Species,
    fur: dna.palette.fur,
    accent: dna.palette.belly ?? dna.palette.accent,
    pattern: PATTERN_BY_PART[partId(dna.parts.pattern) ?? ""] ?? "solid",
    ears: EARS_BY_PART[partId(dna.parts.ears) ?? ""] ?? "default",
    eyes: EYES_BY_PART[partId(dna.parts.eyes) ?? ""] ?? "round",
    tuft: TUFT_BY_PART[partId(dna.parts.tuft) ?? ""] ?? "none",
    eyeColor: dna.palette.eye,
    mouth: MOUTH_BY_PART[partId(dna.parts.mouth) ?? ""] ?? "grin",
    cheeks: CHEEKS_BY_PART[partId(dna.parts.cheeks) ?? ""] ?? "none",
    cheekColor: dna.palette.cheek,
    nose: NOSE_BY_PART[partId(dna.parts.nose) ?? ""] ?? "default",
    noseColor: dna.palette.nose,
    tail: TAIL_BY_PART[partId(dna.parts.tail) ?? ""] ?? "default",
    body: BODY_BY_PART[partId(dna.parts.body) ?? ""] ?? "default",
    head: HEAD_BY_PART[partId(dna.parts.head) ?? ""] ?? "default",
    morphs: {
      head_width: dna.morphs?.head_width,
      cheek_roundness: dna.morphs?.cheek_roundness,
      eye_size: dna.morphs?.eye_size,
      body_height: dna.morphs?.body_height,
    },
  };
}

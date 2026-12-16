/**
 * CharacterDNA (`tla.character.v1`) -> what the current renderer can draw.
 *
 * Until the commissioned chibi parts arrive, an assembled look is drawn with the procedural animal as a
 * placeholder: species, ears, eyes, hair tuft, fur/belly/eye colours and the coat pattern. The DNA itself keeps every chosen
 * part, so nothing has to change on the server when the real parts replace the placeholder.
 */
import type { AnimalLook, EarStyle, EyeStyle, Pattern, Species, TuftStyle } from "./animal";
import { SPECIES } from "./animal";

export interface DnaLike {
  species: string;
  parts: Partial<Record<string, string>>;
  palette: Partial<Record<string, string>>;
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
  };
}

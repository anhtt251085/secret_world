/**
 * CharacterDNA (`tla.character.v1`) -> what the current renderer can draw.
 *
 * Until the commissioned chibi parts arrive, an assembled look is drawn with the procedural animal as a
 * placeholder: species, fur and belly colours, and the coat pattern. The DNA itself keeps every chosen
 * part, so nothing has to change on the server when the real parts replace the placeholder.
 */
import type { AnimalLook, Pattern, Species } from "./animal";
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
  };
}

import { describe, expect, it } from "vitest";
import lib from "../../../../assets/characters/chibi_biped_v1.parts.json";
import { dnaLook, partId } from "./dnaLook";

describe("dnaLook", () => {
  it("maps an assembled look onto the animal placeholder", () => {
    const look = dnaLook({
      species: "bunny",
      parts: {
        ears: "ears_bunny_lop_01@1",
        eyes: "eyes_star_01@1",
        tuft: "tuft_fringe_01@1",
        mouth: "mouth_w_01@1",
        nose: "nose_button_01@1",
        tail: "tail_bunny_puff_01@1",
        body: "body_slim_01@1",
        head: "head_bean_01@1",
        cheeks: "cheeks_blush_01@1",
        pattern: "pattern_socks_01@1",
      },
      palette: { fur: "#cdb8ff", belly: "#fff4fa", accent: "#ff9fcf", eye: "#33284a", cheek: "#ffa3c7", nose: "#ff7aa8" },
      morphs: { head_width: 0.3, eye_size: 0.2 },
    });
    expect(look).toEqual({
      species: "bunny",
      fur: "#cdb8ff",
      accent: "#fff4fa",
      pattern: "socks",
      ears: "lop",
      eyes: "star",
      tuft: "fringe",
      eyeColor: "#33284a",
      mouth: "w",
      cheeks: "blush",
      cheekColor: "#ffa3c7",
      nose: "button",
      noseColor: "#ff7aa8",
      tail: "default",
      body: "slim",
      head: "bean",
      morphs: { head_width: 0.3, eye_size: 0.2, cheek_roundness: undefined, body_height: undefined },
    });
    expect(partId("eyes_star_01@3")).toBe("eyes_star_01");
  });
  it("has a drawing for every part in the placeholder library", () => {
    for (const p of lib.parts as { part_id: string; slot: string; species: string[] }[]) {
      if (!["body", "head", "ears", "eyes", "nose", "tail", "tuft", "mouth", "cheeks", "pattern"].includes(p.slot)) continue;
      const species = p.species[0] === "any" ? "cat" : p.species[0];
      const look = dnaLook({ species, parts: { [p.slot]: `${p.part_id}@1` }, palette: {} })!;
      const key = p.slot === "pattern" ? "pattern" : p.slot;
      const fallback = {
        body: "default",
        head: "default",
        ears: "default",
        eyes: "round",
        nose: "default",
        tail: "default",
        tuft: "none",
        mouth: "grin",
        cheeks: "none",
        pattern: "solid",
      }[key];
      const isDefault = ["ears_cat_01", "ears_bear_round_01", "ears_dog_flop_01", "eyes_round_01", "pattern_solid_01",
        "tail_cat_01", "tail_bunny_puff_01", "tail_bear_nub_01"];
      if (!isDefault.includes(p.part_id)) expect(look[key as "ears"], p.part_id).not.toBe(fallback);
    }
  });
  it("ignores species the placeholder cannot draw", () => {
    expect(dnaLook({ species: "dragon", parts: {}, palette: {} })).toBeNull();
  });
});

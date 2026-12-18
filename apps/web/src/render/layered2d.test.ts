import { describe, expect, it } from "vitest";
import lib from "../../../../assets/characters/chibi_biped_v1.parts.json";
import { dnaLook2D, layeredDataUrl, layeredMarkup, layers } from "./layered2d";

const base = { species: "cat", parts: {}, palette: {} };

describe("2D layered renderer", () => {
  it("fills species defaults for a bare look", () => {
    const look = dnaLook2D(base)!;
    expect(look.fur).toBe("#ffb36b");
    expect(look.eyes).toBe("round");
    expect(dnaLook2D({ ...base, species: "dragon" })).toBeNull();
  });

  it("draws every part in the library differently from its slot's default", () => {
    const parts = lib.parts as { part_id: string; slot: string; species: string[] }[];
    for (const p of parts) {
      const species = p.species[0] === "any" ? "cat" : p.species[0];
      const plain = layeredMarkup(dnaLook2D({ ...base, species })!, "x");
      const withPart = layeredMarkup(dnaLook2D({ ...base, species, parts: { [p.slot]: `${p.part_id}@1` } })!, "x");
      expect(withPart.length, p.part_id).toBeGreaterThan(0);
      // Parts that are the species' own default (e.g. the cat's ears) may draw the same as no part.
      const isDefault = ["ears_cat_01", "ears_bunny_long_01", "ears_bear_round_01", "ears_dog_flop_01", "eyes_round_01",
        "pattern_solid_01", "tail_cat_01", "tail_bunny_puff_01", "tail_bear_nub_01", "head_round_01"].includes(p.part_id);
      // Hair is a v2 slot: the v1 animal has none.
      if (!isDefault && p.slot !== "head" && p.slot !== "hair") expect(withPart, p.part_id).not.toBe(plain);
    }
  });

  it("follows the shape sliders and the head shape", () => {
    const a = layeredMarkup(dnaLook2D(base)!, "x");
    for (const morphs of [{ head_width: 0.4 }, { eye_size: 0.5 }, { body_height: 0.3 }, { cheek_roundness: 0.6 }]) {
      const look = dnaLook2D({ ...base, parts: { cheeks: "cheeks_blush_01@1" }, morphs })!;
      expect(layeredMarkup(look, "x")).not.toBe(layeredMarkup(dnaLook2D({ ...base, parts: { cheeks: "cheeks_blush_01@1" } })!, "x"));
    }
    expect(layeredMarkup(dnaLook2D({ ...base, parts: { head: "head_bean_01@1" } })!, "x")).not.toBe(a);
  });

  it("puts each wearable on its own layer", () => {
    const look = dnaLook2D(base)!;
    const ids = (o: string[]) => layers(look, "x", o).layers.map((l) => l.id);
    expect(ids([])).not.toContain("top");
    expect(ids(["hoodie_mint", "skirt_pleated", "hat_straw", "glasses_round"])).toEqual(
      expect.arrayContaining(["top", "bottom", "hat", "glasses"]),
    );
    expect(ids(["hat_straw"])).not.toContain("tuft");
  });

  it("makes a standalone SVG image", () => {
    expect(layeredDataUrl(dnaLook2D(base)!)).toMatch(/^data:image\/svg\+xml;charset=utf-8,%3Csvg/);
  });
});

describe("standalone SVG", () => {
  it("is well-formed XML for every part and wearable (so it loads as an image)", () => {
    const parts = lib.parts as { part_id: string; slot: string; species: string[] }[];
    const outfit = ["tee_white", "skirt_pleated", "hat_straw", "glasses_round", "sneakers_canvas"];
    for (const p of parts) {
      const species = p.species[0] === "any" ? "dog" : p.species[0];
      const look = dnaLook2D({ species, parts: { [p.slot]: `${p.part_id}@1`, cheeks: "cheeks_blush_01@1" }, palette: {} })!;
      for (const o of [outfit, ["hoodie_mint"]]) {
        const xml = decodeURIComponent(layeredDataUrl(look, o).split(",")[1]);
        const doc = new DOMParser().parseFromString(xml, "image/svg+xml");
        expect(doc.getElementsByTagName("parsererror").length, `${p.part_id} ${o}`).toBe(0);
      }
    }
  });
});

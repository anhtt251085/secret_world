import { describe, expect, it } from "vitest";
import lib from "../../../../assets/characters/chibi_biped_v1.parts.json";
import {
  CHIBI_BONES,
  chibiBoneSvg,
  chibiDataUrl,
  chibiMarkup,
  chibiPieces,
  createChibiStage,
  dnaChibi,
  EMOTES,
  EXPRESSIONS,
  HAIR_STYLES,
  SKIN_TONES,
  Spring,
  toChibi,
  WEARABLES_CHIBI,
} from "./chibi2d";
import catalog from "../../../../assets/catalog/catalog_v1.json";
import { CAPES, DRESS_STYLES, FACEWEAR, HANDHELD, HEADWEAR, NECKWEAR, SHOES, WARDROBE_SKUS, WINGS } from "./chibiWardrobe";

const base = { species: "cat", parts: {}, palette: {} };
const parts = lib.parts as { part_id: string; slot: string; species: string[] }[];
const wellFormed = (xml: string) => new DOMParser().parseFromString(xml, "image/svg+xml").getElementsByTagName("parsererror").length === 0;

describe("v2 chibi renderer", () => {
  it("fills species defaults, reads the hair slot and the user's skin tone", () => {
    const look = dnaChibi(base)!;
    expect(look.hair).toBe("bob");
    expect(look.skin).toBe(SKIN_TONES[0]);
    const chosen = dnaChibi({ ...base, parts: { hair: "hair_twintails_01@1" }, palette: { skin: SKIN_TONES[4] } })!;
    expect(chosen.hair).toBe("twintails");
    expect(chosen.skin).toBe(SKIN_TONES[4]);
    expect(dnaChibi({ ...base, species: "dragon" })).toBeNull();
  });

  it("draws every part in the library differently from its slot's default", () => {
    for (const p of parts) {
      const species = p.species[0] === "any" ? "cat" : p.species[0];
      const plain = chibiMarkup(dnaChibi({ ...base, species })!, "x");
      const withPart = chibiMarkup(dnaChibi({ ...base, species, parts: { [p.slot]: `${p.part_id}@1` } })!, "x");
      const isDefault = [
        "ears_cat_01", "ears_bunny_long_01", "ears_bear_round_01", "ears_dog_flop_01", "eyes_round_01", "pattern_solid_01",
        "tail_cat_01", "tail_bunny_puff_01", "tail_bear_nub_01", "head_round_01", "hair_bob_01", "mouth_grin_01", "cheeks_blush_01",
      ].includes(p.part_id);
      // Body and nose parts that match the chibi's default drawing are also allowed to look the same.
      if (!isDefault && !["body", "nose", "head"].includes(p.slot)) expect(withPart, p.part_id).not.toBe(plain);
    }
  });

  it("draws each hair style, expression and emote differently", () => {
    const hairs = new Set(HAIR_STYLES.map((hair) => chibiMarkup(toChibi({ species: "dog" }, { hair }), "x")));
    expect(hairs.size).toBe(HAIR_STYLES.length);
    const look = toChibi({ species: "cat" });
    const faces = new Set(EXPRESSIONS.map((expression) => chibiMarkup(look, "x", [], { expression })));
    expect(faces.size).toBe(EXPRESSIONS.length);
    expect(chibiMarkup(look, "x", [], { blink: true })).not.toBe(chibiMarkup(look, "x"));
    const wink = chibiMarkup(look, "x", [], { wink: true });
    expect(wink).not.toBe(chibiMarkup(look, "x"));
    expect(wink).not.toBe(chibiMarkup(look, "x", [], { blink: true }));
    expect(chibiMarkup(look, "x", [], { talk: true, expression: "calm" })).not.toBe(chibiMarkup(look, "x", [], { expression: "calm" }));
    const emotes = new Set(EMOTES.map((emote) => chibiMarkup(look, "x", [], {}, { emote })));
    expect(emotes.size).toBe(EMOTES.length);
  });

  it("follows the shape sliders, head and body shapes", () => {
    const a = chibiMarkup(toChibi({ species: "bear" }), "x");
    for (const morphs of [{ head_width: 0.5 }, { eye_size: 0.5 }, { body_height: 0.5 }, { cheek_roundness: 0.6 }])
      expect(chibiMarkup(toChibi({ species: "bear", morphs }), "x"), JSON.stringify(morphs)).not.toBe(a);
    expect(chibiMarkup(toChibi({ species: "bear", head: "bean" }), "x")).not.toBe(a);
    expect(chibiMarkup(toChibi({ species: "bear", body: "round" }), "x")).not.toBe(a);
  });

  it("puts wearables on layers and keeps the default outfit modest", () => {
    const look = toChibi({ species: "cat", tuft: "curl" });
    const ids = (o: string[]) => chibiPieces(look, "x", o).pieces.map((x) => x.id);
    expect(ids(["hat_straw", "glasses_round"])).toEqual(expect.arrayContaining(["hat", "glasses"]));
    expect(ids([])).toContain("ahoge");
    expect(ids(["hat_straw"])).not.toContain("ahoge");
    // Torso and legs are always covered by clothes or shoes: the body layer has a top and a bottom.
    const body = chibiPieces(look, "x").pieces.find((x) => x.id === "body")!.svg;
    expect(body.match(/<path/g)!.length).toBeGreaterThanOrEqual(3);
  });

  it("orders layers back to front, with the head group above the body", () => {
    const order = chibiPieces(toChibi({ species: "cat", tuft: "curl" }, { hair: "twintails" }), "x").pieces.map((x) => x.bone);
    expect(order.indexOf("hairBack")).toBeLessThan(order.indexOf("body"));
    expect(order.indexOf("body")).toBeLessThan(order.indexOf("head"));
    expect(order.indexOf("earL")).toBeLessThan(order.indexOf("hairFront"));
    expect(order.at(-1)).toBe("armR");
    for (const b of order) expect(CHIBI_BONES).toContain(b);
    // Hanging ears go in front of the bangs.
    const lop = chibiPieces(toChibi({ species: "bunny", ears: "lop" }), "x").pieces.map((x) => x.bone);
    expect(lop.indexOf("earL")).toBeGreaterThan(lop.indexOf("hairFront"));
  });

  it("draws the magic set: witch dress and hat, and a hooded cape that leaves the ears out", () => {
    const look = toChibi({ species: "cat", tuft: "curl" }, { hair: "twintails" });
    const pieces = (o: string[]) => chibiPieces(look, "x", o).pieces;
    const ids = (o: string[]) => pieces(o).map((x) => x.id);
    const svgOf = (o: string[], id: string) => pieces(o).find((x) => x.id === id)?.svg ?? "";
    // Every set item is in the catalog, and the chibi can draw it.
    const skus = (catalog.items as { sku: string; collection?: string }[]).filter((i) => i.collection === "magic").map((i) => i.sku);
    expect(skus.sort()).toEqual(["cape_hooded", "dress_witch", "hat_witch"]);
    for (const sku of skus) expect(WEARABLES_CHIBI).toContain(sku);
    // Witch hat: a hat layer, no ahoge, ears in front.
    expect(ids(["hat_witch"])).toContain("hat");
    expect(ids(["hat_witch"])).not.toContain("ahoge");
    const hatOrder = pieces(["hat_witch"]).map((x) => x.id);
    expect(hatOrder.indexOf("earL")).toBeGreaterThan(hatOrder.indexOf("hat"));
    // Witch dress: its own purple, with stars, and it wins over a tee worn at the same time.
    expect(svgOf(["dress_witch"], "body")).toContain("#6a4bb0");
    expect(svgOf(["dress_witch"], "body")).toContain("#ffd84d");
    expect(svgOf(["dress_witch", "tee_white"], "body")).toBe(svgOf(["dress_witch"], "body"));
    // Hooded cape: a cape layer behind the legs, the hood up behind the head and its rim over the hair.
    const cape = pieces(["cape_hooded"]);
    const bones = cape.map((x) => x.bone);
    expect(bones).toContain("cape");
    expect(bones.indexOf("cape")).toBeLessThan(bones.indexOf("legL"));
    expect(cape.find((x) => x.id === "hood")?.bone).toBe("hairBack");
    const capeIds = cape.map((x) => x.id);
    expect(capeIds.indexOf("earL")).toBeGreaterThan(capeIds.indexOf("hat"));
    expect(capeIds).not.toContain("ahoge");
    // With a hat on, the hood is down: no hood shell, and the hat is the witch hat.
    const both = pieces(["cape_hooded", "hat_witch"]);
    expect(both.map((x) => x.id)).not.toContain("hood");
    expect(both.find((x) => x.id === "hat")!.svg).toContain("#5a3c9e");
    for (const o of [["dress_witch", "hat_witch", "cape_hooded"], ["cape_hooded"], ["cape_hooded", "hoodie_mint", "skirt_pleated"]])
      for (const species of ["cat", "bunny", "bear", "dog"] as const) {
        const l = toChibi({ species }, { hair: "long" });
        expect(wellFormed(decodeURIComponent(chibiDataUrl(l, o).split(",")[1])), `${species} ${o}`).toBe(true);
      }
  });

  it("draws the Halloween set: bat wings behind everything and a pumpkin hat", () => {
    const look = toChibi({ species: "cat", tuft: "curl" }, { hair: "long" });
    const pieces = (o: string[]) => chibiPieces(look, "x", o).pieces;
    const skus = (catalog.items as { sku: string; collection?: string }[]).filter((i) => i.collection === "halloween").map((i) => i.sku);
    expect(skus.sort()).toEqual(["hat_pumpkin", "wings_bat"]);
    for (const sku of skus) expect(WEARABLES_CHIBI).toContain(sku);
    const winged = pieces(["wings_bat"]).map((x) => x.bone);
    expect(winged.slice(0, 2).sort()).toEqual(["wingL", "wingR"]); // drawn first, behind the hair
    for (const b of winged) expect(CHIBI_BONES).toContain(b);
    const hat = pieces(["hat_pumpkin"]);
    expect(hat.find((x) => x.id === "hat")!.svg).toContain("#ff9b3d");
    expect(hat.map((x) => x.id)).not.toContain("ahoge");
    // A pumpkin hat keeps the cape's hood down.
    expect(pieces(["hat_pumpkin", "cape_hooded"]).map((x) => x.id)).not.toContain("hood");
    for (const species of ["cat", "bunny", "bear", "dog"] as const)
      expect(wellFormed(decodeURIComponent(chibiDataUrl(toChibi({ species }), ["wings_bat", "hat_pumpkin", "dress_witch"]).split(",")[1])), species).toBe(true);
  });

  it("draws the whole wardrobe: every set item is in the catalog, on its slot and well-formed", () => {
    type Item = { sku: string; slot: string; collection?: string };
    const items = catalog.items as Item[];
    const bySku = new Map(items.map((i) => [i.sku, i]));
    const slotOf: Record<string, string[]> = {
      top: Object.keys(DRESS_STYLES),
      back: [...Object.keys(WINGS), ...Object.keys(CAPES)],
      head: Object.keys(HEADWEAR),
      face: Object.keys(FACEWEAR),
      hand: Object.keys(HANDHELD),
      shoes: Object.keys(SHOES),
      accessory: Object.keys(NECKWEAR),
    };
    for (const [slot, skus] of Object.entries(slotOf))
      for (const sku of skus) {
        expect(bySku.get(sku)?.slot, sku).toBe(slot);
        expect(bySku.get(sku)?.collection, sku).toBeTruthy();
        expect(WEARABLES_CHIBI).toContain(sku);
      }
    expect(WARDROBE_SKUS.length).toBeGreaterThanOrEqual(30);
    // Every catalog wearable has a drawing in the chibi (furniture, activities and environments aside).
    const wearable = new Set(["head", "face", "top", "bottom", "shoes", "accessory", "back", "hand"]);
    for (const i of items) if (wearable.has(i.slot)) expect(WEARABLES_CHIBI, i.sku).toContain(i.sku);

    const look = toChibi({ species: "cat", tuft: "curl" }, { hair: "twintails" });
    const pieces = (o: string[]) => chibiPieces(look, "x", o).pieces;
    const svgOf = (o: string[], id: string) => pieces(o).find((x) => x.id === id)?.svg ?? "";
    const base = pieces([]);
    for (const sku of WARDROBE_SKUS) {
      const worn = pieces([sku]);
      // Each item changes the drawing, and every piece is on a known bone.
      expect(JSON.stringify(worn), sku).not.toBe(JSON.stringify(base));
      for (const x of worn) expect(CHIBI_BONES).toContain(x.bone);
      for (const species of ["cat", "bunny", "bear", "dog"] as const)
        expect(wellFormed(decodeURIComponent(chibiDataUrl(toChibi({ species }), [sku]).split(",")[1])), `${sku} ${species}`).toBe(true);
    }
    // Dresses carry their own colours and win over a tee; wings sit on the wing bones; capes behind the legs.
    expect(svgOf(["dress_devil"], "body")).toContain("#2f2536");
    expect(svgOf(["yukata", "tee_white"], "body")).toBe(svgOf(["yukata"], "body"));
    expect(svgOf(["yukata"], "body")).toContain("#e8364f"); // the obi
    expect(svgOf(["ao_dai"], "legL")).toContain("#ffffff"); // trousers under the áo dài
    for (const w of Object.keys(WINGS)) expect(pieces([w]).slice(0, 2).map((x) => x.bone).sort(), w).toEqual(["wingL", "wingR"]);
    const royal = pieces(["cape_royal"]).map((x) => x.bone);
    expect(royal.indexOf("cape")).toBeLessThan(royal.indexOf("legL"));
    expect(pieces(["cape_royal"]).map((x) => x.id)).not.toContain("hood"); // no hood on a royal cape
    // Hats hide the ahoge and keep the ears in front; bands (halo, horns) keep the ahoge.
    for (const h of Object.keys(HEADWEAR)) {
      const ids = pieces([h]).map((x) => x.id);
      if (HEADWEAR[h].kind === "hat") {
        expect(ids, h).not.toContain("ahoge");
        expect(ids.indexOf("earL"), h).toBeGreaterThan(ids.indexOf("hat"));
      } else expect(ids, h).toContain("headband");
    }
    // Any head item keeps the hooded cape's hood down.
    expect(pieces(["cape_hooded", "halo"]).map((x) => x.id)).not.toContain("hood");
    // Hand props go in the right hand, so they move with the arm.
    expect(svgOf(["wand_star"], "armR").length).toBeGreaterThan(svgOf([], "armR").length);
    expect(svgOf(["wand_star"], "armL")).toBe(svgOf([], "armL"));
    // A face item never covers the eye openings with an opaque fill (the mask has holes).
    expect(svgOf(["mask_fairy"], "faceItem")).toContain("evenodd");
  });

  it("makes well-formed standalone SVG for every part, wearable and expression", () => {
    const outfit = ["tee_white", "skirt_pleated", "hat_straw", "glasses_round", "sneakers_canvas"];
    for (const p of parts) {
      const species = p.species[0] === "any" ? "dog" : p.species[0];
      const look = dnaChibi({ species, parts: { [p.slot]: `${p.part_id}@1` }, palette: {} })!;
      for (const o of [outfit, ["hoodie_mint"]]) expect(wellFormed(decodeURIComponent(chibiDataUrl(look, o).split(",")[1])), p.part_id).toBe(true);
    }
    const look = toChibi({ species: "cat" }, { hair: "ponytail" });
    for (const expression of EXPRESSIONS)
      for (const emote of EMOTES) expect(wellFormed(chibiBoneSvg(look, ["face", "emote"], [], { expression }, emote)), `${expression} ${emote}`).toBe(true);
  });
});

describe("chibi preview stage", () => {
  it("shows a look, wears clothes, follows the skin tone and reacts", () => {
    const host = document.createElement("div");
    const stage = createChibiStage(host, { reducedMotion: true });
    stage.show({ ...base, parts: { hair: "hair_buns_01@1" } });
    const svg = host.querySelector("svg")!;
    expect(svg.innerHTML).toContain('data-layer="hairBack"');
    stage.wear(["hat_straw", "not_a_wearable"]);
    expect(stage.wearing).toEqual(["hat_straw"]);
    stage.setSkin(SKIN_TONES[5]);
    expect(svg.innerHTML).toContain(SKIN_TONES[5]);
    expect(stage.snapshot(base)).toMatch(/^data:image\/svg\+xml/);
    stage.dispose();
    expect(host.querySelector("svg")).toBeNull();
  });

  it("springs settle on their target", () => {
    const s = new Spring();
    for (let i = 0; i < 300; i++) s.step(10, 1 / 60);
    expect(s.x).toBeCloseTo(10, 1);
  });
});

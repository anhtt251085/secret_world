import { describe, expect, it } from "vitest";
import type { CatalogItem } from "../api/client";
import { groupByCollection, toggleTryOn, wearSet } from "./LookPicker";

const item = (sku: string, slot: string): CatalogItem => ({ sku, slot, name: sku, description: null, starter: false, price: null });
const all = [item("tee_white", "top"), item("hoodie_mint", "top"), item("hat_straw", "head")];

describe("toggleTryOn", () => {
  it("adds, swaps within a slot, and removes", () => {
    let on = toggleTryOn([], all[0], all);
    expect(on).toEqual(["tee_white"]);
    on = toggleTryOn(on, all[2], all);
    expect(on).toEqual(["tee_white", "hat_straw"]);
    on = toggleTryOn(on, all[1], all);
    expect(on).toEqual(["hat_straw", "hoodie_mint"]);
    on = toggleTryOn(on, all[2], all);
    expect(on).toEqual(["hoodie_mint"]);
  });
});

describe("try-on sets", () => {
  const setItem = (sku: string, slot: string, collection: string | null): CatalogItem => ({ ...item(sku, slot), collection });
  const clothes = [
    setItem("tee_white", "top", null),
    setItem("wings_fairy", "back", "fairy"),
    setItem("mask_fairy", "face", "fairy"),
    setItem("stickers_star", "face", "fairy"),
    setItem("dress_fairy", "top", "fairy"),
    setItem("halo", "head", "angel"),
  ];
  it("groups clothes by collection, basics first, in catalog order", () => {
    expect(groupByCollection(clothes).map(([c, g]) => [c, g.map((i) => i.sku)])).toEqual([
      ["basics", ["tee_white"]],
      ["fairy", ["wings_fairy", "mask_fairy", "stickers_star", "dress_fairy"]],
      ["angel", ["halo"]],
    ]);
    expect(groupByCollection([...clothes].reverse()).map(([c]) => c)).toEqual(["basics", "fairy", "angel"]);
  });
  it("wears a whole set with one item per slot", () => {
    expect(wearSet(groupByCollection(clothes)[1][1])).toEqual(["wings_fairy", "mask_fairy", "dress_fairy"]);
  });
});

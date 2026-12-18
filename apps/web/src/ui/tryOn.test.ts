import { describe, expect, it } from "vitest";
import type { CatalogItem } from "../api/client";
import { toggleTryOn } from "./LookPicker";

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

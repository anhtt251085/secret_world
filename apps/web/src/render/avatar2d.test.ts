import { describe, expect, it } from "vitest";
import { create2DAvatar } from "./avatar2d";
import { dnaLook2D } from "./layered2d";

describe("2D room avatar", () => {
  const make = () => create2DAvatar(dnaLook2D({ species: "dog", parts: {}, palette: {} })!, { height: 0.95 });

  it("plays the room's gestures and ignores unknown ones", () => {
    const a = make();
    expect(a.kind).toBe("animal2d");
    for (const g of ["wave", "hop", "nod", "laugh", "shake_head", "think"]) expect(a.playGesture(g)).toBe("procedural");
    expect(a.playGesture("backflip")).toBe("none");
    a.update(0.1);
    a.dispose();
  });

  it("wears only clothes it can draw", () => {
    const a = make();
    a.setOutfit(["hoodie_mint", "jetpack", "hat_straw"]);
    expect(a.outfit).toEqual(["hat_straw", "hoodie_mint"]);
    a.dispose();
  });

  it("gets dizzy after quick taps, then recovers", () => {
    const a = make();
    for (let i = 0; i < 4; i++) {
      a.playGesture("hop");
      a.update(0.2);
    }
    expect(a.faceState.dizzy).toBe(true);
    for (let i = 0; i < 30; i++) a.update(0.1);
    expect(a.faceState.dizzy).toBe(false);
    a.dispose();
  });

  it("puts the head top at the character's height", () => {
    const a = make();
    const v = a.headTop(new (a.object.position.constructor as new () => typeof a.object.position)());
    expect(v.y).toBeGreaterThan(0.95);
    expect(v.y).toBeLessThan(1.2);
    a.dispose();
  });
});

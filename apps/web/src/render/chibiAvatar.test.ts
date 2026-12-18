import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { toChibi } from "./chibi2d";
import { createChibiAvatar, hopCurve } from "./chibiAvatar";

describe("chibi room avatar", () => {
  const make = (hair: "twintails" | "bob" = "twintails") =>
    createChibiAvatar(toChibi({ species: "cat", tuft: "curl" }, { hair }), { height: 0.95 });

  it("has a card per bone, including spring-driven locks, ears, ahoge and tail", () => {
    const a = make();
    expect(a.kind).toBe("chibi2d");
    const names = new Set<string>();
    a.object.traverse((o) => names.add(o.name));
    for (const b of ["neck", "lockL", "lockR", "earL", "earR", "ahoge", "tail", "legL", "legR", "face", "hairFront", "emote"]) expect(names, b).toContain(b);
    a.dispose();
  });

  it("plays the room's gestures with an anime face and emote", () => {
    const a = make();
    for (const g of ["wave", "hop", "nod", "laugh", "shake_head", "think"]) expect(a.playGesture(g)).toBe("procedural");
    expect(a.playGesture("backflip")).toBe("none");
    a.playGesture("think");
    a.update(0.3);
    expect(a.faceState.expression).toBe("curious");
    expect(a.faceState.emote).toBe("question");
    a.dispose();
  });

  it("shows emotions for a while, then goes back to neutral", () => {
    const a = make();
    a.setEmotion("joy");
    a.update(0.1);
    expect(a.faceState.expression).toBe("joy");
    expect(a.faceState.emote).toBe("sparkle");
    for (let i = 0; i < 30; i++) a.update(0.1);
    expect(a.faceState.expression).toBe("neutral");
    a.setEmotion("grumpy");
    a.update(0.1);
    expect(a.faceState.expression).toBe("neutral");
    a.dispose();
  });

  it("hops with squash and stretch, and hair springs swing then settle", () => {
    const a = make();
    const lock = a.object.getObjectByName("lockL")!;
    a.playGesture("hop");
    let maxSwing = 0;
    for (let i = 0; i < 20; i++) {
      a.update(1 / 30);
      maxSwing = Math.max(maxSwing, Math.abs(lock.rotation.z));
    }
    expect(maxSwing).toBeGreaterThan(0.02);
    for (let i = 0; i < 300; i++) a.update(1 / 30);
    expect(Math.abs(lock.rotation.z)).toBeLessThan(0.08);
    a.dispose();
  });

  it("gets dizzy after quick taps, with swirl eyes, then recovers", () => {
    const a = make("bob");
    for (let i = 0; i < 4; i++) {
      a.playGesture("hop");
      a.update(0.2);
    }
    expect(a.faceState.dizzy).toBe(true);
    expect(a.faceState.expression).toBe("dizzy");
    for (let i = 0; i < 30; i++) a.update(0.1);
    expect(a.faceState.dizzy).toBe(false);
    a.dispose();
  });

  it("wears only clothes it can draw and keeps the head top at its height", () => {
    const a = make();
    a.setOutfit(["hoodie_mint", "jetpack", "hat_straw"]);
    expect(a.outfit).toEqual(["hat_straw", "hoodie_mint"]);
    const v = a.headTop(new THREE.Vector3());
    expect(v.y).toBeGreaterThan(0.95);
    expect(v.y).toBeLessThan(1.25);
    a.dispose();
  });
});

describe("hop curve", () => {
  it("crouches first, stretches in the air and squashes on landing", () => {
    expect(hopCurve(0.1).sy).toBeLessThan(1);
    expect(hopCurve(0.1).lift).toBe(0);
    expect(hopCurve(0.5).lift).toBeCloseTo(1, 1);
    expect(hopCurve(0.3).sy).toBeGreaterThan(1);
    expect(hopCurve(0.9).sy).toBeLessThan(1);
    expect(hopCurve(1)).toEqual({ lift: 0, sx: 1, sy: 1 });
  });
});

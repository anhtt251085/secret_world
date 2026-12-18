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

  it("wears the hooded cape on its own card, with the ears restacked in front of the hood", () => {
    const a = make();
    const card = (n: string) => a.object.getObjectByName(`layer_${n}`)!;
    // Bare head: the bangs cover the ear roots.
    expect(card("earL").renderOrder).toBeLessThan(card("hairFront").renderOrder);
    a.setOutfit(["cape_hooded", "dress_witch"]);
    expect(a.outfit).toEqual(["cape_hooded", "dress_witch"]);
    expect(card("cape").renderOrder).toBeLessThan(card("legL").renderOrder);
    expect(card("earL").renderOrder).toBeGreaterThan(card("hairFront").renderOrder);
    a.setOutfit([]);
    expect(card("earL").renderOrder).toBeLessThan(card("hairFront").renderOrder);
    a.dispose();
  });
});

describe("lively poses", () => {
  const make = () => createChibiAvatar(toChibi({ species: "cat" }, { hair: "twintails" }), { height: 1.15 });

  it("winks and holds a hand out while waving", () => {
    const a = make();
    a.playGesture("wave");
    for (let i = 0; i < 20; i++) a.update(1 / 30);
    expect(a.faceState.wink).toBe(true);
    expect(a.faceState.handOut).toBe(true);
    expect(a.object.getObjectByName("armL")!.rotation.z).toBeLessThan(-0.5);
    a.dispose();
  });

  it("kicks a leg up on hops, alternating legs", () => {
    const a = make();
    const kicks: string[] = [];
    for (let hop = 0; hop < 2; hop++) {
      a.playGesture("hop");
      let kicked: string | null = null;
      for (let i = 0; i < 24; i++) {
        a.update(1 / 30);
        kicked = a.faceState.kick ?? kicked;
      }
      kicks.push(kicked!);
      for (let i = 0; i < 30; i++) a.update(0.1); // let the dizzy window pass
    }
    expect(kicks[0]).not.toBe(kicks[1]);
    a.dispose();
  });

  it("holds a hand out while talking", () => {
    const a = make();
    a.speak(2);
    a.update(0.1);
    expect(a.faceState.handOut).toBe(true);
    for (let i = 0; i < 25; i++) a.update(0.1);
    expect(a.faceState.handOut).toBe(false);
    a.dispose();
  });

  it("strikes cute idle poses when standing still, and none while busy", () => {
    const a = make();
    const seen = new Set<string>();
    for (let i = 0; i < 1200; i++) {
      a.update(0.1);
      if (a.faceState.pose) seen.add(a.faceState.pose);
    }
    expect(seen.size).toBeGreaterThan(0);
    a.playGesture("nod");
    a.update(0.1);
    expect(a.faceState.pose).toBeNull();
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

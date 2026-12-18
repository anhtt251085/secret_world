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

  it("plays motion quicker in a lively conversation and slower in a calm one", () => {
    const thinkingAfter = (energy: string | null, seconds: number) => {
      const a = make();
      if (energy) a.setTone!(energy);
      a.playGesture("think"); // 1.6 s at normal tempo
      for (let t = 0; t < seconds; t += 0.05) a.update(0.05);
      const still = a.faceState.expression === "curious";
      a.dispose();
      return still;
    };
    expect(thinkingAfter(null, 1.45)).toBe(true);
    expect(thinkingAfter("mid", 1.45)).toBe(true);
    expect(thinkingAfter("high", 1.45)).toBe(false);
    expect(thinkingAfter("low", 1.8)).toBe(true);
    const a = make();
    a.setTone!("high");
    expect(a.tempo).toBeGreaterThan(1);
    a.setTone!("whatever");
    expect(a.tempo).toBe(1);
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

describe("rich motions", () => {
  const make = () => createChibiAvatar(toChibi({ species: "cat" }, { hair: "twintails" }), { height: 1.15 });
  const squash = (a: ReturnType<typeof make>) => a.object.getObjectByName("squash")!;

  it("plays the new dialogue gestures as motion clips with their faces", () => {
    for (const [g, expr] of [
      ["dance", "joy"],
      ["cheer", "joy"],
      ["bow", "calm"],
      ["shy", "shy"],
      ["clap", "joy"],
    ] as const) {
      const a = make();
      expect(a.playGesture(g)).toBe("procedural");
      for (let i = 0; i < 15; i++) a.update(1 / 30);
      expect(a.faceState.clip, g).toBe(g);
      expect(a.faceState.expression, g).toBe(expr);
      for (let i = 0; i < 40; i++) a.update(0.1);
      expect(a.faceState.clip, g).toBeNull();
      a.dispose();
    }
  });

  it("spins round in a twirl, mirroring the body halfway", () => {
    const a = make();
    a.playGesture("twirl");
    let minScale = 1;
    for (let i = 0; i < 50; i++) {
      a.update(1 / 30);
      minScale = Math.min(minScale, squash(a).scale.x);
    }
    expect(minScale).toBeLessThan(-0.8);
    a.dispose();
  });

  it("bows by dipping the head, shy glances away with the hands together", () => {
    const a = make();
    const neckY = a.object.getObjectByName("neck")!.position.y;
    a.playGesture("bow");
    for (let i = 0; i < 24; i++) a.update(1 / 30);
    expect(a.object.getObjectByName("neck")!.position.y).toBeLessThan(neckY - 0.03);
    for (let i = 0; i < 30; i++) a.update(0.1);
    a.playGesture("shy");
    for (let i = 0; i < 30; i++) a.update(1 / 30);
    expect(a.faceState.look).toBe(-1);
    expect(a.object.getObjectByName("armL")!.rotation.z).toBeGreaterThan(0.4); // hand comes in front
    a.dispose();
  });

  it("flutters bat wings, faster in the air", () => {
    const a = make();
    a.setOutfit(["wings_bat", "hat_pumpkin"]);
    expect(a.outfit).toEqual(["hat_pumpkin", "wings_bat"]);
    const wing = a.object.getObjectByName("wingL")!;
    const swing = (frames: number) => {
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < frames; i++) {
        a.update(1 / 60);
        lo = Math.min(lo, wing.rotation.z);
        hi = Math.max(hi, wing.rotation.z);
      }
      return hi - lo;
    };
    const resting = swing(70);
    a.playGesture("cheer");
    const flying = swing(50);
    expect(resting).toBeGreaterThan(0.05);
    expect(flying).toBeGreaterThan(resting);
    expect(a.object.getObjectByName("layer_wingL")!.renderOrder).toBeLessThan(a.object.getObjectByName("layer_hairBack")!.renderOrder);
    a.dispose();
  });

  it("plays idle routines and glances around when left alone", () => {
    const a = make();
    const clips = new Set<string>();
    let glanced = false;
    for (let i = 0; i < 3000; i++) {
      a.update(0.1);
      if (a.faceState.clip) clips.add(a.faceState.clip);
      if (!a.faceState.clip && a.faceState.look !== 0) glanced = true;
    }
    expect(clips.size).toBeGreaterThan(1);
    expect(glanced).toBe(true);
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

// @vitest-environment node
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createGeneratedAvatar, poseAt, spriteFor, type MotionState } from "./generatedAvatar";
import type { Pixels } from "./faceSprites";

const state = (over: Partial<MotionState> = {}): MotionState => ({
  t: 1, emotion: "neutral", gesture: null, dizzyUntil: -1, walking: false, ...over,
});
const solid = (w: number, h: number, rgb: number[]): Pixels => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([...rgb, 255], i * 4);
  return { width: w, height: h, data };
};
/** A stand-in "generated" model: one blob, Y-up, 2 units tall, like raw image-to-3D output. */
const blob = () => {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), new THREE.MeshStandardMaterial({ metalness: 1, roughness: 0.1 }));
  m.position.set(5, 1, -3); // off-centre, as generators often export
  g.add(m);
  return g;
};

describe("poseAt", () => {
  it("stays nearly still at rest and leans when sad", () => {
    const rest = poseAt(state());
    expect(Math.abs(rest.bendZ)).toBeLessThan(0.01);
    expect(poseAt(state({ emotion: "sadness" })).bendZ).toBeGreaterThan(0.05);
  });
  it("hops off the floor and shakes the head by twisting", () => {
    expect(poseAt(state({ gesture: { name: "hop", t: 0.3 } })).lift).toBeGreaterThan(0.1);
    expect(Math.abs(poseAt(state({ gesture: { name: "shake_head", t: 0.25 } })).twist)).toBeGreaterThan(0.1);
  });
});

describe("spriteFor", () => {
  it("maps emotions, gestures, blinks and talking to sprites", () => {
    expect(spriteFor("joy", undefined, false, false, false)).toBe("joy");
    expect(spriteFor("neutral", undefined, true, false, false)).toBe("blink");
    expect(spriteFor("neutral", undefined, false, true, false)).toBe("talk");
    expect(spriteFor("neutral", "wave", false, false, false)).toBe("wink");
    expect(spriteFor("calm", undefined, false, false, true)).toBe("surprise");
  });
});

describe("createGeneratedAvatar", () => {
  it("normalises size and position and softens the material", () => {
    const a = createGeneratedAvatar(blob(), { height: 0.8 });
    a.object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(a.object);
    expect(box.max.y - box.min.y).toBeGreaterThan(0.79);
    expect(box.min.y).toBeGreaterThan(-0.01);
    expect(Math.abs((box.min.x + box.max.x) / 2)).toBeLessThan(0.05);
    const body = a.object.getObjectByProperty("type", "Mesh") as THREE.Mesh;
    expect((body.material as THREE.MeshStandardMaterial).metalness).toBe(0);
    const hull = a.object.getObjectByName("_outline") as THREE.Mesh;
    expect((hull.material as THREE.Material).side).toBe(THREE.BackSide);
  });

  it("projects the face sprites on the front and swaps them by emotion", () => {
    const a = createGeneratedAvatar(blob(), { height: 0.8 });
    const layout = {
      silhouette: { u0: 0.25, v0: 0.1, u1: 0.75, v1: 0.9 },
      face: { u0: 0.4, v0: 0.35, u1: 0.6, v1: 0.5 },
      source: "diff" as const,
    };
    const ok = a.setFaces(layout, { neutral: solid(16, 12, [1, 2, 3]), joy: solid(16, 12, [9, 9, 9]), blink: solid(16, 12, [5, 5, 5]) });
    expect(ok).toBe(true);
    // With side colours, sprites are tinted towards the body's own colour (white material here).
    const b2 = createGeneratedAvatar(blob(), { height: 0.8 });
    const grey: [number, number, number] = [100, 100, 100];
    expect(b2.setFaces(layout, { neutral: solid(16, 12, [100, 100, 100]) }, { left: grey, right: grey, top: grey, bottom: grey })).toBe(true);
    const tex = ((b2.object.getObjectByName("face_decal") as THREE.Mesh).material as THREE.MeshStandardMaterial).map!;
    expect((tex.image as { data: Uint8Array }).data[0]).toBeGreaterThan(200);
    const decal = a.object.getObjectByName("face_decal") as THREE.Mesh;
    expect(decal.geometry.getAttribute("position").count).toBeGreaterThan(0);
    decal.geometry.computeBoundingBox();
    const bb = decal.geometry.boundingBox!;
    expect(bb.max.z).toBeGreaterThan(0.2); // on the front of the body
    a.update(0.016);
    expect(a.face).toBe("neutral");
    a.setEmotion("joy");
    a.update(0.016);
    expect(a.face).toBe("joy");
    a.setEmotion("sadness"); // no sad sprite: falls back to neutral
    a.update(0.016);
    expect(a.face).toBe("neutral");
  });

  it("goes dizzy after four quick hops and keeps the head top above the body", () => {
    const a = createGeneratedAvatar(blob(), { height: 0.8 });
    for (let i = 0; i < 4; i++) {
      a.playGesture("hop");
      a.update(0.1);
    }
    expect(poseAt({ t: 0.5, emotion: "neutral", gesture: null, dizzyUntil: 3, walking: false }).bendX).not.toBe(0);
    expect(a.headTop(new THREE.Vector3()).y).toBeGreaterThan(0.79);
    expect(a.playGesture("backflip")).toBe("none");
  });
});

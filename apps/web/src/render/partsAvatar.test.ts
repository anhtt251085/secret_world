// @vitest-environment node
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createPartsAvatar, rigFromParts } from "./partsAvatar";

/** A tiny creature built the way the Factory generator names its primitives (Y-up, +Z front). */
function creature(): THREE.Group {
  const g = new THREE.Group();
  const add = (name: string, [x, y, z]: number[], r = 0.1) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), new THREE.MeshBasicMaterial());
    m.name = name;
    m.position.set(x, y, z);
    g.add(m);
  };
  add("body", [0, 0.5, 0], 0.3);
  add("belly", [0, 0.5, 0.25], 0.15);
  add("head", [0, 1.1, 0], 0.35);
  add("eye0", [0.12, 1.15, 0.3], 0.06);
  add("glint0", [0.13, 1.17, 0.35], 0.02);
  add("eye1", [-0.12, 1.15, 0.3], 0.06);
  add("glint1", [-0.11, 1.17, 0.35], 0.02);
  add("smile0", [0, 1.0, 0.33], 0.04);
  add("cheek0", [0.2, 1.05, 0.28], 0.04);
  add("ear0", [0.2, 1.42, 0]);
  add("ear1", [-0.2, 1.42, 0]);
  add("arm0", [0.35, 0.55, 0]);
  add("hand0", [0.4, 0.4, 0], 0.06);
  add("arm1", [-0.35, 0.55, 0]);
  add("hand1", [-0.4, 0.4, 0], 0.06);
  add("leg0", [0.15, 0.15, 0]);
  add("leg1", [-0.15, 0.15, 0]);
  add("tail0", [0, 0.4, -0.3], 0.06);
  add("tail1", [0, 0.5, -0.4], 0.05);
  add("tail2", [0, 0.6, -0.45], 0.04);
  add("mystery", [0, 0.3, 0.2], 0.05);
  return g;
}

const tick = (a: { update(dt: number): void }, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 30) a.update(1 / 30);
};
const worldBox = (o: THREE.Object3D) => {
  o.updateWorldMatrix(true, true);
  return new THREE.Box3().setFromObject(o);
};

describe("rigFromParts", () => {
  it("finds every limb by name and side", () => {
    const rig = rigFromParts(creature());
    expect(rig.arms.map((a) => a.name)).toEqual(["armL", "armR"]);
    expect(rig.legs).toHaveLength(2);
    expect(rig.eyes).toHaveLength(2);
    expect(rig.ears).toHaveLength(2);
    expect(rig.tail).toHaveLength(3);
    expect(rig.wings).toHaveLength(0);
    expect(rig.smiles).toHaveLength(1);
    expect(rig.partNames).toContain("mystery");
  });

  it("stands the model on the floor, centred, with the head top above the head", () => {
    const rig = rigFromParts(creature());
    const box = worldBox(rig.root);
    expect(Math.abs(box.min.y)).toBeLessThan(0.03); // the ink hulls sit a hair outside the meshes
    expect((box.min.x + box.max.x) / 2).toBeCloseTo(0, 3);
    const top = rig.top.getWorldPosition(new THREE.Vector3());
    expect(top.y).toBeGreaterThanOrEqual(box.max.y);
  });

  it("nests the tail so the tip follows the base", () => {
    const rig = rigFromParts(creature());
    expect(rig.tail[1].parent).toBe(rig.tail[0]);
    expect(rig.tail[2].parent).toBe(rig.tail[1]);
  });
});

describe("createPartsAvatar", () => {
  it("scales to the requested height", () => {
    const a = createPartsAvatar(creature(), { height: 1.2 });
    const box = worldBox(a.object);
    expect(box.max.y - box.min.y).toBeCloseTo(1.2, 1);
  });

  it("waves with the right arm out to the side, clear of the head", () => {
    const a = createPartsAvatar(creature(), { height: 1 });
    const rest = worldBox(a.rig.arms[1]).max.y;
    expect(a.playGesture("wave")).toBe("procedural");
    tick(a, 0.6);
    const box = worldBox(a.rig.arms[1]);
    expect(box.max.y).toBeGreaterThan(rest + 0.05);
    expect(box.min.x).toBeLessThan(-0.2);
  });

  it("changes the eyes with the mood and turns dizzy after four quick hops", () => {
    const a = createPartsAvatar(creature(), { height: 1 });
    tick(a, 0.5);
    const neutral = a.rig.eyes[0].scale.x;
    a.setEmotion("surprise");
    tick(a, 0.5);
    expect(a.rig.eyes[0].scale.x).toBeGreaterThan(neutral * 1.1);
    for (let i = 0; i < 4; i++) {
      a.playGesture("hop");
      tick(a, 0.2);
    }
    const before = a.rig.eyes[0].rotation.z;
    tick(a, 0.3);
    expect(a.rig.eyes[0].rotation.z).not.toBeCloseTo(before, 2);
  });

  it("reports unknown gestures as none", () => {
    expect(createPartsAvatar(creature()).playGesture("backflip")).toBe("none");
  });
});

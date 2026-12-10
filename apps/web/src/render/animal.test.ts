// @vitest-environment node
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  createAnimalAvatar,
  DIZZY_TAPS,
  EYE_ACTING,
  FAMILY_SPECIES,
  SPECIES,
  SPECIES_FAMILY,
  WEARABLE_SKUS,
} from "./animal";

const world = (o: THREE.Object3D) => {
  o.updateWorldMatrix(true, true);
  return o.getWorldPosition(new THREE.Vector3());
};
const tick = (a: { update(dt: number): void }, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 30) a.update(1 / 30);
};

describe("animal characters", () => {
  it("maps every species to a family and back", () => {
    for (const s of SPECIES) expect(FAMILY_SPECIES[SPECIES_FAMILY[s]]).toBe(s);
  });

  it.each(SPECIES)("builds a %s that stands on the floor at the requested height", (species) => {
    const a = createAnimalAvatar({ species, pattern: "stripes" }, { height: 0.95 });
    expect(a.kind).toBe("animal");
    const box = new THREE.Box3().setFromObject(a.object);
    expect(box.min.y).toBeGreaterThan(-0.03);
    expect(box.min.y).toBeLessThan(0.03);
    expect(world(a.rig.head).y).toBeGreaterThan(0.4);
    expect(a.rig.eyes).toHaveLength(2);
    a.dispose();
  });

  it("acts emotions with lids and brows", () => {
    const a = createAnimalAvatar({ species: "dog" });
    a.setEmotion("calm");
    tick(a, 1);
    expect(a.faceState.expression).toBe("calm");
    // unimpressed: heavy lids (half closed or more)
    expect(a.rig.eyes[0].lid.rotation.x).toBeGreaterThan(EYE_ACTING.neutral.lid[0] + 0.8);
    a.setEmotion("surprise");
    tick(a, 1);
    expect(a.rig.eyes[0].lid.rotation.x).toBeLessThan(-1.3);
    a.setEmotion("unknown-emotion");
    expect(a.faceState.expression).toBe("neutral");
  });

  it("pupils look toward the target", () => {
    const a = createAnimalAvatar({ species: "cat" });
    const target = new THREE.Object3D();
    target.position.set(3, 0.6, 2); // to the character's left (+x)
    a.lookAt(target);
    tick(a, 0.5);
    const yaws = a.rig.eyes.map((e) => e.pupil.rotation.y);
    expect(Math.max(...yaws)).toBeGreaterThan(0.2);
  });

  it("waves a paw above the shoulder", () => {
    const a = createAnimalAvatar({ species: "bear" });
    const paw = a.rig.armR.getObjectByName("paw")!;
    const shoulder = world(a.rig.armR).y;
    expect(world(paw).y).toBeLessThan(shoulder);
    expect(a.playGesture("wave")).toBe("procedural");
    tick(a, 0.6);
    expect(world(paw).y).toBeGreaterThan(shoulder);
    expect(a.playGesture("moonwalk")).toBe("none");
  });

  it("walks when moved", () => {
    const a = createAnimalAvatar({ species: "bunny" });
    a.update(1 / 30);
    let moved = 0;
    for (let i = 0; i < 20; i++) {
      a.object.position.x += 0.02;
      a.update(1 / 30);
      moved = Math.max(moved, Math.abs(a.rig.legL.rotation.x));
    }
    expect(moved).toBeGreaterThan(0.2);
  });

  it(`gets dizzy after ${DIZZY_TAPS} quick taps, then recovers`, () => {
    const a = createAnimalAvatar({ species: "cat" });
    for (let i = 0; i < DIZZY_TAPS - 1; i++) {
      a.playGesture("hop");
      tick(a, 0.3);
    }
    expect(a.faceState.dizzy).toBe(false);
    a.playGesture("hop");
    a.update(1 / 30);
    expect(a.faceState.dizzy).toBe(true);
    expect(a.rig.eyes[0].cross.visible).toBe(true);
    expect(a.rig.stars.visible).toBe(true);
    tick(a, 3);
    expect(a.faceState.dizzy).toBe(false);
    expect(a.rig.eyes[0].pupil.visible).toBe(true);
  });

  it("wears catalog clothes and takes them off again", () => {
    const a = createAnimalAvatar({ species: "dog" });
    const count = () => {
      let n = 0;
      a.object.traverse((o) => (n += o.userData.wearable ? 1 : 0));
      return n;
    };
    a.setOutfit([...WEARABLE_SKUS, "bed_basic"]);
    expect(a.outfit.sort()).toEqual([...WEARABLE_SKUS].sort());
    expect(count()).toBeGreaterThan(WEARABLE_SKUS.length);
    expect(a.rig.feet.every((f) => !f.visible)).toBe(true); // sneakers replace bare feet
    expect(a.object.getObjectByName("tummy")!.visible).toBe(false); // covered by the top
    a.setOutfit(["hat_straw"]);
    expect(a.outfit).toEqual(["hat_straw"]);
    expect(a.rig.feet.every((f) => f.visible)).toBe(true);
    expect(a.object.getObjectByName("tummy")!.visible).toBe(true);
    a.setOutfit([]);
    expect(count()).toBe(0);
  });
});

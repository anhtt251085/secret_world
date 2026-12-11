import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildEnvironment, KIT_SCALE, ROOM_LAYOUT, type Kit } from "./environment";

function box(name: string, w: number, h: number, d: number, material = "wood"): THREE.Object3D {
  const mat = new THREE.MeshStandardMaterial({ color: 0x888888 });
  mat.name = material;
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.translate(0, h / 2, 0);
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  return m;
}

function fakeKit(): Kit {
  const kit: Kit = new Map();
  for (const n of ["wall", "wallWindow", "wallDoorway"]) kit.set(n, box(n, 1, 1.29, 0.05, "_defaultMat"));
  for (const p of ROOM_LAYOUT.decor) if (!kit.has(p.piece)) kit.set(p.piece, box(p.piece, 0.3, 0.4, 0.3));
  kit.set("bedSingle", box("bedSingle", 0.57, 0.37, 1.12, "carpet"));
  return kit;
}

describe("environment", () => {
  it("builds a plain room without a kit", () => {
    const env = buildEnvironment(6, 6, null);
    expect(env.kit).toBe(false);
    expect(env.object.getObjectByName("floor")).toBeTruthy();
    expect(env.piece("bedSingle")).toBeNull();
    const walls = new THREE.Box3().setFromObject(env.object);
    expect(walls.max.y).toBeGreaterThan(1.5); // walls stand around the floor
    env.dispose();
  });

  it("furnishes the room from the kit, recoloured and casting shadows", () => {
    const env = buildEnvironment(6, 6, fakeKit());
    expect(env.kit).toBe(true);
    expect(env.obstacles.length).toBe(ROOM_LAYOUT.decor.filter((p) => p.solid).length);
    expect(env.lights.length).toBeGreaterThan(0); // lamps glow
    const bed = env.piece("bedSingle")!;
    expect(bed.scale.x).toBeCloseTo(KIT_SCALE);
    const mesh = bed as THREE.Mesh;
    expect(mesh.castShadow).toBe(true);
    expect((mesh.material as THREE.MeshStandardMaterial).color.getHex()).not.toBe(0x888888);
    // Wall tiles stretch to fill each side exactly.
    const bounds = new THREE.Box3();
    env.object.traverse((o) => {
      if (o.name === "wall" || o.name === "wallWindow" || o.name === "wallDoorway") bounds.expandByObject(o);
    });
    expect(bounds.min.x).toBeLessThan(-2.95);
    expect(bounds.max.x).toBeGreaterThan(2.95);
    env.dispose();
  });

  it("keeps the character's target on the floor and out of furniture", () => {
    const env = buildEnvironment(6, 6, fakeKit());
    const t = env.clamp(new THREE.Vector3(10, 0, -10));
    expect(env.walk.containsPoint(new THREE.Vector2(t.x, t.z))).toBe(true);
    for (const o of env.obstacles) {
      const p = env.clamp(new THREE.Vector3(o.x, 0, o.z), 0.3);
      const inside = env.obstacles.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < q.r + 0.29 && q === o);
      expect(inside).toBe(false);
    }
    env.dispose();
  });
});

import * as THREE from "three";
import { describe, expect, it } from "vitest";
import catalog from "../../../../assets/catalog/catalog_v1.json";
import themes from "../../../../assets/scenes/themes.json";
import { buildEnvironment, buildWorld, environmentFor, ENVIRONMENTS, KIT_SCALE, ROOM_LAYOUT, ROOM_SKUS, WORLD_SKUS, type Kit } from "./environment";
import { ROOM_THEMES } from "./rooms25d";
import { PLAZA, SCENERY, WORLD_THEMES } from "./worlds25d";
import { pickQuality } from "./postfx";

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

describe("environments as products", () => {
  it("maps catalog SKUs to environments, defaulting to the starter cozy room", () => {
    expect(environmentFor("env_neon_rain").kind).toBe("city");
    expect(environmentFor("env_neon_city").kind).toBe("city");
    expect(environmentFor(undefined)).toBe(ENVIRONMENTS.env_cozy_home);
    expect(environmentFor("env_cozy_room")).toBe(ENVIRONMENTS.env_cozy_home); // retired SKUs fall back
  });

  it("builds the v1 3D cozy room: shell, window view, door, own props and routing", () => {
    const room = buildWorld(environmentFor("env_cozy_home"), 6, 6, null, "v1");
    expect(room.kind).toBe("room");
    expect(room.camera.follow).toBe(false);
    for (const name of ["room.cozy.v1:shell", "window_backdrop", "door", "fairy_lights", "col_floor"]) {
      expect(room.object.getObjectByName(name), name).toBeTruthy();
    }
    // Every starter and shop item has a cozy look; unknown items get a soft placeholder, never the old kit.
    for (const sku of ["bed_basic", "chair_wood", "book_picture", "ball_red", "lamp_moon", "sofa_cloud", "novel_stars"]) {
      expect(room.itemProp?.(sku)?.name, sku).toBe(`prop:${sku}`);
    }
    expect(room.itemProp?.("unknown")).toBeTruthy();
    expect(room.piece("bedSingle")).toBeNull();
    // Walking goes around the bed instead of through it.
    room.setScene?.({
      schema: "tla.environment.v1", template: "room.cozy.v1@1.0.0", theme: "env_cozy_home", mode: "room3d",
      camera: "room.fixed.v1", lighting: "cozy.day", weather: null, bounds_m: [6, 6], grid_m: 0.25,
      spawn: [0, 2], door: [-2.6, 1.5], agent_radius_m: 0.2, colliders: [], anchors: [], revision: 1,
      placements: [{ instance_id: "b", sku: "bed_basic", entitlement_id: null, position_m: [0, 0, 0], yaw_deg: 0, anchor: null, footprint_m: [1.8, 1.8] }],
    });
    const path = room.route!(new THREE.Vector3(0, 0, 2), new THREE.Vector3(0, 0, -2));
    expect(path.length).toBeGreaterThan(1);
    for (const p of path) expect(Math.abs(p.x) < 1.1 && Math.abs(p.z) < 1.1).toBe(false);
    expect(room.spawnPoint!().z).toBe(2);
    // Taps inside furniture snap to the nearest free spot.
    const c = room.clamp(new THREE.Vector3(0, 0, 0));
    expect(Math.abs(c.x) >= 1.1 || Math.abs(c.z) >= 1.1).toBe(true);
    room.update?.(0.016, 1, new THREE.Vector3(1, 0, 0));
    room.dispose();
  });

  it("builds the v2 painted 2.5D cozy room: painted planes, card props, a fixed view and the same walking", () => {
    const room = buildWorld(environmentFor("env_cozy_home"), 6, 6, null);
    expect(room.object.name).toBe("environment:room.cozy.v2");
    for (const name of ["room.cozy.v2:shell", "wall_back", "wall_left", "col_floor"]) expect(room.object.getObjectByName(name), name).toBeTruthy();
    // Fixed three-quarter view: no orbiting.
    expect(room.camera.azimuth![0]).toBe(room.camera.azimuth![1]);
    for (const sku of ["bed_basic", "chair_wood", "book_picture", "ball_red", "lamp_moon", "sofa_cloud", "novel_stars", "unknown"]) {
      const prop = room.itemProp!(sku)!;
      expect(prop.name, sku).toBe(`prop:${sku}`);
      expect(prop.getObjectByName(`card:${sku}`), sku).toBeTruthy();
    }
    room.setScene?.({
      schema: "tla.environment.v1", template: "room.cozy.v1@1.0.0", theme: "env_cozy_home", mode: "room3d",
      camera: "room.fixed.v1", lighting: "cozy.day", weather: null, bounds_m: [6, 6], grid_m: 0.25,
      spawn: [0, 2], door: [-2.6, 1.5], agent_radius_m: 0.2, colliders: [], anchors: [], revision: 1,
      placements: [{ instance_id: "b", sku: "bed_basic", entitlement_id: null, position_m: [0, 0, 0], yaw_deg: 0, anchor: null, footprint_m: [1.8, 1.8] }],
    });
    const path = room.route!(new THREE.Vector3(0, 0, 2), new THREE.Vector3(0, 0, -2));
    for (const p of path) expect(Math.abs(p.x) < 1.1 && Math.abs(p.z) < 1.1).toBe(false);
    room.dispose();
  });

  it("builds every painted room: its own shell, drifting particles, the cozy furniture and the same walking", () => {
    const skus = (catalog.items as { sku: string; slot: string }[]).filter((i) => i.slot === "environment").map((i) => i.sku);
    for (const [sku, theme] of Object.entries(ROOM_SKUS)) {
      expect(skus, sku).toContain(sku);
      expect(ROOM_THEMES[theme], sku).toBeTruthy();
      expect((themes.themes as Record<string, { mode: string }>)[sku]?.mode, sku).toBe("room3d");
      const room = buildWorld(environmentFor(sku), 6, 6, null);
      expect(room.object.name).toBe(`environment:room.${theme}.v2`);
      for (const name of [`room.${theme}.v2:shell`, "wall_back", "wall_left", "col_floor"]) expect(room.object.getObjectByName(name), `${sku} ${name}`).toBeTruthy();
      expect(room.camera.azimuth![0]).toBe(room.camera.azimuth![1]);
      expect(room.itemProp!("bed_basic")!.getObjectByName("card:bed_basic"), sku).toBeTruthy();
      // The air moves: particles drift and wrap round inside the room.
      const air = room.object.children.find((c) => c.name.startsWith("particles:"))!;
      expect(air, sku).toBeTruthy();
      const pts = air.children[0] as THREE.Points;
      const before = Array.from(pts.geometry.attributes.position.array as Float32Array);
      for (let i = 0; i < 120; i++) room.update!(1 / 30, i / 30, new THREE.Vector3());
      const after = Array.from(pts.geometry.attributes.position.array as Float32Array);
      expect(after, sku).not.toEqual(before);
      for (let i = 0; i < after.length; i += 3) {
        expect(Math.abs(after[i]), sku).toBeLessThanOrEqual(3.01);
        expect(after[i + 1], sku).toBeGreaterThanOrEqual(-0.01);
        expect(Math.abs(after[i + 2]), sku).toBeLessThanOrEqual(3.01);
      }
      room.dispose();
    }
    // Every environment the catalog sells has a look; none falls back to the starter room by accident.
    for (const sku of skus) expect(ENVIRONMENTS[sku], sku).toBeTruthy();
  });

  it("builds every painted open world: ground, panorama, scenery, air that follows, a follow camera and a round plaza", () => {
    const skus = (catalog.items as { sku: string; slot: string }[]).filter((i) => i.slot === "environment").map((i) => i.sku);
    expect(Object.keys(WORLD_SKUS).length).toBeGreaterThanOrEqual(8);
    for (const [sku, id] of Object.entries(WORLD_SKUS)) {
      expect(skus, sku).toContain(sku);
      const theme = WORLD_THEMES[id];
      expect(theme, sku).toBeTruthy();
      expect((themes.themes as Record<string, { mode: string }>)[sku]?.mode, sku).toBe("district");
      for (const s of theme.scenery) expect(SCENERY[s.art], `${sku} ${s.art}`).toBeTruthy();
      const world = buildWorld(environmentFor(sku), 6, 6, null);
      expect(world.object.name).toBe(`world:${id}.v2`);
      for (const name of ["col_floor", "ground_far", "panorama", "scenery"]) expect(world.object.getObjectByName(name), `${sku} ${name}`).toBeTruthy();
      expect(world.object.getObjectByName("scenery")!.children.length, sku).toBeGreaterThan(10);
      expect(world.camera.follow, sku).toBe(true);
      expect(world.camera.azimuth, sku).toBeNull();
      expect(world.itemProp!("bed_basic")!.getObjectByName("card:bed_basic"), sku).toBeTruthy();
      // Walking stays on the plaza and out of the scenery standing on it.
      for (const [x, z] of [[30, 0], [-3, 50], [0, 0], [6, -6], [0, -3.2]]) {
        const t = world.clamp(new THREE.Vector3(x, 0, z));
        expect(Math.hypot(t.x, t.z), `${sku} ${x},${z}`).toBeLessThanOrEqual(PLAZA);
        for (const o of world.obstacles) expect(Math.hypot(t.x - o.x, t.z - o.z), `${sku} ${x},${z}`).toBeGreaterThanOrEqual(o.r + 0.29);
      }
      expect(world.clamp(world.spawnPoint!()).distanceTo(world.spawnPoint!()), sku).toBeLessThan(1e-6);
      // The air drifts and travels with the character.
      const air = world.object.children.find((c) => c.name.startsWith("particles:"))!;
      expect(air, sku).toBeTruthy();
      const pts = air.children[0] as THREE.Points;
      const before = Array.from(pts.geometry.attributes.position.array as Float32Array);
      for (let i = 0; i < 60; i++) world.update!(1 / 30, i / 30, new THREE.Vector3(4, 0, -2));
      expect(Array.from(pts.geometry.attributes.position.array as Float32Array), sku).not.toEqual(before);
      expect(air.position.x, sku).toBe(4);
      // Scenery right in front of the camera fades so it never hides the character.
      const card = world.object.getObjectByName("scenery")!.children[0].children.find((c) => c.name.startsWith("card:")) as THREE.Mesh;
      world.object.updateMatrixWorld(true);
      const cam = new THREE.PerspectiveCamera();
      const at = card.getWorldPosition(new THREE.Vector3());
      const render = (x: number) => {
        cam.position.set(at.x + x, 2, at.z);
        cam.updateMatrixWorld(true);
        (card.onBeforeRender as (...a: unknown[]) => void)(null, null, cam, null, null, null);
        return (card.material as THREE.MeshBasicMaterial).opacity;
      };
      expect(render(1), sku).toBeLessThan(0.3);
      expect(render(12), sku).toBe(1);
      world.dispose();
    }
  });

  it("builds the neon district: towers, neon, hologram, traffic, a follow camera and haze", () => {
    const city = buildWorld(environmentFor("env_neon_city"), 6, 6, null);
    expect(city.kind).toBe("city");
    for (const name of ["towers", "neon", "hologram", "ground", "billboard"]) {
      expect(city.object.getObjectByName(name), name).toBeTruthy();
    }
    expect(city.object.getObjectByName("rain")).toBeUndefined();
    expect(city.camera.follow).toBe(true);
    expect(city.fog).toBeTruthy();
    expect(city.reflections).toBe(true);
    // Far bigger than a room: the skyline reaches hundreds of metres.
    const bounds = new THREE.Box3().setFromObject(city.object.getObjectByName("towers")!);
    expect(bounds.max.x - bounds.min.x).toBeGreaterThan(300);
    // Traffic and signs animate without errors.
    city.update?.(0.016, 1, new THREE.Vector3());
    city.dispose();
  });

  it("the rain district adds rain that follows the character", () => {
    const city = buildWorld(environmentFor("env_neon_rain"), 6, 6, null);
    const rain = city.object.getObjectByName("rain") as THREE.LineSegments;
    expect(rain).toBeTruthy();
    city.update?.(0.016, 1, new THREE.Vector3(5, 0, 5));
    const pos = rain.geometry.attributes.position;
    let sx = 0;
    for (let i = 0; i < pos.count; i++) sx += pos.getX(i);
    expect(sx / pos.count).toBeGreaterThan(3); // centred near the focus at x = 5
    city.dispose();
  });

  it("keeps the character on the plaza, out of props, and gives items a city look", () => {
    const city = buildWorld(environmentFor("env_neon_city"), 6, 6, null);
    const far = city.clamp(new THREE.Vector3(100, 0, 0));
    expect(Math.hypot(far.x, far.z)).toBeLessThanOrEqual(10.01);
    for (const o of city.obstacles) {
      const p = city.clamp(new THREE.Vector3(o.x, 0, o.z));
      expect(Math.hypot(p.x - o.x, p.z - o.z)).toBeGreaterThanOrEqual(o.r + 0.29);
    }
    for (const sku of ["bed_basic", "chair_wood", "sofa_cloud", "lamp_moon", "book_picture", "ball_red"]) {
      expect(city.itemProp?.(sku), sku).toBeTruthy();
    }
    expect(city.itemProp?.("unknown")).toBeNull();
    city.dispose();
  });
});

describe("post effects quality", () => {
  it("lets ?fx override and keeps weak phones on the plain path", () => {
    expect(pickQuality("?fx=low", { hardwareConcurrency: 16 })).toBe("low");
    expect(pickQuality("?fx=high", { hardwareConcurrency: 2 })).toBe("high");
    expect(pickQuality("", { hardwareConcurrency: 4 })).toBe("low");
    expect(pickQuality("", { hardwareConcurrency: 8, deviceMemory: 2 })).toBe("low");
    expect(pickQuality("", { hardwareConcurrency: 8, deviceMemory: 8 })).toBe("high");
  });
});

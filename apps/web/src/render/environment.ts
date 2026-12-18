/**
 * Environments the character is placed in. The product's environments are open-world neon
 * city districts (render/city.ts); this module holds the shared types, the catalog mapping
 * and an indoor room builder (a furnished diorama) kept for interiors.
 *
 * The indoor room: a furnished 3D diorama built from a modular kit
 * (Kenney's CC0 furniture kit, packed into one GLB by scripts/obj_kit.py).
 *
 * The layout is data (ROOM_LAYOUT): which kit piece goes where, in metres, around the room's
 * centre. The character is simply put into this environment and walks on its floor. Without
 * the kit (models not fetched, offline) a soft procedural room is built instead, so the scene
 * always renders.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { SceneDNA } from "../api/client";
import { buildCity, type CityPreset } from "./city";
import { buildCozyRoom, COZY_MOOD } from "./cozyRoom";
import { buildCozyRoom25D } from "./cozyRoom25d";
import { ROOM_MOODS, ROOM_THEMES } from "./rooms25d";
import { buildWorld25D, WORLD_MOODS, WORLD_THEMES } from "./worlds25d";

/** Kit pieces are authored on a 1 m grid; the world uses this many metres per kit metre. */
export const KIT_SCALE = 1.5;

/** Pastel recolour of the kit's shared materials (by material name). */
export const PALETTE: Record<string, number> = {
  wood: 0xe9c39b,
  woodDark: 0xb98a66,
  carpet: 0xff9fbf,
  carpetDarker: 0xf27aa5,
  carpetWhite: 0xfff7f0,
  metal: 0xa6e3d8,
  metalLight: 0xe6f3ff,
  metalMedium: 0xb8c4d6,
  metalDark: 0x7d8597,
  plant: 0x86d48a,
  lamp: 0xfff3c4,
  fur: 0xc99060,
  _defaultMat: 0xfff3ea,
};
const WALL = 0xffd9e6;
const WALL_TRIM = 0xffffff;
const FLOOR = 0xf2cfa8;

export interface Placement {
  piece: string;
  /** Centre on the floor, metres from the room centre (x right, z toward the camera). */
  x: number;
  z: number;
  /** Height above the floor, metres. */
  y?: number;
  /** Degrees around the vertical axis. */
  rot?: number;
  /** Extra scale on top of KIT_SCALE. */
  scale?: number;
  /** Placed pieces are solid: the character walks around them. */
  solid?: boolean;
}

export interface RoomLayout {
  /** Wall pieces per side (from left to right as seen from inside): kit names. */
  back: string[];
  left: string[];
  right: string[];
  decor: Placement[];
}

/** A cosy bedroom-living room. Room-item positions from the server sit around this decor. */
export const ROOM_LAYOUT: RoomLayout = {
  back: ["wall", "wallWindow", "wallWindow", "wall"],
  left: ["wall", "wallWindow", "wall", "wall"],
  right: ["wall", "wall", "wallDoorway", "wall"],
  decor: [
    { piece: "rugRounded", x: 0.1, z: 0.3, scale: 1.7 },
    { piece: "rugRound", x: -1.9, z: 1.7, scale: 1.0 },
    { piece: "bookcaseOpen", x: 0.1, z: -2.78, solid: true },
    { piece: "books", x: -0.2, z: -2.78, y: 0.62 },
    { piece: "books", x: 0.35, z: -2.78, y: 0.97, rot: 180 },
    { piece: "plantSmall2", x: 0.15, z: -2.8, y: 1.32 },
    { piece: "pottedPlant", x: -2.7, z: -0.4, solid: true, scale: 1.2 },
    { piece: "pottedPlant", x: 2.65, z: 2.6, solid: true, scale: 1.4 },
    { piece: "sideTable", x: -2.65, z: -2.7, solid: true },
    { piece: "lampRoundTable", x: -2.65, z: -2.7, y: 0.66 },
    { piece: "lampRoundFloor", x: 2.7, z: -2.7, solid: true },
    { piece: "loungeSofa", x: -2.55, z: 1.2, rot: 90, solid: true },
    { piece: "pillow", x: -2.6, z: 0.85, y: 0.32, rot: 80, scale: 1.2 },
    { piece: "tableCoffee", x: -1.55, z: 1.2, rot: 90, solid: true },
    { piece: "bear", x: -1.5, z: 1.15, y: 0.34, rot: 60, scale: 0.6 },
    { piece: "cardboardBoxOpen", x: 2.55, z: 1.2, rot: -20, solid: true },
    { piece: "coatRackStanding", x: 2.7, z: -0.2, solid: true },
    { piece: "plantSmall1", x: -2.87, z: -1.55, y: 0.95, rot: 90 },
  ],
};

/** Lighting and sky of an environment: the same room sells again as a different mood. */
export interface Mood {
  /** Window sky gradient, top to bottom. */
  sky: [string, string, string];
  /** Scene background gradient behind the diorama, top to bottom. */
  backdrop: string[];
  hemi: { sky: number; ground: number; intensity: number };
  /** Key light (sun or moon) that casts the shadows. */
  key: { color: number; intensity: number };
  /** Back light that outlines the character, the classic animated-film rim. */
  rim: { color: number; intensity: number };
  ambient: number;
  lamp: number;
  hills: number;
  leaves: number;
  bloom: number;
  exposure: number;
  stars?: boolean;
  fairyLights?: boolean;
}

export const MOODS = {
  day: {
    sky: ["#9fd8ff", "#dff3ff", "#fff4e8"],
    backdrop: ["#ffeef6", "#fde2ec"],
    hemi: { sky: 0xfff6fb, ground: 0xf3d6e4, intensity: 1.2 },
    key: { color: 0xfff1e0, intensity: 1.7 },
    rim: { color: 0xd8ecff, intensity: 1.4 },
    ambient: 0.25,
    lamp: 1.0,
    hills: 0xa9e3a0,
    leaves: 0x6fcf7f,
    bloom: 0.15,
    exposure: 1.0,
  },
  night: {
    sky: ["#141a4a", "#2b2f7a", "#6a4f9e"],
    backdrop: ["#2a2350", "#493a78"],
    hemi: { sky: 0x8a8fe0, ground: 0x3a2f5c, intensity: 0.75 },
    key: { color: 0xa8b8ff, intensity: 0.75 },
    rim: { color: 0xb38cff, intensity: 1.8 },
    ambient: 0.12,
    lamp: 1.8,
    hills: 0x3d5a7a,
    leaves: 0x2f4f6a,
    bloom: 0.45,
    exposure: 1.05,
    stars: true,
    fairyLights: true,
  },
  neon: {
    sky: ["#05040f", "#1a0d33", "#6b2a6e"],
    backdrop: ["#04030c", "#160b2e", "#5a2266"],
    hemi: { sky: 0x5a5cff, ground: 0x1a0c2a, intensity: 0.7 },
    key: { color: 0x9fb4ff, intensity: 0.9 },
    rim: { color: 0xff3fb4, intensity: 1.5 },
    ambient: 0.9,
    lamp: 1,
    hills: 0,
    leaves: 0,
    bloom: 0.6,
    exposure: 1.1,
  },
  neonRain: {
    sky: ["#03040c", "#0f1530", "#3a2a6a"],
    backdrop: ["#02030a", "#0c1230", "#33286a"],
    hemi: { sky: 0x4a6aff, ground: 0x0c1020, intensity: 0.6 },
    key: { color: 0x8fb0ff, intensity: 0.7 },
    rim: { color: 0x29e6ff, intensity: 1.6 },
    ambient: 1.1,
    lamp: 1,
    hills: 0,
    leaves: 0,
    bloom: 0.7,
    exposure: 1.1,
  },
} satisfies Record<string, Mood>;

export type EnvironmentDef =
  | { kind: "room"; layout: RoomLayout; mood: Mood }
  | { kind: "cozy"; mood: Mood; /** A painted room theme (rooms25d.ts); the cozy room when absent. */ theme?: string }
  | { kind: "city"; city: CityPreset; mood: Mood }
  | { kind: "world"; /** A painted open world (worlds25d.ts). */ world: string; mood: Mood };

/** Catalog environment SKUs (slot "environment") and what they look like. */
export const ENVIRONMENTS: Record<string, EnvironmentDef> = {
  // Starter room (room.cozy.v1). Placeholder art until the commissioned room kit arrives.
  env_cozy_home: { kind: "cozy", mood: COZY_MOOD },
  env_neon_city: {
    kind: "city",
    city: { rain: false, fog: { color: 0x2a1240, density: 0.011 }, wetness: 0.35, seed: 20261211 },
    mood: MOODS.neon,
  },
  env_neon_rain: {
    kind: "city",
    city: { rain: true, fog: { color: 0x141a3a, density: 0.016 }, wetness: 0.12, seed: 777 },
    mood: MOODS.neonRain,
  },
};

/** The painted 2.5D rooms beyond the starter room: environment SKU -> room theme id. */
export const ROOM_SKUS: Record<string, string> = {
  env_starlight_bedroom: "starlight",
  env_sakura_tearoom: "sakura",
  env_under_sea: "ocean",
  env_candy_cafe: "candy",
  env_snow_cabin: "cabin",
  env_star_station: "station",
  env_wizard_library: "library",
  env_tet_home: "tet",
  env_treehouse: "treehouse",
};
for (const [sku, theme] of Object.entries(ROOM_SKUS)) ENVIRONMENTS[sku] = { kind: "cozy", theme, mood: { ...COZY_MOOD, ...ROOM_MOODS[theme] } };
/** The painted 2.5D open worlds: environment SKU -> world theme id. */
export const WORLD_SKUS: Record<string, string> = {
  env_sakura_hills: "sakura",
  env_candy_kingdom: "candy",
  env_coral_reef: "reef",
  env_lantern_town: "lantern",
  env_snow_village: "snow",
  env_mushroom_forest: "mushroom",
  env_cloud_kingdom: "clouds",
  env_sunset_beach: "beach",
};
for (const [sku, world] of Object.entries(WORLD_SKUS)) ENVIRONMENTS[sku] = { kind: "world", world, mood: { ...COZY_MOOD, ...WORLD_MOODS[world] } };
export const DEFAULT_ENVIRONMENT = "env_cozy_home";

/**
 * Builds whichever kind of environment a catalog entry describes. The cozy room is painted 2.5D in v2.0;
 * `style: "v1"` builds the v1.0 3D room (for comparison).
 */
export function buildWorld(def: EnvironmentDef, width: number, depth: number, kit: Kit | null, style: "v1" | "v2" = "v2"): Environment {
  if (def.kind === "city") return buildCity(def.city, def.mood);
  if (def.kind === "world") return buildWorld25D(WORLD_THEMES[def.world], def.mood);
  if (def.kind === "cozy")
    return style === "v2" ? buildCozyRoom25D(width, depth, def.mood, def.theme ? ROOM_THEMES[def.theme] : undefined) : buildCozyRoom(width, depth, def.mood);
  return buildEnvironment(width, depth, kit, def);
}

export function environmentFor(sku: string | null | undefined): EnvironmentDef {
  return ENVIRONMENTS[sku ?? DEFAULT_ENVIRONMENT] ?? ENVIRONMENTS[DEFAULT_ENVIRONMENT];
}

/** A vertical gradient as a texture (sky in the windows, backdrop behind the room). */
export function gradientTexture(stops: string[], stars = false): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = stars ? 256 : 4;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    stops.forEach((s, i) => grad.addColorStop(i / Math.max(1, stops.length - 1), s));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, c.width, 128);
    if (stars) {
      let seed = 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      ctx.fillStyle = "#ffffff";
      for (let i = 0; i < 90; i++) {
        const r = rnd() < 0.15 ? 1.2 : 0.6;
        ctx.globalAlpha = 0.5 + rnd() * 0.5;
        ctx.beginPath();
        ctx.arc(rnd() * c.width, rnd() * 90, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** How the camera frames an environment. */
export interface CameraSpec {
  /** Keep the character in frame as it walks (open worlds). */
  follow: boolean;
  fov: number;
  start: [number, number, number];
  target: [number, number, number];
  minDistance: number;
  maxDistance: number;
  minPolar: number;
  maxPolar: number;
  /** Allowed orbit around the vertical axis, or null for all the way round. */
  azimuth: [number, number] | null;
}

export const ROOM_CAMERA: CameraSpec = {
  follow: false,
  fov: 34,
  start: [0, 3.5, 6.3],
  target: [0, 0.55, -0.3],
  minDistance: 4,
  maxDistance: 13,
  minPolar: 0.55,
  maxPolar: 1.32,
  azimuth: [-0.75, 0.75],
};

export interface Environment {
  kind: "room" | "city";
  object: THREE.Group;
  /** Floor rectangle the character may walk on (x/z, metres). */
  walk: THREE.Box2;
  /** Circles the character keeps out of. */
  obstacles: { x: number; z: number; r: number }[];
  /** Fresh copy of a kit piece (fitted to world scale), or null when the kit lacks it. */
  piece(name: string): THREE.Object3D | null;
  /** Where to put the character's target so it stays on the floor and out of furniture. */
  clamp(target: THREE.Vector3, radius?: number): THREE.Vector3;
  /** Lamps and window light, for the renderer's light setup. */
  lights: THREE.Light[];
  kit: boolean;
  mood: Mood;
  camera: CameraSpec;
  /** Item positions from the server (a 6 m room) are spread by this factor to fit the space. */
  itemSpread?: number;
  /** Distance haze (open worlds). */
  fog?: THREE.FogExp2;
  /** Capture the surroundings into the environment map so glossy surfaces reflect them. */
  reflections?: boolean;
  /** The environment's own look for a catalog item (furniture, toys), if it has one. */
  itemProp?(sku: string): THREE.Object3D | null;
  /** Walking route (waypoints) around furniture; environments without it walk straight. */
  route?(from: THREE.Vector3, to: THREE.Vector3): THREE.Vector3[];
  /** The server's EnvironmentDNA for this room (placements, colliders), to keep walking rules in sync. */
  setScene?(dna: SceneDNA | null): void;
  /** Where the character enters the room. */
  spawnPoint?(): THREE.Vector3;
  /** Animation: traffic, signs, rain. `focus` is where the camera looks (the character). */
  update?(dt: number, elapsed: number, focus: THREE.Vector3): void;
  dispose(): void;
}

export type Kit = Map<string, THREE.Object3D>;

export async function loadKit(url: string): Promise<Kit> {
  const gltf = await new GLTFLoader().loadAsync(url);
  const kit: Kit = new Map();
  for (const node of [...gltf.scene.children]) kit.set(node.name, node);
  return kit;
}

function recolour(root: THREE.Object3D, materials: Map<string, THREE.Material>, wall: boolean, glow = 1) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.castShadow = true;
    m.receiveShadow = true;
    const src = m.material as THREE.MeshStandardMaterial;
    const name = src.name || "_defaultMat";
    const key = wall ? `wall:${name}` : name;
    let mat = materials.get(key);
    if (!mat) {
      const std = src.clone();
      std.roughness = 0.85;
      std.metalness = 0;
      const color = wall
        ? name === "_defaultMat"
          ? WALL
          : name === "glass"
            ? 0xdff4ff
            : WALL_TRIM
        : (PALETTE[name] ?? std.color.getHex());
      std.color.setHex(color);
      if (name === "glass") {
        std.transparent = true;
        std.opacity = 0.25;
        std.depthWrite = false;
      }
      if (name === "lamp") {
        std.emissive.setHex(0xffe8a8);
        std.emissiveIntensity = 0.9 * glow;
      }
      mat = std;
      materials.set(key, mat);
    }
    m.material = mat;
  });
}

/** A gradient sky with soft hills and round trees, seen only through the windows. */
function outdoors(width: number, depth: number, mood: Mood): THREE.Group {
  const g = new THREE.Group();
  g.name = "outdoors";
  const tex = gradientTexture(mood.sky, mood.stars);
  const back = -depth / 2 - 1.0; // close behind the wall: hidden from above, seen through windows
  const skyMat = new THREE.MeshBasicMaterial({ map: tex, fog: false });
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(width + 2, 1.9), skyMat);
  sky.position.set(0, 0.4, back);
  const skyLeft = new THREE.Mesh(new THREE.PlaneGeometry(depth + 2, 1.9), skyMat);
  skyLeft.position.set(-width / 2 - 1.0, 0.4, 1);
  skyLeft.rotation.y = Math.PI / 2;
  g.add(sky, skyLeft);
  const hillMat = new THREE.MeshLambertMaterial({ color: mood.hills });
  for (const [x, s] of [[-3, 2.2], [0.8, 2.8], [4, 2]] as const) {
    const hill = new THREE.Mesh(new THREE.SphereGeometry(s, 24, 12), hillMat);
    hill.scale.set(1, 0.3, 0.15);
    hill.position.set(x, -0.3, back + 0.35);
    g.add(hill);
  }
  const leaf = new THREE.MeshLambertMaterial({ color: mood.leaves });
  const trunk = new THREE.MeshLambertMaterial({ color: 0xb98a66 });
  for (const [x, dz, s] of [[-1.9, 0.55, 0.6], [-0.4, 0.4, 0.75], [1.1, 0.6, 0.55], [2.6, 0.35, 0.7]] as const) {
    const z = back + dz;
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * s, 0.09 * s, 0.9 * s), trunk);
    t.position.set(x, 0.45 * s, z);
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.55 * s, 16, 12), leaf);
    crown.position.set(x, 1.15 * s, z);
    g.add(t, crown);
  }
  return g;
}

/** A drooping string of glowing bulbs along the back wall, with a few real lights for colour. */
function fairyLights(
  width: number,
  depth: number,
  wallH: number,
  lights: THREE.Light[],
  owned: { dispose(): void }[],
): THREE.Group {
  const g = new THREE.Group();
  g.name = "fairy_lights";
  const colors = [0xffd27a, 0xff9ec7, 0x9ee7ff, 0xc8a8ff];
  const bulb = new THREE.SphereGeometry(0.035, 10, 8);
  owned.push(bulb);
  const mats = colors.map((c) => {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(3) });
    owned.push(m);
    return m;
  });
  const wire: THREE.Vector3[] = [];
  const z = -depth / 2 + 0.04;
  const top = wallH - 0.12;
  const n = 40;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const x = -width / 2 + 0.2 + u * (width - 0.4);
    const y = top - 0.22 * Math.sin(((u * 3) % 1) * Math.PI); // three swags
    wire.push(new THREE.Vector3(x, y, z));
    if (i % 2 === 0) {
      const b = new THREE.Mesh(bulb, mats[(i / 2) % mats.length]);
      b.position.set(x, y - 0.04, z + 0.01);
      g.add(b);
    }
  }
  const lineGeo = new THREE.BufferGeometry().setFromPoints(wire);
  const lineMat = new THREE.LineBasicMaterial({ color: 0x3b2f4f });
  owned.push(lineGeo, lineMat);
  g.add(new THREE.Line(lineGeo, lineMat));
  for (const [x, c] of [[-width / 4, 0xffc27a], [width / 4, 0xff9ec7]] as const) {
    const l = new THREE.PointLight(c, 1.0, 3.0, 1.8);
    l.position.set(x, top - 0.25, z + 0.3);
    lights.push(l);
    g.add(l);
  }
  return g;
}

/**
 * Builds the room for a floor of width x depth metres. With a kit the walls, floor and decor
 * are kit pieces; without one, plain soft walls and a floor stand in.
 */
export function buildEnvironment(
  width: number,
  depth: number,
  kit: Kit | null,
  def: { layout: RoomLayout; mood: Mood } = { layout: ROOM_LAYOUT, mood: MOODS.day },
): Environment {
  const { layout, mood } = def;
  const object = new THREE.Group();
  object.name = "environment";
  const materials = new Map<string, THREE.Material>();
  const owned: { dispose(): void }[] = [];
  const hw = width / 2;
  const hd = depth / 2;

  const piece = (name: string, wall = false): THREE.Object3D | null => {
    const src = kit?.get(name);
    if (!src) return null;
    const o = src.clone(true);
    o.scale.setScalar(KIT_SCALE);
    recolour(o, materials, wall, Math.min(2.5, mood.lamp));
    return o;
  };

  // Floor: a thick base so the room reads as a little diorama, topped with planks.
  const baseMat = new THREE.MeshStandardMaterial({ color: 0xf7d9e3, roughness: 0.9 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, 0.3, depth + 0.3), baseMat);
  base.position.y = -0.152;
  base.receiveShadow = true;
  object.add(base);
  owned.push(base.geometry, baseMat);
  const floorMat = new THREE.MeshStandardMaterial({ color: FLOOR, roughness: 0.8 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.001;
  floor.receiveShadow = true;
  floor.name = "floor";
  object.add(floor);
  owned.push(floor.geometry, floorMat);
  // Plank seams.
  const seams = new THREE.Group();
  const seamMat = new THREE.MeshBasicMaterial({ color: 0xe2b98f });
  const planks = Math.round(width / 0.4);
  for (let i = 1; i < planks; i++) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.012, depth), seamMat);
    s.rotation.x = -Math.PI / 2;
    s.position.set(-hw + (i * width) / planks, 0.002, 0);
    seams.add(s);
  }
  owned.push(seamMat);
  object.add(seams);

  // Walls along the back, left and right; the front stays open toward the camera.
  const wallH = 1.2895 * KIT_SCALE;
  const side = (names: string[], along: number, place: (o: THREE.Object3D, t: number) => void) => {
    const n = names.length;
    names.forEach((name, i) => {
      const t = -along / 2 + ((i + 0.5) * along) / n;
      const o = piece(name, true);
      if (o) {
        o.scale.x = along / n; // kit wall tiles are 1 kit-metre wide
        place(o, t);
        object.add(o);
      } else {
        const mat = new THREE.MeshStandardMaterial({ color: WALL, roughness: 0.95 });
        const m = new THREE.Mesh(new THREE.BoxGeometry(along / n, wallH, 0.08), mat);
        m.position.y = wallH / 2;
        m.receiveShadow = true;
        owned.push(m.geometry, mat);
        const g = new THREE.Group();
        g.add(m);
        place(g, t);
        object.add(g);
      }
    });
  };
  side(layout.back, width, (o, t) => o.position.set(t, 0, -hd - 0.04));
  side(layout.left, depth, (o, t) => {
    o.position.set(-hw - 0.04, 0, t);
    o.rotation.y = Math.PI / 2;
  });
  side(layout.right, depth, (o, t) => {
    o.position.set(hw + 0.04, 0, t);
    o.rotation.y = -Math.PI / 2;
  });
  // Rounded caps on the two back corners.
  for (const x of [-hw - 0.04, hw + 0.04]) {
    const capMat = new THREE.MeshStandardMaterial({ color: WALL_TRIM, roughness: 0.9 });
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, wallH + 0.04, 16), capMat);
    cap.position.set(x, (wallH + 0.04) / 2, -hd - 0.04);
    cap.castShadow = true;
    owned.push(cap.geometry, capMat);
    object.add(cap);
  }

  const obstacles: Environment["obstacles"] = [];
  const lights: THREE.Light[] = [];
  for (const p of layout.decor) {
    const o = piece(p.piece);
    if (!o) continue;
    o.scale.multiplyScalar(p.scale ?? 1);
    o.position.set(p.x, p.y ?? 0, p.z);
    o.rotation.y = THREE.MathUtils.degToRad(p.rot ?? 0);
    object.add(o);
    if (p.solid) {
      const box = new THREE.Box3().setFromObject(o);
      const size = box.getSize(new THREE.Vector3());
      obstacles.push({ x: p.x, z: p.z, r: Math.max(size.x, size.z) / 2 });
    }
    if (p.piece.startsWith("lamp")) {
      const light = new THREE.PointLight(0xffd9a0, 1.2 * mood.lamp, 3.5, 1.6);
      const top = new THREE.Box3().setFromObject(o).max.y;
      light.position.set(p.x, top - 0.12, p.z);
      lights.push(light);
      object.add(light);
    }
  }

  if (kit) object.add(outdoors(width, depth, mood));
  if (mood.fairyLights) object.add(fairyLights(width, depth, wallH, lights, owned));

  const walk = new THREE.Box2(new THREE.Vector2(-hw + 0.35, -hd + 0.35), new THREE.Vector2(hw - 0.35, hd - 0.2));
  const inWalk = (x: number, z: number) =>
    x >= walk.min.x && x <= walk.max.x && z >= walk.min.y && z <= walk.max.y;
  const clamp = (target: THREE.Vector3, radius = 0.3) => {
    target.x = THREE.MathUtils.clamp(target.x, walk.min.x, walk.max.x);
    target.z = THREE.MathUtils.clamp(target.z, walk.min.y, walk.max.y);
    for (let pass = 0; pass < 3; pass++) {
      for (const o of obstacles) {
        const min = o.r + radius;
        const dx = target.x - o.x;
        const dz = target.z - o.z;
        const d = Math.hypot(dx, dz);
        if (d >= min) continue;
        // Step out the way we came in; if that leaves the floor (furniture by a wall), step
        // out toward the middle of the room instead.
        let ux = d > 1e-4 ? dx / d : 0;
        let uz = d > 1e-4 ? dz / d : 1;
        if (!inWalk(o.x + ux * min, o.z + uz * min)) {
          const c = Math.hypot(o.x, o.z) || 1;
          ux = -o.x / c;
          uz = -o.z / c;
        }
        target.x = THREE.MathUtils.clamp(o.x + ux * (min + 0.01), walk.min.x, walk.max.x);
        target.z = THREE.MathUtils.clamp(o.z + uz * (min + 0.01), walk.min.y, walk.max.y);
      }
    }
    return target;
  };

  return {
    object,
    walk,
    obstacles,
    lights,
    kind: "room",
    camera: ROOM_CAMERA,
    kit: !!kit,
    mood,
    piece: (name) => piece(name),
    clamp,
    dispose() {
      for (const o of owned) o.dispose();
      for (const m of materials.values()) m.dispose();
      object.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && o.parent?.name === "outdoors") {
          m.geometry.dispose();
          const mat = m.material as THREE.MeshBasicMaterial;
          mat.map?.dispose();
          mat.dispose();
        }
      });
    },
  };
}

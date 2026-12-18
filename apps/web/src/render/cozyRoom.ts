/**
 * `room.cozy.v1` placeholder (spec v0.4 §20.1, founder decision: a new art-directed room).
 *
 * Procedural stand-in for the commissioned room kit (docs/artist_brief_chibi_v1.md M5/M6): the same
 * layout, anchors and walking rules, built from soft rounded shapes in a warm pastel palette so the
 * "beautiful chibi" character has a home until the final art arrives. Every sellable item is its own
 * prop (`itemProp`); the shell holds no furniture. Walking follows the server's grid rules (navgrid.ts).
 */

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { SceneDNA } from "../api/client";
import type { CameraSpec, Environment, Mood } from "./environment";
import { NavGrid, footprintRect, type Point, type Rect } from "./navgrid";

export const WALL_H = 2.3;
const WALL_T = 0.18;
const WINDOW = { x: 0.0, w: 1.7, bottom: 0.8, top: 2.0 }; // on the back wall
const DOOR = { z: 1.5, w: 0.95, h: 1.85 }; // on the left wall (template door)

export const COZY_PALETTE = {
  wall: 0xfff0e6,
  wallLeft: 0xffe6ea,
  wainscot: 0xbfe6d6,
  trim: 0xffffff,
  floor: 0xf2c9a0,
  floorDark: 0xe6b78e,
  base: 0xf3c5d2,
  door: 0xa9d4f5,
  wood: 0xe8b98c,
  woodDark: 0xc98f62,
  pink: 0xffb3c8,
  peach: 0xffcfa8,
  cream: 0xfff6e8,
  mint: 0xb9ecd6,
  lilac: 0xd8c4ff,
  sky: 0xa9dcff,
  leaf: 0x7fcf8f,
  gold: 0xffd36b,
};

export const COZY_CAMERA: CameraSpec = {
  follow: false,
  fov: 36,
  start: [2.6, 3.9, 6.6],
  target: [-0.35, 0.6, -0.45],
  minDistance: 4.2,
  maxDistance: 12,
  minPolar: 0.6,
  maxPolar: 1.3,
  azimuth: [-0.15, 0.95],
};

export const COZY_MOOD: Mood = {
  sky: ["#8fd3ff", "#cdeeff", "#fff1dc"],
  backdrop: ["#fff3ee", "#ffe1ea"],
  hemi: { sky: 0xfff6ef, ground: 0xf6d5e0, intensity: 1.15 },
  key: { color: 0xfff0dc, intensity: 1.8 },
  rim: { color: 0xffd9ec, intensity: 1.3 },
  ambient: 0.3,
  lamp: 1.2,
  hills: 0xa8e2a2,
  leaves: 0x74c98a,
  bloom: 0.18,
  exposure: 1.02,
  fairyLights: true,
};

// ---- small helpers ---------------------------------------------------------------------------------

type Owned = { dispose(): void };

function soft(color: number, owned: Owned[], opts: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0, ...opts });
  owned.push(m);
  return m;
}

function rbox(w: number, h: number, d: number, r: number, mat: THREE.Material, owned: Owned[]): THREE.Mesh {
  const g = new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));
  owned.push(g);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function sphere(r: number, mat: THREE.Material, owned: Owned[], seg = 24): THREE.Mesh {
  const g = new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75));
  owned.push(g);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function cyl(rt: number, rb: number, h: number, mat: THREE.Material, owned: Owned[], seg = 28): THREE.Mesh {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  owned.push(g);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function at<T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T {
  o.position.set(x, y, z);
  return o;
}

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, owned: Owned[]) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (g) draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  owned.push(t);
  return t;
}

const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;

// ---- window view (M6 placeholder: 3 layers with a little parallax) ---------------------------------

function windowView(mood: Mood, owned: Owned[]): { group: THREE.Group; layers: THREE.Mesh[] } {
  const group = new THREE.Group();
  const sky = canvasTexture(
    256,
    256,
    (g) => {
      const grad = g.createLinearGradient(0, 0, 0, 256);
      mood.sky.forEach((c, i) => grad.addColorStop(i / (mood.sky.length - 1), c));
      g.fillStyle = grad;
      g.fillRect(0, 0, 256, 256);
      // Sun with a soft halo.
      const sun = g.createRadialGradient(190, 70, 4, 190, 70, 60);
      sun.addColorStop(0, "rgba(255,250,225,1)");
      sun.addColorStop(0.3, "rgba(255,236,190,0.75)");
      sun.addColorStop(1, "rgba(255,236,190,0)");
      g.fillStyle = sun;
      g.fillRect(0, 0, 256, 256);
      // Puffy clouds.
      g.fillStyle = "rgba(255,255,255,0.92)";
      for (const [cx, cy, s] of [
        [60, 80, 1],
        [130, 50, 0.7],
        [40, 140, 0.6],
      ]) {
        for (const [dx, dy, r] of [
          [0, 0, 18],
          [18, -6, 16],
          [34, 2, 14],
          [-16, 4, 12],
        ])
          g.beginPath(), g.arc(cx + dx * s, cy + dy * s, r * s, 0, Math.PI * 2), g.fill();
      }
    },
    owned,
  );
  const hills = canvasTexture(
    512,
    256,
    (g) => {
      g.clearRect(0, 0, 512, 256);
      const band = (y: number, amp: number, color: string, phase: number) => {
        g.fillStyle = color;
        g.beginPath();
        g.moveTo(0, 256);
        for (let x = 0; x <= 512; x += 8) g.lineTo(x, y - amp * Math.sin(x / 70 + phase) - amp * 0.5 * Math.sin(x / 31));
        g.lineTo(512, 256);
        g.fill();
      };
      band(150, 22, hex(mood.hills).replace("#", "#") + "cc", 0.4);
      band(185, 16, hex(mood.hills), 2.1);
      // Little round trees on the near hill.
      for (let x = 30; x < 512; x += 64) {
        const y = 175 - 16 * Math.sin(x / 70 + 2.1);
        g.fillStyle = hex(COZY_PALETTE.woodDark);
        g.fillRect(x - 2, y - 4, 4, 12);
        g.fillStyle = hex(mood.leaves);
        g.beginPath();
        g.arc(x, y - 12, 11, 0, Math.PI * 2);
        g.fill();
      }
    },
    owned,
  );
  const leaves = canvasTexture(
    512,
    256,
    (g) => {
      g.clearRect(0, 0, 512, 256);
      g.fillStyle = hex(mood.leaves);
      for (let i = 0; i < 16; i++) {
        const x = (i * 97) % 512;
        const left = x < 130 || x > 390;
        if (!left) continue;
        g.beginPath();
        g.ellipse(x, 30 + ((i * 53) % 190), 26, 15, (i % 5) * 0.6, 0, Math.PI * 2);
        g.fill();
      }
    },
    owned,
  );
  const layers: THREE.Mesh[] = [];
  const plane = (tex: THREE.Texture, w: number, h: number, z: number, y: number, transparent: boolean) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent, depthWrite: !transparent, fog: false });
    mat.toneMapped = false;
    owned.push(geo, mat);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(0, y, z);
    group.add(m);
    layers.push(m);
    return m;
  };
  // Sized to what the window shows, so nothing peeks over the wall top.
  // The camera looks down over the wall, so layers stop below ~2 m to stay hidden behind it.
  plane(sky, 2.8, 1.7, -1.4, 1.15, false);
  plane(hills, 2.6, 1.1, -1.0, 0.95, true);
  plane(leaves, 2.2, 1.0, -0.45, 1.5, true);
  return { group, layers };
}

// ---- the shell -------------------------------------------------------------------------------------

function buildShell(width: number, depth: number, mood: Mood, owned: Owned[]) {
  const shell = new THREE.Group();
  shell.name = "room.cozy.v1:shell";
  const hw = width / 2;
  const hd = depth / 2;
  const P = COZY_PALETTE;

  // Diorama base and a warm plank floor.
  const base = rbox(width + 0.5, 0.36, depth + 0.5, 0.12, soft(P.base, owned), owned);
  base.position.y = -0.19;
  shell.add(base);
  const floorTex = canvasTexture(
    512,
    512,
    (g) => {
      for (let i = 0; i < 16; i++) {
        g.fillStyle = i % 2 ? hex(P.floor) : hex(P.floorDark);
        g.fillRect(0, i * 32, 512, 32);
        g.fillStyle = "rgba(120,70,40,0.12)";
        g.fillRect(0, i * 32, 512, 2);
        const off = (i * 173) % 512;
        g.fillRect(off, i * 32, 2, 32);
      }
    },
    owned,
  );
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(width / 3, depth / 3);
  const floorGeo = new THREE.PlaneGeometry(width, depth);
  owned.push(floorGeo);
  const floor = new THREE.Mesh(floorGeo, soft(0xffffff, owned, { map: floorTex, roughness: 0.62 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.002;
  floor.receiveShadow = true;
  floor.name = "col_floor";
  shell.add(floor);

  const wallMat = soft(P.wall, owned, { roughness: 0.9 });
  const wallLeftMat = soft(P.wallLeft, owned, { roughness: 0.9 });
  const wainMat = soft(P.wainscot, owned, { roughness: 0.85 });
  const trimMat = soft(P.trim, owned, { roughness: 0.6 });

  // Back wall (z = -hd) with a window opening: built from four rounded slabs around the hole.
  const back = new THREE.Group();
  const bz = -hd - WALL_T / 2;
  const segW = (hw + WINDOW.x - WINDOW.w / 2) + WALL_T; // left of window
  const segW2 = hw - (WINDOW.x + WINDOW.w / 2); // right of window
  back.add(at(rbox(segW, WALL_H, WALL_T, 0.04, wallMat, owned), -hw - WALL_T + segW / 2, WALL_H / 2, bz));
  back.add(at(rbox(segW2, WALL_H, WALL_T, 0.04, wallMat, owned), hw - segW2 / 2, WALL_H / 2, bz));
  back.add(at(rbox(WINDOW.w, WINDOW.bottom, WALL_T, 0.04, wallMat, owned), WINDOW.x, WINDOW.bottom / 2, bz));
  back.add(
    at(rbox(WINDOW.w, WALL_H - WINDOW.top, WALL_T, 0.04, wallMat, owned), WINDOW.x, (WALL_H + WINDOW.top) / 2, bz),
  );
  shell.add(back);
  // Left wall (x = -hw) with a door.
  const lx = -hw - WALL_T / 2;
  const dz0 = DOOR.z - DOOR.w / 2;
  const dz1 = DOOR.z + DOOR.w / 2;
  const left = new THREE.Group();
  left.add(at(rbox(WALL_T, WALL_H, dz0 + hd, 0.04, wallLeftMat, owned), lx, WALL_H / 2, (-hd + dz0) / 2));
  left.add(at(rbox(WALL_T, WALL_H, hd - dz1, 0.04, wallLeftMat, owned), lx, WALL_H / 2, (dz1 + hd) / 2));
  left.add(at(rbox(WALL_T, WALL_H - DOOR.h, DOOR.w, 0.04, wallLeftMat, owned), lx, (WALL_H + DOOR.h) / 2, DOOR.z));
  shell.add(left);

  // Wainscot band, baseboard and a soft top trim on both walls.
  const band = (w: number, h: number, y: number, mat: THREE.Material) => {
    shell.add(at(rbox(w, h, 0.05, 0.02, mat, owned), 0, y, -hd + 0.025));
  };
  // Back wall bands skip the window (it starts at 0.8 m, above the wainscot).
  band(width, 0.7, 0.35, wainMat);
  band(width, 0.08, 0.74, trimMat);
  band(width, 0.12, 0.06, trimMat);
  const sideBand = (zFrom: number, zTo: number, h: number, y: number, mat: THREE.Material) => {
    const len = zTo - zFrom;
    if (len <= 0.01) return;
    shell.add(at(rbox(0.05, h, len, 0.02, mat, owned), -hw + 0.025, y, (zFrom + zTo) / 2));
  };
  for (const [a, b] of [
    [-hd, dz0 - 0.06],
    [dz1 + 0.06, hd],
  ]) {
    sideBand(a, b, 0.7, 0.35, wainMat);
    sideBand(a, b, 0.08, 0.74, trimMat);
    sideBand(a, b, 0.12, 0.06, trimMat);
  }
  shell.add(at(rbox(width + WALL_T, 0.1, WALL_T + 0.06, 0.04, trimMat, owned), -WALL_T / 2, WALL_H, bz));
  shell.add(at(rbox(WALL_T + 0.06, 0.1, depth, 0.04, trimMat, owned), lx, WALL_H, 0));

  // Window: frame, cross bars, sill, curtains and the outdoor view behind it.
  const win = new THREE.Group();
  win.name = "window_backdrop";
  const wy = (WINDOW.bottom + WINDOW.top) / 2;
  const wh = WINDOW.top - WINDOW.bottom;
  const fz = -hd + 0.02;
  win.add(at(rbox(WINDOW.w + 0.16, 0.1, 0.12, 0.04, trimMat, owned), WINDOW.x, WINDOW.top + 0.03, fz));
  win.add(at(rbox(0.1, wh + 0.1, 0.12, 0.04, trimMat, owned), WINDOW.x - WINDOW.w / 2 - 0.03, wy, fz));
  win.add(at(rbox(0.1, wh + 0.1, 0.12, 0.04, trimMat, owned), WINDOW.x + WINDOW.w / 2 + 0.03, wy, fz));
  win.add(at(rbox(0.05, wh, 0.05, 0.02, trimMat, owned), WINDOW.x, wy, fz - 0.06));
  win.add(at(rbox(WINDOW.w, 0.05, 0.05, 0.02, trimMat, owned), WINDOW.x, wy + 0.1, fz - 0.06));
  win.add(at(rbox(WINDOW.w + 0.3, 0.08, 0.26, 0.04, trimMat, owned), WINDOW.x, WINDOW.bottom - 0.02, fz + 0.08));
  const curtainMat = soft(COZY_PALETTE.pink, owned, { roughness: 0.95 });
  for (const side of [-1, 1]) {
    const c = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const fold = cyl(0.07, 0.09, wh + 0.45, curtainMat, owned, 16);
      fold.position.set(i * 0.1 * side, 0, Math.sin(i) * 0.02);
      c.add(fold);
    }
    c.position.set(WINDOW.x + side * (WINDOW.w / 2 + 0.2), wy + 0.12, fz + 0.12);
    win.add(c);
  }
  const rod = cyl(0.025, 0.025, WINDOW.w + 0.9, trimMat, owned, 12);
  rod.rotation.z = Math.PI / 2;
  win.add(at(rod, WINDOW.x, WINDOW.top + 0.18, fz + 0.12));
  const view = windowView(mood, owned);
  view.group.position.set(WINDOW.x, 0, -hd - WALL_T);
  win.add(view.group);
  shell.add(win);

  // Door: rounded panel, round window, handle, frame.
  const door = new THREE.Group();
  door.name = "door";
  const doorPanel = rbox(0.06, DOOR.h, DOOR.w - 0.06, 0.05, soft(COZY_PALETTE.door, owned), owned);
  door.add(at(doorPanel, -hw + 0.03, DOOR.h / 2, DOOR.z));
  const porthole = cyl(0.16, 0.16, 0.07, soft(COZY_PALETTE.cream, owned, { emissive: 0xfff3d0, emissiveIntensity: 0.3 }), owned);
  porthole.rotation.z = Math.PI / 2;
  door.add(at(porthole, -hw + 0.05, DOOR.h * 0.72, DOOR.z));
  door.add(at(sphere(0.045, soft(COZY_PALETTE.gold, owned, { metalness: 0.4, roughness: 0.35 }), owned, 12), -hw + 0.1, DOOR.h * 0.5, DOOR.z + DOOR.w * 0.32));
  door.add(at(rbox(0.1, 0.1, DOOR.w + 0.16, 0.04, trimMat, owned), -hw + 0.02, DOOR.h + 0.03, DOOR.z));
  for (const s of [-1, 1]) door.add(at(rbox(0.1, DOOR.h, 0.08, 0.03, trimMat, owned), -hw + 0.02, DOOR.h / 2, DOOR.z + s * (DOOR.w / 2 + 0.02)));
  shell.add(door);

  // Wall decor: a round clock, a framed star picture and a little shelf with a plant.
  const clock = new THREE.Group();
  const face = cyl(0.22, 0.22, 0.05, soft(COZY_PALETTE.cream, owned), owned);
  face.rotation.x = Math.PI / 2;
  clock.add(face);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.03, 10, 32), soft(COZY_PALETTE.peach, owned));
  owned.push(ring.geometry);
  clock.add(ring);
  for (const [len, rot] of [
    [0.14, 0.4],
    [0.1, -1.1],
  ]) {
    const hand = rbox(0.025, len, 0.015, 0.008, soft(COZY_PALETTE.woodDark, owned), owned);
    hand.geometry.translate(0, len / 2, 0);
    hand.rotation.z = rot;
    hand.position.z = 0.035;
    clock.add(hand);
  }
  clock.position.set(1.7, 1.75, -hd + 0.05);
  shell.add(clock);
  const art = canvasTexture(
    128,
    160,
    (g) => {
      g.fillStyle = "#fff7fb";
      g.fillRect(0, 0, 128, 160);
      g.fillStyle = hex(COZY_PALETTE.lilac);
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 22 : 48;
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        g.lineTo(64 + r * Math.cos(a), 80 + r * Math.sin(a));
      }
      g.fill();
    },
    owned,
  );
  const frame = rbox(0.06, 0.62, 0.5, 0.03, soft(COZY_PALETTE.wood, owned), owned);
  shell.add(at(frame, -hw + 0.04, 1.55, -1.2));
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.5), soft(0xffffff, owned, { map: art }));
  owned.push(pic.geometry);
  pic.rotation.y = Math.PI / 2;
  shell.add(at(pic, -hw + 0.075, 1.55, -1.2));
  const shelf = rbox(0.8, 0.06, 0.24, 0.03, soft(COZY_PALETTE.wood, owned), owned);
  shell.add(at(shelf, -1.7, 1.6, -hd + 0.13));
  shell.add(at(cyl(0.08, 0.06, 0.14, soft(COZY_PALETTE.peach, owned), owned, 16), -1.95, 1.7, -hd + 0.13));
  shell.add(at(sphere(0.12, soft(COZY_PALETTE.leaf, owned), owned, 16), -1.95, 1.86, -hd + 0.13));
  for (let i = 0; i < 3; i++)
    shell.add(at(rbox(0.07, 0.2, 0.16, 0.02, soft([COZY_PALETTE.sky, COZY_PALETTE.pink, COZY_PALETTE.mint][i], owned), owned), -1.55 + i * 0.09, 1.73, -hd + 0.13));

  // Fairy lights along the top of the back wall.
  const fairy = new THREE.Group();
  fairy.name = "fairy_lights";
  const bulbGeo = new THREE.SphereGeometry(0.035, 10, 8);
  owned.push(bulbGeo);
  const colours = [0xffd36b, 0xffb3c8, 0xb9ecd6, 0xd8c4ff];
  const bulbMats = colours.map((c) => {
    const m = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: mood.fairyLights ? 2.2 : 0.4 });
    owned.push(m);
    return m;
  });
  for (let i = 0; i <= 22; i++) {
    const t = i / 22;
    const x = -hw + 0.2 + t * (width - 0.4);
    const sag = Math.sin(t * Math.PI * 4) ** 2 * 0.14;
    fairy.add(at(new THREE.Mesh(bulbGeo, bulbMats[i % bulbMats.length]), x, WALL_H - 0.16 - sag, -hd + 0.08));
  }
  shell.add(fairy);

  // Round rug in the play area.
  const rugTex = canvasTexture(
    256,
    256,
    (g) => {
      const rings = [COZY_PALETTE.mint, COZY_PALETTE.cream, COZY_PALETTE.pink, COZY_PALETTE.cream, COZY_PALETTE.lilac];
      rings.forEach((c, i) => {
        g.fillStyle = hex(c);
        g.beginPath();
        g.arc(128, 128, 128 - i * 24, 0, Math.PI * 2);
        g.fill();
      });
    },
    owned,
  );
  const rugGeo = new THREE.CircleGeometry(1.15, 48);
  owned.push(rugGeo);
  const rug = new THREE.Mesh(rugGeo, soft(0xffffff, owned, { map: rugTex, roughness: 1 }));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0.1, 0.008, 0.9);
  rug.receiveShadow = true;
  shell.add(rug);

  return { shell, layers: view.layers, windowY: wy };
}

// ---- props: one per catalog item, sized to its footprint, facing +Z ---------------------------------

function propFor(sku: string, owned: Owned[]): THREE.Object3D | null {
  const P = COZY_PALETTE;
  const g = new THREE.Group();
  g.name = `prop:${sku}`;
  switch (sku) {
    case "bed_basic": {
      // Footprint 1.8 x 1.8: chunky frame, puffy duvet, big pillow, round headboard at -Z.
      g.add(at(rbox(1.7, 0.3, 1.7, 0.12, soft(P.wood, owned), owned), 0, 0.15, 0));
      g.add(at(rbox(1.56, 0.18, 1.56, 0.09, soft(P.cream, owned), owned), 0, 0.38, 0));
      g.add(at(rbox(1.6, 0.16, 1.12, 0.08, soft(P.lilac, owned, { roughness: 0.95 }), owned), 0, 0.5, 0.25));
      g.add(at(rbox(0.9, 0.18, 0.38, 0.09, soft(0xffffff, owned), owned), 0, 0.56, -0.52));
      const head = rbox(1.7, 0.9, 0.16, 0.08, soft(P.peach, owned), owned);
      g.add(at(head, 0, 0.6, -0.82));
      const heart = sphere(0.11, soft(P.pink, owned), owned, 16);
      heart.scale.set(1.2, 1, 0.5);
      g.add(at(heart, 0, 0.88, -0.72));
      return g;
    }
    case "chair_wood": {
      // A small round armchair.
      g.add(at(cyl(0.34, 0.36, 0.3, soft(P.mint, owned), owned), 0, 0.15, 0));
      g.add(at(cyl(0.32, 0.32, 0.1, soft(P.cream, owned, { roughness: 0.95 }), owned), 0, 0.33, 0.02));
      const back = rbox(0.66, 0.5, 0.16, 0.08, soft(P.mint, owned), owned);
      g.add(at(back, 0, 0.55, -0.26));
      for (const s of [-1, 1]) g.add(at(rbox(0.14, 0.24, 0.5, 0.07, soft(P.mint, owned), owned), s * 0.3, 0.42, 0));
      return g;
    }
    case "lamp_moon": {
      g.add(at(cyl(0.18, 0.22, 0.06, soft(P.woodDark, owned), owned), 0, 0.03, 0));
      g.add(at(cyl(0.025, 0.025, 1.1, soft(P.trim, owned), owned, 10), 0, 0.6, 0));
      const glow = new THREE.MeshStandardMaterial({ color: 0xfff2c4, emissive: 0xffe39a, emissiveIntensity: 1.6 });
      owned.push(glow);
      const moon = sphere(0.2, glow, owned);
      moon.castShadow = false;
      g.add(at(moon, 0, 1.3, 0));
      const light = new THREE.PointLight(0xffd9a0, 2.2, 4.5, 2);
      light.position.set(0, 1.25, 0.1);
      g.add(light);
      return g;
    }
    case "sofa_cloud": {
      const m = soft(0xffffff, owned, { roughness: 0.98 });
      for (const [x, y, z, r] of [
        [-0.45, 0.25, 0.05, 0.3],
        [0, 0.25, 0.08, 0.32],
        [0.45, 0.25, 0.05, 0.3],
        [-0.3, 0.52, -0.25, 0.3],
        [0.15, 0.55, -0.27, 0.32],
        [0.48, 0.48, -0.2, 0.26],
      ])
        g.add(at(sphere(r, m, owned, 20), x, y, z));
      return g;
    }
    case "book_picture":
    case "novel_stars": {
      // A low pouf with an open picture book (or a star-covered novel stack).
      g.add(at(cyl(0.18, 0.19, 0.2, soft(sku === "book_picture" ? P.peach : P.lilac, owned), owned), 0, 0.1, 0));
      if (sku === "book_picture") {
        for (const s of [-1, 1]) {
          const page = rbox(0.14, 0.02, 0.18, 0.01, soft(0xffffff, owned), owned);
          page.rotation.z = s * 0.18;
          g.add(at(page, s * 0.07, 0.23, 0));
        }
        g.add(at(rbox(0.3, 0.02, 0.2, 0.01, soft(P.pink, owned), owned), 0, 0.21, 0));
      } else {
        const cols = [P.sky, P.gold, P.pink];
        cols.forEach((c, i) => g.add(at(rbox(0.22 - i * 0.02, 0.05, 0.16, 0.015, soft(c, owned), owned), 0, 0.23 + i * 0.05, 0)));
        const star = sphere(0.04, soft(P.gold, owned, { emissive: P.gold, emissiveIntensity: 0.8 }), owned, 10);
        g.add(at(star, 0, 0.42, 0));
      }
      return g;
    }
    case "ball_red": {
      const ball = sphere(0.14, soft(0xff7a8a, owned, { roughness: 0.45 }), owned);
      g.add(at(ball, 0, 0.14, 0));
      const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.141, 0.018, 8, 32), soft(0xffffff, owned, { roughness: 0.45 }));
      owned.push(stripe.geometry);
      stripe.rotation.x = Math.PI / 2.6;
      g.add(at(stripe, 0, 0.14, 0));
      return g;
    }
    default:
      return null;
  }
}

/** Generic soft placeholder for items without a cozy-room look yet (never the old furniture kit). */
function genericProp(owned: Owned[]): THREE.Object3D {
  const g = new THREE.Group();
  g.add(at(rbox(0.5, 0.4, 0.5, 0.12, soft(COZY_PALETTE.peach, owned), owned), 0, 0.2, 0));
  g.add(at(sphere(0.08, soft(COZY_PALETTE.pink, owned), owned, 12), 0, 0.46, 0));
  return g;
}

// ---- the environment ----------------------------------------------------------------------------

/**
 * Walking rules of the cozy room, shared by the 3D (v1) and the painted 2.5D (v2) rooms: the server's grid
 * (EnvironmentDNA placements and colliders) with A* routes around furniture.
 */
export function cozyWalking(width: number, depth: number) {
  let nav = new NavGrid({ width, depth, grid: 0.25, agentRadius: 0.2, rects: [] });
  let spawn: Point = [0, 2];
  const toV = ([x, z]: Point) => new THREE.Vector3(x, 0, z);
  return {
    walk: new THREE.Box2(new THREE.Vector2(-width / 2 + 0.2, -depth / 2 + 0.2), new THREE.Vector2(width / 2 - 0.2, depth / 2 - 0.2)),
    obstacles: [] as { x: number; z: number; r: number }[],
    clamp(target: THREE.Vector3) {
      const c = nav.nearestFree(target.x, target.z);
      if (c && !nav.free(nav.cell(target.x, target.z))) {
        const [x, z] = nav.center(c);
        target.set(x, target.y, z);
      }
      return target;
    },
    route(from: THREE.Vector3, to: THREE.Vector3) {
      return nav.route([from.x, from.z], [to.x, to.z]).map(toV);
    },
    setScene(dna: SceneDNA | null) {
      const rects: Rect[] = [];
      if (dna) {
        for (const b of dna.colliders) rects.push({ cx: b.center[0], cz: b.center[1], hx: b.size[0] / 2, hz: b.size[1] / 2 });
        for (const p of dna.placements) {
          const size = p.footprint_m ?? [0.8, 0.8];
          rects.push(footprintRect(p.position_m[0], p.position_m[2], size, p.yaw_deg));
        }
        spawn = dna.spawn;
      }
      nav = new NavGrid({
        width: dna?.bounds_m[0] ?? width,
        depth: dna?.bounds_m[1] ?? depth,
        grid: dna?.grid_m ?? 0.25,
        agentRadius: dna?.agent_radius_m ?? 0.2,
        rects,
      });
    },
    spawnPoint: () => toV(spawn),
  };
}

export function buildCozyRoom(width: number, depth: number, mood: Mood = COZY_MOOD): Environment {
  const owned: Owned[] = [];
  const object = new THREE.Group();
  object.name = "environment:room.cozy.v1";
  const { shell, layers } = buildShell(width, depth, mood, owned);
  object.add(shell);

  const lamp = new THREE.PointLight(0xffe2b8, 1.4 * mood.lamp, 7, 2);
  lamp.position.set(-1.2, 2.1, 0.4);
  object.add(lamp);
  const windowLight = new THREE.SpotLight(0xfff3dc, 6, 8, 0.7, 0.8, 1.5);
  windowLight.position.set(WINDOW.x, 2.2, -depth / 2 - 0.6);
  windowLight.target.position.set(0.2, 0, 0.4);
  object.add(windowLight, windowLight.target);

  const layerBase = layers.map((l) => l.position.x);

  return {
    kind: "room",
    object,
    ...cozyWalking(width, depth),
    piece: () => null,
    lights: [lamp, windowLight],
    kit: false,
    mood,
    camera: COZY_CAMERA,
    itemSpread: 1,
    itemProp: (sku: string) => propFor(sku, owned) ?? genericProp(owned),
    update(_dt: number, elapsed: number, focus: THREE.Vector3) {
      // Gentle parallax in the window as the character moves, and a slow drift of the clouds.
      layers.forEach((l, i) => {
        l.position.x = layerBase[i] - focus.x * 0.04 * (i + 1) + (i === 0 ? Math.sin(elapsed * 0.05) * 0.05 : 0);
      });
    },
    dispose() {
      for (const o of owned) o.dispose();
    },
  };
}

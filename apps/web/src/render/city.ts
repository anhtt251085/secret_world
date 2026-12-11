/**
 * An open-world neon city at night: an original futuristic district (no third-party assets).
 *
 * The character stands on a plaza at the heart of the district. Around it are towers with lit
 * windows, neon signs in Japanese, Vietnamese and English, a hologram, a giant animated
 * billboard, flying traffic, drones and, in the rain variant, falling rain on wet streets that
 * reflect the neon. Everything is procedural and merged or instanced so phones can draw it:
 * the buildings are one draw call, the traffic is three.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CameraSpec, Environment, Mood } from "./environment";

export interface CityPreset {
  /** Rain falling around the character, wetter streets, denser haze. */
  rain: boolean;
  fog: { color: number; density: number };
  /** Street roughness: lower is wetter and more mirror-like. */
  wetness: number;
  seed: number;
}

/** Neon palette (multiplied above 1 so the bloom pass picks them up). */
const NEON = [0xff3fb4, 0x29e6ff, 0xb46bff, 0xffb13b, 0x47ff9c, 0xff5a5a];
const SIGNS: { text: string; vertical?: boolean }[] = [
  { text: "ラーメン", vertical: true },
  { text: "NEON NOODLE" },
  { text: "PHỞ 24H" },
  { text: "未来", vertical: true },
  { text: "ARCADE" },
  { text: "ホテル", vertical: true },
  { text: "CAFÉ ∞" },
  { text: "夜市", vertical: true },
  { text: "BÁNH MÌ" },
  { text: "KARAOKE" },
  { text: "電脳", vertical: true },
  { text: "TRÀ SỮA" },
  { text: "カラオケ", vertical: true },
  { text: "SYNTH BAR" },
];

export const CITY_CAMERA: CameraSpec = {
  follow: true,
  fov: 52,
  // Low and slightly upward, behind the character: the towers rise over the plaza.
  start: [0, 1.9, 6.2],
  target: [0, 2.6, 0],
  minDistance: 3,
  maxDistance: 18,
  minPolar: 0.6,
  maxPolar: 1.62,
  azimuth: null,
};

function rng(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const PLAZA_R = 11;
const CELL = 26;
const STREET = 10;
const GRID = 11; // cells each way from the centre: the city spans about ±290 m

function windowTexture(rand: () => number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#07080f";
    ctx.fillRect(0, 0, 256, 256);
    const lit = ["#ffd9a0", "#ffe9c4", "#8fefff", "#ff8fe0", "#b9a6ff"];
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const on = rand() < 0.3;
        ctx.fillStyle = on ? lit[Math.floor(rand() * lit.length)] : "#141826";
        ctx.globalAlpha = on ? 0.55 + rand() * 0.45 : 1;
        ctx.fillRect(x * 32 + 6, y * 32 + 8, 20, 16);
      }
    }
    ctx.globalAlpha = 1;
    // Floor bands so facades read as stacked storeys.
    ctx.fillStyle = "#0e1020";
    for (let y = 0; y < 8; y++) ctx.fillRect(0, y * 32, 256, 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function roughnessTexture(rand: () => number, wetness: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d");
  if (ctx) {
    const base = Math.round(255 * Math.min(1, wetness + 0.35));
    ctx.fillStyle = `rgb(${base},${base},${base})`;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 26; i++) {
      // Puddles: smooth, mirror-like patches.
      const x = rand() * 256;
      const y = rand() * 256;
      const r = 10 + rand() * 36;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgb(18,18,18)");
      g.addColorStop(1, `rgba(${base},${base},${base},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (0.5 + rand() * 0.5), rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Glowing text on a transparent canvas (shadow blur gives the neon halo). */
function signTexture(text: string, color: string, vertical: boolean): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  const chars = [...text];
  c.width = vertical ? 96 : 64 + chars.length * 46;
  c.height = vertical ? 40 + chars.length * 76 : 110;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "rgba(10,6,20,0.85)";
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.roundRect(6, 6, c.width - 12, c.height - 12, 14);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.shadowBlur = 22;
    ctx.font = `bold ${vertical ? 62 : 70}px "Hiragino Sans", "Noto Sans JP", "Noto Sans", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (vertical) chars.forEach((ch, i) => ctx.fillText(ch, c.width / 2, 58 + i * 76));
    else ctx.fillText(text, c.width / 2, c.height / 2 + 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Sets a box's UVs so the window texture tiles at a fixed real-world size on every face. */
function tileUVs(g: THREE.BoxGeometry, w: number, h: number, d: number, offset: number) {
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const faces = [d, d, w, w, w, d]; // +x, -x, +y, -y, +z, -z: width of each face
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      if (f === 2 || f === 3) {
        uv.setXY(i, 0.01, 0.995); // roofs and undersides: the dark frame pixel
      } else {
        uv.setXY(i, uv.getX(i) * (faces[f] / 5.5) + offset, uv.getY(i) * (h / 4.2));
      }
    }
  }
}

const HOLO_VERT = /* glsl */ `
  varying vec3 vNormal; varying vec3 vView; varying float vY;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal); vView = normalize(-mv.xyz); vY = position.y;
    gl_Position = projectionMatrix * mv;
  }`;
const HOLO_FRAG = /* glsl */ `
  uniform float uTime; uniform vec3 uColor;
  varying vec3 vNormal; varying vec3 vView; varying float vY;
  void main() {
    float fres = pow(1.0 - abs(dot(vNormal, vView)), 2.0);
    float scan = 0.55 + 0.45 * sin(vY * 40.0 - uTime * 6.0);
    float flick = 0.85 + 0.15 * sin(uTime * 23.0) * sin(uTime * 7.0);
    gl_FragColor = vec4(uColor * (0.2 + fres * 1.4) * scan * flick, (0.12 + fres * 0.8) * flick);
  }`;
const BILLBOARD_FRAG = /* glsl */ `
  uniform float uTime; varying vec2 vUv;
  vec3 hue(float h) { return clamp(abs(fract(h + vec3(0.0, 2.0/3.0, 1.0/3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }
  void main() {
    vec2 p = vUv - 0.5;
    float r = length(p * vec2(1.6, 1.0));
    float wave = sin(r * 18.0 - uTime * 2.5) * 0.5 + 0.5;
    vec3 col = mix(hue(0.82 + 0.1 * sin(uTime * 0.3)), hue(0.52), wave);
    // A big friendly cat face: head, ears, eyes.
    float head = smoothstep(0.24, 0.22, length(p * vec2(1.6, 1.0) - vec2(0.0, -0.04)));
    vec2 e = vec2(abs(p.x) * 1.6 - 0.17, p.y - 0.17);
    float ear = step(e.y, 0.14 - abs(e.x) * 1.4) * step(0.0, e.y);
    float eyes = smoothstep(0.05, 0.035, length(vec2(abs(p.x) * 1.6 - 0.12, p.y - 0.0)));
    float blink = step(0.06, fract(uTime * 0.23));
    float face = max(head, ear);
    col = mix(col, vec3(1.0, 0.95, 0.9), face * 0.9);
    col = mix(col, vec3(0.05, 0.05, 0.15), eyes * face * blink);
    float scan = 0.82 + 0.18 * sin(vUv.y * 300.0);
    gl_FragColor = vec4(col * scan * 2.2, 1.0);
  }`;

export function buildCity(preset: CityPreset, mood: Mood): Environment {
  const rand = rng(preset.seed);
  const object = new THREE.Group();
  object.name = "city";
  const owned: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(x: T) => (owned.push(x), x);
  const lights: THREE.Light[] = [];
  const animated: ((dt: number, t: number, focus: THREE.Vector3) => void)[] = [];

  // --- Streets: dark, wet, reflective asphalt with glowing lane lines -----------------------
  const rough = own(roughnessTexture(rand, preset.wetness));
  rough.repeat.set(60, 60);
  const ground = new THREE.Mesh(
    own(new THREE.PlaneGeometry(900, 900)),
    own(new THREE.MeshStandardMaterial({ color: 0x14141f, roughness: 1, roughnessMap: rough, metalness: 0.6 })),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.name = "ground";
  object.add(ground);

  const laneGeos: THREE.BufferGeometry[] = [];
  for (let i = -GRID; i <= GRID; i++) {
    const c = i * CELL + CELL / 2; // street centre lines between blocks
    for (const along of [true, false]) {
      for (let s = -GRID * CELL; s < GRID * CELL; s += 6) {
        if (Math.hypot(along ? s : c, along ? c : s) < PLAZA_R + 2) continue;
        const g = new THREE.PlaneGeometry(along ? 3 : 0.18, along ? 0.18 : 3);
        g.rotateX(-Math.PI / 2);
        g.translate(along ? s : c, 0.012, along ? c : s);
        laneGeos.push(g);
      }
    }
  }
  const lanes = new THREE.Mesh(
    own(mergeGeometries(laneGeos)),
    own(new THREE.MeshBasicMaterial({ color: new THREE.Color(0x29e6ff).multiplyScalar(1.2) })),
  );
  laneGeos.forEach((g) => g.dispose());
  object.add(lanes);

  // --- Towers: one merged mesh with tiled window glow ----------------------------------------
  const windows = own(windowTexture(rand));
  const towerGeos: THREE.BufferGeometry[] = [];
  const neonGeos: THREE.BufferGeometry[] = [];
  const neonColors: number[] = [];
  const beacons: THREE.Vector3[] = [];
  const facades: { pos: THREE.Vector3; normal: THREE.Vector3; h: number; w: number }[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const g = new THREE.BoxGeometry(w, h, d);
    tileUVs(g, w, h, d, Math.floor(rand() * 8) / 8);
    g.translate(x, y + h / 2, z);
    towerGeos.push(g);
  };
  const neonBar = (w: number, h: number, d: number, x: number, y: number, z: number, color: number) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    const col = new THREE.Color(color);
    const n = g.attributes.position.count;
    const cols = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) cols.set([col.r, col.g, col.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    neonGeos.push(g);
    neonColors.push(color);
  };

  const block = CELL - STREET;
  for (let i = -GRID; i <= GRID; i++) {
    for (let j = -GRID; j <= GRID; j++) {
      if (i === 0 && j === 0) continue; // the plaza
      const cx = i * CELL;
      const cz = j * CELL;
      const ring = Math.max(Math.abs(i), Math.abs(j));
      const near = ring === 1;
      // Split some blocks into two or four towers for a denser skyline.
      const split = near ? 1 : rand() < 0.45 ? 2 : 1;
      const sub = block / split;
      for (let a = 0; a < split; a++) {
        for (let b = 0; b < split; b++) {
          const w = sub * (0.72 + rand() * 0.22);
          const d = sub * (0.72 + rand() * 0.22);
          const x = cx - block / 2 + sub * (a + 0.5);
          const z = cz - block / 2 + sub * (b + 0.5);
          const tall = Math.pow(rand(), 2.2);
          const h = near ? 22 + rand() * 30 : 18 + tall * (80 + ring * 14);
          box(w, h, d, x, 0, z);
          if (h > 60) {
            // Setback crown, and sometimes a spire.
            const h2 = h * (0.15 + rand() * 0.25);
            box(w * 0.66, h2, d * 0.66, x, h, z);
            if (rand() < 0.5) box(0.6, h * 0.18, 0.6, x, h + h2, z);
            beacons.push(new THREE.Vector3(x, h + h2 + (rand() < 0.5 ? h * 0.18 : 0) + 0.6, z));
          }
          // Neon edge lines on the corners facing the streets.
          if (ring <= 4 && rand() < 0.75) {
            const color = NEON[Math.floor(rand() * NEON.length)];
            for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
              if (rand() < 0.5) neonBar(0.18, h, 0.18, x + (sx * w) / 2, h / 2, z + (sz * d) / 2, color);
            }
            if (rand() < 0.6) neonBar(w + 0.2, 0.22, d + 0.2, x, h - 0.4, z, color); // roof outline
          }
          if (near) {
            // The facade facing the plaza takes the signs and the storefront.
            const toward = new THREE.Vector3(-cx, 0, -cz).normalize();
            const axis = Math.abs(toward.x) > Math.abs(toward.z) ? "x" : "z";
            const normal =
              axis === "x" ? new THREE.Vector3(Math.sign(toward.x), 0, 0) : new THREE.Vector3(0, 0, Math.sign(toward.z));
            const half = axis === "x" ? w / 2 : d / 2;
            const pos = new THREE.Vector3(x, 0, z).addScaledVector(normal, half + 0.02);
            facades.push({ pos, normal, h, w: axis === "x" ? d : w });
            // Storefront glow strip and awning line.
            const color = NEON[Math.floor(rand() * NEON.length)];
            const along = axis === "x" ? [0.1, 0.25, d * 0.9] : [w * 0.9, 0.25, 0.1];
            neonBar(along[0], along[1], along[2], pos.x, 4.2, pos.z, color);
          }
        }
      }
    }
  }
  const towerMat = own(
    new THREE.MeshStandardMaterial({
      color: 0x2a2d40,
      map: windows,
      emissiveMap: windows,
      emissive: 0xffffff,
      emissiveIntensity: 1.1,
      roughness: 0.55,
      metalness: 0.4,
    }),
  );
  const towers = new THREE.Mesh(own(mergeGeometries(towerGeos)), towerMat);
  towerGeos.forEach((g) => g.dispose());
  towers.name = "towers";
  towers.receiveShadow = true;
  object.add(towers);

  const neonMat = own(new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.6, 2.6, 2.6) }));
  const neon = new THREE.Mesh(own(mergeGeometries(neonGeos)), neonMat);
  neonGeos.forEach((g) => g.dispose());
  neon.name = "neon";
  object.add(neon);

  // Red aviation beacons blinking on the tallest towers.
  const beaconMat = own(new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.3, 0.3) }));
  const beaconMesh = new THREE.InstancedMesh(own(new THREE.SphereGeometry(0.7, 8, 6)), beaconMat, beacons.length);
  beacons.forEach((p, i) => beaconMesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)));
  object.add(beaconMesh);
  animated.push((_dt, t) => {
    const on = Math.sin(t * 2.2) > 0.2;
    beaconMat.color.setRGB(on ? 4 : 0.4, on ? 0.3 : 0.05, on ? 0.3 : 0.05);
  });

  // --- Neon signs on the plaza facades ----------------------------------------------------------
  let signIndex = 0;
  for (const f of facades) {
    const count = 1 + Math.floor(rand() * 2);
    for (let k = 0; k < count; k++) {
      const sign = SIGNS[signIndex++ % SIGNS.length];
      const color = NEON[(signIndex * 5) % NEON.length];
      const css = `#${new THREE.Color(color).getHexString()}`;
      const tex = own(signTexture(sign.text, css, !!sign.vertical));
      const aspect = tex.image.width / tex.image.height;
      const height = sign.vertical ? 5 + rand() * 3 : 2 + rand() * 0.8;
      const mat = own(
        new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          color: new THREE.Color(1.8, 1.8, 1.8),
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      const plane = new THREE.Mesh(own(new THREE.PlaneGeometry(height * aspect, height)), mat);
      const side = new THREE.Vector3(-f.normal.z, 0, f.normal.x);
      const offset = (rand() - 0.5) * (f.w * 0.7);
      plane.position.copy(f.pos).addScaledVector(side, offset).addScaledVector(f.normal, sign.vertical ? 1.2 : 0.15);
      plane.position.y = sign.vertical ? 7 + rand() * 6 + height / 2 : 5.4 + rand() * 1.5;
      plane.lookAt(plane.position.clone().add(sign.vertical ? side : f.normal));
      if (sign.vertical) plane.rotateY(Math.PI / 2); // blade signs stick out from the wall
      object.add(plane);
      if (rand() < 0.3) {
        // A few signs buzz and flicker.
        const phase = rand() * 10;
        animated.push((_dt, t) => {
          const v = Math.sin(t * 13 + phase) * Math.sin(t * 3.1 + phase) > 0.6 ? 0.35 : 1.8;
          mat.color.setScalar(v);
        });
      }
    }
  }

  // Giant animated billboard on the facade straight ahead.
  const ahead = facades.reduce((best, f) => (f.pos.z < best.pos.z && Math.abs(f.pos.x) < 4 ? f : best), facades[0]);
  if (ahead) {
    const bbMat = own(
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
        fragmentShader: BILLBOARD_FRAG,
      }),
    );
    const bb = new THREE.Mesh(own(new THREE.PlaneGeometry(16, 9)), bbMat);
    bb.position.copy(ahead.pos).addScaledVector(ahead.normal, 0.1);
    bb.position.y = Math.min(ahead.h - 6, 17);
    bb.lookAt(bb.position.clone().add(ahead.normal));
    bb.name = "billboard";
    object.add(bb);
    animated.push((_dt, t) => (bbMat.uniforms.uTime.value = t));
  }

  // --- Plaza: tiles, light rings, hologram, benches, lamps, glowing trees ---------------------
  const plazaMat = own(new THREE.MeshStandardMaterial({ color: 0x1d2033, roughness: 0.6, metalness: 0.25 }));
  const plaza = new THREE.Mesh(own(new THREE.CircleGeometry(PLAZA_R, 64)), plazaMat);
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.y = 0.02;
  plaza.receiveShadow = true;
  object.add(plaza);
  const ringMat = own(new THREE.MeshBasicMaterial({ color: new THREE.Color(0x29e6ff).multiplyScalar(2.2) }));
  for (const [r0, r1] of [[PLAZA_R - 0.25, PLAZA_R], [4.6, 4.75], [1.6, 1.7]] as const) {
    const ring = new THREE.Mesh(own(new THREE.RingGeometry(r0, r1, 96)), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    object.add(ring);
  }

  const obstacles: Environment["obstacles"] = [];
  const holoMat = own(
    new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0x29e6ff) } },
      vertexShader: HOLO_VERT,
      fragmentShader: HOLO_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const holo = new THREE.Group();
  holo.name = "hologram";
  const pedestal = new THREE.Mesh(
    own(new THREE.CylinderGeometry(1.1, 1.3, 0.5, 32)),
    own(new THREE.MeshStandardMaterial({ color: 0x23263a, metalness: 0.8, roughness: 0.3 })),
  );
  pedestal.position.y = 0.25;
  pedestal.castShadow = pedestal.receiveShadow = true;
  const orb = new THREE.Mesh(own(new THREE.IcosahedronGeometry(1.1, 3)), holoMat);
  orb.position.y = 2.4;
  const ringA = new THREE.Mesh(own(new THREE.TorusGeometry(1.6, 0.03, 8, 64)), holoMat);
  ringA.position.y = 2.4;
  const ringB = ringA.clone();
  const beam = new THREE.Mesh(own(new THREE.CylinderGeometry(0.9, 1.1, 2.2, 32, 1, true)), holoMat);
  beam.position.y = 1.5;
  holo.add(pedestal, orb, ringA, ringB, beam);
  holo.position.set(0, 0, -7.2);
  object.add(holo);
  obstacles.push({ x: 0, z: -7.2, r: 1.4 });
  animated.push((_dt, t) => {
    holoMat.uniforms.uTime.value = t;
    orb.rotation.y = t * 0.4;
    orb.position.y = 2.4 + Math.sin(t * 1.3) * 0.12;
    ringA.rotation.set(Math.PI / 2 + Math.sin(t * 0.7) * 0.4, t * 0.9, 0);
    ringB.rotation.set(Math.PI / 2 + Math.cos(t * 0.6) * 0.5, -t * 1.1, 0.4);
  });
  const holoLight = new THREE.PointLight(0x29e6ff, 3.5, 7, 2);
  holoLight.position.set(0, 2.4, -7.2);
  object.add(holoLight);
  lights.push(holoLight);

  const metal = own(new THREE.MeshStandardMaterial({ color: 0x2b2f45, metalness: 0.85, roughness: 0.3 }));
  const glow = (c: number, k = 2.4) => own(new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) }));
  const shadowed = (o: THREE.Object3D) => {
    o.traverse((m) => {
      if ((m as THREE.Mesh).isMesh) m.castShadow = m.receiveShadow = true;
    });
    return o;
  };

  // Benches and street lamps around the inner ring, glowing trees in planters.
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
    const r = 8.3;
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r;
    if (z < -5 && Math.abs(x) < 3) continue; // keep the hologram view clear
    const color = [0xff3fb4, 0x29e6ff, 0xb46bff][k % 3];
    if (k % 2 === 0) {
      const lamp = new THREE.Group();
      const pole = new THREE.Mesh(own(new THREE.CylinderGeometry(0.07, 0.1, 4.2, 12)), metal);
      pole.position.y = 2.1;
      const tube = new THREE.Mesh(own(new THREE.CylinderGeometry(0.09, 0.09, 1.4, 12)), glow(color, 3));
      tube.position.y = 3.6;
      lamp.add(pole, tube);
      lamp.position.set(x, 0, z);
      object.add(shadowed(lamp));
      obstacles.push({ x, z, r: 0.35 });
      const l = new THREE.PointLight(color, 2.2, 6, 2);
      l.position.set(x, 3.4, z);
      object.add(l);
      lights.push(l);
    } else {
      const tree = new THREE.Group();
      const planter = new THREE.Mesh(own(new THREE.CylinderGeometry(0.9, 0.8, 0.6, 24)), metal);
      planter.position.y = 0.3;
      const rimRing = new THREE.Mesh(own(new THREE.TorusGeometry(0.9, 0.04, 8, 32)), glow(color, 3));
      rimRing.rotation.x = Math.PI / 2;
      rimRing.position.y = 0.6;
      const trunk = new THREE.Mesh(own(new THREE.CylinderGeometry(0.08, 0.14, 1.8, 8)), metal);
      trunk.position.y = 1.4;
      tree.add(planter, rimRing, trunk);
      const leafMat = own(
        new THREE.MeshStandardMaterial({ color: 0x1a1030, emissive: color, emissiveIntensity: 0.9, roughness: 0.6, flatShading: true }),
      );
      for (let n = 0; n < 5; n++) {
        const leaf = new THREE.Mesh(own(new THREE.IcosahedronGeometry(0.45 + rand() * 0.25, 1)), leafMat);
        leaf.position.set((rand() - 0.5) * 0.9, 2.3 + rand() * 0.8, (rand() - 0.5) * 0.9);
        tree.add(leaf);
      }
      tree.position.set(x, 0, z);
      object.add(shadowed(tree));
      obstacles.push({ x, z, r: 1.0 });
    }
  }
  // Vending machine and a noodle cart for life at street level.
  const vending = new THREE.Group();
  const vbody = new THREE.Mesh(own(new THREE.BoxGeometry(1.1, 2.0, 0.8)), metal);
  vbody.position.y = 1;
  const vtex = own(signTexture("DRINK", "#47ff9c", false));
  const vfront = new THREE.Mesh(
    own(new THREE.PlaneGeometry(0.9, 1.5)),
    own(new THREE.MeshBasicMaterial({ map: vtex, color: new THREE.Color(1.6, 1.6, 1.6) })),
  );
  vfront.position.set(0, 1.1, 0.41);
  vending.add(vbody, vfront);
  vending.position.set(6.4, 0, -4.4);
  vending.rotation.y = -0.9;
  object.add(shadowed(vending));
  obstacles.push({ x: 6.4, z: -4.4, r: 0.8 });

  // --- Flying traffic and drones (instanced) --------------------------------------------------
  const CARS = 46;
  const carGeo = own(new THREE.CapsuleGeometry(0.55, 2.6, 4, 8));
  carGeo.rotateX(Math.PI / 2);
  const cars = new THREE.InstancedMesh(
    carGeo,
    own(new THREE.MeshStandardMaterial({ color: 0x30344a, metalness: 0.9, roughness: 0.25 })),
    CARS,
  );
  const lightGeo = own(new THREE.BoxGeometry(0.9, 0.12, 0.12));
  const head = new THREE.InstancedMesh(lightGeo, glow(0xe8f6ff, 4), CARS);
  const tail = new THREE.InstancedMesh(lightGeo, glow(0xff2a55, 4), CARS);
  const lanesFly = Array.from({ length: CARS }, () => {
    const axis = rand() < 0.5 ? "x" : "z";
    const street = (Math.floor(rand() * 9) - 4) * CELL + CELL / 2;
    return {
      axis,
      street,
      height: 14 + Math.floor(rand() * 4) * 9 + rand() * 2,
      speed: (16 + rand() * 18) * (rand() < 0.5 ? 1 : -1),
      s: (rand() - 0.5) * 2 * GRID * CELL,
    };
  });
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();
  const off = new THREE.Vector3();
  animated.push((dt) => {
    const span = GRID * CELL;
    lanesFly.forEach((c, i) => {
      c.s += c.speed * dt;
      if (c.s > span) c.s -= 2 * span;
      if (c.s < -span) c.s += 2 * span;
      const dir = Math.sign(c.speed);
      const yaw = c.axis === "x" ? (dir > 0 ? Math.PI / 2 : -Math.PI / 2) : dir > 0 ? 0 : Math.PI;
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
      p.set(c.axis === "x" ? c.s : c.street, c.height, c.axis === "x" ? c.street : c.s);
      cars.setMatrixAt(i, m4.compose(p, q, one));
      off.set(0, 0, 1.95).applyQuaternion(q);
      head.setMatrixAt(i, m4.compose(p.clone().add(off), q, one));
      tail.setMatrixAt(i, m4.compose(p.clone().sub(off), q, one));
    });
    cars.instanceMatrix.needsUpdate = head.instanceMatrix.needsUpdate = tail.instanceMatrix.needsUpdate = true;
  });
  object.add(cars, head, tail);

  const droneMat = glow(0xff3fb4, 4);
  const drones = Array.from({ length: 5 }, (_, i) => {
    const d = new THREE.Mesh(own(new THREE.OctahedronGeometry(0.18)), droneMat);
    object.add(d);
    return { d, r: 6 + i * 2.2, h: 5 + i * 1.4, w: 0.25 + i * 0.07, a: i * 1.3 };
  });
  animated.push((_dt, t) => {
    for (const k of drones) {
      k.d.position.set(Math.sin(t * k.w + k.a) * k.r, k.h + Math.sin(t * 2 + k.a) * 0.3, Math.cos(t * k.w + k.a) * k.r);
      k.d.rotation.y = t * 3;
    }
  });

  // --- Rain around the camera focus ------------------------------------------------------------
  if (preset.rain) {
    const N = 3500;
    const box = new THREE.Vector3(36, 24, 36);
    const pos = new Float32Array(N * 6);
    const drops = Array.from({ length: N }, () => ({
      x: (rand() - 0.5) * box.x,
      y: rand() * box.y,
      z: (rand() - 0.5) * box.z,
      v: 16 + rand() * 8,
    }));
    const geo = own(new THREE.BufferGeometry());
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const rain = new THREE.LineSegments(
      geo,
      own(new THREE.LineBasicMaterial({ color: 0xa9c8ff, transparent: true, opacity: 0.35, depthWrite: false })),
    );
    rain.frustumCulled = false;
    rain.name = "rain";
    object.add(rain);
    animated.push((dt, _t, focus) => {
      drops.forEach((d, i) => {
        d.y -= d.v * dt;
        if (d.y < 0) d.y += box.y;
        const x = focus.x + d.x;
        const z = focus.z + d.z;
        pos.set([x, d.y, z, x + 0.04, d.y + 0.55, z + 0.02], i * 6);
      });
      geo.attributes.position.needsUpdate = true;
    });
  }

  // --- Walking area and helpers ----------------------------------------------------------------
  const walk = new THREE.Box2(new THREE.Vector2(-PLAZA_R + 1, -PLAZA_R + 1), new THREE.Vector2(PLAZA_R - 1, PLAZA_R - 1));
  const clamp = (target: THREE.Vector3, radius = 0.3) => {
    const r = Math.hypot(target.x, target.z);
    const max = PLAZA_R - 1;
    if (r > max) target.multiplyScalar(max / r);
    for (let pass = 0; pass < 3; pass++) {
      for (const o of obstacles) {
        const min = o.r + radius;
        const dx = target.x - o.x;
        const dz = target.z - o.z;
        const d = Math.hypot(dx, dz);
        if (d >= min) continue;
        const ux = d > 1e-4 ? dx / d : -o.x / (Math.hypot(o.x, o.z) || 1);
        const uz = d > 1e-4 ? dz / d : -o.z / (Math.hypot(o.x, o.z) || 1);
        target.x = o.x + ux * (min + 0.01);
        target.z = o.z + uz * (min + 0.01);
      }
    }
    target.y = 0;
    return target;
  };

  return {
    kind: "city",
    object,
    walk,
    obstacles,
    lights,
    kit: false,
    mood,
    camera: CITY_CAMERA,
    itemSpread: 2.3,
    fog: new THREE.FogExp2(preset.fog.color, preset.fog.density),
    reflections: true,
    piece: () => null,
    itemProp: (sku) => cityProp(sku, own, metal, glow),
    clamp,
    update(dt, t, focus) {
      for (const f of animated) f(dt, t, focus);
    },
    dispose() {
      for (const o of owned) o.dispose();
    },
  };
}

/** Street-level stand-ins for the character's furniture and toys, in the city's style. */
function cityProp(
  sku: string,
  own: <T extends { dispose(): void }>(x: T) => T,
  metal: THREE.Material,
  glow: (c: number, k?: number) => THREE.Material,
): THREE.Object3D | null {
  const g = new THREE.Group();
  g.name = `prop_${sku}`;
  const add = (m: THREE.Mesh) => {
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    return m;
  };
  switch (sku) {
    case "bed_basic": {
      // Nap pod: a capsule on a glowing base.
      const shell = add(
        new THREE.Mesh(
          own(new THREE.CapsuleGeometry(0.55, 1.4, 6, 16)),
          own(new THREE.MeshStandardMaterial({ color: 0xe9ecf7, metalness: 0.3, roughness: 0.25 })),
        ),
      );
      shell.rotation.z = Math.PI / 2;
      shell.rotation.y = Math.PI / 2;
      shell.position.y = 0.75;
      const visor = add(
        new THREE.Mesh(
          own(new THREE.CapsuleGeometry(0.42, 1.0, 6, 16)),
          own(new THREE.MeshStandardMaterial({ color: 0x29e6ff, emissive: 0x29e6ff, emissiveIntensity: 0.8, transparent: true, opacity: 0.7 })),
        ),
      );
      visor.rotation.copy(shell.rotation);
      visor.position.set(0, 0.95, 0);
      const ring = new THREE.Mesh(own(new THREE.TorusGeometry(1.1, 0.04, 8, 48)), glow(0x29e6ff, 3));
      ring.rotation.x = Math.PI / 2;
      ring.scale.set(0.6, 1, 1);
      ring.position.y = 0.05;
      g.add(ring);
      return g;
    }
    case "chair_wood":
    case "sofa_cloud": {
      // Hover bench with an underglow.
      const long = sku === "sofa_cloud";
      const w = long ? 2.2 : 0.8;
      const seat = add(new THREE.Mesh(own(new THREE.BoxGeometry(w, 0.14, 0.7)), metal));
      seat.position.y = 0.55;
      const back = add(new THREE.Mesh(own(new THREE.BoxGeometry(w, 0.6, 0.1)), metal));
      back.position.set(0, 0.9, -0.32);
      const under = new THREE.Mesh(own(new THREE.BoxGeometry(w * 0.9, 0.04, 0.5)), glow(0xff3fb4, 3));
      under.position.y = 0.46;
      g.add(under);
      return g;
    }
    case "lamp_moon": {
      const pole = add(new THREE.Mesh(own(new THREE.CylinderGeometry(0.05, 0.08, 2.4, 10)), metal));
      pole.position.y = 1.2;
      const moon = new THREE.Mesh(own(new THREE.SphereGeometry(0.32, 24, 16)), glow(0xfff1c4, 2.5));
      moon.position.y = 2.6;
      g.add(moon);
      return g;
    }
    case "book_picture":
    case "novel_stars": {
      // Holo-reader on a little stand.
      const stand = add(new THREE.Mesh(own(new THREE.CylinderGeometry(0.08, 0.2, 0.9, 12)), metal));
      stand.position.y = 0.45;
      const screen = new THREE.Mesh(
        own(new THREE.PlaneGeometry(0.6, 0.4)),
        own(
          new THREE.MeshBasicMaterial({
            color: new THREE.Color(sku === "novel_stars" ? 0xb46bff : 0x47ff9c).multiplyScalar(2),
            transparent: true,
            opacity: 0.75,
            side: THREE.DoubleSide,
          }),
        ),
      );
      screen.position.y = 1.1;
      screen.rotation.x = -0.4;
      g.add(screen);
      return g;
    }
    case "ball_red": {
      const ball = new THREE.Mesh(own(new THREE.SphereGeometry(0.2, 24, 16)), glow(0xff5a8a, 1.8));
      ball.position.y = 0.2;
      ball.castShadow = true;
      g.add(ball);
      return g;
    }
    default:
      return null;
  }
}

/**
 * "Parts" avatars: GLB characters made of separate, named primitives (no skeleton), such as
 * the Character Factory's generated prototypes (Piko, Mochi). We build a rig from the part
 * names, so they can blink, emote, walk and gesture like the procedural animals.
 *
 * Naming convention (index 0/1 = the two sides):
 *   body, belly                      → torso
 *   head, eyeN, glintN, cheekN, hornN, earN, earinnerN, snout, nose, nostrilN,
 *   nostrilfrontN, muzzleN, smileN, foreheadstripeN, sidestripeNN  → head (eyes and glints blink)
 *   arm<i>, hand<i>                  → arm pivots (shoulder)
 *   leg<i>, foot<i>                  → leg pivots (hip)
 *   wing<i>, wingmembrane<i>         → wing pivots (flap)
 *   tail<k>                          → tail chain (wag)
 * Unknown parts stay on the torso. Expressions are made from shapes the model has: eye size and
 * squash, flipping the smile into a frown, cheek glow, head pose, ears/wings/tail.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Avatar, GesturePlayback } from "./avatar";
import { GESTURE_SECONDS, hopCurve } from "./avatar";

const INK = "#2a1d22";
const HEAD_PART = /^(head|eye|glint|cheek|horn|ear|earinner|snout|nose|nostril|nostrilfront|muzzle|smile|foreheadstripe|sidestripe)\d*$/;
const NO_OUTLINE = /^(eye|glint|cheek|smile|nostril|nostrilfront|foreheadstripe|sidestripe|earinner|wingmembrane|belly)\d*$/;

let gradient: THREE.DataTexture | null = null;
function toonGradient(): THREE.DataTexture {
  if (!gradient) {
    gradient = new THREE.DataTexture(new Uint8Array([140, 205, 255]), 3, 1, THREE.RedFormat);
    gradient.minFilter = gradient.magFilter = THREE.NearestFilter;
    gradient.needsUpdate = true;
  }
  return gradient;
}

interface Part {
  name: string;
  /** Group positioned at the part's centre; geometry is centred on it. */
  group: THREE.Group;
  box: THREE.Box3;
}

function prepPart(mesh: THREE.Mesh): Part {
  mesh.updateWorldMatrix(true, false);
  const geo = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
  geo.computeBoundingBox();
  const box = geo.boundingBox!.clone();
  const centre = box.getCenter(new THREE.Vector3());
  geo.translate(-centre.x, -centre.y, -centre.z);
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const hasColors = !!geo.attributes.color;
  const srcColor = (mesh.material as THREE.MeshStandardMaterial)?.color ?? new THREE.Color("#ffffff");
  const group = new THREE.Group();
  group.name = mesh.name;
  group.position.copy(centre);
  const body = new THREE.Mesh(
    geo,
    new THREE.MeshToonMaterial({ vertexColors: hasColors, color: hasColors ? "#ffffff" : srcColor, gradientMap: toonGradient() }),
  );
  body.name = `${mesh.name}_mesh`;
  group.add(body);
  if (!NO_OUTLINE.test(mesh.name)) {
    const hull = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }));
    const size = box.getSize(new THREE.Vector3());
    // ~constant outline thickness regardless of part size
    const t = 0.035;
    hull.scale.set(1 + t / Math.max(size.x, 1e-3), 1 + t / Math.max(size.y, 1e-3), 1 + t / Math.max(size.z, 1e-3));
    hull.name = `${mesh.name}_outline`;
    group.add(hull);
  }
  return { name: mesh.name, group, box };
}

/** Re-parent `parts` under a new pivot at `at` (all in the same space), keeping their world placement. */
function pivotOf(name: string, at: THREE.Vector3, parts: Part[], parent: THREE.Object3D): THREE.Group {
  const p = new THREE.Group();
  p.name = name;
  p.position.copy(at);
  parent.add(p);
  for (const part of parts) {
    part.group.position.sub(at);
    p.add(part.group);
  }
  return p;
}

const union = (parts: Part[]) => parts.reduce((b, p) => b.union(p.box), new THREE.Box3());

export interface PartsRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  arms: THREE.Group[]; // [left (+x), right (-x)]
  legs: THREE.Group[];
  wings: THREE.Group[];
  ears: THREE.Group[];
  tail: THREE.Group[];
  eyes: THREE.Group[];
  smiles: THREE.Object3D[];
  cheeks: THREE.Object3D[];
  top: THREE.Object3D;
  partNames: string[];
}

/** Build a rig from a loaded parts scene. Pure (no DOM), so it is unit-testable. */
export function rigFromParts(scene: THREE.Object3D): PartsRig {
  scene.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  // glTF nodes carry the names; the loader may name the mesh after the node or the mesh.
  const parts = meshes.map((m) => {
    m.name = (m.name || m.parent?.name || "part").replace(/_\d+$/, "");
    return prepPart(m);
  });
  const by = (re: RegExp) => parts.filter((p) => re.test(p.name));
  const side = (p: Part) => (p.box.getCenter(new THREE.Vector3()).x >= 0 ? 0 : 1); // 0 = +x (character's left)

  const root = new THREE.Group();
  root.name = "avatar";
  const body = new THREE.Group();
  body.name = "body";
  root.add(body);

  const all = union(parts);
  const used = new Set<Part>();
  const take = (list: Part[]) => {
    list.forEach((p) => used.add(p));
    return list;
  };

  // Head (neck pivot at the bottom of the head sphere).
  const headParts = take(by(HEAD_PART));
  const headBox = union(by(/^head$/).length ? by(/^head$/) : headParts);
  const neck = new THREE.Vector3((headBox.min.x + headBox.max.x) / 2, headBox.min.y + 0.12 * (headBox.max.y - headBox.min.y), (headBox.min.z + headBox.max.z) / 2);
  const head = pivotOf("head", neck, [], body);

  // Eyes: blink/size pivots at each eye's centre, glints ride along.
  const eyes: THREE.Group[] = [];
  for (const eye of by(/^eye\d*$/).sort((a, b) => side(a) - side(b))) {
    const c = eye.box.getCenter(new THREE.Vector3()).sub(neck);
    const glints = by(/^glint\d*$/).filter((g) => side(g) === side(eye));
    const g = pivotOf(side(eye) === 0 ? "eyeL" : "eyeR", c, [], head);
    for (const p of [eye, ...glints]) {
      p.group.position.sub(neck).sub(c);
      g.add(p.group);
    }
    eyes.push(g);
  }
  // Ears: pivot at their base.
  const ears: THREE.Group[] = [];
  for (const i of [0, 1]) {
    const ps = headParts.filter((p) => /^(ear|earinner|horn)\d*$/.test(p.name) && side(p) === i);
    if (!ps.length) continue;
    const b = union(ps);
    const base = new THREE.Vector3((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2).sub(neck);
    const g = pivotOf(i === 0 ? "earL" : "earR", base, [], head);
    for (const p of ps) {
      p.group.position.sub(neck).sub(base);
      g.add(p.group);
    }
    ears.push(g);
  }
  for (const p of headParts) {
    if (p.group.parent) continue;
    p.group.position.sub(neck);
    head.add(p.group);
  }

  // Arms (shoulder = inner top), legs (hip = top centre), wings (inner edge).
  const limb = (re: (i: number) => RegExp, pivotAt: (b: THREE.Box3, i: number) => THREE.Vector3, name: string) => {
    const out: THREE.Group[] = [];
    for (const i of [0, 1]) {
      const ps = take(parts.filter((p) => re(i).test(p.name.replace(/\d+$/, "")) && side(p) === i && /\d$/.test(p.name)));
      if (!ps.length) continue;
      out.push(pivotOf(`${name}${i === 0 ? "L" : "R"}`, pivotAt(union(ps), i), ps, body));
    }
    return out;
  };
  const arms = limb(() => /^(arm|hand)$/, (b, i) => new THREE.Vector3(i === 0 ? b.min.x : b.max.x, b.max.y - 0.05 * (b.max.y - b.min.y), (b.min.z + b.max.z) / 2), "arm");
  const legs = limb(() => /^(leg|foot)$/, (b) => new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2), "leg");
  const wings = limb(() => /^(wing|wingmembrane)$/, (b, i) => new THREE.Vector3(i === 0 ? b.min.x : b.max.x, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2), "wing");

  // Tail chain, ordered from the body outwards.
  const tailParts = take(by(/^tail\d+$/)).sort((a, b) => Number(a.name.slice(4)) - Number(b.name.slice(4)));
  const tail: THREE.Group[] = [];
  let parent: THREE.Object3D = body;
  let parentAt = new THREE.Vector3();
  for (const p of tailParts) {
    const at = p.box.getCenter(new THREE.Vector3());
    const g = pivotOf(p.name + "_pivot", at.clone().sub(parentAt), [], parent);
    p.group.position.sub(at);
    g.add(p.group);
    tail.push(g);
    parent = g;
    parentAt = at;
  }

  // Everything else rides on the body.
  for (const p of parts) if (!used.has(p)) body.add(p.group);

  // Stand on the floor, centred.
  const centre = all.getCenter(new THREE.Vector3());
  body.position.set(-centre.x, -all.min.y, -centre.z);

  const top = new THREE.Object3D();
  top.name = "head_top";
  top.position.set(0, all.max.y - neck.y + 0.02, 0);
  head.add(top);

  const named = (re: RegExp) => {
    const out: THREE.Object3D[] = [];
    root.traverse((o) => re.test(o.name) && !o.name.endsWith("_mesh") && !o.name.endsWith("_outline") && out.push(o));
    return out;
  };
  return {
    root, body, head, arms, legs, wings, ears, tail, eyes,
    smiles: named(/^smile\d*$/), cheeks: named(/^cheek\d*$/), top,
    partNames: parts.map((p) => p.name),
  };
}

type Face = "neutral" | "joy" | "surprise" | "sadness" | "curious" | "calm";
const FACES: Record<Face, { eye: [number, number]; head: number; tilt: number; ears: number; cheek: number; frown: boolean; wag: [number, number] }> = {
  //            eye [scale, squash-y]  head pitch  tilt   ears   cheek  frown  wag [speed, size]
  neutral: { eye: [1, 1], head: 0, tilt: 0, ears: 0, cheek: 1, frown: false, wag: [2.2, 0.2] },
  joy: { eye: [1.12, 0.85], head: -0.08, tilt: 0.05, ears: 0.15, cheek: 1.35, frown: false, wag: [9, 0.45] },
  surprise: { eye: [1.35, 1.15], head: -0.12, tilt: 0, ears: 0.3, cheek: 0.9, frown: false, wag: [0.5, 0.05] },
  sadness: { eye: [0.9, 0.7], head: 0.22, tilt: 0, ears: -0.5, cheek: 0.6, frown: true, wag: [0.8, 0.06] },
  curious: { eye: [1.15, 1], head: -0.05, tilt: 0.25, ears: 0.1, cheek: 1, frown: false, wag: [3.5, 0.25] },
  calm: { eye: [1, 0.4], head: 0.05, tilt: -0.05, ears: -0.1, cheek: 1, frown: false, wag: [1.2, 0.12] },
};

export interface PartsAvatar extends Avatar {
  readonly rig: PartsRig;
  readonly expression: Face;
}

export function createPartsAvatar(scene: THREE.Object3D, opts: { height?: number } = {}): PartsAvatar {
  const rig = rigFromParts(scene);
  const box = new THREE.Box3().setFromObject(rig.root);
  const scale = opts.height ? opts.height / (box.max.y - box.min.y) : 1;
  rig.root.scale.setScalar(scale);
  const baseY = rig.body.position.y;
  const neckRest = rig.head.position.clone();
  const smileRest = rig.smiles.map((s) => s.scale.clone());
  const cheekRest = rig.cheeks.map((c) => c.scale.clone());
  const restArms = rig.arms.map((a) => a.rotation.z);

  let face: Face = "neutral";
  let t = 0;
  let gesture: { name: string; t: number } | null = null;
  let blinkIn = 2.5;
  let blinkT = -1;
  let speakLeft = 0;
  let walkPhase = 0;
  let wagPhase = 0;
  let dizzyUntil = -1;
  let hops: number[] = [];
  const lastPos = new THREE.Vector3();
  const pos = new THREE.Vector3();
  let havePos = false;

  const avatar: PartsAvatar = {
    kind: "animal",
    object: rig.root,
    rig,
    get expression() {
      return face;
    },
    update(dt) {
      t += dt;
      if (gesture) {
        gesture.t += dt;
        if (gesture.t > (GESTURE_SECONDS[gesture.name] ?? 0)) gesture = null;
      }
      const f = FACES[face];
      const dizzy = t < dizzyUntil;
      const g = gesture?.name;
      const k = gesture?.t ?? 0;

      rig.root.getWorldPosition(pos);
      const speed = havePos ? pos.distanceTo(lastPos) / Math.max(dt, 1e-3) : 0;
      lastPos.copy(pos);
      havePos = true;
      const walking = speed > 0.08;
      walkPhase += dt * (walking ? 10 : 0);
      const stride = walking ? Math.sin(walkPhase) * 0.45 : 0;
      rig.legs.forEach((l, i) => (l.rotation.x = i === 0 ? stride : -stride));

      // Body: breathing, hop squash & stretch, laugh bounce, walk bob, dizzy sway.
      const [lift, sy] = g === "hop" ? hopCurve(k) : [0, 1];
      const bounce = g === "laugh" ? Math.abs(Math.sin(k * Math.PI * 5)) * 0.03 : 0;
      const breathe = 1 + Math.sin(t * 2) * 0.012;
      rig.root.position.y = 0;
      rig.body.position.y = baseY + (lift + bounce + (walking ? Math.abs(Math.sin(walkPhase)) * 0.02 : 0)) / scale;
      rig.body.scale.set(1 / Math.sqrt(sy), sy * breathe, 1 / Math.sqrt(sy));
      rig.body.rotation.z = dizzy ? Math.sin(t * 5) * 0.1 : 0;

      // Arms.
      const [armL0, armR0] = [restArms[0] ?? 0, restArms[1] ?? 0];
      let armL = armL0 + 0.1;
      let armR = armR0 - 0.1;
      let armRx = 0;
      if (g === "wave") {
        const w = Math.max(0, Math.min(1, k / 0.25, (GESTURE_SECONDS.wave - k) / 0.3));
        // Big heads hide an overhead wave, so wave out to the side, a little forward.
        armR = THREE.MathUtils.lerp(armR, -1.5 + Math.sin(k * Math.PI * 4) * 0.35, w);
        armRx = -0.4 * w;
      } else if (g === "hop" || dizzy) {
        const w = dizzy ? 0.6 : Math.max(0, Math.min(1, k / 0.15, (GESTURE_SECONDS.hop - k) / 0.2));
        armL = THREE.MathUtils.lerp(armL, 2.3, w);
        armR = THREE.MathUtils.lerp(armR, -2.3, w);
      } else if (g === "think") {
        const w = Math.max(0, Math.min(1, k / 0.3, (GESTURE_SECONDS.think - k) / 0.3));
        armRx = -1.6 * w;
        armR = THREE.MathUtils.lerp(armR, 0.3, w);
      } else if (g === "laugh") {
        const s = Math.abs(Math.sin(k * Math.PI * 5)) * 0.5;
        armL += s;
        armR -= s;
      }
      if (rig.arms[0]) {
        rig.arms[0].rotation.z = armL;
        rig.arms[0].rotation.x = walking ? -stride * 0.6 : 0;
      }
      if (rig.arms[1]) {
        rig.arms[1].rotation.z = armR;
        rig.arms[1].rotation.x = walking ? stride * 0.6 : armRx;
      }

      // Head.
      let hx = Math.sin(t * 1.3) * 0.03 + f.head;
      let hy = 0;
      let hz = Math.sin(t * 0.7) * 0.04 + f.tilt;
      if (g === "nod" || g === "laugh") hx += Math.sin(k * Math.PI * 4) * 0.22;
      if (g === "shake_head") hy += Math.sin(k * Math.PI * 5) * 0.4;
      if (g === "think") hz += 0.2;
      if (dizzy) {
        hx += Math.sin(t * 7) * 0.15;
        hz += Math.cos(t * 7) * 0.15;
      }
      rig.head.position.copy(neckRest);
      rig.head.rotation.set(hx, hy, hz);

      // Ears / horns, wings, tail.
      rig.ears.forEach((e, i) => (e.rotation.z = (i === 0 ? -1 : 1) * f.ears * 0.8));
      const flap = g === "hop" || g === "laugh" || face === "joy" ? 9 : 2;
      const flapSize = g === "hop" || g === "laugh" ? 0.6 : face === "joy" ? 0.35 : 0.12;
      rig.wings.forEach((w, i) => (w.rotation.y = (i === 0 ? 1 : -1) * (0.15 + Math.sin(t * flap) * flapSize)));
      wagPhase += dt * f.wag[0];
      rig.tail.forEach((s, i) => (s.rotation.y = Math.sin(wagPhase - i * 0.6) * f.wag[1] * (i === 0 ? 1 : 0.7)));

      // Eyes: size per mood, blink, dizzy spin; smile flips to a frown when sad; cheeks glow.
      blinkIn -= dt;
      if (blinkIn <= 0 && blinkT < 0) blinkT = 0;
      if (blinkT >= 0) {
        blinkT += dt;
        if (blinkT > 0.14) {
          blinkT = -1;
          blinkIn = 2 + Math.random() * 3.5;
        }
      }
      const blink = blinkT >= 0 && !dizzy;
      rig.eyes.forEach((e, i) => {
        const [s, sq] = dizzy ? [1.1, 1] : f.eye;
        e.scale.set(s, s * (blink ? 0.08 : sq), s);
        e.rotation.z = dizzy ? t * 8 * (i === 0 ? 1 : -1) : 0;
      });
      const talk = speakLeft > 0 && Math.sin(t * 22) > 0;
      speakLeft = Math.max(0, speakLeft - dt);
      rig.smiles.forEach((s, i) => {
        const r = smileRest[i];
        s.scale.set(r.x * (talk ? 1.25 : face === "joy" ? 1.2 : 1), r.y * (f.frown ? -1 : 1) * (talk ? 1.8 : 1), r.z);
      });
      rig.cheeks.forEach((c, i) => c.scale.copy(cheekRest[i]).multiplyScalar(f.cheek));
    },
    setEmotion(emotion) {
      face = (emotion in FACES ? emotion : "neutral") as Face;
    },
    playGesture(name): GesturePlayback {
      if (name === "dizzy") {
        dizzyUntil = t + 2.4;
        return "procedural";
      }
      if (!(name in GESTURE_SECONDS)) return "none";
      gesture = { name, t: 0 };
      if (name === "laugh") face = "joy";
      if (name === "hop") {
        hops = [...hops.filter((h) => t - h < 2.5), t];
        if (hops.length >= 4) {
          hops = [];
          dizzyUntil = t + 2.4;
        }
      }
      return "procedural";
    },
    speak(seconds) {
      speakLeft = Math.min(6, seconds);
    },
    headTop(v) {
      return rig.top.getWorldPosition(v);
    },
    lookAt() {},
    dispose() {
      rig.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose());
        }
      });
    },
  };
  return avatar;
}

export async function loadPartsAvatar(url: string, opts: { height?: number } = {}): Promise<PartsAvatar> {
  const gltf = await new GLTFLoader().loadAsync(url);
  return createPartsAvatar(gltf.scene, opts);
}

/**
 * The 2D layered character in the 3D room: a cut-out puppet.
 *
 * Each bone of the 2D drawing (tail, body, arms, head) is painted once into a texture and shown on a flat
 * card. The cards always face the camera, flip to face the way the character walks, and move by turning
 * around their joints (shoulders, neck, tail root) like paper-doll or Spine cut-out animation. Faces
 * (open, blink, happy, talking) are separate head textures that swap. It implements the same Avatar
 * interface as the 3D animal, so walking, taps, gestures, emotions, speech and clothes all work unchanged.
 */
import * as THREE from "three";
import { type Avatar, type GesturePlayback, GESTURE_SECONDS } from "./avatar";
import { boneSvg, jointsOf, type Look2D, WEARABLES_2D } from "./layered2d";

type Bone = "tail" | "body" | "armL" | "armR" | "head";
const BONES: Bone[] = ["tail", "body", "armL", "armR", "head"];
const FACES = ["open", "blink", "happy", "talk"] as const;
type Face = (typeof FACES)[number];
const TEX_W = 512;
const TEX_H = 602;
const DIZZY_TAPS = 4;
const DIZZY_WINDOW_S = 2.5;
const DIZZY_SECONDS = 2.4;
const GESTURES = new Set(["wave", "hop", "nod", "laugh", "shake_head", "think", "dizzy"]);

export interface Avatar2D extends Avatar {
  readonly outfit: string[];
  setOutfit(skus: readonly string[]): void;
  readonly faceState: { dizzy: boolean };
  /** Resolves once the first set of layers is painted. */
  readonly ready: Promise<void>;
}

function paint(svg: string): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = TEX_W;
      c.height = TEX_H;
      c.getContext("2d")?.drawImage(img, 0, 0, TEX_W, TEX_H);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      resolve(tex);
    };
    img.onerror = () => reject(new Error("2D layer failed to paint"));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const envelope = (k: number, total: number) => Math.min(smooth(k / 0.25), smooth((total - k) / 0.3));

export function create2DAvatar(look: Look2D, opts: { height?: number } = {}): Avatar2D {
  const height = opts.height ?? 0.95;
  const J = jointsOf(look);
  const k = height / (J.ground - J.headTop); // world metres per drawing unit
  const at = (x: number, y: number) => new THREE.Vector2((x - 200) * k, (J.ground - y) * k);

  const root = new THREE.Group();
  root.name = "avatar";
  const card = new THREE.Group(); // faces the camera, mirrors to the walking direction
  card.name = "card2d";
  root.add(card);
  const lift = new THREE.Group(); // hops and walking bounce
  card.add(lift);

  const geo = new THREE.PlaneGeometry(400 * k, 470 * k);
  const centre = at(200, 235);
  const joint: Record<Bone, readonly number[]> = {
    tail: J.tail,
    body: [200, J.ground],
    armL: J.shoulderL,
    armR: J.shoulderR,
    head: J.neck,
  };
  const piece = {} as Record<Bone, { pivot: THREE.Group; mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; z: number; order: number }>;
  BONES.forEach((b, i) => {
    const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });
    mat.visible = false; // until painted
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `layer_${b}`;
    const p = at(joint[b][0], joint[b][1]);
    const pivot = new THREE.Group();
    pivot.name = b;
    pivot.position.set(p.x, p.y, i * 0.004);
    mesh.position.set(centre.x - p.x, centre.y - p.y, 0);
    mesh.renderOrder = 20 + i;
    pivot.add(mesh);
    lift.add(pivot);
    piece[b] = { pivot, mesh, mat, z: i * 0.004, order: 20 + i };
  });

  let outfit: string[] = [];
  let heads: Record<Face, THREE.Texture> | null = null;
  let owned: THREE.Texture[] = [];
  let build = 0;
  let disposed = false;
  let face: Face = "open";
  const showFace = (f: Face) => {
    if (!heads || f === face && piece.head.mat.map === heads[f]) return;
    face = f;
    piece.head.mat.map = heads[f];
    piece.head.mat.needsUpdate = true;
  };
  const repaint = async () => {
    const mine = ++build;
    const bodyParts = BONES.filter((b) => b !== "head");
    const [bodies, faces] = await Promise.all([
      Promise.all(bodyParts.map((b) => paint(boneSvg(look, b, outfit)))),
      Promise.all(FACES.map((f) => paint(boneSvg(look, "head", outfit, { blink: f === "blink", happy: f === "happy", talk: f === "talk" })))),
    ]);
    const fresh = [...bodies, ...faces];
    if (mine !== build || disposed) {
      fresh.forEach((t) => t.dispose());
      return;
    }
    owned.forEach((t) => t.dispose());
    owned = fresh;
    bodyParts.forEach((b, i) => {
      piece[b].mat.map = bodies[i];
      piece[b].mat.visible = true;
      piece[b].mat.needsUpdate = true;
    });
    heads = Object.fromEntries(FACES.map((f, i) => [f, faces[i]])) as Record<Face, THREE.Texture>;
    piece.head.mat.visible = true;
    piece.head.mat.map = null;
    showFace(face);
  };
  const ready = repaint().catch((e) => console.warn(e));

  let t = 0;
  let camera: THREE.Object3D | null = null;
  let gesture: { name: string; t: number } | null = null;
  let happyUntil = 0;
  let talkUntil = 0;
  let dizzyUntil = 0;
  let hops: number[] = [];
  let nextBlink = 2;
  let mirror = 1;
  let walkPhase = 0;
  let havePos = false;
  const pos = new THREE.Vector3();
  const lastPos = new THREE.Vector3();
  const cam = new THREE.Vector3();
  const state = { dizzy: false };

  const avatar: Avatar2D = {
    kind: "animal2d",
    object: root,
    ready: ready as Promise<void>,
    get outfit() {
      return [...outfit];
    },
    get faceState() {
      return state;
    },
    setOutfit(skus) {
      const next = skus.filter((s) => WEARABLES_2D.includes(s)).sort();
      if (next.join() === outfit.join()) return;
      outfit = next;
      repaint().catch((e) => console.warn(e));
    },
    setEmotion(emotion) {
      if (emotion === "joy" || emotion === "surprise") happyUntil = t + 2.2;
    },
    playGesture(name): GesturePlayback {
      if (!GESTURES.has(name)) return "none";
      if (name === "dizzy") {
        dizzyUntil = t + DIZZY_SECONDS;
        return "procedural";
      }
      if (name === "hop") {
        hops = [...hops.filter((h) => t - h < DIZZY_WINDOW_S), t];
        if (hops.length >= DIZZY_TAPS) {
          hops = [];
          dizzyUntil = t + DIZZY_SECONDS;
        }
      }
      gesture = { name, t: 0 };
      return "procedural";
    },
    speak(seconds) {
      talkUntil = t + seconds;
    },
    headTop(target) {
      return root.localToWorld(target.set(0, height + 0.1 + lift.position.y, 0));
    },
    lookAt(target) {
      camera = target;
    },
    update(dt) {
      t += dt;
      if (gesture) {
        gesture.t += dt;
        if (gesture.t > (GESTURE_SECONDS[gesture.name] ?? 1)) gesture = null;
      }
      state.dizzy = t < dizzyUntil;

      // Face the camera; flip to face where we walk.
      root.getWorldPosition(pos);
      const speed = havePos ? pos.distanceTo(lastPos) / Math.max(dt, 1e-3) : 0;
      lastPos.copy(pos);
      havePos = true;
      const walking = speed > 0.08;
      if (camera) {
        camera.getWorldPosition(cam);
        const yaw = Math.atan2(cam.x - pos.x, cam.z - pos.z);
        card.rotation.y = yaw - root.rotation.y;
        const side = Math.sin(root.rotation.y - yaw); // > 0: heading to the right of the screen
        if (walking && side > 0.35) mirror = -1;
        if (walking && side < -0.35) mirror = 1;
      }
      card.scale.x += (mirror - card.scale.x) * Math.min(1, dt * 14);
      if (Math.abs(card.scale.x) < 0.05) card.scale.x = 0.05 * Math.sign(mirror);

      // Rest: breathing, a little head bob and tail sway.
      const s = Math.sin(t * 2.1);
      walkPhase += dt * (walking ? 11 : 0);
      const stride = walking ? Math.sin(walkPhase) : 0;
      const head = piece.head.pivot;
      const body = piece.body.pivot;
      body.scale.set(1 + s * 0.012, 1 - s * 0.015, 1);
      head.position.y = at(0, J.neck[1]).y + s * 0.004 - (1 - body.scale.y) * 0.3;
      head.rotation.z = Math.sin(t * 1.1) * 0.03;
      piece.armL.pivot.rotation.z = s * 0.05 + stride * 0.45;
      piece.armR.pivot.rotation.z = -s * 0.05 + stride * 0.45;
      piece.tail.pivot.rotation.z = Math.sin(t * (walking ? 6 : 1.7)) * (walking ? 0.25 : 0.14);
      lift.position.y = walking ? Math.abs(Math.sin(walkPhase)) * 0.03 : 0;
      lift.rotation.z = walking ? Math.sin(walkPhase) * 0.05 : 0;
      piece.armR.mesh.renderOrder = piece.armR.order;
      piece.armR.pivot.position.z = piece.armR.z;
      piece.armL.mesh.renderOrder = piece.armL.order;
      piece.armL.pivot.position.z = piece.armL.z;

      // Gestures.
      let happy = t < happyUntil;
      if (gesture) {
        const g = gesture.t;
        const total = GESTURE_SECONDS[gesture.name] ?? 1;
        const e = envelope(g, total);
        const front = (b: "armL" | "armR") => {
          piece[b].mesh.renderOrder = 40; // a raised arm is in front of the head
          piece[b].pivot.position.z = 0.03;
        };
        switch (gesture.name) {
          case "wave":
            piece.armR.pivot.rotation.z = e * (1.88 + Math.sin(g * 14) * 0.35);
            front("armR");
            happy = true;
            break;
          case "hop":
            lift.position.y = Math.sin(Math.PI * Math.min(1, g / total)) * 0.16;
            body.scale.y *= 1 - Math.max(0, 0.08 - g) * 1.5;
            piece.armL.pivot.rotation.z = -0.6 * e;
            piece.armR.pivot.rotation.z = 0.6 * e;
            happy = true;
            break;
          case "nod":
            head.position.y -= Math.abs(Math.sin((g / total) * Math.PI * 2)) * 0.025 * e;
            break;
          case "shake_head":
            head.rotation.z = Math.sin(g * 18) * 0.12 * e;
            break;
          case "laugh":
            head.rotation.z = Math.sin(g * 22) * 0.05 * e;
            lift.position.y = Math.abs(Math.sin(g * 16)) * 0.02 * e;
            happy = true;
            break;
          case "think":
            piece.armL.pivot.rotation.z = -2.5 * e;
            front("armL");
            head.rotation.z = -0.1 * e;
            break;
        }
      }
      if (state.dizzy) head.rotation.z = Math.sin(t * 9) * 0.12;

      // Face: blink now and then, open-close while talking, happy for joy and some gestures.
      const blink = t > nextBlink && t < nextBlink + 0.13;
      if (t > nextBlink + 0.13) nextBlink = t + 2.2 + Math.random() * 3.3;
      const talking = t < talkUntil && Math.floor(t * 8) % 2 === 0;
      showFace(state.dizzy ? "blink" : happy ? "happy" : talking ? "talk" : blink ? "blink" : "open");
    },
    dispose() {
      disposed = true;
      owned.forEach((tex) => tex.dispose());
      BONES.forEach((b) => piece[b].mat.dispose());
      geo.dispose();
    },
  };
  return avatar;
}

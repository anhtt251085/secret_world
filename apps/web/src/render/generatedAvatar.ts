/**
 * Avatars for Factory output: any textured GLB made by image-to-3D, with or without a rig.
 *
 * - Motion without a rig: the whole body bends, squashes, twists and hops in the vertex shader
 *   (a "jelly" deformation that grows with height), so the head nods, shakes and sways while
 *   the feet stay planted. If the GLB has a skeleton and clips (auto-rigged), idle/walk clips
 *   play and the deformation is layered on top.
 * - Faces: generated meshes have the face baked into the texture. The Factory's expression
 *   sprites (see faceSprites.ts) are projected onto the front of the head as a decal and
 *   swapped per emotion, blink and speech.
 */
import * as THREE from "three";
import { DecalGeometry } from "three/examples/jsm/geometries/DecalGeometry.js";
import type { Avatar, GesturePlayback } from "./avatar";
import { GESTURE_SECONDS, hopCurve } from "./avatar";
import { tintField, type FaceLayout, type Pixels, type RGB, type Sides } from "./faceSprites";

const INK = 0x2b2420;

/** TLA emotion -> sprite name; anything else shows the neutral face. */
export const EMOTION_SPRITE: Record<string, string> = {
  joy: "joy",
  sadness: "sad",
  surprise: "surprise",
  angry: "angry",
  sleepy: "sleepy",
};

export interface Pose {
  bendX: number; // lean of the top, in body heights (+x)
  bendZ: number; // lean forward (+z)
  squash: number; // 1 = rest, <1 squashed, >1 stretched (volume kept)
  twist: number; // radians at the top
  lift: number; // metres off the floor
}

export interface MotionState {
  t: number;
  emotion: string;
  gesture: { name: string; t: number } | null;
  dizzyUntil: number;
  walking: boolean;
}

/** Pure pose function, so motion is unit-testable without WebGL. */
export function poseAt(s: MotionState): Pose {
  const { t, emotion } = s;
  const g = s.gesture?.name;
  const k = s.gesture?.t ?? 0;
  const env = (dur: number, a = 0.15) => Math.max(0, Math.min(1, k / a, (dur - k) / a));
  let bendX = Math.sin(t * 1.3) * 0.015; // idle sway
  let bendZ = 0;
  let squash = 1 + Math.sin(t * 2.1) * 0.012; // breathing
  let twist = 0;
  let lift = 0;

  if (emotion === "joy") {
    bendX += Math.sin(t * 6) * 0.03;
    squash += Math.abs(Math.sin(t * 6)) * 0.02;
  } else if (emotion === "sadness") {
    bendZ += 0.07;
    squash -= 0.04;
  } else if (emotion === "surprise") {
    squash += 0.05;
    bendZ -= 0.04;
  } else if (emotion === "curious") {
    bendX += 0.06;
  }
  if (s.walking) {
    bendX += Math.sin(t * 10) * 0.035;
    lift += Math.abs(Math.sin(t * 10)) * 0.02;
  }
  if (g === "hop") {
    const [l, sy] = hopCurve(k);
    lift += l;
    squash *= sy;
  } else if (g === "nod") {
    bendZ += Math.sin(Math.min(1, k / GESTURE_SECONDS.nod) * Math.PI * 2) * 0.09 * env(GESTURE_SECONDS.nod);
  } else if (g === "shake_head") {
    twist += Math.sin(k * Math.PI * 6) * 0.35 * env(GESTURE_SECONDS.shake_head);
  } else if (g === "laugh") {
    squash += Math.abs(Math.sin(k * Math.PI * 5)) * 0.07;
    bendZ -= 0.05 * env(GESTURE_SECONDS.laugh);
  } else if (g === "think") {
    bendX += 0.07 * env(GESTURE_SECONDS.think, 0.3);
    twist += 0.15 * env(GESTURE_SECONDS.think, 0.3);
  } else if (g === "wave") {
    // No arms to wave without a rig: a happy side-to-side rock reads as a greeting.
    bendX += Math.sin(k * Math.PI * 4) * 0.06 * env(GESTURE_SECONDS.wave, 0.25);
  }
  if (t < s.dizzyUntil) {
    bendX += Math.sin(t * 7) * 0.07;
    bendZ += Math.cos(t * 7) * 0.07;
  }
  return { bendX, bendZ, squash, twist, lift };
}

export function spriteFor(emotion: string, gesture: string | undefined, blink: boolean, talk: boolean, dizzy: boolean): string {
  if (dizzy) return "surprise";
  if (gesture === "laugh") return "joy";
  if (gesture === "wave") return "wink";
  const base = EMOTION_SPRITE[emotion] ?? "neutral";
  if (talk) return base === "joy" ? "joy" : "talk";
  if (blink && (base === "neutral" || base === "sad")) return "blink";
  return base;
}

// ---------------------------------------------------------------------------------------------
// Shader deformation (shared by body, outline and face decal).

interface DeformUniforms {
  uRoot: { value: THREE.Matrix4 };
  uRootInv: { value: THREE.Matrix4 };
  uH: { value: number };
  uBend: { value: THREE.Vector2 };
  uSquash: { value: number };
  uTwist: { value: number };
}

const DEFORM = /* glsl */ `
  vec4 tlaW = modelMatrix * mvPosition;
  vec3 p = (uRootInv * tlaW).xyz;
  float h = clamp(p.y / uH, 0.0, 1.5);
  float k = h * h;
  float a = uTwist * k;
  p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz;
  p.y *= uSquash;
  p.xz *= inversesqrt(uSquash);
  p.xz += uBend * k * uH;
  mvPosition = viewMatrix * (uRoot * vec4(p, 1.0));
`;

function patch(mat: THREE.Material, u: DeformUniforms, outline = 0): void {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u, { uOutline: { value: outline } });
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "uniform mat4 uRoot; uniform mat4 uRootInv; uniform float uH; uniform vec2 uBend;\nuniform float uSquash; uniform float uTwist; uniform float uOutline;\nvoid main() {")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nif (uOutline > 0.0) transformed += normal / max(length(normal), 1e-4) * uOutline;",
      )
      .replace(
        "#include <project_vertex>",
        THREE.ShaderChunk.project_vertex.replace("mvPosition = modelViewMatrix * mvPosition;", DEFORM),
      );
  };
  mat.customProgramCacheKey = () => `tla-deform-${outline > 0 ? 1 : 0}`;
}

// ---------------------------------------------------------------------------------------------

export interface GeneratedAvatarOptions {
  height?: number;
  animations?: THREE.AnimationClip[];
  outline?: boolean;
}

export interface GeneratedAvatar extends Avatar {
  readonly height: number;
  /**
   * Install face sprites from the Factory (neutral concept plus expressions). `sides` are the
   * sRGB colours around the face in the concept (faceSprites.sideMeans); when given, sprites are
   * tinted so they match the body's own colour on each side of the face.
   */
  setFaces(layout: FaceLayout, sprites: Record<string, Pixels>, sides?: Sides): boolean;
  readonly face: string;
  readonly hasFaces: boolean;
}

function texture(p: Pixels): THREE.DataTexture {
  // DataTexture rows go bottom-up: flip so the sprite is upright on the decal.
  const flipped = new Uint8Array(p.data.length);
  const row = p.width * 4;
  for (let y = 0; y < p.height; y++) flipped.set(p.data.subarray(y * row, (y + 1) * row), (p.height - 1 - y) * row);
  const tex = new THREE.DataTexture(flipped, p.width, p.height, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const textureReaders = new WeakMap<THREE.Texture, CanvasRenderingContext2D | null>();

/** Linear base colour of a mesh at a ray hit: material colour x vertex colour x texture. */
export function albedoAt(hit: THREE.Intersection): THREE.Color | null {
  const mesh = hit.object as THREE.Mesh;
  const mat = (Array.isArray(mesh.material) ? mesh.material[hit.face?.materialIndex ?? 0] : mesh.material) as THREE.MeshStandardMaterial;
  const out = mat.color ? mat.color.clone() : new THREE.Color(1, 1, 1);
  const col = mesh.geometry.getAttribute("color");
  if (col && hit.face) {
    const v = new THREE.Color(0, 0, 0);
    const bary = hit.barycoord ?? new THREE.Vector3(1 / 3, 1 / 3, 1 / 3);
    [hit.face.a, hit.face.b, hit.face.c].forEach((idx, k) => v.add(new THREE.Color(col.getX(idx), col.getY(idx), col.getZ(idx)).multiplyScalar(bary.getComponent(k))));
    out.multiply(v);
  }
  const img = mat.map?.image as CanvasImageSource & { width: number; height: number } | undefined;
  if (mat.map && img && hit.uv && typeof document !== "undefined") {
    let ctx = textureReaders.get(mat.map);
    if (ctx === undefined) {
      const cv = document.createElement("canvas");
      cv.width = img.width;
      cv.height = img.height;
      ctx = cv.getContext("2d", { willReadFrequently: true });
      ctx?.drawImage(img, 0, 0);
      textureReaders.set(mat.map, ctx);
    }
    if (ctx) {
      const uv = hit.uv.clone();
      mat.map.transformUv(uv);
      const d = ctx.getImageData(Math.floor(uv.x * (img.width - 1)), Math.floor(uv.y * (img.height - 1)), 1, 1).data;
      out.multiply(new THREE.Color().setRGB(d[0] / 255, d[1] / 255, d[2] / 255, THREE.SRGBColorSpace));
    }
  }
  return out;
}

export function createGeneratedAvatar(scene: THREE.Object3D, opts: GeneratedAvatarOptions = {}): GeneratedAvatar {
  const root = new THREE.Group();
  root.name = "avatar";
  const holder = new THREE.Group();
  holder.add(scene);
  root.add(holder);

  // Normalise: target height, centred on x/z, feet on the floor.
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3());
  const height = opts.height ?? 0.9;
  const s = height / Math.max(1e-6, size.y);
  holder.scale.setScalar(s);
  const c = box.getCenter(new THREE.Vector3());
  holder.position.set(-c.x * s, -box.min.y * s, -c.z * s);
  const bounds = { x0: (box.min.x - c.x) * s, x1: (box.max.x - c.x) * s, zFront: (box.max.z - c.z) * s };

  const u: DeformUniforms = {
    uRoot: { value: new THREE.Matrix4() },
    uRootInv: { value: new THREE.Matrix4() },
    uH: { value: height },
    uBend: { value: new THREE.Vector2() },
    uSquash: { value: 1 },
    uTwist: { value: 0 },
  };

  const meshes: THREE.Mesh[] = [];
  scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  root.updateMatrixWorld(true);
  for (const m of meshes) {
    m.castShadow = true;
    // Some generators export no normals; the outline push and lighting both need them.
    if (!m.geometry.getAttribute("normal")) m.geometry.computeVertexNormals();
    const mats = (Array.isArray(m.material) ? m.material : [m.material]).map((orig) => {
      const mat = orig.clone() as THREE.MeshStandardMaterial;
      // Generated PBR often comes out metallic or glossy; our look is soft and matte.
      if ("metalness" in mat) mat.metalness = 0;
      if ("roughness" in mat) mat.roughness = Math.max(0.65, mat.roughness ?? 1);
      patch(mat, u);
      return mat;
    });
    m.material = Array.isArray(m.material) ? mats : mats[0];
    if (opts.outline !== false) {
      const ink = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
      const worldScale = m.getWorldScale(new THREE.Vector3()).x || 1;
      patch(ink, u, (0.006 * height) / worldScale);
      const hull = m.clone() as THREE.Mesh;
      hull.material = ink;
      hull.castShadow = false;
      hull.name = `${m.name}_outline`;
      m.parent?.add(hull);
    }
  }

  const mixer = opts.animations?.length ? new THREE.AnimationMixer(scene) : null;
  const clip = (re: RegExp) => opts.animations?.find((a) => re.test(a.name));
  const idleAction = mixer && clip(/idle|breath|stand/i) ? mixer.clipAction(clip(/idle|breath|stand/i)!) : null;
  const walkAction = mixer && clip(/walk|run/i) ? mixer.clipAction(clip(/walk|run/i)!) : null;
  idleAction?.play();

  // Face decal.
  let decal: THREE.Mesh | null = null;
  let decalBaseY = 0;
  let decalMat: THREE.MeshStandardMaterial | null = null;
  const faceTex: Record<string, THREE.Texture> = {};
  let shownFace = "neutral";

  const state: MotionState = { t: 0, emotion: "neutral", gesture: null, dizzyUntil: -1, walking: false };
  let hops: number[] = [];
  let blinkIn = 2.5;
  let blinkT = -1;
  let speakLeft = 0;
  const pos = new THREE.Vector3();
  const lastPos = new THREE.Vector3();
  let havePos = false;

  const avatar: GeneratedAvatar = {
    kind: "animal",
    object: root,
    height,
    get face() {
      return shownFace;
    },
    get hasFaces() {
      return decal !== null;
    },

    setFaces(layout, sprites, sides) {
      if (!sprites.neutral) return false;
      const sil = layout.silhouette;
      const toModel = (uu: number, vv: number) =>
        new THREE.Vector2(
          bounds.x0 + ((uu - sil.u0) / (sil.u1 - sil.u0)) * (bounds.x1 - bounds.x0),
          height * (1 - (vv - sil.v0) / (sil.v1 - sil.v0)),
        );
      const a = toModel(layout.face.u0, layout.face.v1);
      const b = toModel(layout.face.u1, layout.face.v0);
      const centre = a.clone().add(b).multiplyScalar(0.5);
      // Find the front surface at the face centre.
      root.updateMatrixWorld(true);
      const ray = new THREE.Raycaster(
        root.localToWorld(new THREE.Vector3(centre.x, centre.y, bounds.zFront + height)),
        root.localToWorld(new THREE.Vector3(0, 0, -1)).sub(root.localToWorld(new THREE.Vector3())).normalize(),
      );
      const hit = ray.intersectObjects(meshes, false)[0];
      if (!hit) return false;
      const w = Math.abs(b.x - a.x);
      const h = Math.abs(b.y - a.y);
      const orient = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().extractRotation(root.matrixWorld));
      const geo = new DecalGeometry(hit.object as THREE.Mesh, hit.point, orient, new THREE.Vector3(w, h, Math.max(w, h)));
      // Colour match: sample the body's albedo just outside each side of the face box.
      if (sides) {
        const at = (x: number, y: number): RGB | null => {
          ray.set(root.localToWorld(new THREE.Vector3(x, y, bounds.zFront + height)), ray.ray.direction);
          const hit2 = ray.intersectObjects(meshes, false)[0];
          const c = hit2 && albedoAt(hit2);
          if (!c) return null;
          c.convertLinearToSRGB();
          return [c.r * 255, c.g * 255, c.b * 255];
        };
        const got = {
          left: at(a.x - w * 0.08, centre.y),
          right: at(b.x + w * 0.08, centre.y),
          top: at(centre.x, b.y + h * 0.08),
          bottom: at(centre.x, a.y - h * 0.08),
        };
        const found = Object.values(got).filter((c): c is RGB => c !== null);
        if (found.length) {
          const avg = [0, 1, 2].map((k) => found.reduce((sum, c) => sum + c[k], 0) / found.length) as RGB;
          const to: Sides = {
            left: got.left ?? avg, right: got.right ?? avg, top: got.top ?? avg, bottom: got.bottom ?? avg,
          };
          for (const name of Object.keys(sprites)) sprites[name] = tintField(sprites[name], sides, to);
        }
      }
      for (const [name, p] of Object.entries(sprites)) faceTex[name] = texture(p);
      decalMat = new THREE.MeshStandardMaterial({
        map: faceTex.neutral,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        roughness: 0.9,
        metalness: 0,
      });
      patch(decalMat, u);
      decal?.removeFromParent();
      decal = new THREE.Mesh(geo, decalMat);
      decal.name = "face_decal";
      // DecalGeometry is in world space: keep it attached without moving it.
      root.attach(decal);
      decalBaseY = decal.position.y;
      return true;
    },

    update(dt) {
      state.t += dt;
      root.getWorldPosition(pos);
      const speed = havePos ? pos.distanceTo(lastPos) / Math.max(dt, 1e-3) : 0;
      lastPos.copy(pos);
      havePos = true;
      state.walking = speed > 0.08;
      if (state.gesture) {
        state.gesture.t += dt;
        if (state.gesture.t > (GESTURE_SECONDS[state.gesture.name] ?? 1)) state.gesture = null;
      }
      if (mixer) {
        if (walkAction) {
          walkAction.enabled = true;
          walkAction.setEffectiveWeight(state.walking ? 1 : 0);
          if (state.walking && !walkAction.isRunning()) walkAction.play();
        }
        mixer.update(dt);
      }
      const p = poseAt(state);
      root.updateMatrixWorld(true);
      u.uRoot.value.copy(root.matrixWorld);
      u.uRootInv.value.copy(root.matrixWorld).invert();
      u.uBend.value.set(p.bendX, p.bendZ);
      u.uSquash.value = p.squash;
      u.uTwist.value = p.twist;
      holder.position.y = -box.min.y * s + p.lift;
      if (decal) decal.position.y = decalBaseY + p.lift;

      blinkIn -= dt;
      if (blinkIn <= 0 && blinkT < 0) blinkT = 0;
      if (blinkT >= 0 && (blinkT += dt) > 0.13) {
        blinkT = -1;
        blinkIn = 2 + Math.random() * 3.5;
      }
      speakLeft = Math.max(0, speakLeft - dt);
      const talk = speakLeft > 0 && Math.sin(state.t * 20) > 0;
      const want = spriteFor(state.emotion, state.gesture?.name, blinkT >= 0, talk, state.t < state.dizzyUntil);
      shownFace = faceTex[want] ? want : "neutral";
      if (decalMat && decalMat.map !== faceTex[shownFace]) {
        decalMat.map = faceTex[shownFace];
        decalMat.needsUpdate = true;
      }
    },
    setEmotion(emotion) {
      state.emotion = emotion;
    },
    playGesture(name): GesturePlayback {
      if (name === "dizzy") {
        state.dizzyUntil = state.t + 2.4;
        return "procedural";
      }
      if (!(name in GESTURE_SECONDS)) return "none";
      state.gesture = { name, t: 0 };
      if (name === "hop") {
        hops = [...hops.filter((h) => state.t - h < 2.5), state.t];
        if (hops.length >= 4) {
          hops = [];
          state.dizzyUntil = state.t + 2.4;
        }
      }
      return "procedural";
    },
    speak(seconds) {
      speakLeft = Math.min(6, seconds);
    },
    headTop(v) {
      return root.localToWorld(v.set(0, height * u.uSquash.value + 0.04, 0));
    },
    lookAt() {},
    dispose() {
      mixer?.stopAllAction();
      Object.values(faceTex).forEach((tx) => tx.dispose());
      root.traverse((o) => {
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

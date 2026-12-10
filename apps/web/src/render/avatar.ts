/**
 * Avatar loading behind one interface: a placeholder figure, or a VRM 1.0 / 0.x model
 * (three-vrm handles humanoid bones, expressions, spring bones; VRMA clips via
 * @pixiv/three-vrm-animation).
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  VRMLoaderPlugin,
  VRMUtils,
  type VRM,
  type VRMHumanBoneName,
} from "@pixiv/three-vrm";
import {
  VRMAnimationLoaderPlugin,
  VRMLookAtQuaternionProxy,
  createVRMAnimationClip,
  type VRMAnimation,
} from "@pixiv/three-vrm-animation";
import { fitObject } from "./models";

export type GesturePlayback = "clip" | "procedural" | "none";

export interface Avatar {
  kind: "placeholder" | "vrm";
  object: THREE.Object3D;
  update(dt: number): void;
  /** TLA semantic emotion (joy, sadness, …); unknown values fall back to neutral. */
  setEmotion(emotion: string): void;
  /** TLA gesture (wave, nod, …): a VRMA clip when the manifest has one, else procedural. */
  playGesture(gesture: string): GesturePlayback;
  lookAt(target: THREE.Object3D | null): void;
  dispose(): void;
}

/** TLA semantic emotion -> VRM 1.0 preset expression (spec v0.2 section 6). */
export const EMOTION_TO_VRM: Record<string, string> = {
  neutral: "neutral",
  joy: "happy",
  sadness: "sad",
  surprise: "surprised",
  curious: "tla_curious", // custom expression in our own models; sample models fall back
  calm: "relaxed",
};

export const EXPRESSION_FALLBACK: Record<string, string> = { tla_curious: "surprised" };

/** Pick the expression to show for an emotion given the names a model actually has. */
export function expressionFor(emotion: string, available: ReadonlySet<string>): string | null {
  let name = EMOTION_TO_VRM[emotion] ?? "neutral";
  if (!available.has(name)) name = EXPRESSION_FALLBACK[name] ?? "neutral";
  return available.has(name) ? name : null;
}

export function placeholderAvatar(color = 0xffb7c5): Avatar {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.25, 0.4, 8, 16),
    new THREE.MeshToonMaterial({ color }),
  );
  body.position.y = 0.45;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 24, 16), new THREE.MeshToonMaterial({ color: 0xffe0c8 }));
  head.position.y = 1.0;
  group.add(body, head);
  group.name = "avatar";
  let t = 0;
  return {
    kind: "placeholder",
    object: group,
    update(dt) {
      t += dt;
      head.position.y = 1.0 + Math.sin(t * 2) * 0.01; // breathing
    },
    setEmotion() {},
    playGesture: () => "none",
    lookAt() {},
    dispose() {
      body.geometry.dispose();
      head.geometry.dispose();
    },
  };
}

const BLINK_EVERY_S = [2.5, 6];

/**
 * Poses use normalized VRM bones, whose rest is a T-pose with world-aligned axes (model faces
 * +Z, its right arm along -X). Rotation about Z: positive lowers the right arm / raises the left.
 */
type Pose = Partial<Record<VRMHumanBoneName, [number, number, number]>>;

/** Relaxed standing pose: arms down along the body, elbows slightly bent. */
export const REST_POSE: Pose = {
  leftUpperArm: [0, 0, -1.25],
  rightUpperArm: [0, 0, 1.25],
  leftLowerArm: [0, -0.2, 0],
  rightLowerArm: [0, 0.2, 0],
};

export const GESTURE_SECONDS: Record<string, number> = {
  wave: 1.8,
  nod: 0.8,
  laugh: 0.9,
  shake_head: 1.0,
  think: 1.6,
};

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** Ease in over the first 0.25 s and out over the last 0.3 s of a gesture. */
const envelope = (k: number, total: number) => Math.min(smooth(k / 0.25), smooth((total - k) / 0.3));
const lerp = (a: number, b: number, w: number) => a + (b - a) * w;

/**
 * Procedural gesture offsets layered on the idle pose; `k` is seconds since the gesture began.
 * Clips from the manifest take precedence over these.
 */
export function gesturePose(name: string, k: number): Pose {
  const total = GESTURE_SECONDS[name];
  if (total === undefined || k < 0 || k > total) return {};
  const w = envelope(k, total);
  switch (name) {
    case "wave": {
      // Right arm lifted out to the side, forearm up, hand swinging side to side.
      const swing = Math.sin(k * Math.PI * 4) * 0.35;
      return {
        rightUpperArm: [0, 0, lerp(REST_POSE.rightUpperArm![2], -0.25, w)],
        rightLowerArm: [0, lerp(0.2, 0, w), lerp(0, -1.35 + swing, w)],
        head: [0, 0, 0.06 * w],
      };
    }
    case "nod":
    case "laugh":
      return { head: [Math.sin(k * Math.PI * 4) * 0.22 * w, 0, 0] };
    case "shake_head":
      return { head: [0, Math.sin(k * Math.PI * 5) * 0.32 * w, 0] };
    case "think":
      return { head: [0.05 * w, 0, 0.18 * w] };
  }
  return {};
}

export interface VrmAvatarOptions {
  height?: number;
  /** gesture name -> VRMA url (authored clips override the procedural gestures) */
  gestures?: Record<string, string>;
}

function vrmLoader(): GLTFLoader {
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));
  loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
  return loader;
}

export async function loadVrmAvatar(url: string, opts: VrmAvatarOptions = {}): Promise<Avatar> {
  const loader = vrmLoader();
  const gltf = await loader.loadAsync(url);
  const vrm = gltf.userData.vrm as VRM | undefined;
  if (!vrm) throw new Error(`${url} is not a VRM`);
  VRMUtils.removeUnnecessaryVertices(gltf.scene);
  VRMUtils.combineSkeletons(gltf.scene);

  const clips = new Map<string, VRMAnimation>();
  await Promise.all(
    Object.entries(opts.gestures ?? {}).map(async ([name, clipUrl]) => {
      try {
        const anim = await loader.loadAsync(clipUrl);
        const va = (anim.userData.vrmAnimations ?? [])[0] as VRMAnimation | undefined;
        if (va) clips.set(name, va);
      } catch (e) {
        console.warn(`gesture clip ${name} unavailable; using procedural`, e);
      }
    }),
  );
  return createVrmAvatar(vrm, { height: opts.height, clips });
}

/** Build the avatar behaviour around an already-parsed VRM (separate from loading for tests). */
export function createVrmAvatar(
  vrm: VRM,
  opts: { height?: number; clips?: Map<string, VRMAnimation> } = {},
): Avatar {
  VRMUtils.rotateVRM0(vrm); // VRM 0.x faces -Z; no-op for VRM 1.0
  vrm.scene.traverse((o) => {
    o.frustumCulled = false; // skinned meshes move outside their bind-pose bounds
  });
  if (vrm.lookAt) {
    // createVRMAnimationClip expects this proxy; creating it up front avoids a runtime warning.
    const proxy = new VRMLookAtQuaternionProxy(vrm.lookAt);
    proxy.name = "VRMLookAtQuaternionProxy";
    vrm.scene.add(proxy);
  }

  // Normalise size so any model fits the room scale, then wrap so the room can move/rotate it.
  if (opts.height) fitObject(vrm.scene, { height: opts.height });
  const root = new THREE.Group();
  root.name = "avatar";
  root.add(vrm.scene);

  const mixer = new THREE.AnimationMixer(vrm.scene);
  const actions = new Map<string, THREE.AnimationAction>();
  for (const [name, va] of opts.clips ?? []) {
    const action = mixer.clipAction(createVRMAnimationClip(va, vrm));
    action.setLoop(THREE.LoopOnce, 1);
    actions.set(name, action);
  }

  const bone = (name: VRMHumanBoneName) => vrm.humanoid?.getNormalizedBoneNode(name) ?? null;
  const em = vrm.expressionManager;
  const available = new Set(em ? Object.keys(em.expressionMap) : []);
  let current: string | null = null;
  let weight = 0;
  let target: string | null = null;
  let blinkIn = BLINK_EVERY_S[0];
  let blinkT = -1;
  let t = 0;
  let procedural: { name: string; t: number } | null = null;

  const applyPose = () => {
    const breath = Math.sin(t * 1.6);
    const pose: Pose = {
      ...REST_POSE,
      spine: [breath * 0.015, 0, 0],
      chest: [breath * 0.02, 0, 0],
      hips: [0, Math.sin(t * 0.4) * 0.03, 0],
      head: [0, 0, Math.sin(t * 0.5) * 0.02],
    };
    if (procedural) {
      for (const [b, [x, y, z]] of Object.entries(gesturePose(procedural.name, procedural.t))) {
        const name = b as VRMHumanBoneName;
        if (name === "head") {
          const [hx, hy, hz] = pose.head!;
          pose.head = [hx + x, hy + y, hz + z];
        } else pose[name] = [x, y, z];
      }
    }
    for (const [name, [x, y, z]] of Object.entries(pose)) bone(name as VRMHumanBoneName)?.rotation.set(x, y, z);
  };

  return {
    kind: "vrm",
    object: root,
    update(dt) {
      t += dt;
      if (procedural) {
        procedural.t += dt;
        if (procedural.t > (GESTURE_SECONDS[procedural.name] ?? 0)) procedural = null;
      }
      applyPose();
      if (em) {
        // Cross-fade expressions instead of snapping.
        if (current !== target) {
          weight = Math.max(0, weight - dt * 4);
          if (current) em.setValue(current, weight);
          if (weight === 0) current = target;
        } else if (current) {
          weight = Math.min(1, weight + dt * 4);
          em.setValue(current, weight);
        }
        // Blink, but softly while the face is in a strong expression.
        blinkIn -= dt;
        if (blinkIn <= 0 && blinkT < 0) blinkT = 0;
        if (blinkT >= 0) {
          blinkT += dt;
          const v = blinkT < 0.08 ? blinkT / 0.08 : Math.max(0, 1 - (blinkT - 0.08) / 0.1);
          if (available.has("blink")) em.setValue("blink", current ? v * 0.3 : v);
          if (blinkT > 0.18) {
            blinkT = -1;
            blinkIn = BLINK_EVERY_S[0] + Math.random() * (BLINK_EVERY_S[1] - BLINK_EVERY_S[0]);
          }
        }
      }
      mixer.update(dt); // authored clips override the pose on the bones they animate
      vrm.update(dt);
    },
    setEmotion(emotion) {
      const name = expressionFor(emotion, available);
      target = name === "neutral" ? null : name;
    },
    playGesture(gesture) {
      const action = actions.get(gesture);
      if (action) {
        action.reset().fadeIn(0.2).play();
        return "clip";
      }
      if (gesture in GESTURE_SECONDS) {
        procedural = { name: gesture, t: 0 };
        return "procedural";
      }
      return "none";
    },
    lookAt(obj) {
      if (vrm.lookAt) vrm.lookAt.target = obj ?? undefined;
    },
    dispose() {
      mixer.stopAllAction();
      VRMUtils.deepDispose(vrm.scene);
    },
  };
}

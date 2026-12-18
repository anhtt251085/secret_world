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
  kind: "placeholder" | "vrm" | "animal" | "animal2d" | "chibi2d";
  object: THREE.Object3D;
  update(dt: number): void;
  /** TLA semantic emotion (joy, sadness, …); unknown values fall back to neutral. */
  setEmotion(emotion: string): void;
  /** TLA gesture (wave, nod, …): a VRMA clip when the manifest has one, else procedural. */
  playGesture(gesture: string): GesturePlayback;
  /** Mouth movement while a line of speech is on screen. */
  speak(seconds: number): void;
  /** The conversation's energy (low, mid, high): livelier tones play motion quicker. Optional. */
  setTone?(energy: string): void;
  /** World position just above the head (speech bubble / effects anchor). */
  headTop(target: THREE.Vector3): THREE.Vector3;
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
    speak() {},
    headTop: (v) => group.localToWorld(v.set(0, 1.4, 0)),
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
  hop: 0.75,
  wave: 1.8,
  nod: 0.8,
  laugh: 0.9,
  shake_head: 1.0,
  think: 1.6,
  /** Casting a spell: a quick hand thrust (the game, see game/). */
  cast: 0.7,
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
    case "hop":
      // "Yay!": both arms up for a little jump (the jump itself is applied to the body root).
      return {
        leftUpperArm: [0, 0, lerp(REST_POSE.leftUpperArm![2], 0.5, w)],
        rightUpperArm: [0, 0, lerp(REST_POSE.rightUpperArm![2], -0.5, w)],
        leftLowerArm: [0, -0.2, lerp(0, 0.6, w)],
        rightLowerArm: [0, 0.2, lerp(0, -0.6, w)],
        head: [-0.1 * w, 0, 0],
      };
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

/**
 * Hop: anticipation squash, jump with stretch, landing squash. Returns [lift metres, scaleY];
 * X/Z scale compensates to keep volume, which is what reads as "bouncy".
 */
export function hopCurve(k: number): [number, number] {
  if (k < 0 || k > GESTURE_SECONDS.hop) return [0, 1];
  if (k < 0.12) return [0, 1 - 0.12 * Math.sin((k / 0.12) * Math.PI)];
  if (k < 0.52) {
    const a = (k - 0.12) / 0.4;
    return [0.22 * Math.sin(a * Math.PI), 1 + 0.07 * Math.sin(a * Math.PI)];
  }
  const b = (k - 0.52) / (GESTURE_SECONDS.hop - 0.52);
  return [0, 1 - 0.1 * Math.sin(b * Math.PI)];
}

/** Optional styling on top of a VRM (proportions, idle liveliness). Defaults keep the model as authored. */
export interface AvatarStyle {
  /** Head (and hair) scale for chibi proportions; 1 = as authored. */
  headScale?: number;
  /** Resting smile weight (0..1) when no other emotion is showing. */
  smile?: number;
  /** Uniform scale of each leg chain (shorter legs, smaller feet); 1 = as authored. */
  legScale?: number;
  /** Uniform scale of each arm chain (shorter arms, smaller hands); 1 = as authored. */
  armScale?: number;
  /** Idle liveliness multiplier (bob, sway, head tilts). */
  bounce?: number;
}
export const DEFAULT_STYLE: Required<AvatarStyle> = {
  headScale: 1,
  legScale: 1,
  armScale: 1,
  smile: 0,
  bounce: 1,
};

export interface VrmAvatarOptions {
  style?: AvatarStyle;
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
  return createVrmAvatar(vrm, { height: opts.height, style: opts.style, clips });
}

/** Build the avatar behaviour around an already-parsed VRM (separate from loading for tests). */
export function createVrmAvatar(
  vrm: VRM,
  opts: { height?: number; style?: AvatarStyle; clips?: Map<string, VRMAnimation> } = {},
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

  const style = { ...DEFAULT_STYLE, ...opts.style };
  // Optional proportions: scale raw bones, so face, hair and their spring bones follow.
  // (Normalized bones only drive rotations, so this scale is never overwritten.)
  const proportions: [VRMHumanBoneName, number][] = [
    ["head", style.headScale],
    ["leftUpperLeg", style.legScale],
    ["rightUpperLeg", style.legScale],
    ["leftUpperArm", style.armScale],
    ["rightUpperArm", style.armScale],
  ];
  for (const [name, k] of proportions) {
    if (k !== 1) vrm.humanoid?.getRawBoneNode(name)?.scale.multiplyScalar(k);
  }

  // Normalise size so any model fits the room scale (big head included).
  if (opts.height) fitObject(vrm.scene, { height: opts.height });
  // root: placed/turned by the room. body: hop, squash & stretch, idle bob. vrm.scene: the model.
  const root = new THREE.Group();
  root.name = "avatar";
  const body = new THREE.Group();
  body.add(vrm.scene);
  root.add(body);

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
  let speakLeft = 0;
  const mouth = ["aa", "oh", "ih"].filter((m) => available.has(m));
  const bounce = style.bounce;

  const applyPose = () => {
    const breath = Math.sin(t * 1.6);
    // A cute head tilt for ~1.2 s every 6 s, alternating sides.
    const cycle = t % 6;
    const tilt = cycle < 1.2 ? Math.sin((cycle / 1.2) * Math.PI) * 0.14 * (Math.floor(t / 6) % 2 ? 1 : -1) : 0;
    const pose: Pose = {
      ...REST_POSE,
      // Hands a little in front of the body, elbows bent: a shy, tucked-in stance.
      leftUpperArm: [0.25, 0, REST_POSE.leftUpperArm![2]],
      rightUpperArm: [0.25, 0, REST_POSE.rightUpperArm![2]],
      leftLowerArm: [0, -0.55, 0],
      rightLowerArm: [0, 0.55, 0],
      spine: [breath * 0.015, 0, 0],
      chest: [breath * 0.02, 0, Math.sin(t * 1.2) * 0.02 * bounce],
      hips: [0, Math.sin(t * 0.4) * 0.03, 0],
      head: [0, 0, Math.sin(t * 0.5) * 0.02 + tilt * bounce],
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
      // Body root: idle bob plus the hop's lift and squash & stretch.
      const [lift, sy] = procedural?.name === "hop" ? hopCurve(procedural.t) : [0, 1];
      body.position.y = lift + Math.abs(Math.sin(t * 2.4)) * 0.012 * bounce;
      body.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
      speakLeft = Math.max(0, speakLeft - dt);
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
        // Resting smile whenever no other emotion is showing.
        if (available.has("happy") && current !== "happy") {
          em.setValue("happy", current ? 0 : style.smile * (1 - weight));
        }
        // Simple lip flap while a line is on screen.
        mouth.forEach((m, i) => {
          const open = speakLeft > 0 ? Math.max(0, Math.sin(t * 13 + i * 2.1)) * 0.55 : 0;
          em.setValue(m, i === Math.floor(t * 4) % mouth.length ? open : 0);
        });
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
    speak(seconds) {
      speakLeft = Math.min(6, seconds);
    },
    headTop(v) {
      const head = vrm.humanoid?.getRawBoneNode("head");
      if (!head) return root.localToWorld(v.set(0, opts.height ?? 1.4, 0));
      head.getWorldPosition(v);
      v.y += (0.19 * style.headScale * (opts.height ?? 1.25)) / 1.25; // head bone sits at the jaw line
      return v;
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

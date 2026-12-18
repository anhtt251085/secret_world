/**
 * v2.0: the chibi anime kid in the room, as a cut-out puppet (like avatar2d.ts, with more bones).
 *
 * Every bone of the chibi drawing (back hair, locks, tail, legs, body, arms, head, face, ears, bangs, ahoge,
 * emote) is painted into a texture on its own camera-facing card and turns around its joint. Hair locks,
 * ears, the ahoge and the tail follow on damped springs, so they lag, swing and settle (anime follow-through).
 * Motion is anime-styled: squash and stretch, an anticipation crouch before hops, a bouncy walk. Faces are
 * separate textures per expression × blink/talk, painted when first needed; emotes (sparkle, heart, !, ?,
 * note, sweat, swirl, zzz) pop above the head. Dialogue gestures and idle routines beyond the classic ones
 * (dance, cheer, bow, twirl, shy, clap, stretch, glance) come from the shared motion library (chibiMotion.ts).
 * It implements the same Avatar interface as the other characters.
 */
import * as THREE from "three";
import { type Avatar, type GesturePlayback, GESTURE_SECONDS } from "./avatar";
import {
  type ChibiBone,
  type ChibiLook,
  chibiBoneSvg,
  chibiJoints,
  chibiPieces,
  type Emote,
  EXPRESSIONS,
  type Expression,
  GROUND,
  HEAD_GROUP,
  headPoint,
  Spring,
  WEARABLES_CHIBI,
} from "./chibi2d";
import { type ClipName, CLIPS, GESTURE_CLIPS, hopCurve, IDLE_CLIPS, restPose } from "./chibiMotion";

export { hopCurve };

const TEX_W = 512;
const TEX_H = 640;
const DIZZY_TAPS = 4;
const DIZZY_WINDOW_S = 2.5;
const DIZZY_SECONDS = 2.4;
const EMOTION_SECONDS = 2.6;
const GESTURES = new Set<string>(["wave", "hop", "nod", "laugh", "shake_head", "think", "dizzy", "cast", ...GESTURE_CLIPS]);
const isClip = (name: string): name is ClipName => name in CLIPS;
const DEG = Math.PI / 180;
const EMOTION_EMOTE: Record<string, Emote> = { joy: "sparkle", surprise: "exclaim", sadness: "sweat", curious: "question", calm: "note" };
const GESTURE_FACE: Record<string, [Expression, Emote | null]> = {
  wave: ["joy", "sparkle"],
  hop: ["joy", "heart"],
  laugh: ["joy", "note"],
  think: ["curious", "question"],
  shake_head: ["sadness", "sweat"],
  nod: ["calm", null],
  cast: ["joy", null],
};

/** Cute poses and little routines the character plays now and then while standing still. */
export type IdlePose = "wink" | "kick" | "offer" | (typeof IDLE_CLIPS)[number];
export const IDLE_POSES: IdlePose[] = ["wink", "kick", "offer", ...IDLE_CLIPS];
const POSE_SECONDS = 1.9;
/** Gesture and pose tempo for the reply tone's energy (see modules/dialogue/tone.py on the server). */
export const TONE_TEMPO: Record<string, number> = { low: 0.8, mid: 1, high: 1.25 };
/** In a calm conversation the character only strikes the quieter idle poses. */
const CALM_POSES: IdlePose[] = ["wink", "stretch", "glance", "shy"];
const poseSeconds = (name: IdlePose) => (isClip(name) && name !== "kick" && name !== "offer" ? CLIPS[name].seconds : POSE_SECONDS);

export interface ChibiAvatar extends Avatar {
  readonly outfit: string[];
  /** Motion tempo set by the conversation's tone (1 = normal). */
  readonly tempo: number;
  setOutfit(skus: readonly string[]): void;
  readonly faceState: {
    dizzy: boolean;
    expression: Expression;
    emote: Emote | null;
    blink: boolean;
    talk: boolean;
    wink: boolean;
    /** Lively idle pose being played, if any. */
    pose: IdlePose | null;
    /** Which leg kicks up on hops (and in the kick pose). */
    kick: "legL" | "legR" | null;
    /** The hand held out (greeting, talking, the offer pose). */
    handOut: boolean;
    /** Where the eyes glance: -1 left, 0 ahead, 1 right (on screen). */
    look: number;
    /** The motion clip playing (a gesture or an idle routine), if any. */
    clip: ClipName | null;
  };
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
    img.onerror = () => reject(new Error("chibi layer failed to paint"));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const envelope = (k: number, total: number) => Math.min(smooth(k / 0.2), smooth((total - k) / 0.3));

export function createChibiAvatar(look: ChibiLook, opts: { height?: number } = {}): ChibiAvatar {
  const height = opts.height ?? 0.95;
  const J = chibiJoints(look);
  const k = height / (GROUND - J.headTop); // world metres per drawing unit
  const at = (x: number, y: number) => new THREE.Vector2((x - 200) * k, (GROUND - y) * k);
  // Head-local points (ears, ahoge, locks) in drawing space, after the head's own shape transform.
  const headPt = (p: readonly number[]) => headPoint(look, p);

  const root = new THREE.Group();
  root.name = "avatar";
  const card = new THREE.Group(); // faces the camera (never mirrored)
  card.name = "cardChibi";
  root.add(card);
  const lift = new THREE.Group(); // hops and the walking bounce
  card.add(lift);
  const squash = new THREE.Group(); // squash and stretch around the feet
  squash.name = "squash";
  lift.add(squash);
  const neck = new THREE.Group(); // the head group turns around the neck
  neck.name = "neck";
  const neckAt = at(J.neck[0], J.neck[1]);
  neck.position.set(neckAt.x, neckAt.y, 0);
  squash.add(neck);

  const geo = new THREE.PlaneGeometry(400 * k, 500 * k);
  const centre = at(200, 210);
  const joint: Record<ChibiBone, readonly number[]> = {
    hairBack: J.neck,
    head: J.neck,
    face: J.neck,
    hairFront: J.neck,
    lockL: headPt(J.lockL),
    lockR: headPt(J.lockR),
    earL: headPt(J.earL),
    earR: headPt(J.earR),
    ahoge: headPt(J.ahoge),
    tail: J.tail,
    cape: J.cape,
    wingL: J.wingL,
    wingR: J.wingR,
    legL: J.hipL,
    legR: J.hipR,
    body: [200, GROUND],
    armL: J.shoulderL,
    armR: J.shoulderR,
    emote: J.emote,
  };
  // Cards in the drawing's back-to-front order. It depends on the look (hanging ears go over the bangs) and on
  // the outfit (ears come in front of a hat or a hood), so restack() re-sorts the cards when the outfit changes.
  const stacking = (skus: readonly string[]) => {
    const o: ChibiBone[] = [];
    for (const p of chibiPieces(look, "o", skus).pieces) if (!o.includes(p.bone)) o.push(p.bone);
    return o;
  };
  // A card for every bone the look can show: bare-headed (ahoge), caped (the cape) and winged.
  const order: ChibiBone[] = stacking([]);
  for (const b of stacking(["cape_hooded", "wings_bat"])) if (!order.includes(b)) order.splice(order.indexOf("tail") + 1 || 1, 0, b);
  order.push("emote");
  type Card = { pivot: THREE.Group; mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; order: number; z: number };
  const piece = {} as Partial<Record<ChibiBone, Card>>;
  order.forEach((b, i) => {
    const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });
    mat.visible = false; // until painted
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `layer_${b}`;
    const p = at(joint[b][0], joint[b][1]);
    const pivot = new THREE.Group();
    pivot.name = b;
    const inHead = HEAD_GROUP.has(b) || b === "hairBack" || b === "lockL" || b === "lockR";
    const parent = inHead ? neck : b === "emote" ? lift : squash;
    const base = inHead ? neckAt : new THREE.Vector2();
    pivot.position.set(p.x - base.x, p.y - base.y, i * 0.003);
    mesh.position.set(centre.x - p.x, centre.y - p.y, 0);
    mesh.renderOrder = 20 + i;
    pivot.add(mesh);
    parent.add(pivot);
    piece[b] = { pivot, mesh, mat, order: 20 + i, z: i * 0.003 };
  });
  const P = (b: ChibiBone) => piece[b];
  const restack = (skus: readonly string[]) => {
    const now = stacking(skus).filter((b) => piece[b]);
    const rest = order.filter((b) => !now.includes(b));
    [...now, ...rest].forEach((b, i) => {
      const c = piece[b]!;
      c.order = 20 + i;
      c.z = i * 0.003;
      c.mesh.renderOrder = c.order;
      c.pivot.position.z = c.z;
    });
  };
  restack([]);

  let outfit: string[] = [];
  let owned: THREE.Texture[] = [];
  const faces = new Map<string, Promise<THREE.Texture>>();
  const emotes = new Map<string, Promise<THREE.Texture>>();
  let build = 0;
  let disposed = false;
  let shownFace = "";
  let wantFace = "neutral|0|0|0|0";
  let shownEmote: Emote | null = null;

  const faceKey = (e: Expression, blink: boolean, talk: boolean, wink: boolean, look: number) =>
    `${e}|${blink ? 1 : 0}|${talk ? 1 : 0}|${wink ? 1 : 0}|${Math.sign(Math.round(look))}`;
  const faceTex = (key: string) => {
    let tex = faces.get(key);
    if (!tex) {
      const [e, b, tk, w, lk] = key.split("|");
      tex = paint(chibiBoneSvg(look, ["face"], outfit, { expression: e as Expression, blink: b === "1", talk: tk === "1", wink: w === "1", look: Number(lk) }));
      faces.set(key, tex);
      tex.then((x) => owned.push(x)).catch(() => faces.delete(key));
    }
    return tex;
  };
  const showFace = (key: string) => {
    wantFace = key;
    const f = P("face");
    if (!f || (key === shownFace && f.mat.map)) return;
    faceTex(key)
      .then((tex) => {
        if (disposed || wantFace !== key) return;
        shownFace = key;
        f.mat.map = tex;
        f.mat.visible = true;
        f.mat.needsUpdate = true;
      })
      .catch((e) => console.warn(e));
  };
  const showEmote = (emote: Emote | null) => {
    const c = P("emote")!;
    if (emote === shownEmote) return;
    shownEmote = emote;
    if (!emote) {
      c.mat.visible = false;
      return;
    }
    let tex = emotes.get(emote);
    if (!tex) {
      tex = paint(chibiBoneSvg(look, ["emote"], [], {}, emote));
      emotes.set(emote, tex);
      tex.then((x) => owned.push(x)).catch(() => emotes.delete(emote));
    }
    tex
      .then((x) => {
        if (disposed || shownEmote !== emote) return;
        c.mat.map = x;
        c.mat.visible = true;
        c.mat.needsUpdate = true;
      })
      .catch((e) => console.warn(e));
  };

  const repaint = async () => {
    const mine = ++build;
    const bones = order.filter((b) => b !== "face" && b !== "emote");
    const fresh = await Promise.all(bones.map((b) => paint(chibiBoneSvg(look, [b], outfit))));
    if (mine !== build || disposed) {
      fresh.forEach((t) => t.dispose());
      return;
    }
    owned.forEach((t) => t.dispose());
    owned = [...fresh];
    faces.clear();
    emotes.clear();
    shownEmote = null;
    P("emote")!.mat.visible = false;
    bones.forEach((b, i) => {
      const c = P(b)!;
      c.mat.map = fresh[i];
      c.mat.visible = true;
      c.mat.needsUpdate = true;
    });
    shownFace = "";
    // The common faces first; other expressions paint when first shown.
    await Promise.all(["neutral|0|0|0|0", "neutral|1|0|0|0", "neutral|0|1|0|0"].map(faceTex));
    showFace(wantFace);
  };
  const ready = repaint().catch((e) => console.warn(e));

  let t = 0;
  let camera: THREE.Object3D | null = null;
  let gesture: { name: string; t: number } | null = null;
  let emotion: { expression: Expression; emote: Emote | null; until: number } | null = null;
  let talkUntil = 0;
  let dizzyUntil = 0;
  let hops: number[] = [];
  let nextBlink = 2;
  // Where she is heading on screen: -1 left .. 1 right, eased. The drawing is never mirrored (that reads as a
  // card flipping over); eyes, head, lean and trailing hair and tail show the direction instead.
  let facing = 0;
  let lastSide = 0;
  let walkPhase = 0;
  let havePos = false;
  let lastLift = 0;
  let earTwitch = -10;
  let nextTwitch = 3;
  const pos = new THREE.Vector3();
  const lastPos = new THREE.Vector3();
  const cam = new THREE.Vector3();
  const state: ChibiAvatar["faceState"] = {
    dizzy: false,
    expression: "neutral",
    emote: null,
    blink: false,
    talk: false,
    wink: false,
    pose: null,
    kick: null,
    handOut: false,
    look: 0,
    clip: null,
  };
  let pose: { name: IdlePose; t: number } | null = null;
  let tempo = 1; // how lively the conversation is: motion plays quicker, idle poses come more often
  let nextPose = 6 + Math.random() * 4;
  let hopCount = 0;
  let lastPose: IdlePose | null = null;
  let nextGlance = 4 + Math.random() * 4;
  let turnHop = -10;
  const springs = {
    earL: new Spring(130, 8),
    earR: new Spring(130, 8),
    lock: new Spring(45, 4.5),
    ahoge: new Spring(160, 5),
    tail: new Spring(40, 4),
  };

  const avatar: ChibiAvatar = {
    kind: "chibi2d",
    object: root,
    ready: ready as Promise<void>,
    get outfit() {
      return [...outfit];
    },
    get faceState() {
      return state;
    },
    setOutfit(skus) {
      const next = skus.filter((s) => WEARABLES_CHIBI.includes(s)).sort();
      if (next.join() === outfit.join()) return;
      outfit = next;
      restack(outfit);
      repaint().catch((e) => console.warn(e));
    },
    setEmotion(e) {
      const expression = (EXPRESSIONS as string[]).includes(e) ? (e as Expression) : "neutral";
      emotion = expression === "neutral" ? null : { expression, emote: EMOTION_EMOTE[e] ?? null, until: t + EMOTION_SECONDS };
      if (expression === "surprise" && !gesture) gesture = { name: "startle", t: 0 };
    },
    get tempo() {
      return tempo;
    },
    setTone(energy) {
      tempo = TONE_TEMPO[energy] ?? 1;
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
      if (name === "hop") hopCount++;
      gesture = { name, t: 0 };
      pose = null;
      return "procedural";
    },
    speak(seconds) {
      talkUntil = t + seconds;
    },
    headTop(target) {
      return root.localToWorld(target.set(0, height + 0.12 + lift.position.y, 0));
    },
    lookAt(target) {
      camera = target;
    },
    update(dt) {
      t += dt;
      const total = gesture
        ? gesture.name === "startle"
          ? 0.6
          : isClip(gesture.name) && GESTURE_CLIPS.includes(gesture.name)
            ? CLIPS[gesture.name].seconds
            : (GESTURE_SECONDS[gesture.name] ?? 1)
        : 0;
      if (gesture) {
        gesture.t += dt * tempo;
        if (gesture.t > total) gesture = null;
      }
      if (emotion && t > emotion.until) emotion = null;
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
        const target = walking ? Math.max(-1, Math.min(1, side * 1.6)) : 0;
        facing += (target - facing) * Math.min(1, dt * (walking ? 7 : 3));
        // Changing direction gets a little hop (no flip).
        const sideNow = target > 0.4 ? 1 : target < -0.4 ? -1 : 0;
        if (sideNow && lastSide && sideNow !== lastSide) turnHop = t;
        if (sideNow) lastSide = sideNow;
      }
      card.scale.x = 1;

      // Rest pose: breathing, a head bob; walking: a bouncy step with swinging arms and legs.
      const s = Math.sin(t * 2.2);
      walkPhase += dt * (walking ? 12 : 0);
      const stride = walking ? Math.sin(walkPhase) : 0;
      const step = walking ? Math.abs(Math.sin(walkPhase)) : 0;
      let sx = 1 + s * 0.01;
      let sy = 1 - s * 0.012;
      let up = 0;
      let headTilt = Math.sin(t * 1.1) * 0.035;
      let headDrop = 0;
      // A happy walk swings the arms wider and skips higher.
      const happy = emotion?.expression === "joy";
      const swing = happy ? 0.7 : 0.5;
      let armL = s * 0.05 + stride * swing - (walking ? 0.12 : 0);
      let armR = -s * 0.05 + stride * swing + (walking ? 0.12 : 0);
      let legL = stride * 0.32;
      let legR = -stride * 0.32;
      if (walking) {
        up = step * (happy ? 0.075 : 0.045);
        sy *= 1 - (1 - step) * 0.06; // squash at each footfall
        sx *= 1 + (1 - step) * 0.04;
        headTilt += Math.sin(walkPhase) * 0.05;
      }
      // Turning around hops a little; standing, the weight shifts slowly from foot to foot.
      const th = t - turnHop;
      if (th < 0.28) up += Math.sin((th / 0.28) * Math.PI) * 0.035;
      lift.rotation.z = (walking ? Math.sin(walkPhase) * 0.045 : Math.sin(t * 0.6) * 0.012) - facing * 0.07; // lean into the walk

      // Now and then, standing still, strike a cute pose (wink, leg kick, hand held out).
      const idle = !walking && !gesture && !emotion && !state.dizzy && t >= talkUntil;
      if (pose) {
        pose.t += dt * tempo;
        if (pose.t > poseSeconds(pose.name) || !idle) pose = null;
      } else if (idle && t > nextPose) {
        // Never the same pose twice in a row.
        const options = (tempo < 1 ? CALM_POSES : IDLE_POSES).filter((x) => x !== lastPose);
        lastPose = options[Math.floor(Math.random() * options.length)];
        pose = { name: lastPose, t: 0 };
      }
      if (!idle || pose) nextPose = Math.max(nextPose, t + (7 + Math.random() * 6) / tempo ** 2);
      let wink = false;
      let kick: "legL" | "legR" | null = null;
      let handOut = false;
      const kickLeg = (b: "legL" | "legR", amount: number) => {
        // Kick outward and up from the hip; the other leg takes the weight.
        if (b === "legL") legL = -amount;
        else legR = amount;
        kick = b;
      };

      // Gestures.
      let gestureFace: [Expression, Emote | null] | null = null;
      const front = (b: "armL" | "armR", on: boolean) => {
        const c = P(b)!;
        c.mesh.renderOrder = on ? 80 : c.order;
        c.pivot.position.z = on ? 0.06 : c.z;
      };
      front("armL", false);
      front("armR", false);
      if (gesture) {
        const g = gesture.t;
        const e = envelope(g, total);
        gestureFace = GESTURE_FACE[gesture.name] ?? null;
        switch (gesture.name) {
          case "wave":
            // Wave with one hand, hold the other out, and wink.
            armR = e * (1.6 + Math.sin(g * 14) * 0.32);
            armL = -1.25 * e;
            handOut = true;
            headTilt = 0.12 * e;
            wink = g > 0.2;
            front("armR", true);
            break;
          case "hop":
          case "startle": {
            const h = hopCurve(g / total);
            up = h.lift * (gesture.name === "hop" ? 0.2 : 0.1);
            sx *= h.sx;
            sy *= h.sy;
            armL = -0.9 * e;
            armR = 0.9 * e;
            legL = -0.25 * h.lift;
            legR = 0.25 * h.lift;
            if (gesture.name === "startle") gestureFace = ["surprise", "exclaim"];
            // A happy hop kicks one leg up (alternating legs), like a little skip.
            else kickLeg(hopCount % 2 ? "legR" : "legL", 0.8 * Math.min(1, h.lift * 1.6));
            break;
          }
          case "nod":
            headDrop = Math.abs(Math.sin((g / total) * Math.PI * 2)) * 0.03 * e;
            headTilt = 0;
            break;
          case "shake_head":
            headTilt = Math.sin(g * 18) * 0.14 * e;
            break;
          case "laugh":
            headTilt = Math.sin(g * 22) * 0.06 * e - 0.08 * e;
            up = Math.abs(Math.sin(g * 16)) * 0.025 * e;
            sy *= 1 - Math.abs(Math.sin(g * 16)) * 0.03 * e;
            break;
          case "cast": {
            // A spell: wind up (hand back, small crouch), then thrust the hand up and out with a hop.
            const k = g / total;
            const thrust = k < 0.25 ? -0.4 * smooth(k / 0.25) : smooth((k - 0.25) / 0.15);
            armR = (0.3 + 1.6 * Math.max(0, thrust)) * e;
            armL = -0.5 * e;
            handOut = true;
            up = Math.max(0, Math.sin(Math.min(1, Math.max(0, (k - 0.25) / 0.5)) * Math.PI)) * 0.05;
            sy *= k < 0.25 ? 1 - 0.06 * smooth(k / 0.25) : 1 + 0.04 * e;
            headTilt = -0.08 * e;
            wink = k > 0.3;
            front("armR", true);
            break;
          }
          case "think":
            armL = -2.4 * e; // hand to the chin
            headTilt = -0.16 * e;
            front("armL", true);
            break;
        }
      }
      if (pose) {
        const e = envelope(pose.t, POSE_SECONDS);
        if (pose.name === "wink") {
          wink = pose.t > 0.25 && pose.t < POSE_SECONDS - 0.25;
          headTilt = 0.16 * e;
          armR = 1.55 * e; // a hand raised beside the face
          front("armR", true);
          gestureFace = ["neutral", "sparkle"];
        } else if (pose.name === "kick") {
          kickLeg("legR", 0.75 * e);
          headTilt = -0.12 * e;
          armL = -0.7 * e;
          armR = 0.5 * e;
          lift.rotation.z = -0.05 * e;
          gestureFace = ["joy", "heart"];
        } else if (pose.name === "offer") {
          armL = -1.3 * e; // hand held out, palm up
          handOut = true;
          headTilt = 0.1 * e;
          wink = pose.t > 0.5 && pose.t < 1.1;
          gestureFace = ["neutral", "note"];
        }
      }
      // Motion clips (the new gestures and idle routines): the shared library poses the puppet.
      const run = gesture && isClip(gesture.name) && GESTURE_CLIPS.includes(gesture.name) ? { name: gesture.name, t: gesture.t } : pose && isClip(pose.name) && pose.name !== "kick" && pose.name !== "offer" ? { name: pose.name, t: pose.t } : null;
      let turn = 1;
      let look = 0;
      let blinkCue: boolean | undefined;
      if (run) {
        const p = restPose();
        const cue = CLIPS[run.name].sample(run.t, p);
        up += p.lift * k * 1.4;
        sx *= p.sx;
        sy *= p.sy;
        lift.rotation.z = -p.lean * DEG;
        turn = Math.abs(p.turn) < 0.04 ? 0.04 * (p.turn < 0 ? -1 : 1) : p.turn;
        headTilt = -p.head * DEG;
        headDrop = p.headDrop * k;
        armL = -(p.armL - 10) * DEG;
        armR = -(p.armR + 10) * DEG;
        legL = -p.legL * DEG;
        legR = -p.legR * DEG;
        for (const b of p.front) front(b, true);
        if (p.armL > 70) front("armL", true); // a raised arm comes over the hair
        gestureFace = [cue.expression ?? "neutral", cue.emote ?? null];
        wink = !!cue.wink;
        look = cue.look ?? 0;
        blinkCue = cue.blink;
      } else if (Math.abs(facing) > 0.3) {
        look = facing > 0 ? 1 : -1; // eyes look where she is going
      } else if (idle && !pose) {
        // Now and then the eyes glance to one side.
        if (t > nextGlance + 1.2) nextGlance = t + 4 + Math.random() * 5;
        if (t > nextGlance) look = Math.floor(nextGlance) % 2 ? 1 : -1;
      }
      // Talking with a hand held out, like explaining something.
      if (t < talkUntil && !gesture && !pose) {
        armL = -1.0 + Math.sin(t * 3) * 0.08;
        handOut = true;
      }
      if (state.dizzy) {
        headTilt = Math.sin(t * 9) * 0.16;
        lift.rotation.z = Math.sin(t * 4.5) * 0.06;
      }

      lift.position.y = up;
      squash.scale.set(sx * turn, sy, 1);
      neck.rotation.z = headTilt - facing * 0.05;
      neck.position.y = neckAt.y - headDrop;
      // A three-quarter turn of the head: it leads a little toward the walk and narrows slightly.
      neck.position.x = neckAt.x + facing * 7 * k;
      neck.scale.x = 1 - 0.05 * Math.abs(facing);
      P("armL")!.pivot.rotation.z = armL;
      P("armR")!.pivot.rotation.z = armR;
      P("legL")!.pivot.rotation.z = legL;
      P("legR")!.pivot.rotation.z = legR;

      // Followers on springs: they lag behind the head and the body's up-and-down motion.
      const vy = (up - lastLift) / Math.max(dt, 1e-3);
      lastLift = up;
      if (t > nextTwitch) {
        earTwitch = t;
        nextTwitch = t + 3 + Math.random() * 6;
      }
      const tw = t - earTwitch < 0.22 ? Math.sin(((t - earTwitch) / 0.22) * Math.PI) * 0.3 : 0;
      const flap = THREE.MathUtils.clamp(vy * 0.35, -0.5, 0.5) + (sy - 1) * 2;
      const rot = (b: ChibiBone, v: number) => {
        const c = P(b);
        if (c) c.pivot.rotation.z = v;
      };
      rot("earL", springs.earL.step(-headTilt * 0.5 + flap + tw, dt));
      rot("earR", springs.earR.step(-headTilt * 0.5 - flap, dt));
      const sway = springs.lock.step(-headTilt * 1.4 - lift.rotation.z * 1.5 + flap * 0.4 + Math.sin(t * 1.3) * 0.02 - facing * 0.12, dt);
      rot("lockL", sway);
      rot("lockR", sway);
      // The cape swings with the hair and flares out when the body bounces or walks.
      const capeCard = P("cape");
      if (capeCard) {
        capeCard.pivot.rotation.z = sway * 0.3;
        capeCard.pivot.scale.x = 1 + Math.abs(flap) * 0.18 + (walking ? 0.05 + Math.sin(t * 7) * 0.02 : 0);
      }
      // Bat wings flutter gently, and fast in the air.
      const airborne = up > 0.012;
      const wing = Math.sin(t * (airborne ? 22 : 6)) * (airborne ? 0.3 : 0.12) + flap * 0.25;
      rot("wingL", -wing);
      rot("wingR", wing);
      rot("ahoge", springs.ahoge.step(-headTilt * 2 - flap * 1.4, dt));
      const happyTail = (gestureFace?.[0] ?? emotion?.expression) === "joy";
      rot("tail", springs.tail.step(Math.sin(t * (walking || happyTail ? 7 : 1.7)) * (walking || happyTail ? 0.3 : 0.15) - facing * 0.3, dt)); // trails behind

      // Face and emote: dizzy > gesture > emotion > neutral; blink now and then; open-close while talking.
      const [expr, emote]: [Expression, Emote | null] = state.dizzy
        ? ["dizzy", "swirl"]
        : (gestureFace ?? (emotion ? [emotion.expression, emotion.emote] : ["neutral", null]));
      const blink = blinkCue ?? (t > nextBlink && t < nextBlink + 0.13);
      if (t > nextBlink + 0.13) nextBlink = t + 2.2 + Math.random() * 3.3;
      const talking = t < talkUntil && Math.floor(t * 8) % 2 === 0;
      state.expression = expr;
      state.emote = emote;
      state.blink = blink;
      state.talk = talking;
      state.wink = wink && !state.dizzy;
      state.pose = pose?.name ?? null;
      state.kick = kick;
      state.handOut = handOut;
      state.look = look;
      state.clip = run?.name ?? null;
      showFace(
        faceKey(expr, blink && (expr === "neutral" || expr === "surprise" || expr === "curious" || expr === "sadness" || expr === "shy"), talking, state.wink, look),
      );
      showEmote(emote);
      const em = P("emote")!.pivot;
      em.position.y = at(J.emote[0], J.emote[1]).y + Math.sin(t * 5) * 0.012;
      em.scale.setScalar(emote ? 1 + Math.max(0, 0.3 - (gesture?.t ?? 1)) : 1);
    },
    dispose() {
      disposed = true;
      owned.forEach((tex) => tex.dispose());
      for (const b of order) P(b)!.mat.dispose();
      geo.dispose();
    },
  };
  return avatar;
}

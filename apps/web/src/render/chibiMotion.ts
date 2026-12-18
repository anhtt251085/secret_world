/**
 * v2.0: the chibi's motion library, shared by the look picker's live preview (SVG) and the room puppet (cards).
 *
 * A clip poses the puppet at a time t (seconds since it started) and says what the face does. Poses use the
 * preview's units, so a clip reads like the drawing:
 *  - angles in degrees, clockwise on screen (SVG); the room puppet converts them for three.js.
 *  - arms are absolute angles with the rest pose at armL = 10, armR = -10; raising an arm out and up is
 *    armL > 10 and armR < -10, bringing a hand in front of the body is armL < 10 and armR > -10.
 *  - legs kick out with legL > 0 and legR < 0.
 *  - lift and headDrop are drawing units (the character is about 370 units tall); lift goes up.
 *  - turn scales the body horizontally: 1 faces the viewer, it passes 0 and -1 in a spin.
 *
 * Every clip eases in and out, so it starts and ends at the rest pose (the stage and the room blend
 * nothing): an anime "pose and settle" with anticipation, squash and stretch, and follow-through left to the
 * renderers' springs (hair, ears, tail, cape).
 */
import type { Emote, Expression } from "./chibi2d";

export interface ChibiPose {
  lift: number;
  sx: number;
  sy: number;
  /** Whole-body lean around the feet, degrees. */
  lean: number;
  turn: number;
  /** Head tilt around the neck, degrees. */
  head: number;
  headDrop: number;
  armL: number;
  armR: number;
  legL: number;
  legR: number;
  /** Arms that come in front of the head and body (the room puppet re-stacks those cards). */
  front: ("armL" | "armR")[];
}

export interface FaceCue {
  expression?: Expression;
  emote?: Emote | null;
  wink?: boolean;
  blink?: boolean;
  /** Where the eyes glance: -1 to the viewer's left, 1 to the right. */
  look?: number;
}

export type ClipName =
  | "wave"
  | "jump"
  | "hop"
  | "kick"
  | "offer"
  | "tilt"
  | "twirl"
  | "cheer"
  | "dance"
  | "shy"
  | "bow"
  | "clap"
  | "stretch"
  | "glance";

export interface ChibiClip {
  name: ClipName;
  seconds: number;
  /** Pose the puppet at time t (it starts from restPose()) and say what the face does. */
  sample(t: number, pose: ChibiPose): FaceCue;
}

export const restPose = (): ChibiPose => ({ lift: 0, sx: 1, sy: 1, lean: 0, turn: 1, head: 0, headDrop: 0, armL: 10, armR: -10, legL: 0, legR: 0, front: [] });

const clamp01 = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x);
export const smooth = (x: number) => {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
};
/** Ease in over `inS` seconds and out over the last `outS` seconds of a clip. */
export const envelope = (t: number, total: number, inS = 0.2, outS = 0.3) => Math.min(smooth(t / inS), smooth((total - t) / outS));

/** Squash and stretch of a hop: crouch (anticipation), stretch in the air, squash on landing. */
export function hopCurve(p: number): { lift: number; sx: number; sy: number } {
  if (p <= 0 || p >= 1) return { lift: 0, sx: 1, sy: 1 };
  if (p < 0.18) {
    const q = Math.sin((p / 0.18) * Math.PI * 0.5);
    return { lift: 0, sx: 1 + 0.08 * q, sy: 1 - 0.13 * q };
  }
  if (p < 0.82) {
    const q = (p - 0.18) / 0.64;
    return { lift: Math.sin(q * Math.PI), sx: 1 - 0.06 * Math.cos(q * Math.PI), sy: 1 + 0.1 * Math.cos(q * Math.PI) };
  }
  const q = Math.sin(((p - 0.82) / 0.18) * Math.PI);
  return { lift: 0, sx: 1 + 0.07 * q, sy: 1 - 0.1 * q };
}

const hop = (pose: ChibiPose, p: number, height: number) => {
  const h = hopCurve(p);
  pose.lift += h.lift * height;
  pose.sx *= h.sx;
  pose.sy *= h.sy;
  return h.lift;
};

const clip = (name: ClipName, seconds: number, sample: (t: number, p: ChibiPose, e: number, k: number) => FaceCue): ChibiClip => ({
  name,
  seconds,
  sample: (t, pose) => sample(t, pose, envelope(t, seconds), clamp01(t / seconds)),
});

export const CLIPS: Record<ClipName, ChibiClip> = {
  // Wave with one hand, hold the other out, and wink.
  wave: clip("wave", 1.8, (t, p, e) => {
    p.armR = -10 - 85 * e + Math.sin(t * 13) * 20 * e;
    p.armL = 10 + 60 * e;
    p.head = 6 * e;
    p.front = ["armR"];
    return { expression: "neutral", emote: "sparkle", wink: t > 0.25 && t < 1.6 };
  }),
  // A surprised jump: crouch, spring up with the arms flung out, land with a squash.
  jump: clip("jump", 1.3, (_t, p, e, k) => {
    hop(p, k, 46);
    p.armL = 10 + 60 * e;
    p.armR = -10 - 60 * e;
    p.legL = 8 * e;
    p.legR = -8 * e;
    return { expression: "surprise", emote: "exclaim" };
  }),
  // Two happy hops with a little skip kick.
  hop: clip("hop", 1.6, (_t, p, e, k) => {
    const local = (k * 2) % 1;
    const up = hop(p, local, 30);
    p.armL = 10 + 30 * e;
    p.armR = -10 - 30 * e;
    p.legR = -36 * up * e;
    return { expression: "joy", emote: "heart" };
  }),
  // Stand on one leg and kick the other up and out, arms out for balance.
  kick: clip("kick", 1.7, (_t, p, e) => {
    p.legR = -48 * e;
    p.armL = 10 + 40 * e;
    p.armR = -10 - 60 * e;
    p.head = -8 * e;
    p.lean = -3 * e;
    return { expression: "joy", emote: "heart" };
  }),
  // Hold a hand out, palm up, with a little head tilt and a wink.
  offer: clip("offer", 1.9, (t, p, e) => {
    p.armL = 10 + 72 * e;
    p.head = 8 * e;
    return { expression: "neutral", emote: "note", wink: t > 0.5 && t < 1.2 };
  }),
  // A curious head tilt.
  tilt: clip("tilt", 1.6, (_t, p, e) => {
    p.head = 14 * e;
    p.armL = 10 + 20 * e;
    return { expression: "curious", emote: "question", look: e > 0.5 ? 1 : 0 };
  }),
  // A twirl: a small hop and a full spin with the arms out, finishing with a wink.
  twirl: clip("twirl", 1.5, (_t, p, e, k) => {
    const s = smooth((k - 0.1) / 0.68);
    p.turn = Math.cos(s * Math.PI * 2);
    p.lift += Math.sin(clamp01((k - 0.08) / 0.75) * Math.PI) * 18;
    p.armL = 10 + 58 * e;
    p.armR = -10 - 58 * e;
    p.legR = -22 * Math.sin(s * Math.PI) * e;
    const done = k > 0.8;
    p.head = done ? 10 * e : 0;
    if (done) p.armR = -10 - 80 * e; // a little "ta-da"
    return { expression: done ? "neutral" : "joy", emote: done ? "sparkle" : "note", wink: done };
  }),
  // "Banzai!": two bouncy hops with both arms up in a V.
  cheer: clip("cheer", 1.5, (t, p, e, k) => {
    const up = hop(p, (k * 2) % 1, 24);
    const arms = 115 + 15 * up;
    p.armL = 10 + arms * e;
    p.armR = -10 - arms * e;
    p.legL = 10 * up;
    p.legR = -10 * up;
    p.head = Math.sin(t * 9) * 4 * e;
    return { expression: "joy", emote: "sparkle" };
  }),
  // A little dance: side steps on the beat, a bounce, alternating arms and kicks.
  dance: clip("dance", 2.8, (t, p, e) => {
    const b = Math.sin(t * Math.PI * 2 * 1.5);
    p.lean = 7 * b * e;
    p.lift += Math.abs(b) * 9 * e;
    p.sy *= 1 - 0.04 * (1 - Math.abs(b)) * e;
    p.sx *= 1 + 0.025 * (1 - Math.abs(b)) * e;
    p.head = -10 * b * e;
    p.armL = 10 + e * (30 + 95 * Math.max(0, b));
    p.armR = -10 - e * (30 + 95 * Math.max(0, -b));
    p.legL = 22 * Math.max(0, -b) * e;
    p.legR = -22 * Math.max(0, b) * e;
    return { expression: "joy", emote: "note", wink: b > 0.92 };
  }),
  // Shy: hands together in front, head down and to one side, a sway, eyes glancing away.
  shy: clip("shy", 2.2, (t, p, e) => {
    p.armL = 10 - 44 * e;
    p.armR = -10 + 44 * e;
    p.head = (12 + Math.sin(t * 2.4) * 2) * e;
    p.headDrop = 5 * e;
    p.lean = Math.sin(t * 2) * 3 * e;
    p.legL = -6 * e; // knees in
    p.legR = 6 * e;
    p.front = ["armL", "armR"];
    return { expression: "shy", emote: t > 0.5 && t < 1.9 ? "heart" : null, look: -1 };
  }),
  // A polite bow (ojigi): the head dips with the hands together, holds, and comes back up.
  bow: clip("bow", 1.6, (_t, p, _e, k) => {
    const depth = smooth(k / 0.32) * (1 - smooth((k - 0.66) / 0.3));
    p.headDrop = 22 * depth;
    p.sy *= 1 - 0.05 * depth;
    p.sx *= 1 + 0.02 * depth;
    p.armL = 10 - 34 * depth;
    p.armR = -10 + 34 * depth;
    p.front = ["armL", "armR"];
    return { expression: "calm", emote: k > 0.7 ? "sparkle" : null };
  }),
  // Clapping in front of the chest with a little bounce on each clap.
  clap: clip("clap", 1.6, (t, p, e) => {
    const c = 0.5 + 0.5 * Math.cos(t * Math.PI * 2 * 3.2);
    p.armL = 10 - e * (30 + 18 * c);
    p.armR = -10 + e * (30 + 18 * c);
    p.lift += 3 * c * e;
    p.head = Math.sin(t * 6) * 4 * e;
    p.front = ["armL", "armR"];
    return { expression: "joy", emote: "note" };
  }),
  // A big stretch up on tiptoe, a yawn, then a little shake to wake up.
  stretch: clip("stretch", 2.6, (t, p, _e, k) => {
    const r = smooth(k / 0.4) * (1 - smooth((k - 0.66) / 0.18));
    p.armL = 10 + 128 * r;
    p.armR = -10 - 128 * r;
    p.sy *= 1 + 0.06 * r;
    p.sx *= 1 - 0.03 * r;
    p.lift += 5 * r;
    p.head = -5 * r;
    const shake = k > 0.82 ? Math.sin(t * 40) * (1 - k) * 0.3 : 0;
    p.sx *= 1 + shake;
    const yawn = k > 0.3 && k < 0.72;
    return { expression: yawn ? "sleepy" : "neutral", emote: yawn ? "zzz" : null, blink: k > 0.15 && k < 0.3 };
  }),
  // Looking around: the eyes glance one way, then the other, and the head follows a little.
  glance: clip("glance", 2.2, (_t, p, e, k) => {
    const look = k < 0.42 ? -1 : k < 0.86 ? 1 : 0;
    p.head = look * 5 * e;
    return { expression: k > 0.5 && k < 0.86 ? "curious" : "neutral", emote: null, look };
  }),
};

/** The preview stage cycles through these on taps (the first one plays when a look appears). */
export const STAGE_REACTIONS: ClipName[] = ["wave", "jump", "twirl", "kick", "cheer", "offer", "dance", "tilt", "shy", "hop", "clap", "bow", "stretch", "glance"];
/** Clips the room character plays as dialogue gestures (the contract's gesture names). */
export const GESTURE_CLIPS: ClipName[] = ["dance", "cheer", "bow", "twirl", "shy", "clap"];
/** Clips the room character plays by itself now and then while it stands idle. */
export const IDLE_CLIPS: ClipName[] = ["stretch", "glance", "twirl", "dance", "shy"];

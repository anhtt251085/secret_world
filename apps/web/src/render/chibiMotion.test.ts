import { describe, expect, it } from "vitest";
import schema from "../../../../packages/contracts/schema/action_proposal.schema.json";
import { EMOTES, EXPRESSIONS } from "./chibi2d";
import { CLIPS, type ClipName, GESTURE_CLIPS, IDLE_CLIPS, restPose, STAGE_REACTIONS } from "./chibiMotion";

const names = Object.keys(CLIPS) as ClipName[];
const NUMS = ["lift", "sx", "sy", "lean", "turn", "head", "headDrop", "armL", "armR", "legL", "legR"] as const;

describe("chibi motion library", () => {
  it("starts and ends every clip at the rest pose", () => {
    const rest = restPose();
    for (const name of names) {
      const c = CLIPS[name];
      for (const t of [0, c.seconds]) {
        const p = restPose();
        c.sample(t, p);
        for (const key of NUMS) expect(p[key], `${name} ${key} at ${t}`).toBeCloseTo(rest[key], 1);
      }
    }
  });

  it("moves the body in the middle of every clip, within the puppet's limits", () => {
    for (const name of names) {
      const c = CLIPS[name];
      let moved = 0;
      for (let t = 0; t <= c.seconds; t += 0.05) {
        const p = restPose();
        const cue = c.sample(t, p);
        const rest = restPose();
        moved = Math.max(moved, ...NUMS.map((k) => Math.abs(p[k] - rest[k])));
        // Arms stay beside or below the big head, legs kick but never split, the body stays on screen.
        expect(p.armL, name).toBeLessThanOrEqual(150);
        expect(p.armR, name).toBeGreaterThanOrEqual(-150);
        expect(Math.abs(p.legL) + Math.abs(p.legR), name).toBeLessThanOrEqual(50);
        expect(p.lift, name).toBeGreaterThanOrEqual(-0.01);
        expect(p.lift, name).toBeLessThanOrEqual(50);
        expect(Math.abs(p.lean), name).toBeLessThanOrEqual(10);
        if (cue.expression) expect(EXPRESSIONS, name).toContain(cue.expression);
        if (cue.emote) expect(EMOTES, name).toContain(cue.emote);
      }
      expect(moved, name).toBeGreaterThan(4);
    }
  });

  it("spins all the way round in a twirl and bows with the head", () => {
    const turns: number[] = [];
    for (let t = 0; t <= CLIPS.twirl.seconds; t += 0.02) {
      const p = restPose();
      CLIPS.twirl.sample(t, p);
      turns.push(p.turn);
    }
    expect(Math.min(...turns)).toBeLessThan(-0.95);
    expect(turns.at(-1)).toBeCloseTo(1, 1);
    const p = restPose();
    CLIPS.bow.sample(CLIPS.bow.seconds / 2, p);
    expect(p.headDrop).toBeGreaterThan(15);
    expect(p.front).toEqual(["armL", "armR"]);
  });

  it("covers every clip on stage taps; room gestures match the dialogue contract", () => {
    expect(new Set(STAGE_REACTIONS).size).toBe(STAGE_REACTIONS.length);
    expect([...STAGE_REACTIONS].sort()).toEqual([...names].sort());
    const contract = (schema as { $defs: { Gesture: { enum: string[] } } }).$defs.Gesture.enum;
    for (const g of GESTURE_CLIPS) expect(contract).toContain(g);
    for (const g of IDLE_CLIPS) expect(names).toContain(g);
  });
});

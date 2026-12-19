import { describe, expect, it } from "vitest";
import { classifyRelease, FLICK_MS, FLICK_PX, FLICK_SPEED, STICK_RADIUS, stickVector } from "./touch";
import { parseControls } from "./store";
import { wheelSpot } from "../ui/GameHud";

describe("one-thumb gestures", () => {
  it("tells a tap, a stick and a flick apart", () => {
    expect(classifyRelease({ dx: 3, dy: 2, ms: 120, speed: 0.05, stick: false })).toEqual({ kind: "tap" });
    expect(classifyRelease({ dx: 80, dy: 0, ms: 900, speed: 0.1, stick: true })).toEqual({ kind: "stop" });
    const flick = classifyRelease({ dx: 0, dy: -FLICK_PX * 2, ms: FLICK_MS - 60, speed: FLICK_SPEED * 2, stick: false });
    expect(flick).toEqual({ kind: "dash", x: 0, y: -1 });
    // A slow slide that happens to be short is not a flick.
    expect(classifyRelease({ dx: 60, dy: 0, ms: 200, speed: FLICK_SPEED / 3, stick: true }).kind).toBe("stop");
    // Nor is a long hold that ends with a twitch.
    expect(classifyRelease({ dx: 60, dy: 0, ms: 1500, speed: 2, stick: true }).kind).toBe("stop");
  });

  it("pushes the stick harder toward its rim, never past full", () => {
    expect(stickVector(0, 0).push).toBe(0);
    const half = stickVector(STICK_RADIUS / 2, 0);
    expect(half.push).toBeCloseTo(0.5);
    expect(half.x).toBeCloseTo(0.5);
    const far = stickVector(0, STICK_RADIUS * 3);
    expect(far).toEqual({ x: 0, y: 1, push: 1 });
  });
});

describe("controls settings", () => {
  it("defaults auto-cast on for touch screens only and keeps the device type out of the save", () => {
    expect(parseControls(null, true)).toEqual({ touch: true, auto: true, hand: "right" });
    expect(parseControls(null, false)).toEqual({ touch: false, auto: false, hand: "right" });
    expect(parseControls('{"auto":false,"hand":"left","touch":false}', true)).toEqual({ touch: true, auto: false, hand: "left" });
    expect(parseControls("not json", true).auto).toBe(true);
  });

  it("lays the spell wheel out from beside the thumb to above it, mirrored for the left hand", () => {
    const first = wheelSpot(0, 4, "right", 100);
    const last = wheelSpot(3, 4, "right", 100);
    expect(first.transform).toBe("translate(-100px, 0px)");
    expect(last.transform).toBe("translate(0px, -100px)");
    expect(wheelSpot(0, 4, "left", 100).transform).toBe("translate(100px, 0px)");
  });
});

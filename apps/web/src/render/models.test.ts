import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { GESTURE_SECONDS, REST_POSE, expressionFor, gesturePose } from "./avatar";
import { EMPTY_MANIFEST, fitObject, loadManifest, resolveModelUrl } from "./models";

describe("model manifest", () => {
  it("falls back to an empty manifest when models are not installed", async () => {
    const notFound = (async () => new Response("", { status: 404 })) as typeof fetch;
    expect(await loadManifest("/models/manifest.json", notFound)).toEqual(EMPTY_MANIFEST);
    const offline = (async () => {
      throw new TypeError("network");
    }) as typeof fetch;
    expect(await loadManifest("/x", offline)).toEqual(EMPTY_MANIFEST);
  });

  it("overlays manifest.local.json on the fetched manifest", async () => {
    const files: Record<string, unknown> = {
      "/models/manifest.json": {
        base: "/models/",
        avatars: { chibi_human_v1: { model: "avatar/sample.vrm" } },
        items: { chair_wood: { model: "items/chair.glb" } },
        credits: [{ path: "avatar/sample.vrm", title: "Sample", author: "a", license: "x", license_url: "u" }],
      },
      "/models/manifest.local.json": {
        avatars: { chibi_human_v1: { model: "local/my_chibi.vrm", height: 1.1 } },
        credits: [{ path: "local/my_chibi.vrm", title: "Mine", author: "b", license: "y", license_url: "v" }],
      },
    };
    const fake = (async (u: string) =>
      u in files ? new Response(JSON.stringify(files[u])) : new Response("", { status: 404 })) as typeof fetch;
    const m = await loadManifest("/models/manifest.json", fake);
    expect(m.avatars.chibi_human_v1.model).toBe("local/my_chibi.vrm");
    expect(m.items.chair_wood.model).toBe("items/chair.glb");
    expect(m.credits.map((c) => c.title)).toEqual(["Mine"]);
  });

  it("resolves relative paths against the base and keeps absolute ones", () => {
    const m = { ...EMPTY_MANIFEST, base: "/models" };
    expect(resolveModelUrl(m, "items/chair.glb")).toBe("/models/items/chair.glb");
    expect(resolveModelUrl(m, "/cdn/a.glb")).toBe("/cdn/a.glb");
    expect(resolveModelUrl(m, "https://x.test/a.vrm")).toBe("https://x.test/a.vrm");
  });
});

describe("fitObject", () => {
  const box = (w: number, h: number, d: number, at = new THREE.Vector3(5, 3, -2)) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d));
    m.position.copy(at);
    g.add(m);
    return g;
  };
  const bounds = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o);

  it("scales to a footprint, centres on X/Z and stands on the floor", () => {
    const o = box(4, 2, 1);
    fitObject(o, { footprint: 0.8 });
    const b = bounds(o);
    expect(b.max.x - b.min.x).toBeCloseTo(0.8);
    expect(b.max.y - b.min.y).toBeCloseTo(0.4);
    expect(b.min.y).toBeCloseTo(0);
    expect((b.min.x + b.max.x) / 2).toBeCloseTo(0);
    expect((b.min.z + b.max.z) / 2).toBeCloseTo(0);
  });

  it("scales to a height", () => {
    const o = box(0.5, 170, 0.3); // e.g. a model authored in centimetres
    fitObject(o, { height: 1.4 });
    expect(bounds(o).max.y).toBeCloseTo(1.4);
  });
});

describe("expressionFor", () => {
  const vrm1 = new Set(["neutral", "happy", "sad", "surprised", "relaxed", "angry", "blink"]);
  it("maps TLA emotions to VRM presets", () => {
    expect(expressionFor("joy", vrm1)).toBe("happy");
    expect(expressionFor("calm", vrm1)).toBe("relaxed");
  });
  it("falls back when a model lacks the custom expression", () => {
    expect(expressionFor("curious", vrm1)).toBe("surprised");
    expect(expressionFor("curious", new Set(["tla_curious", "neutral"]))).toBe("tla_curious");
    expect(expressionFor("unknown", vrm1)).toBe("neutral");
    expect(expressionFor("joy", new Set())).toBeNull();
  });
});

describe("gesturePose", () => {
  it("eases in from and back out to the rest pose", () => {
    const start = gesturePose("wave", 0).rightUpperArm!;
    expect(start[2]).toBeCloseTo(REST_POSE.rightUpperArm![2]);
    const mid = gesturePose("wave", 0.9).rightUpperArm!;
    expect(mid[2]).toBeLessThan(0); // raised above horizontal
    const end = gesturePose("wave", GESTURE_SECONDS.wave).rightUpperArm!;
    expect(end[2]).toBeCloseTo(REST_POSE.rightUpperArm![2]);
  });
  it("is empty outside the gesture and for unknown gestures", () => {
    expect(gesturePose("wave", GESTURE_SECONDS.wave + 0.1)).toEqual({});
    expect(gesturePose("moonwalk", 0.5)).toEqual({});
  });
});

describe("hopCurve", () => {
  it("squashes, jumps with a stretch, lands with a squash, ends at rest", async () => {
    const { hopCurve, GESTURE_SECONDS: G } = await import("./avatar");
    expect(hopCurve(0.06)[1]).toBeLessThan(1); // anticipation squash
    const [lift, stretch] = hopCurve(0.32);
    expect(lift).toBeGreaterThan(0.15);
    expect(stretch).toBeGreaterThan(1);
    expect(hopCurve(0.62)[1]).toBeLessThan(1); // landing squash
    expect(hopCurve(G.hop + 0.01)).toEqual([0, 1]);
  });
});

describe("burstFor", () => {
  it("picks an effect for replies and actions", async () => {
    const { burstFor } = await import("./effects");
    expect(burstFor({ emotion: "joy" })).toBe("hearts");
    expect(burstFor({ emotion: "curious" })).toBe("question");
    expect(burstFor({ gesture: "wave" })).toBe("sparkles");
    expect(burstFor({ action: "dance" })).toBe("notes");
    expect(burstFor({ emotion: "neutral" })).toBeNull();
  });
});

// @vitest-environment node
/**
 * Parses the real third-party models fetched by `make models` (skipped when absent): checks the
 * VRM is a usable humanoid with the expressions we map to, the idle VRMA retargets onto it, and
 * the furniture GLBs fit their footprint. Runs in Node without textures; the browser e2e test covers rendering.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { VRMLoaderPlugin, type VRM, type VRMHumanBoneName } from "@pixiv/three-vrm";
import {
  VRMAnimationLoaderPlugin,
  createVRMAnimationClip,
  type VRMAnimation,
} from "@pixiv/three-vrm-animation";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { EMOTION_TO_VRM, createVrmAvatar, expressionFor } from "./avatar";
import { ROOM_LAYOUT } from "./environment";
import { fitObject, type ModelManifest } from "./models";

const DIR = resolve(import.meta.dirname, "../../public/models");
const manifestPath = resolve(DIR, "manifest.json");
const present = existsSync(manifestPath);

function parse(path: string): Promise<GLTF> {
  const buf = readFileSync(resolve(DIR, path));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const loader = new GLTFLoader();
  // Node has no image decoder: resolve every texture to null (materials keep their factors).
  loader.register(() => ({ name: "tla_no_textures", loadTexture: () => Promise.resolve(null) }) as never);
  loader.register((p) => new VRMLoaderPlugin(p));
  loader.register((p) => new VRMAnimationLoaderPlugin(p));
  return new Promise((ok, fail) => loader.parse(ab, "", ok, fail));
}

describe.skipIf(!present)("real models (make models)", () => {
  let manifest: ModelManifest;
  beforeAll(() => {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("every manifest entry points at a fetched file, and every displayed model has a credit", () => {
    const paths = [
      ...Object.values(manifest.avatars).flatMap((a) => [a.model, ...Object.values(a.gestures ?? {})]),
      ...Object.values(manifest.items)
        .map((i) => i.model)
        .filter((m) => !m.startsWith("kit:")),
      ...(manifest.environment ? [manifest.environment.kit] : []),
    ];
    for (const p of paths) {
      expect(existsSync(resolve(DIR, p)), p).toBe(true);
      expect(manifest.credits.some((c) => c.path === p), `credit for ${p}`).toBe(true);
    }
    for (const p of Object.values(manifest.fixtures ?? {})) expect(existsSync(resolve(DIR, p)), p).toBe(true);
  });

  async function freshAvatar() {
    const entry = manifest.avatars.chibi_human_v1;
    const vrm = (await parse(entry.model)).userData.vrm as VRM;
    expect(vrm).toBeTruthy();
    const avatar = createVrmAvatar(vrm, { height: entry.height, style: entry.style });
    const world = (b: VRMHumanBoneName) => {
      vrm.scene.updateMatrixWorld(true);
      return vrm.humanoid.getRawBoneNode(b)!.getWorldPosition(new THREE.Vector3());
    };
    return { vrm, avatar, world, entry };
  }

  it("avatar VRM is a humanoid with the expressions we map to, scaled to the room", async () => {
    const { vrm, avatar, entry } = await freshAvatar();
    for (const bone of ["hips", "spine", "head", "leftUpperArm", "rightUpperLeg", "rightHand"] as const) {
      expect(vrm.humanoid.getNormalizedBoneNode(bone), bone).toBeTruthy();
    }
    const names = new Set(Object.keys(vrm.expressionManager!.expressionMap));
    expect(names.has("blink")).toBe(true);
    for (const emotion of Object.keys(EMOTION_TO_VRM)) {
      expect(expressionFor(emotion, names), emotion).not.toBeNull();
    }
    avatar.setEmotion("joy");
    for (let i = 0; i < 30; i++) avatar.update(1 / 30); // spring bones, constraints, expression fade
    expect(vrm.expressionManager!.getValue("happy")).toBeCloseTo(1, 1);
    const box = new THREE.Box3().setFromObject(avatar.object);
    expect(box.max.y - box.min.y).toBeCloseTo(entry.height!, 1);
  }, 60_000);

  it("idle pose lowers the arms out of the authored T-pose", async () => {
    const { avatar, world } = await freshAvatar();
    avatar.update(1 / 30);
    for (const side of ["left", "right"] as const) {
      const shoulder = world(`${side}UpperArm`);
      const hand = world(`${side}Hand`);
      expect(hand.y, `${side} hand lowered`).toBeLessThan(shoulder.y - 0.25);
      expect(Math.abs(hand.x), `${side} hand near the body`).toBeLessThan(Math.abs(shoulder.x) + 0.15);
    }
  }, 60_000);

  it("wave raises the right hand above the head, then returns to rest", async () => {
    const { avatar, world } = await freshAvatar();
    expect(avatar.playGesture("wave")).toBe("procedural");
    const restLeft = (avatar.update(1 / 30), world("leftHand").y);
    for (let i = 0; i < 27; i++) avatar.update(1 / 30); // ~0.9 s: mid-wave
    const head = world("head");
    expect(world("rightHand").y, "right hand up").toBeGreaterThan(head.y);
    expect(world("leftHand").y, "left hand still down").toBeCloseTo(restLeft, 1);
    for (let i = 0; i < 45; i++) avatar.update(1 / 30); // past the 1.8 s gesture
    expect(world("rightHand").y, "right hand back down").toBeLessThan(world("rightUpperArm").y - 0.25);
  }, 60_000);

  it("authored VRMA clips retarget onto the model (fixture)", async () => {
    const { vrm } = await freshAvatar();
    const anim = await parse(manifest.fixtures!.vrma);
    const clips = anim.userData.vrmAnimations as VRMAnimation[];
    expect(clips.length).toBeGreaterThan(0);
    const clip = createVRMAnimationClip(clips[0], vrm);
    const track = clip.tracks.find((t) => t.name.endsWith(".quaternion") && t.name.includes("R_UpperArm"));
    expect(track, "right upper arm track bound to this model's bone").toBeTruthy();
    const mixer = new THREE.AnimationMixer(vrm.scene);
    mixer.clipAction(clip).play();
    mixer.update(0.5); // the fixture's keyframe at 0.5 s rotates the arm 90 degrees about Z
    const e = new THREE.Euler().setFromQuaternion(vrm.humanoid.getNormalizedBoneNode("rightUpperArm")!.quaternion);
    expect(e.z).toBeCloseTo(Math.PI / 2, 1);
  }, 60_000);

  it("room kit has every piece the room layout and the item mapping use", async () => {
    const kit = await parse(manifest.environment!.kit);
    const names = new Set(kit.scene.children.map((c) => c.name));
    const wanted = [
      ...ROOM_LAYOUT.back,
      ...ROOM_LAYOUT.left,
      ...ROOM_LAYOUT.right,
      ...ROOM_LAYOUT.decor.map((p) => p.piece),
      ...Object.values(manifest.items)
        .map((i) => i.model)
        .filter((m) => m.startsWith("kit:"))
        .map((m) => m.slice(4)),
    ];
    for (const n of wanted) expect(names.has(n), n).toBe(true);
    for (const c of kit.scene.children) {
      const b = new THREE.Box3().setFromObject(c);
      expect(b.min.y, `${c.name} stands on the floor`).toBeCloseTo(0, 3);
    }
  }, 30_000);

  const fileItems = Object.entries(
    (present ? JSON.parse(readFileSync(manifestPath, "utf8")).items : {}) as Record<string, { model: string }>,
  ).filter(([, e]) => !e.model.startsWith("kit:"));
  it.skipIf(!fileItems.length).each(fileItems.length ? fileItems : [["none", { model: "" }]])(
    "item %s loads and fits its footprint",
    async (_sku, raw) => {
      const entry = raw as { model: string; footprint?: number };
      const gltf = await parse(entry.model);
      let meshes = 0;
      gltf.scene.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) meshes++;
      });
      expect(meshes).toBeGreaterThan(0);
      fitObject(gltf.scene, { footprint: entry.footprint });
      const b = new THREE.Box3().setFromObject(gltf.scene);
      expect(Math.max(b.max.x - b.min.x, b.max.z - b.min.z)).toBeCloseTo(entry.footprint!, 2);
      expect(b.min.y).toBeCloseTo(0, 3);
    },
    30_000,
  );
});

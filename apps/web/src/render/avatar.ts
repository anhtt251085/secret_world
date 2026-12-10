/**
 * Avatar loading behind one interface. Today: a placeholder figure. When `chibi_human_v1` VRM
 * assets exist, `loadVrmAvatar` takes over (three-vrm handles humanoid bones, expressions,
 * spring bones; VRMA clips via @pixiv/three-vrm-animation).
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { VRMLoaderPlugin, type VRM } from "@pixiv/three-vrm";

export interface Avatar {
  object: THREE.Object3D;
  update(dt: number): void;
  setExpression(name: string, weight: number): void;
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
    object: group,
    update(dt) {
      t += dt;
      head.position.y = 1.0 + Math.sin(t * 2) * 0.01; // breathing
    },
    setExpression() {},
  };
}

export async function loadVrmAvatar(url: string): Promise<Avatar> {
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));
  const gltf = await loader.loadAsync(url);
  const vrm = gltf.userData.vrm as VRM;
  return {
    object: vrm.scene,
    update: (dt) => vrm.update(dt),
    setExpression: (name, weight) => vrm.expressionManager?.setValue(name, weight),
  };
}

/** TLA semantic emotion -> VRM 1.0 expression (spec v0.2 section 6). */
export const EMOTION_TO_VRM: Record<string, string> = {
  neutral: "neutral",
  joy: "happy",
  sadness: "sad",
  surprise: "surprised",
  curious: "tla_curious",
  calm: "relaxed",
};

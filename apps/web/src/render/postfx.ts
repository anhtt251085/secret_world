/**
 * The "3D cartoon film" finish: ambient occlusion for soft contact shading, a gentle bloom so
 * lamps and fairy lights glow, and tone mapping in the output pass. Weak devices skip the
 * effects and render directly (same lights and materials, just without the post passes).
 */
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

export type FxQuality = "high" | "low";

/** `?fx=low|high` overrides; otherwise phones with few cores or little memory get "low". */
export function pickQuality(
  search = typeof location === "undefined" ? "" : location.search,
  nav: { hardwareConcurrency?: number; deviceMemory?: number } = typeof navigator === "undefined"
    ? {}
    : (navigator as Navigator & { deviceMemory?: number }),
): FxQuality {
  const forced = new URLSearchParams(search).get("fx");
  if (forced === "low" || forced === "high") return forced;
  if ((nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 3) return "low";
  return "high";
}

export interface PostFx {
  quality: FxQuality;
  render(): void;
  setSize(w: number, h: number): void;
  /** Glow strength (night scenes glow more). */
  setBloom(strength: number): void;
  dispose(): void;
}

export function createPostFx(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  quality: FxQuality,
): PostFx {
  if (quality === "low") {
    return {
      quality,
      render: () => renderer.render(scene, camera),
      setSize: () => {},
      setBloom: () => {},
      dispose: () => {},
    };
  }
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const ao = new GTAOPass(scene, camera, size.x, size.y);
  ao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.5, thickness: 1, scale: 1, samples: 12 });
  ao.blendIntensity = 0.85;
  composer.addPass(ao);
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.15, 0.35, 1.6);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  return {
    quality,
    render: () => composer.render(),
    setSize: (w, h) => {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(w, h);
    },
    setBloom: (s) => {
      bloom.strength = s;
    },
    dispose: () => {
      composer.dispose();
      target.dispose();
    },
  };
}

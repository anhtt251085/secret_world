/** Build a room avatar from a finished Character Factory job (GLB + concept + expression faces). */
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { FactoryJob } from "../api/client";
import { cutSprite, faceLayout, sideMeans, type Pixels } from "./faceSprites";
import { createGeneratedAvatar, type GeneratedAvatar } from "./generatedAvatar";

export async function loadPixels(url: string): Promise<Pixels> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = url;
  await img.decode();
  const cv = document.createElement("canvas");
  cv.width = img.naturalWidth;
  cv.height = img.naturalHeight;
  const ctx = cv.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, cv.width, cv.height);
  return { width: d.width, height: d.height, data: d.data };
}

/**
 * Faces are best-effort: if the images cannot be read or no face box is found, the character
 * still loads with its baked face and procedural motion.
 */
export async function loadFactoryAvatar(job: FactoryJob, opts: { height?: number } = {}): Promise<GeneratedAvatar> {
  if (job.status !== "ready" || !job.mesh) throw new Error(`factory job not ready: ${job.status}`);
  const gltf = await new GLTFLoader().loadAsync(job.mesh.url);
  const avatar = createGeneratedAvatar(gltf.scene, { height: opts.height ?? 0.95, animations: gltf.animations });
  const concept = job.chosen != null ? job.concepts[job.chosen] : undefined;
  const names = Object.keys(job.expressions);
  if (concept && names.length) {
    try {
      const [neutral, ...faces] = await Promise.all([concept.url, ...names.map((n) => job.expressions[n])].map(loadPixels));
      const layout = faceLayout(neutral, faces);
      if (layout) {
        const sprites: Record<string, Pixels> = { neutral: cutSprite(neutral, layout.face) };
        names.forEach((n, i) => (sprites[n] = cutSprite(faces[i], layout.face)));
        avatar.setFaces(layout, sprites, sideMeans(neutral, layout.face));
      }
    } catch (e) {
      console.warn("factory faces unavailable; using the baked face", e);
    }
  }
  return avatar;
}

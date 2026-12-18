/**
 * Model library: maps catalog SKUs and avatar families to 3D files.
 *
 * The mapping lives in `/models/manifest.json` (written by `make models` from
 * assets/models/models.lock.json), so adding a model is a data change. Anything missing from
 * the manifest, or failing to load, falls back to a procedural placeholder: the room always renders.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export interface AvatarEntry {
  model: string;
  height?: number;
  /** gesture name (wave, nod, …) -> VRMA clip path */
  gestures?: Record<string, string>;
  /** Styling on top of the model (chibi head scale, resting smile, idle bounce). */
  style?: import("./avatar").AvatarStyle;
}
export interface ItemEntry {
  model: string;
  /** Largest horizontal side, in metres, after fitting. */
  footprint?: number;
}
export interface Credit {
  path: string;
  title: string;
  author: string;
  license: string;
  license_url: string;
}
export interface ModelManifest {
  base: string;
  avatars: Record<string, AvatarEntry>;
  items: Record<string, ItemEntry>;
  credits: Credit[];
  /** The room's modular kit (walls, floor, furniture); item models may name its pieces as "kit:<name>". */
  environment?: { kit: string };
  /** Files used only by tests (e.g. a VRMA clip to check retargeting). */
  fixtures?: Record<string, string>;
}

export const EMPTY_MANIFEST: ModelManifest = { base: "/models/", avatars: {}, items: {}, credits: [] };

async function fetchManifest(url: string, fetchFn: typeof fetch): Promise<Partial<ModelManifest> | null> {
  try {
    const res = await fetchFn(url);
    if (!res.ok) return null;
    return (await res.json()) as Partial<ModelManifest>;
  } catch {
    return null; // missing, offline, or the dev server's HTML fallback
  }
}

/**
 * The fetched manifest, overlaid with an optional `manifest.local.json`: a developer's own
 * models (e.g. ones whose licence forbids redistribution) that are never committed.
 */
export async function loadManifest(
  url = `${import.meta.env.BASE_URL}models/manifest.json`,
  fetchFn: typeof fetch = fetch,
): Promise<ModelManifest> {
  const [base, local] = await Promise.all([
    fetchManifest(url, fetchFn),
    fetchManifest(url.replace(/manifest\.json$/, "manifest.local.json"), fetchFn),
  ]);
  if (!base && !local) return EMPTY_MANIFEST;
  const avatars = { ...base?.avatars, ...local?.avatars };
  const items = { ...base?.items, ...local?.items };
  const environment = local?.environment ?? base?.environment;
  // Credit exactly the models that are still displayed after the overlay.
  const shown = new Set([
    ...Object.values(avatars).flatMap((a) => [a.model, ...Object.values(a.gestures ?? {})]),
    ...Object.values(items).map((i) => i.model),
    ...(environment ? [environment.kit] : []),
  ]);
  const credits = [...(local?.credits ?? []), ...(base?.credits ?? [])].filter((c) => shown.has(c.path));
  return { base: base?.base ?? local?.base ?? EMPTY_MANIFEST.base, avatars, items, credits, environment, fixtures: base?.fixtures };
}

export function resolveModelUrl(manifest: ModelManifest, path: string): string {
  if (/^(https?:)?\/\//.test(path) || path.startsWith("/")) return path;
  return manifest.base.replace(/\/?$/, "/") + path;
}

/**
 * Scale an object uniformly so its largest horizontal side equals `footprint` (or its height
 * equals `height`), centre it on the origin in X/Z and stand it on the floor (min Y = 0).
 */
export function fitObject(object: THREE.Object3D, opts: { footprint?: number; height?: number }): number {
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3());
  let scale = 1;
  if (opts.height && size.y > 0) scale = opts.height / size.y;
  else if (opts.footprint && Math.max(size.x, size.z) > 0) scale = opts.footprint / Math.max(size.x, size.z);
  object.scale.multiplyScalar(scale);
  object.updateMatrixWorld(true);
  const fitted = new THREE.Box3().setFromObject(object);
  const centre = fitted.getCenter(new THREE.Vector3());
  object.position.x -= centre.x;
  object.position.z -= centre.z;
  object.position.y -= fitted.min.y;
  return scale;
}

const gltfCache = new Map<string, Promise<THREE.Object3D>>();

/** Load (once) and return a fresh fitted copy of an item model, wrapped in a group for placement. */
export async function loadItemModel(url: string, entry: ItemEntry): Promise<THREE.Group> {
  let source = gltfCache.get(url);
  if (!source) {
    source = new GLTFLoader().loadAsync(url).then((gltf) => gltf.scene);
    gltfCache.set(url, source);
    source.catch(() => gltfCache.delete(url));
  }
  const inner = (await source).clone(true);
  // Items must not bring their own lights (e.g. KHR_lights_punctual in sample assets): the room owns lighting.
  const lights: THREE.Object3D[] = [];
  inner.traverse((o) => {
    if ((o as THREE.Light).isLight) lights.push(o);
  });
  for (const l of lights) l.removeFromParent();
  fitObject(inner, { footprint: entry.footprint ?? 0.8 });
  inner.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true;
  });
  const holder = new THREE.Group();
  holder.add(inner);
  return holder;
}

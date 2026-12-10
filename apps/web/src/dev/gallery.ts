/**
 * Dev-only character gallery (open /gallery.html on the dev server). Not part of the app build.
 *
 * Query: ?mode=species (default) | expressions | outfits | concepts&c=<base64url JSON cells>
 * (from research/factory/try_factory.py) ; &walk=1 to animate.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createAnimalAvatar, SPECIES, SPECIES_STYLE, type AnimalLook } from "../render/animal";
import type { Avatar } from "../render/avatar";
import { createPartsAvatar } from "../render/partsAvatar";

const q = new URLSearchParams(location.search);
const mode = q.get("mode") ?? "species";

type Cell = { look?: AnimalLook; src?: string; emotion?: string; gesture?: string; outfit?: string[]; label: string };
const cells: Cell[] = [];
if (mode === "glb") {
  // ?mode=glb&src=/models/local/a.glb,/models/local/b.glb : each model in several moods.
  const moods: [string, string?][] = [["neutral"], ["joy", "laugh"], ["sadness"], ["surprise", "wave"], ["dizzy"]];
  for (const src of (q.get("src") ?? "").split(",").filter(Boolean))
    for (const [emotion, gesture] of moods)
      cells.push({ src, emotion, gesture, label: `${src.split("/").pop()} · ${emotion}${gesture ? " + " + gesture : ""}` });
} else if (mode === "concepts") {
  const raw = atob((q.get("c") ?? "").replace(/-/g, "+").replace(/_/g, "/"));
  for (const c of JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, (ch) => ch.charCodeAt(0)))) as Cell[])
    cells.push(c);
} else if (mode === "expressions") {
  for (const e of ["neutral", "joy", "surprise", "sadness", "curious", "calm", "dizzy"])
    cells.push({ look: { species: SPECIES[cells.length % 4] }, emotion: e, label: e });
} else if (mode === "outfits") {
  const outfits = [
    ["tee_white"],
    ["hoodie_mint", "sneakers_canvas"],
    ["hat_straw", "glasses_round", "tee_white"],
    ["skirt_pleated", "tee_white", "sneakers_canvas"],
    ["hoodie_mint", "glasses_round", "hat_straw", "skirt_pleated", "sneakers_canvas"],
  ];
  outfits.forEach((o, i) =>
    cells.push({ look: { species: SPECIES[i % 4], fur: SPECIES_STYLE[SPECIES[i % 4]].swatches[i % 5] }, emotion: "joy", outfit: o, label: o.join("+") }),
  );
} else {
  for (const s of SPECIES) cells.push({ look: { species: s }, label: s });
  cells.push({ look: { species: "cat", pattern: "stripes" }, label: "cat stripes" });
  cells.push({ look: { species: "dog", fur: "#3d7bff", pattern: "eye_patch" }, label: "dog eye patch" });
  cells.push({ look: { species: "bunny", fur: "#b8f04a", pattern: "socks" }, label: "bunny socks" });
  cells.push({ look: { species: "bear", fur: "#3a3a48", pattern: "socks" }, label: "bear socks" });
}

const cols = Math.min(mode === "concepts" ? 3 : mode === "glb" ? 5 : 4, cells.length);
const glbScenes = new Map<string, Promise<THREE.Object3D>>();
const loadScene = (src: string) => {
  if (!glbScenes.has(src)) glbScenes.set(src, new GLTFLoader().loadAsync(src).then((g) => g.scene));
  return glbScenes.get(src)!.then((s) => s.clone(true));
};
const rows = Math.ceil(cells.length / cols);
const W = 300;
const H = 360;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(cols * W, rows * H);
renderer.setScissorTest(true);
document.body.appendChild(renderer.domElement);

const avatars: { scene: THREE.Scene; camera: THREE.PerspectiveCamera; a: Avatar }[] = [];
for (const c of cells) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#ffe9dc");
  scene.add(new THREE.HemisphereLight(0xffffff, 0xffd9c9, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(1.5, 3, 2.5);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 20);
  camera.position.set(0, 0.7, 2.1);
  camera.lookAt(0, 0.55, 0);
  scene.add(camera);
  let a: Avatar;
  if (c.src) {
    a = createPartsAvatar(await loadScene(c.src), { height: 1.05 });
  } else {
    const animal = createAnimalAvatar(c.look ?? { species: "cat" }, { height: 0.95 });
    if (c.outfit) animal.setOutfit(c.outfit);
    a = animal;
  }
  if (c.emotion === "dizzy") a.playGesture("dizzy");
  else if (c.emotion) a.setEmotion(c.emotion);
  a.lookAt(camera);
  scene.add(a.object);
  avatars.push({ scene, camera, a });
  const label = document.createElement("div");
  label.textContent = c.label;
  const i = avatars.length - 1;
  Object.assign(label.style, { position: "absolute", width: `${W - 16}px`, left: `${(i % cols) * W + 8}px`, top: `${Math.floor(i / cols) * H + 6}px` });
  document.body.appendChild(label);
}

const timer = new THREE.Timer();
let frames = 0;
let lastBeat = 0;
renderer.setAnimationLoop((time) => {
  timer.update(time);
  const dt = Math.min(0.1, timer.getDelta());
  const beatNo = Math.floor(time / 2000);
  const beat = beatNo !== lastBeat;
  lastBeat = beatNo;
  avatars.forEach(({ scene, camera, a }, i) => {
    if (cells[i].emotion === "dizzy" && beat) a.playGesture("dizzy");
    if (cells[i].gesture && (beat || frames === 1)) a.playGesture(cells[i].gesture!);
    if (q.get("walk")) a.object.position.x = Math.sin(time / 600) * 0.3;
    a.update(dt);
    const x = (i % cols) * W;
    const y = (rows - 1 - Math.floor(i / cols)) * H;
    renderer.setViewport(x, y, W, H);
    renderer.setScissor(x, y, W, H);
    renderer.render(scene, camera);
  });
  if (++frames === 30) document.body.dataset.ready = "1";
});

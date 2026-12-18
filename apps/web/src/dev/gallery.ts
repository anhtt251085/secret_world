/**
 * Dev-only character gallery (open /gallery.html on the dev server). Not part of the app build.
 *
 * Query: ?mode=species (default) | expressions | outfits | patterns | concepts&c=<base64url JSON cells>
 * (from research/factory/try_factory.py) | glb&src=a.glb,b.glb (named-parts models)
 * | gen&src=x.glb&concept=c.png&faces=joy:j.png,blink:b.png,… (Factory output with face sprites;
 * add &shot=1 for a plain front render of the raw model) | parts (every ear, eye and tuft style of the
 * assembled-look placeholder) ; &walk=1 to animate.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createAnimalAvatar, PATTERNS, SPECIES, SPECIES_STYLE, type AnimalLook } from "../render/animal";
import type { Avatar } from "../render/avatar";
import { cutSprite, faceLayout, sideMeans, type FaceLayout, type Pixels, type Sides } from "../render/faceSprites";
import { loadPixels } from "../render/factoryAvatar";
import { createGeneratedAvatar } from "../render/generatedAvatar";
import { createPartsAvatar } from "../render/partsAvatar";

const q = new URLSearchParams(location.search);
const mode = q.get("mode") ?? "species";

type Cell = {
  look?: AnimalLook;
  src?: string;
  gen?: boolean;
  speak?: boolean;
  emotion?: string;
  gesture?: string;
  outfit?: string[];
  label: string;
  /** Turn to a three-quarter back view (to show tails). */
  back?: boolean;
};
const cells: Cell[] = [];
const shot = mode === "gen" && q.get("shot") === "1";
if (mode === "gen") {
  const src = q.get("src") ?? "";
  const moods: [string, string?, boolean?][] = shot
    ? [["raw"]]
    : [["neutral"], ["joy", "laugh"], ["sadness", "nod"], ["surprise", "hop"], ["neutral", undefined, true]];
  for (const [emotion, gesture, speak] of moods)
    cells.push({ src, gen: true, emotion, gesture, speak, label: speak ? "talking" : `${emotion}${gesture ? " + " + gesture : ""}` });
} else if (mode === "glb") {
  // ?mode=glb&src=/models/local/a.glb,/models/local/b.glb : each model in several moods.
  const moods: [string, string?][] = [["neutral"], ["joy", "laugh"], ["sadness"], ["surprise", "wave"], ["dizzy"]];
  for (const src of (q.get("src") ?? "").split(",").filter(Boolean))
    for (const [emotion, gesture] of moods)
      cells.push({ src, emotion, gesture, label: `${src.split("/").pop()} · ${emotion}${gesture ? " + " + gesture : ""}` });
} else if (mode === "concepts") {
  const raw = atob((q.get("c") ?? "").replace(/-/g, "+").replace(/_/g, "/"));
  for (const c of JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, (ch) => ch.charCodeAt(0)))) as Cell[])
    cells.push(c);
} else if (mode === "parts") {
  const ears: [AnimalLook["species"], NonNullable<AnimalLook["ears"]>][] = [
    ["cat", "default"], ["cat", "fold"], ["bunny", "long"], ["bunny", "lop"],
    ["bear", "default"], ["bear", "small"], ["dog", "default"], ["dog", "perk"],
  ];
  for (const [species, e] of ears) cells.push({ look: { species, ears: e }, label: `${species} ears: ${e}` });
  for (const e of ["round", "sparkle", "sleepy", "star"] as const)
    cells.push({ look: { species: "cat", eyes: e, eyeColor: "#3b2a3f" }, label: `eyes: ${e}` });
  for (const t of ["none", "curl", "spiky", "fringe"] as const)
    cells.push({ look: { species: "bear", tuft: t }, label: `tuft: ${t}` });
  for (const m of ["grin", "smile", "w", "fang", "tiny"] as const)
    for (const emotion of ["neutral", "joy"])
      cells.push({ look: { species: "bunny", mouth: m }, emotion, label: `mouth: ${m} (${emotion})` });
  for (const n of ["default", "button", "triangle"] as const)
    cells.push({ look: { species: "cat", nose: n }, label: `nose: ${n}` });
  for (const b of ["default", "round", "slim"] as const)
    cells.push({ look: { species: "bear", body: b }, label: `body: ${b}` });
  for (const b of ["round", "slim"] as const)
    cells.push({ look: { species: "bear", body: b }, outfit: ["tee_white", "skirt_pleated"], label: `body: ${b} + clothes` });
  for (const h of ["default", "round", "bean"] as const)
    cells.push({ look: { species: "bunny", head: h }, label: `head: ${h}` });
  for (const [name, lo, hi] of [
    ["head_width", -0.4, 0.4],
    ["cheek_roundness", -0.3, 0.6],
    ["eye_size", -0.2, 0.5],
    ["body_height", -0.3, 0.3],
  ] as const)
    for (const v of [lo, hi])
      cells.push({ look: { species: "cat", morphs: { [name]: v } }, label: `${name} ${v > 0 ? "+" : ""}${v}` });
  cells.push({
    look: { species: "cat", morphs: { body_height: 0.3, head_width: 0.4 } },
    outfit: ["hoodie_mint", "skirt_pleated", "hat_straw"],
    label: "tall + wide head + clothes",
  });
  for (const t of ["default", "curl", "plume"] as const)
    cells.push({ look: { species: "dog", tail: t }, label: `tail: ${t}`, back: true });
  for (const c of ["none", "blush", "freckle"] as const)
    for (const emotion of ["neutral", "joy"])
      cells.push({ look: { species: "dog", cheeks: c, cheekColor: "#ff8fa8" }, emotion, label: `cheeks: ${c} (${emotion})` });
} else if (mode === "patterns") {
  // Every coat pattern on every species, then the back of each pattern on a cat.
  for (const species of SPECIES)
    for (const pattern of PATTERNS) cells.push({ look: { species, pattern }, label: `${species}: ${pattern}` });
  for (const pattern of PATTERNS) cells.push({ look: { species: "cat", pattern }, label: `back: ${pattern}`, back: true });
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

let faces: { layout: FaceLayout; sprites: Record<string, Pixels>; sides: Sides } | null = null;
if (mode === "gen" && !shot && q.get("concept")) {
  const neutral = await loadPixels(q.get("concept")!);
  const named = await Promise.all(
    (q.get("faces") ?? "").split(",").filter(Boolean).map(async (pair) => {
      const [name, url] = pair.split(/:(.*)/s);
      return [name, await loadPixels(url)] as const;
    }),
  );
  const layout = faceLayout(neutral, named.map(([, p]) => p));
  if (layout) {
    const sprites: Record<string, Pixels> = { neutral: cutSprite(neutral, layout.face) };
    for (const [name, p] of named) sprites[name] = cutSprite(p, layout.face);
    faces = { layout, sprites, sides: sideMeans(neutral, layout.face) };
    document.body.dataset.faceSource = layout.source;
    document.body.dataset.faceBox = JSON.stringify(layout.face);
  }
}

const cols = shot ? 1 : Math.min(mode === "concepts" ? 3 : mode === "glb" || mode === "gen" ? 5 : 4, cells.length);
const glbScenes = new Map<string, Promise<THREE.Object3D>>();
const loadScene = (src: string) => {
  if (!glbScenes.has(src)) glbScenes.set(src, new GLTFLoader().loadAsync(src).then((g) => g.scene));
  return glbScenes.get(src)!.then((s) => s.clone(true));
};
const rows = Math.ceil(cells.length / cols);
const W = shot ? 1024 : 300;
const H = shot ? 1024 : 360;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: shot });
renderer.setPixelRatio(shot ? 1 : window.devicePixelRatio);
renderer.setSize(cols * W, rows * H);
renderer.setScissorTest(true);
document.body.appendChild(renderer.domElement);

const avatars: { scene: THREE.Scene; camera: THREE.Camera; a: Avatar }[] = [];
for (const c of cells) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(shot ? "#dcdcde" : "#ffe9dc");
  scene.add(new THREE.HemisphereLight(0xffffff, 0xffd9c9, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(1.5, 3, 2.5);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 20);
  camera.position.set(0, 0.7, 2.1);
  camera.lookAt(0, 0.55, 0);
  scene.add(camera);
  let a: Avatar;
  if (shot && c.src) {
    // The stand-in "concept image": the raw model, front view, orthographic, plain background.
    const raw = await loadScene(c.src);
    const box = new THREE.Box3().setFromObject(raw);
    const ctr = box.getCenter(new THREE.Vector3());
    const half = (box.max.y - box.min.y) * 0.62;
    const ortho = new THREE.OrthographicCamera(-half, half, half, -half, 0.01, 100);
    ortho.position.set(ctr.x, ctr.y, box.max.z + 10);
    ortho.lookAt(ctr.x, ctr.y, ctr.z);
    scene.add(raw);
    avatars.push({ scene, camera: ortho, a: { update() {} } as unknown as Avatar });
    continue;
  } else if (c.gen && c.src) {
    const model = await loadScene(c.src);
    const hide = q.get("hide"); // e.g. ^(eye|glint|smile|nose|muzzle) to stand in for a painted face
    if (hide) {
      const drop: THREE.Object3D[] = [];
      model.traverse((o) => new RegExp(hide).test(o.name) && drop.push(o));
      drop.forEach((o) => o.removeFromParent());
    }
    const gen = createGeneratedAvatar(model, { height: 1.05 });
    if (faces) gen.setFaces(faces.layout, { ...faces.sprites }, q.get("nomatch") ? undefined : faces.sides);
    a = gen;
  } else if (c.src) {
    a = createPartsAvatar(await loadScene(c.src), { height: 1.05 });
  } else {
    const animal = createAnimalAvatar(c.look ?? { species: "cat" }, { height: 0.95 });
    if (c.outfit) animal.setOutfit(c.outfit);
    a = animal;
  }
  if (c.emotion === "dizzy") a.playGesture("dizzy");
  else if (c.emotion) a.setEmotion(c.emotion);
  a.lookAt(camera);
  if (c.back) a.object.rotation.y = Math.PI * 0.72;
  scene.add(a.object);
  avatars.push({ scene, camera, a });
  const label = document.createElement("div");
  label.textContent = c.label;
  const i = avatars.length - 1;
  Object.assign(label.style, { position: "absolute", width: `${W - 16}px`, left: `${(i % cols) * W + 8}px`, top: `${Math.floor(i / cols) * H + 6}px` });
  document.body.appendChild(label);
}

(window as unknown as { __avatars: unknown }).__avatars = avatars; // dev inspection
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
    if (cells[i].speak && (beat || frames === 1)) a.speak(1.6);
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

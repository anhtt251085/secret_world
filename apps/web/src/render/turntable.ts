/**
 * A small 3D turntable for previewing character looks before they are saved.
 *
 * One WebGL renderer serves both the live preview (the chosen look slowly turning, drag to spin it,
 * a wave when it changes) and the still thumbnails on the option buttons, so the picker never holds
 * more than one GPU context. Looks are drawn with the procedural animal placeholder (see dnaLook.ts).
 */
import * as THREE from "three";
import { type AnimalAvatar, createAnimalAvatar } from "./animal";
import { type DnaLike, dnaLook } from "./dnaLook";

const HEIGHT = 0.95;
const TARGET = new THREE.Vector3(0, 0.52, 0);
const SPIN_RAD_PER_S = 0.55;
const THREE_QUARTER = -0.45; // thumbnails face slightly to the side, like a product shot

export interface Turntable {
  /** Show this look in the live preview (null clears it). */
  show(dna: DnaLike | null): void;
  /** Dress the live preview in these catalog clothes (a try-on: nothing is bought or equipped). */
  wear(skus: readonly string[]): void;
  readonly wearing: readonly string[];
  /** A still PNG data URL of a look, for option buttons. */
  snapshot(dna: DnaLike, px?: number): string | null;
  /** Current spin angle (radians), for tests. */
  readonly angle: number;
  readonly showing: string | null;
  dispose(): void;
}

function lookKey(dna: DnaLike): string {
  return JSON.stringify([dna.species, dna.parts, dna.palette]);
}

export function createTurntable(host: HTMLElement, opts: { reducedMotion?: boolean } = {}): Turntable {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.setClearColor(0x000000, 0);
  renderer.domElement.className = "turntable-canvas";
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff6fb, 0xf3d6e4, 1.35));
  const key = new THREE.DirectionalLight(0xfff1e0, 1.7);
  key.position.set(1.6, 2.4, 2.2);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xd8ecff, 1.5);
  rim.position.set(-1.8, 1.6, -1.6);
  scene.add(rim);

  // A soft pastel plinth with a fake contact shadow.
  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.6, 0.08, 48),
    new THREE.MeshStandardMaterial({ color: 0xffe3ee, roughness: 0.8 }),
  );
  plinth.position.y = -0.04;
  scene.add(plinth);
  const shadowTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    if (g) {
      const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
      grad.addColorStop(0, "rgba(90,40,70,0.35)");
      grad.addColorStop(1, "rgba(90,40,70,0)");
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
    }
    return new THREE.CanvasTexture(c);
  })();
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 0.9),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.002;
  scene.add(shadow);

  const spinner = new THREE.Group();
  scene.add(spinner);
  const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 20);
  camera.position.set(0, 0.95, 2.75);
  camera.lookAt(TARGET);

  let live: { key: string; avatar: AnimalAvatar } | null = null;
  let outfit: readonly string[] = [];
  let angle = THREE_QUARTER;
  let dragging: { x: number; angle: number } | null = null;
  let idleFor = 0;

  const resize = () => {
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight || w);
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
  ro?.observe(host);

  const build = (dna: DnaLike): AnimalAvatar | null => {
    const look = dnaLook(dna);
    return look ? createAnimalAvatar(look, { height: HEIGHT }) : null;
  };

  const show = (dna: DnaLike | null) => {
    const k = dna ? lookKey(dna) : null;
    if (live?.key === k) return;
    if (live) {
      spinner.remove(live.avatar.object);
      live.avatar.dispose();
      live = null;
    }
    const avatar = dna ? build(dna) : null;
    if (!dna || !avatar) return;
    spinner.add(avatar.object);
    avatar.setOutfit(outfit);
    avatar.lookAt(camera);
    avatar.setEmotion("joy");
    avatar.playGesture("wave");
    live = { key: k!, avatar };
    angle = THREE_QUARTER;
    idleFor = 0;
  };

  const wear = (skus: readonly string[]) => {
    outfit = [...skus];
    live?.avatar.setOutfit(outfit);
  };

  const snapshot = (dna: DnaLike, px = 96): string | null => {
    const avatar = build(dna);
    if (!avatar) return null;
    const prevSize = renderer.getSize(new THREE.Vector2());
    const prevRatio = renderer.getPixelRatio();
    const prevAspect = camera.aspect;
    const prevPos = camera.position.clone();
    camera.position.set(0, 0.86, 2.4); // closer framing for small thumbnails, room for tall ears
    camera.lookAt(TARGET.x, TARGET.y + 0.08, TARGET.z);
    const hidden = live?.avatar.object;
    if (hidden) hidden.visible = false;
    const holder = new THREE.Group();
    holder.rotation.y = THREE_QUARTER;
    holder.add(avatar.object);
    scene.add(holder);
    avatar.lookAt(camera);
    avatar.setEmotion("joy");
    avatar.update(0.016);
    plinth.visible = false;
    renderer.setPixelRatio(1);
    renderer.setSize(px, px, false);
    camera.aspect = 1;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    const url = renderer.domElement.toDataURL("image/png");
    scene.remove(holder);
    avatar.dispose();
    plinth.visible = true;
    if (hidden) hidden.visible = true;
    renderer.setPixelRatio(prevRatio);
    renderer.setSize(prevSize.x, prevSize.y, false);
    camera.aspect = prevAspect;
    camera.position.copy(prevPos);
    camera.lookAt(TARGET);
    camera.updateProjectionMatrix();
    return url;
  };

  // Drag to spin; it resumes turning on its own after a short pause.
  const el = renderer.domElement;
  const onDown = (e: PointerEvent) => {
    dragging = { x: e.clientX, angle };
    el.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!dragging) return;
    angle = dragging.angle + ((e.clientX - dragging.x) / Math.max(1, el.clientWidth)) * Math.PI * 2;
    idleFor = 0;
  };
  const onUp = () => (dragging = null);
  el.addEventListener("pointerdown", onDown);
  el.addEventListener("pointermove", onMove);
  el.addEventListener("pointerup", onUp);
  el.addEventListener("pointercancel", onUp);

  const clock = new THREE.Clock();
  let frame = 0;
  const tick = () => {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.05, clock.getDelta());
    idleFor += dt;
    if (!dragging && !opts.reducedMotion && idleFor > 1.2) angle += SPIN_RAD_PER_S * dt;
    spinner.rotation.y = angle;
    live?.avatar.update(dt);
    renderer.render(scene, camera);
  };
  tick();

  return {
    show,
    wear,
    snapshot,
    get wearing() {
      return outfit;
    },
    get angle() {
      return angle;
    },
    get showing() {
      return live?.key ?? null;
    },
    dispose() {
      cancelAnimationFrame(frame);
      ro?.disconnect();
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      live?.avatar.dispose();
      shadowTex.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose());
        }
      });
      renderer.dispose();
      el.remove();
    },
  };
}

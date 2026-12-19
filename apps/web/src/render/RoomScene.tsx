import { type ReactNode, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { FactoryJob, RoomOut, SceneDNA, StateSnapshot } from "../api/client";
import { createAnimalAvatar, FAMILY_SPECIES, type AnimalAvatar, type AnimalLook, type Pattern } from "./animal";
import { create2DAvatar } from "./avatar2d";
import { dnaChibi, toChibi } from "./chibi2d";
import { createChibiAvatar } from "./chibiAvatar";
import { toLook2D } from "./layered2d";
import type { LookView } from "../state/lookView";
import { type DnaLike, dnaLook } from "./dnaLook";
import { loadVrmAvatar, placeholderAvatar, type Avatar } from "./avatar";
import { loadFactoryAvatar } from "./factoryAvatar";
import { Effects, burstFor } from "./effects";
import {
  DEFAULT_ENVIRONMENT,
  buildWorld,
  environmentFor,
  gradientTexture,
  loadKit,
  type Environment,
  type Kit,
} from "./environment";
import { createPostFx, pickQuality, type PostFx } from "./postfx";
import { loadItemModel, loadManifest, resolveModelUrl, type ModelManifest } from "./models";
import { GameLayer } from "../game/layer";
import { TouchPad } from "../game/touch";
import { useGame } from "../game/store";

/** Pastel palette for placeholder props. */
const ITEM_COLORS: Record<string, number> = {
  bed_basic: 0xa8d8ff, chair_wood: 0xf5c99b, book_picture: 0xffe08a, ball_red: 0xff8fa3,
  sofa_cloud: 0xe8f1ff, lamp_moon: 0xfff4b8, novel_stars: 0xb9a8ff,
};

type Stamped = { value: string; at: number } | null | undefined;

/** Procedural animals draw wearables and track taps; parts and generated avatars do not. */
/** Animals that wear clothes and can get dizzy: the 3D placeholder and the 2D cut-out. */
const isOutfitAnimal = (a: Avatar): a is Avatar & Pick<AnimalAvatar, "setOutfit" | "outfit"> & { faceState: { dizzy: boolean } } =>
  "setOutfit" in a && "faceState" in a;

interface Props {
  room: RoomOut | null;
  snapshot: StateSnapshot | null;
  familyId?: string;
  /** Character appearance (animal fur colours and pattern). */
  appearance?: {
    presets?: Record<string, string>;
    colors?: Record<string, string>;
    /** Assembled look (CharacterDNA); drawn with the animal placeholder until the chibi parts exist. */
    dna?: DnaLike | null;
  } | null;
  /** Equipped wearables (catalog SKUs), drawn on animal characters. */
  outfit?: string[];
  /** A finished Character Factory job: the character's look generated from the owner's photo. */
  generated?: FactoryJob | null;
  /** Latest reply's emotion / gesture / speech; each new `at` triggers once. */
  emotion?: Stamped;
  gesture?: Stamped;
  speech?: Stamped;
  /** The reply being said out loud: the mouth moves for the clip's real length. */
  talk?: { seconds: number; via: string; at: number } | null;
  /** The latest reply's tone energy and scene vibe: motion tempo follows it. */
  tone?: { energy: string; vibe: string; feeling: string } | null;
  onTap: () => void;
  /** The room's EnvironmentDNA from the server: walking rules follow its placements. */
  scene?: SceneDNA | null;
  /** Draw an animal character as 2D layered art (default) or as the 3D placeholder. */
  view?: LookView;
  /** Play Sparkle Quest here: the pet, magic on furniture, and Grumbles in the open worlds (game/). */
  game?: boolean;
  /** Drawn over the scene (the game's HUD). */
  overlay?: ReactNode;
}

const toon = (color: number) => new THREE.MeshToonMaterial({ color });

/** Soft, rounded stand-ins for items without a model (shape follows the kind of item). */
function placeholderItem(sku: string): THREE.Object3D {
  const color = ITEM_COLORS[sku] ?? 0xdddddd;
  let mesh: THREE.Mesh;
  if (sku.startsWith("ball")) {
    mesh = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 16), toon(color));
    mesh.position.y = 0.2;
  } else if (sku.startsWith("book") || sku.startsWith("novel")) {
    mesh = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.08, 0.26, 3, 0.03), toon(color));
    mesh.position.y = 0.04;
  } else if (sku.startsWith("bed")) {
    const bed = new THREE.Group();
    const base = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.32, 1.5, 4, 0.12), toon(color));
    base.position.y = 0.16;
    const pillow = new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.14, 0.3, 4, 0.06), toon(0xffffff));
    pillow.position.set(0, 0.38, -0.5);
    bed.add(base, pillow);
    return bed;
  } else {
    mesh = new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.45, 0.6, 4, 0.1), toon(color));
    mesh.position.y = 0.225;
  }
  return mesh;
}

function blobShadow(): THREE.Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(120,70,90,0.35)");
    g.addColorStop(1, "rgba(120,70,90,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 0.9),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.006;
  return mesh;
}

/**
 * Presentation only: the server decides what the character does; we animate toward it.
 * Load state is exposed as data attributes (data-avatar, data-items-*, data-gesture,
 * data-effects) for tests and debugging.
 */
export function RoomScene({
  room,
  snapshot,
  familyId = "chibi_human_v1",
  appearance,
  outfit,
  generated,
  emotion,
  gesture,
  speech,
  talk,
  tone,
  onTap,
  scene,
  view = "chibi",
  game = false,
  overlay,
}: Props) {
  const mount = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef(new THREE.Vector3());
  /** Remaining waypoints after the current target (rooms route around furniture). */
  const pathRef = useRef<THREE.Vector3[]>([]);
  const itemsRef = useRef<THREE.Group | null>(null);
  const gameRef = useRef<GameLayer | null>(null);
  const envSkuRef = useRef<string | undefined>(undefined);
  const envGroupRef = useRef<THREE.Group | null>(null);
  const rigRef = useRef<{
    scene: THREE.Scene;
    renderer: THREE.WebGLRenderer;
    hemi: THREE.HemisphereLight;
    key: THREE.DirectionalLight;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    pmrem: THREE.PMREMGenerator;
    studio: THREE.Texture;
    reflections: THREE.Texture | null;
    frame: () => void;
    rim: THREE.DirectionalLight;
    fx: PostFx;
  } | null>(null);
  const [fxQuality, setFxQuality] = useState("");
  const [env, setEnv] = useState<Environment | null>(null);
  const envRef = useRef<Environment | null>(null);
  envRef.current = env;
  const [kit, setKit] = useState<Kit | null | undefined>(undefined);
  const avatarRef = useRef<Avatar | null>(null);
  const effectsRef = useRef<Effects | null>(null);
  const bubbleUntil = useRef(0);
  const outfitRef = useRef<string[]>(outfit ?? []);
  outfitRef.current = outfit ?? [];
  const [wearing, setWearing] = useState("");
  const onTapRef = useRef(onTap);
  onTapRef.current = onTap;
  const [manifest, setManifest] = useState<ModelManifest | null>(null);
  const [avatarKind, setAvatarKind] = useState("loading");
  const [lastGesture, setLastGesture] = useState("");
  const [lastEffect, setLastEffect] = useState("");
  const [bubble, setBubble] = useState("");
  const [itemStats, setItemStats] = useState({ models: 0, placeholders: 0 });
  /** Full-screen play on phones and tablets (the game HUD's ⛶ button). */
  const full = useGame((s) => game && s.full);
  useEffect(() => {
    if (!full) return;
    document.body.classList.add("playing");
    return () => document.body.classList.remove("playing");
  }, [full]);

  const burst = (kind: ReturnType<typeof burstFor>) => {
    const a = avatarRef.current;
    if (!kind || !a || !effectsRef.current) return;
    effectsRef.current.burst(kind, a.headTop(new THREE.Vector3()));
    setLastEffect(kind);
  };

  useEffect(() => {
    let live = true;
    loadManifest().then((m) => {
      if (!live) return;
      setManifest(m);
      if (!m.environment) return setKit(null);
      loadKit(resolveModelUrl(m, m.environment.kit))
        .then((k) => live && setKit(k))
        .catch((e) => {
          console.warn("room kit failed to load; using the plain room", e);
          if (live) setKit(null);
        });
    });
    return () => {
      live = false;
    };
  }, []);

  // Scene, camera, lights and the avatar.
  useEffect(() => {
    if (!manifest || kit === undefined) return;
    const el = mount.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    // Phones and tablets: a little under their full pixel density keeps the frame rate up and the battery cool.
    renderer.setPixelRatio(Math.min(useGame.getState().controls.touch ? 1.75 : 2, window.devicePixelRatio));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envMap;
    scene.environmentIntensity = 0.25;
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 900);
    camera.position.set(0, 3.5, 6.3);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.55, -0.3);
    controls.enablePan = false;
    controls.enableDamping = true;
    controls.minDistance = 4;
    controls.maxDistance = 13;
    controls.minPolarAngle = 0.55;
    controls.maxPolarAngle = 1.32;
    controls.minAzimuthAngle = -0.75;
    controls.maxAzimuthAngle = 0.75;
    if (game) {
      // In the game one finger walks (game/touch.ts); two fingers turn and zoom the view.
      controls.touches = { ONE: -1 as unknown as THREE.TOUCH, TWO: THREE.TOUCH.DOLLY_ROTATE };
    }
    controls.update();
    const hemi = new THREE.HemisphereLight(0xfff6fb, 0xf3d6e4, 1.2);
    scene.add(hemi);
    // Rim light from behind the room, toward the camera: outlines the character like a film still.
    const rim = new THREE.DirectionalLight(0xd8ecff, 1.4);
    rim.position.set(-2, 4, -6);
    scene.add(rim);
    const sun = new THREE.DirectionalLight(0xfff1e0, 1.6);
    sun.position.set(3, 7, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -5;
    sun.shadow.camera.right = 5;
    sun.shadow.camera.top = 5;
    sun.shadow.camera.bottom = -5;
    sun.shadow.camera.far = 20;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    sun.shadow.radius = 4;
    scene.add(sun);
    scene.add(sun.target);
    const fx = createPostFx(renderer, scene, camera, pickQuality());
    setFxQuality(fx.quality);
    // Distance at which the current environment frames well; narrow screens step back from it.
    let baseDistance = 7.2;
    const frame = () => {
      const spec = envRef.current?.camera;
      if (spec) baseDistance = Math.hypot(...spec.start.map((v, i) => v - spec.target[i]));
      const offset = camera.position.clone().sub(controls.target);
      offset.setLength(
        THREE.MathUtils.clamp(baseDistance * Math.max(1, 1.25 / camera.aspect), controls.minDistance, controls.maxDistance),
      );
      camera.position.copy(controls.target).add(offset);
      controls.update();
    };
    rigRef.current = { scene, renderer, hemi, key: sun, rim, fx, camera, controls, pmrem, studio: envMap, reflections: null, frame };

    // Where a tap on the ground sends the character (open worlds): a fading ring marks it.
    const marker = new THREE.Mesh(
      new THREE.RingGeometry(0.22, 0.3, 32),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0x29e6ff).multiplyScalar(2.5), transparent: true, opacity: 0 }),
    );
    marker.rotation.x = -Math.PI / 2;
    marker.position.y = 0.04;
    scene.add(marker);
    const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    const envGroup = new THREE.Group();
    envGroupRef.current = envGroup;
    scene.add(envGroup);

    const items = new THREE.Group();
    itemsRef.current = items;
    scene.add(items);
    const shadow = blobShadow();
    scene.add(shadow);
    const effects = new Effects();
    effectsRef.current = effects;
    scene.add(effects.group);
    /** Send the character somewhere: around furniture in rooms, straight across open worlds. */
    const walkTo = (to: THREE.Vector3) => {
      const a = avatarRef.current;
      const e = envRef.current;
      if (!a || !e) return;
      if (e.route) {
        const path = e.route(a.object.position, to);
        if (!path.length) return;
        targetRef.current.copy(path.shift()!);
        pathRef.current = path;
      } else {
        targetRef.current.copy(e.clamp(to.clone()));
        pathRef.current = [];
      }
    };

    let disposed = false;
    const setAvatar = (a: Avatar) => {
      const old = avatarRef.current;
      if (old) {
        a.object.position.copy(old.object.position);
        a.object.rotation.copy(old.object.rotation);
        scene.remove(old.object);
        old.dispose();
      } else if (envRef.current?.spawnPoint) {
        // First appearance: enter at the room's spawn point.
        a.object.position.copy(envRef.current.spawnPoint());
        targetRef.current.copy(a.object.position);
      }
      avatarRef.current = a;
      // Flat 2D cut-outs would cast card-shaped shadows; they keep the soft blob shadow only.
      if (a.kind !== "animal2d" && a.kind !== "chibi2d")
        a.object.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) o.castShadow = true;
        });
      a.lookAt(camera);
      scene.add(a.object);
      setAvatarKind(a.kind);
    };
    const fromDna = appearance?.dna ? dnaLook(appearance.dna) : null;
    const species = fromDna?.species ?? FAMILY_SPECIES[familyId];
    const entry = manifest.avatars[familyId];
    if (species) {
      // Animal characters are built procedurally: no download, ready immediately.
      // Drawn as 2D layered art (a cut-out puppet facing the camera) or as the 3D placeholder.
      const look: AnimalLook = fromDna ?? {
        species,
        fur: appearance?.colors?.fur,
        accent: appearance?.colors?.accent,
        pattern: appearance?.presets?.pattern as Pattern | undefined,
      };
      const animal =
        view === "3d"
          ? createAnimalAvatar(look, { height: 0.95 })
          : view === "2d"
            ? create2DAvatar(toLook2D(look), { height: 0.95 })
            : createChibiAvatar((appearance?.dna ? dnaChibi(appearance.dna) : null) ?? toChibi(look), { height: 1.15 });
      animal.setOutfit(outfitRef.current);
      setWearing(animal.outfit.sort().join(","));
      setAvatar(animal);
    } else {
      setAvatar(placeholderAvatar());
    }
    if (generated?.status === "ready") {
      // The animal (or placeholder) above shows at once; the generated look replaces it when loaded.
      loadFactoryAvatar(generated, { height: 0.95 })
        .then((a) => (disposed ? a.dispose() : setAvatar(a)))
        .catch((e) => console.warn("generated look failed to load; keeping the default avatar", e));
    } else if (!species && entry) {
      const gestures = Object.fromEntries(
        Object.entries(entry.gestures ?? {}).map(([g, path]) => [g, resolveModelUrl(manifest, path)]),
      );
      loadVrmAvatar(resolveModelUrl(manifest, entry.model), { height: entry.height, style: entry.style, gestures })
        .then((a) => (disposed ? a.dispose() : setAvatar(a)))
        .catch((e) => {
          console.warn("avatar model failed to load; keeping placeholder", e);
          if (!disposed) setAvatarKind("placeholder-fallback");
        });
    }

    const raycaster = new THREE.Raycaster();
    const onClick = (e: MouseEvent) => {
      const a = avatarRef.current;
      if (!a) return;
      const r = renderer.domElement.getBoundingClientRect();
      raycaster.setFromCamera(
        new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1),
        camera,
      );
      if (moved > 6) return; // that was a drag to look around
      if (pad?.consumed()) return; // the thumb stick or a flick, not a tap
      if (gameRef.current?.tap(raycaster)) return; // a monster, the pet, a reward or a prop
      if (!raycaster.intersectObject(a.object, true).length) {
        const e = envRef.current;
        const hit = new THREE.Vector3();
        if ((e?.camera.follow || e?.route) && raycaster.ray.intersectPlane(ground, hit)) {
          if (e.route) {
            const path = e.route(a.object.position, hit);
            if (!path.length) return; // nowhere to stand there
            hit.copy(path[path.length - 1]);
            targetRef.current.copy(path.shift()!);
            pathRef.current = path;
          } else {
            e.clamp(hit);
            targetRef.current.copy(hit);
            pathRef.current = [];
          }
          marker.position.set(hit.x, 0.04, hit.z);
          (marker.material as THREE.MeshBasicMaterial).opacity = 1;
          setLastGesture("walk:tap");
        }
        return;
      }
      {
        // Instant, local feedback; the server's reply follows.
        gameRef.current?.heroTapped(); // a pat on the head fills Heartlight
        a.playGesture("hop");
        effects.burst("hearts", a.headTop(new THREE.Vector3()), 5);
        const dizzy = isOutfitAnimal(a) && a.faceState.dizzy;
        if (dizzy) effects.burst("sparkles", a.headTop(new THREE.Vector3()), 8);
        setLastGesture(dizzy ? "dizzy:procedural" : "hop:procedural");
        setLastEffect("hearts");
        onTapRef.current();
      }
    };
    let moved = 0;
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY };
      moved = 0;
    };
    const onMove = (e: PointerEvent) => {
      if (down) moved = Math.max(moved, Math.hypot(e.clientX - down.x, e.clientY - down.y));
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointermove", onMove);
    renderer.domElement.addEventListener("click", onClick);
    const pad = game
      ? new TouchPad(renderer.domElement, {
          canMove: () => gameRef.current?.canMove() ?? false,
          stick: (x, y) => gameRef.current?.stick(x, y),
          dash: (x, y) => {
            if (gameRef.current?.dash(x, y)) setLastGesture("dash:flick");
          },
        })
      : null;

    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      renderer.setSize(w, h);
      fx.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      frame(); // narrow (phone) views step the camera back
    };
    resize();
    window.addEventListener("resize", resize);
    // The scene also changes size without the window doing so (full-screen play, a phone turning).
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => resize());
    observer?.observe(el);

    const timer = new THREE.Timer();
    const step = new THREE.Vector3();
    const anchor = new THREE.Vector3();
    const focus = new THREE.Vector3();
    const follow = new THREE.Vector3();
    const turn = (a: Avatar, want: number, rate: number) => {
      let d = want - a.object.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      a.object.rotation.y += d * Math.min(1, rate);
    };
    renderer.setAnimationLoop((time) => {
      timer.update(time);
      const dt = Math.min(0.1, timer.getDelta());
      const elapsed = timer.getElapsed();
      const a = avatarRef.current;
      const e = envRef.current;
      if (a) {
        const pos = a.object.position;
        step.subVectors(targetRef.current, pos);
        step.y = 0;
        let dist = step.length();
        if (dist <= 0.05 && pathRef.current.length) {
          // Reached a waypoint: head for the next one.
          targetRef.current.copy(pathRef.current.shift()!);
          step.subVectors(targetRef.current, pos);
          step.y = 0;
          dist = step.length();
        }
        if (dist > 0.02) {
          // Walk at a steady pace toward the target, easing in over the last half metre.
          const ease = pathRef.current.length ? 1 : Math.min(1, 0.35 + dist);
          pos.addScaledVector(step, Math.min(dist, dt * 1.7 * ease) / dist);
          turn(a, Math.atan2(step.x, step.z), dt * 7);
        } else {
          // Settle facing the camera.
          turn(a, Math.atan2(camera.position.x - pos.x, camera.position.z - pos.z), dt * 2.5);
        }
        a.update(dt);
        shadow.position.x = pos.x;
        shadow.position.z = pos.z;
        // Keep the speech bubble pinned above the head.
        const b = bubbleRef.current;
        if (b) {
          a.headTop(anchor).project(camera);
          b.style.left = `${((anchor.x + 1) / 2) * el.clientWidth}px`;
          b.style.top = `${((1 - anchor.y) / 2) * el.clientHeight}px`;
          b.dataset.visible = String(performance.now() < bubbleUntil.current);
        }
      }
      if (a && e) {
        focus.copy(a.object.position);
        if (e.camera.follow) {
          // Open worlds: the camera glides after the character; the key light's shadows follow.
          follow.set(focus.x, e.camera.target[1], focus.z).sub(controls.target).multiplyScalar(Math.min(1, dt * 3));
          controls.target.add(follow);
          camera.position.add(follow);
          sun.position.set(focus.x + 6, 14, focus.z + 8);
          sun.target.position.copy(focus);
        }
      }
      e?.update?.(dt, elapsed, focus);
      const ring = marker.material as THREE.MeshBasicMaterial;
      if (ring.opacity > 0) ring.opacity = Math.max(0, ring.opacity - dt * 0.9);
      effects.update(dt);
      gameRef.current?.update(dt);
      controls.update();
      fx.render();
    });
    if (game) {
      gameRef.current = new GameLayer({
        scene,
        camera,
        effects,
        avatar: () => avatarRef.current,
        env: () => envRef.current,
        items: () => itemsRef.current,
        walkTo,
        stop: () => {
          const a = avatarRef.current;
          if (a) targetRef.current.copy(a.object.position);
          pathRef.current = [];
        },
        teleport: (p) => {
          const a = avatarRef.current;
          if (a) a.object.position.copy(p);
          targetRef.current.copy(p);
          pathRef.current = [];
        },
        canvas: renderer.domElement,
        moving: () => {
          const a = avatarRef.current;
          if (!a) return false;
          return pathRef.current.length > 0 || Math.hypot(targetRef.current.x - a.object.position.x, targetRef.current.z - a.object.position.z) > 0.05;
        },
        snapshot: () => {
          // Draw a fresh frame and read it back in the same task (no preserveDrawingBuffer needed).
          fx.render();
          try {
            return renderer.domElement.toDataURL("image/jpeg", 0.9);
          } catch {
            return null;
          }
        },
      });
      if (envRef.current) gameRef.current.setEnvironment(envSkuRef.current);
    }
    return () => {
      disposed = true;
      gameRef.current?.dispose();
      gameRef.current = null;
      renderer.setAnimationLoop(null);
      window.removeEventListener("resize", resize);
      observer?.disconnect();
      pad?.dispose();
      renderer.domElement.removeEventListener("click", onClick);
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointermove", onMove);
      controls.dispose();
      marker.geometry.dispose();
      (marker.material as THREE.Material).dispose();
      rigRef.current?.reflections?.dispose();
      envMap.dispose();
      pmrem.dispose();
      envGroupRef.current = null;
      avatarRef.current?.dispose();
      avatarRef.current = null;
      effectsRef.current = null;
      fx.dispose();
      (scene.background as THREE.Texture | null)?.dispose?.();
      rigRef.current = null;
      renderer.dispose();
      el.removeChild(renderer.domElement);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manifest, kit === undefined, familyId, JSON.stringify(appearance ?? null), generated?.id, generated?.status, view, game]);

  // The 3D room: rebuilt when its size or the kit changes; the character is put inside it.
  const [roomW, roomD] = room?.size_m ?? [6, 6];
  const envSku = room?.environment;
  envSkuRef.current = envSku ?? undefined;
  useEffect(() => {
    const group = envGroupRef.current;
    if (!group || kit === undefined) return;
    const e = buildWorld(environmentFor(envSku), roomW, roomD, kit, view === "chibi" ? "v2" : "v1");
    group.add(e.object);
    envRef.current = e;
    // The environment's mood sets the lights, the backdrop and how much things glow.
    const rig = rigRef.current;
    if (rig) {
      const m = e.mood;
      rig.hemi.color.setHex(m.hemi.sky);
      rig.hemi.groundColor.setHex(m.hemi.ground);
      rig.hemi.intensity = m.hemi.intensity;
      rig.key.color.setHex(m.key.color);
      rig.key.intensity = m.key.intensity;
      rig.rim.color.setHex(m.rim.color);
      rig.rim.intensity = m.rim.intensity;
      rig.scene.environmentIntensity = m.ambient;
      rig.renderer.toneMappingExposure = m.exposure;
      (rig.scene.background as THREE.Texture | null)?.dispose?.();
      rig.scene.background = gradientTexture(m.backdrop);
      rig.fx.setBloom(m.bloom);
      rig.scene.fog = e.fog ?? null;
      // Camera framing for this environment.
      const cam = e.camera;
      rig.camera.fov = cam.fov;
      rig.camera.updateProjectionMatrix();
      rig.controls.minDistance = cam.minDistance;
      rig.controls.maxDistance = cam.maxDistance;
      rig.controls.minPolarAngle = cam.minPolar;
      rig.controls.maxPolarAngle = cam.maxPolar;
      rig.controls.minAzimuthAngle = cam.azimuth ? cam.azimuth[0] : -Infinity;
      rig.controls.maxAzimuthAngle = cam.azimuth ? cam.azimuth[1] : Infinity;
      rig.controls.target.set(...cam.target);
      rig.camera.position.set(...cam.start);
      rig.frame();
      const shadowSpan = cam.follow ? 9 : 5;
      Object.assign(rig.key.shadow.camera, { left: -shadowSpan, right: shadowSpan, top: shadowSpan, bottom: -shadowSpan, far: 40 });
      rig.key.shadow.camera.updateProjectionMatrix();
      if (!cam.follow) {
        rig.key.position.set(3, 7, 5);
        rig.key.target.position.set(0, 0, 0);
      }
      // Glossy streets reflect the neon: capture the surroundings into the environment map.
      rig.reflections?.dispose();
      rig.reflections = null;
      rig.scene.environment = rig.studio;
      if (e.reflections) {
        const cubeTarget = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
        const cubeCam = new THREE.CubeCamera(0.5, 600, cubeTarget);
        cubeCam.position.set(0, 2.5, 0);
        rig.scene.environment = null;
        cubeCam.update(rig.renderer, rig.scene);
        rig.reflections = rig.pmrem.fromCubemap(cubeTarget.texture).texture;
        cubeTarget.dispose();
        rig.scene.environment = rig.reflections;
      }
    }
    // Rooms have an entrance: start the character there.
    const a0 = avatarRef.current;
    if (a0 && e.spawnPoint) {
      a0.object.position.copy(e.spawnPoint());
      targetRef.current.copy(a0.object.position);
      pathRef.current = [];
    }
    setEnv(e);
    gameRef.current?.setEnvironment(envSku);
    return () => {
      group.remove(e.object);
      e.dispose();
      if (envRef.current === e) envRef.current = null;
      setEnv(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kit, roomW, roomD, envSku, view, manifest, familyId, JSON.stringify(appearance ?? null), generated?.id, generated?.status]);

  // Walking rules follow the server's view of the room (placements and colliders).
  useEffect(() => {
    env?.setScene?.(scene ?? null);
  }, [env, scene]);

  // Room items: real models where the manifest has one, placeholders otherwise.
  useEffect(() => {
    const group = itemsRef.current;
    if (!group || !room || !manifest || !env) return;
    let live = true;
    const stats = { models: 0, placeholders: 0 };
    Promise.all(
      room.items.map(async (it) => {
        const entry = manifest.items[it.sku];
        let obj: THREE.Object3D;
        const own = env.itemProp?.(it.sku);
        const kitPiece = own ?? (entry?.model.startsWith("kit:") ? env.piece(entry.model.slice(4)) : undefined);
        if (kitPiece) {
          obj = kitPiece;
          stats.models++;
        } else if (entry && !entry.model.startsWith("kit:")) {
          try {
            obj = await loadItemModel(resolveModelUrl(manifest, entry.model), entry);
            stats.models++;
          } catch (e) {
            console.warn(`model for ${it.sku} failed; using placeholder`, e);
            obj = placeholderItem(it.sku);
            stats.placeholders++;
          }
        } else {
          obj = placeholderItem(it.sku);
          stats.placeholders++;
        }
        const holder = new THREE.Group();
        holder.add(obj);
        const spread = env.itemSpread ?? 1;
        holder.position.set(it.x * spread, 0, it.z * spread);
        holder.rotation.y = THREE.MathUtils.degToRad(it.rotation_deg);
        holder.userData = { id: it.id, sku: it.sku };
        return holder;
      }),
    ).then((objs) => {
      if (!live) return;
      group.clear();
      group.add(...objs);
      setItemStats(stats);
    });
    return () => {
      live = false;
    };
  }, [room, manifest, env]);

  useEffect(() => {
    const action = snapshot?.current_action;
    const item = room?.items.find((i) => i.id === action?.target_id);
    const spread = envRef.current?.itemSpread ?? 1;
    // Stand just in front of the item the character is using.
    const goal = new THREE.Vector3(item ? item.x * spread * 0.85 : 0, 0, item ? item.z * spread * 0.85 + 0.6 : 0.6);
    const e = envRef.current;
    const from = avatarRef.current?.object.position;
    if (e?.route && from) {
      // Walk around furniture to the free spot nearest the item.
      const path = e.route(from, goal);
      if (path.length) {
        targetRef.current.copy(path.shift()!);
        pathRef.current = path;
      }
    } else {
      targetRef.current.copy(goal);
      e?.clamp(targetRef.current);
      pathRef.current = [];
    }
    if (action) burst(burstFor({ action: action.action }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot, room, env]);

  useEffect(() => {
    const a = avatarRef.current;
    if (!a || !isOutfitAnimal(a)) return;
    a.setOutfit(outfit ?? []);
    setWearing(a.outfit.sort().join(","));
  }, [JSON.stringify(outfit ?? [])]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!emotion) return;
    avatarRef.current?.setEmotion(emotion.value);
    burst(burstFor({ emotion: emotion.value }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emotion]);

  useEffect(() => {
    const a = avatarRef.current;
    if (!gesture || !a || gesture.value === "none") return;
    setLastGesture(`${gesture.value}:${a.playGesture(gesture.value)}`);
  }, [gesture]);

  useEffect(() => {
    if (!speech?.value) return;
    const seconds = Math.min(6, 1.2 + [...speech.value].length * 0.06);
    setBubble(speech.value);
    bubbleUntil.current = performance.now() + (seconds + 2.5) * 1000;
    avatarRef.current?.speak(seconds);
  }, [speech]);

  useEffect(() => {
    if (!talk?.seconds) return;
    // Lip flaps follow the voice; keep the bubble up until the line has been said.
    avatarRef.current?.speak(talk.seconds);
    bubbleUntil.current = Math.max(bubbleUntil.current, performance.now() + (talk.seconds + 1.5) * 1000);
  }, [talk]);

  useEffect(() => {
    avatarRef.current?.setTone?.(tone?.energy ?? "mid");
  }, [tone, avatarKind]);

  return (
    <div
      ref={mount}
      className={full ? "scene full" : "scene"}
      data-avatar={avatarKind}
      data-environment={env ? (room?.environment ?? DEFAULT_ENVIRONMENT) : ""}
      data-fx={fxQuality}
      data-outfit={wearing}
      data-gesture={lastGesture}
      data-tone={tone ? `${tone.energy}:${tone.vibe}:${tone.feeling}` : ""}
      data-talk={talk ? `${talk.via}:${talk.seconds.toFixed(2)}` : ""}
      data-effect={lastEffect}
      data-items-models={itemStats.models}
      data-items-placeholders={itemStats.placeholders}
      data-game={game ? "on" : "off"}
    >
      <div ref={bubbleRef} className={`speech-bubble tone-${tone?.energy ?? "mid"}`} data-visible="false" aria-live="polite">
        {bubble}
      </div>
      {overlay}
    </div>
  );
}

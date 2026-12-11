import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { FactoryJob, RoomOut, StateSnapshot } from "../api/client";
import { createAnimalAvatar, FAMILY_SPECIES, type AnimalAvatar, type Pattern } from "./animal";
import { loadVrmAvatar, placeholderAvatar, type Avatar } from "./avatar";
import { loadFactoryAvatar } from "./factoryAvatar";
import { Effects, burstFor } from "./effects";
import {
  buildEnvironment,
  environmentFor,
  gradientTexture,
  loadKit,
  type Environment,
  type Kit,
} from "./environment";
import { createPostFx, pickQuality, type PostFx } from "./postfx";
import { loadItemModel, loadManifest, resolveModelUrl, type ModelManifest } from "./models";

/** Pastel palette for placeholder props. */
const ITEM_COLORS: Record<string, number> = {
  bed_basic: 0xa8d8ff, chair_wood: 0xf5c99b, book_picture: 0xffe08a, ball_red: 0xff8fa3,
  sofa_cloud: 0xe8f1ff, lamp_moon: 0xfff4b8, novel_stars: 0xb9a8ff,
};

type Stamped = { value: string; at: number } | null | undefined;

/** Procedural animals draw wearables and track taps; parts and generated avatars do not. */
const isOutfitAnimal = (a: Avatar): a is AnimalAvatar => "setOutfit" in a && "faceState" in a;

interface Props {
  room: RoomOut | null;
  snapshot: StateSnapshot | null;
  familyId?: string;
  /** Character appearance (animal fur colours and pattern). */
  appearance?: { presets?: Record<string, string>; colors?: Record<string, string> } | null;
  /** Equipped wearables (catalog SKUs), drawn on animal characters. */
  outfit?: string[];
  /** A finished Character Factory job: the character's look generated from the owner's photo. */
  generated?: FactoryJob | null;
  /** Latest reply's emotion / gesture / speech; each new `at` triggers once. */
  emotion?: Stamped;
  gesture?: Stamped;
  speech?: Stamped;
  onTap: () => void;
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
  onTap,
}: Props) {
  const mount = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef(new THREE.Vector3());
  const itemsRef = useRef<THREE.Group | null>(null);
  const envGroupRef = useRef<THREE.Group | null>(null);
  const rigRef = useRef<{
    scene: THREE.Scene;
    renderer: THREE.WebGLRenderer;
    hemi: THREE.HemisphereLight;
    key: THREE.DirectionalLight;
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
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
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
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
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
    const fx = createPostFx(renderer, scene, camera, pickQuality());
    setFxQuality(fx.quality);
    rigRef.current = { scene, renderer, hemi, key: sun, rim, fx };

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

    let disposed = false;
    const setAvatar = (a: Avatar) => {
      const old = avatarRef.current;
      if (old) {
        a.object.position.copy(old.object.position);
        a.object.rotation.copy(old.object.rotation);
        scene.remove(old.object);
        old.dispose();
      }
      avatarRef.current = a;
      a.object.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) o.castShadow = true;
      });
      a.lookAt(camera);
      scene.add(a.object);
      setAvatarKind(a.kind);
    };
    const species = FAMILY_SPECIES[familyId];
    const entry = manifest.avatars[familyId];
    if (species) {
      // Animal characters are built procedurally: no download, ready immediately.
      const animal = createAnimalAvatar(
        {
          species,
          fur: appearance?.colors?.fur,
          accent: appearance?.colors?.accent,
          pattern: appearance?.presets?.pattern as Pattern | undefined,
        },
        { height: 0.95 },
      );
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
      if (raycaster.intersectObject(a.object, true).length) {
        // Instant, local feedback; the server's reply follows.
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

    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      renderer.setSize(w, h);
      fx.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      // Frame the whole room: narrow (phone) views step the camera back.
      const offset = camera.position.clone().sub(controls.target);
      offset.setLength(THREE.MathUtils.clamp(7.2 * Math.max(1, 1.25 / camera.aspect), 4, 13));
      camera.position.copy(controls.target).add(offset);
      controls.update();
    };
    resize();
    window.addEventListener("resize", resize);

    const timer = new THREE.Timer();
    const step = new THREE.Vector3();
    const anchor = new THREE.Vector3();
    renderer.setAnimationLoop((time) => {
      timer.update(time);
      const dt = Math.min(0.1, timer.getDelta());
      const a = avatarRef.current;
      if (a) {
        const pos = a.object.position;
        step.subVectors(targetRef.current, pos);
        if (step.lengthSq() > 0.0004) {
          // Walk toward the target and face the direction of travel.
          pos.addScaledVector(step, Math.min(1, dt * 1.5));
          const want = Math.atan2(step.x, step.z);
          let d = want - a.object.rotation.y;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          a.object.rotation.y += d * Math.min(1, dt * 6);
        } else {
          a.object.rotation.y *= 1 - Math.min(1, dt * 2); // settle facing the camera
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
      effects.update(dt);
      controls.update();
      fx.render();
    });
    return () => {
      disposed = true;
      renderer.setAnimationLoop(null);
      window.removeEventListener("resize", resize);
      renderer.domElement.removeEventListener("click", onClick);
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointermove", onMove);
      controls.dispose();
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
  }, [manifest, kit === undefined, familyId, JSON.stringify(appearance ?? null), generated?.id, generated?.status]);

  // The 3D room: rebuilt when its size or the kit changes; the character is put inside it.
  const [roomW, roomD] = room?.size_m ?? [6, 6];
  const envSku = room?.environment;
  useEffect(() => {
    const group = envGroupRef.current;
    if (!group || kit === undefined) return;
    const e = buildEnvironment(roomW, roomD, kit, environmentFor(envSku));
    group.add(e.object);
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
    }
    setEnv(e);
    return () => {
      group.remove(e.object);
      e.dispose();
      setEnv(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kit, roomW, roomD, envSku, manifest, familyId, JSON.stringify(appearance ?? null), generated?.id, generated?.status]);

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
        const kitPiece = entry?.model.startsWith("kit:") ? env.piece(entry.model.slice(4)) : undefined;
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
        holder.position.set(it.x, 0, it.z);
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
    targetRef.current.set(item ? item.x * 0.8 : 0, 0, item ? item.z * 0.8 + 0.4 : 0.6);
    envRef.current?.clamp(targetRef.current);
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

  return (
    <div
      ref={mount}
      className="scene"
      data-avatar={avatarKind}
      data-environment={env ? (room?.environment ?? "env_cozy_room") : ""}
      data-fx={fxQuality}
      data-outfit={wearing}
      data-gesture={lastGesture}
      data-effect={lastEffect}
      data-items-models={itemStats.models}
      data-items-placeholders={itemStats.placeholders}
    >
      <div ref={bubbleRef} className="speech-bubble" data-visible="false" aria-live="polite">
        {bubble}
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { RoomOut, StateSnapshot } from "../api/client";
import { loadVrmAvatar, placeholderAvatar, type Avatar } from "./avatar";
import { loadItemModel, loadManifest, resolveModelUrl, type ModelManifest } from "./models";

const ITEM_COLORS: Record<string, number> = {
  bed_basic: 0x9ec5fe, chair_wood: 0xc49a6c, book_picture: 0xf6d365, ball_red: 0xe5534b,
  sofa_cloud: 0xdde7f0, lamp_moon: 0xfff1a8, novel_stars: 0x6b5bd6,
};

interface Props {
  room: RoomOut | null;
  snapshot: StateSnapshot | null;
  familyId?: string;
  /** Emotion of the latest reply; changes trigger an expression. */
  emotion?: { value: string; at: number } | null;
  /** Gesture of the latest reply; each new `at` plays it once. */
  gesture?: { value: string; at: number } | null;
  onTap: () => void;
}

function placeholderItem(sku: string): THREE.Object3D {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.6, 0.4, 0.6),
    new THREE.MeshToonMaterial({ color: ITEM_COLORS[sku] ?? 0xcccccc }),
  );
  mesh.position.y = 0.2;
  return mesh;
}

/**
 * Presentation only: the server decides what the character does; we animate toward it.
 * Load state is exposed as data attributes (data-avatar, data-items-*) for tests and debugging.
 */
export function RoomScene({ room, snapshot, familyId = "chibi_human_v1", emotion, gesture, onTap }: Props) {
  const mount = useRef<HTMLDivElement>(null);
  const targetRef = useRef(new THREE.Vector3());
  const itemsRef = useRef<THREE.Group | null>(null);
  const floorRef = useRef<THREE.Mesh | null>(null);
  const avatarRef = useRef<Avatar | null>(null);
  const onTapRef = useRef(onTap);
  onTapRef.current = onTap;
  const [manifest, setManifest] = useState<ModelManifest | null>(null);
  const [avatarKind, setAvatarKind] = useState("loading");
  const [lastGesture, setLastGesture] = useState("");
  const [itemStats, setItemStats] = useState({ models: 0, placeholders: 0 });

  useEffect(() => {
    let live = true;
    loadManifest().then((m) => live && setManifest(m));
    return () => {
      live = false;
    };
  }, []);

  // Scene, camera, lights and the avatar.
  useEffect(() => {
    if (!manifest) return;
    const el = mount.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xfdf6ee);
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(0, 3.4, 5.4);
    camera.lookAt(0, 0.4, -0.4);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd8c8b8, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(3, 6, 4);
    scene.add(sun);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshToonMaterial({ color: 0xf0dcc4 }));
    floor.rotation.x = -Math.PI / 2;
    floor.scale.set(6, 6, 1);
    floorRef.current = floor;
    scene.add(floor);
    const items = new THREE.Group();
    itemsRef.current = items;
    scene.add(items);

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
      a.lookAt(camera);
      scene.add(a.object);
      setAvatarKind(a.kind);
    };
    setAvatar(placeholderAvatar());
    const entry = manifest.avatars[familyId];
    if (entry) {
      const gestures = Object.fromEntries(
        Object.entries(entry.gestures ?? {}).map(([g, path]) => [g, resolveModelUrl(manifest, path)]),
      );
      loadVrmAvatar(resolveModelUrl(manifest, entry.model), { height: entry.height, gestures })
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
      if (raycaster.intersectObject(a.object, true).length) onTapRef.current();
    };
    renderer.domElement.addEventListener("click", onClick);

    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener("resize", resize);

    const timer = new THREE.Timer();
    const step = new THREE.Vector3();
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
      }
      renderer.render(scene, camera);
    });
    return () => {
      disposed = true;
      renderer.setAnimationLoop(null);
      window.removeEventListener("resize", resize);
      renderer.domElement.removeEventListener("click", onClick);
      avatarRef.current?.dispose();
      avatarRef.current = null;
      renderer.dispose();
      el.removeChild(renderer.domElement);
    };
  }, [manifest, familyId]);

  // Room items: real models where the manifest has one, placeholders otherwise.
  useEffect(() => {
    const group = itemsRef.current;
    if (!group || !room || !manifest) return;
    let live = true;
    const [w, d] = room.size_m;
    floorRef.current?.scale.set(w, d, 1);
    const stats = { models: 0, placeholders: 0 };
    Promise.all(
      room.items.map(async (it) => {
        const entry = manifest.items[it.sku];
        let obj: THREE.Object3D;
        if (entry) {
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
        obj.position.x = it.x;
        obj.position.z = it.z;
        obj.rotation.y = THREE.MathUtils.degToRad(it.rotation_deg);
        obj.userData = { id: it.id, sku: it.sku };
        return obj;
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
  }, [room, manifest]);

  useEffect(() => {
    const target = snapshot?.current_action?.target_id;
    const item = room?.items.find((i) => i.id === target);
    targetRef.current.set(item ? item.x * 0.8 : 0, 0, item ? item.z * 0.8 + 0.4 : 0);
  }, [snapshot, room]);

  useEffect(() => {
    if (emotion) avatarRef.current?.setEmotion(emotion.value);
  }, [emotion]);

  useEffect(() => {
    const a = avatarRef.current;
    if (!gesture || !a || gesture.value === "none") return;
    setLastGesture(`${gesture.value}:${a.playGesture(gesture.value)}`);
  }, [gesture]);

  return (
    <div
      ref={mount}
      className="scene"
      data-avatar={avatarKind}
      data-gesture={lastGesture}
      data-items-models={itemStats.models}
      data-items-placeholders={itemStats.placeholders}
    />
  );
}

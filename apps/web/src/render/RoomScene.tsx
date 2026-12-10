import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { RoomOut, StateSnapshot } from "../api/client";
import { placeholderAvatar } from "./avatar";

const ITEM_COLORS: Record<string, number> = {
  bed_basic: 0x9ec5fe, chair_wood: 0xc49a6c, book_picture: 0xf6d365, ball_red: 0xe5534b,
  sofa_cloud: 0xdde7f0, lamp_moon: 0xfff1a8, novel_stars: 0x6b5bd6,
};

interface Props {
  room: RoomOut | null;
  snapshot: StateSnapshot | null;
  onTap: () => void;
}

/** Presentation only: the server decides what the character does; we animate toward it. */
export function RoomScene({ room, snapshot, onTap }: Props) {
  const mount = useRef<HTMLDivElement>(null);
  const targetRef = useRef(new THREE.Vector3());
  const itemsRef = useRef<THREE.Group | null>(null);

  useEffect(() => {
    const el = mount.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xfdf6ee);
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    camera.position.set(0, 6, 7.5);
    camera.lookAt(0, 0.5, 0);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd8c8b8, 1.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.2);
    sun.position.set(3, 6, 4);
    scene.add(sun);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshToonMaterial({ color: 0xf0dcc4 }));
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    const items = new THREE.Group();
    itemsRef.current = items;
    scene.add(items);
    const avatar = placeholderAvatar();
    scene.add(avatar.object);

    const raycaster = new THREE.Raycaster();
    const onClick = (e: MouseEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      raycaster.setFromCamera(
        new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1),
        camera,
      );
      if (raycaster.intersectObject(avatar.object, true).length) onTap();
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

    const clock = new THREE.Clock();
    renderer.setAnimationLoop(() => {
      const dt = Math.min(0.1, clock.getDelta());
      const pos = avatar.object.position;
      pos.lerp(targetRef.current, Math.min(1, dt * 1.5)); // walk toward the target object
      avatar.update(dt);
      renderer.render(scene, camera);
    });
    return () => {
      renderer.setAnimationLoop(null);
      window.removeEventListener("resize", resize);
      renderer.domElement.removeEventListener("click", onClick);
      renderer.dispose();
      el.removeChild(renderer.domElement);
    };
  }, [onTap]);

  useEffect(() => {
    const group = itemsRef.current;
    if (!group || !room) return;
    group.clear();
    for (const it of room.items) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.6, 0.4, 0.6),
        new THREE.MeshToonMaterial({ color: ITEM_COLORS[it.sku] ?? 0xcccccc }),
      );
      mesh.position.set(it.x, 0.2, it.z);
      mesh.userData.id = it.id;
      group.add(mesh);
    }
  }, [room]);

  useEffect(() => {
    const target = snapshot?.current_action?.target_id;
    const item = room?.items.find((i) => i.id === target);
    targetRef.current.set(item ? item.x * 0.8 : 0, 0, item ? item.z * 0.8 + 0.4 : 0);
  }, [snapshot, room]);

  return <div ref={mount} className="scene" />;
}

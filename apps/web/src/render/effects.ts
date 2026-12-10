/**
 * Little particle bursts (hearts, sparkles, notes) drawn on canvas: no image assets to license.
 * Pure presentation; `burstFor` decides which effect fits a reply or an action.
 */
import * as THREE from "three";

export type EffectKind = "hearts" | "sparkles" | "notes" | "question";

const COLORS: Record<EffectKind, string[]> = {
  hearts: ["#ff6fa5", "#ff9cc2", "#ff4f8b"],
  sparkles: ["#ffd84f", "#fff2a8", "#9fe3ff"],
  notes: ["#8f7bff", "#6fc3ff", "#ff8fd0"],
  question: ["#7bc8ff"],
};

function drawShape(ctx: CanvasRenderingContext2D, kind: EffectKind, color: string) {
  ctx.fillStyle = color;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 6;
  ctx.beginPath();
  if (kind === "hearts") {
    ctx.moveTo(64, 108);
    ctx.bezierCurveTo(10, 70, 12, 22, 44, 22);
    ctx.bezierCurveTo(56, 22, 62, 30, 64, 38);
    ctx.bezierCurveTo(66, 30, 72, 22, 84, 22);
    ctx.bezierCurveTo(116, 22, 118, 70, 64, 108);
  } else if (kind === "sparkles") {
    for (let i = 0; i < 8; i++) {
      const r = i % 2 ? 16 : 54;
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
      ctx.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
    }
  } else if (kind === "notes") {
    ctx.ellipse(44, 92, 20, 15, -0.4, 0, Math.PI * 2);
    ctx.rect(58, 24, 9, 68);
    ctx.moveTo(58, 24);
    ctx.lineTo(98, 34);
    ctx.lineTo(98, 50);
    ctx.lineTo(67, 42);
  } else {
    ctx.font = "bold 104px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeText("?", 64, 70);
    ctx.fillText("?", 64, 70);
    return;
  }
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
}

const textureCache = new Map<string, THREE.Texture>();
function texture(kind: EffectKind, color: string): THREE.Texture {
  const key = `${kind}:${color}`;
  let tex = textureCache.get(key);
  if (!tex) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (ctx) drawShape(ctx, kind, color);
    tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    textureCache.set(key, tex);
  }
  return tex;
}

interface Particle {
  sprite: THREE.Sprite;
  velocity: THREE.Vector3;
  age: number;
  life: number;
  size: number;
}

export class Effects {
  readonly group = new THREE.Group();
  private particles: Particle[] = [];

  burst(kind: EffectKind, at: THREE.Vector3, count = kind === "question" ? 1 : 7): void {
    const colors = COLORS[kind];
    for (let i = 0; i < count; i++) {
      const material = new THREE.SpriteMaterial({
        map: texture(kind, colors[i % colors.length]),
        transparent: true,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.position.copy(at);
      const spread = count === 1 ? 0 : 0.9;
      const velocity = new THREE.Vector3(
        (Math.random() - 0.5) * spread,
        0.7 + Math.random() * 0.5,
        (Math.random() - 0.5) * spread * 0.5,
      );
      const size = kind === "question" ? 0.28 : 0.12 + Math.random() * 0.08;
      sprite.scale.setScalar(0.001);
      this.group.add(sprite);
      this.particles.push({ sprite, velocity, age: -i * 0.05, life: 1.3 + Math.random() * 0.4, size });
    }
  }

  update(dt: number): void {
    this.particles = this.particles.filter((p) => {
      p.age += dt;
      if (p.age < 0) return true;
      const k = p.age / p.life;
      if (k >= 1) {
        this.group.remove(p.sprite);
        p.sprite.material.dispose();
        return false;
      }
      p.sprite.position.addScaledVector(p.velocity, dt);
      p.velocity.multiplyScalar(1 - dt * 1.5);
      // Pop in, float, fade out, with a little wobble.
      const pop = k < 0.15 ? Math.sin((k / 0.15) * Math.PI * 0.6) * 1.25 : 1;
      p.sprite.scale.setScalar(p.size * pop);
      p.sprite.material.rotation = Math.sin(p.age * 6) * 0.25;
      p.sprite.material.opacity = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      return true;
    });
  }

  get active(): number {
    return this.particles.length;
  }
}

/** Which burst (if any) suits a reply's emotion / gesture or the character's action. */
export function burstFor(input: { emotion?: string; gesture?: string; action?: string }): EffectKind | null {
  if (input.action === "dance" || input.action === "play") return "notes";
  if (input.gesture === "laugh" || input.emotion === "joy") return "hearts";
  if (input.emotion === "curious" || input.gesture === "think") return "question";
  if (input.emotion === "surprise" || input.gesture === "wave") return "sparkles";
  return null;
}

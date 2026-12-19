/**
 * Sparkle Quest in the 3D scene: the Grumbles (monsters) of the open worlds, the pet, spells, rewards and
 * magic on furniture. It sits on top of the room/world renderer (RoomScene) through a small host interface
 * and keeps the HUD state in the game store. The rules (numbers) are in rules.ts; the design is
 * docs/v2_game.md.
 */
import * as THREE from "three";
import type { Avatar } from "../render/avatar";
import { cardTexture, faceCamera, opaqueAt, type CardArt, type Owned } from "../render/cozyRoom25d";
import type { Effects } from "../render/effects";
import type { Environment } from "../render/environment";
import { monsterArt, PICKUP_ART, petArt, type Face } from "./art";
import {
  BOSS,
  bossHp,
  CHARGE,
  COMBO_WINDOW,
  comboMultiplier,
  type Drop,
  HURT_GRACE,
  levelFor,
  LUCKY,
  MANA_REGEN,
  maxHearts,
  maxMana,
  monsterHp,
  type MonsterKind,
  petLevel,
  petSkills,
  rng,
  rollDrops,
  SCORE,
  SPELLS,
  spellDamage,
  type SpellId,
  spellsAt,
  STARS_TO_WIN,
  worldRules,
  type WorldRules,
} from "./rules";
import { StoryDirector } from "./director";
import { playSfx } from "./sfx";
import { HEART, petHatched } from "./story";
import { useGame } from "./store";

export interface GameHost {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  effects: Effects;
  avatar(): Avatar | null;
  env(): Environment | null;
  /** Room furniture and toys (each child is a holder with userData.sku). */
  items(): THREE.Object3D | null;
  walkTo(p: THREE.Vector3): void;
  stop(): void;
  teleport(p: THREE.Vector3): void;
  /** The scene's canvas (the story greys it out while a place is hushed). */
  canvas?: HTMLCanvasElement;
  /** A picture of the scene right now (data: URL), for postcards. */
  snapshot?(): string | null;
  /** The character is still walking to a tapped spot (auto-cast waits until they stand still). */
  moving?(): boolean;
}

/** One-thumb play (game/touch.ts): dash speed, length and rest, and how long to stand before auto-casting. */
export const DASH = { speed: 9, seconds: 0.2, rest: 0.7, grace: 0.45 };
export const AUTO_CAST_AFTER = 0.18;
/** Metres around a Grumble's middle that still count as tapping it (fingers are bigger than cursors). */
export const TAP_SLACK = 0.55;

/** A short buzz on phones that can (Android); quiet when sounds are off. */
export function buzz(ms: number): void {
  if (!useGame.getState().sfx) return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* no vibration here */
  }
}

interface Monster {
  kind: MonsterKind;
  boss: boolean;
  lucky: boolean;
  root: THREE.Group;
  card: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  faces: Record<Face, Promise<THREE.Texture>>;
  face: Face;
  faceUntil: number;
  hp: number;
  max: number;
  size: number;
  h: number;
  state: "spawn" | "wander" | "chase" | "windup" | "dash" | "rest" | "flee" | "calm";
  t: number;
  goal: THREE.Vector3;
  dash: THREE.Vector3;
  frozen: number;
  flash: number;
  hop: number;
  age: number;
  bar: THREE.Sprite;
  barCanvas: HTMLCanvasElement;
  barTex: THREE.CanvasTexture;
  bubble: THREE.Sprite | null;
  slamAt: number;
  summonAt: number;
  lastSide: number;
}

interface Pickup {
  type: Drop;
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  state: "fly" | "rest" | "home";
  age: number;
  bounced: boolean;
}

interface Bolt {
  sprite: THREE.Sprite;
  from: THREE.Vector3;
  target: () => THREE.Vector3 | null;
  speed: number;
  trail: number;
  onHit: (at: THREE.Vector3) => void;
  color: string;
}

interface Fade {
  obj: THREE.Object3D;
  mat: THREE.Material & { opacity: number };
  t: number;
  life: number;
  vel?: THREE.Vector3;
  grow?: number;
  dispose?: () => void;
}

interface PropAnim {
  prop: THREE.Object3D;
  card: THREE.Object3D | null;
  kind: "float" | "bounce" | "wobble";
  t: number;
  life: number;
  y0: number;
}

const UNIT = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
const UP = new THREE.Vector3(0, 1, 0);
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const day = () => Math.floor(Date.now() / 86_400_000);

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (g) draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let active: GameLayer | null = null;
/** The game running in the scene on this page (the HUD's buttons talk to it). */
export const activeGame = () => active;

export class GameLayer {
  readonly group = new THREE.Group();
  private owned: Owned[] = [];
  private host: GameHost;
  private world: WorldRules | undefined;
  private sku: string | null = null;
  private monsters: Monster[] = [];
  private pickups: Pickup[] = [];
  private bolts: Bolt[] = [];
  private fades: Fade[] = [];
  private props: PropAnim[] = [];
  private slams: { at: THREE.Vector3; until: number }[] = [];
  /** A King remembers how cheered-up he was if the character naps (per world, for this visit). */
  private bossLeft = new Map<string, number>();
  private pet: { id: string; root: THREE.Group; card: THREE.Mesh; mat: THREE.MeshBasicMaterial; normal: Promise<THREE.Texture>; happy: Promise<THREE.Texture>; happyUntil: number; attackAt: number; shieldAt: number; t: number; lastSide: number } | null = null;
  private random = rng(Date.now() & 0xffff);
  private now = 0;
  private spawnAt = 0;
  private graceUntil = 0;
  private comboUntil = 0;
  private chain = 0;
  private mana: number;
  private manaShown = -1;
  private dirty = false;
  private savedAt = 0;
  private pending: { spell: SpellId; target: Monster } | null = null;
  private keys = new Set<string>();
  private keyWalking = false;
  /** The thumb stick's push, screen space (x right, y down), length 0..1. */
  private stickV = { x: 0, y: 0 };
  /** The Grumble the player tapped: auto-cast aims at it while it is in range. */
  private lock: Monster | null = null;
  private stillFor = 0;
  private dashLeft = 0;
  private dashDir = new THREE.Vector3();
  private dashReady = 0;
  private heroShown = 0;
  private faintedAt = 0;
  private sceneryCool = new Map<string, number>();
  private chestOpened = new Set<string>();
  private lamps = new Map<THREE.Object3D, THREE.Sprite>();
  private tex: Record<"glow" | "bubble" | "shadow" | "puff" | "ring", THREE.Texture>;
  private shadowMat: THREE.MeshBasicMaterial;
  private textCache = new Map<string, THREE.CanvasTexture>();
  private unsub: () => void;
  /** Wishlight, the story (director.ts). */
  readonly story: StoryDirector;

  constructor(host: GameHost) {
    this.host = host;
    this.group.name = "game";
    host.scene.add(this.group);
    this.mana = useGame.getState().mana;
    this.tex = {
      glow: canvasTex(64, 64, (g) => {
        const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        r.addColorStop(0, "rgba(255,255,255,1)");
        r.addColorStop(0.3, "rgba(255,255,255,0.8)");
        r.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = r;
        g.fillRect(0, 0, 64, 64);
        g.fillStyle = "#fff";
        g.beginPath();
        g.moveTo(32, 2);
        g.quadraticCurveTo(35, 29, 62, 32);
        g.quadraticCurveTo(35, 35, 32, 62);
        g.quadraticCurveTo(29, 35, 2, 32);
        g.quadraticCurveTo(29, 29, 32, 2);
        g.fill();
      }),
      bubble: canvasTex(128, 128, (g) => {
        const r = g.createRadialGradient(64, 64, 40, 64, 64, 62);
        r.addColorStop(0, "rgba(190,240,255,0.15)");
        r.addColorStop(0.85, "rgba(150,220,255,0.45)");
        r.addColorStop(1, "rgba(255,255,255,0.9)");
        g.fillStyle = r;
        g.beginPath();
        g.arc(64, 64, 62, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "rgba(255,255,255,0.85)";
        g.beginPath();
        g.ellipse(40, 38, 14, 8, -0.6, 0, Math.PI * 2);
        g.fill();
      }),
      shadow: canvasTex(64, 64, (g) => {
        const r = g.createRadialGradient(32, 32, 0, 32, 32, 30);
        r.addColorStop(0, "rgba(90,40,70,0.35)");
        r.addColorStop(1, "rgba(90,40,70,0)");
        g.fillStyle = r;
        g.fillRect(0, 0, 64, 64);
      }),
      puff: canvasTex(64, 64, (g) => {
        g.fillStyle = "#ffffff";
        for (const [x, y, r] of [[32, 36, 18], [20, 30, 12], [44, 30, 12], [32, 22, 13]]) {
          g.beginPath();
          g.arc(x, y, r, 0, Math.PI * 2);
          g.fill();
        }
      }),
      ring: canvasTex(128, 128, (g) => {
        g.strokeStyle = "#ffffff";
        g.lineWidth = 8;
        g.beginPath();
        g.arc(64, 64, 58, 0, Math.PI * 2);
        g.stroke();
      }),
    };
    this.shadowMat = new THREE.MeshBasicMaterial({ map: this.tex.shadow, transparent: true, depthWrite: false, toneMapped: false });
    // React to the pet changing in the shop.
    let petId = useGame.getState().progress.pet;
    this.unsub = useGame.subscribe((s) => {
      if (s.progress.pet !== petId) {
        petId = s.progress.pet;
        this.makePet();
      }
      if (s.mana !== this.manaShown && Math.abs(s.mana - this.mana) >= 0.99) this.mana = s.mana; // shop refill
    });
    window.addEventListener("keydown", this.onKey);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    this.makePet();
    this.story = new StoryDirector(
      {
        host,
        group: this.group,
        owned: this.owned,
        now: () => this.now,
        sku: () => this.sku,
        isWorld: () => !!this.world,
        bossAlive: () => this.monsters.some((m) => m.boss && m.state !== "calm"),
        ring: (at, r, c) => this.ring(at, r, c),
        text: (l, at, c) => this.text(l, at, c),
        showPet: (v, hatch) => this.showPet(v, hatch),
        save: () => this.save(),
      },
      this.tex.glow,
    );
    active = this;
  }

  // ---- environment ------------------------------------------------------------------------------------------------

  setEnvironment(sku: string | null | undefined): void {
    for (const m of [...this.monsters]) this.removeMonster(m);
    for (const p of [...this.pickups]) this.removePickup(p);
    this.slams = [];
    for (const [, s] of this.lamps) s.parent?.remove(s);
    this.lamps.clear();
    this.props = [];
    this.chestOpened.clear();
    this.sku = sku ?? null;
    this.world = worldRules(sku);
    this.spawnAt = this.now + 1.2;
    this.pending = null;
    const p = useGame.getState().progress;
    useGame.setState({
      boss: null,
      wave: this.world ? { calmed: Math.min(p.calmed[this.world.sku] ?? 0, this.world.bossAfter), need: this.world.bossAfter } : null,
    });
    if (this.pet) this.placePetNear(true);
    this.story?.enter();
  }

  // ---- input ------------------------------------------------------------------------------------------------------

  /** A tap in the scene. Returns true when the game used it (a monster, the pet, a reward or a prop). */
  tap(ray: THREE.Raycaster): boolean {
    if (useGame.getState().dialog) {
      this.story.advanceLine(); // a tap anywhere moves the conversation on
      return true;
    }
    if (useGame.getState().phase !== "play") return false;
    // Monsters first: cast the chosen spell at the one tapped.
    const cards = this.monsters.filter((m) => m.state !== "calm").map((m) => m.card);
    for (const hit of ray.intersectObjects(cards, false)) {
      if (!opaqueAt(hit.object as THREE.Mesh, hit.uv)) continue;
      const m = this.monsters.find((x) => x.card === hit.object);
      if (m) {
        this.aimAt(m);
        return true;
      }
    }
    // A finger that lands just beside a Grumble still means that Grumble.
    let near: Monster | null = null;
    let best = Infinity;
    for (const m of this.monsters) {
      if (m.state === "calm" || m.state === "spawn") continue;
      const reach = TAP_SLACK + m.size * 0.35;
      const d = ray.ray.distanceSqToPoint(this.center(m));
      if (d < reach * reach && d < best) {
        best = d;
        near = m;
      }
    }
    if (near) {
      this.aimAt(near);
      return true;
    }
    if (this.pet?.root.visible) {
      const hit = ray.intersectObject(this.pet.card, false)[0];
      if (hit && opaqueAt(this.pet.card, hit.uv)) {
        this.petTapped();
        return true;
      }
    }
    // Rewards on the ground: walk over to pick them up.
    const sprites = this.pickups.map((p) => p.sprite);
    const ph = ray.intersectObjects(sprites, false)[0];
    if (ph) {
      this.host.walkTo(tmp.copy(ph.object.position).setY(0));
      return true;
    }
    // Furniture in rooms and scenery in worlds: a touch of magic.
    const env = this.host.env();
    const targets: THREE.Object3D[] = [];
    const items = this.host.items();
    if (items) targets.push(items);
    const scenery = env?.object.getObjectByName("scenery");
    if (scenery) targets.push(scenery);
    for (const hit of ray.intersectObjects(targets, true)) {
      if (!hit.object.name.startsWith("card:")) continue;
      if (!opaqueAt(hit.object as THREE.Mesh, hit.uv)) continue;
      const prop = hit.object.parent;
      if (prop) {
        this.touch(prop, hit.object);
        return true;
      }
    }
    return false;
  }

  private onKey = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement | null;
    if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
    const k = e.key.toLowerCase();
    if (useGame.getState().dialog) {
      if (k === " " || k === "enter") {
        if (el?.tagName === "BUTTON") el.blur();
        e.preventDefault();
        if (!e.repeat) this.story.advanceLine();
      }
      return;
    }
    if (k === "e") {
      this.wishBurst();
      return;
    }
    if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
      this.keys.add(k);
      e.preventDefault();
      return;
    }
    const n = ["1", "2", "3", "4"].indexOf(k);
    if (n >= 0) {
      const id = (["spark", "bubble", "bloom", "rainbow"] as SpellId[])[n];
      this.choose(id);
      return;
    }
    if (k === " ") {
      // Space always casts, even right after clicking a button (which would keep the focus and "click" again).
      if (el?.tagName === "BUTTON") el.blur();
      e.preventDefault();
      if (!e.repeat) this.castSelected();
    }
  };
  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.key.toLowerCase());
  };
  private onBlur = () => this.keys.clear();

  /** A tapped Grumble becomes the target: cast at it now (walking closer if needed), and keep aiming at it. */
  private aimAt(m: Monster) {
    this.lock = m;
    this.cast(useGame.getState().spell, m);
  }

  /** The thumb stick (game/touch.ts): screen-space push, (0, 0) to let go. */
  stick(x: number, y: number): void {
    this.stickV = { x, y };
  }

  /** Whether the thumb may move the character now. */
  canMove(): boolean {
    const s = useGame.getState();
    return s.phase === "play" && !s.dialog && !s.postcard && !s.paused;
  }

  /** A quick hop in a screen direction that nothing can hit (a flick on phones). */
  dash(x: number, y: number): boolean {
    const a = this.host.avatar();
    if (!a || !this.canMove() || this.now < this.dashReady) return false;
    const right = tmp2.setFromMatrixColumn(this.host.camera.matrixWorld, 0).setY(0).normalize();
    const back = tmp.setFromMatrixColumn(this.host.camera.matrixWorld, 2).setY(0).normalize();
    this.dashDir.set(0, 0, 0).addScaledVector(right, x).addScaledVector(back, y).setY(0);
    if (this.dashDir.lengthSq() < 1e-6) return false;
    this.dashDir.normalize();
    this.dashLeft = DASH.seconds;
    this.dashReady = this.now + DASH.seconds + DASH.rest;
    this.graceUntil = Math.max(this.graceUntil, this.now + DASH.grace);
    this.pending = null;
    this.host.stop();
    a.object.rotation.y = Math.atan2(this.dashDir.x, this.dashDir.z);
    a.playGesture("hop");
    this.puff(a.object.position.clone(), 0.6);
    playSfx("dash");
    buzz(12);
    return true;
  }

  /** Pick a spell from the bar or the keys; the burst goes off at once. */
  choose(id: SpellId): void {
    const s = useGame.getState();
    if (!spellsAt(levelFor(s.progress.xp)).includes(id)) {
      s.toast("game.locked", { level: String(SPELLS[id].unlock) }, "bad");
      playSfx("fizzle");
      return;
    }
    s.select(id);
    if (SPELLS[id].kind === "burst") this.cast(id);
  }

  /** The cast button / space bar: the chosen spell at the nearest monster. */
  castSelected(): void {
    this.cast(useGame.getState().spell);
  }

  // ---- casting ----------------------------------------------------------------------------------------------------

  cast(id: SpellId, target?: Monster): boolean {
    const s = useGame.getState();
    const a = this.host.avatar();
    if (!a || s.phase !== "play") return false;
    const spell = SPELLS[id];
    if (!spellsAt(levelFor(s.progress.xp)).includes(id)) {
      s.toast("game.locked", { level: String(spell.unlock) }, "bad");
      return false;
    }
    const at = a.object.position;
    if (spell.kind !== "burst") {
      target ??= this.autoTarget(at, spell.range + 3) ?? undefined;
      if (!target) {
        s.toast(this.world ? "game.noTarget" : "game.tryProps");
        playSfx("fizzle");
        return false;
      }
      const d = tmp.subVectors(target.root.position, at).setY(0).length();
      if (d > spell.range) {
        // Walk closer, then cast.
        this.pending = { spell: id, target };
        this.host.walkTo(target.root.position.clone());
        return true;
      }
    }
    const nowMs = performance.now();
    if ((s.readyAt[id] ?? 0) > nowMs) {
      playSfx("fizzle");
      return false;
    }
    if (this.mana < spell.mana) {
      s.toast("game.noMana", undefined, "bad");
      playSfx("fizzle");
      return false;
    }
    this.mana -= spell.mana;
    useGame.setState({ readyAt: { ...s.readyAt, [id]: nowMs + spell.cooldown * 1000 } });
    this.pending = null;
    this.host.stop();
    if (target) a.object.rotation.y = Math.atan2(target.root.position.x - at.x, target.root.position.z - at.z);
    a.playGesture("cast");
    playSfx("cast");
    const dmg = spellDamage(spell, s.progress.upgrades);
    const hand = this.handPos(a);
    if (spell.kind === "bolt" && target) {
      const t = target;
      this.bolt(hand, () => (this.monsters.includes(t) && t.state !== "calm" ? this.center(t) : null), "#ffe36b", 10, (p) => {
        this.damage(t, dmg, p);
      });
    } else if (spell.kind === "trap" && target) {
      const t = target;
      this.bolt(hand, () => (this.monsters.includes(t) && t.state !== "calm" ? this.center(t) : null), "#8fe8ff", 8, (p) => {
        this.damage(t, dmg, p);
        if (this.monsters.includes(t) && t.state !== "calm") this.freeze(t, (spell.freeze ?? 3) * (t.boss ? 0.4 : 1));
      });
    } else if (spell.kind === "burst") {
      this.ring(at, spell.radius ?? 2.5, "#ff8fc0");
      for (let i = 0; i < 14; i++) {
        const ang = (i / 14) * Math.PI * 2;
        this.spark(tmp.copy(at).setY(0.4), "#ffb3d9", new THREE.Vector3(Math.cos(ang) * 3.2, 0.6, Math.sin(ang) * 3.2), 0.5, 0.3);
      }
      for (const m of [...this.monsters])
        if (m.state !== "calm" && m.root.position.distanceTo(at) < (spell.radius ?? 2.5) + m.size * 0.3) this.damage(m, dmg, this.center(m));
    } else if (spell.kind === "beam" && target) {
      const dir = tmp2.subVectors(target.root.position, at).setY(0).normalize();
      const colors = ["#ff8fa3", "#ffc36b", "#fff07a", "#8fe3a0", "#7fc8ff", "#b99bff"];
      for (let i = 0; i < 26; i++) {
        const p = hand.clone().addScaledVector(dir, (i / 26) * spell.range);
        this.spark(p, colors[i % colors.length], new THREE.Vector3(0, 0.3, 0), 0.6 + i * 0.01, 0.45);
      }
      for (const m of [...this.monsters]) {
        if (m.state === "calm") continue;
        const rel = tmp.subVectors(m.root.position, at).setY(0);
        const along = rel.dot(dir);
        const off = rel.addScaledVector(dir, -along).length();
        if (along > -0.3 && along < spell.range && off < (spell.radius ?? 0.8) + m.size * 0.3) this.damage(m, dmg, this.center(m));
      }
    }
    return true;
  }

  private handPos(a: Avatar): THREE.Vector3 {
    return a.object.position.clone().add(new THREE.Vector3(0, 0.75, 0));
  }

  private center(m: Monster): THREE.Vector3 {
    return m.root.position.clone().add(new THREE.Vector3(0, m.h * 0.5, 0));
  }

  /** What the cast button aims at: a Grumble right next to her first, else the King, else the nearest. */
  private autoTarget(from: THREE.Vector3, within: number): Monster | null {
    const close = this.nearest(from, 1.8);
    if (close) return close;
    const king = this.monsters.find((m) => m.boss && m.state !== "calm" && m.state !== "spawn");
    if (king && king.root.position.distanceTo(from) < within) return king;
    return this.nearest(from, within);
  }

  private nearest(from: THREE.Vector3, within: number): Monster | null {
    let best: Monster | null = null;
    let bd = within;
    for (const m of this.monsters) {
      if (m.state === "calm" || m.state === "spawn") continue;
      const d = m.root.position.distanceTo(from);
      if (d < bd) {
        bd = d;
        best = m;
      }
    }
    return best;
  }

  // ---- magic on furniture and scenery -------------------------------------------------------------------------------

  private touch(prop: THREE.Object3D, card: THREE.Object3D): void {
    const a = this.host.avatar();
    if (!a) return;
    const name = prop.name.replace(/^prop:/, "");
    const art = name.split("#")[0];
    const at = prop.getWorldPosition(new THREE.Vector3());
    a.object.rotation.y = Math.atan2(at.x - a.object.position.x, at.z - a.object.position.z);
    a.playGesture("cast");
    playSfx("magic");
    const top = at.clone().setY(0.5);
    this.bolt(this.handPos(a), () => top, "#d8c4ff", 9, () => {
      this.story.propTouched();
      this.host.effects.burst(art.startsWith("book") || art.startsWith("novel") ? "notes" : "sparkles", top.clone().setY(0.9), 6);
      const s = useGame.getState();
      if (art.startsWith("lamp")) {
        this.toggleLamp(prop);
      } else if (art.startsWith("ball")) {
        this.animateProp(prop, card, "bounce", 1.6);
      } else if (art.startsWith("bed") || art.startsWith("sofa")) {
        this.animateProp(prop, card, "float", 1.8);
        if (s.hearts < maxHearts(s.progress.upgrades) || this.mana < maxMana(s.progress.upgrades)) {
          useGame.setState({ hearts: maxHearts(s.progress.upgrades) });
          this.mana = maxMana(s.progress.upgrades);
          s.toast("game.rested", undefined, "good");
        }
      } else if (this.world) {
        this.animateProp(prop, card, "wobble", 1.1);
      } else {
        this.animateProp(prop, card, "float", 1.6);
      }
      // Little finds: a coin under each home object once a day; trees and treasure in the worlds.
      const where = prop.getWorldPosition(new THREE.Vector3());
      if (!this.world) {
        const key = `${this.sku}:${art}`;
        if (s.progress.found[key] !== day()) {
          this.patch((p) => ({ ...p, found: { ...p.found, [key]: day() } }));
          this.drop(where, ["coin", "coin", "coin"]);
          s.toast("game.found", undefined, "good");
        }
      } else if (art === "chest") {
        if (!this.chestOpened.has(name)) {
          this.chestOpened.add(name);
          this.drop(where, ["coin", "coin", "coin", "coin", "coin", "gem"]);
          s.toast("game.treasure", undefined, "good");
        }
      } else if ((this.sceneryCool.get(name) ?? -1) < this.now) {
        this.sceneryCool.set(name, this.now + 20);
        if (this.random() < 0.35) this.drop(where, ["coin"]);
      }
    });
  }

  private animateProp(prop: THREE.Object3D, card: THREE.Object3D, kind: PropAnim["kind"], life: number) {
    if (this.props.some((p) => p.prop === prop)) return;
    this.props.push({ prop, card, kind, t: 0, life, y0: prop.position.y });
  }

  private toggleLamp(prop: THREE.Object3D) {
    const on = this.lamps.get(prop);
    if (on) {
      prop.remove(on);
      (on.material as THREE.Material).dispose();
      this.lamps.delete(prop);
      return;
    }
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.glow, color: new THREE.Color("#ffe39a"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 }));
    halo.position.set(0, 1.35, 0.05);
    halo.scale.setScalar(1.6);
    halo.userData.lamp = true;
    prop.add(halo);
    this.lamps.set(prop, halo);
  }

  // ---- monsters ---------------------------------------------------------------------------------------------------

  private spawn(boss = false, near?: THREE.Vector3): Monster | null {
    const w = this.world;
    const env = this.host.env();
    const a = this.host.avatar();
    if (!w || !env || !a) return null;
    const lucky = !boss && !near && this.random() < LUCKY.chance;
    const pos = new THREE.Vector3();
    for (let i = 0; i < 12; i++) {
      if (near) pos.copy(near).add(new THREE.Vector3((this.random() - 0.5) * 3, 0, (this.random() - 0.5) * 3));
      else {
        const b = env.walk;
        pos.set(b.min.x + this.random() * (b.max.x - b.min.x), 0, b.min.y + this.random() * (b.max.y - b.min.y));
      }
      env.clamp(pos, 0.5);
      if (near || pos.distanceTo(a.object.position) > 4) break;
    }
    const size = boss ? BOSS.scale : lucky ? 0.85 : 0.9 + this.random() * 0.25;
    const max = boss ? bossHp(w.tier) : lucky ? LUCKY.hp : monsterHp(w.monster, w.tier);
    const hp = boss ? Math.min(max, this.bossLeft.get(w.sku) ?? max) : max;
    const arts: Record<Face, CardArt> = {
      grumpy: monsterArt(w.monster, "grumpy", { boss, lucky }),
      angry: monsterArt(w.monster, "angry", { boss, lucky }),
      hurt: monsterArt(w.monster, "hurt", { boss, lucky }),
      happy: monsterArt(w.monster, "happy", { boss, lucky }),
    };
    const art = arts.grumpy;
    const faces = Object.fromEntries(Object.entries(arts).map(([k, v]) => [k, cardTexture(v, this.owned, { shadow: 0.6 })])) as unknown as Record<Face, Promise<THREE.Texture>>;
    const root = new THREE.Group();
    root.name = `monster:${w.monster.id}${boss ? ":boss" : lucky ? ":lucky" : ""}`;
    root.position.copy(pos);
    const shadow = new THREE.Mesh(UNIT, this.shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0, 0.006, 0.5 * art.w * size * 0.45);
    shadow.scale.set(art.w * size, art.w * size * 0.45, 1);
    root.add(shadow);
    const mat = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.08, side: THREE.DoubleSide, toneMapped: false, visible: false });
    const card = new THREE.Mesh(UNIT, mat);
    card.name = "monster-card";
    card.scale.set(art.w * size, art.h * size, 1);
    faceCamera(card);
    root.add(card);
    faces.grumpy.then((t) => {
      mat.map = t;
      mat.visible = true;
      mat.needsUpdate = true;
    });
    const barCanvas = document.createElement("canvas");
    barCanvas.width = 128;
    barCanvas.height = 20;
    const barTex = new THREE.CanvasTexture(barCanvas);
    barTex.colorSpace = THREE.SRGBColorSpace;
    const bar = new THREE.Sprite(new THREE.SpriteMaterial({ map: barTex, transparent: true, depthWrite: false, depthTest: false }));
    bar.scale.set(0.6 * Math.min(1.6, size), 0.094 * Math.min(1.6, size), 1);
    bar.position.y = art.h * size + 0.12;
    bar.visible = false;
    bar.renderOrder = 20;
    root.add(bar);
    this.group.add(root);
    const m: Monster = {
      kind: w.monster,
      boss,
      lucky,
      root,
      card,
      mat,
      faces,
      face: "grumpy",
      faceUntil: 0,
      hp,
      max,
      size,
      h: art.h * size,
      state: "spawn",
      t: 0,
      goal: pos.clone(),
      dash: new THREE.Vector3(),
      frozen: 0,
      flash: 0,
      hop: this.random(),
      age: 0,
      bar,
      barCanvas,
      barTex,
      bubble: null,
      slamAt: this.now + BOSS.slam.every,
      summonAt: this.now + BOSS.summonEvery,
      lastSide: 0,
    };
    this.drawBar(m);
    this.monsters.push(m);
    this.host.effects.burst("sparkles", pos.clone().setY(0.3), 4);
    if (boss) {
      useGame.setState({ boss: { name: w.monster.id, hp, max } });
      useGame.getState().toast("game.bossAppears", { name: w.monster.id }, "big");
      playSfx("boss");
      this.story.guardianAppears(w.sku);
    }
    return m;
  }

  private drawBar(m: Monster) {
    const g = m.barCanvas.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, 128, 20);
    g.fillStyle = "rgba(60,30,50,0.55)";
    g.beginPath();
    g.roundRect(1, 1, 126, 18, 9);
    g.fill();
    g.fillStyle = m.lucky ? "#ffd84f" : "#ff6f9a";
    g.beginPath();
    g.roundRect(4, 4, Math.max(0, 120 * (m.hp / m.max)), 12, 6);
    g.fill();
    m.barTex.needsUpdate = true;
  }

  private setFace(m: Monster, face: Face, seconds = 0) {
    if (m.face === face) {
      m.faceUntil = Math.max(m.faceUntil, this.now + seconds);
      return;
    }
    m.face = face;
    m.faceUntil = this.now + seconds;
    m.faces[face].then((t) => {
      if (m.face === face) {
        m.mat.map = t;
        m.mat.needsUpdate = true;
      }
    });
  }

  private freeze(m: Monster, seconds: number) {
    m.frozen = Math.max(m.frozen, seconds);
    if (!m.bubble) {
      m.bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.bubble, transparent: true, depthWrite: false }));
      m.bubble.scale.setScalar(Math.max(m.h, 0.82 * m.size) * 1.25);
      m.bubble.position.y = m.h * 0.5;
      m.bubble.renderOrder = 10;
      m.root.add(m.bubble);
    }
  }

  private damage(m: Monster, amount: number, at: THREE.Vector3) {
    if (!this.monsters.includes(m) || m.state === "calm") return;
    m.hp = Math.max(0, m.hp - amount);
    m.flash = 0.18;
    this.setFace(m, "hurt", 0.5);
    m.bar.visible = !m.boss;
    this.drawBar(m);
    this.host.effects.burst("sparkles", at, 4);
    this.text(`-${Math.round(amount * 10) / 10}`, at.clone().add(new THREE.Vector3(0, 0.2, 0)), "#ff5a8a");
    playSfx("hit");
    // Knock back a little (bosses barely move).
    const a = this.host.avatar();
    if (a && !m.frozen) {
      const away = tmp.subVectors(m.root.position, a.object.position).setY(0).normalize();
      m.root.position.addScaledVector(away, m.boss ? 0.05 : 0.35);
      this.host.env()?.clamp(m.root.position, 0.4);
    }
    if (m.boss) {
      useGame.setState({ boss: { name: m.kind.id, hp: m.hp, max: m.max } });
      if (this.world) this.bossLeft.set(this.world.sku, m.hp);
    }
    if (m.hp <= 0) this.calm(m);
    else if (m.state === "wander") m.state = "chase";
  }

  /** A Grumble cheers up: happy face, a poof of sparkles, rewards, score. */
  private calm(m: Monster) {
    m.state = "calm";
    m.t = 0;
    m.frozen = 0;
    m.bar.visible = false;
    this.setFace(m, "happy", 9);
    if (m.bubble) {
      m.root.remove(m.bubble);
      (m.bubble.material as THREE.Material).dispose();
      m.bubble = null;
    }
    const s = useGame.getState();
    const w = this.world;
    const tier = w?.tier ?? 1;
    this.chain = this.now < this.comboUntil ? this.chain + 1 : 1;
    this.comboUntil = this.now + COMBO_WINDOW;
    const mult = comboMultiplier(this.chain);
    const points = SCORE.calm * tier * mult * (m.boss ? 10 : 1);
    const before = levelFor(s.progress.xp);
    const xp = m.boss ? 60 * tier : m.lucky ? 30 : m.kind.xp;
    this.patch((p) => {
      const calmed = { ...p.calmed };
      if (w) calmed[w.sku] = m.boss ? 0 : (calmed[w.sku] ?? 0) + 1;
      return { ...p, xp: p.xp + xp, score: p.score + points, best: Math.max(p.best, p.score + points), calmed };
    });
    useGame.setState({ combo: mult > 1 ? mult : 0 });
    const head = this.center(m).add(new THREE.Vector3(0, m.h * 0.5, 0));
    this.text(mult > 1 ? `+${points} x${mult}` : `+${points}`, head, "#ffb020");
    this.host.effects.burst("hearts", head, m.boss ? 12 : 5);
    playSfx("calm");
    buzz(15);
    const after = levelFor(useGame.getState().progress.xp);
    if (after > before) this.levelUp(after);
    this.story.calmed();
    if (m.boss) {
      if (w) {
        this.bossLeft.delete(w.sku);
        this.story.songReturns(w.sku);
        // The song cheers up every Grumble that can hear it, and the island rests for a while.
        this.monsters.filter((x) => x !== m && x.state !== "calm").forEach((x, i) => setTimeout(() => this.monsters.includes(x) && x.state !== "calm" && this.calm(x), 300 + i * 180));
        this.spawnAt = this.now + 18;
      }
      useGame.setState({ boss: null });
      s.toast("game.bossCalmed", { name: m.kind.id }, "big");
    }
    if (w) {
      const c = useGame.getState().progress.calmed[w.sku] ?? 0;
      useGame.setState({ wave: { calmed: Math.min(c, w.bossAfter), need: w.bossAfter } });
    }
  }

  private levelUp(level: number) {
    const s = useGame.getState();
    this.mana = maxMana(s.progress.upgrades);
    useGame.setState({ hearts: maxHearts(s.progress.upgrades) });
    s.toast("game.levelUp", { level: String(level) }, "big");
    const learned = (Object.values(SPELLS) as { id: SpellId; unlock: number }[]).find((sp) => sp.unlock === level);
    if (learned) setTimeout(() => useGame.getState().toast("game.learned", { spell: learned.id }, "big"), 900);
    const a = this.host.avatar();
    if (a) this.host.effects.burst("sparkles", a.headTop(new THREE.Vector3()), 12);
    playSfx("level");
  }

  private removeMonster(m: Monster) {
    this.group.remove(m.root);
    m.mat.dispose();
    m.barTex.dispose();
    (m.bar.material as THREE.Material).dispose();
    if (m.bubble) (m.bubble.material as THREE.Material).dispose();
    this.monsters = this.monsters.filter((x) => x !== m);
    if (this.pending?.target === m) this.pending = null;
    if (this.lock === m) this.lock = null;
  }

  private updateMonsters(dt: number, a: Avatar, env: Environment) {
    const me = a.object.position;
    const camRight = tmp2.setFromMatrixColumn(this.host.camera.matrixWorld, 0).setY(0).normalize().clone();
    for (const m of [...this.monsters]) {
      m.age += dt;
      m.t += dt;
      const p = m.root.position;
      let sx = 1;
      let sy = 1;
      let lift = 0;
      let tilt = 0;
      if (m.face !== "grumpy" && this.now > m.faceUntil && m.state !== "calm") this.setFace(m, m.state === "windup" ? "angry" : "grumpy");
      if (m.state === "spawn") {
        const k = Math.min(1, m.t / 0.45);
        const pop = k < 1 ? 1 - Math.cos(k * Math.PI * 2.5) * (1 - k) * 0.5 : 1;
        m.card.scale.set(0.82 * m.size * pop * (m.boss ? 1 : 1), m.h * pop, 1);
        if (k >= 1) m.state = "wander";
        continue;
      }
      if (m.state === "calm") {
        // Happy wiggle, then poof.
        const k = m.t / 0.7;
        tilt = Math.sin(m.t * 30) * 0.12 * (1 - k);
        const s = k < 0.7 ? 1 + 0.15 * Math.sin(k * Math.PI) : Math.max(0, 1 - (k - 0.7) / 0.3);
        m.card.scale.set(0.82 * m.size * s, m.h * s, 1);
        m.card.userData.tilt = tilt;
        if (m.t >= 0.7) {
          const at = this.center(m);
          for (let i = 0; i < 6; i++) this.puff(at, m.size);
          this.drop(p.clone(), rollDrops(m.boss ? "boss" : m.lucky ? "lucky" : "normal", m.kind.coins, this.random));
          this.removeMonster(m);
        }
        continue;
      }
      m.flash = Math.max(0, m.flash - dt);
      const bright = m.flash > 0 ? 2.6 : m.state === "windup" ? 1.15 : 1;
      m.mat.color.setRGB(bright, m.state === "windup" ? bright * 0.82 : bright, m.state === "windup" ? bright * 0.85 : bright);
      if (m.frozen > 0) {
        m.frozen -= dt;
        if (m.bubble) m.bubble.scale.setScalar(Math.max(m.h, 0.82 * m.size) * (1.25 + Math.sin(this.now * 6) * 0.04));
        if (m.frozen <= 0 && m.bubble) {
          m.root.remove(m.bubble);
          (m.bubble.material as THREE.Material).dispose();
          m.bubble = null;
          this.host.effects.burst("sparkles", this.center(m), 3);
        }
        m.card.position.y = 0.08 + Math.sin(this.now * 3) * 0.04;
        continue;
      }
      if (m.lucky && m.age > LUCKY.seconds) {
        for (let i = 0; i < 4; i++) this.puff(this.center(m), 0.8);
        this.removeMonster(m);
        continue;
      }
      const toMe = tmp.subVectors(me, p).setY(0);
      const d = toMe.length();
      const speed = m.kind.speed * (m.lucky ? LUCKY.speed / m.kind.speed : 1) * (m.boss ? 0.6 : 1);
      const step = new THREE.Vector3();
      const behavior = m.lucky ? "shy" : m.kind.behavior;
      if (m.state === "wander" && d < m.kind.sight) m.state = behavior === "shy" ? "flee" : "chase";
      if (m.state === "chase" && d > m.kind.sight * 1.8 && !m.boss) m.state = "wander";
      if (m.boss && (m.state === "wander" || m.state === "windup" || m.state === "dash")) m.state = "chase";
      switch (m.state) {
        case "wander": {
          if (m.goal.distanceTo(p) < 0.3 || m.t > 4) {
            m.goal.set(p.x + (this.random() - 0.5) * 5, 0, p.z + (this.random() - 0.5) * 5);
            env.clamp(m.goal, 0.4);
            m.t = 0;
          }
          step.subVectors(m.goal, p).setY(0);
          if (step.length() > 0.05) step.setLength(speed * 0.5 * dt);
          break;
        }
        case "flee": {
          step.copy(toMe).multiplyScalar(-1);
          if (step.length() > 0.01) step.setLength(speed * dt);
          break;
        }
        case "chase": {
          if (m.boss) {
            // Keep a distance and circle round: the King attacks with slam rings, not by sitting on you.
            const want = BOSS.keep;
            step.copy(toMe).normalize();
            if (d > want + 0.4) step.multiplyScalar(speed * dt);
            else if (d < want - 0.4) step.multiplyScalar(-speed * dt);
            else step.set(-step.z, 0, step.x).multiplyScalar(speed * 0.5 * dt * (Math.sin(m.age * 0.4) > 0 ? 1 : -1));
            break;
          }
          if (behavior === "charger" && d < 2.4) {
            m.state = "windup";
            m.t = 0;
            m.dash.copy(toMe).normalize();
            this.setFace(m, "angry", 1);
            this.host.effects.burst("question", this.center(m).add(new THREE.Vector3(0, m.h * 0.6, 0)), 1);
            break;
          }
          step.copy(toMe);
          if (d > 0.01) step.setLength(Math.min(d, speed * dt));
          break;
        }
        case "windup": {
          tilt = Math.sin(m.t * 40) * 0.06;
          sx = 1 + 0.08 * Math.min(1, m.t / CHARGE.warn);
          sy = 1 - 0.1 * Math.min(1, m.t / CHARGE.warn);
          if (m.t > CHARGE.warn) {
            m.state = "dash";
            m.t = 0;
          }
          break;
        }
        case "dash": {
          step.copy(m.dash).multiplyScalar(CHARGE.speed * dt);
          sx = 0.9;
          sy = 1.1;
          if (m.t > CHARGE.seconds) {
            m.state = "rest";
            m.t = 0;
          }
          break;
        }
        case "rest": {
          if (m.t > 1.1) m.state = "chase";
          break;
        }
      }
      // Hoppers only move while in the air.
      if (behavior === "hopper" && m.state !== "windup") {
        m.hop = (m.hop + dt / 0.75) % 1;
        const q = m.hop;
        if (q < 0.15) {
          sy *= 1 - 0.12 * Math.sin((q / 0.15) * Math.PI);
          sx *= 1 + 0.08 * Math.sin((q / 0.15) * Math.PI);
          step.multiplyScalar(0);
        } else if (q < 0.85) {
          const k = (q - 0.15) / 0.7;
          lift = Math.sin(k * Math.PI) * 0.3 * Math.min(1.4, m.size);
          sy *= 1 + 0.08 * Math.cos(k * Math.PI);
          step.multiplyScalar(1.6);
        } else {
          sy *= 1 - 0.1 * Math.sin(((q - 0.85) / 0.15) * Math.PI);
          step.multiplyScalar(0);
        }
      } else if (behavior === "drifter") {
        lift = 0.28 + Math.sin(m.age * 2.4 + m.hop * 6) * 0.1;
      } else {
        // Walkers waddle.
        const moving = step.lengthSq() > 1e-8;
        tilt += moving ? Math.sin(m.age * 14) * 0.08 : 0;
        lift = moving ? Math.abs(Math.sin(m.age * 14)) * 0.04 : 0;
      }
      p.add(step);
      env.clamp(p, 0.35 * m.size);
      // Lean the way it goes (cards never mirror).
      const side = step.lengthSq() > 1e-8 ? Math.sign(step.dot(camRight)) : 0;
      m.lastSide += (side - m.lastSide) * Math.min(1, dt * 6);
      tilt -= m.lastSide * 0.1;
      m.card.userData.tilt = tilt;
      const breathe = 1 + Math.sin(m.age * 3 + m.hop * 5) * 0.02;
      m.card.scale.set(0.82 * m.size * sx, m.h * sy * breathe, 1);
      m.card.position.y = lift;
      // Bosses: ground slam and helpers.
      if (m.boss) {
        if (this.now > m.slamAt) {
          m.slamAt = this.now + BOSS.slam.every;
          this.slam(me.clone().setY(0));
          m.hop = 0; // a stomp
          m.flash = 0.1;
        }
        if (this.now > m.summonAt) {
          m.summonAt = this.now + BOSS.summonEvery;
          if (this.monsters.length < 7) {
            this.spawn(false, p);
            this.spawn(false, p);
          }
        }
      }
      // See-through when it stands between the camera and the character.
      const cam = this.host.camera.position;
      const inFront = p.distanceTo(cam) < me.distanceTo(cam) - 0.3;
      let block = false;
      if (inFront) {
        const sa = tmp2.copy(me).setY(0.5).project(this.host.camera);
        const ax = sa.x;
        const ay = sa.y;
        const sb = new THREE.Vector3().copy(p).setY(m.h * 0.5).project(this.host.camera);
        block = Math.abs(sb.x - ax) < 0.12 * m.size && Math.abs(sb.y - ay) < 0.35 * m.size;
      }
      m.mat.transparent = true;
      m.mat.opacity += ((block ? 0.4 : 1) - m.mat.opacity) * Math.min(1, dt * 8);
      // Bump into the character.
      if (d < 0.32 * m.size + 0.3 && m.state !== "rest") {
        this.hurt(m);
        m.root.position.addScaledVector(toMe.normalize(), -0.6);
        env.clamp(m.root.position, 0.4);
        m.state = "rest";
        m.t = -1; // a longer rest after a bump
      }
    }
  }

  private slam(at: THREE.Vector3) {
    const r = BOSS.slam.radius;
    const disk = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ color: "#ff5a8a", transparent: true, opacity: 0.25, depthWrite: false, toneMapped: false }));
    disk.rotation.x = -Math.PI / 2;
    disk.position.copy(at).setY(0.02);
    disk.scale.setScalar(0.01);
    const edge = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 48), new THREE.MeshBasicMaterial({ color: "#ff3b7a", transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }));
    edge.rotation.x = -Math.PI / 2;
    edge.position.copy(at).setY(0.025);
    edge.scale.setScalar(r);
    this.group.add(disk, edge);
    this.slams.push({ at: at.clone(), until: this.now + BOSS.slam.warn });
    const anim: Fade = {
      obj: disk,
      mat: disk.material as THREE.MeshBasicMaterial,
      t: 0,
      life: BOSS.slam.warn,
      dispose: () => {
        this.group.remove(edge);
        edge.geometry.dispose();
        (edge.material as THREE.Material).dispose();
        disk.geometry.dispose();
        // The slam lands: anyone still inside is bumped.
        const a = this.host.avatar();
        if (a && a.object.position.distanceTo(at) < r && useGame.getState().phase === "play") this.hurt(null);
        this.ring(at, r, "#ff8fb0");
        for (let i = 0; i < 6; i++) this.puff(at.clone().add(new THREE.Vector3(Math.cos(i) * r * 0.7, 0.1, Math.sin(i) * r * 0.7)), 1);
      },
    };
    this.fades.push(anim);
    // Grow the disk over the warning time (custom per-frame in updateFades through `grow`).
    anim.grow = r / BOSS.slam.warn;
  }

  // ---- the character getting bumped ------------------------------------------------------------------------------------

  private hurt(by: Monster | null) {
    const s = useGame.getState();
    if (s.phase !== "play" || this.now < this.graceUntil || s.dialog || s.postcard || s.paused) return;
    const a = this.host.avatar();
    this.graceUntil = this.now + HURT_GRACE;
    if (s.shieldReady && this.pet) {
      this.pet.shieldAt = this.now + (petSkills(petLevel(s.progress.upgrades)).shieldEvery ?? 9999);
      useGame.setState({ shieldReady: false });
      s.toast("game.shield", undefined, "good");
      if (a) this.ring(a.object.position, 0.8, "#8fe8ff");
      playSfx("pet");
      return;
    }
    const hearts = s.hearts - 1;
    useGame.setState({ hearts, hurtAt: performance.now(), combo: 0 });
    this.chain = 0;
    playSfx("hurt");
    buzz(40);
    if (a) {
      a.playGesture("hop");
      a.setEmotion("surprise");
      this.text("-♥", a.headTop(new THREE.Vector3()), "#ff3b6b");
    }
    void by;
    if (hearts <= 0) this.faint();
  }

  private faint() {
    const a = this.host.avatar();
    useGame.setState({ phase: "fainted" });
    this.faintedAt = this.now;
    this.host.stop();
    a?.playGesture("dizzy");
    // Nothing is lost: the combo ends, and a King comes back at full health after the nap.
  }

  private wakeUp() {
    const s = useGame.getState();
    for (const m of [...this.monsters]) this.removeMonster(m);
    this.slams = [];
    const env = this.host.env();
    const spawnAt = env?.spawnPoint?.() ?? new THREE.Vector3(0, 0, 2);
    this.host.teleport(spawnAt);
    this.mana = maxMana(s.progress.upgrades);
    this.graceUntil = this.now + 3;
    this.spawnAt = this.now + 2;
    const w = this.world;
    useGame.setState({
      phase: "play",
      hearts: maxHearts(s.progress.upgrades),
      boss: null,
      wave: w ? { calmed: Math.min(s.progress.calmed[w.sku] ?? 0, w.bossAfter), need: w.bossAfter } : null,
    });
    s.toast("game.wokeUp");
    this.placePetNear(true);
  }

  // ---- rewards -----------------------------------------------------------------------------------------------------

  private drop(at: THREE.Vector3, drops: Drop[]) {
    drops.forEach((type, i) => {
      const art = PICKUP_ART[type];
      const mat = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, visible: false });
      cardTexture(art, this.owned, { radius: 10, shadow: 0.5 }).then((t) => {
        mat.map = t;
        mat.visible = true;
        mat.needsUpdate = true;
      });
      const sprite = new THREE.Sprite(mat);
      sprite.center.set(0.5, 0);
      sprite.scale.set(art.w, art.h, 1);
      sprite.position.copy(at).setY(0.4);
      sprite.name = `pickup:${type}`;
      const ang = this.random() * Math.PI * 2 + i;
      const sp = type === "star" ? 0.4 : 1 + this.random() * 1.6;
      const vel = new THREE.Vector3(Math.cos(ang) * sp, 3.4 + this.random(), Math.sin(ang) * sp);
      this.group.add(sprite);
      this.pickups.push({ type, sprite, vel, state: "fly", age: 0, bounced: false });
    });
  }

  private removePickup(p: Pickup) {
    this.group.remove(p.sprite);
    p.sprite.material.dispose();
    this.pickups = this.pickups.filter((x) => x !== p);
  }

  private updatePickups(dt: number, a: Avatar, env: Environment) {
    const me = a.object.position;
    const petPos = this.pet?.root.visible ? this.pet.root.position : undefined;
    const magnet = petSkills(petLevel(useGame.getState().progress.upgrades)).magnet;
    for (const p of [...this.pickups]) {
      p.age += dt;
      const s = p.sprite.position;
      if (p.state === "fly") {
        p.vel.y -= 12 * dt;
        s.addScaledVector(p.vel, dt);
        if (s.y <= 0.08) {
          s.y = 0.08;
          if (!p.bounced) {
            p.bounced = true;
            p.vel.y = Math.abs(p.vel.y) * 0.35;
            p.vel.x *= 0.5;
            p.vel.z *= 0.5;
          } else p.state = "rest";
        }
        tmp.copy(s);
        env.clamp(tmp, 0.1);
        s.x = tmp.x;
        s.z = tmp.z;
      } else if (p.state === "rest") {
        s.y = 0.1 + Math.abs(Math.sin(p.age * 3)) * 0.06;
        const near = Math.hypot(s.x - me.x, s.z - me.z) < 1.2 || (petPos && Math.hypot(s.x - petPos.x, s.z - petPos.z) < magnet);
        // The King's star always comes to you.
        if ((near || (p.type === "star" && p.age > 1.5)) && useGame.getState().phase === "play") p.state = "home";
        p.sprite.material.opacity = p.age > 22 ? (Math.sin(p.age * 18) > 0 ? 1 : 0.3) : 1;
        if (p.age > 26) this.removePickup(p);
      } else {
        const goal = tmp.copy(me).setY(0.6);
        const d = goal.distanceTo(s);
        s.addScaledVector(goal.sub(s).normalize(), Math.min(d, dt * 8));
        if (d < 0.25) {
          this.collect(p.type, s.clone());
          this.removePickup(p);
        }
      }
    }
  }

  private collect(type: Drop, at: THREE.Vector3) {
    const s = useGame.getState();
    const add = (score: number) => (p: typeof s.progress) => ({ ...p, score: p.score + score, best: Math.max(p.best, p.score + score) });
    if (type === "coin") {
      this.patch((p) => ({ ...add(SCORE.coin)(p), coins: p.coins + 1 }));
      playSfx("coin");
    } else if (type === "gem") {
      this.patch((p) => ({ ...add(SCORE.gem)(p), gems: p.gems + 1 }));
      this.text(`+${SCORE.gem}`, at, "#ff7ad0");
      playSfx("gem");
    } else if (type === "heart") {
      useGame.setState({ hearts: Math.min(maxHearts(s.progress.upgrades), s.hearts + 1) });
      this.patch(add(SCORE.heart));
      this.text("+♥", at, "#ff5a7e");
      playSfx("gem");
    } else if (type === "mana") {
      this.mana = Math.min(maxMana(s.progress.upgrades), this.mana + 3);
      this.patch(add(SCORE.mana));
      playSfx("gem");
    } else if (type === "star") {
      const w = this.world;
      const fresh = !!w && !s.progress.stars.includes(w.sku);
      this.patch((p) => ({ ...add(SCORE.star)(p), stars: w && fresh ? [...p.stars, w.sku] : p.stars }));
      this.text(`+${SCORE.star}`, at, "#ffb020");
      playSfx("star");
      const stars = useGame.getState().progress.stars.length;
      s.toast(fresh ? "game.star" : "game.starAgain", { n: String(stars), total: String(STARS_TO_WIN) }, "big");
      this.save();
      if (w) this.story.starCollected(w.sku, stars, fresh); // the Guardian's thanks, the mystery and the finale
    }
  }

  // ---- the pet -----------------------------------------------------------------------------------------------------

  private makePet() {
    if (this.pet) {
      this.group.remove(this.pet.root);
      this.pet.mat.dispose();
    }
    const id = useGame.getState().progress.pet;
    const art = petArt(id);
    const root = new THREE.Group();
    root.name = `pet:${id}`;
    const p0 = useGame.getState().progress;
    root.visible = petHatched(p0.story, p0.stars.length); // the pet hatches from the first wish egg
    const shadow = new THREE.Mesh(UNIT, this.shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0, 0.006, 0.12);
    shadow.scale.set(0.45, 0.22, 1);
    root.add(shadow);
    const mat = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.08, side: THREE.DoubleSide, toneMapped: false, visible: false });
    const card = new THREE.Mesh(UNIT, mat);
    card.name = "pet-card";
    card.scale.set(art.w, art.h, 1);
    faceCamera(card);
    root.add(card);
    const normal = cardTexture(art, this.owned, { shadow: 0.55 });
    const happy = cardTexture(petArt(id, true), this.owned, { shadow: 0.55 });
    normal.then((t) => {
      mat.map = t;
      mat.visible = true;
      mat.needsUpdate = true;
    });
    this.group.add(root);
    this.pet = { id, root, card, mat, normal, happy, happyUntil: 0, attackAt: this.now + 2, shieldAt: this.now + 5, t: 0, lastSide: 0 };
    this.placePetNear(true);
  }

  private placePetNear(snap: boolean) {
    const a = this.host.avatar();
    if (!a || !this.pet) return;
    const goal = this.petGoal(a);
    if (snap) this.pet.root.position.copy(goal);
  }

  private petGoal(a: Avatar): THREE.Vector3 {
    const right = tmp2.setFromMatrixColumn(this.host.camera.matrixWorld, 0).setY(0).normalize();
    const goal = a.object.position.clone().addScaledVector(right, -0.7).add(new THREE.Vector3(0, 0, 0)).addScaledVector(UP, 0);
    const fwd = new THREE.Vector3().setFromMatrixColumn(this.host.camera.matrixWorld, 2).setY(0).normalize();
    goal.addScaledVector(fwd, -0.25);
    this.host.env()?.clamp(goal, 0.25);
    return goal;
  }

  /** The story shows the pet when its egg hatches. */
  private showPet(visible: boolean, hatch = false) {
    if (!this.pet) return;
    this.pet.root.visible = visible;
    const a = this.host.avatar();
    if (visible) this.placePetNear(true);
    if (visible && hatch && a) {
      const at = this.pet.root.position.clone().setY(0.4);
      this.puff(at, 1.2);
      this.host.effects.burst("hearts", at, 8);
      this.petTapped();
    }
  }

  // ---- Heartlight (docs/v2_story.md §5.3) -------------------------------------------------------------------------

  /** A pat on the character's head. */
  heroTapped(): void {
    this.story.heroTapped();
  }

  /** Talking to the character (a chat message in the app) fills Heartlight. */
  chatted(): void {
    this.story.addHeart(HEART.chat);
  }

  /** Wish Burst: a full Heartlight cheers up everything near, and refills hearts and mana. */
  wishBurst(): boolean {
    const s = useGame.getState();
    const a = this.host.avatar();
    if (!a || s.phase !== "play" || s.dialog) return false;
    if (!this.story.spendHeart()) {
      playSfx("fizzle");
      return false;
    }
    const at = a.object.position.clone();
    a.playGesture("cast");
    playSfx("star");
    this.ring(at, HEART.burstRadius, "#ff8fc0");
    this.ring(at, HEART.burstRadius * 0.6, "#ffe36b");
    for (let i = 0; i < 22; i++) {
      const ang = (i / 22) * Math.PI * 2;
      this.spark(tmp.copy(at).setY(0.5), i % 2 ? "#ffb3d9" : "#fff3b0", new THREE.Vector3(Math.cos(ang) * 5, 1.2, Math.sin(ang) * 5), 0.7, 0.4);
    }
    this.host.effects.burst("hearts", a.headTop(new THREE.Vector3()), 12);
    useGame.setState({ hearts: maxHearts(s.progress.upgrades) });
    this.mana = maxMana(s.progress.upgrades);
    const dmg = HEART.burstDamage * (1 + 0.25 * s.progress.upgrades.power);
    for (const m of [...this.monsters])
      if (m.state !== "calm" && m.state !== "spawn" && m.root.position.distanceTo(at) < HEART.burstRadius + m.size * 0.3) this.damage(m, dmg, this.center(m));
    return true;
  }

  private petTapped() {
    if (!this.pet) return;
    const pet = this.pet;
    pet.happyUntil = this.now + 1.6;
    pet.happy.then((t) => {
      pet.mat.map = t;
      pet.mat.needsUpdate = true;
    });
    this.host.effects.burst("hearts", pet.root.position.clone().setY(0.6), 5);
    playSfx("pet");
  }

  private updatePet(dt: number, a: Avatar) {
    const pet = this.pet;
    if (!pet || !pet.root.visible) return;
    pet.t += dt;
    const s = useGame.getState();
    const skills = petSkills(petLevel(s.progress.upgrades));
    const goal = this.petGoal(a);
    const p = pet.root.position;
    const d = goal.distanceTo(p);
    if (d > 6) p.copy(goal);
    const moving = d > 0.15;
    const step = tmp.subVectors(goal, p).setY(0);
    if (moving) p.addScaledVector(step.normalize(), Math.min(d, dt * Math.min(4.5, 1 + d * 2.5)));
    const camRight = tmp2.setFromMatrixColumn(this.host.camera.matrixWorld, 0).setY(0).normalize();
    const side = moving ? Math.sign(step.dot(camRight)) : 0;
    pet.lastSide += (side - pet.lastSide) * Math.min(1, dt * 6);
    const hop = moving ? Math.abs(Math.sin(pet.t * 11)) * 0.12 : Math.max(0, Math.sin(pet.t * 1.3) > 0.97 ? Math.sin((pet.t * 1.3 - Math.PI / 2) * 8) * 0.06 : 0);
    pet.card.position.y = hop + (pet.id === "dragonling" ? 0.18 + Math.sin(pet.t * 3) * 0.05 : 0);
    const squash = moving ? 1 - Math.abs(Math.cos(pet.t * 11)) * 0.06 : 1 + Math.sin(pet.t * 2.5) * 0.02;
    pet.card.scale.set(0.5 * (2 - squash), (0.5 * 190) / 200 * squash, 1);
    pet.card.userData.tilt = -pet.lastSide * 0.12;
    if (pet.happyUntil && this.now > pet.happyUntil) {
      pet.happyUntil = 0;
      pet.normal.then((t) => {
        pet.mat.map = t;
        pet.mat.needsUpdate = true;
      });
    }
    // Pet magic: a little sparkle at the nearest monster.
    if (skills.attackEvery && this.now > pet.attackAt && s.phase === "play") {
      const m = this.nearest(p, 5);
      if (m) {
        pet.attackAt = this.now + skills.attackEvery;
        const from = p.clone().setY(0.45);
        this.bolt(from, () => (this.monsters.includes(m) && m.state !== "calm" ? this.center(m) : null), "#9ff5d0", 7, (at) => this.damage(m, 0.5, at));
      }
    }
    const shieldReady = !!skills.shieldEvery && this.now > pet.shieldAt;
    if (shieldReady !== s.shieldReady) useGame.setState({ shieldReady });
  }

  // ---- effects -----------------------------------------------------------------------------------------------------

  private bolt(from: THREE.Vector3, target: () => THREE.Vector3 | null, color: string, speed: number, onHit: (at: THREE.Vector3) => void) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.glow, color: new THREE.Color(color), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sprite.scale.setScalar(0.42);
    sprite.position.copy(from);
    sprite.renderOrder = 30;
    this.group.add(sprite);
    this.bolts.push({ sprite, from: from.clone(), target, speed, trail: 0, onHit, color });
  }

  private spark(at: THREE.Vector3, color: string, vel: THREE.Vector3, life: number, size: number) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.glow, color: new THREE.Color(color), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sprite.scale.setScalar(size);
    sprite.position.copy(at);
    this.group.add(sprite);
    this.fades.push({ obj: sprite, mat: sprite.material, t: 0, life, vel });
  }

  private puff(at: THREE.Vector3, size: number) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.puff, transparent: true, depthWrite: false, opacity: 0.95 }));
    sprite.scale.setScalar(0.35 * size);
    sprite.position.copy(at);
    this.group.add(sprite);
    const v = new THREE.Vector3((this.random() - 0.5) * 2, 0.6 + this.random(), (this.random() - 0.5) * 2).multiplyScalar(size);
    this.fades.push({ obj: sprite, mat: sprite.material, t: 0, life: 0.6, vel: v, grow: 0.9 * size });
  }

  ring(at: THREE.Vector3, radius: number, color: string) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: this.tex.ring, color: new THREE.Color(color), transparent: true, depthWrite: false, toneMapped: false }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.copy(at).setY(0.05);
    mesh.scale.setScalar(0.2);
    this.group.add(mesh);
    this.fades.push({ obj: mesh, mat: mesh.material as THREE.MeshBasicMaterial, t: 0, life: 0.5, grow: radius / 0.5, dispose: () => mesh.geometry.dispose() });
  }

  text(label: string, at: THREE.Vector3, color: string) {
    const key = `${label}|${color}`;
    let tex = this.textCache.get(key);
    if (!tex) {
      tex = canvasTex(256, 96, (g) => {
        g.font = "900 64px 'Trebuchet MS', 'Hiragino Maru Gothic ProN', sans-serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.lineJoin = "round";
        g.lineWidth = 12;
        g.strokeStyle = "#ffffff";
        g.strokeText(label, 128, 50);
        g.fillStyle = color;
        g.fillText(label, 128, 50);
      });
      this.textCache.set(key, tex);
    }
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }));
    sprite.scale.set(0.8, 0.3, 1);
    sprite.position.copy(at);
    sprite.renderOrder = 40;
    this.group.add(sprite);
    this.fades.push({ obj: sprite, mat: sprite.material, t: 0, life: 0.9, vel: new THREE.Vector3(0, 0.9, 0) });
  }

  private updateEffects(dt: number) {
    for (const b of [...this.bolts]) {
      const goal = b.target();
      if (!goal) {
        this.group.remove(b.sprite);
        b.sprite.material.dispose();
        this.bolts = this.bolts.filter((x) => x !== b);
        continue;
      }
      const d = goal.distanceTo(b.sprite.position);
      b.sprite.position.addScaledVector(tmp.subVectors(goal, b.sprite.position).normalize(), Math.min(d, b.speed * dt));
      b.sprite.material.rotation += dt * 8;
      b.trail -= dt;
      if (b.trail <= 0) {
        b.trail = 0.03;
        this.spark(b.sprite.position.clone(), b.color, new THREE.Vector3(0, 0.2, 0), 0.35, 0.22);
      }
      if (d < 0.12) {
        this.group.remove(b.sprite);
        b.sprite.material.dispose();
        this.bolts = this.bolts.filter((x) => x !== b);
        b.onHit(goal.clone());
      }
    }
    for (const f of [...this.fades]) {
      f.t += dt;
      const k = f.t / f.life;
      if (f.vel) f.obj.position.addScaledVector(f.vel, dt);
      if (f.grow) {
        const s = f.obj.scale.x + f.grow * dt;
        f.obj.scale.set(s, s, f.obj instanceof THREE.Sprite ? 1 : s);
      }
      f.mat.opacity = f.dispose && f.life > 1 ? 0.15 + 0.25 * Math.abs(Math.sin(f.t * 10)) : Math.max(0, 1 - k * k);
      if (k >= 1) {
        this.group.remove(f.obj);
        f.mat.dispose();
        f.dispose?.();
        this.fades = this.fades.filter((x) => x !== f);
      }
    }
    for (const pa of [...this.props]) {
      pa.t += dt;
      const k = Math.min(1, pa.t / pa.life);
      let y = 0;
      let tilt = 0;
      if (pa.kind === "float") {
        y = Math.sin(k * Math.PI) * 0.35;
        tilt = Math.sin(pa.t * 9) * 0.1 * Math.sin(k * Math.PI);
      } else if (pa.kind === "bounce") {
        const hop = (k * 3) % 1;
        y = Math.sin(hop * Math.PI) * 0.45 * (1 - k);
      } else {
        tilt = Math.sin(pa.t * 22) * 0.09 * (1 - k);
      }
      pa.prop.position.y = pa.y0 + y;
      if (pa.card) pa.card.userData.tilt = tilt;
      if (k >= 1) {
        pa.prop.position.y = pa.y0;
        if (pa.card) pa.card.userData.tilt = 0;
        this.props = this.props.filter((x) => x !== pa);
      }
    }
  }

  // ---- the frame ---------------------------------------------------------------------------------------------------

  update(dt: number): void {
    this.now += dt;
    const a = this.host.avatar();
    const env = this.host.env();
    if (!a || !env) return;
    const s = useGame.getState();
    if (s.phase === "fainted" && this.now - this.faintedAt > 2.6) this.wakeUp();
    this.story.update(dt);
    const talking = !!s.dialog || !!s.postcard || s.paused;
    // A dash: a quick slide nothing can hit.
    if (this.dashLeft > 0) {
      const step = Math.min(this.dashLeft, dt);
      this.dashLeft -= step;
      const p = a.object.position.clone().addScaledVector(this.dashDir, DASH.speed * step);
      env.clamp(p, 0.3);
      this.host.teleport(p);
      if (this.random() < 0.6) this.spark(p.clone().setY(0.3), "#ffd1ea", new THREE.Vector3(0, 0.8, 0), 0.4, 0.25);
    }
    // Walking with the keys or the thumb stick, relative to the camera.
    const k = this.keys;
    let x = (k.has("d") || k.has("arrowright") ? 1 : 0) - (k.has("a") || k.has("arrowleft") ? 1 : 0);
    let z = (k.has("s") || k.has("arrowdown") ? 1 : 0) - (k.has("w") || k.has("arrowup") ? 1 : 0);
    let push = x || z ? 1 : 0;
    if (!push && (this.stickV.x || this.stickV.y)) {
      x = this.stickV.x;
      z = this.stickV.y;
      push = Math.hypot(x, z);
    }
    if (push > 0.12 && s.phase === "play" && !talking && this.dashLeft <= 0) {
      const right = tmp2.setFromMatrixColumn(this.host.camera.matrixWorld, 0).setY(0).normalize();
      const back = new THREE.Vector3().setFromMatrixColumn(this.host.camera.matrixWorld, 2).setY(0).normalize();
      const dir = right.multiplyScalar(x).addScaledVector(back, z).setY(0).normalize();
      // A light push walks slowly (the walk eases in near its goal), a full push at full pace.
      const goal = a.object.position.clone().addScaledVector(dir, 0.25 + 0.5 * Math.min(1, push));
      env.clamp(goal, 0.3);
      this.host.walkTo(goal);
      this.keyWalking = true;
      this.pending = null;
    } else if (this.keyWalking) {
      this.keyWalking = false;
      this.host.stop();
    }
    // Standing still casts by itself (phones; see Controls.auto).
    if (s.controls.auto && s.phase === "play" && !talking) this.autoCast(dt, a);
    // Where the character is, for tests and debugging.
    if (this.now - this.heroShown > 0.2 && this.host.canvas?.parentElement) {
      this.heroShown = this.now;
      const p = a.object.position;
      this.host.canvas.parentElement.dataset.hero = `${p.x.toFixed(2)},${p.z.toFixed(2)}`;
    }
    // A cast waiting for the character to get close enough.
    if (this.pending && !talking) {
      const { spell, target } = this.pending;
      if (!this.monsters.includes(target) || target.state === "calm") this.pending = null;
      else if (target.root.position.distanceTo(a.object.position) <= SPELLS[spell].range) this.cast(spell, target);
      else this.host.walkTo(target.root.position.clone());
    }
    // Mana comes back slowly.
    const mm = maxMana(s.progress.upgrades);
    this.mana = Math.min(mm, this.mana + MANA_REGEN * dt);
    const shown = Math.floor(this.mana * 4) / 4;
    if (shown !== this.manaShown) {
      this.manaShown = shown;
      useGame.setState({ mana: shown });
    }
    if (s.combo && this.now > this.comboUntil) useGame.setState({ combo: 0 });
    // Spawning: keep the plaza lively; the boss comes after enough calmed Grumbles.
    const w = this.world;
    if (talking) this.spawnAt = Math.max(this.spawnAt, this.now + 0.5);
    if (w && s.phase === "play" && this.now > this.spawnAt) {
      const alive = this.monsters.filter((m) => m.state !== "calm");
      const boss = alive.some((m) => m.boss);
      const crowd = boss ? 0 : w.crowd; // a King fight is about the King (and the helpers he calls)
      if ((s.progress.calmed[w.sku] ?? 0) >= w.bossAfter && !boss && !this.monsters.some((m) => m.boss)) {
        this.spawn(true);
        this.spawnAt = this.now + 2;
      } else if (alive.length < crowd) {
        this.spawn();
        this.spawnAt = this.now + (alive.length < 2 ? 0.8 : 2.2);
      }
    }
    if (s.phase !== "victory" && !talking) this.updateMonsters(dt, a, env);
    this.slams = this.slams.filter((x) => x.until > this.now);
    const danger = s.phase === "play" && this.slams.some((x) => x.at.distanceTo(a.object.position) < BOSS.slam.radius);
    if (danger !== s.danger) useGame.setState({ danger });
    this.updatePickups(dt, a, env);
    this.updatePet(dt, a);
    this.updateEffects(dt);
    // Save now and then (progress also saves on stars and in the shop).
    if (this.dirty && this.now - this.savedAt > 3) this.save();
    useGame.setState((st) => (st.monsters === this.monsters.length ? st : { monsters: this.monsters.length }));
  }

  /**
   * Auto-cast: once the character has stood still for a moment, the chosen spell (or a Spark while it is
   * cooling down or short of mana) goes to the tapped Grumble if it is in range, else the nearest one.
   * Only casts that can happen right now: no walking closer, no "no target" or "no mana" messages.
   */
  private autoCast(dt: number, a: Avatar) {
    const moving = this.keyWalking || this.dashLeft > 0 || !!this.pending || !!this.host.moving?.();
    if (moving || !this.world) {
      this.stillFor = 0;
      return;
    }
    this.stillFor += dt;
    if (this.stillFor < AUTO_CAST_AFTER) return;
    const s = useGame.getState();
    const known = spellsAt(levelFor(s.progress.xp));
    const nowMs = performance.now();
    const at = a.object.position;
    const ready = (id: SpellId) => known.includes(id) && (s.readyAt[id] ?? 0) <= nowMs && this.mana >= SPELLS[id].mana;
    const alive = (m: Monster | null): m is Monster => !!m && this.monsters.includes(m) && m.state !== "calm" && m.state !== "spawn";
    const targetFor = (id: SpellId): Monster | "area" | null => {
      const sp = SPELLS[id];
      if (sp.kind === "burst") {
        const r = sp.radius ?? 2.5;
        return this.monsters.some((m) => alive(m) && m.root.position.distanceTo(at) < r + m.size * 0.3) ? "area" : null;
      }
      if (alive(this.lock) && this.lock.root.position.distanceTo(at) <= sp.range) return this.lock;
      const t = this.autoTarget(at, sp.range);
      return t && t.root.position.distanceTo(at) <= sp.range ? t : null;
    };
    for (const id of [s.spell, "spark"] as SpellId[]) {
      if (!ready(id)) continue;
      const t = targetFor(id);
      if (!t) continue;
      this.cast(id, t === "area" ? undefined : t);
      return;
    }
  }

  private patch(fn: (p: ReturnType<typeof useGame.getState>["progress"]) => ReturnType<typeof useGame.getState>["progress"]) {
    useGame.setState({ progress: fn(useGame.getState().progress) });
    this.dirty = true;
  }

  private save() {
    this.dirty = false;
    this.savedAt = this.now;
    useGame.getState().save();
  }

  dispose(): void {
    if (active === this) active = null;
    this.story.dispose();
    if (this.dirty) this.save();
    this.unsub();
    window.removeEventListener("keydown", this.onKey);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    for (const m of [...this.monsters]) this.removeMonster(m);
    for (const p of [...this.pickups]) this.removePickup(p);
    for (const b of this.bolts) b.sprite.material.dispose();
    for (const f of this.fades) {
      f.mat.dispose();
      f.dispose?.();
    }
    for (const [, s] of this.lamps) (s.material as THREE.Material).dispose();
    this.pet?.mat.dispose();
    this.shadowMat.dispose();
    for (const t of Object.values(this.tex)) t.dispose();
    for (const t of this.textCache.values()) t.dispose();
    for (const o of this.owned) o.dispose();
    this.host.scene.remove(this.group);
    useGame.setState({ boss: null, wave: null, monsters: 0 });
  }
}

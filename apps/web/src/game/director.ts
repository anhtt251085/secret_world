/**
 * Wishlight's director: plays the story beats (story.ts) in the scene. It owns Pip and Lull, the Hush (the grey,
 * muffled look of a hushed place), the song coming back, and the hand-over to the dialogue box and the
 * postcard. The game layer (layer.ts) tells it what happens; it never changes the rules of play.
 */
import * as THREE from "three";
import { cardTexture, faceCamera, type CardArt, type Owned } from "../render/cozyRoom25d";
import { hushMusic } from "../ui/MusicToggle";
import { lullArt, pipArt } from "./art";
import { WORLDS, worldRules } from "./rules";
import { playSfx } from "./sfx";
import { useGame } from "./store";
import {
  beatById,
  beatOnEnter,
  guardianBeat,
  HEART,
  hushLevel,
  isPet,
  LULL_COLORS,
  restoredBeat,
  type Beat,
  type Step,
  type StoryFx,
  type StoryState,
} from "./story";
import type { GameHost } from "./layer";

/** What the director needs from the game layer. */
export interface Stage {
  host: GameHost;
  group: THREE.Group;
  owned: Owned[];
  now(): number;
  sku(): string | null;
  isWorld(): boolean;
  bossAlive(): boolean;
  ring(at: THREE.Vector3, r: number, color: string): void;
  text(s: string, at: THREE.Vector3, color: string): void;
  /** Show (or hide) the pet; `hatch` plays the little hatching moment. */
  showPet(visible: boolean, hatch?: boolean): void;
  save(): void;
}

const UNIT = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
const tmp = new THREE.Vector3();

interface Card {
  root: THREE.Group;
  card: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  art: CardArt;
}

export class StoryDirector {
  private stage: Stage;
  private pip: Card;
  private lull: Card;
  private pipShown = false;
  private lullState: "hidden" | "here" | "flee" = "hidden";
  private lullT = 0;
  private hush = 0;
  private hushTarget = 0;
  private hushSpeed = 1.5;
  private homeHush = false;
  private later: { at: number; fn: () => void }[] = [];
  private queue: string[] = [];
  private waiting: { beat: Beat; step: number } | null = null;
  private fast = false;
  private patAt = -99;
  private pendingCard: { sku: string; image: string } | null = null;
  private starfall: { sprite: THREE.Sprite; t: number; from: THREE.Vector3 } | null = null;
  private glowTex: THREE.Texture;

  constructor(stage: Stage, glowTex: THREE.Texture) {
    this.stage = stage;
    this.glowTex = glowTex;
    this.pip = this.makeCard(pipArt(true), "story:pip");
    this.lull = this.makeCard(lullArt(this.story().lullColor, this.story().lullColor ? "happy" : "shy"), "story:lull");
  }

  // ---- state helpers ---------------------------------------------------------------------------------------------

  private story(): StoryState {
    return useGame.getState().progress.story;
  }

  private patchStory(fn: (s: StoryState) => StoryState) {
    const g = useGame.getState();
    useGame.setState({ progress: { ...g.progress, story: fn(g.progress.story) } });
  }

  private seen(id: string) {
    return this.story().seen.includes(id);
  }

  private markSeen(id: string) {
    if (!this.seen(id)) this.patchStory((s) => ({ ...s, seen: [...s.seen, id] }));
  }

  private makeCard(art: CardArt, name: string): Card {
    const root = new THREE.Group();
    root.name = name;
    root.visible = false;
    const mat = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.06, side: THREE.DoubleSide, toneMapped: false, visible: false });
    const card = new THREE.Mesh(UNIT, mat);
    card.scale.set(art.w, art.h, 1);
    faceCamera(card);
    root.add(card);
    this.stage.group.add(root);
    const c = { root, card, mat, art };
    this.setArt(c, art);
    return c;
  }

  private setArt(c: Card, art: CardArt) {
    c.art = art;
    c.card.scale.set(art.w, art.h, 1);
    cardTexture(art, this.stage.owned, { shadow: 0.5 }).then((t) => {
      if (c.art !== art) return;
      c.mat.map = t;
      c.mat.visible = true;
      c.mat.needsUpdate = true;
    });
  }

  /** The story is under way (Pip is with the character once the prologue's star has fallen). */
  private pipVisible(): boolean {
    return this.pipShown || this.seen("prologue");
  }

  // ---- what the game tells us --------------------------------------------------------------------------------------

  /** A place was entered (the layer has already reset the monsters). */
  enter(): void {
    this.later = [];
    this.queue = [];
    this.waiting = null;
    this.pendingCard = null;
    this.homeHush = false;
    if (useGame.getState().dialog) useGame.setState({ dialog: null });
    this.lullState = this.seen("finale") && !this.stage.isWorld() ? "here" : "hidden";
    this.placeCompanions(true);
    this.refreshHush(true);
    this.refreshObjective();
    const s = useGame.getState().progress;
    const beat = beatOnEnter(this.story(), this.stage.sku(), this.stage.isWorld(), s.stars);
    if (beat) {
      const sku = this.stage.sku();
      this.after(1.4, () => {
        if (this.stage.sku() === sku) this.play(beat);
      });
    }
  }

  calmed(): void {
    this.refreshHush();
  }

  guardianAppears(sku: string): void {
    this.refreshObjective();
    if (!this.seen(`guardian:${sku}`) && this.seen("prologue")) this.after(0.9, () => this.play(guardianBeat(sku).id));
  }

  /** The Guardian is cheered up: its song comes back and the colour sweeps across the island. */
  songReturns(sku: string): void {
    this.hushTarget = 0;
    this.hushSpeed = 1 / 3;
    hushMusic(0, 3);
    const a = this.stage.host.avatar();
    const fx = this.stage.host.effects;
    if (a) {
      const at = a.object.position;
      for (let i = 0; i < 6; i++)
        this.after(i * 0.35, () => {
          fx.burst("notes", tmp.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 3, 1 + Math.random(), (Math.random() - 0.5) * 3)), 4);
          fx.burst("sparkles", tmp.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 4, 0.6, (Math.random() - 0.5) * 4)), 6);
        });
      this.stage.ring(at.clone(), 6, "#fff3b0");
    }
    playSfx("star");
    useGame.getState().toast("story.songBack", { island: `@story.island.${sku}` }, "big");
  }

  /** A Wish Star was picked up. `fresh`: the first one from this island. */
  starCollected(sku: string, stars: number, fresh: boolean): void {
    this.refreshObjective();
    if (!fresh || !this.seen("prologue")) return;
    this.after(0.7, () => {
      if (this.stage.sku() !== sku) return;
      const image = this.stage.host.snapshot?.() ?? null;
      if (image) this.pendingCard = { sku, image };
      this.play(restoredBeat(sku, stars).id);
    });
  }

  /** The character touched something with magic (the prologue waits for this). */
  propTouched(): void {
    const w = this.waiting;
    if (!w) return;
    const step = w.beat.steps[w.step];
    if (step && "task" in step && step.task === "touchProp") {
      this.waiting = null;
      if (step.fx) this.fx(step.fx);
      if (this.fast) this.run(w.beat, w.step + 1);
      else this.after(1.6, () => this.run(w.beat, w.step + 1));
    }
  }

  /** A pat on the head. */
  heroTapped(): void {
    const now = this.stage.now();
    if (now - this.patAt < HEART.patEvery) return;
    this.patAt = now;
    this.addHeart(HEART.pat);
  }

  addHeart(n: number): void {
    const before = this.story().heart;
    const heart = Math.min(HEART.max, before + n);
    if (heart === before) return;
    this.patchStory((s) => ({ ...s, heart }));
    if (heart >= HEART.max && before < HEART.max && this.seen("prologue")) useGame.getState().toast("story.heartFull", undefined, "good");
  }

  /** Spend a full Heartlight (Wish Burst). */
  spendHeart(): boolean {
    if (this.story().heart < HEART.max) return false;
    this.patchStory((s) => ({ ...s, heart: 0 }));
    return true;
  }

  /** While someone is talking, the game holds still. */
  get talking(): boolean {
    return !!useGame.getState().dialog;
  }

  // ---- beats ------------------------------------------------------------------------------------------------------

  play(id: string): void {
    const beat = beatById(id);
    if (!beat || this.seen(beat.id)) return;
    if (useGame.getState().dialog || this.waiting) {
      if (!this.queue.includes(id)) this.queue.push(id);
      return;
    }
    this.run(beat, 0);
  }

  private run(beat: Beat, i: number): void {
    const step = beat.steps[i];
    if (!step) {
      this.end(beat);
      return;
    }
    if ("task" in step) {
      this.waiting = { beat, step: i };
      useGame.setState({ dialog: null });
      this.refreshObjective();
      if (this.fast) this.propTouched();
      return;
    }
    useGame.setState({ dialog: { beat: beat.id, step: i } });
    if ("say" in step) {
      if (step.fx) this.fx(step.fx);
      if (step.say === "hero") {
        const a = this.stage.host.avatar();
        if (step.emotion) a?.setEmotion(step.emotion);
        if (step.gesture && !this.fast) a?.playGesture(step.gesture);
      }
      if (!this.fast) playSfx(step.say === "pip" ? "pet" : "talk");
    }
  }

  /** The player answered or clicked on (from the dialogue box, a tap on the scene, Space or Enter). */
  advance(value?: string): void {
    const d = useGame.getState().dialog;
    if (!d) return;
    const beat = beatById(d.beat);
    const step: Step | undefined = beat?.steps[d.step];
    if (!beat || !step) {
      useGame.setState({ dialog: null });
      return;
    }
    if ("ask" in step) {
      const name = (value ?? "").trim().slice(0, 24);
      this.patchStory((s) => ({ ...s, [step.ask]: name }));
    } else if ("choose" in step) {
      this.addHeart(step.heart);
    } else if ("pet" in step) {
      if (value && isPet(value)) useGame.getState().choosePet(value);
      this.markSeen("egg");
      this.stage.showPet(true, !this.fast);
    } else if ("color" in step) {
      const c = value && LULL_COLORS.includes(value) ? value : LULL_COLORS[0];
      this.patchStory((s) => ({ ...s, lullColor: c }));
    }
    this.run(beat, d.step + 1);
  }

  /** Only a plain line advances from a tap, Space or Enter (questions need an answer). */
  advanceLine(): void {
    const d = useGame.getState().dialog;
    const step = d ? beatById(d.beat)?.steps[d.step] : undefined;
    if (step && "say" in step) this.advance();
  }

  /** Skip the rest of this scene: answers take their defaults and the effects jump to their end. */
  skip(): void {
    this.fast = true;
    for (let guard = 0; guard < 60 && (useGame.getState().dialog || this.waiting); guard++) {
      if (this.waiting) this.propTouched();
      else this.advance();
    }
    this.fast = false;
    this.hush = this.hushTarget;
    this.applyHush();
    this.runLater(true);
  }

  private end(beat: Beat): void {
    this.markSeen(beat.id);
    useGame.setState({ dialog: null });
    if (beat.id === "prologue") {
      this.pipShown = true;
      this.homeHush = false;
      this.refreshHush();
    }
    if (beat.id === "finale") {
      const g = useGame.getState();
      useGame.setState({ progress: { ...g.progress, won: true }, phase: "victory" });
    }
    this.refreshObjective();
    this.stage.save();
    if (this.pendingCard && beat.id.startsWith("restored:")) {
      useGame.setState({ postcard: this.pendingCard });
      this.pendingCard = null;
    }
    const next = this.queue.shift();
    if (next) this.after(0.4, () => this.play(next));
  }

  // ---- effects ------------------------------------------------------------------------------------------------------

  private fx(fx: StoryFx): void {
    const a = this.stage.host.avatar();
    const fxs = this.stage.host.effects;
    const head = a ? a.headTop(new THREE.Vector3()) : new THREE.Vector3(0, 1, 0);
    switch (fx) {
      case "hearts":
        fxs.burst("hearts", head, 6);
        break;
      case "glow":
        fxs.burst("hearts", head, 10);
        if (a) this.stage.ring(a.object.position.clone(), 1.2, "#ffb3d9");
        playSfx("star");
        break;
      case "starfall": {
        if (this.fast || !a) {
          this.pipShown = true;
          this.placeCompanions(true);
          break;
        }
        const cam = this.stage.host.camera;
        const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).setY(0).normalize();
        const from = a.object.position.clone().addScaledVector(right, 5).add(new THREE.Vector3(0, 6, 0));
        const mat = new THREE.SpriteMaterial({ map: this.glowTex, color: "#ffe36b", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
        const sprite = new THREE.Sprite(mat);
        sprite.scale.setScalar(0.9);
        sprite.position.copy(from);
        this.stage.group.add(sprite);
        this.starfall = { sprite, t: 0, from };
        playSfx("cast");
        break;
      }
      case "hushIn":
        if (!this.stage.isWorld()) this.homeHush = true;
        this.hushTarget = 1;
        this.hushSpeed = 1 / 2;
        hushMusic(1, 2);
        if (!this.fast) playSfx("fizzle");
        break;
      case "bloom":
        this.homeHush = false;
        this.hushTarget = 0;
        this.hushSpeed = 1 / 2.4;
        hushMusic(0, 2.4);
        if (a && !this.fast) {
          this.stage.ring(a.object.position.clone(), 4, "#fff3b0");
          for (let i = 0; i < 5; i++) this.after(i * 0.3, () => fxs.burst("sparkles", head.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, -0.4, (Math.random() - 0.5) * 3)), 8));
          playSfx("star");
        }
        break;
      case "pipShine":
        if (!this.fast) fxs.burst("sparkles", this.pip.root.position.clone().add(new THREE.Vector3(0, 0.3, 0)), 8);
        break;
      case "lullAppear":
        this.lullState = "here";
        this.lullT = 0;
        this.setArt(this.lull, lullArt(this.story().lullColor, this.story().lullColor ? "happy" : "shy", !this.seen("finale") && !this.story().lullColor));
        this.placeCompanions(true);
        if (!this.fast) fxs.burst("sparkles", this.lull.root.position.clone().add(new THREE.Vector3(0, 0.4, 0)), 6);
        break;
      case "lullFlee":
        this.lullState = this.fast ? "hidden" : "flee";
        this.lullT = 0;
        break;
      case "lullColor": {
        const c = this.story().lullColor ?? LULL_COLORS[0];
        this.setArt(this.lull, lullArt(c, "happy"));
        this.fx("bloom"); // its own colour, and everyone else's, come back at once
        if (!this.fast) {
          fxs.burst("hearts", this.lull.root.position.clone().add(new THREE.Vector3(0, 0.6, 0)), 10);
          this.stage.ring(this.lull.root.position.clone(), 1.4, c);
        }
        break;
      }
    }
  }

  // ---- the Hush ---------------------------------------------------------------------------------------------------

  private refreshHush(snap = false): void {
    const sku = this.stage.sku();
    const w = worldRules(sku);
    const p = useGame.getState().progress;
    const target = hushLevel({
      isWorld: this.stage.isWorld(),
      restored: !!sku && p.stars.includes(sku),
      calmed: w ? (p.calmed[w.sku] ?? 0) : 0,
      need: w?.bossAfter ?? 1,
      prologueHush: this.homeHush,
    });
    // A world whose song came back this visit stays bright, even while its counters reset.
    if (this.hushTarget === 0 && this.hushSpeed < 0.5 && !snap) return;
    this.hushTarget = target;
    this.hushSpeed = 1.2;
    if (snap) {
      this.hush = target;
      this.applyHush();
    }
    hushMusic(target, snap ? 0.05 : 0.8);
  }

  private applyHush(): void {
    const c = this.stage.host.canvas;
    if (!c) return;
    const h = this.hush;
    c.style.filter = h > 0.003 ? `saturate(${(1 - 0.88 * h).toFixed(3)}) brightness(${(1 - 0.1 * h).toFixed(3)}) contrast(${(1 - 0.08 * h).toFixed(3)})` : "";
    c.parentElement?.setAttribute("data-hush", h.toFixed(2));
  }

  // ---- objectives -------------------------------------------------------------------------------------------------

  refreshObjective(): void {
    const p = useGame.getState().progress;
    const sku = this.stage.sku();
    const w = worldRules(sku);
    const set = (key: string, params?: Record<string, string>) => useGame.setState({ objective: { key, params } });
    if (!this.seen("prologue")) {
      if (this.waiting) set("story.obj.touch");
      else useGame.setState({ objective: null });
      return;
    }
    if (this.seen("finale")) return set("story.obj.free");
    if (p.stars.length >= WORLDS.length) return set("story.obj.home");
    if (w && !p.stars.includes(w.sku)) return set(this.stage.bossAlive() ? "story.obj.guardian" : "story.obj.cheer", { guardian: `@story.guardian.${w.monster.id}` });
    if (p.stars.length === 0) return set("story.obj.travel");
    set("story.obj.next", { n: String(p.stars.length) });
  }

  // ---- every frame --------------------------------------------------------------------------------------------------

  private after(seconds: number, fn: () => void) {
    this.later.push({ at: this.stage.now() + seconds, fn });
  }

  private runLater(all = false) {
    const now = this.stage.now();
    const due = this.later.filter((l) => all || l.at <= now);
    if (!due.length) return;
    this.later = this.later.filter((l) => !due.includes(l));
    for (const l of due) l.fn();
  }

  private placeCompanions(snap: boolean) {
    const a = this.stage.host.avatar();
    if (!a) return;
    const cam = this.stage.host.camera;
    const right = tmp.setFromMatrixColumn(cam.matrixWorld, 0).setY(0).normalize();
    const pipGoal = a.object.position.clone().addScaledVector(right, 0.55).add(new THREE.Vector3(0, 1.05, 0));
    if (snap) this.pip.root.position.copy(pipGoal);
    else this.pip.root.position.lerp(pipGoal, 0.08);
    if (snap) this.lull.root.position.copy(a.object.position).addScaledVector(right, -1.5).add(new THREE.Vector3(0, 0.5, -0.4));
  }

  update(dt: number): void {
    this.runLater();
    const t = this.stage.now();
    // The falling star.
    const sf = this.starfall;
    if (sf) {
      sf.t += dt / 0.9;
      const goal = this.pip.root.position;
      const k = Math.min(1, sf.t);
      sf.sprite.position.lerpVectors(sf.from, goal, k * k);
      sf.sprite.scale.setScalar(0.9 + Math.sin(t * 40) * 0.1);
      if (Math.random() < 0.7) this.stage.host.effects.burst("sparkles", sf.sprite.position.clone(), 1);
      if (k >= 1) {
        this.stage.group.remove(sf.sprite);
        sf.sprite.material.dispose();
        this.starfall = null;
        this.pipShown = true;
        this.stage.host.effects.burst("sparkles", goal.clone(), 12);
        this.stage.ring(goal.clone().setY(0), 1, "#ffe36b");
        playSfx("star");
      }
    }
    // Pip bobs at the character's shoulder, brighter with every Wish Star.
    this.pip.root.visible = this.pipVisible() && !this.starfall;
    if (this.pip.root.visible) {
      this.placeCompanions(false);
      this.pip.card.position.y = Math.sin(t * 2.2) * 0.06;
      this.pip.card.userData.tilt = Math.sin(t * 1.7) * 0.15;
      const stars = useGame.getState().progress.stars.length;
      const s = 0.85 + Math.min(1, stars / WORLDS.length) * 0.35 + (this.seen("finale") ? 0.15 : 0);
      this.pip.card.scale.set(this.pip.art.w * s, this.pip.art.h * s, 1);
    }
    // Lull flutters (and flies away when it is seen too early).
    this.lull.root.visible = this.lullState !== "hidden";
    if (this.lull.root.visible) {
      this.lullT += dt;
      const flap = 1 + Math.sin(t * 14) * 0.06;
      this.lull.card.scale.set(this.lull.art.w * flap, this.lull.art.h, 1);
      this.lull.card.position.y = Math.sin(t * 2) * 0.08;
      if (this.lullState === "flee") {
        this.lull.root.position.add(new THREE.Vector3(-1.5 * dt, 2.2 * dt, -1 * dt));
        if (this.lullT > 1.6) this.lullState = "hidden";
      }
    }
    // The Hush eases toward its target.
    if (Math.abs(this.hush - this.hushTarget) > 0.001) {
      const step = dt * this.hushSpeed;
      this.hush = this.hush < this.hushTarget ? Math.min(this.hushTarget, this.hush + step) : Math.max(this.hushTarget, this.hush - step);
      this.applyHush();
    }
  }

  dispose(): void {
    for (const c of [this.pip, this.lull]) {
      this.stage.group.remove(c.root);
      c.mat.dispose();
    }
    if (this.starfall) this.starfall.sprite.material.dispose();
    const c = this.stage.host.canvas;
    if (c) c.style.filter = "";
    hushMusic(0, 0.3);
    useGame.setState({ dialog: null, objective: null });
  }
}


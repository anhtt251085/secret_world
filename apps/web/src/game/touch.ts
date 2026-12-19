/**
 * One-thumb controls for phones and tablets (docs/v2_game.md, "Playing on a phone").
 *
 * A finger on the scene is read as one of three gestures:
 * - slide and hold: a floating joystick appears under the thumb and the character walks that way;
 * - a quick, fast flick: a dash in that direction;
 * - a short tap: left to the scene's click handler (walk there, touch a prop, pick a target, advance a line).
 * A second finger cancels the stick so the camera can turn and zoom (OrbitControls, two fingers).
 * Mouse and pen-less desktops never see the stick: it only reacts to touch pointers.
 */

/** Pixels the thumb must travel before a touch becomes a stick (a tap stays below it). */
export const STICK_START = 14;
/** Pixels from the stick's centre to its rim: full speed there. */
export const STICK_RADIUS = 52;
/** A flick: released this quickly, after travelling this far... */
export const FLICK_MS = 240;
export const FLICK_PX = 46;
/** ...at this speed (px per ms) over its last moments. */
export const FLICK_SPEED = 0.55;

export type Release = { kind: "tap" } | { kind: "stop" } | { kind: "dash"; x: number; y: number };

/**
 * What a lifted finger meant. dx/dy: from where it went down; ms: how long it was down;
 * speed: px/ms over the last moments; stick: whether the joystick had appeared.
 */
export function classifyRelease(g: { dx: number; dy: number; ms: number; speed: number; stick: boolean }): Release {
  const dist = Math.hypot(g.dx, g.dy);
  if (g.ms <= FLICK_MS && dist >= FLICK_PX && g.speed >= FLICK_SPEED) return { kind: "dash", x: g.dx / dist, y: g.dy / dist };
  return g.stick ? { kind: "stop" } : { kind: "tap" };
}

/** The stick's direction and push (0..1) for a thumb offset; y grows downward like the screen. */
export function stickVector(dx: number, dy: number): { x: number; y: number; push: number } {
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return { x: 0, y: 0, push: 0 };
  const push = Math.min(1, d / STICK_RADIUS);
  return { x: (dx / d) * push, y: (dy / d) * push, push };
}

export interface PadTarget {
  /** Whether a touch may move the character now (false while a story line is up, a panel is open...). */
  canMove(): boolean;
  /** Screen-space push: x right, y down, length 0..1; (0, 0) lets go. */
  stick(x: number, y: number): void;
  dash(x: number, y: number): void;
}

/**
 * Listens to touch pointers on the scene canvas and draws the floating stick in the scene's container.
 * The scene's own click handler still sees taps; it should ignore a click when `consumed()` says the touch
 * was a stick or a flick.
 */
export class TouchPad {
  private el: HTMLElement;
  private host: HTMLElement;
  private target: PadTarget;
  private base: HTMLDivElement;
  private knob: HTMLDivElement;
  private touches = new Set<number>();
  private id: number | null = null;
  private start = { x: 0, y: 0, t: 0 };
  private last: { x: number; y: number; t: number }[] = [];
  private active = false;
  private used = false;
  private usedAt = 0;

  constructor(el: HTMLElement, target: PadTarget) {
    this.el = el;
    this.host = el.parentElement ?? el;
    this.target = target;
    this.base = document.createElement("div");
    this.base.className = "touch-stick";
    this.base.dataset.testid = "touch-stick";
    this.knob = document.createElement("div");
    this.knob.className = "knob";
    this.base.appendChild(this.knob);
    this.host.appendChild(this.base);
    el.addEventListener("pointerdown", this.onDown);
    window.addEventListener("pointermove", this.onMove, { passive: true });
    window.addEventListener("pointerup", this.onUp);
    window.addEventListener("pointercancel", this.onCancel);
  }

  /** True right after a stick or a flick ended: the click that follows is not a tap. */
  consumed(): boolean {
    return this.used && performance.now() - this.usedAt < 400;
  }

  private local(e: PointerEvent) {
    const r = this.host.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private onDown = (e: PointerEvent) => {
    if (e.pointerType !== "touch") return;
    this.touches.add(e.pointerId);
    if (this.touches.size > 1) {
      // Two fingers turn and zoom the camera: the stick lets go.
      this.cancel();
      return;
    }
    this.id = e.pointerId;
    // Event times, not "now": they say when the finger really moved, even when a busy frame delays the event.
    this.start = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    this.last = [{ ...this.start }];
    this.active = false;
    this.used = false;
  };

  private onMove = (e: PointerEvent) => {
    if (e.pointerId !== this.id) return;
    const now = e.timeStamp;
    this.last.push({ x: e.clientX, y: e.clientY, t: now });
    while (this.last.length > 2 && now - this.last[0].t > 90) this.last.shift();
    const dx = e.clientX - this.start.x;
    const dy = e.clientY - this.start.y;
    if (!this.active) {
      if (Math.hypot(dx, dy) < STICK_START) return;
      // A fast flick is not a stick: wait to see whether it ends quickly.
      if (now - this.start.t < 120 && this.speed() > FLICK_SPEED) return;
      if (!this.target.canMove()) return;
      this.active = true;
      this.used = true;
      const p = this.local(e);
      // The stick appears where the thumb went down, so the first push already points the right way.
      this.base.style.left = `${p.x - dx}px`;
      this.base.style.top = `${p.y - dy}px`;
      this.base.dataset.on = "1";
    }
    const v = stickVector(dx, dy);
    this.knob.style.transform = `translate(${v.x * STICK_RADIUS}px, ${v.y * STICK_RADIUS}px)`;
    this.target.stick(v.x, v.y);
  };

  private speed(): number {
    const a = this.last[0];
    const b = this.last[this.last.length - 1];
    const ms = Math.max(1, b.t - a.t);
    return Math.hypot(b.x - a.x, b.y - a.y) / ms;
  }

  private onUp = (e: PointerEvent) => {
    this.touches.delete(e.pointerId);
    if (e.pointerId !== this.id) return;
    const now = e.timeStamp;
    this.last.push({ x: e.clientX, y: e.clientY, t: now });
    const r = classifyRelease({
      dx: e.clientX - this.start.x,
      dy: e.clientY - this.start.y,
      ms: now - this.start.t,
      speed: this.speed(),
      stick: this.active,
    });
    this.id = null;
    if (r.kind === "dash" && this.target.canMove()) {
      this.used = true;
      this.target.dash(r.x, r.y);
    }
    if (this.active) this.target.stick(0, 0);
    this.hide();
    if (this.used) this.usedAt = performance.now();
  };

  private onCancel = (e: PointerEvent) => {
    this.touches.delete(e.pointerId);
    if (e.pointerId === this.id) this.cancel();
  };

  private cancel() {
    if (this.active) this.target.stick(0, 0);
    if (this.active || this.id !== null) {
      this.used = true;
      this.usedAt = performance.now();
    }
    this.id = null;
    this.hide();
  }

  private hide() {
    this.active = false;
    this.base.dataset.on = "";
    this.knob.style.transform = "";
  }

  dispose(): void {
    this.el.removeEventListener("pointerdown", this.onDown);
    window.removeEventListener("pointermove", this.onMove);
    window.removeEventListener("pointerup", this.onUp);
    window.removeEventListener("pointercancel", this.onCancel);
    this.base.remove();
  }
}

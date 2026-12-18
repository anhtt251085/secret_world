/**
 * What the HUD shows, shared between the game layer (three.js, writes) and the HUD (React, reads).
 * Saved progress lives in localStorage on this device; see docs/v2_game.md for moving it to the server.
 */
import { create } from "zustand";
import {
  levelFor,
  maxHearts,
  maxMana,
  newProgress,
  parseProgress,
  type PetId,
  type Progress,
  type SpellId,
  upgradeCost,
  type Upgrades,
} from "./rules";

export const SAVE_KEY = "tla.game.v1";

export interface Toast {
  id: number;
  /** i18n key (game.*) and its parameters. */
  key: string;
  params?: Record<string, string>;
  tone?: "good" | "bad" | "big";
}

export interface GameView {
  progress: Progress;
  hearts: number;
  mana: number;
  spell: SpellId;
  /** performance.now() (ms) when each spell is ready again. */
  readyAt: Partial<Record<SpellId, number>>;
  combo: number;
  boss: { name: string; hp: number; max: number } | null;
  /** Monsters calmed in this world since its last boss, and how many bring the boss. */
  wave: { calmed: number; need: number } | null;
  phase: "play" | "fainted" | "victory";
  shieldReady: boolean;
  hurtAt: number;
  /** Monsters on the field (for tests and the HUD). */
  monsters: number;
  /** The character stands in a King's slam ring that is about to land. */
  danger: boolean;
  toasts: Toast[];
  sfx: boolean;
  select(spell: SpellId): void;
  buy(which: keyof Upgrades): boolean;
  choosePet(pet: PetId): void;
  toast(key: string, params?: Record<string, string>, tone?: Toast["tone"]): void;
  save(): void;
  reset(): void;
  setSfx(on: boolean): void;
}

function load(): Progress {
  try {
    return parseProgress(localStorage.getItem(SAVE_KEY));
  } catch {
    return newProgress();
  }
}
function savedSfx(): boolean {
  try {
    return localStorage.getItem("tla.sfx") !== "off";
  } catch {
    return true;
  }
}

let toastId = 0;
const first = load();

export const useGame = create<GameView>((set, get) => ({
  progress: first,
  hearts: maxHearts(first.upgrades),
  mana: maxMana(first.upgrades),
  spell: "spark",
  readyAt: {},
  combo: 0,
  boss: null,
  wave: null,
  phase: "play",
  shieldReady: false,
  hurtAt: 0,
  monsters: 0,
  danger: false,
  toasts: [],
  sfx: savedSfx(),
  select: (spell) => set({ spell }),
  buy(which) {
    const p = get().progress;
    const cost = upgradeCost(p.upgrades, which);
    if (cost === null || p.coins < cost) return false;
    const upgrades = { ...p.upgrades, [which]: p.upgrades[which] + 1 };
    const progress = { ...p, coins: p.coins - cost, upgrades };
    set({
      progress,
      hearts: which === "heart" ? maxHearts(upgrades) : get().hearts,
      mana: which === "mana" ? maxMana(upgrades) : get().mana,
    });
    get().save();
    return true;
  },
  choosePet(pet) {
    set({ progress: { ...get().progress, pet } });
    get().save();
  },
  toast(key, params, tone) {
    const t: Toast = { id: ++toastId, key, params, tone };
    set({ toasts: [...get().toasts.slice(-3), t] });
    setTimeout(() => set({ toasts: get().toasts.filter((x) => x.id !== t.id) }), tone === "big" ? 3600 : 2400);
  },
  save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(get().progress));
    } catch {
      /* not saved on this device */
    }
  },
  reset() {
    const progress = newProgress();
    set({ progress, hearts: maxHearts(progress.upgrades), mana: maxMana(progress.upgrades), phase: "play", combo: 0, readyAt: {} });
    get().save();
  },
  setSfx(on) {
    try {
      localStorage.setItem("tla.sfx", on ? "on" : "off");
    } catch {
      /* not remembered */
    }
    set({ sfx: on });
  },
}));

export const levelOf = (p: Progress) => levelFor(p.xp);

/**
 * Wishlight, the story of Sparkle Quest (docs/v2_story.md): the beats, which one plays when, and the saved
 * story state. Pure data and rules; the scene side is director.ts, the dialogue box is ui/StoryDialog.tsx.
 * Every line is an i18n key (story.*) with {hero}, {you}, {guardian}, {island} and {n} filled in.
 */
import { PETS, type PetId, WORLDS } from "./rules";

export type Speaker = "hero" | "pip" | "guardian" | "lull" | "note";
/** Things that happen in the scene when a step starts. */
export type StoryFx = "starfall" | "hushIn" | "bloom" | "hearts" | "glow" | "lullAppear" | "lullFlee" | "lullColor" | "pipShine";

export type Step =
  | { say: Speaker; key: string; gesture?: string; emotion?: string; fx?: StoryFx }
  /** A name typed by the player (kept on this device only). */
  | { ask: "hero" | "you"; key: string }
  /** Kind words to choose from; any choice fills Heartlight. */
  | { choose: string[]; key: string; heart: number }
  | { pet: true; key: string }
  | { color: true; key: string }
  /** The dialogue box closes until the player does something (objective shown in the HUD). */
  | { task: "touchProp"; key: string; fx?: StoryFx };

export interface Beat {
  id: string;
  steps: Step[];
  /** Shown in the HUD when the beat ends, until the next beat replaces it. */
  objective?: string;
}

export interface StoryState {
  /** Beats already played (ids). */
  seen: string[];
  hero: string;
  you: string;
  /** Heartlight, 0 to 100: talking to the character, pats and kind words fill it. */
  heart: number;
  /** Lull's own colour, chosen in the finale. */
  lullColor: string | null;
}

export const newStory = (): StoryState => ({ seen: [], hero: "", you: "", heart: 0, lullColor: null });

export const HEART = {
  max: 100,
  /** A chat message in the app. */
  chat: 15,
  /** A pat on the head (tapping the character), at most once every `patEvery` seconds. */
  pat: 6,
  patEvery: 3,
  /** Wish Burst: everything within this radius (m) takes `damage` (before spell power). */
  burstRadius: 4.5,
  burstDamage: 10,
};

/** The colours offered for Lull in the finale. */
export const LULL_COLORS = ["#ff8fb8", "#ffc56b", "#8fe3a0", "#7fc8ff", "#b99bff", "#ff9a6b"];

/** The mystery, by how many Wish Stars the player has (in any order of islands). */
export const MYSTERY: Record<number, string> = { 1: "egg", 2: "dust", 5: "lull", 8: "note", 10: "allStars" };

const say = (who: Speaker, key: string, extra: Partial<{ gesture: string; emotion: string; fx: StoryFx }> = {}): Step => ({ say: who, key, ...extra });

export const PROLOGUE: Beat = {
  id: "prologue",
  objective: "story.obj.travel",
  steps: [
    say("hero", "story.p.wake", { gesture: "hop", emotion: "surprise" }),
    { ask: "hero", key: "story.p.askHero" },
    say("hero", "story.p.named", { gesture: "twirl", emotion: "joy" }),
    { ask: "you", key: "story.p.askYou" },
    say("hero", "story.p.remember", { gesture: "wave", emotion: "joy", fx: "hearts" }),
    say("pip", "story.p.crash", { fx: "starfall" }),
    say("pip", "story.p.pip"),
    say("pip", "story.p.hush", { fx: "hushIn" }),
    say("hero", "story.p.scared", { gesture: "shy", emotion: "sadness" }),
    { choose: ["story.p.kind1", "story.p.kind2", "story.p.kind3"], key: "story.p.chooseKind", heart: 100 },
    say("hero", "story.p.glow", { gesture: "cheer", emotion: "joy", fx: "glow" }),
    say("pip", "story.p.heartlight"),
    say("pip", "story.p.try"),
    { task: "touchProp", key: "story.obj.touch", fx: "bloom" },
    say("hero", "story.p.colour", { gesture: "jump", emotion: "joy" }),
    say("pip", "story.p.islands"),
    say("pip", "story.p.go", { fx: "pipShine" }),
  ],
};

const HERO_ARRIVE = ["story.arriveHero.0", "story.arriveHero.1", "story.arriveHero.2"];

/** First visit to a hushed island. */
export function arriveBeat(sku: string): Beat {
  const i = Math.max(0, WORLDS.findIndex((w) => w.sku === sku));
  const steps: Step[] = [say("pip", `story.arrive.${sku}`), say("hero", HERO_ARRIVE[i % HERO_ARRIVE.length], { gesture: "cheer", emotion: "joy" })];
  if (i === 0) steps.push(say("pip", "story.arriveTip"));
  return { id: `arrive:${sku}`, steps, objective: "story.obj.cheer" };
}

/** The Guardian shows up (first time on each island). */
export function guardianBeat(sku: string): Beat {
  const w = WORLDS.find((x) => x.sku === sku);
  const id = w?.monster.id ?? "";
  return {
    id: `guardian:${sku}`,
    objective: "story.obj.guardian",
    steps: [say("guardian", `story.g.${id}.hushed`), say("hero", "story.gHero", { gesture: "nod", emotion: "curious" })],
  };
}

/** After the Guardian's star: thanks, then the mystery beat for this many stars. */
export function restoredBeat(sku: string, stars: number): Beat {
  const w = WORLDS.find((x) => x.sku === sku);
  const id = w?.monster.id ?? "";
  const steps: Step[] = [say("guardian", `story.g.${id}.thanks`, { fx: "hearts" }), say("pip", "story.restored", { fx: "pipShine" })];
  const m = MYSTERY[stars];
  let objective: string | undefined = "story.obj.next";
  if (m === "egg") steps.push(say("pip", "story.m.egg1"), { pet: true, key: "story.m.eggAsk" }, say("hero", "story.m.egg2", { gesture: "cheer", emotion: "joy", fx: "hearts" }));
  if (m === "dust") steps.push(say("pip", "story.m.dust1"), say("hero", "story.m.dust2", { gesture: "think", emotion: "curious" }));
  if (m === "lull")
    steps.push(
      say("lull", "story.m.lull1", { fx: "lullAppear" }),
      say("hero", "story.m.lull2", { gesture: "wave", emotion: "surprise" }),
      say("pip", "story.m.lull3", { fx: "lullFlee" }),
    );
  if (m === "note") steps.push(say("note", "story.m.note1"), say("hero", "story.m.note2", { gesture: "shy", emotion: "sadness" }));
  if (m === "allStars") {
    steps.push(say("pip", "story.m.home", { gesture: "hop" }));
    objective = "story.obj.home";
  }
  return { id: `restored:${sku}:${stars}`, steps, objective };
}

export const FINALE: Beat = {
  id: "finale",
  objective: "story.obj.free",
  steps: [
    say("lull", "story.f.1", { fx: "lullAppear" }),
    say("pip", "story.f.2", { fx: "hushIn" }),
    say("hero", "story.f.3", { gesture: "think", emotion: "curious" }),
    { choose: ["story.f.kind1", "story.f.kind2", "story.f.kind3"], key: "story.f.chooseKind", heart: 100 },
    say("lull", "story.f.4"),
    { color: true, key: "story.f.colorAsk" },
    say("lull", "story.f.5", { fx: "lullColor" }),
    say("lull", "story.f.6", { fx: "hearts" }),
    say("hero", "story.f.7", { gesture: "cheer", emotion: "joy", fx: "hearts" }),
    say("pip", "story.f.8", { fx: "pipShine" }),
    say("note", "story.f.end"),
  ],
};

export function beatById(id: string): Beat | null {
  if (id === "prologue") return PROLOGUE;
  if (id === "finale") return FINALE;
  const [kind, sku, n] = id.split(":");
  if (!WORLDS.some((w) => w.sku === sku)) return null;
  if (kind === "arrive") return arriveBeat(sku);
  if (kind === "guardian") return guardianBeat(sku);
  if (kind === "restored") return restoredBeat(sku, Number(n) || 0);
  return null;
}

const HOME_SKUS = new Set(["env_cozy_home", "", "null", "undefined"]);
/** Rooms (not open worlds) count as the Nest for the story. */
export const isHome = (sku: string | null | undefined, isWorld: boolean) => !isWorld || HOME_SKUS.has(String(sku ?? ""));

/** What should play on entering a place (null: nothing). */
export function beatOnEnter(story: StoryState, sku: string | null | undefined, isWorld: boolean, stars: string[]): string | null {
  const seen = new Set(story.seen);
  if (!seen.has("prologue")) return isWorld ? null : "prologue";
  if (!isWorld) return stars.length >= WORLDS.length && !seen.has("finale") ? "finale" : null;
  if (sku && !stars.includes(sku) && !seen.has(`arrive:${sku}`)) return `arrive:${sku}`;
  return null;
}

/** How hushed (grey and muffled) a place is: 0 bright, 1 fully hushed. */
export function hushLevel(o: { isWorld: boolean; restored: boolean; calmed: number; need: number; prologueHush?: boolean }): number {
  if (!o.isWorld) return o.prologueHush ? 1 : 0;
  if (o.restored) return 0;
  return Math.max(0.25, 1 - 0.6 * Math.min(1, o.calmed / Math.max(1, o.need)));
}

export const fill = (template: string, params: Record<string, string>) => template.replace(/\{(\w+)\}/g, (_, k: string) => params[k] ?? `{${k}}`);

/** Read the saved story (older saves have none). */
export function parseStory(v: unknown): StoryState {
  const base = newStory();
  if (!v || typeof v !== "object") return base;
  const s = v as Partial<StoryState>;
  const str = (x: unknown, max: number) => (typeof x === "string" ? x.slice(0, max) : "");
  return {
    seen: Array.isArray(s.seen) ? s.seen.filter((x): x is string => typeof x === "string").slice(0, 200) : [],
    hero: str(s.hero, 24),
    you: str(s.you, 24),
    heart: typeof s.heart === "number" && Number.isFinite(s.heart) ? Math.max(0, Math.min(HEART.max, s.heart)) : 0,
    lullColor: typeof s.lullColor === "string" && LULL_COLORS.includes(s.lullColor) ? s.lullColor : null,
  };
}

/** The pet appears once it has hatched (the first Wish Star), or for saves from before the story. */
export const petHatched = (story: StoryState, stars: number) => stars > 0 || story.seen.includes("egg");

export const isPet = (x: string): x is PetId => (PETS as string[]).includes(x);

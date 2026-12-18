/**
 * Sparkle Quest: the game's rules as plain data and pure functions (no three.js, no DOM), so they are easy to
 * test and to move to the server later. The design and the reasons behind every number are in
 * docs/v2_game.md; keep the two in step.
 */
import { newStory, parseStory, type StoryState } from "./story";

// ---- spells ------------------------------------------------------------------------------------------------

export type SpellId = "spark" | "bubble" | "bloom" | "rainbow";

export interface Spell {
  id: SpellId;
  icon: string;
  /** Mana it costs. */
  mana: number;
  /** Seconds before it can be cast again. */
  cooldown: number;
  /** Damage before upgrades. */
  damage: number;
  /** How far it reaches (m). */
  range: number;
  /** "bolt" flies to one target, "trap" freezes one target in a bubble, "burst" hits all around, "beam" pierces a line. */
  kind: "bolt" | "trap" | "burst" | "beam";
  /** Burst radius or beam width (m). */
  radius?: number;
  /** Seconds a trapped monster is frozen. */
  freeze?: number;
  /** Character level that learns it. */
  unlock: number;
}

export const SPELLS: Record<SpellId, Spell> = {
  spark: { id: "spark", icon: "✨", mana: 0, cooldown: 0.45, damage: 1, range: 7, kind: "bolt", unlock: 1 },
  bubble: { id: "bubble", icon: "🫧", mana: 2, cooldown: 3, damage: 1, range: 7, kind: "trap", freeze: 3.5, unlock: 2 },
  bloom: { id: "bloom", icon: "🌸", mana: 3, cooldown: 5, damage: 3, range: 0, radius: 2.8, kind: "burst", unlock: 3 },
  rainbow: { id: "rainbow", icon: "🌈", mana: 5, cooldown: 8, damage: 8, range: 9, radius: 0.9, kind: "beam", unlock: 5 },
};
export const SPELL_ORDER: SpellId[] = ["spark", "bubble", "bloom", "rainbow"];

// ---- worlds and monsters -------------------------------------------------------------------------------------

export type Behavior = "hopper" | "drifter" | "charger" | "shy";

export interface MonsterKind {
  id: string;
  /** Art: body shape and colours (see game/art.ts). */
  body: "blob" | "gummy" | "puffer" | "lantern" | "snow" | "shroom" | "cloud" | "crab" | "glitch";
  color: string;
  accent: string;
  behavior: Behavior;
  hp: number;
  speed: number;
  /** Metres it notices the character from. */
  sight: number;
  xp: number;
  coins: [number, number];
}

export interface WorldRules {
  sku: string;
  /** Difficulty tier 1-5: monster health and the boss grow with it. */
  tier: number;
  monster: MonsterKind;
  /** Grumbles calmed before the boss shows up. */
  bossAfter: number;
  /** Most monsters on the plaza at once. */
  crowd: number;
}

const m = (id: string, body: MonsterKind["body"], color: string, accent: string, behavior: Behavior, hp: number, speed: number, coins: [number, number]): MonsterKind => ({
  id,
  body,
  color,
  accent,
  behavior,
  hp,
  speed,
  sight: behavior === "shy" ? 3.5 : 4.5,
  xp: hp * 4,
  coins,
});

/** The open worlds in the order the quest suggests (difficulty goes up). */
export const WORLDS: WorldRules[] = [
  { sku: "env_sakura_hills", tier: 1, monster: m("petal_slime", "blob", "#ffb3cb", "#ff6f9a", "hopper", 3, 1.1, [1, 2]), bossAfter: 8, crowd: 4 },
  { sku: "env_candy_kingdom", tier: 1, monster: m("gummy_grumble", "gummy", "#8fe3a0", "#ff6f91", "hopper", 3, 1.2, [1, 3]), bossAfter: 8, crowd: 4 },
  { sku: "env_sunset_beach", tier: 2, monster: m("sand_crab", "crab", "#ff8f6b", "#ffd36b", "charger", 4, 1.0, [2, 3]), bossAfter: 9, crowd: 5 },
  { sku: "env_coral_reef", tier: 2, monster: m("puff_grumble", "puffer", "#ffd36b", "#ff9f5a", "drifter", 4, 0.9, [2, 3]), bossAfter: 9, crowd: 5 },
  { sku: "env_mushroom_forest", tier: 3, monster: m("shroomling", "shroom", "#c26be0", "#fff4e6", "hopper", 5, 1.3, [2, 4]), bossAfter: 10, crowd: 5 },
  { sku: "env_snow_village", tier: 3, monster: m("snow_puff", "snow", "#f4f8ff", "#7fc8ff", "charger", 5, 1.2, [2, 4]), bossAfter: 10, crowd: 6 },
  { sku: "env_lantern_town", tier: 4, monster: m("lantern_wisp", "lantern", "#ffb13b", "#e8263d", "drifter", 6, 1.3, [3, 5]), bossAfter: 11, crowd: 6 },
  { sku: "env_cloud_kingdom", tier: 4, monster: m("storm_puff", "cloud", "#b8c4e8", "#ffd36b", "charger", 6, 1.4, [3, 5]), bossAfter: 11, crowd: 6 },
  { sku: "env_neon_city", tier: 5, monster: m("glitchling", "glitch", "#29e6ff", "#ff3bd4", "charger", 6, 1.5, [3, 6]), bossAfter: 12, crowd: 6 },
  { sku: "env_neon_rain", tier: 5, monster: m("drip_glitch", "glitch", "#9b7bff", "#29e6ff", "drifter", 6, 1.5, [3, 6]), bossAfter: 12, crowd: 6 },
];
export const worldRules = (sku: string | null | undefined): WorldRules | undefined => WORLDS.find((w) => w.sku === sku);

/** Chargers: warning shake (s), dash speed (m/s) and length (s). The dash goes where she stood at the warning. */
export const CHARGE = { warn: 0.85, speed: 4, seconds: 0.5 };

/** The rare golden Lucky Grumble: runs away, is gone in 12 s, and drops treasure. */
export const LUCKY = { chance: 0.08, hp: 2, speed: 2.2, seconds: 12, coins: [8, 12] as [number, number] };

export const monsterHp = (kind: MonsterKind, tier: number) => Math.round(kind.hp * (1 + 0.1 * (tier - 1)));
export const BOSS = {
  /** Slam rings land where the character stands: warning time (s), radius (m), how often (s). */
  slam: { warn: 1.6, radius: 1.5, every: 6 },
  /** Calls two helpers this often (s). */
  summonEvery: 14,
  /** Keeps about this far from the character (it is big: it never covers her). */
  keep: 2.8,
  scale: 2.1,
};
export const bossHp = (tier: number) => 8 + 8 * tier;

// ---- the character -------------------------------------------------------------------------------------------

export interface Upgrades {
  heart: number;
  mana: number;
  power: number;
  treat: number;
}
export const UPGRADE_COST: Record<keyof Upgrades, number[]> = {
  heart: [60, 120, 200],
  mana: [50, 100, 160],
  power: [80, 160, 260],
  treat: [40, 90, 150],
};
export const maxHearts = (u: Upgrades) => 5 + u.heart;
export const maxMana = (u: Upgrades) => 6 + u.mana;
export const MANA_REGEN = 0.6; // per second
export const HURT_GRACE = 1.5; // seconds of safety after being bumped
export const spellDamage = (spell: Spell, u: Upgrades) => Math.round(spell.damage * (1 + 0.25 * u.power) * 100) / 100;
export function upgradeCost(u: Upgrades, which: keyof Upgrades): number | null {
  return UPGRADE_COST[which][u[which]] ?? null;
}

/** XP needed to reach `level` from level 1 (level 2 at 40, then +40 per level more each time). */
export const xpFor = (level: number) => 20 * (level - 1) * level;
export function levelFor(xp: number): number {
  let level = 1;
  while (xp >= xpFor(level + 1)) level++;
  return level;
}
export const spellsAt = (level: number): SpellId[] => SPELL_ORDER.filter((s) => SPELLS[s].unlock <= level);

// ---- pets ----------------------------------------------------------------------------------------------------

export type PetId = "puffbun" | "kitsune" | "dragonling" | "chick";
export const PETS: PetId[] = ["puffbun", "kitsune", "dragonling", "chick"];

/** What the pet does at each level (treats raise it). */
export function petSkills(level: number) {
  return {
    /** Picks up rewards within this many metres of the pet. */
    magnet: level >= 3 ? 3.2 : 1.6,
    /** Seconds between its own little sparkles at the nearest monster (null: it does not attack). */
    attackEvery: level >= 3 ? 2 : level >= 2 ? 3 : null,
    /** Seconds between shields that block one bump (null: none). */
    shieldEvery: level >= 4 ? 20 : null,
  };
}

// ---- rewards and score -----------------------------------------------------------------------------------------

export type Drop = "coin" | "gem" | "heart" | "mana" | "star";
export const SCORE = { coin: 10, gem: 100, star: 1000, heart: 5, mana: 5, calm: 50 };
export const COMBO_WINDOW = 4; // seconds between calms to keep a combo
export const comboMultiplier = (chain: number) => Math.min(5, 1 + Math.floor(chain / 2));

/** Deterministic random numbers (mulberry32), so drops can be replayed and tested. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rollDrops(kind: "normal" | "lucky" | "boss", coins: [number, number], random: () => number): Drop[] {
  const out: Drop[] = [];
  const [lo, hi] = kind === "lucky" ? LUCKY.coins : kind === "boss" ? [12, 16] : coins;
  const n = lo + Math.floor(random() * (hi - lo + 1));
  for (let i = 0; i < n; i++) out.push("coin");
  if (kind === "boss") out.push("star", "gem", "gem", "gem", "heart", "mana");
  else if (kind === "lucky") out.push("gem", "gem");
  else {
    if (random() < 0.06) out.push("gem");
    if (random() < 0.12) out.push("heart");
    if (random() < 0.2) out.push("mana");
  }
  return out;
}

// ---- saved progress -------------------------------------------------------------------------------------------

export interface Progress {
  version: 1;
  score: number;
  best: number;
  coins: number;
  gems: number;
  xp: number;
  /** Worlds whose boss has been calmed (their star is earned). */
  stars: string[];
  /** Monsters calmed per world (resets the boss counter when the boss is calmed). */
  calmed: Record<string, number>;
  upgrades: Upgrades;
  pet: PetId;
  /** Home objects that gave their coin today: sku -> day number. */
  found: Record<string, number>;
  won: boolean;
  /** Wishlight, the story (story.ts). */
  story: StoryState;
}

export const newProgress = (): Progress => ({
  version: 1,
  score: 0,
  best: 0,
  coins: 0,
  gems: 0,
  xp: 0,
  stars: [],
  calmed: {},
  upgrades: { heart: 0, mana: 0, power: 0, treat: 0 },
  pet: "puffbun",
  found: {},
  won: false,
  story: newStory(),
});

/** Read saved progress, filling anything missing (older saves, hand edits) with defaults. */
export function parseProgress(raw: string | null): Progress {
  const base = newProgress();
  if (!raw) return base;
  try {
    const p = JSON.parse(raw) as Partial<Progress>;
    if (p?.version !== 1) return base;
    const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : d);
    const up = p.upgrades ?? base.upgrades;
    return {
      ...base,
      score: num(p.score, 0),
      best: num(p.best, 0),
      coins: num(p.coins, 0),
      gems: num(p.gems, 0),
      xp: num(p.xp, 0),
      stars: Array.isArray(p.stars) ? p.stars.filter((s) => typeof s === "string" && worldRules(s)) : [],
      calmed: typeof p.calmed === "object" && p.calmed ? Object.fromEntries(Object.entries(p.calmed).map(([k, v]) => [k, num(v, 0)])) : {},
      upgrades: {
        heart: Math.min(3, num(up.heart, 0)),
        mana: Math.min(3, num(up.mana, 0)),
        power: Math.min(3, num(up.power, 0)),
        treat: Math.min(3, num(up.treat, 0)),
      },
      pet: PETS.includes(p.pet as PetId) ? (p.pet as PetId) : "puffbun",
      found: typeof p.found === "object" && p.found ? (p.found as Record<string, number>) : {},
      won: !!p.won,
      story: parseStory(p.story),
    };
  } catch {
    return base;
  }
}

/** Stars needed to finish the quest: one per open world. */
export const STARS_TO_WIN = WORLDS.length;
export const petLevel = (u: Upgrades) => 1 + u.treat;

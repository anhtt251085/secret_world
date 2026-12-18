import { describe, expect, it } from "vitest";
import { ENVIRONMENTS } from "../render/environment";
import { cardSvg } from "../render/cozyRoom25d";
import { monsterArt, PICKUP_ART, petArt } from "./art";
import {
  bossHp,
  comboMultiplier,
  levelFor,
  maxHearts,
  monsterHp,
  newProgress,
  parseProgress,
  PETS,
  petSkills,
  rng,
  rollDrops,
  SPELL_ORDER,
  SPELLS,
  spellsAt,
  STARS_TO_WIN,
  upgradeCost,
  WORLDS,
  xpFor,
} from "./rules";

describe("Sparkle Quest rules", () => {
  it("every world with Grumbles is a real environment, in rising difficulty", () => {
    for (const w of WORLDS) expect(ENVIRONMENTS[w.sku], w.sku).toBeDefined();
    expect(new Set(WORLDS.map((w) => w.sku)).size).toBe(WORLDS.length);
    const tiers = WORLDS.map((w) => w.tier);
    expect([...tiers].sort((a, b) => a - b)).toEqual(tiers);
    expect(STARS_TO_WIN).toBe(WORLDS.length);
    // Home rooms are safe: no Grumbles.
    expect(WORLDS.some((w) => w.sku === "env_cozy_home")).toBe(false);
  });

  it("harder worlds have tougher Grumbles and Kings", () => {
    const kind = WORLDS[0].monster;
    expect(monsterHp(kind, 3)).toBeGreaterThan(monsterHp(kind, 1));
    expect(bossHp(5)).toBeGreaterThan(bossHp(1));
    for (const w of WORLDS) expect(bossHp(w.tier)).toBeGreaterThan(monsterHp(w.monster, w.tier) * 3);
  });

  it("levels unlock the spells in order", () => {
    expect(levelFor(0)).toBe(1);
    expect(levelFor(xpFor(2))).toBe(2);
    expect(levelFor(xpFor(2) - 1)).toBe(1);
    for (let l = 1; l < 12; l++) expect(xpFor(l + 1)).toBeGreaterThan(xpFor(l));
    expect(spellsAt(1)).toEqual(["spark"]);
    expect(spellsAt(5)).toEqual(SPELL_ORDER);
    // The free spell is always there; the rest cost mana and have cooldowns.
    expect(SPELLS.spark.mana).toBe(0);
    for (const id of SPELL_ORDER.slice(1)) expect(SPELLS[id].mana).toBeGreaterThan(0);
  });

  it("drops are deterministic for a seed and the King always leaves a star", () => {
    const a = rollDrops("normal", [1, 3], rng(42));
    const b = rollDrops("normal", [1, 3], rng(42));
    expect(a).toEqual(b);
    for (let s = 0; s < 50; s++) {
      const d = rollDrops("normal", [1, 3], rng(s));
      const coins = d.filter((x) => x === "coin").length;
      expect(coins).toBeGreaterThanOrEqual(1);
      expect(coins).toBeLessThanOrEqual(3);
      expect(d).not.toContain("star");
    }
    expect(rollDrops("boss", [1, 2], rng(1))).toContain("star");
    expect(rollDrops("lucky", [1, 2], rng(1)).filter((x) => x === "gem")).toHaveLength(2);
  });

  it("combos grow every two calms and cap at x5", () => {
    expect([1, 2, 3, 4, 5, 9, 30].map(comboMultiplier)).toEqual([1, 2, 2, 3, 3, 5, 5]);
  });

  it("upgrades cost more each step and stop at three", () => {
    const u = newProgress().upgrades;
    expect(upgradeCost(u, "heart")).toBe(60);
    expect(upgradeCost({ ...u, heart: 3 }, "heart")).toBeNull();
    expect(maxHearts({ ...u, heart: 2 })).toBe(7);
  });

  it("pets learn more with treats", () => {
    expect(petSkills(1).attackEvery).toBeNull();
    expect(petSkills(2).attackEvery).toBe(3);
    expect(petSkills(3).magnet).toBeGreaterThan(petSkills(1).magnet);
    expect(petSkills(4).shieldEvery).toBe(20);
  });

  it("reads saved progress defensively", () => {
    expect(parseProgress(null)).toEqual(newProgress());
    expect(parseProgress("not json")).toEqual(newProgress());
    expect(parseProgress(JSON.stringify({ version: 2 }))).toEqual(newProgress());
    const p = parseProgress(
      JSON.stringify({ version: 1, score: 120, coins: -5, xp: "x", stars: ["env_sakura_hills", "env_nowhere", 3], upgrades: { heart: 9 }, pet: "dragon" }),
    );
    expect(p.score).toBe(120);
    expect(p.coins).toBe(0);
    expect(p.xp).toBe(0);
    expect(p.stars).toEqual(["env_sakura_hills"]);
    expect(p.upgrades.heart).toBe(3);
    expect(p.pet).toBe("puffbun");
  });
});

describe("Sparkle Quest art", () => {
  const parses = (svg: string) => {
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    return doc.getElementsByTagName("parsererror").length === 0;
  };
  it("every Grumble, face, King and Lucky variant is valid SVG", () => {
    for (const w of WORLDS)
      for (const face of ["grumpy", "angry", "hurt", "happy"] as const)
        for (const opts of [{}, { boss: true }, { lucky: true }]) {
          const art = monsterArt(w.monster, face, opts);
          expect(parses(cardSvg(art)), `${w.monster.id} ${face} ${JSON.stringify(opts)}`).toBe(true);
          expect(art.h).toBeGreaterThan(0);
        }
  });
  it("pets and rewards are valid SVG", () => {
    for (const id of PETS) for (const happy of [false, true]) expect(parses(cardSvg(petArt(id, happy))), id).toBe(true);
    for (const [k, art] of Object.entries(PICKUP_ART)) expect(parses(cardSvg(art)), k).toBe(true);
  });
});

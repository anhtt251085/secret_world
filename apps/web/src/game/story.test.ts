import { describe, expect, it } from "vitest";
import en from "../i18n/en.json";
import ja from "../i18n/ja.json";
import vi from "../i18n/vi.json";
import { parseProgress, WORLDS } from "./rules";
import {
  arriveBeat,
  beatById,
  beatOnEnter,
  FINALE,
  guardianBeat,
  hushLevel,
  MYSTERY,
  newStory,
  parseStory,
  petHatched,
  PROLOGUE,
  restoredBeat,
  type Beat,
} from "./story";
import { lullArt, pipArt } from "./art";
import { cardSvg } from "../render/cozyRoom25d";

const all: Beat[] = [PROLOGUE, FINALE, ...WORLDS.flatMap((w) => [arriveBeat(w.sku), guardianBeat(w.sku), ...[1, 2, 3, 5, 8, 10].map((n) => restoredBeat(w.sku, n))])];

const keysOf = (b: Beat) =>
  b.steps.flatMap((s) => ["key" in s ? [s.key] : [], "choose" in s ? s.choose : []].flat());

describe("the story", () => {
  it("has every line in English, Japanese and Vietnamese", () => {
    const keys = new Set(all.flatMap(keysOf));
    for (const w of WORLDS) keys.add(`story.guardian.${w.monster.id}`).add(`story.island.${w.sku}`);
    for (const k of keys) {
      expect(en, k).toHaveProperty([k]);
      expect(ja, k).toHaveProperty([k]);
      expect(vi, k).toHaveProperty([k]);
    }
    // And the three catalogues carry the same story keys.
    const story = (o: object) => Object.keys(o).filter((k) => k.startsWith("story.")).sort();
    expect(story(ja)).toEqual(story(en));
    expect(story(vi)).toEqual(story(en));
  });

  it("finds every beat again by its id", () => {
    for (const b of all) expect(beatById(b.id)?.id).toBe(b.id);
    expect(beatById("arrive:nowhere")).toBeNull();
  });

  it("starts with the prologue at home, then sends you to the islands", () => {
    const s = newStory();
    expect(beatOnEnter(s, "env_cozy_home", false, [])).toBe("prologue");
    expect(beatOnEnter(s, "env_sakura_hills", true, [])).toBeNull(); // the prologue happens at home
    s.seen.push("prologue");
    expect(beatOnEnter(s, "env_cozy_home", false, [])).toBeNull();
    expect(beatOnEnter(s, "env_sakura_hills", true, [])).toBe("arrive:env_sakura_hills");
    s.seen.push("arrive:env_sakura_hills");
    expect(beatOnEnter(s, "env_sakura_hills", true, [])).toBeNull();
    // A restored island has nothing to say on arrival.
    expect(beatOnEnter(s, "env_candy_kingdom", true, ["env_candy_kingdom"])).toBeNull();
    // All ten stars: the finale plays at home.
    expect(beatOnEnter(s, "env_cozy_home", false, WORLDS.map((w) => w.sku))).toBe("finale");
  });

  it("threads the mystery through the stars, in any order of islands", () => {
    for (const [n, id] of Object.entries(MYSTERY)) {
      const keys = keysOf(restoredBeat("env_snow_village", Number(n))).join(" ");
      expect(keys).toContain(id === "allStars" ? "story.m.home" : `story.m.${id}`);
    }
    expect(keysOf(restoredBeat("env_snow_village", 3)).some((k) => k.startsWith("story.m."))).toBe(false);
    expect(restoredBeat("env_sakura_hills", 1).steps.some((s) => "pet" in s)).toBe(true);
  });

  it("greys a hushed island and brightens it with every Grumble", () => {
    const at = (calmed: number) => hushLevel({ isWorld: true, restored: false, calmed, need: 10 });
    expect(at(0)).toBe(1);
    expect(at(5)).toBeLessThan(at(0));
    expect(at(10)).toBeGreaterThan(0); // still a little grey until the Guardian sings
    expect(hushLevel({ isWorld: true, restored: true, calmed: 0, need: 10 })).toBe(0);
    expect(hushLevel({ isWorld: false, restored: false, calmed: 0, need: 1 })).toBe(0);
    expect(hushLevel({ isWorld: false, restored: false, calmed: 0, need: 1, prologueHush: true })).toBe(1);
  });

  it("reads saved stories defensively, and older saves still work", () => {
    expect(parseStory(null)).toEqual(newStory());
    const s = parseStory({ seen: ["prologue", 3], hero: "x".repeat(40), heart: 500, lullColor: "#000" });
    expect(s.seen).toEqual(["prologue"]);
    expect(s.hero).toHaveLength(24);
    expect(s.heart).toBe(100);
    expect(s.lullColor).toBeNull();
    const old = parseProgress(JSON.stringify({ version: 1, score: 10, stars: ["env_sakura_hills"] }));
    expect(old.story).toEqual(newStory());
    expect(petHatched(old.story, old.stars.length)).toBe(true); // a save from before the story keeps its pet
    expect(petHatched(newStory(), 0)).toBe(false);
  });

  it("draws Pip and Lull as valid SVG", () => {
    for (const art of [pipArt(true), pipArt(false), lullArt(null), lullArt("#ff8fb8", "happy"), lullArt(null, "shy", true)]) {
      const doc = new DOMParser().parseFromString(cardSvg(art), "image/svg+xml");
      expect(doc.querySelector("parsererror")).toBeNull();
    }
  });
});

describe("skipping a scene", () => {
  it("plays the prologue to its end with default answers", async () => {
    const THREE = await import("three");
    const { StoryDirector } = await import("./director");
    const { useGame } = await import("./store");
    const group = new THREE.Group();
    const host = {
      scene: new THREE.Scene(),
      camera: new THREE.PerspectiveCamera(),
      effects: { burst: () => {} },
      avatar: () => null,
      env: () => null,
      items: () => null,
      walkTo: () => {},
      stop: () => {},
      teleport: () => {},
    };
    let t = 0;
    const d = new StoryDirector(
      { host: host as never, group, owned: [], now: () => t, sku: () => "env_cozy_home", isWorld: () => false, bossAlive: () => false, ring: () => {}, text: () => {}, showPet: () => {}, save: () => {} },
      new THREE.Texture(),
    );
    d.enter();
    t += 2;
    d.update(0.1);
    expect(useGame.getState().dialog?.beat).toBe("prologue");
    d.skip();
    expect(useGame.getState().dialog).toBeNull();
    const story = useGame.getState().progress.story;
    expect(story.seen).toContain("prologue");
    expect(story.heart).toBe(100);
    expect(useGame.getState().objective?.key).toBe("story.obj.travel");
    d.dispose();
  });
});

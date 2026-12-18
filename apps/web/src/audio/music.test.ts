import { afterEach, describe, expect, it, vi } from "vitest";
import { compose, createMusic, DEFAULT_THEME, THEMES, themeFor } from "./music";

const ENVIRONMENTS = [
  "env_candy_cafe", "env_candy_kingdom", "env_cloud_kingdom", "env_coral_reef", "env_cozy_home", "env_lantern_town",
  "env_mushroom_forest", "env_neon_city", "env_neon_rain", "env_sakura_hills", "env_sakura_tearoom", "env_snow_cabin",
  "env_snow_village", "env_star_station", "env_starlight_bedroom", "env_sunset_beach", "env_tet_home", "env_treehouse",
  "env_under_sea", "env_wizard_library",
];

describe("composing a tune for each place", () => {
  it("has a theme for every room and open world, and the cozy tune for anything else", () => {
    expect(ENVIRONMENTS.filter((sku) => !THEMES[sku])).toEqual([]);
    expect(themeFor("env_unknown")).toBe(THEMES[DEFAULT_THEME]);
    expect(themeFor(null)).toBe(THEMES[DEFAULT_THEME]);
  });

  it.each(ENVIRONMENTS)("%s: a 16-bar loop in key that ends at home", (sku) => {
    const song = compose(sku);
    const th = song.theme;
    expect(song.beats).toBe(16 * th.meter);
    for (const n of [...song.notes, ...song.hits]) expect(n.t).toBeGreaterThanOrEqual(0);
    for (const n of song.notes) expect(n.t).toBeLessThan(song.beats);
    const lead = song.notes.filter((n) => n.part === "melody");
    expect(lead.length).toBeGreaterThan(16);
    // The melody stays in the theme's scale and in a singable range.
    for (const n of lead) {
      expect(th.scale).toContain((((n.midi - th.key) % 12) + 12) % 12);
      expect(n.midi).toBeGreaterThan(th.key + 6);
      expect(n.midi).toBeLessThan(th.key + 46);
    }
    const last = lead.at(-1)!;
    expect((last.midi - th.key) % 12).toBe(0);
  });

  it("is the same tune every time for a place, and a different one for another place", () => {
    const melody = (sku: string) => compose(sku).notes.map((n) => `${n.t}:${n.midi}`).join(",");
    expect(melody("env_sakura_hills")).toBe(melody("env_sakura_hills"));
    expect(new Set(ENVIRONMENTS.map(melody)).size).toBe(ENVIRONMENTS.length);
  });

  it("gives each place its own feel", () => {
    expect(THEMES.env_starlight_bedroom.meter).toBe(3); // a lullaby waltz
    expect(THEMES.env_neon_rain.drums).toBe("lofi");
    expect(THEMES.env_snow_village.drums).toBe("sleigh");
    expect(compose("env_under_sea").hits.some((h) => h.hit === "bubble")).toBe(true);
    expect(THEMES.env_candy_kingdom.bpm).toBeGreaterThan(THEMES.env_cloud_kingdom.bpm);
  });
});

/** Just enough of the Web Audio API to count what gets scheduled. */
function fakeContext() {
  const started: string[] = [];
  const param = () => {
    const p: Record<string, unknown> = { value: 0 };
    for (const m of ["setValueAtTime", "linearRampToValueAtTime", "exponentialRampToValueAtTime", "setTargetAtTime", "cancelScheduledValues"])
      p[m] = vi.fn(() => p);
    return p;
  };
  const node = (kind: string) => ({
    kind,
    gain: param(),
    frequency: param(),
    Q: param(),
    type: "",
    buffer: null,
    loop: false,
    connect: vi.fn(function (this: unknown, n: unknown) {
      return n;
    }),
    disconnect: vi.fn(),
    start: vi.fn(() => started.push(kind)),
    stop: vi.fn(),
  });
  const ctx = {
    currentTime: 0,
    sampleRate: 8000,
    destination: node("destination"),
    createGain: () => node("gain"),
    createOscillator: () => node("osc"),
    createBiquadFilter: () => node("filter"),
    createBufferSource: () => node("noise"),
    createDynamicsCompressor: () => node("comp"),
    createBuffer: (_c: number, n: number) => ({ getChannelData: () => new Float32Array(n) }),
  };
  return { ctx: ctx as unknown as AudioContext, started, advance: (s: number) => (ctx.currentTime += s) };
}

describe("playing the music", () => {
  afterEach(() => vi.useRealTimers());

  it("schedules a little ahead, keeps looping, switches places and stops", () => {
    vi.useFakeTimers();
    const { ctx, started, advance } = fakeContext();
    const music = createMusic(ctx);
    music.play("env_neon_rain");
    expect(music.playing).toBe("env_neon_rain");
    expect(started).toContain("noise"); // the rain
    const first = started.length;
    expect(first).toBeGreaterThan(0);
    // A full loop and a bit: still playing, more notes scheduled.
    const loopSeconds = (compose("env_neon_rain").beats * 60) / THEMES.env_neon_rain.bpm;
    for (let s = 0; s < loopSeconds + 4; s += 0.25) {
      advance(0.25);
      vi.advanceTimersByTime(250);
    }
    expect(started.length).toBeGreaterThan(first * 10);
    music.play("env_neon_rain"); // same place: nothing restarts
    expect(music.playing).toBe("env_neon_rain");
    music.play("env_sakura_hills");
    expect(music.playing).toBe("env_sakura_hills");
    music.duck(2);
    music.stop();
    expect(music.playing).toBeNull();
    const after = started.length;
    advance(5);
    vi.advanceTimersByTime(5000);
    expect(started.length).toBe(after);
  });

  it("muffles a hushed place and opens up again", () => {
    const { ctx } = fakeContext();
    const filters: { frequency: { setTargetAtTime: ReturnType<typeof vi.fn> } }[] = [];
    const make = ctx.createBiquadFilter;
    ctx.createBiquadFilter = () => {
      const f = make();
      filters.push(f as never);
      return f;
    };
    const music = createMusic(ctx);
    const muffle = filters[0];
    music.hush(1, 0.3);
    const closed = muffle.frequency.setTargetAtTime.mock.calls.at(-1)?.[0] as number;
    music.hush(0, 3);
    const open = muffle.frequency.setTargetAtTime.mock.calls.at(-1)?.[0] as number;
    expect(closed).toBeLessThan(600);
    expect(open).toBeCloseTo(20000);
  });
});

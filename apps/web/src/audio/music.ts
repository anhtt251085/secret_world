/**
 * Cute background music for every room and open world, made in the browser: no audio files.
 *
 * Each environment has a theme (key, scale, tempo, meter, instruments, drums, ambience). `compose` turns it
 * into a 16-bar loop (AA'BA): a melody walking the scale that lands on chord tones, an accompaniment
 * (arpeggio, waltz, strum or pad), a bass line, drums and little ambient touches (rain, waves, bubbles,
 * snow twinkles, birds). It is deterministic: the same room always plays the same tune. `createMusic`
 * plays a composition through Web Audio with small synthesised instruments (music box, celesta, marimba,
 * koto, flute, steel drum, chiptune...). Everything here is original; no melody is copied from anywhere.
 */

export type Inst =
  | "musicBox" | "celesta" | "marimba" | "pluck" | "koto" | "flute" | "steel" | "chip" | "bell" | "pad"
  | "bass" | "synthBass";
export type Hit = "kick" | "snap" | "hat" | "shaker" | "jingle" | "block" | "tom" | "bubble" | "twinkle" | "chirp";
type Drums = "none" | "shaker" | "soft" | "beat" | "lofi" | "sleigh" | "festive";
type Accomp = "arp" | "waltz" | "strum" | "pad";
type Ambience = "rain" | "waves" | "bubbles" | "snow" | "birds" | null;

export interface Theme {
  /** MIDI note of the key's tonic (around middle C). */
  key: number;
  /** Notes the melody uses (semitones above the tonic). */
  scale: readonly number[];
  /** The 7-note scale chords are built from. */
  harmony: readonly number[];
  bpm: number;
  meter: 3 | 4;
  lead: Inst;
  /** A second voice that answers the lead in the B section. */
  answer: Inst;
  accomp: Inst;
  accompStyle: Accomp;
  bass: Inst | null;
  pad: Inst | null;
  drums: Drums;
  ambience: Ambience;
  /** Chord roots as 0-based scale degrees, one per bar (4 bars). */
  progression: readonly number[];
  /** 0 = straight eighths, up to 0.33 = a lilting swing. */
  swing: number;
  /** How busy the melody is (0.3 calm .. 1 bouncy). */
  density: number;
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const LYDIAN = [0, 2, 4, 6, 7, 9, 11];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const AEOLIAN = [0, 2, 3, 5, 7, 8, 10];
const PENTA = [0, 2, 4, 7, 9];
const MINOR_PENTA = [0, 3, 5, 7, 10];
const YO = [0, 2, 5, 7, 9];

const base = (t: Partial<Theme>): Theme => ({
  key: 65, scale: MAJOR, harmony: MAJOR, bpm: 100, meter: 4, lead: "musicBox", answer: "marimba",
  accomp: "pluck", accompStyle: "arp", bass: "bass", pad: null, drums: "none", ambience: null,
  progression: [0, 5, 3, 4], swing: 0, density: 0.6, ...t,
});

/** One theme per environment SKU: each place sounds like itself. */
export const THEMES: Record<string, Theme> = {
  env_cozy_home: base({ key: 65, bpm: 96, lead: "musicBox", answer: "marimba", accomp: "pluck", drums: "shaker", swing: 0.2, density: 0.55 }),
  env_starlight_bedroom: base({ key: 62, bpm: 70, meter: 3, lead: "celesta", answer: "musicBox", accomp: "musicBox", accompStyle: "waltz", bass: null, pad: "pad", progression: [0, 3, 5, 4], density: 0.35, ambience: "snow" }),
  env_sakura_tearoom: base({ key: 62, scale: YO, bpm: 84, lead: "koto", answer: "flute", accomp: "koto", accompStyle: "strum", bass: "bass", progression: [0, 3, 1, 4], density: 0.45, ambience: "birds" }),
  env_sakura_hills: base({ key: 64, scale: PENTA, bpm: 104, lead: "koto", answer: "marimba", accomp: "pluck", drums: "shaker", progression: [0, 3, 4, 0], density: 0.65, ambience: "birds" }),
  env_lantern_town: base({ key: 62, scale: YO, harmony: DORIAN, bpm: 88, lead: "flute", answer: "koto", accomp: "koto", accompStyle: "strum", drums: "festive", progression: [0, 6, 3, 4], density: 0.5 }),
  env_candy_cafe: base({ key: 67, bpm: 116, lead: "marimba", answer: "musicBox", accomp: "pluck", accompStyle: "strum", drums: "soft", swing: 0.28, progression: [0, 5, 1, 4], density: 0.75 }),
  env_candy_kingdom: base({ key: 67, bpm: 132, lead: "chip", answer: "bell", accomp: "chip", drums: "festive", progression: [0, 3, 4, 0], density: 0.85 }),
  env_cloud_kingdom: base({ key: 65, scale: LYDIAN, harmony: LYDIAN, bpm: 80, lead: "musicBox", answer: "celesta", accomp: "celesta", accompStyle: "pad", bass: null, pad: "pad", progression: [0, 1, 0, 4], density: 0.4 }),
  env_coral_reef: base({ key: 64, bpm: 108, lead: "steel", answer: "marimba", accomp: "marimba", drums: "shaker", swing: 0.22, density: 0.7, ambience: "waves" }),
  env_under_sea: base({ key: 63, scale: LYDIAN, harmony: LYDIAN, bpm: 76, lead: "bell", answer: "celesta", accomp: "pad", accompStyle: "pad", bass: "bass", pad: "pad", progression: [0, 1, 5, 4], density: 0.4, ambience: "bubbles" }),
  env_sunset_beach: base({ key: 65, scale: PENTA, bpm: 100, lead: "steel", answer: "pluck", accomp: "pluck", accompStyle: "strum", drums: "shaker", swing: 0.25, density: 0.6, ambience: "waves" }),
  env_snow_cabin: base({ key: 65, bpm: 76, meter: 3, lead: "celesta", answer: "flute", accomp: "musicBox", accompStyle: "waltz", pad: "pad", drums: "sleigh", progression: [0, 3, 4, 0], density: 0.4, ambience: "snow" }),
  env_snow_village: base({ key: 67, bpm: 120, lead: "bell", answer: "musicBox", accomp: "pluck", drums: "sleigh", progression: [0, 5, 3, 4], density: 0.7, ambience: "snow" }),
  env_tet_home: base({ key: 62, scale: PENTA, bpm: 100, lead: "flute", answer: "koto", accomp: "koto", accompStyle: "strum", drums: "festive", progression: [0, 3, 4, 0], density: 0.65 }),
  env_treehouse: base({ key: 67, bpm: 104, lead: "marimba", answer: "flute", accomp: "pluck", drums: "shaker", swing: 0.18, density: 0.6, ambience: "birds" }),
  env_mushroom_forest: base({ key: 62, scale: DORIAN, harmony: DORIAN, bpm: 92, lead: "flute", answer: "celesta", accomp: "pluck", accompStyle: "arp", progression: [0, 3, 0, 6], density: 0.5, ambience: "birds" }),
  env_wizard_library: base({ key: 62, scale: DORIAN, harmony: DORIAN, bpm: 96, meter: 3, lead: "celesta", answer: "bell", accomp: "pluck", accompStyle: "waltz", progression: [0, 3, 6, 4], density: 0.5 }),
  env_star_station: base({ key: 64, scale: LYDIAN, harmony: LYDIAN, bpm: 110, lead: "chip", answer: "bell", accomp: "chip", pad: "pad", bass: "synthBass", drums: "soft", progression: [0, 1, 5, 4], density: 0.6, ambience: "snow" }),
  env_neon_city: base({ key: 64, scale: MINOR_PENTA, harmony: AEOLIAN, bpm: 120, lead: "chip", answer: "bell", accomp: "chip", bass: "synthBass", pad: "pad", drums: "beat", progression: [0, 5, 2, 6], density: 0.7 }),
  env_neon_rain: base({ key: 62, scale: MINOR_PENTA, harmony: AEOLIAN, bpm: 82, lead: "bell", answer: "chip", accomp: "pad", accompStyle: "pad", bass: "synthBass", pad: "pad", drums: "lofi", swing: 0.3, progression: [0, 5, 3, 6], density: 0.45, ambience: "rain" }),
};
export const DEFAULT_THEME = "env_cozy_home";
export const themeFor = (sku: string | null | undefined): Theme => THEMES[sku ?? ""] ?? THEMES[DEFAULT_THEME];

export interface NoteEv { t: number; d: number; midi: number; inst: Inst; vel: number; part?: "melody" }
export interface HitEv { t: number; hit: Hit; vel: number }
export interface Song { theme: Theme; beats: number; notes: NoteEv[]; hits: HitEv[] }

/** Small seeded random numbers (mulberry32), so a room's tune is always the same. */
function rng(seedText: string): () => number {
  let a = 0;
  for (const ch of seedText) a = (Math.imul(a ^ ch.charCodeAt(0), 2654435761) + 0x9e3779b9) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Rhythms per bar as [start, length] in eighth notes. */
const RHYTHMS: Record<3 | 4, number[][][]> = {
  4: [
    [[0, 2], [2, 1], [3, 1], [4, 2], [6, 2]],
    [[0, 1], [1, 1], [2, 2], [4, 1], [5, 1], [6, 2]],
    [[0, 3], [3, 1], [4, 2], [6, 2]],
    [[0, 2], [2, 2], [4, 4]],
    [[0, 1], [1, 1], [2, 1], [3, 1], [4, 2], [6, 1], [7, 1]],
    [[1, 1], [2, 2], [4, 1], [5, 1], [6, 2]],
  ],
  3: [
    [[0, 2], [2, 2], [4, 2]],
    [[0, 3], [3, 1], [4, 2]],
    [[0, 2], [2, 1], [3, 1], [4, 2]],
    [[0, 4], [4, 2]],
  ],
};

const chordTones = (th: Theme, degree: number): number[] =>
  [0, 2, 4].map((k) => {
    const i = degree + k;
    return th.harmony[i % 7] + 12 * Math.floor(i / 7);
  });

/** Turn a theme into a 16-bar loop. Times are in beats (quarter notes). */
export function compose(sku: string, theme: Theme = themeFor(sku)): Song {
  const th = theme;
  const rand = rng(sku);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
  const barBeats = th.meter;
  const notes: NoteEv[] = [];
  const hits: HitEv[] = [];
  const swingAt = (eighth: number) => eighth / 2 + (eighth % 2 === 1 ? th.swing * 0.5 : 0);
  // Phrase rhythms: calm themes favour the longer patterns.
  const rhythms = RHYTHMS[th.meter];
  const pool = th.density < 0.5 ? rhythms.filter((r) => r.length <= 4) : rhythms;
  const phraseA = [0, 1, 2, 3].map(() => pick(pool.length ? pool : rhythms));
  const phraseB = [0, 1, 2, 3].map(() => pick(rhythms));
  // Melody as scale-index steps, kept in a cute, singable range (an octave and a half).
  const span = th.scale.length;
  const toMidi = (idx: number) => th.key + 12 + th.scale[((idx % span) + span) % span] + 12 * Math.floor(idx / span);
  const nearestChordTone = (idx: number, degree: number) => {
    const tones = chordTones(th, degree).map((s) => s % 12);
    for (const off of [0, 1, -1, 2, -2]) {
      const pc = (((toMidi(idx + off) - th.key) % 12) + 12) % 12;
      if (tones.includes(pc)) return idx + off;
    }
    return idx;
  };
  const motifA = Array.from({ length: 32 }, () => pick([-2, -1, -1, 1, 1, 2, 0, 1, -1, 3]));
  const motifB = Array.from({ length: 32 }, () => pick([-1, 1, 2, -2, 0, 1, -3, 2]));

  const sections: { rhythm: number[][][]; motif: number[]; shift: number; lead: Inst; prog: readonly number[] }[] = [
    { rhythm: phraseA, motif: motifA, shift: 0, lead: th.lead, prog: th.progression },
    { rhythm: phraseA, motif: motifA, shift: 1, lead: th.lead, prog: th.progression },
    { rhythm: phraseB, motif: motifB, shift: 2, lead: th.answer, prog: [th.progression[2], th.progression[3], th.progression[0], th.progression[3]] },
    { rhythm: phraseA, motif: motifA, shift: 0, lead: th.lead, prog: th.progression },
  ];
  let bar = 0;
  for (const [s, sec] of sections.entries()) {
    let idx = span + sec.shift; // start around the octave above the tonic
    let m = 0;
    for (let b = 0; b < 4; b++, bar++) {
      const degree = sec.prog[b];
      const t0 = bar * barBeats;
      const rhythm = sec.rhythm[b];
      for (const [k, [start, len]] of rhythm.entries()) {
        const lastOfPhrase = b === 3 && k === rhythm.length - 1;
        // The repeat of A ends its phrase differently, and the loop's end lands home on the tonic.
        if (lastOfPhrase) idx = s === 1 || s === 3 ? span : nearestChordTone(idx, degree);
        else {
          idx += sec.motif[m++ % sec.motif.length];
          if (idx < span - 2) idx += 2;
          if (idx > span * 2 + 2) idx -= 3;
          if (start % (th.meter === 4 ? 4 : 2) === 0) idx = nearestChordTone(idx, degree);
        }
        if (th.density < 0.5 && k % 3 === 2 && !lastOfPhrase && rand() < 0.4) continue; // breathe
        notes.push({ t: t0 + swingAt(start), d: Math.max(0.25, len / 2 - 0.05), midi: toMidi(idx), inst: sec.lead, vel: start === 0 ? 0.9 : 0.72, part: "melody" });
      }
      accompany(th, degree, t0, notes, swingAt);
      if (th.pad) {
        for (const tone of chordTones(th, degree)) notes.push({ t: t0, d: barBeats, midi: th.key + tone, inst: th.pad, vel: 0.35 });
      }
      if (th.bass) {
        const root = th.key - 12 + chordTones(th, degree)[0];
        notes.push({ t: t0, d: barBeats === 3 ? 1 : 1.5, midi: root, inst: th.bass, vel: 0.8 });
        if (th.meter === 4) notes.push({ t: t0 + 2, d: 1.5, midi: root + (rand() < 0.5 ? 7 : 0), inst: th.bass, vel: 0.65 });
      }
      drums(th, t0, hits, swingAt, bar);
      ambience(th, t0, hits, rand);
    }
  }
  const beats = bar * barBeats;
  notes.sort((a, b) => a.t - b.t);
  hits.sort((a, b) => a.t - b.t);
  return { theme: th, beats, notes, hits };
}

function accompany(th: Theme, degree: number, t0: number, out: NoteEv[], swingAt: (e: number) => number): void {
  const [r, third, fifth] = chordTones(th, degree).map((s) => th.key + s);
  const inst = th.accomp;
  if (th.accompStyle === "arp") {
    const pattern = th.meter === 4 ? [r, fifth, third + 12, fifth, r + 12, fifth, third + 12, fifth] : [r, fifth, third + 12, fifth, r + 12, fifth];
    pattern.forEach((m, e) => out.push({ t: t0 + swingAt(e), d: 0.45, midi: m, inst, vel: e === 0 ? 0.55 : 0.4 }));
  } else if (th.accompStyle === "waltz") {
    out.push({ t: t0, d: 0.9, midi: r, inst, vel: 0.55 });
    for (const beat of [1, 2]) for (const m of [third + 12, fifth + 12]) out.push({ t: t0 + beat, d: 0.6, midi: m, inst, vel: 0.35 });
  } else if (th.accompStyle === "strum") {
    for (let beat = 0; beat < th.meter; beat++) {
      const at = t0 + beat + (beat % 2 === 1 ? 0 : 0.5);
      [r, third, fifth].forEach((m, i) => out.push({ t: at + i * 0.02, d: 0.4, midi: m + 12, inst, vel: 0.33 }));
    }
  } else {
    [r, third, fifth].forEach((m) => out.push({ t: t0, d: th.meter, midi: m, inst, vel: 0.3 }));
  }
}

function drums(th: Theme, t0: number, out: HitEv[], swingAt: (e: number) => number, bar: number): void {
  const eighths = th.meter * 2;
  const at = (e: number) => t0 + swingAt(e);
  switch (th.drums) {
    case "shaker":
      for (let e = 0; e < eighths; e++) out.push({ t: at(e), hit: "shaker", vel: e % 2 ? 0.5 : 0.3 });
      break;
    case "soft":
      out.push({ t: t0, hit: "kick", vel: 0.6 });
      for (let e = 0; e < eighths; e++) out.push({ t: at(e), hit: "shaker", vel: e % 2 ? 0.45 : 0.25 });
      break;
    case "beat":
      for (let beat = 0; beat < th.meter; beat++) out.push({ t: t0 + beat, hit: beat % 2 ? "snap" : "kick", vel: 0.7 });
      for (let e = 0; e < eighths; e++) out.push({ t: at(e), hit: "hat", vel: e % 2 ? 0.45 : 0.3 });
      break;
    case "lofi":
      out.push({ t: t0, hit: "kick", vel: 0.6 }, { t: at(5), hit: "kick", vel: 0.45 });
      out.push({ t: t0 + 1, hit: "snap", vel: 0.45 }, { t: t0 + 3, hit: "snap", vel: 0.45 });
      for (let e = 0; e < eighths; e++) out.push({ t: at(e), hit: "hat", vel: 0.22 });
      break;
    case "sleigh":
      for (let e = 0; e < eighths; e++) out.push({ t: at(e), hit: "jingle", vel: e % 2 ? 0.25 : 0.4 });
      break;
    case "festive":
      for (let beat = 0; beat < th.meter; beat++) out.push({ t: t0 + beat, hit: beat === 0 ? "tom" : "block", vel: beat === 0 ? 0.6 : 0.4 });
      if (bar % 4 === 3) out.push({ t: at(eighths - 1), hit: "tom", vel: 0.5 });
      break;
    default:
  }
}

function ambience(th: Theme, t0: number, out: HitEv[], rand: () => number): void {
  const bar = th.meter;
  if (th.ambience === "bubbles" && rand() < 0.7) out.push({ t: t0 + rand() * bar, hit: "bubble", vel: 0.4 });
  if (th.ambience === "snow" && rand() < 0.5) out.push({ t: t0 + rand() * bar, hit: "twinkle", vel: 0.3 });
  if (th.ambience === "birds" && rand() < 0.3) out.push({ t: t0 + rand() * bar, hit: "chirp", vel: 0.3 });
}

// ---- playback -------------------------------------------------------------------------------------------

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export interface Music {
  /** Start (or cross-fade to) the tune of an environment. */
  play(sku: string | null | undefined): void;
  stop(): void;
  setVolume(v: number): void;
  /** Quieter for a while, e.g. while the character talks. */
  duck(seconds: number): void;
  /** How hushed the world is (0 clear, 1 muffled and quiet): a hushed island's song is far away. */
  hush(amount: number, seconds?: number): void;
  readonly playing: string | null;
}

/** A music player on an AudioContext (the one the character's voice uses). */
export function createMusic(ctx: BaseAudioContext, volume = 0.45, lookahead = 0.3): Music {
  const master = ctx.createGain();
  master.gain.value = volume;
  const comp = ctx.createDynamicsCompressor();
  // The Hush (docs/v2_story.md): a low-pass filter and a quieter level between the tune and the speakers.
  const muffle = ctx.createBiquadFilter();
  muffle.type = "lowpass";
  muffle.frequency.value = 20000;
  muffle.Q.value = 0.5;
  const hushGain = ctx.createGain();
  master.connect(muffle).connect(hushGain).connect(comp).connect(ctx.destination);
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  let current: { sku: string; song: Song; bus: GainNode; t0: number; spb: number; ni: number; hi: number; loop: number; amb: AudioNode[] } | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let vol = volume;

  const env = (g: GainNode, t: number, peak: number, attack: number, decay: number) => {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  };
  const osc = (type: OscillatorType, f: number, t: number, end: number, to: AudioNode) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.connect(to);
    o.start(t);
    o.stop(end);
    return o;
  };
  const voice = (bus: AudioNode, peak: number, t: number, attack: number, decay: number) => {
    const g = ctx.createGain();
    env(g, t, peak, attack, decay);
    g.connect(bus);
    return g;
  };

  function note(n: NoteEv, t: number, spb: number, bus: AudioNode): void {
    const f = hz(n.midi);
    const dur = n.d * spb;
    const v = n.vel;
    switch (n.inst) {
      case "musicBox": {
        const g = voice(bus, 0.22 * v, t, 0.003, 1.3);
        osc("sine", f, t, t + 1.4, g);
        osc("sine", f * 4.01, t, t + 0.4, voice(bus, 0.05 * v, t, 0.002, 0.3));
        break;
      }
      case "celesta": {
        const g = voice(bus, 0.2 * v, t, 0.004, 0.9);
        osc("sine", f, t, t + 1, g);
        osc("sine", f * 2, t, t + 0.6, voice(bus, 0.06 * v, t, 0.003, 0.5));
        break;
      }
      case "marimba": {
        osc("sine", f, t, t + 0.6, voice(bus, 0.26 * v, t, 0.003, 0.5));
        osc("sine", f * 3.99, t, t + 0.12, voice(bus, 0.06 * v, t, 0.002, 0.08));
        break;
      }
      case "pluck":
      case "koto": {
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(3200, t);
        lp.frequency.exponentialRampToValueAtTime(500, t + 0.3);
        lp.connect(voice(bus, 0.2 * v, t, 0.003, n.inst === "koto" ? 0.9 : 0.4));
        const o = osc("triangle", f, t, t + 1, lp);
        if (n.inst === "koto") o.frequency.setValueAtTime(f * 0.985, t), o.frequency.exponentialRampToValueAtTime(f, t + 0.06);
        break;
      }
      case "flute": {
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.16 * v, t + 0.06);
        g.gain.setValueAtTime(0.14 * v, t + Math.max(0.07, dur - 0.08));
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.12);
        g.connect(bus);
        const o = osc("sine", f, t, t + dur + 0.15, g);
        // A gentle vibrato that grows in after the attack.
        const depth = ctx.createGain();
        depth.gain.setValueAtTime(0, t);
        depth.gain.linearRampToValueAtTime(f * 0.004, t + 0.25);
        depth.connect(o.frequency);
        osc("sine", 5.2, t, t + dur + 0.15, depth);
        break;
      }
      case "steel": {
        const g = voice(bus, 0.2 * v, t, 0.003, 0.6);
        const o = osc("sine", f * 1.01, t, t + 0.7, g);
        o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
        osc("sine", f * 2, t, t + 0.4, voice(bus, 0.07 * v, t, 0.003, 0.3));
        osc("sine", f * 3.02, t, t + 0.25, voice(bus, 0.03 * v, t, 0.002, 0.2));
        break;
      }
      case "chip": {
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 3500;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.06 * v, t + 0.005);
        g.gain.setValueAtTime(0.045 * v, t + Math.max(0.01, dur * 0.7));
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.9 + 0.04);
        lp.connect(g).connect(bus);
        osc("square", f, t, t + dur + 0.05, lp);
        break;
      }
      case "bell": {
        const g = voice(bus, 0.18 * v, t, 0.003, 1.5);
        const car = osc("sine", f, t, t + 1.6, g);
        const mod = ctx.createGain();
        mod.gain.setValueAtTime(f * 1.5, t);
        mod.gain.exponentialRampToValueAtTime(1, t + 0.8);
        osc("sine", f * 3.5, t, t + 1.6, mod);
        mod.connect(car.frequency);
        break;
      }
      case "pad": {
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 900;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.03 * v, t + 0.5);
        g.gain.setValueAtTime(0.03 * v, t + Math.max(0.5, dur - 0.1));
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.7);
        lp.connect(g).connect(bus);
        osc("sawtooth", f * 1.004, t, t + dur + 0.8, lp);
        osc("sawtooth", f * 0.996, t, t + dur + 0.8, lp);
        break;
      }
      case "bass":
        osc("triangle", f, t, t + dur + 0.1, voice(bus, 0.22 * v, t, 0.01, Math.max(0.2, dur)));
        break;
      case "synthBass": {
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 480;
        lp.connect(voice(bus, 0.16 * v, t, 0.008, Math.max(0.2, dur)));
        osc("square", f, t, t + dur + 0.1, lp);
        break;
      }
    }
  }

  function hit(h: HitEv, t: number, bus: AudioNode): void {
    const v = h.vel;
    const noiseHit = (type: BiquadFilterType, freq: number, peak: number, decay: number) => {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      src.connect(f).connect(voice(bus, peak * v, t, 0.002, decay));
      src.start(t, Math.random() * 0.5);
      src.stop(t + decay + 0.05);
    };
    switch (h.hit) {
      case "kick": {
        const o = osc("sine", 150, t, t + 0.3, voice(bus, 0.5 * v, t, 0.003, 0.25));
        o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
        break;
      }
      case "tom": {
        const o = osc("sine", 230, t, t + 0.3, voice(bus, 0.3 * v, t, 0.003, 0.22));
        o.frequency.exponentialRampToValueAtTime(140, t + 0.2);
        break;
      }
      case "block":
        osc("sine", 880, t, t + 0.08, voice(bus, 0.12 * v, t, 0.001, 0.05));
        break;
      case "snap": noiseHit("bandpass", 1800, 0.25, 0.09); break;
      case "hat": noiseHit("highpass", 7000, 0.07, 0.03); break;
      case "shaker": noiseHit("bandpass", 6000, 0.09, 0.06); break;
      case "jingle":
        noiseHit("bandpass", 9000, 0.1, 0.12);
        osc("sine", 2637, t, t + 0.15, voice(bus, 0.02 * v, t, 0.002, 0.12));
        break;
      case "bubble": {
        const o = osc("sine", 320, t, t + 0.16, voice(bus, 0.12 * v, t, 0.005, 0.12));
        o.frequency.exponentialRampToValueAtTime(950, t + 0.12);
        break;
      }
      case "twinkle":
        osc("sine", hz(96 + Math.floor(Math.random() * 6)), t, t + 0.6, voice(bus, 0.04 * v, t, 0.002, 0.5));
        break;
      case "chirp":
        for (const k of [0, 0.09]) {
          const o = osc("sine", 2400, t + k, t + k + 0.07, voice(bus, 0.05 * v, t + k, 0.003, 0.05));
          o.frequency.exponentialRampToValueAtTime(3600, t + k + 0.05);
        }
        break;
    }
  }

  function startAmbience(th: Theme, bus: AudioNode): AudioNode[] {
    if (th.ambience !== "rain" && th.ambience !== "waves") return [];
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = th.ambience === "rain" ? 2600 : 550;
    const g = ctx.createGain();
    g.gain.value = th.ambience === "rain" ? 0.05 : 0.04;
    src.connect(f).connect(g).connect(bus);
    if (th.ambience === "waves") {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 1 / 7; // a wave every seven seconds
      const depth = ctx.createGain();
      depth.gain.value = 0.035;
      lfo.connect(depth).connect(g.gain);
      lfo.start();
      src.start();
      return [src, lfo];
    }
    src.start();
    return [src];
  }

  function tick(): void {
    const c = current;
    if (!c) return;
    const horizon = ctx.currentTime + lookahead; // a long look-ahead renders a stretch offline at once
    const at = (beat: number) => c.t0 + (c.loop * c.song.beats + beat) * c.spb;
    for (;;) {
      const n = c.song.notes[c.ni];
      const h = c.song.hits[c.hi];
      const tn = n ? at(n.t) : Infinity;
      const th = h ? at(h.t) : Infinity;
      if (Math.min(tn, th) > horizon) {
        if (!n && !h) {
          c.loop += 1;
          c.ni = 0;
          c.hi = 0;
          continue;
        }
        break;
      }
      if (tn <= th) {
        if (tn >= ctx.currentTime - 0.02) note(n!, tn, c.spb, c.bus);
        c.ni += 1;
      } else {
        if (th >= ctx.currentTime - 0.02) hit(h!, th, c.bus);
        c.hi += 1;
      }
    }
  }

  function fadeOut(c: NonNullable<typeof current>): void {
    const now = ctx.currentTime;
    c.bus.gain.cancelScheduledValues(now);
    c.bus.gain.setValueAtTime(c.bus.gain.value, now);
    c.bus.gain.linearRampToValueAtTime(0, now + 0.8);
    setTimeout(() => {
      for (const a of c.amb) (a as AudioScheduledSourceNode).stop?.();
      c.bus.disconnect();
    }, 1000);
  }

  return {
    play(sku) {
      const key = sku && THEMES[sku] ? sku : DEFAULT_THEME;
      if (current?.sku === key) return;
      if (current) fadeOut(current);
      const song = compose(key);
      const bus = ctx.createGain();
      bus.gain.setValueAtTime(0, ctx.currentTime);
      bus.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.2);
      bus.connect(master);
      current = { sku: key, song, bus, t0: ctx.currentTime + 0.15, spb: 60 / song.theme.bpm, ni: 0, hi: 0, loop: 0, amb: startAmbience(song.theme, bus) };
      timer ??= setInterval(tick, 60);
      tick();
    },
    stop() {
      if (current) fadeOut(current);
      current = null;
      if (timer) clearInterval(timer);
      timer = null;
    },
    setVolume(v) {
      vol = Math.max(0, Math.min(1, v));
      master.gain.setTargetAtTime(vol, ctx.currentTime, 0.05);
    },
    duck(seconds) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(vol * 0.3, now, 0.08);
      master.gain.setTargetAtTime(vol, now + Math.max(0.3, seconds), 0.3);
    },
    hush(amount, seconds = 0.6) {
      const h = Math.max(0, Math.min(1, amount));
      const now = ctx.currentTime;
      const tc = Math.max(0.01, seconds / 3);
      // 20 kHz (open) down to about 450 Hz (behind a door), and down to 45 % of the level.
      muffle.frequency.cancelScheduledValues(now);
      muffle.frequency.setTargetAtTime(20000 * Math.pow(450 / 20000, h), now, tc);
      hushGain.gain.cancelScheduledValues(now);
      hushGain.gain.setTargetAtTime(1 - 0.55 * h, now, tc);
    },
    get playing() {
      return current?.sku ?? null;
    },
  };
}

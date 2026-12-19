/**
 * Little game sounds synthesised with Web Audio (no audio files): a twinkle for casting, a pop for a hit, a
 * chime for coins. They share the character's audio context and only play after the first user gesture.
 */
import { unlockAudio } from "../ui/voice";
import { useGame } from "./store";

export type Sfx = "cast" | "hit" | "calm" | "coin" | "gem" | "hurt" | "level" | "boss" | "star" | "fizzle" | "magic" | "pet" | "talk" | "chime" | "dash";

type Note = [freq: number, at: number, dur: number, type?: OscillatorType, gain?: number];

const SOUNDS: Record<Sfx, Note[]> = {
  cast: [[880, 0, 0.08, "triangle"], [1320, 0.05, 0.1, "triangle"], [1760, 0.1, 0.12, "sine", 0.6]],
  hit: [[520, 0, 0.06, "square", 0.35], [300, 0.04, 0.08, "triangle"]],
  calm: [[1046, 0, 0.1], [1318, 0.07, 0.1], [1568, 0.14, 0.1], [2093, 0.21, 0.22, "sine", 0.7]],
  coin: [[1568, 0, 0.06, "square", 0.25], [2093, 0.06, 0.14, "square", 0.25]],
  gem: [[1318, 0, 0.08], [1760, 0.06, 0.08], [2637, 0.12, 0.25, "sine", 0.6]],
  hurt: [[330, 0, 0.12, "sawtooth", 0.3], [220, 0.1, 0.18, "sawtooth", 0.3]],
  level: [[523, 0, 0.12], [659, 0.1, 0.12], [784, 0.2, 0.12], [1046, 0.3, 0.35, "triangle"]],
  boss: [[196, 0, 0.35, "sawtooth", 0.3], [185, 0.3, 0.5, "sawtooth", 0.3]],
  star: [[784, 0, 0.12], [988, 0.12, 0.12], [1175, 0.24, 0.12], [1568, 0.36, 0.5, "triangle"]],
  fizzle: [[400, 0, 0.1, "triangle", 0.4], [300, 0.08, 0.12, "triangle", 0.3]],
  magic: [[1175, 0, 0.1, "sine"], [1568, 0.08, 0.1, "sine"], [1318, 0.16, 0.2, "sine", 0.7]],
  pet: [[1318, 0, 0.07, "triangle", 0.5], [1760, 0.08, 0.1, "triangle", 0.5]],
  talk: [[880, 0, 0.05, "sine", 0.35], [1046, 0.05, 0.06, "sine", 0.3]],
  chime: [[1568, 0, 0.3, "sine", 0.6], [2093, 0.12, 0.4, "sine", 0.5], [2637, 0.24, 0.6, "sine", 0.4]],
  dash: [[660, 0, 0.05, "triangle", 0.4], [990, 0.03, 0.06, "triangle", 0.35], [1480, 0.07, 0.08, "sine", 0.3]],
};

let last: Partial<Record<Sfx, number>> = {};

export function playSfx(name: Sfx, volume = 0.18): void {
  if (!useGame.getState().sfx) return;
  const ctx = unlockAudio();
  if (!ctx || ctx.state !== "running") return;
  // The same sound at most every 50 ms (many coins at once would be noise).
  const now = ctx.currentTime;
  if ((last[name] ?? -1) > now - 0.05) return;
  last = { ...last, [name]: now };
  for (const [freq, at, dur, type = "sine", gain = 1] of SOUNDS[name]) {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    const t0 = now + at;
    amp.gain.setValueAtTime(0, t0);
    amp.gain.linearRampToValueAtTime(volume * gain, t0 + 0.01);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(amp).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }
}

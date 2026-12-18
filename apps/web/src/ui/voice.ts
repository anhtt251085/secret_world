/**
 * Talking with the character. Speech-to-text for what the user says runs on the device (Web Speech API).
 * The character's reply is spoken in its own cute voice: a clip the API synthesises for that reply line
 * (see `sayReply`), with the device's speech synthesis (rate and pitch from the reply's tone) as the fallback.
 * Where a browser can't listen, the talk button is simply hidden.
 */
import type { ReplyTone } from "../api/client";

/** The app's dialogue languages as BCP-47 tags for speech. */
export const SPEECH_LANG: Record<string, string> = { en: "en-US", ja: "ja-JP", vi: "vi-VN" };

interface RecognitionResultEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;
}
export interface Recognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((e: RecognitionResultEvent) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

function recognitionCtor(w: Window = window): RecognitionCtor | null {
  const any = w as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return any.SpeechRecognition ?? any.webkitSpeechRecognition ?? null;
}

export const canListen = (w: Window = window) => recognitionCtor(w) !== null;
export const canSpeak = (w: Window = window) => "speechSynthesis" in w && typeof SpeechSynthesisUtterance !== "undefined";

/**
 * Listen for one utterance. Resolves with the transcript ("" when nothing was heard); `stop()` ends it early.
 */
export function listen(lang: string, w: Window = window): { done: Promise<string>; stop(): void } {
  const Ctor = recognitionCtor(w);
  if (!Ctor) return { done: Promise.reject(new Error("speech recognition unavailable")), stop() {} };
  const rec = new Ctor();
  rec.lang = SPEECH_LANG[lang] ?? lang;
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  rec.continuous = false;
  let heard = "";
  const done = new Promise<string>((resolve, reject) => {
    rec.onresult = (e) => {
      heard = Array.from(e.results)
        .map((r) => r[0]?.transcript ?? "")
        .join(" ")
        .trim();
    };
    rec.onerror = (e) => (e.error === "no-speech" || e.error === "aborted" ? resolve("") : reject(new Error(e.error ?? "speech error")));
    rec.onend = () => resolve(heard);
  });
  rec.start();
  return { done, stop: () => rec.stop() };
}

/** Prosody for a reply tone; the character's voice sits a little high (small and cute) at every energy. */
export function prosody(tone: Pick<ReplyTone, "energy" | "voice"> | undefined): { rate: number; pitch: number } {
  const base = tone?.voice ?? { rate: 1, pitch: 1.1 };
  return { rate: Math.min(1.4, Math.max(0.7, base.rate)), pitch: Math.min(1.6, Math.max(0.8, base.pitch + 0.15)) };
}

/** Text as it should be spoken: no emoji or decorative symbols. */
export function speakable(text: string): string {
  return text
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "")
    .replace(/[~〜♪☆★]+/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Speak a reply in its language with the tone's rate and pitch. Returns the utterance, or null. */
export function speak(text: string, lang: string, tone?: ReplyTone, w: Window = window): SpeechSynthesisUtterance | null {
  if (!canSpeak(w)) return null;
  const words = speakable(text);
  if (!words) return null;
  const synth = w.speechSynthesis;
  const u = new SpeechSynthesisUtterance(words);
  u.lang = SPEECH_LANG[lang] ?? lang;
  const tag = u.lang.toLowerCase();
  const voice = synth.getVoices().find((v) => v.lang.toLowerCase() === tag) ?? synth.getVoices().find((v) => v.lang.toLowerCase().startsWith(tag.slice(0, 2)));
  if (voice) u.voice = voice;
  const { rate, pitch } = prosody(tone);
  u.rate = rate;
  u.pitch = pitch;
  synth.cancel(); // a new reply replaces one still being spoken
  synth.speak(u);
  return u;
}

// --- The character's own voice -----------------------------------------------------------------------------
// Replies are voiced by the server in the character's cute voice (a WAV clip). Playback goes through one shared
// AudioContext, which browsers only let start from a user gesture: `unlockAudio()` is called on send / talk.

type AudioCtor = typeof AudioContext;
const contexts = new WeakMap<Window, AudioContext>();
let playing: AudioBufferSourceNode | null = null;

function audioCtor(w: Window): AudioCtor | null {
  const any = w as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
  return any.AudioContext ?? any.webkitAudioContext ?? null;
}

export const canPlayVoice = (w: Window = window) => audioCtor(w) !== null;

/** Create or resume the shared audio context. Call it inside a click / key handler. */
export function unlockAudio(w: Window = window): AudioContext | null {
  const Ctor = audioCtor(w);
  if (!Ctor) return null;
  let ctx = contexts.get(w);
  if (!ctx) contexts.set(w, (ctx = new Ctor()));
  if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
  return ctx;
}

/** Stop the clip that is playing, if any (a new reply replaces it). */
export function stopVoice(): void {
  try {
    playing?.stop();
  } catch {
    /* already ended */
  }
  playing = null;
}

/** Play a WAV clip. Resolves with its length in seconds once it has started. */
export async function playClip(data: ArrayBuffer, w: Window = window): Promise<number> {
  const ctx = unlockAudio(w);
  if (!ctx) throw new Error("audio playback unavailable");
  const buffer = await ctx.decodeAudioData(data);
  stopVoice();
  if (w.speechSynthesis) w.speechSynthesis.cancel();
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(ctx.destination);
  src.onended = () => {
    if (playing === src) playing = null;
  };
  src.start();
  playing = src;
  return buffer.duration;
}

/**
 * Say a reply in the character's own voice; if the clip can't be fetched or played (offline, voice
 * unavailable, daily limit), fall back to the device voice. Resolves with how it was said and for how long.
 */
export async function sayReply(
  fetchClip: () => Promise<ArrayBuffer>,
  reply: { speech: string; lang: string; tone?: ReplyTone },
  w: Window = window,
): Promise<{ via: "character" | "device" | "none"; seconds: number }> {
  const estimate = Math.min(6, 1.2 + [...speakable(reply.speech)].length * 0.06);
  if (canPlayVoice(w)) {
    try {
      return { via: "character", seconds: await playClip(await fetchClip(), w) };
    } catch {
      /* fall through to the device voice */
    }
  }
  return speak(reply.speech, reply.lang, reply.tone, w) ? { via: "device", seconds: estimate } : { via: "none", seconds: 0 };
}

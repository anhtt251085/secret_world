/**
 * Talking with the character, on the device: speech-to-text for what the user says, and speech synthesis for
 * the character's reply, with rate and pitch from the reply's tone (calm replies are slower and lower,
 * lively ones quicker and brighter). Uses the browser's Web Speech API, so nothing extra is sent anywhere;
 * where a browser lacks it, the talk button is simply hidden.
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

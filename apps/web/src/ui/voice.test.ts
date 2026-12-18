import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReplyTone } from "../api/client";
import { canListen, listen, prosody, speak, speakable, SPEECH_LANG } from "./voice";

const tone = (energy: ReplyTone["energy"], rate: number, pitch: number): ReplyTone => ({
  register: "neutral",
  energy,
  emoji: false,
  length: "normal",
  feeling: "neutral",
  vibe: "cozy",
  modality: "voice",
  voice: { rate, pitch },
});

/** A stand-in for the browser's speech recognition: says `transcript` once started. */
function fakeRecognition(transcript: string, error?: string) {
  const made: { lang: string }[] = [];
  class Fake {
    lang = "";
    interimResults = true;
    maxAlternatives = 3;
    continuous = true;
    onresult: ((e: unknown) => void) | null = null;
    onerror: ((e: { error?: string }) => void) | null = null;
    onend: (() => void) | null = null;
    constructor() {
      made.push(this);
    }
    start() {
      queueMicrotask(() => {
        if (error) this.onerror?.({ error });
        else this.onresult?.({ results: [[{ transcript }]] });
        this.onend?.();
      });
    }
    stop() {
      this.onend?.();
    }
    abort() {}
  }
  return { win: { webkitSpeechRecognition: Fake } as unknown as Window, made };
}

class FakeUtterance {
  lang = "";
  rate = 1;
  pitch = 1;
  voice: unknown = null;
  constructor(public text: string) {}
}

describe("talking with the character", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("hears one utterance in the dialogue language", async () => {
    const { win, made } = fakeRecognition("こんにちは");
    expect(canListen(win)).toBe(true);
    expect(canListen({} as Window)).toBe(false);
    const { done } = listen("ja", win);
    await expect(done).resolves.toBe("こんにちは");
    expect(made[0].lang).toBe("ja-JP");
    expect(SPEECH_LANG.vi).toBe("vi-VN");
  });

  it("treats silence as nothing said and reports real errors", async () => {
    await expect(listen("en", fakeRecognition("", "no-speech").win).done).resolves.toBe("");
    await expect(listen("en", fakeRecognition("", "not-allowed").win).done).rejects.toThrow("not-allowed");
    await expect(listen("en", {} as Window).done).rejects.toThrow();
  });

  it("speaks replies without emoji, with the tone's rate and pitch, in the reply's language", () => {
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
    const spoken: FakeUtterance[] = [];
    const synth = {
      cancel: vi.fn(),
      speak: (u: FakeUtterance) => spoken.push(u),
      getVoices: () => [{ lang: "en-US", name: "A" }, { lang: "vi-VN", name: "Lan" }],
    };
    const win = { speechSynthesis: synth } as unknown as Window;
    const calm = speak("Oh... I'm right here 🌙", "en", tone("low", 0.9, 1.0), win) as unknown as FakeUtterance;
    const lively = speak("Ui! Chào bạn! 🍭✨", "vi", tone("high", 1.1, 1.25), win) as unknown as FakeUtterance;
    expect(spoken.map((u) => u.text)).toEqual(["Oh... I'm right here", "Ui! Chào bạn!"]);
    expect(calm.lang).toBe("en-US");
    expect((lively.voice as { name: string }).name).toBe("Lan");
    expect(lively.rate).toBeGreaterThan(calm.rate);
    expect(lively.pitch).toBeGreaterThan(calm.pitch);
    expect(synth.cancel).toHaveBeenCalledTimes(2); // a new reply replaces one still being spoken
    expect(speak("🎉", "en", undefined, win)).toBeNull();
  });

  it("keeps prosody in a natural range", () => {
    expect(prosody(undefined)).toEqual({ rate: 1, pitch: 1.25 });
    expect(prosody(tone("high", 5, 5))).toEqual({ rate: 1.4, pitch: 1.6 });
    expect(speakable("やったー〜♪ ✨すごい")).toBe("やったー すごい");
  });
});

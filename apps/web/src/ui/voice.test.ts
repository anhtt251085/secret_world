import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReplyTone } from "../api/client";
import { canListen, canPlayVoice, listen, prosody, sayReply, speak, speakable, SPEECH_LANG, stopVoice } from "./voice";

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

/** A stand-in for the Web Audio API: decodes any clip as `seconds` long and records what was started. */
function fakeAudio(seconds: number, state = "suspended") {
  const started: number[] = [];
  const stopped: number[] = [];
  const resumed: number[] = [];
  class Ctx {
    state = state;
    destination = {};
    resume() {
      resumed.push(1);
      this.state = "running";
      return Promise.resolve();
    }
    decodeAudioData(data: ArrayBuffer) {
      return data.byteLength ? Promise.resolve({ duration: seconds }) : Promise.reject(new Error("bad clip"));
    }
    createBufferSource() {
      return { buffer: null, onended: null, connect() {}, start: () => started.push(1), stop: () => stopped.push(1) };
    }
  }
  return { Ctx, started, stopped, resumed };
}

describe("the character's own voice", () => {
  afterEach(() => {
    stopVoice();
    vi.unstubAllGlobals();
  });
  const reply = { speech: "Hi! ✨ Let's play", lang: "en" };

  it("plays the character's clip, for its real length, instead of the device voice", async () => {
    const audio = fakeAudio(2.4);
    const synth = { cancel: vi.fn(), speak: vi.fn(), getVoices: () => [] };
    const win = { AudioContext: audio.Ctx, speechSynthesis: synth } as unknown as Window;
    expect(canPlayVoice(win)).toBe(true);
    const fetchClip = vi.fn(() => Promise.resolve(new ArrayBuffer(8)));
    await expect(sayReply(fetchClip, reply, win)).resolves.toEqual({ via: "character", seconds: 2.4 });
    expect(audio.started).toHaveLength(1);
    expect(audio.resumed).toHaveLength(1); // a suspended context is resumed
    expect(synth.speak).not.toHaveBeenCalled();
    // A new reply cuts off the one still playing.
    await sayReply(fetchClip, reply, win);
    expect(audio.stopped).toHaveLength(1);
  });

  it("falls back to the device voice when the clip can't be had", async () => {
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
    const spoken: FakeUtterance[] = [];
    const synth = { cancel: vi.fn(), speak: (u: FakeUtterance) => spoken.push(u), getVoices: () => [] };
    const win = { AudioContext: fakeAudio(1).Ctx, speechSynthesis: synth } as unknown as Window;
    const limited = () => Promise.reject(new Error("voice_daily_limit"));
    const said = await sayReply(limited, reply, win);
    expect(said.via).toBe("device");
    expect(said.seconds).toBeGreaterThan(1);
    expect(spoken.map((u) => u.text)).toEqual(["Hi! Let's play"]);
    // An undecodable clip falls back too.
    expect((await sayReply(() => Promise.resolve(new ArrayBuffer(0)), reply, win)).via).toBe("device");
  });

  it("stays quiet where neither voice is available", async () => {
    const fetchClip = vi.fn(() => Promise.resolve(new ArrayBuffer(8)));
    await expect(sayReply(fetchClip, reply, {} as Window)).resolves.toEqual({ via: "none", seconds: 0 });
    expect(fetchClip).not.toHaveBeenCalled();
  });
});

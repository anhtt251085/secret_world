import { useEffect, useRef, useState } from "react";
import { createMusic, type Music } from "../audio/music";
import { unlockAudio } from "./voice";

const PREF = "tla.music";
let engine: Music | null = null;

/** The shared music player (on the same AudioContext as the character's voice). Call from a user action. */
export function musicEngine(): Music | null {
  const ctx = unlockAudio();
  if (!ctx) return null;
  if (!engine) {
    engine = createMusic(ctx);
    engine.hush(hushed, 0.05);
  }
  return engine;
}

/** Make the music quieter while the character talks. */
export const duckMusic = (seconds: number) => engine?.duck(seconds);

let hushed = 0;
/** Muffle the music while a place is hushed (the story's grey fog); remembered for when music starts. */
export function hushMusic(amount: number, seconds?: number): void {
  hushed = amount;
  engine?.hush(amount, seconds);
}

function savedOn(): boolean {
  try {
    return localStorage.getItem(PREF) !== "off";
  } catch {
    return true;
  }
}

/**
 * 🎵 on/off for the room's music. It is on by default, but browsers only start sound after a user action,
 * so it begins at the first tap or click anywhere. The choice is remembered on this device.
 */
export function MusicToggle({ sku, label }: { sku: string | null | undefined; label: string }) {
  const [on, setOn] = useState(savedOn);
  const [playing, setPlaying] = useState<string | null>(engine?.playing ?? null);
  const start = (s: string | null | undefined) => {
    const m = musicEngine();
    m?.play(s);
    setPlaying(m?.playing ?? null);
  };
  const skuRef = useRef(sku);
  skuRef.current = sku;

  useEffect(() => {
    if (!on) {
      engine?.stop();
      setPlaying(null);
      return;
    }
    if (engine) {
      start(sku);
      return;
    }
    const first = () => start(skuRef.current);
    window.addEventListener("pointerdown", first, { once: true });
    window.addEventListener("keydown", first, { once: true });
    return () => {
      window.removeEventListener("pointerdown", first);
      window.removeEventListener("keydown", first);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, sku]);

  useEffect(() => () => engine?.stop(), []);

  const toggle = () => {
    const next = !on;
    try {
      localStorage.setItem(PREF, next ? "on" : "off");
    } catch {
      /* not remembered */
    }
    if (next) start(sku);
    setOn(next);
  };

  return (
    <button type="button" className={on ? "chip on music-toggle" : "chip music-toggle"} aria-pressed={on} onClick={toggle} data-music={on ? (playing ?? "waiting") : "off"}>
      {on ? "🎵" : "🔇"} {label}
    </button>
  );
}

import { create } from "zustand";
import type { CharacterOut, Locale, RoomOut, StateSnapshot } from "../api/client";

export interface ChatLine {
  role: "user" | "character" | "system";
  text: string;
}

interface AppState {
  user: string | null;
  locale: Locale;
  character: CharacterOut | null;
  snapshot: StateSnapshot | null;
  room: RoomOut | null;
  chat: ChatLine[];
  set: (patch: Partial<AppState>) => void;
  addChat: (line: ChatLine) => void;
}

export const useApp = create<AppState>((set) => ({
  user: null,
  locale: "en",
  character: null,
  snapshot: null,
  room: null,
  chat: [],
  set: (patch) => set(patch),
  addChat: (line) => set((s) => ({ chat: [...s.chat.slice(-99), line] })),
}));

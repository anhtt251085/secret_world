import en from "./en.json";
import ja from "./ja.json";
import vi from "./vi.json";
import type { Locale } from "../api/client";

export type MessageKey = keyof typeof en;
export const catalogs: Record<Locale, Record<MessageKey, string>> = { en, ja, vi };
export const LOCALES: { id: Locale; label: string }[] = [
  { id: "en", label: "English" },
  { id: "ja", label: "日本語" },
  { id: "vi", label: "Tiếng Việt" },
];

export function translate(locale: Locale, key: MessageKey, params: Record<string, string> = {}): string {
  const template = catalogs[locale]?.[key] ?? catalogs.en[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (_, k: string) => params[k] ?? `{${k}}`);
}

export function detectLocale(languages: readonly string[] = navigator.languages): Locale {
  for (const tag of languages) {
    const base = tag.toLowerCase().split("-")[0];
    if (base === "en" || base === "ja" || base === "vi") return base;
  }
  return "en";
}

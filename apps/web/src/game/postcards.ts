/**
 * Postcards of the moments a song came back (docs/v2_story.md §6): one per island, kept on this device only
 * (they show the user's own character). Small JPEGs so ten fit easily in localStorage.
 */
export const POSTCARD_KEY = "tla.postcards.v1";

export interface Postcard {
  sku: string;
  /** data: URL of the finished card. */
  image: string;
  at: number;
}

export function loadPostcards(): Postcard[] {
  try {
    const raw = JSON.parse(localStorage.getItem(POSTCARD_KEY) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter((p): p is Postcard => !!p && typeof p.sku === "string" && typeof p.image === "string" && p.image.startsWith("data:image/") && typeof p.at === "number");
  } catch {
    return [];
  }
}

/** Keep the newest card per island. Returns false when the device would not store it. */
export function savePostcard(card: Postcard): boolean {
  const list = [card, ...loadPostcards().filter((p) => p.sku !== card.sku)].slice(0, 12);
  try {
    localStorage.setItem(POSTCARD_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

export function clearPostcards(): void {
  try {
    localStorage.removeItem(POSTCARD_KEY);
  } catch {
    /* nothing stored */
  }
}

/**
 * IME-safe submit. Japanese IMEs and Vietnamese Telex/VNI use composition: Enter confirms the
 * composition and must NOT send the message. Safari reports keyCode 229 during composition.
 */
export function shouldSubmit(e: { key: string; shiftKey: boolean; isComposing?: boolean; keyCode?: number }): boolean {
  if (e.key !== "Enter" || e.shiftKey) return false;
  if (e.isComposing || e.keyCode === 229) return false;
  return true;
}

/** Normalise to NFC so "đọc" typed via different IMEs compares equal; count graphemes, not code units. */
export function normalizeInput(text: string): string {
  return text.normalize("NFC").trim();
}

export function graphemeLength(text: string): number {
  const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  return [...seg.segment(text)].length;
}

/** v2.0: small drawing helpers shared by the chibi renderer and its wardrobe (colours, mirroring, numbers). */
import { mix } from "./layered2d";

export { mix };
export const shade = (c: string, t: number) => (t < 0 ? mix(c, "#2b1420", -t) : mix(c, "#ffffff", t));
/** Anime line colour: a deep version of the fill, never flat black. */
export const line = (c: string) => mix(c, "#2a0c1c", 0.58);
export const clamp1 = (v: number | undefined) => Math.max(-1, Math.min(1, v ?? 0));
export const n = (v: number) => +v.toFixed(2);
export const mirrorX = (s: string) => `<g transform="translate(400 0) scale(-1 1)">${s}</g>`;
export const both = (s: string) => s + mirrorX(s);
export const lightness = (c: string) => {
  const v = parseInt(c.slice(1), 16);
  return (((v >> 16) & 255) * 0.299 + ((v >> 8) & 255) * 0.587 + (v & 255) * 0.114) / 255;
};


/**
 * How characters are drawn. v2.0 draws chibi anime kids ("chibi"); the v1.0 renderers stay reachable for
 * comparison with ?look=v1-2d (layered animal) or ?look=v1-3d (3D placeholder).
 */
export type LookView = "chibi" | "2d" | "3d";

export function lookViewFrom(search: string): LookView {
  const v = new URLSearchParams(search).get("look");
  return v === "v1-2d" ? "2d" : v === "v1-3d" ? "3d" : "chibi";
}

export function savedLookView(): LookView {
  try {
    return lookViewFrom(window.location.search);
  } catch {
    return "chibi";
  }
}

/** How characters are drawn: 2D layered art (default) or the 3D placeholder. Remembered on this device. */
export type LookView = "2d" | "3d";
const KEY = "tla.lookView";

export function savedLookView(): LookView {
  try {
    return localStorage.getItem(KEY) === "3d" ? "3d" : "2d";
  } catch {
    return "2d";
  }
}

export function saveLookView(view: LookView): void {
  try {
    localStorage.setItem(KEY, view);
  } catch {
    /* the choice is just not remembered */
  }
}

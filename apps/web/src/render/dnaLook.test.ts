import { describe, expect, it } from "vitest";
import { dnaLook, partId } from "./dnaLook";

describe("dnaLook", () => {
  it("maps an assembled look onto the animal placeholder", () => {
    const look = dnaLook({
      species: "bunny",
      parts: { ears: "ears_bunny_lop_01@1", pattern: "pattern_socks_01@1" },
      palette: { fur: "#cdb8ff", belly: "#fff4fa", accent: "#ff9fcf" },
    });
    expect(look).toEqual({ species: "bunny", fur: "#cdb8ff", accent: "#fff4fa", pattern: "socks" });
    expect(partId("eyes_star_01@3")).toBe("eyes_star_01");
  });
  it("ignores species the placeholder cannot draw", () => {
    expect(dnaLook({ species: "dragon", parts: {}, palette: {} })).toBeNull();
  });
});

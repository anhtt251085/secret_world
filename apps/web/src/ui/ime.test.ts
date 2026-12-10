import { describe, expect, it } from "vitest";
import { graphemeLength, normalizeInput, shouldSubmit } from "./ime";

describe("IME-safe chat input", () => {
  it("submits on plain Enter", () => {
    expect(shouldSubmit({ key: "Enter", shiftKey: false })).toBe(true);
  });
  it("does not submit while a JA/VI composition is active", () => {
    expect(shouldSubmit({ key: "Enter", shiftKey: false, isComposing: true })).toBe(false);
    expect(shouldSubmit({ key: "Enter", shiftKey: false, keyCode: 229 })).toBe(false);
  });
  it("Shift+Enter inserts a newline", () => {
    expect(shouldSubmit({ key: "Enter", shiftKey: true })).toBe(false);
  });
  it("normalises Vietnamese to NFC and counts graphemes", () => {
    const decomposed = "đọc sách".normalize("NFD");
    expect(normalizeInput(` ${decomposed} `)).toBe("đọc sách");
    expect(graphemeLength(decomposed)).toBe(8);
  });
});

import { describe, expect, it } from "vitest";
import { catalogs, detectLocale, translate } from ".";

describe("i18n", () => {
  it("ja and vi have every English key", () => {
    const en = Object.keys(catalogs.en).sort();
    expect(Object.keys(catalogs.ja).sort()).toEqual(en);
    expect(Object.keys(catalogs.vi).sort()).toEqual(en);
  });
  it("detects supported locales", () => {
    expect(detectLocale(["vi-VN", "en"])).toBe("vi");
    expect(detectLocale(["fr", "ja-JP"])).toBe("ja");
    expect(detectLocale(["de"])).toBe("en");
  });
  it("translates with fallback", () => {
    expect(translate("ja", "chat.send")).toBe("送信");
  });
});

import { describe, expect, it } from "vitest";
import {
  APPEARANCE_MODELS,
  DEFAULT_UI_PREFS,
  applyAppearanceModel,
  detectMatchingAppearanceModel,
  normalizeThemeColor,
  normalizeThemeMode,
  parseUiPreferences,
  resolveIsDark,
} from "./appearance-prefs";

describe("appearance preferences", () => {
  it("falls back to safe defaults when storage is empty or malformed", () => {
    expect(parseUiPreferences(null)).toEqual(DEFAULT_UI_PREFS);
    expect(parseUiPreferences("not-json")).toEqual(DEFAULT_UI_PREFS);
    expect(parseUiPreferences("null")).toEqual(DEFAULT_UI_PREFS);
  });

  it("maps legacy slate theme color to teal and preserves partial legacy prefs", () => {
    expect(normalizeThemeColor("slate")).toBe("teal");
    expect(normalizeThemeColor("emerald")).toBe("emerald");
    expect(normalizeThemeColor("unknown")).toBe("blue");
    expect(
      parseUiPreferences(
        JSON.stringify({ themeColor: "slate", density: "compact", themeMode: "dark" }),
      ),
    ).toEqual({
      ...DEFAULT_UI_PREFS,
      themeColor: "teal",
      density: "compact",
      themeMode: "dark",
      presetId: null,
    });
  });

  it("parses font family, font size, font color, and matching model accurately", () => {
    const posModel = APPEARANCE_MODELS.find((m) => m.id === "pos-fast")!;
    const applied = applyAppearanceModel(posModel.id, DEFAULT_UI_PREFS);
    expect(applied.fontFamily).toBe("Almarai");
    expect(applied.fontSize).toBe("large");
    expect(applied.fontColor).toBe("obsidian");
    expect(applied.presetId).toBe("pos-fast");
    expect(detectMatchingAppearanceModel(applied)).toBe("pos-fast");

    const parsed = parseUiPreferences(JSON.stringify(applied));
    expect(parsed).toEqual(applied);

    // Manual tweak clears presetId when no model matches
    const customized = { ...applied, fontColor: "custom" as const, customFontColor: "#1d4ed8" };
    expect(detectMatchingAppearanceModel(customized)).toBeNull();
  });

  it("resolves light, dark, and system modes accurately", () => {
    expect(normalizeThemeMode("invalid")).toBe("system");
    expect(resolveIsDark("light", true)).toBe(false);
    expect(resolveIsDark("dark", false)).toBe(true);
    expect(resolveIsDark("system", true)).toBe(true);
    expect(resolveIsDark("system", false)).toBe(false);
  });
});

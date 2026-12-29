import { describe, expect, it } from "vitest";
import {
  DEFAULT_UI_PREFS,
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

  it("maps legacy slate theme color to teal and preserves valid values", () => {
    expect(normalizeThemeColor("slate")).toBe("teal");
    expect(normalizeThemeColor("emerald")).toBe("emerald");
    expect(normalizeThemeColor("unknown")).toBe("blue");
    expect(
      parseUiPreferences(
        JSON.stringify({ themeColor: "slate", density: "compact", themeMode: "dark" }),
      ),
    ).toEqual({ themeColor: "teal", density: "compact", themeMode: "dark" });
  });

  it("resolves light, dark, and system modes accurately", () => {
    expect(normalizeThemeMode("invalid")).toBe("system");
    expect(resolveIsDark("light", true)).toBe(false);
    expect(resolveIsDark("dark", false)).toBe(true);
    expect(resolveIsDark("system", true)).toBe(true);
    expect(resolveIsDark("system", false)).toBe(false);
  });
});

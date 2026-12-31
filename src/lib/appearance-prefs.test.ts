import { afterEach, describe, expect, it, vi } from "vitest";
import {
  APPEARANCE_MODELS,
  BROWSER_THEME_COLORS,
  DEFAULT_UI_PREFS,
  THEME_BOOTSTRAP_SCRIPT,
  UI_PREFS_EVENT,
  UI_PREFS_STORAGE_KEY,
  applyAppearanceModel,
  detectMatchingAppearanceModel,
  normalizeThemeColor,
  normalizeThemeMode,
  parseUiPreferences,
  resolveIsDark,
  saveAndApplyUiPreferences,
} from "./appearance-prefs";

describe("appearance preferences", () => {
  afterEach(() => {
    localStorage.removeItem(UI_PREFS_STORAGE_KEY);
    document.documentElement.classList.remove("dark");
    document.documentElement.removeAttribute("data-theme-color");
    document.documentElement.removeAttribute("data-theme-mode");
    document.documentElement.removeAttribute("data-table-density");
    document.querySelectorAll('meta[name="theme-color"]:not([media])').forEach((m) => m.remove());
  });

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

  it("applies DOM attributes, broadcasts UI_PREFS_EVENT, and updates theme-color meta", () => {
    const onEvent = vi.fn();
    window.addEventListener(UI_PREFS_EVENT, onEvent);
    try {
      const isDark = saveAndApplyUiPreferences({
        ...DEFAULT_UI_PREFS,
        themeMode: "light",
        themeColor: "emerald",
        density: "compact",
      });
      expect(isDark).toBe(false);
      expect(document.documentElement.classList.contains("dark")).toBe(false);
      expect(document.documentElement.getAttribute("data-theme-color")).toBe("emerald");
      expect(document.documentElement.getAttribute("data-theme-mode")).toBe("light");
      expect(document.documentElement.getAttribute("data-table-density")).toBe("compact");
      expect(
        document.querySelector('meta[name="theme-color"]:not([media])')?.getAttribute("content"),
      ).toBe(BROWSER_THEME_COLORS.light);
      expect(onEvent).toHaveBeenCalledTimes(1);

      const switchedDark = saveAndApplyUiPreferences({
        ...DEFAULT_UI_PREFS,
        themeMode: "dark",
        themeColor: "violet",
      });
      expect(switchedDark).toBe(true);
      expect(document.documentElement.classList.contains("dark")).toBe(true);
      expect(document.documentElement.getAttribute("data-theme-color")).toBe("violet");
      expect(
        document.querySelector('meta[name="theme-color"]:not([media])')?.getAttribute("content"),
      ).toBe(BROWSER_THEME_COLORS.dark);
    } finally {
      window.removeEventListener(UI_PREFS_EVENT, onEvent);
    }
  });

  it("executes pre-paint THEME_BOOTSTRAP_SCRIPT cleanly from stored preferences", () => {
    localStorage.setItem(
      UI_PREFS_STORAGE_KEY,
      JSON.stringify({ themeMode: "dark", themeColor: "teal", density: "compact" }),
    );
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = "#f8fafc";
    document.head.appendChild(meta);

    new Function(THEME_BOOTSTRAP_SCRIPT)();

    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.getAttribute("data-theme-color")).toBe("teal");
    expect(document.documentElement.getAttribute("data-table-density")).toBe("compact");
    expect(meta.getAttribute("content")).toBe("#121416");
  });
});

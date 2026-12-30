import { describe, expect, it } from "vitest";
import {
  DEFAULT_FONT_KEY,
  PRINT_MODEL_PRESETS,
  UI_FONT_PRESETS,
  contrastRatio,
  normalizeFontColorKey,
  normalizeFontSizeKey,
  normalizeHexColor,
  normalizeUiFontKey,
  resolveCustomFontInk,
  resolveFontSizePx,
  toDbFontSize,
} from "./typography";

describe("typography & WCAG font ink colors", () => {
  it("supports bundled offline Arabic fonts and normalizes legacy Tahoma default", () => {
    expect(normalizeUiFontKey("Tahoma")).toBe(DEFAULT_FONT_KEY);
    expect(normalizeUiFontKey("Almarai")).toBe("Almarai");
    expect(normalizeUiFontKey("Alexandria")).toBe("Alexandria");
    expect(normalizeUiFontKey("Amiri")).toBe("Amiri");
    expect(UI_FONT_PRESETS.some((p) => p.value === "Almarai")).toBe(true);
    expect(UI_FONT_PRESETS.some((p) => p.value === "Alexandria")).toBe(true);
  });

  it("maps 5-tier UI font sizes to px values and valid DB constraints", () => {
    expect(normalizeFontSizeKey("xs")).toBe("xs");
    expect(resolveFontSizePx("xs")).toBe("13px");
    expect(resolveFontSizePx("xl")).toBe("19px");
    expect(normalizeFontSizeKey("invalid")).toBe("medium");
    expect(toDbFontSize("xs")).toBe("small");
    expect(toDbFontSize("small")).toBe("small");
    expect(toDbFontSize("medium")).toBe("medium");
    expect(toDbFontSize("large")).toBe("large");
    expect(toDbFontSize("xl")).toBe("large");
  });

  it("normalizes font color presets and protects WCAG contrast for custom hexes in light and dark modes", () => {
    expect(normalizeFontColorKey("navy")).toBe("navy");
    expect(normalizeFontColorKey("unknown")).toBe("default");
    expect(normalizeHexColor("#0f2")).toBe("#00ff22");

    // Dark ink in Dark mode must automatically adapt upward for readability
    const darkAdapted = resolveCustomFontInk("#0b1324", true);
    expect(contrastRatio(darkAdapted.foreground, "#1c2023")).toBeGreaterThanOrEqual(5.0);
    expect(contrastRatio(darkAdapted.muted, "#1c2023")).toBeGreaterThanOrEqual(4.5);

    // Very bright yellow in Light mode must automatically darken for readability
    const lightAdapted = resolveCustomFontInk("#fef08a", false);
    expect(contrastRatio(lightAdapted.foreground, "#eef4fb")).toBeGreaterThanOrEqual(5.0);
    expect(contrastRatio(lightAdapted.muted, "#eef4fb")).toBeGreaterThanOrEqual(4.5);

    // Already readable deep navy in Light mode is preserved faithfully
    const directLight = resolveCustomFontInk("#0f2942", false);
    expect(directLight.foreground).toBe("#0f2942");
  });

  it("ships curated print models using offline document fonts", () => {
    expect(PRINT_MODEL_PRESETS.length).toBeGreaterThanOrEqual(4);
    for (const model of PRINT_MODEL_PRESETS) {
      expect(model.fontSize).toBeGreaterThanOrEqual(10);
      expect(model.primaryColor.startsWith("#")).toBe(true);
    }
  });
});

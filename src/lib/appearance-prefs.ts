import {
  DEFAULT_CUSTOM_FONT_COLOR,
  DEFAULT_FONT_COLOR_KEY,
  DEFAULT_FONT_KEY,
  DEFAULT_FONT_SIZE_KEY,
  normalizeFontColorKey,
  normalizeFontSizeKey,
  normalizeHexColor,
  normalizeUiFontKey,
  resolveCustomFontInk,
  resolveFontSizePx,
  resolveUiFontStacks,
  type FontColorKey,
  type UiFontSizeKey,
} from "./typography";

export type ThemeColor = "blue" | "emerald" | "violet" | "teal";
export type TableDensity = "comfortable" | "compact";
export type ThemeMode = "light" | "dark" | "system";

export interface UiPreferences {
  themeColor: ThemeColor;
  density: TableDensity;
  themeMode: ThemeMode;
  fontFamily: string;
  fontSize: UiFontSizeKey;
  fontColor: FontColorKey;
  customFontColor: string;
  presetId: string | null;
}

export interface AppearanceModel {
  id: string;
  name: string;
  badge?: string;
  description: string;
  prefs: Omit<UiPreferences, "presetId" | "customFontColor"> & { customFontColor?: string };
}

export const UI_PREFS_STORAGE_KEY = "erp_ui_prefs_v1";
export const UI_PREFS_EVENT = "erp-ui-prefs-changed";

export const DEFAULT_UI_PREFS: UiPreferences = {
  themeColor: "blue",
  density: "comfortable",
  themeMode: "system",
  fontFamily: DEFAULT_FONT_KEY,
  fontSize: DEFAULT_FONT_SIZE_KEY,
  fontColor: DEFAULT_FONT_COLOR_KEY,
  customFontColor: DEFAULT_CUSTOM_FONT_COLOR,
  presetId: "classic-pro",
};

export const APPEARANCE_MODELS: ReadonlyArray<AppearanceModel> = [
  {
    id: "classic-pro",
    name: "الكلاسيكي الاحترافي",
    badge: "الافتراضي",
    description: "توازن قياسي واضح للقوائم والأرقام المالية اليومية.",
    prefs: {
      themeColor: "blue",
      density: "comfortable",
      themeMode: "system",
      fontFamily: "IBM Plex Sans Arabic",
      fontSize: "medium",
      fontColor: "default",
    },
  },
  {
    id: "pos-fast",
    name: "نقاط البيع السريعة",
    badge: "للكاشير",
    description: "خط المراعي عريض التباين وحبر حاد لقراءة فورية على الشاشة.",
    prefs: {
      themeColor: "blue",
      density: "comfortable",
      themeMode: "light",
      fontFamily: "Almarai",
      fontSize: "large",
      fontColor: "obsidian",
    },
  },
  {
    id: "eye-care-warm",
    name: "القراءة المريحة للعين",
    badge: "مريح",
    description: "خط تجوال ناعم مع حبر بني دافئ وهوية زمردية مريحة.",
    prefs: {
      themeColor: "emerald",
      density: "comfortable",
      themeMode: "light",
      fontFamily: "Tajawal",
      fontSize: "medium",
      fontColor: "sepia",
    },
  },
  {
    id: "ledger-dense",
    name: "المحاسبة والجداول المكثفة",
    badge: "للبيانات",
    description: "خط ريدكس متوازن مع جداول مكثفة وحبر فولاذي للتقارير.",
    prefs: {
      themeColor: "teal",
      density: "compact",
      themeMode: "light",
      fontFamily: "Readex Pro",
      fontSize: "small",
      fontColor: "slate",
    },
  },
  {
    id: "executive-night",
    name: "الوضع الليلي المتميز",
    badge: "ليلي",
    description: "وضع داكن مريح ليلاً مع خط كايرو الواضح وهوية بنفسجية.",
    prefs: {
      themeColor: "violet",
      density: "comfortable",
      themeMode: "dark",
      fontFamily: "Cairo",
      fontSize: "medium",
      fontColor: "default",
    },
  },
  {
    id: "executive-luxury",
    name: "الفخامة المؤسسية",
    badge: "فاخر",
    description: "خط الإسكندرية العصري بحجم كبير وحبر كحلي عميق للإدارة.",
    prefs: {
      themeColor: "emerald",
      density: "comfortable",
      themeMode: "light",
      fontFamily: "Alexandria",
      fontSize: "large",
      fontColor: "navy",
    },
  },
];

/** Browser status-bar/chrome colors aligned with the app surface colors. */
export const BROWSER_THEME_COLORS: Record<"light" | "dark", string> = {
  light: "#eef4fb",
  dark: "#121416",
};

export function normalizeThemeColor(value: unknown): ThemeColor {
  if (value === "slate") return "teal";
  if (value === "emerald" || value === "violet" || value === "teal" || value === "blue") {
    return value;
  }
  return "blue";
}

export function normalizeThemeMode(value: unknown): ThemeMode {
  if (value === "light" || value === "dark" || value === "system") return value;
  return "system";
}

export function findAppearanceModel(id: string | null | undefined): AppearanceModel | undefined {
  if (!id) return undefined;
  return APPEARANCE_MODELS.find((m) => m.id === id);
}

export function detectMatchingAppearanceModel(prefs: UiPreferences): string | null {
  const match = APPEARANCE_MODELS.find(
    (m) =>
      m.prefs.themeColor === prefs.themeColor &&
      m.prefs.density === prefs.density &&
      m.prefs.themeMode === prefs.themeMode &&
      m.prefs.fontFamily === prefs.fontFamily &&
      m.prefs.fontSize === prefs.fontSize &&
      m.prefs.fontColor === prefs.fontColor,
  );
  return match?.id ?? null;
}

export function applyAppearanceModel(modelId: string, current?: UiPreferences): UiPreferences {
  const model = findAppearanceModel(modelId);
  if (!model) return current ?? { ...DEFAULT_UI_PREFS };
  return {
    themeColor: model.prefs.themeColor,
    density: model.prefs.density,
    themeMode: model.prefs.themeMode,
    fontFamily: model.prefs.fontFamily,
    fontSize: model.prefs.fontSize,
    fontColor: model.prefs.fontColor,
    customFontColor:
      model.prefs.customFontColor ?? current?.customFontColor ?? DEFAULT_CUSTOM_FONT_COLOR,
    presetId: model.id,
  };
}

export function parseUiPreferences(raw: string | null | undefined): UiPreferences {
  if (!raw) return { ...DEFAULT_UI_PREFS };
  try {
    const saved = JSON.parse(raw) as Record<string, unknown>;
    if (!saved || typeof saved !== "object") return { ...DEFAULT_UI_PREFS };
    const parsed: UiPreferences = {
      themeColor: normalizeThemeColor(saved["themeColor"]),
      density: saved["density"] === "compact" ? "compact" : "comfortable",
      themeMode: normalizeThemeMode(saved["themeMode"]),
      fontFamily: normalizeUiFontKey(
        typeof saved["fontFamily"] === "string" ? saved["fontFamily"] : undefined,
      ),
      fontSize: normalizeFontSizeKey(saved["fontSize"]),
      fontColor: normalizeFontColorKey(saved["fontColor"]),
      customFontColor: normalizeHexColor(saved["customFontColor"], DEFAULT_CUSTOM_FONT_COLOR),
      presetId:
        typeof saved["presetId"] === "string" && findAppearanceModel(saved["presetId"])
          ? saved["presetId"]
          : null,
    };
    const matched = detectMatchingAppearanceModel(parsed);
    parsed.presetId = matched;
    return parsed;
  } catch {
    return { ...DEFAULT_UI_PREFS };
  }
}

export function hasSavedUiPreferences(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(UI_PREFS_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

export function loadUiPreferences(): UiPreferences {
  if (typeof window === "undefined") return { ...DEFAULT_UI_PREFS };
  try {
    return parseUiPreferences(localStorage.getItem(UI_PREFS_STORAGE_KEY));
  } catch {
    return { ...DEFAULT_UI_PREFS };
  }
}

export function saveUiPreferences(prefs: UiPreferences): void {
  if (typeof window === "undefined") return;
  try {
    const stacks = resolveUiFontStacks(prefs.fontFamily);
    const lightInk = resolveCustomFontInk(prefs.customFontColor, false);
    const darkInk = resolveCustomFontInk(prefs.customFontColor, true);
    const payload = {
      themeColor: prefs.themeColor,
      density: prefs.density,
      themeMode: prefs.themeMode,
      fontFamily: normalizeUiFontKey(prefs.fontFamily),
      fontSize: normalizeFontSizeKey(prefs.fontSize),
      fontColor: normalizeFontColorKey(prefs.fontColor),
      customFontColor: normalizeHexColor(prefs.customFontColor, DEFAULT_CUSTOM_FONT_COLOR),
      presetId: detectMatchingAppearanceModel(prefs),
      // Pre-resolved bootstrap cache so reload script paints fonts/colors with zero flash:
      _sans: stacks.sans,
      _display: stacks.display,
      _mono: stacks.mono,
      _px: resolveFontSizePx(prefs.fontSize),
      _lFg: lightInk.foreground,
      _lFgRgb: lightInk.foregroundRgb,
      _lMu: lightInk.muted,
      _lMuRgb: lightInk.mutedRgb,
      _dFg: darkInk.foreground,
      _dFgRgb: darkInk.foregroundRgb,
      _dMu: darkInk.muted,
      _dMuRgb: darkInk.mutedRgb,
    };
    localStorage.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

export function broadcastUiPreferences(prefs: UiPreferences): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent<UiPreferences>(UI_PREFS_EVENT, { detail: prefs }));
  } catch {
    // Ignore event errors.
  }
}

export function saveAndApplyUiPreferences(prefs: UiPreferences): boolean {
  const normalized: UiPreferences = {
    ...prefs,
    fontFamily: normalizeUiFontKey(prefs.fontFamily),
    fontSize: normalizeFontSizeKey(prefs.fontSize),
    fontColor: normalizeFontColorKey(prefs.fontColor),
    customFontColor: normalizeHexColor(prefs.customFontColor, DEFAULT_CUSTOM_FONT_COLOR),
    presetId: detectMatchingAppearanceModel(prefs),
  };
  saveUiPreferences(normalized);
  const isDark = applyUiPreferencesToDom(normalized);
  broadcastUiPreferences(normalized);
  return isDark;
}

export function resolveIsDark(mode: ThemeMode, prefersDark: boolean): boolean {
  return mode === "dark" || (mode === "system" && prefersDark);
}

export function systemPrefersDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function syncBrowserThemeColor(isDark: boolean): void {
  if (typeof document === "undefined") return;
  const color = isDark ? BROWSER_THEME_COLORS.dark : BROWSER_THEME_COLORS.light;
  document.documentElement.style.colorScheme = isDark ? "dark" : "light";

  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]:not([media])');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.appendChild(meta);
  }
  meta.content = color;
}

const CUSTOM_INK_VARS = [
  "--foreground",
  "--foreground-rgb",
  "--card-foreground",
  "--card-foreground-rgb",
  "--popover-foreground",
  "--popover-foreground-rgb",
  "--sidebar-foreground",
  "--sidebar-foreground-rgb",
  "--muted-foreground",
  "--muted-foreground-rgb",
] as const;

export function applyUiPreferencesToDom(prefs: UiPreferences): boolean {
  if (typeof document === "undefined") return false;
  const root = document.documentElement;
  const isDark = resolveIsDark(prefs.themeMode, systemPrefersDark());
  root.classList.toggle("dark", isDark);
  root.setAttribute("data-theme-color", prefs.themeColor);
  root.setAttribute("data-table-density", prefs.density);
  root.setAttribute("data-theme-mode", prefs.themeMode);

  const fontPreset = resolveUiFontStacks(prefs.fontFamily);
  root.style.setProperty("--font-sans", fontPreset.sans);
  root.style.setProperty("--font-display", fontPreset.display);
  root.style.setProperty("--font-mono", fontPreset.mono);

  const sizeKey = normalizeFontSizeKey(prefs.fontSize);
  root.setAttribute("data-font-size", sizeKey);
  root.style.fontSize = resolveFontSizePx(sizeKey);

  const colorKey = normalizeFontColorKey(prefs.fontColor);
  root.setAttribute("data-font-color", colorKey);
  if (colorKey === "custom") {
    const ink = resolveCustomFontInk(prefs.customFontColor, isDark);
    root.style.setProperty("--foreground", ink.foreground);
    root.style.setProperty("--foreground-rgb", ink.foregroundRgb);
    root.style.setProperty("--card-foreground", ink.foreground);
    root.style.setProperty("--card-foreground-rgb", ink.foregroundRgb);
    root.style.setProperty("--popover-foreground", ink.foreground);
    root.style.setProperty("--popover-foreground-rgb", ink.foregroundRgb);
    root.style.setProperty("--sidebar-foreground", ink.foreground);
    root.style.setProperty("--sidebar-foreground-rgb", ink.foregroundRgb);
    root.style.setProperty("--muted-foreground", ink.muted);
    root.style.setProperty("--muted-foreground-rgb", ink.mutedRgb);
  } else {
    for (const v of CUSTOM_INK_VARS) {
      root.style.removeProperty(v);
    }
  }

  syncBrowserThemeColor(isDark);
  return isDark;
}

/**
 * Synchronous pre-paint script injected in <head> so reloads never flash
 * the wrong color scheme, accent color, font family, font size, or font ink color.
 */
export const THEME_BOOTSTRAP_SCRIPT = `(function(){try{var raw=localStorage.getItem("${UI_PREFS_STORAGE_KEY}");var p=raw?JSON.parse(raw):{};var c=p.themeColor==="slate"?"teal":(p.themeColor==="emerald"||p.themeColor==="violet"||p.themeColor==="teal"?p.themeColor:"blue");var d=p.density==="compact"?"compact":"comfortable";var m=(p.themeMode==="light"||p.themeMode==="dark"||p.themeMode==="system")?p.themeMode:"system";var dark=m==="dark"||(m==="system"&&window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.classList.toggle("dark",dark);r.setAttribute("data-theme-color",c);r.setAttribute("data-table-density",d);r.setAttribute("data-theme-mode",m);r.style.colorScheme=dark?"dark":"light";var tm=document.querySelector('meta[name="theme-color"]:not([media])');if(tm){tm.setAttribute("content",dark?"${BROWSER_THEME_COLORS.dark}":"${BROWSER_THEME_COLORS.light}");}if(typeof p._sans==="string"){r.style.setProperty("--font-sans",p._sans);}if(typeof p._display==="string"){r.style.setProperty("--font-display",p._display);}if(typeof p._mono==="string"){r.style.setProperty("--font-mono",p._mono);}if(typeof p._px==="string"){r.style.fontSize=p._px;}if(typeof p.fontSize==="string"){r.setAttribute("data-font-size",p.fontSize);}if(typeof p.fontColor==="string"){r.setAttribute("data-font-color",p.fontColor);if(p.fontColor==="custom"){var fg=dark?p._dFg:p._lFg;var fgRgb=dark?p._dFgRgb:p._lFgRgb;var mu=dark?p._dMu:p._lMu;var muRgb=dark?p._dMuRgb:p._lMuRgb;if(fg&&fgRgb&&mu&&muRgb){r.style.setProperty("--foreground",fg);r.style.setProperty("--foreground-rgb",fgRgb);r.style.setProperty("--card-foreground",fg);r.style.setProperty("--card-foreground-rgb",fgRgb);r.style.setProperty("--popover-foreground",fg);r.style.setProperty("--popover-foreground-rgb",fgRgb);r.style.setProperty("--sidebar-foreground",fg);r.style.setProperty("--sidebar-foreground-rgb",fgRgb);r.style.setProperty("--muted-foreground",mu);r.style.setProperty("--muted-foreground-rgb",muRgb);}}}}catch(e){}})();`;

export type ThemeColor = "blue" | "emerald" | "violet" | "teal";
export type TableDensity = "comfortable" | "compact";
export type ThemeMode = "light" | "dark" | "system";

export interface UiPreferences {
  themeColor: ThemeColor;
  density: TableDensity;
  themeMode: ThemeMode;
}

export const UI_PREFS_STORAGE_KEY = "erp_ui_prefs_v1";

export const DEFAULT_UI_PREFS: UiPreferences = {
  themeColor: "blue",
  density: "comfortable",
  themeMode: "system",
};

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

export function parseUiPreferences(raw: string | null | undefined): UiPreferences {
  if (!raw) return { ...DEFAULT_UI_PREFS };
  try {
    const saved = JSON.parse(raw) as Record<string, unknown>;
    if (!saved || typeof saved !== "object") return { ...DEFAULT_UI_PREFS };
    return {
      themeColor: normalizeThemeColor(saved["themeColor"]),
      density: saved["density"] === "compact" ? "compact" : "comfortable",
      themeMode: normalizeThemeMode(saved["themeMode"]),
    };
  } catch {
    return { ...DEFAULT_UI_PREFS };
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
    localStorage.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private browsing errors.
  }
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

export function applyUiPreferencesToDom(prefs: UiPreferences): boolean {
  if (typeof document === "undefined") return false;
  const root = document.documentElement;
  const isDark = resolveIsDark(prefs.themeMode, systemPrefersDark());
  root.classList.toggle("dark", isDark);
  root.setAttribute("data-theme-color", prefs.themeColor);
  root.setAttribute("data-table-density", prefs.density);
  root.setAttribute("data-theme-mode", prefs.themeMode);
  syncBrowserThemeColor(isDark);
  return isDark;
}

/**
 * Synchronous pre-paint script injected in <head> so reloads never flash
 * the wrong color scheme or accent color on any browser or PWA.
 */
export const THEME_BOOTSTRAP_SCRIPT = `(function(){try{var raw=localStorage.getItem("${UI_PREFS_STORAGE_KEY}");var p=raw?JSON.parse(raw):{};var c=p.themeColor==="slate"?"teal":(p.themeColor==="emerald"||p.themeColor==="violet"||p.themeColor==="teal"?p.themeColor:"blue");var d=p.density==="compact"?"compact":"comfortable";var m=(p.themeMode==="light"||p.themeMode==="dark"||p.themeMode==="system")?p.themeMode:"system";var dark=m==="dark"||(m==="system"&&window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.classList.toggle("dark",dark);r.setAttribute("data-theme-color",c);r.setAttribute("data-table-density",d);r.setAttribute("data-theme-mode",m);r.style.colorScheme=dark?"dark":"light";}catch(e){}})();`;

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/use-auth";
import type { Tables } from "@/integrations/supabase/types";

import { uniqueChannelName } from "@/lib/realtime";
import {
  DEFAULT_CUSTOM_FONT_COLOR,
  normalizeFontColorKey,
  normalizeFontSizeKey,
  normalizeHexColor,
  normalizeUiFontKey,
  type FontColorKey,
  type UiFontSizeKey,
} from "@/lib/typography";
import {
  applyUiPreferencesToDom,
  broadcastUiPreferences,
  detectMatchingAppearanceModel,
  hasSavedUiPreferences,
  loadUiPreferences,
  normalizeThemeColor,
  normalizeThemeMode,
  type ThemeColor,
  type UiPreferences,
} from "@/lib/appearance-prefs";
export type UiThemeSetting = Tables<"ui_theme_settings">;

export type ThemeTypographyMeta = {
  ui_font_size_scale?: UiFontSizeKey;
  ui_font_color?: FontColorKey;
  ui_custom_font_color?: string;
  ui_theme_color?: ThemeColor;
  ui_preset_id?: string | null;
};

export function parseThemeTypographyFlags(raw: unknown): ThemeTypographyMeta {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const o = raw as Record<string, unknown>;
  const out: ThemeTypographyMeta = {};
  if (typeof o["ui_font_size_scale"] === "string") {
    out.ui_font_size_scale = normalizeFontSizeKey(o["ui_font_size_scale"]);
  }
  if (typeof o["ui_font_color"] === "string") {
    out.ui_font_color = normalizeFontColorKey(o["ui_font_color"]);
  }
  if (typeof o["ui_custom_font_color"] === "string") {
    out.ui_custom_font_color = normalizeHexColor(
      o["ui_custom_font_color"],
      DEFAULT_CUSTOM_FONT_COLOR,
    );
  }
  if (typeof o["ui_theme_color"] === "string") {
    out.ui_theme_color = normalizeThemeColor(o["ui_theme_color"]);
  }
  if (typeof o["ui_preset_id"] === "string" || o["ui_preset_id"] === null) {
    out.ui_preset_id = o["ui_preset_id"];
  }
  return out;
}

export function mergeFeatureFlagsRaw(
  existing: unknown,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const base =
    existing && typeof existing === "object" && !Array.isArray(existing)
      ? { ...(existing as Record<string, unknown>) }
      : {};
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) delete base[k];
    else base[k] = v;
  }
  return base;
}

export function uiThemeSettingToPreferences(s: UiThemeSetting): UiPreferences {
  const meta = parseThemeTypographyFlags(s.feature_flags);
  const prefs: UiPreferences = {
    themeColor: meta.ui_theme_color ?? "blue",
    density: s.compact_mode ? "compact" : "comfortable",
    themeMode: normalizeThemeMode(s.theme_mode),
    fontFamily: normalizeUiFontKey(s.font_family),
    fontSize: meta.ui_font_size_scale ?? normalizeFontSizeKey(s.font_size),
    fontColor: meta.ui_font_color ?? "default",
    customFontColor: meta.ui_custom_font_color ?? DEFAULT_CUSTOM_FONT_COLOR,
    presetId: meta.ui_preset_id ?? null,
  };
  prefs.presetId = detectMatchingAppearanceModel(prefs);
  return prefs;
}

export function applyUiThemeToDom(s: UiThemeSetting) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;

  root.lang = s.language || "ar";
  root.dir = s.rtl_layout ? "rtl" : "ltr";

  // Keep saved local customizer typography/colors/mode authoritative so DB refreshes never clobber live choices.
  const hasLocal = hasSavedUiPreferences();
  const prefs = hasLocal ? loadUiPreferences() : uiThemeSettingToPreferences(s);
  applyUiPreferencesToDom(prefs);
  if (!hasLocal) {
    broadcastUiPreferences(prefs);
  }

  root.dataset["compact"] = s.compact_mode ? "true" : "false";
  if (s.compact_mode) {
    root.style.setProperty("--radius", "0.5rem");
  } else {
    root.style.removeProperty("--radius");
  }

  root.dataset["showAvatars"] = s.show_avatars ? "true" : "false";
  root.dataset["showAnimations"] = s.show_animations ? "true" : "false";
  if (!s.show_animations) {
    root.classList.add("reduce-motion");
  } else {
    root.classList.remove("reduce-motion");
  }
}

export function useUiTheme() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [setting, setSetting] = useState<UiThemeSetting | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!userId) {
      setSetting(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data, error } = await supabase
      .from("ui_theme_settings")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) {
      console.error("load ui_theme_settings", error.message);
    }
    const next = data ?? null;
    setSetting(next);
    if (next) applyUiThemeToDom(next);
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(uniqueChannelName(`ui-theme-${userId}`))
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "ui_theme_settings" },
        () => void load(),
      )
      .subscribe();
    return () => void supabase.removeChannel(channel);
  }, [userId, load]);

  useEffect(() => {
    if (!setting) return;
    applyUiThemeToDom(setting);
  }, [setting]);

  return { setting, loading, reload: load };
}

export type UiFeatureFlags = {
  show_reports?: boolean;
  show_inventory?: boolean;
  show_sales?: boolean;
  show_purchases?: boolean;
  [key: string]: boolean | undefined;
};

export function parseFeatureFlags(raw: unknown): UiFeatureFlags {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const o = raw as Record<string, unknown>;
  const out: UiFeatureFlags = {};
  for (const k of Object.keys(o)) {
    if (typeof o[k] === "boolean") out[k] = o[k] as boolean;
  }
  return out;
}

export function parseVisibleColumns(raw: unknown): Record<string, boolean> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const o = raw as Record<string, unknown>;
  const out: Record<string, boolean> = {};
  for (const k of Object.keys(o)) {
    if (typeof o[k] === "boolean") out[k] = o[k] as boolean;
  }
  return out;
}

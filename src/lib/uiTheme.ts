import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/use-auth";
import type { Tables } from "@/integrations/supabase/types";

import { uniqueChannelName } from "@/lib/realtime";
import { resolveUiFontStacks } from "@/lib/typography";
import { syncBrowserThemeColor } from "@/lib/appearance-prefs";
export type UiThemeSetting = Tables<"ui_theme_settings">;

const FONT_SIZE_MAP: Record<string, string> = {
  small: "14px",
  medium: "16px",
  large: "18px",
};

export function applyUiThemeToDom(s: UiThemeSetting) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;

  const mode = s.theme_mode;
  const prefersDark =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  const isDark = mode === "dark" || (mode === "system" && prefersDark);
  root.classList.toggle("dark", isDark);
  root.setAttribute("data-theme-mode", mode || "system");
  syncBrowserThemeColor(isDark);

  root.lang = s.language || "ar";
  root.dir = s.rtl_layout ? "rtl" : "ltr";

  const fontPreset = resolveUiFontStacks(s.font_family);
  root.style.setProperty("--font-sans", fontPreset.sans);
  root.style.setProperty("--font-display", fontPreset.display);
  root.style.setProperty("--font-mono", fontPreset.mono);

  const fs = FONT_SIZE_MAP[s.font_size] ?? FONT_SIZE_MAP["medium"] ?? "16px";
  root.style.fontSize = fs;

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

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/use-auth";
import { applyUiThemeToDom, type UiThemeSetting } from "@/lib/uiTheme";

import { uniqueChannelName } from "@/lib/realtime";
export { type UiThemeSetting, applyUiThemeToDom } from "@/lib/uiTheme";

const uiThemeCacheKey = (userId: string) => `erp.ui-theme.${userId}`;

function readCachedUiTheme(userId: string): UiThemeSetting | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(uiThemeCacheKey(userId));
    return raw ? (JSON.parse(raw) as UiThemeSetting) : null;
  } catch {
    return null;
  }
}

function writeCachedUiTheme(userId: string, value: UiThemeSetting | null): void {
  if (typeof window === "undefined") return;
  try {
    if (value) localStorage.setItem(uiThemeCacheKey(userId), JSON.stringify(value));
    else localStorage.removeItem(uiThemeCacheKey(userId));
  } catch {
    // Ignore storage quota errors.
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
    const cached = readCachedUiTheme(userId);
    if (cached) {
      setSetting(cached);
      applyUiThemeToDom(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setLoading(false);
      return;
    }
    try {
      const { data, error } = await supabase
        .from("ui_theme_settings")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) {
        if (!cached) console.error("load ui_theme_settings", error.message);
        setLoading(false);
        return;
      }
      const next = (data as UiThemeSetting | null) ?? null;
      setSetting(next);
      writeCachedUiTheme(userId, next);
      if (next) applyUiThemeToDom(next);
    } catch {
      // Keep cached theme on transient network errors.
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void load();
    const handleOnline = () => void load();
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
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

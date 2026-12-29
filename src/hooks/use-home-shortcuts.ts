import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/use-auth";
import type { Tables } from "@/integrations/supabase/types";

import { uniqueChannelName } from "@/lib/realtime";
export type HomeShortcutRow = Tables<"home_shortcuts">;

const homeShortcutsCacheKey = (userId: string) => `erp.home-shortcuts.${userId}`;

function readCachedShortcuts(userId: string): HomeShortcutRow[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(homeShortcutsCacheKey(userId));
    return raw ? (JSON.parse(raw) as HomeShortcutRow[]) : null;
  } catch {
    return null;
  }
}

function writeCachedShortcuts(userId: string, rows: HomeShortcutRow[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(homeShortcutsCacheKey(userId), JSON.stringify(rows));
  } catch {
    // Ignore storage quota errors.
  }
}

export function useHomeShortcuts() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [shortcuts, setShortcuts] = useState<HomeShortcutRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!userId) {
      setShortcuts([]);
      setLoading(false);
      return;
    }
    const cached = readCachedShortcuts(userId);
    if (cached) {
      setShortcuts(cached);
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
        .from("home_shortcuts")
        .select("*")
        .eq("user_id", userId)
        .eq("is_visible", true)
        .order("sort_order");
      if (error) {
        if (!cached) console.error("load home_shortcuts", error.message);
        setLoading(false);
        return;
      }
      const next = data ?? [];
      setShortcuts(next);
      writeCachedShortcuts(userId, next);
    } catch {
      // Keep cached shortcuts on transient network errors.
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
      .channel(uniqueChannelName(`home-shortcuts-${userId}`))
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "home_shortcuts",
          filter: `user_id=eq.${userId}`,
        },
        () => void load(),
      )
      .subscribe();
    return () => void supabase.removeChannel(channel);
  }, [userId, load]);

  return { shortcuts, loading, reload: load };
}

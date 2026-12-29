import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { useAuth } from "@/lib/use-auth";

export const scannerPages = {
  "/sales": "المبيعات",
  "/purchases": "المشتريات",
  "/stocktake": "الجرد",
  "/inventory": "الأصناف",
  "/expenses": "المصروفات",
  "/returns": "المرتجعات",
} as const;
export type ScannerPage = keyof typeof scannerPages;
export const isScannerPage = (value: string): value is ScannerPage =>
  Object.hasOwn(scannerPages, value);

const scannerCacheKey = (page: ScannerPage) => `erp.scanner-settings.${page}`;

function readCachedScannerSettings(page: ScannerPage): Tables<"scanner_settings"> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(scannerCacheKey(page));
    return raw ? (JSON.parse(raw) as Tables<"scanner_settings">) : null;
  } catch {
    return null;
  }
}

function writeCachedScannerSettings(
  page: ScannerPage,
  value: Tables<"scanner_settings"> | null,
): void {
  if (typeof window === "undefined") return;
  try {
    if (value) localStorage.setItem(scannerCacheKey(page), JSON.stringify(value));
    else localStorage.removeItem(scannerCacheKey(page));
  } catch {
    // Ignore storage quota errors.
  }
}

export function useScannerSettings(page: ScannerPage) {
  const { canPage } = useAuth();
  const [settings, setSettings] = useState<Tables<"scanner_settings"> | null>(() =>
    readCachedScannerSettings(page),
  );
  useEffect(() => {
    let active = true;
    const cached = readCachedScannerSettings(page);
    if (cached) setSettings(cached);
    const load = async () => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      try {
        const { data, error } = await supabase
          .from("scanner_settings")
          .select("*")
          .eq("page_path", page)
          .maybeSingle();
        if (active && !error) {
          setSettings(data);
          writeCachedScannerSettings(page, data);
        }
      } catch {
        // Existing scan workflows stay available when the optional settings do not load.
      }
    };
    void load();
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onFocus);
    return () => {
      active = false;
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
    };
  }, [page]);

  return useCallback(
    function scanMode(): "perform" | "search" | "handled" {
      if (!settings) return "perform";
      if (settings.scanner_action === "none") {
        toast.info("ماسح الباركود معطّل في هذه الصفحة من الإعدادات");
        return "handled";
      }

      if (settings.vibrate_on_scan && typeof navigator.vibrate === "function")
        navigator.vibrate(60);
      if (settings.beep_on_scan && typeof AudioContext !== "undefined") {
        try {
          const context = new AudioContext();
          const oscillator = context.createOscillator();
          const gain = context.createGain();
          oscillator.connect(gain);
          gain.connect(context.destination);
          oscillator.frequency.value = 880;
          gain.gain.value = 0.08;
          oscillator.onended = () => void context.close().catch(() => undefined);
          oscillator.start();
          oscillator.stop(context.currentTime + 0.08);
        } catch {
          // Audio policies can mute the optional confirmation signal.
        }
      }

      if (settings.scanner_action === "open_page") {
        if (!settings.auto_execute) return "search";
        const target = settings.target_page;
        if (!target || !isScannerPage(target) || !canPage(target.slice(1))) {
          toast.error("صفحة الهدف غير متاحة لك");
        } else {
          window.location.assign(target);
        }
        return "handled";
      }
      if (
        !settings.auto_execute ||
        (settings.scanner_action === "find_product" &&
          (page === "/sales" || page === "/purchases")) ||
        settings.scanner_action === "search_invoice"
      ) {
        return "search";
      }
      return "perform";
    },
    [settings, canPage, page],
  );
}

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { CloudDownload } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/use-auth";
import {
  hasCompletedPreload,
  OFFLINE_PRELOAD_EVENT,
  runFullOfflinePreload,
  type PreloadProgress,
} from "@/lib/offline/full-preload";

/**
 * Automatically downloads all permitted route chunks, HTML shells, and core per-user
 * snapshots once after login so unvisited screens stay available when offline.
 * Renders a compact progress bar strictly while actively warming.
 */
export function OfflinePreloadManager() {
  const { session, loading, canPage, can } = useAuth();
  const router = useRouter();
  const [progress, setProgress] = useState<PreloadProgress | null>(null);
  const userId = session?.user.id ?? null;
  const isAdmin = can("admin");

  const startPreload = useCallback(
    async (force: boolean) => {
      if (!userId || loading || !navigator.onLine) return;
      if (!force && hasCompletedPreload(userId)) return;

      const status = await runFullOfflinePreload({
        userId,
        router,
        canPage,
        isAdmin,
        force,
        onProgress: (next) => setProgress(next),
      });
      setProgress(null);
      if (status && force) {
        toast.success("تم تجهيز جميع الصفحات والبيانات الأساسية للعمل دون اتصال.");
      }
    },
    [userId, loading, router, canPage, isAdmin],
  );

  useEffect(() => {
    if (!userId || loading) return;
    const timer = window.setTimeout(() => {
      void startPreload(false);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [userId, loading, startPreload]);

  useEffect(() => {
    if (!userId || loading) return;
    const onOnline = () => {
      if (!hasCompletedPreload(userId)) void startPreload(false);
    };
    const onManualRequest = () => {
      if (!navigator.onLine) {
        toast.error("تحديث النسخة غير المتصلة يتطلب اتصالاً بالإنترنت.");
        return;
      }
      void startPreload(true);
    };
    window.addEventListener("online", onOnline);
    window.addEventListener(OFFLINE_PRELOAD_EVENT, onManualRequest);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener(OFFLINE_PRELOAD_EVENT, onManualRequest);
    };
  }, [userId, loading, startPreload]);

  if (!progress || progress.total <= 0) return null;
  const pct = Math.min(100, Math.round((progress.done / progress.total) * 100));

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-16 start-3 end-3 z-40 mx-auto max-w-sm rounded-xl border border-border bg-card/95 p-3 text-card-foreground shadow-elevated backdrop-blur-md sm:bottom-4 sm:start-4 sm:end-auto sm:mx-0 sm:w-80 print:hidden"
    >
      <div className="flex items-center gap-2 text-xs font-semibold">
        <CloudDownload className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">{progress.label}</span>
        <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
          {pct}%
        </span>
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-200"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

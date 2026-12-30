import { Link } from "@tanstack/react-router";
import { AlertTriangle, ArrowUpLeft, RefreshCw, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useOfflineSync } from "@/lib/offline/useOfflineSync";
import { triggerSyncNow } from "@/lib/offline/sync-manager";

interface OfflineConflictAssistantCardProps {
  canOpenSyncCenter: boolean;
}

export function OfflineConflictAssistantCard({
  canOpenSyncCenter,
}: OfflineConflictAssistantCardProps) {
  const { online, pendingCount, conflicts, manuals, syncError, update } = useOfflineSync();
  const conflictCount = conflicts.length;
  const manualCount = manuals.length;
  const hasIssues =
    !online || pendingCount > 0 || conflictCount > 0 || manualCount > 0 || Boolean(syncError);

  if (!hasIssues) return null;

  const handleSync = async () => {
    if (!online) {
      toast.error("اتصل بالإنترنت أولاً لإتمام المزامنة.");
      return;
    }
    try {
      const result = await triggerSyncNow();
      const synced = result.rpcSynced + result.mainSynced;
      if (synced > 0) {
        toast.success(`تمت مزامنة ${synced} عملية بنجاح`);
      } else if (result.rpcErrors.length > 0 || result.mainErrors.length > 0) {
        toast.warning("بقيت عمليات تحتاج مراجعة في مركز المزامنة");
      } else {
        toast.info("لا توجد عمليات جاهزة للمزامنة التلقائية حالياً");
      }
    } catch {
      toast.error("تعذرت المزامنة حالياً");
    } finally {
      await update();
    }
  };

  return (
    <section
      aria-label="مساعد مراجعة تعارضات العمل دون إنترنت"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning/45 bg-warning-soft/55 p-4 text-sm shadow-card"
      dir="rtl"
    >
      <div className="flex items-start gap-3 min-w-0">
        {online ? (
          <AlertTriangle
            className="mt-0.5 size-5 shrink-0 text-warning-foreground"
            aria-hidden="true"
          />
        ) : (
          <WifiOff className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
        )}
        <div className="min-w-0 space-y-0.5">
          <div className="font-bold text-foreground">
            {!online
              ? "أنت تعمل الآن دون اتصال بالإنترنت"
              : "توجد عمليات أو تعارضات بحاجة للمراجعة"}
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            معلّق: {pendingCount} · تعارضات بيانات/مخزون: {conflictCount} · مراجعة يدوية:{" "}
            {manualCount}
            {syncError ? ` · ${syncError}` : ""}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {online && (
          <Button type="button" size="sm" variant="outline" onClick={() => void handleSync()}>
            <RefreshCw className="size-3.5" aria-hidden="true" />
            مزامنة الآن
          </Button>
        )}
        {canOpenSyncCenter && (
          <Button asChild size="sm">
            <Link to="/settings/sync-center">
              <span>مراجعة وحل التعارضات</span>
              <ArrowUpLeft className="size-3.5" aria-hidden="true" />
            </Link>
          </Button>
        )}
      </div>
    </section>
  );
}

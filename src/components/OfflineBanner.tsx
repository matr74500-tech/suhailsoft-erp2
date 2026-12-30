import { useAuth } from "@/lib/use-auth";
import { toast } from "sonner";
import { useOfflineSync } from "@/lib/offline/useOfflineSync";
import {
  clearRpcConflict,
  markRpcManual,
  removeRpc,
  type QueuedRpc,
} from "@/lib/offline/rpc-queue";
import { syncQueuedRpc } from "@/lib/offline/rpc-sync";
import { Button } from "@/components/ui/button";

function fmt(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function ConflictCard({
  item,
  ownerId,
  canField,
  refresh,
}: {
  item: QueuedRpc;
  ownerId: string;
  canField: (key: string) => boolean;
  refresh: () => Promise<void>;
}) {
  const conflict = item.conflict;
  if (!conflict) return null;
  const fields = ["name", "price", "cost", "unit", "factor", "supplier"] as const;
  const rows = fields.filter(
    (field) =>
      canField(field === "factor" ? "unit" : field) &&
      (field in conflict.local || field in conflict.server),
  );
  const run = async (action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذّرت معالجة العملية المعلّقة");
    } finally {
      await refresh();
    }
  };
  return (
    <div className="w-full rounded-lg border border-input bg-card p-3 text-sm space-y-2">
      <div className="font-semibold">
        {canField("name")
          ? fmt(
              (conflict.server as Record<string, unknown>)["name"] ??
                (conflict.local as Record<string, unknown>)["name"] ??
                item.name,
            )
          : item.name}
      </div>
      {rows.length > 0 && (
        <div className="grid gap-1">
          <div className="grid grid-cols-3 gap-2 text-xs text-muted-foreground">
            <span />
            <span>المحلي</span>
            <span>الخادم</span>
          </div>
          {rows.map((field) => (
            <div key={field} className="grid grid-cols-3 gap-2">
              <span className="truncate">{field}</span>
              <span className="rounded bg-muted px-2 py-1 font-mono text-xs break-all" dir="ltr">
                {fmt(conflict.local[field])}
              </span>
              <span className="rounded bg-muted px-2 py-1 font-mono text-xs break-all" dir="ltr">
                {fmt(conflict.server[field])}
              </span>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap justify-center gap-2">
        <Button
          size="sm"
          onClick={() =>
            void run(async () => {
              await clearRpcConflict(item.id, ownerId);
              await syncQueuedRpc({ forceIds: [item.id] });
            })
          }
        >
          اعتماد تعديدي
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            void run(async () => {
              await removeRpc(item.id, ownerId);
            })
          }
        >
          اعتماد الخادم
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() =>
            void run(async () => {
              await markRpcManual(item.id, ownerId);
            })
          }
        >
          تعديل يدويًا
        </Button>
      </div>
    </div>
  );
}

export function OfflineBanner() {
  const { session, canField, canPage } = useAuth();
  const { sales, online, pendingCount, syncError, storageError, conflicts, manuals, update } =
    useOfflineSync();
  const ownSales = storageError
    ? []
    : sales.filter((item) => item.ownerId && item.ownerId === session?.user.id);
  const visibleConflicts =
    !storageError && session?.user.id
      ? conflicts.filter((item) => !item.ownerId || item.ownerId === session.user.id)
      : [];
  const visibleManuals =
    !storageError && session?.user.id
      ? manuals.filter((item) => !item.ownerId || item.ownerId === session.user.id)
      : [];
  const hasConflicts = visibleConflicts.length > 0;
  const hasManuals = visibleManuals.length > 0;
  const canOpenSyncCenter = typeof canPage === "function" && canPage("settings");
  if (online && !hasConflicts && !hasManuals && pendingCount === 0 && !syncError && !storageError)
    return null;
  const isWarning = online && !syncError && !storageError;
  return (
    <div
      role="status"
      aria-live="polite"
      className={
        isWarning
          ? "sticky top-0 z-50 border-b border-warning/45 bg-warning-soft px-3 py-1.5 text-center text-[13px] font-medium text-warning-foreground"
          : "sticky top-0 z-50 bg-destructive px-3 py-1.5 text-center text-[13px] font-medium text-destructive-foreground"
      }
    >
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span>
          {storageError
            ? storageError
            : !online
              ? `أنت الآن دون اتصال؛ العمليات المحفوظة محليًا: ${pendingCount} — ستتم مزامنتها عند عودة الإنترنت.`
              : pendingCount > 0
                ? syncError
                  ? `تعذّرت مزامنة بعض العمليات (${pendingCount} عملية). ${syncError}`
                  : `جارٍ محاولة إعادة المزامنة: ${pendingCount} عملية بانتظار التنفيذ`
                : syncError
                  ? `تعذرت مزامنة بعض العمليات. ${syncError}`
                  : "جميع العمليات تمت مزامنتها"}
        </span>
        {canOpenSyncCenter && (
          <a
            href="/settings/sync-center"
            className="inline-flex items-center rounded border border-current/30 bg-background/15 px-2 py-0.5 text-xs font-bold underline-offset-2 hover:underline"
          >
            فتح مركز المزامنة
          </a>
        )}
      </div>
      {ownSales.length > 0 && (
        <details className="max-h-48 overflow-auto">
          <summary className="cursor-pointer">
            فواتير البيع بانتظار الترحيل ({ownSales.length})
          </summary>
          {ownSales.map((item) => (
            <div key={item.id} className="flex flex-wrap items-center justify-center gap-2 py-1">
              <bdi>{String(item.args["_id"] ?? item.id).slice(0, 8)}</bdi> ·{" "}
              {new Date(item.createdAt).toLocaleString("ar")} ·{" "}
              {item.stockConflict
                ? "الرصيد غير كافٍ؛ راجع المخزون قبل إعادة الترحيل"
                : item.attempts
                  ? "تعذرت المزامنة"
                  : item.name === "save_sale_draft_offline"
                    ? "بانتظار حفظ المسودة"
                    : "بانتظار الترحيل"}
              {online && (item.stockConflict || item.attempts > 0) && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    try {
                      const result = await syncQueuedRpc({ forceIds: [item.id] });
                      if (result.errors.length) toast.error(result.errors[0]);
                      else if (result.synced)
                        toast.success(
                          item.name === "save_sale_draft_offline"
                            ? "حُفظت المسودة وبانتظار الترحيل"
                            : "تم ترحيل الفاتورة",
                        );
                    } catch {
                      toast.error("تعذرت المزامنة");
                    } finally {
                      await update();
                    }
                  }}
                >
                  إعادة المحاولة
                </Button>
              )}
            </div>
          ))}
        </details>
      )}
      {hasConflicts && (
        <div className="mt-2 flex flex-col items-center gap-2 text-sm">
          <div className="font-semibold">وجود تعارض أحدث بين تعديلك وتعديلات الآخرين — اختر:</div>
          {visibleConflicts.map((item) => (
            <ConflictCard
              key={item.id}
              item={item}
              ownerId={session!.user.id}
              canField={canField}
              refresh={update}
            />
          ))}
        </div>
      )}
      {hasManuals && (
        <div className="mt-2 text-sm font-semibold">
          عدد العمليات التي تحتاج تعديلًا يدويًا: {visibleManuals.length}
        </div>
      )}
    </div>
  );
}

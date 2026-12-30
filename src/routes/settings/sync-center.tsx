import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  CircleAlert,
  Clock,
  CloudDownload,
  Download,
  History,
  Loader2,
  PackageX,
  RefreshCw,
  Search,
  Trash2,
  Wifi,
  WifiOff,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { SettingsNav } from "@/components/SettingsNav";
import { useConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/use-auth";
import { cn, errorMessage } from "@/lib/utils";
import {
  clearRpcConflict,
  getRpcQueue,
  markRpcManual,
  removeRpc,
  RPC_QUEUE_CHANGED,
  rpcBackoffDelayMs,
  rpcShouldAutoRetry,
} from "@/lib/offline/rpc-queue";
import { syncQueuedRpc } from "@/lib/offline/rpc-sync";
import { getQueue } from "@/lib/offline/store";
import { removeMainQueueItem, syncMainQueueItem, triggerSyncNow } from "@/lib/offline/sync-manager";
import { useSyncManager } from "@/lib/offline/useSyncManager";
import {
  readPreloadStatus,
  requestOfflinePreload,
  type PreloadStatus,
} from "@/lib/offline/full-preload";
import {
  buildConflictDiffRows,
  buildOfflineQueueBackupPayload,
  clearSyncHistory,
  computeSyncQueueStats,
  filterSyncQueueEntries,
  normalizeSyncQueue,
  readSyncHistory,
  recordSyncHistory,
  SYNC_HISTORY_UPDATED,
  type SyncCenterFilter,
  type SyncEntryStatus,
  type SyncHistoryEntry,
  type SyncQueueEntry,
} from "@/lib/offline/sync-center";

export const Route = createFileRoute("/settings/sync-center")({
  head: () => ({
    meta: [
      { title: "مركز المزامنة وإدارة التعارضات | نظام المخزون الذكي" },
      {
        name: "description",
        content:
          "متابعة العمليات المحفوظة دون اتصال، حل تعارضات البيانات والمخزون، وتصدير النسخ الاحتياطية للمزامنة.",
      },
      { property: "og:title", content: "مركز المزامنة وإدارة التعارضات | نظام المخزون الذكي" },
      {
        property: "og:description",
        content:
          "متابعة العمليات المحفوظة دون اتصال، حل تعارضات البيانات والمخزون، وتصدير النسخ الاحتياطية للمزامنة.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SyncCenterPage,
});

type ActiveTab = SyncCenterFilter | "history";

const STATUS_BADGE: Record<
  SyncEntryStatus,
  { icon: typeof CheckCircle2; tone: string; border: string }
> = {
  ready: {
    icon: CheckCircle2,
    tone: "text-success",
    border: "border-border",
  },
  retrying: {
    icon: Clock,
    tone: "text-warning-foreground",
    border: "border-warning/40",
  },
  max_attempts: {
    icon: CircleAlert,
    tone: "text-destructive",
    border: "border-destructive/45",
  },
  manual: {
    icon: Wrench,
    tone: "text-info",
    border: "border-info/45",
  },
  stock_conflict: {
    icon: PackageX,
    tone: "text-destructive",
    border: "border-destructive/50",
  },
  conflict: {
    icon: AlertTriangle,
    tone: "text-warning-foreground",
    border: "border-warning/60",
  },
};

function formatDateTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString("ar-EG", {
      dateStyle: "short",
      timeStyle: "short",
    });
  } catch {
    return new Date(ts).toLocaleString();
  }
}

function downloadJsonFile(filename: string, contents: string) {
  const blob = new Blob([contents], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function SyncCenterPage() {
  const { session, canField } = useAuth();
  const userId = session?.user.id ?? null;
  const syncState = useSyncManager();
  const { confirmAction, confirmDialog } = useConfirmDialog();

  const [online, setOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const [entries, setEntries] = useState<SyncQueueEntry[]>([]);
  const [history, setHistory] = useState<SyncHistoryEntry[]>([]);
  const [preloadStatus, setPreloadStatus] = useState<PreloadStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [readError, setReadError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const refresh = useCallback(async () => {
    setOnline(typeof navigator === "undefined" ? true : navigator.onLine);
    try {
      const [rpcQueue, tableQueue] = await Promise.all([
        getRpcQueue(),
        Promise.resolve(getQueue()),
      ]);
      setEntries(normalizeSyncQueue(rpcQueue, tableQueue, userId));
      setHistory(readSyncHistory(userId));
      setPreloadStatus(readPreloadStatus(userId));
      setReadError("");
    } catch (error) {
      setReadError(error instanceof Error ? error.message : "تعذّرت قراءة عمليات المزامنة المحلية");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void refresh();
    const onQueueChange = () => void refresh();
    const onOnline = () => void refresh();
    const onOffline = () => setOnline(false);

    window.addEventListener(RPC_QUEUE_CHANGED, onQueueChange);
    window.addEventListener(SYNC_HISTORY_UPDATED, onQueueChange);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    const timer = window.setInterval(onQueueChange, 8000);

    return () => {
      window.removeEventListener(RPC_QUEUE_CHANGED, onQueueChange);
      window.removeEventListener(SYNC_HISTORY_UPDATED, onQueueChange);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.clearInterval(timer);
    };
  }, [refresh]);

  const stats = useMemo(() => computeSyncQueueStats(entries), [entries]);

  const filteredEntries = useMemo(() => {
    if (activeTab === "history") return [];
    return filterSyncQueueEntries(entries, activeTab, searchQuery);
  }, [entries, activeTab, searchQuery]);

  const filteredHistory = useMemo(() => {
    if (activeTab !== "history") return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return history;
    return history.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.outcomeLabel.toLowerCase().includes(q) ||
        (item.detail?.toLowerCase().includes(q) ?? false),
    );
  }, [history, activeTab, searchQuery]);

  const handleSyncAll = async () => {
    if (!online) {
      toast.error("اتصل بالإنترنت أولاً لإتمام المزامنة.");
      return;
    }
    setSyncingAll(true);
    try {
      const result = await triggerSyncNow();
      const totalSynced = result.rpcSynced + result.mainSynced;
      const allErrors = [...result.rpcErrors, ...result.mainErrors];
      if (totalSynced > 0 && allErrors.length === 0) {
        toast.success(`تمت مزامنة ${totalSynced} عملية بنجاح.`);
      } else if (totalSynced > 0 && allErrors.length > 0) {
        toast.warning(
          `تمت مزامنة ${totalSynced} عملية وبقيت ${allErrors.length} ملاحظات للمراجعة.`,
        );
      } else if (allErrors.length > 0) {
        toast.error(allErrors[0]);
      } else {
        toast.info("لا توجد عمليات جاهزة للمزامنة التلقائية حاليًا.");
      }
    } catch (error) {
      toast.error(`تعذّرت المزامنة: ${errorMessage(error)}`);
    } finally {
      setSyncingAll(false);
      await refresh();
    }
  };

  const handleExportBackup = () => {
    const json = buildOfflineQueueBackupPayload(entries, userId);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadJsonFile(`offline-sync-backup-${stamp}.json`, json);
    toast.success("تم تنزيل نسخة احتياطية من طابور المزامنة.");
  };

  const handleRetryEntry = async (entry: SyncQueueEntry, force = false) => {
    if (!userId) return;
    if (!online) {
      toast.error("اتصل بالإنترنت أولاً لإعادة المحاولة.");
      return;
    }
    setBusyId(entry.id);
    try {
      if (entry.kind === "table") {
        const res = await syncMainQueueItem(entry.id);
        if (res.ok) {
          recordSyncHistory(userId, {
            operationId: entry.id,
            title: entry.title,
            categoryLabel: entry.categoryLabel,
            summary: entry.summary,
            outcome: "synced",
          });
          toast.success("تمت مزامنة السجل بنجاح.");
        } else {
          toast.error(res.error ?? "تعذّرت مزامنة السجل.");
        }
      } else {
        if (entry.conflict && !force) {
          toast.error("اختر أحد خيارات حل التعارض أولاً.");
          return;
        }
        const res = await syncQueuedRpc(
          force || entry.stockConflict ? { forceIds: [entry.id] } : { onlyIds: [entry.id] },
        );
        if (res.errors.length > 0) {
          toast.error(res.errors[0]);
        } else if (res.synced > 0) {
          toast.success("تمت مزامنة العملية بنجاح.");
        } else {
          toast.info("العملية بانتظار اكتمال عملية أخرى تسبقها.");
        }
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusyId(null);
      await refresh();
    }
  };

  const handleResolveLocal = async (entry: SyncQueueEntry) => {
    if (!userId) return;
    if (!online) {
      toast.error("اتصل بالإنترنت لتطبيق التعديل على الخادم.");
      return;
    }
    setBusyId(entry.id);
    try {
      await clearRpcConflict(entry.id, userId);
      const res = await syncQueuedRpc({ forceIds: [entry.id] });
      if (res.errors.length > 0) toast.error(res.errors[0]);
      else if (res.synced > 0) toast.success("تم اعتماد تعديلك المحلي وتحديث الخادم.");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusyId(null);
      await refresh();
    }
  };

  const handleResolveServer = async (entry: SyncQueueEntry) => {
    if (!userId) return;
    const confirmed = await confirmAction({
      title: "اعتماد نسخة الخادم؟",
      description: "سيتم حذف تعديلك المحلي لهذه العملية والإبقاء على البيانات الموجودة في الخادم.",
      confirmLabel: "اعتماد الخادم",
      variant: "warning",
    });
    if (!confirmed) return;

    setBusyId(entry.id);
    try {
      await removeRpc(entry.id, userId);
      recordSyncHistory(userId, {
        operationId: entry.id,
        title: entry.title,
        categoryLabel: entry.categoryLabel,
        summary: entry.summary,
        outcome: "resolved_server",
      });
      toast.success("تم اعتماد نسخة الخادم وحذف التعديل المحلي.");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusyId(null);
      await refresh();
    }
  };

  const handleMarkManual = async (entry: SyncQueueEntry) => {
    if (!userId) return;
    setBusyId(entry.id);
    try {
      await markRpcManual(entry.id, userId);
      recordSyncHistory(userId, {
        operationId: entry.id,
        title: entry.title,
        categoryLabel: entry.categoryLabel,
        summary: entry.summary,
        outcome: "manual",
      });
      toast.info("تم تحويل العملية للمراجعة اليدوية.");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusyId(null);
      await refresh();
    }
  };

  const handleDeleteEntry = async (entry: SyncQueueEntry) => {
    if (!userId) return;
    const confirmed = await confirmAction({
      title: `حذف "${entry.title}" من طابور المزامنة؟`,
      description:
        "لن يتم إرسال هذه العملية إلى الخادم بعد حذفها. يُنصح بتصدير نسخة احتياطية قبل الحذف إذا كنت غير متأكد.",
      confirmLabel: "حذف العملية",
      variant: "destructive",
    });
    if (!confirmed) return;

    setBusyId(entry.id);
    try {
      if (entry.kind === "table") {
        removeMainQueueItem(entry.id);
      } else {
        await removeRpc(entry.id, userId);
      }
      recordSyncHistory(userId, {
        operationId: entry.id,
        title: entry.title,
        categoryLabel: entry.categoryLabel,
        summary: entry.summary,
        outcome: "removed",
      });
      toast.success("تم حذف العملية من الطابور.");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusyId(null);
      await refresh();
    }
  };

  const handleClearHistory = async () => {
    const confirmed = await confirmAction({
      title: "مسح سجل المزامنة المحلي؟",
      description: "سيؤدي هذا إلى مسح سجل العمليات المكتملة والفاشلة المحفوظ على هذا الجهاز فقط.",
      confirmLabel: "مسح السجل",
      variant: "destructive",
    });
    if (!confirmed) return;
    clearSyncHistory(userId);
    setHistory([]);
    toast.success("تم مسح سجل المزامنة المحلي.");
  };

  const isBusySync = syncingAll || syncState.isSyncing;

  return (
    <AppShell title="مركز المزامنة وإدارة التعارضات">
      <SettingsNav current="/settings/sync-center" />
      {confirmDialog}

      <div className="space-y-5">
        {/* Header Workspace Strip */}
        <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 space-y-1.5">
              <div className="flex items-center gap-2">
                {online ? (
                  <Wifi className="size-5 shrink-0 text-success" aria-hidden="true" />
                ) : (
                  <WifiOff className="size-5 shrink-0 text-destructive" aria-hidden="true" />
                )}
                <h1 className="text-lg font-bold tracking-tight text-foreground sm:text-xl">
                  مركز المزامنة وإدارة التعارضات
                </h1>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                <span>{online ? "متصل بالإنترنت" : "العمل دون اتصال"}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  آخر محاولة مزامنة:{" "}
                  {syncState.lastSyncAt ? formatDateTime(syncState.lastSyncAt) : "لم تبدأ بعد"}
                </span>
                {preloadStatus && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      الصفحات المحفوظة: {preloadStatus.routesCount} · اللقطات:{" "}
                      {preloadStatus.snapshotsCount}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                onClick={() => void handleSyncAll()}
                disabled={!online || isBusySync || entries.length === 0}
                className="min-h-10 gap-2 whitespace-nowrap px-4"
              >
                {isBusySync ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="size-4" aria-hidden="true" />
                )}
                <span>{isBusySync ? "جارٍ المزامنة..." : "مزامنة الكل الآن"}</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={handleExportBackup}
                disabled={entries.length === 0}
                className="min-h-10 gap-2 whitespace-nowrap px-4"
              >
                <Download className="size-4" aria-hidden="true" />
                <span>تصدير نسخة احتياطية</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (!online) {
                    toast.error("تحديث بيانات الأوفلاين يتطلب اتصالاً بالإنترنت.");
                    return;
                  }
                  requestOfflinePreload();
                  toast.info("بدأ تحديث الصفحات والبيانات للعمل دون اتصال.");
                }}
                disabled={!online}
                className="min-h-10 gap-2 whitespace-nowrap px-4"
              >
                <CloudDownload className="size-4" aria-hidden="true" />
                <span>تحديث بيانات الأوفلاين</span>
              </Button>
            </div>
          </div>
        </section>

        {/* Read Error Alert */}
        {readError && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-destructive/60 bg-danger-soft p-4 text-sm text-destructive"
          >
            <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              <div className="font-bold">تعذّرت قراءة مخزن المزامنة المحلي</div>
              <p>{readError}</p>
            </div>
          </div>
        )}

        {/* 4 Summary Metrics */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-border bg-card p-3.5 sm:p-4">
            <div className="text-xs font-medium text-muted-foreground">إجمالي العمليات المعلّقة</div>
            <div className="mt-1.5 font-mono text-2xl font-bold text-foreground tabular-nums">
              {stats.total}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-3.5 sm:p-4">
            <div className="text-xs font-medium text-muted-foreground">جاهز أو قيد الإعادة</div>
            <div className="mt-1.5 font-mono text-2xl font-bold text-success tabular-nums">
              {stats.ready + stats.retrying}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-3.5 sm:p-4">
            <div className="text-xs font-medium text-muted-foreground">تعارضات بيانات ومخزون</div>
            <div className="mt-1.5 font-mono text-2xl font-bold text-warning-foreground tabular-nums">
              {stats.conflicts + stats.stockConflicts}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-3.5 sm:p-4">
            <div className="text-xs font-medium text-muted-foreground">مراجعة يدوية / متعثر</div>
            <div className="mt-1.5 font-mono text-2xl font-bold text-destructive tabular-nums">
              {stats.manual + stats.maxAttempts}
            </div>
          </div>
        </section>

        {/* Filter Tabs + Search */}
        <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="tablist"
            aria-label="تصفية عمليات المزامنة"
            className="flex flex-wrap items-center gap-1 rounded-lg bg-muted/60 p-1"
          >
            {(
              [
                { id: "all", label: `الكل (${stats.total})` },
                { id: "ready", label: `جاهز (${stats.ready + stats.retrying})` },
                { id: "conflicts", label: `تعارضات البيانات (${stats.conflicts})` },
                { id: "stock", label: `تعارضات المخزون (${stats.stockConflicts})` },
                { id: "attention", label: `يتطلب تدخل (${stats.attentionNeeded})` },
                { id: "history", label: `السجل (${history.length})` },
              ] as const
            ).map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "min-h-9 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors tabular-nums",
                    selected
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:max-w-xs">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث بالعملية، الاسم، المرجع..."
              aria-label="بحث في عمليات المزامنة"
              className="min-h-10 ps-9"
            />
          </div>
        </section>

        {/* Queue List or History View */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-24 animate-pulse rounded-xl border border-border bg-card/60"
              />
            ))}
          </div>
        ) : activeTab === "history" ? (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-foreground">
                <History className="size-4 text-muted-foreground" aria-hidden="true" />
                <span>سجل المزامنة الأخير على هذا الجهاز</span>
              </div>
              {history.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void handleClearHistory()}
                  className="gap-1.5 whitespace-nowrap"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  <span>مسح السجل</span>
                </Button>
              )}
            </div>

            {filteredHistory.length === 0 ? (
              <div className="rounded-xl border border-border bg-card p-8 text-center">
                <History className="mx-auto size-8 text-muted-foreground/60" aria-hidden="true" />
                <p className="mt-2 text-sm font-semibold text-foreground">لا يوجد سجل مزامنة بعد</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  ستظهر هنا جميع العمليات التي تمت مزامنتها أو حل تعارضاتها.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
                {filteredHistory.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col gap-1.5 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                        <span>{item.title}</span>
                        <span aria-hidden="true" className="text-muted-foreground">
                          ·
                        </span>
                        <span
                          className={cn(
                            "text-xs font-bold",
                            item.outcome === "failed"
                              ? "text-destructive"
                              : item.outcome === "removed" || item.outcome === "manual"
                                ? "text-warning-foreground"
                                : "text-success",
                          )}
                        >
                          {item.outcomeLabel}
                        </span>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {item.categoryLabel} · {item.summary}
                        {item.detail ? ` · ${item.detail}` : ""}
                      </div>
                    </div>
                    <div className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                      {formatDateTime(item.timestamp)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : filteredEntries.length === 0 ? (
          <section className="rounded-xl border border-border bg-card p-8 text-center">
            <CheckCircle2 className="mx-auto size-10 text-success" aria-hidden="true" />
            <h2 className="mt-3 text-base font-bold text-foreground">
              {entries.length === 0
                ? "جميع العمليات متزامنة ولا توجد مهام معلّقة"
                : "لا توجد عمليات مطابقة للتصفية الحالية"}
            </h2>
            <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
              {entries.length === 0
                ? "كل فواتيرك وتعديلاتك محفوظة على الخادم. يمكنك تحديث بيانات العمل دون اتصال لضمان جاهزية الصفحات في أي وقت."
                : "جرّب تغيير التبويب أو مسح نص البحث لعرض باقي العمليات."}
            </p>
            {entries.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={() => {
                  setActiveTab("all");
                  setSearchQuery("");
                }}
              >
                عرض جميع العمليات
              </Button>
            )}
          </section>
        ) : (
          <section className="space-y-3" aria-label="قائمة العمليات المعلقة">
            {filteredEntries.map((entry) => {
              const badge = STATUS_BADGE[entry.status];
              const StatusIcon = badge.icon;
              const isBusy = busyId === entry.id;
              const diffRows = entry.conflict
                ? buildConflictDiffRows(entry.conflict, canField)
                : [];
              const canRetryAuto = rpcShouldAutoRetry(entry.attempts);
              const nextWaitSec = Math.round(rpcBackoffDelayMs(entry.attempts) / 1000);

              return (
                <article
                  key={entry.id}
                  className={cn("rounded-xl border bg-card p-4 transition-colors", badge.border)}
                >
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 text-xs font-bold",
                            badge.tone,
                          )}
                        >
                          <StatusIcon className="size-4 shrink-0" aria-hidden="true" />
                          <span>{entry.statusLabel}</span>
                        </span>
                        <span aria-hidden="true" className="text-muted-foreground">
                          ·
                        </span>
                        <h2 className="text-sm font-bold text-foreground sm:text-base">
                          {entry.title}
                        </h2>
                        {entry.reference && (
                          <>
                            <span aria-hidden="true" className="text-muted-foreground">
                              ·
                            </span>
                            <span
                              dir="ltr"
                              className="font-mono text-xs text-muted-foreground tabular-nums"
                            >
                              #{entry.reference}
                            </span>
                          </>
                        )}
                      </div>

                      <p className="text-sm text-foreground/90">{entry.summary}</p>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <span>{entry.categoryLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{formatDateTime(entry.createdAt)}</span>
                        {entry.kind === "rpc" && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              المحاولات: {entry.attempts}
                              {entry.attempts > 0 && canRetryAuto
                                ? ` (إعادة تلقائية خلال ${nextWaitSec}ث)`
                                : ""}
                            </span>
                          </>
                        )}
                        {entry.after && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>بانتظار اكتمال عملية تسبقها</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span dir="ltr" className="font-mono text-[11px]">
                          {entry.rawName}
                        </span>
                      </div>
                    </div>

                    {/* Non-conflict action buttons */}
                    {!entry.conflict && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {entry.status === "stock_conflict" ? (
                          <>
                            <Button asChild size="sm" variant="outline" className="min-h-9 gap-1.5">
                              <Link to="/stocktake">
                                <span>مراجعة المخزون</span>
                                <ArrowUpRight className="size-3.5" aria-hidden="true" />
                              </Link>
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              disabled={!online || isBusy}
                              onClick={() => void handleRetryEntry(entry, true)}
                              className="min-h-9 gap-1.5 whitespace-nowrap"
                            >
                              <RefreshCw className="size-3.5" aria-hidden="true" />
                              <span>إعادة الترحيل</span>
                            </Button>
                          </>
                        ) : (
                          entry.status !== "manual" && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={!online || isBusy}
                              onClick={() => void handleRetryEntry(entry, false)}
                              className="min-h-9 gap-1.5 whitespace-nowrap"
                            >
                              <RefreshCw className="size-3.5" aria-hidden="true" />
                              <span>مزامنة الآن</span>
                            </Button>
                          )
                        )}

                        {entry.status === "manual" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={!online || isBusy}
                            onClick={() => void handleRetryEntry(entry, true)}
                            className="min-h-9 gap-1.5 whitespace-nowrap"
                          >
                            <RefreshCw className="size-3.5" aria-hidden="true" />
                            <span>تطبيق قسري</span>
                          </Button>
                        )}

                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={isBusy}
                          onClick={() => void handleDeleteEntry(entry)}
                          aria-label={`حذف ${entry.title}`}
                          className="min-h-9 gap-1.5 whitespace-nowrap"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                          <span>حذف</span>
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Stock Conflict Explanation */}
                  {entry.stockConflict && (
                    <div className="mt-3 rounded-lg border border-destructive/30 bg-danger-soft/60 p-3 text-xs text-foreground">
                      <span className="font-bold text-destructive">سبب التوقف: </span>
                      الكمية المتوفرة على الخادم أقل من المطلوبة في هذه الفاتورة. يمكنك تعديل الرصيد
                      من شاشة الجرد ثم الضغط على «إعادة الترحيل».
                    </div>
                  )}

                  {/* Conflict Diff Table & Resolution Buttons */}
                  {entry.conflict && (
                    <div className="mt-3 space-y-3 rounded-lg border border-warning/40 bg-warning-soft/40 p-3 sm:p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-foreground">
                          مقارنة التعديلات (تعديلك المحلي مقابل نسخة الخادم الأحدث)
                        </span>
                        {entry.conflict.serverUpdatedAt && (
                          <span className="text-muted-foreground tabular-nums">
                            آخر تحديث بالخادم:{" "}
                            {formatDateTime(Date.parse(entry.conflict.serverUpdatedAt))}
                          </span>
                        )}
                      </div>

                      {diffRows.length > 0 ? (
                        <div className="overflow-x-auto rounded-lg border border-border bg-card">
                          <table className="w-full text-start text-xs">
                            <thead className="border-b border-border bg-muted/50 text-muted-foreground">
                              <tr>
                                <th className="px-3 py-2 text-start font-semibold">الحقل</th>
                                <th className="px-3 py-2 text-start font-semibold">
                                  نسختك المحلية
                                </th>
                                <th className="px-3 py-2 text-start font-semibold">نسخة الخادم</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                              {diffRows.map((row) => (
                                <tr
                                  key={row.field}
                                  className={row.changed ? "bg-warning-soft/30" : undefined}
                                >
                                  <td className="px-3 py-2 font-semibold text-foreground">
                                    {row.label}
                                  </td>
                                  <td
                                    dir="auto"
                                    className="px-3 py-2 font-mono text-foreground tabular-nums"
                                  >
                                    {row.localValue}
                                  </td>
                                  <td
                                    dir="auto"
                                    className="px-3 py-2 font-mono text-muted-foreground tabular-nums"
                                  >
                                    {row.serverValue}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          تم تحديث السجل على الخادم بعد آخر نسخة محفوظة لديك. اختر الإجراء المناسب:
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          disabled={!online || isBusy}
                          onClick={() => void handleResolveLocal(entry)}
                          className="min-h-9 whitespace-nowrap"
                        >
                          اعتماد تعديلي
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => void handleResolveServer(entry)}
                          className="min-h-9 whitespace-nowrap"
                        >
                          اعتماد الخادم
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={isBusy}
                          onClick={() => void handleMarkManual(entry)}
                          className="min-h-9 whitespace-nowrap"
                        >
                          تعديل يدويًا
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Raw Payload Inspector (collapsed by default) */}
                  <details className="mt-3 text-xs text-muted-foreground">
                    <summary className="cursor-pointer select-none font-medium hover:text-foreground">
                      عرض تفاصيل البيانات المحفوظة
                    </summary>
                    <pre
                      dir="ltr"
                      className="mt-2 max-h-48 overflow-auto rounded-lg border border-border bg-muted/40 p-2.5 font-mono text-[11px] text-foreground"
                    >
                      {JSON.stringify(entry.rawPayload, null, 2)}
                    </pre>
                  </details>
                </article>
              );
            })}
          </section>
        )}
      </div>
    </AppShell>
  );
}

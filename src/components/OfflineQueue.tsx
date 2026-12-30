import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, RefreshCw, Trash2, Clock } from "lucide-react";
import {
  getRpcQueue,
  removeRpc,
  RPC_QUEUE_CHANGED,
  rpcBackoffDelayMs,
  rpcShouldAutoRetry,
  type QueuedRpc,
} from "@/lib/offline/rpc-queue";
import { toast } from "sonner";
import { useAuth } from "@/lib/use-auth";
import { errorMessage } from "@/lib/utils";
import { syncQueuedRpc } from "@/lib/offline/rpc-sync";
import { describeRpcOperation } from "@/lib/offline/sync-center";

export function OfflineQueue() {
  const { session, canPage } = useAuth();
  const [queue, setQueue] = useState<QueuedRpc[]>([]);
  const [loading, setLoading] = useState(true);
  const [readError, setReadError] = useState("");
  const canOpenSyncCenter = typeof canPage === "function" && canPage("settings");

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const items = await getRpcQueue();
        if (active) {
          setQueue(items);
          setReadError("");
        }
      } catch (error) {
        if (active)
          setReadError(
            error instanceof Error ? error.message : "تعذّرت قراءة عمليات المزامنة المحلية",
          );
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    const interval = setInterval(load, 10000);
    window.addEventListener(RPC_QUEUE_CHANGED, load);
    window.addEventListener("online", load);
    window.addEventListener("offline", load);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener(RPC_QUEUE_CHANGED, load);
      window.removeEventListener("online", load);
      window.removeEventListener("offline", load);
    };
  }, []);

  const refreshQueue = async () => {
    try {
      const items = await getRpcQueue();
      setQueue(items);
      setReadError("");
    } catch (error) {
      setReadError(error instanceof Error ? error.message : "تعذّرت قراءة عمليات المزامنة المحلية");
    }
  };

  const retry = async (item: QueuedRpc) => {
    if (!session?.user.id) return;
    if (!navigator.onLine) {
      toast.error("اتصل بالإنترنت لإعادة المزامنة");
      return;
    }
    if (item.conflict) {
      toast.error("راجع تعارض العملية قبل إعادة مزامنتها");
      return;
    }
    try {
      const result = await syncQueuedRpc(
        item.stockConflict ? { forceIds: [item.id] } : { onlyIds: [item.id] },
      );
      if (result.errors.length) toast.error(result.errors[0]);
      else if (result.synced) toast.success("تمت مزامنة العملية");
      else toast.info("لم يُؤكَّد تنفيذ العملية؛ راجع العمليات السابقة وحالتها في المزامنة");
      await refreshQueue();
    } catch (error) {
      toast.error(`فشل إعادة الجدولة: ${errorMessage(error)}`);
    }
  };

  const remove = async (id: string) => {
    if (!session?.user.id) return;
    try {
      await removeRpc(id, session.user.id);
      toast.success("تم حذف العملية من الطابور");
      await refreshQueue();
    } catch (error) {
      setReadError(error instanceof Error ? error.message : "تعذّرت قراءة عمليات المزامنة المحلية");
    }
  };

  if (loading) return <></>;
  if (readError)
    return (
      <div
        role="alert"
        className="mb-4 rounded-lg border border-destructive bg-card p-4 text-sm text-destructive"
      >
        {readError}
      </div>
    );
  const visibleQueue = session?.user.id
    ? queue.filter((item) => !item.ownerId || item.ownerId === session.user.id)
    : [];
  if (visibleQueue.length === 0) return <></>;

  return (
    <div className="w-full mb-4">
      <div className="bg-warning-soft border border-border rounded-lg p-4 animate-in fade-in slide-in-from-right-2 duration-300">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Clock className="size-4 text-warning-foreground" />
            <span className="font-semibold text-sm">عمليات معلّقة</span>
          </div>
          <Badge variant="destructive" className="text-xs">
            {visibleQueue.length}
          </Badge>
        </div>
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {visibleQueue.map((item) => {
            const canRetry = rpcShouldAutoRetry(item.attempts ?? 0);
            const backoff = rpcBackoffDelayMs(item.attempts ?? 0);
            return (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 p-2 rounded border bg-card text-xs"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <AlertTriangle className="size-3 shrink-0 text-warning-foreground" />
                    <span className="font-semibold truncate">
                      {describeRpcOperation(item.name).title}
                    </span>
                    <span dir="ltr" className="font-mono text-[10px] text-muted-foreground">
                      {item.name}
                    </span>
                  </div>
                  <div className="text-[10px] text-muted-foreground truncate">
                    محاولات: {item.attempts ?? 0} ·
                    {canRetry
                      ? `إعادة المحاولة خلال ${Math.round(backoff / 1000)}s`
                      : "وصل الحد الأقصى"}
                  </div>
                  {item.conflict && (
                    <div className="text-[10px] text-destructive font-medium mt-0.5">
                      تحذير: تعارض مع البيانات على الخادم
                    </div>
                  )}
                </div>
                <div className="flex gap-1">
                  {item.status !== "manual" && !item.conflict && (
                    <Button
                      size="icon"
                      variant="outline"
                      onClick={() => retry(item)}
                      className="h-7 w-7 p-0"
                      title="إعادة المحاولة"
                    >
                      <RefreshCw className="size-3.5" />
                    </Button>
                  )}
                  <Button
                    size="icon"
                    variant="destructive"
                    onClick={() => remove(item.id)}
                    className="h-7 w-7 p-0"
                    title="حذف العملية"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-2 border-t pt-2">
          <Button size="sm" variant="outline" onClick={refreshQueue} className="flex-1">
            تحديث الطابور
          </Button>
          {canOpenSyncCenter && (
            <Button asChild size="sm" variant="default" className="flex-1">
              <a href="/settings/sync-center">فتح مركز المزامنة</a>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

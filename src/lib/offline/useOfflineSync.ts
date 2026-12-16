import { useCallback, useEffect, useRef, useState } from "react";
import { syncPending } from "./sync";
import { getQueue } from "./store";
import {
  getRpcQueue,
  rpcBackoffDelayMs,
  rpcShouldAutoRetry,
  RPC_QUEUE_CHANGED,
  RpcQueueReadError,
  type QueuedRpc,
} from "./rpc-queue";
import { syncQueuedRpc } from "./rpc-sync";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

// The banner remounts when navigating; keep retry timing across pages in this tab.
const lastAttemptedAt = new Map<string, number>();

export function useOfflineSync() {
  const [online, setOnline] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncError, setSyncError] = useState("");
  const [storageError, setStorageError] = useState("");
  const [sales, setSales] = useState<QueuedRpc[]>([]);
  const [conflicts, setConflicts] = useState<QueuedRpc[]>([]);
  const [manuals, setManuals] = useState<QueuedRpc[]>([]);
  // منع تكرار تنبيهات العمليات الفاشلة: مفتاح = رقم العملية (rpc:<id>) أو رسالة الطابور الرئيسي (main:<msg>)
  const toastedFailures = useRef(new Set<string>());

  const update = useCallback(async () => {
    setOnline(navigator.onLine);
    let queue: QueuedRpc[] = [];
    let legacyCount = 0;
    try {
      queue = await getRpcQueue();
      legacyCount = getQueue().length;
    } catch (error) {
      // A corrupted local queue must never break the app shell.
      console.error("offline queue unreadable", error);
      setStorageError(
        error instanceof Error ? error.message : "تعذّرت قراءة عمليات المزامنة المحلية",
      );
      return;
    }
    setStorageError("");
    const invoices = new Map<string, QueuedRpc>();
    for (const item of queue) {
      if (
        !["save_sale_draft_offline", "post_sale_offline", "post_sale_with_payments"].includes(
          item.name,
        )
      )
        continue;
      const key = `${item.ownerId}:${item.args["_id"] ?? item.id}`;
      if (!invoices.has(key) || item.name === "save_sale_draft_offline") invoices.set(key, item);
    }
    setSales([...invoices.values()]);
    if (!queue.length && !legacyCount) setSyncError("");
    setPendingCount(legacyCount + queue.length);
    setConflicts(queue.filter((item) => item.conflict));
    setManuals(queue.filter((item) => item.status === "manual"));
  }, []);

  function showErrorOnce(key: string, message: string) {
    if (toastedFailures.current.has(key)) return;
    toastedFailures.current.add(key);
    toast.error(message);
  }

  function clearFailures(remainingIds: string[]) {
    const ids = new Set(remainingIds);
    for (const key of [...toastedFailures.current]) {
      if (key.startsWith("rpc:") && !ids.has(key.slice("rpc:".length)))
        toastedFailures.current.delete(key);
    }
  }

  useEffect(() => {
    void update();
    const reportError = (error: unknown) => {
      const message = error instanceof Error ? error.message : "تعذّرت المزامنة";
      if (error instanceof RpcQueueReadError) setStorageError(message);
      else setSyncError(message);
    };
    const handleOnline = () =>
      void (async () => {
        await update();
        const { data: authData } = await supabase.auth.getSession();
        if (!authData.session) return;
        const res = await syncPending();
        const rpcRes = await syncQueuedRpc();
        if ("errors" in res && res.errors.length > 0) {
          showErrorOnce(
            `main:${res.errors[0]}`,
            `تمت مزامنة ${res.synced} من البيانات المعلقة؛ بقي ${res.remaining}. ${res.errors[0]}`,
          );
        }
        rpcRes.failedIds.forEach((id, index) =>
          showErrorOnce(`rpc:${id}`, `تعذرت مزامنة بعض العمليات: ${rpcRes.errors[index]}`),
        );
        clearFailures((await getRpcQueue()).map((item) => item.id));
        setSyncError(rpcRes.errors[0] ?? ("errors" in res ? (res.errors[0] ?? "") : ""));
        setPendingCount(getQueue().length + rpcRes.remaining);
        await update();
      })().catch(reportError);
    window.addEventListener("offline", update);
    window.addEventListener(RPC_QUEUE_CHANGED, update);
    window.addEventListener("online", handleOnline);
    // شيك كل 10 ثواني لو فيه بيانات معلقة — مع تراجع تدريجي للعمليات المتأخرة
    const t = setInterval(
      () =>
        void (async () => {
          if (!navigator.onLine) return;
          const { data: authData } = await supabase.auth.getSession();
          if (!authData.session) return;
          const queue = getQueue();
          const rpcQueue = await getRpcQueue();
          if (queue.length === 0 && rpcQueue.length === 0) return;
          const now = Date.now();
          // توقف المحاولة التلقائية بعد الحد الأقصى من الفشل، وانتظر backoff تدريجي بناءً على attempts
          const dueRpc = rpcQueue.filter((item) => {
            if (
              item.stockConflict ||
              item.status === "manual" ||
              item.conflict ||
              !rpcShouldAutoRetry(item.attempts)
            )
              return false;
            const last = lastAttemptedAt.get(item.id) ?? item.createdAt;
            return now - last >= rpcBackoffDelayMs(item.attempts);
          });
          if (dueRpc.length) for (const item of rpcQueue) lastAttemptedAt.set(item.id, now);
          const rpcRes =
            dueRpc.length > 0
              ? await syncQueuedRpc()
              : {
                  synced: 0,
                  remaining: rpcQueue.length,
                  errors: [] as string[],
                  failedIds: [] as string[],
                };
          rpcRes.failedIds.forEach((id, index) =>
            showErrorOnce(`rpc:${id}`, `تعذرت مزامنة بعض العمليات: ${rpcRes.errors[index]}`),
          );
          const remainingIds = (await getRpcQueue()).map((item) => item.id);
          const remaining = new Set(remainingIds);
          for (const id of lastAttemptedAt.keys()) {
            if (!remaining.has(id)) lastAttemptedAt.delete(id);
          }
          clearFailures(remainingIds);
          if (queue.length > 0) {
            const res = await syncPending();
            if ("errors" in res && res.errors.length > 0) {
              showErrorOnce(
                `main:${res.errors[0]}`,
                `تعذرت مزامنة بعض البيانات المعلقة: ${res.errors[0]}`,
              );
              setSyncError(res.errors[0] ?? "");
            }
          }
          if (rpcRes.errors.length > 0) setSyncError(rpcRes.errors[0] ?? "");
          setPendingCount(getQueue().length + rpcRes.remaining);
          await update();
        })().catch(reportError),
      10000,
    );
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", update);
      window.removeEventListener(RPC_QUEUE_CHANGED, update);
      clearInterval(t);
    };
  }, [update]);

  return { sales, online, pendingCount, syncError, storageError, conflicts, manuals, update };
}

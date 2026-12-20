import type { Json } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import { getPrivateSnapshot, savePrivateSnapshot } from "./inventory-cache";
import { errorMessage } from "../utils";

const DB_NAME = "smart-inventory-outbox";
const STORE_NAME = "rpc_operations";
const FALLBACK_KEY = "offline_rpc_queue_v1";

export type ConflictInfo = {
  server: Record<string, unknown>;
  local: Record<string, unknown>;
  serverUpdatedAt: string | null;
};

export type QueuedRpc = {
  id: string;
  name:
    | "save_payment_plan"
    | "save_sale_draft_offline"
    | "save_purchase_order_draft_offline"
    | "post_sale_offline"
    | "post_sale_with_payments"
    | "post_return_offline"
    | "post_purchase_offline"
    | "set_stock_offline"
    | "set_stock_batch_offline"
    | "transfer_shelf_stock_offline"
    | "close_daily_cash_offline"
    | "save_voucher_draft_offline"
    | "post_voucher_offline"
    | "save_customer_offline"
    | "save_supplier_offline"
    | "save_product_supplier_offline"
    | "save_product_offline"
    | "save_product_units_offline"
    | "save_product_opening_balances_offline"
    | "save_product_suppliers_offline"
    | "save_catalog_setting_offline"
    | "upload_product_image_offline"
    | "record_general_expense_offline"
    | "save_supplier_return_offline";
  args: Record<string, Json>;
  createdAt: number;
  attempts: number;
  lastAttemptedAt?: number;
  ownerId?: string;
  after?: string;
  conflict?: ConflictInfo;
  stockConflict?: boolean;
  status?: "manual";
};

export const RPC_MAX_ATTEMPTS = 6;
export const RPC_BACKOFF_BASE_MS = 4000;
export const RPC_BACKOFF_MAX_MS = 5 * 60 * 1000;

const RPC_PERMISSIONS_KEY = "offline-rpc-permissions";
export const RPC_QUEUE_CHANGED = "offline-rpc-queue-changed";

export class RpcQueueReadError extends Error {
  constructor(cause?: unknown) {
    super(
      "تعذّرت قراءة عمليات المزامنة المحلية؛ احتفظ ببيانات المتصفح واطلب المساعدة قبل إعادة المحاولة",
      { cause },
    );
    this.name = "RpcQueueReadError";
  }
}

export async function getAllowedRpcNames(signal?: AbortSignal): Promise<Set<string>> {
  const query = supabase
    .from("offline_rpc_allowlist" as never)
    .select("rpc_name")
    .eq("allowed", true);
  const { data, error } = await (signal ? query.abortSignal(signal) : query);
  if (error || !data) throw new Error("تعذّر التحقق من العمليات المسموح بها دون اتصال");
  return new Set(data.map((row) => String((row as Record<string, unknown>)["rpc_name"])));
}

export async function prepareRpcPermissions(userId: string, signal: AbortSignal) {
  try {
    const allowed = await getAllowedRpcNames(signal);
    if (!signal.aborted) await savePrivateSnapshot(userId, RPC_PERMISSIONS_KEY, [...allowed]);
  } catch {
    // Leave the last verified list available during a temporary connection failure.
  }
}

/** تراجع تدريجي: 4، 8، 16… ثوانٍ (محدود بالمحاولات القصوى). */
export function rpcBackoffDelayMs(attempts: number): number {
  const exponent = Math.max(0, Math.min(attempts, 5));
  return Math.min(RPC_BACKOFF_BASE_MS * 2 ** exponent, RPC_BACKOFF_MAX_MS);
}

/** هل تستمر المحاولة التلقائية لهذه العملية أم توقف بعد الحد الأقصى من الفشل؟ */
export function rpcShouldAutoRetry(attempts: number): boolean {
  return attempts < RPC_MAX_ATTEMPTS;
}

export function isTransientNetworkError(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  const message = errorMessage(error);
  return /network|fetch|offline|failed to fetch|connection|internet|timeout/i.test(message);
}

let fallbackMutex: Promise<void> = Promise.resolve();

async function withFallbackMutex<T>(fn: () => T): Promise<T> {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  const prev = fallbackMutex;
  fallbackMutex = prev.then(() => wait).catch(() => wait);
  try {
    await prev;
    return fn();
  } finally {
    release();
  }
}

function parseQueue(value: unknown): QueuedRpc[] {
  if (
    !Array.isArray(value) ||
    !value.every(
      (item: unknown) =>
        item !== null &&
        typeof item === "object" &&
        typeof (item as QueuedRpc).id === "string" &&
        Boolean((item as QueuedRpc).id) &&
        typeof (item as QueuedRpc).name === "string" &&
        (item as QueuedRpc).args !== null &&
        typeof (item as QueuedRpc).args === "object" &&
        !Array.isArray((item as QueuedRpc).args),
    )
  )
    throw new RpcQueueReadError();
  return value as QueuedRpc[];
}

function fallbackRead(): QueuedRpc[] {
  let raw: string | null;
  try {
    if (typeof localStorage === "undefined") {
      if (typeof window === "undefined") return [];
      throw new RpcQueueReadError();
    }
    raw = localStorage.getItem(FALLBACK_KEY);
  } catch (error) {
    throw error instanceof RpcQueueReadError ? error : new RpcQueueReadError(error);
  }
  if (raw === null) return [];
  try {
    return parseQueue(JSON.parse(raw) as unknown);
  } catch (error) {
    throw error instanceof RpcQueueReadError ? error : new RpcQueueReadError(error);
  }
}

function fallbackWrite(items: QueuedRpc[]) {
  try {
    if (typeof localStorage !== "undefined")
      localStorage.setItem(FALLBACK_KEY, JSON.stringify(items));
    else throw new Error("لا يتوفر تخزين محلي آمن لهذا الجهاز");
  } catch (error) {
    throw error instanceof Error ? error : new Error("تعذر حفظ العملية محليًا");
  }
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME, { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((): null => null);
}

async function persistRpcItems(items: QueuedRpc[]): Promise<void> {
  const db = await openDb();
  const putFallback = () =>
    withFallbackMutex(() => {
      const queue = new Map(fallbackRead().map((entry) => [entry.id, entry]));
      for (const item of items) queue.set(item.id, item);
      fallbackWrite([...queue.values()]);
    });
  if (!db) return putFallback();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      const store = tx.objectStore(STORE_NAME);
      try {
        for (const item of items) store.put(item);
      } catch {
        tx.abort();
      }
    }).catch(putFallback);
  } finally {
    db.close();
  }
}

function persistRpcItem(item: QueuedRpc) {
  return persistRpcItems([item]);
}

type NewRpc = Omit<QueuedRpc, "createdAt" | "attempts" | "lastAttemptedAt" | "ownerId">;

function stableJson(value: Json): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  return `{${Object.keys(value)
    .sort()
    .filter((key) => value[key] !== undefined)
    .map((key) => `${JSON.stringify(key)}:${stableJson(value[key]!)}`)
    .join(",")}}`;
}

/** Store dependent operations together, in order, or leave the queue unchanged. */
export async function enqueueRpcs(operations: NewRpc[], expectedOwnerId?: string): Promise<void> {
  const existing = await getRpcQueue();
  const byId = new Map<string, Pick<NewRpc, "id" | "name" | "args" | "after">>(
    existing.map((item) => [item.id, item]),
  );
  const pending: NewRpc[] = [];
  for (const operation of operations) {
    const previous = byId.get(operation.id);
    if (previous) {
      if (
        previous.name !== operation.name ||
        previous.after !== operation.after ||
        stableJson(previous.args) !== stableJson(operation.args)
      )
        throw new Error("توجد عملية معلّقة بالمعرّف نفسه وبيانات مختلفة؛ راجع المزامنة أولًا");
    } else {
      pending.push(operation);
      byId.set(operation.id, operation);
    }
  }
  if (!pending.length && !expectedOwnerId) return;
  const { data: authData } = await supabase.auth.getSession();
  if (!authData.session) throw new Error("سجّل الدخول أولًا ليتم ربط العملية بحسابك وحفظها بأمان");
  const ownerId = authData.session.user.id;
  if (expectedOwnerId && ownerId !== expectedOwnerId)
    throw new Error("تغيّر حساب المستخدم؛ لم تُحفظ العملية للمزامنة");
  if (
    expectedOwnerId &&
    operations.some(({ id }) =>
      existing.some((item) => item.id === id && item.ownerId !== expectedOwnerId),
    )
  )
    throw new Error("العملية محفوظة بحساب مستخدم آخر");
  if (!pending.length) return;
  let allowed: Set<string> | undefined;
  if (typeof navigator === "undefined" || navigator.onLine) {
    try {
      allowed = await getAllowedRpcNames();
      await savePrivateSnapshot(ownerId, RPC_PERMISSIONS_KEY, [...allowed]);
    } catch {
      // The browser can report online even when the server is unreachable.
    }
  }
  if (!allowed) {
    const cached = await getPrivateSnapshot<string[]>(ownerId, RPC_PERMISSIONS_KEY);
    if (!cached) throw new Error("اتصل بالإنترنت مرة للتحقق من صلاحيات العمليات دون اتصال");
    allowed = new Set(cached);
  }
  if (pending.some(({ name }) => !allowed.has(name))) {
    throw new Error("هذه العملية غير مسموح بها دون اتصال لهذا الحساب");
  }
  const createdAt = Math.max(Date.now(), (existing.at(-1)?.createdAt ?? 0) + 1);
  await persistRpcItems(
    pending.map((operation, index) => ({
      ...operation,
      createdAt: createdAt + index,
      attempts: 0,
      ownerId,
    })),
  );
  if (typeof window !== "undefined") window.dispatchEvent(new Event(RPC_QUEUE_CHANGED));
}

export function enqueueRpc(operation: NewRpc, expectedOwnerId?: string): Promise<void> {
  return enqueueRpcs([operation], expectedOwnerId);
}

export async function sendOrQueueRpc(
  operation: NewRpc,
  send: () => PromiseLike<{ error: { message: string } | null }>,
): Promise<"sent" | "queued"> {
  if (navigator.onLine) {
    let error: { message: string } | null;
    try {
      ({ error } = await send());
    } catch (cause) {
      if (!isTransientNetworkError(cause)) throw cause;
      error = { message: "network unavailable" };
    }
    if (!error) return "sent";
    if (!isTransientNetworkError(error.message)) throw new Error(error.message);
  }
  await enqueueRpc(operation);
  return "queued";
}

export async function getRpcQueue(): Promise<QueuedRpc[]> {
  const fallback = fallbackRead();
  const db = await openDb();
  if (!db) return fallback;
  try {
    const stored = await new Promise<unknown>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    // The fallback may have changed while IndexedDB was being read.
    const merged = new Map(
      [...fallbackRead(), ...parseQueue(stored)].map((item) => [item.id, item]),
    );
    return [...merged.values()].sort((a, b) => a.createdAt - b.createdAt);
  } catch (error) {
    throw error instanceof RpcQueueReadError ? error : new RpcQueueReadError(error);
  } finally {
    db.close();
  }
}

async function assertQueueOwner(item: QueuedRpc | undefined, expectedOwnerId?: string) {
  if (!expectedOwnerId) return;
  const { data: authData } = await supabase.auth.getSession();
  if (authData.session?.user.id !== expectedOwnerId)
    throw new Error("تغيّر حساب المستخدم؛ لم تُعدّل العملية المعلّقة");
  if (item?.ownerId && item.ownerId !== expectedOwnerId)
    throw new Error("العملية محفوظة بحساب مستخدم آخر");
}

export async function removeRpc(id: string, expectedOwnerId?: string): Promise<void> {
  if (expectedOwnerId) {
    const item = (await getRpcQueue()).find((entry) => entry.id === id);
    await assertQueueOwner(item, expectedOwnerId);
  }
  // Do not delete an IndexedDB entry if the fallback store cannot be inspected.
  fallbackRead();
  const db = await openDb();
  if (!db) {
    await withFallbackMutex(() => {
      fallbackWrite(fallbackRead().filter((item) => item.id !== id));
    });
    return;
  }
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
      tx.objectStore(STORE_NAME).delete(id);
    });
    await withFallbackMutex(() => {
      fallbackWrite(fallbackRead().filter((item) => item.id !== id));
    });
  } finally {
    db.close();
  }
}

/** زيادة عداد المحاولات لعملية فاشلة (يُستخدم لسياسة التراجع التدريجي). */
export async function recordRpcFailure(id: string): Promise<void> {
  const item = (await getRpcQueue()).find((entry) => entry.id === id);
  if (!item) return;
  const lastAttemptedAt = Date.now();
  const attempts = item.attempts + 1;
  await persistRpcItem({ ...item, attempts, lastAttemptedAt });
  try {
    const { data: current } = await supabase
      .from("offline_rpc_failures")
      .select("attempts")
      .eq("operation_id", id)
      .maybeSingle();
    await supabase.from("offline_rpc_failures").upsert(
      {
        operation_id: id,
        attempts: Math.max(attempts, (current?.attempts ?? 0) + 1),
        last_attempted_at: new Date(lastAttemptedAt).toISOString(),
      },
      { onConflict: "operation_id" },
    );
  } catch {
    // Remote tracking may be unavailable; the local retry schedule is already saved.
  }
}

/** حفظ حالة تعارض: السجل على الخادم أحدث من التعديل المحلي — توقف عن الاستبدال الصامت واحتفظ بالعملية في الطابور. */
export async function setRpcConflict(id: string, conflict: ConflictInfo): Promise<void> {
  const queue = await getRpcQueue();
  const item = queue.find((entry) => entry.id === id);
  if (!item) return;
  await persistRpcItem({ ...item, conflict });
}

/** احذف حالة التعارض (مثلاً عند "اعتماد تعديدي" وإعادة التطبيق). */
export async function clearRpcConflict(id: string, expectedOwnerId?: string): Promise<void> {
  const queue = await getRpcQueue();
  const item = queue.find((entry) => entry.id === id);
  await assertQueueOwner(item, expectedOwnerId);
  if (!item || !item.conflict) return;
  const { conflict, ...rest } = item;
  await persistRpcItem(rest);
}

/** حفظ حالة "تعديد يدوي" — ترك العملية محفوظة للمراجعة اليدوية (المحلي يتحمّل قرار تغيير البيانات). */
export async function markRpcManual(id: string, expectedOwnerId?: string): Promise<void> {
  const queue = await getRpcQueue();
  const item = queue.find((entry) => entry.id === id);
  await assertQueueOwner(item, expectedOwnerId);
  if (!item) return;
  const { conflict, ...rest } = item;
  await persistRpcItem({ ...rest, status: "manual" });
}

export async function pauseStockConflict(id: string) {
  const item = (await getRpcQueue()).find((entry) => entry.id === id);
  if (item) await persistRpcItem({ ...item, stockConflict: true });
}

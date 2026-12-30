import { findVisibleProduct } from "@/lib/visible-products";
import type { Database } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import { errorMessage } from "../utils";
import {
  getAllowedRpcNames,
  getRpcQueue,
  pauseStockConflict,
  recordRpcFailure,
  removeRpc,
  rpcBackoffDelayMs,
  rpcShouldAutoRetry,
  setRpcConflict,
  type ConflictInfo,
  type QueuedRpc,
} from "./rpc-queue";
import { uploadProductImage } from "./product-image";
import { describeRpcOperation, recordSyncHistory } from "./sync-center";

type TableName = keyof Database["public"]["Tables"];

/**
 * Constrói la info del conflicto: el valor local (en la operación) vs el valor del servidor.
 * Devuelve null si el registro no existe o el servidor no es más reciente que la modificación local.
 */
function buildConflictInfo(item: QueuedRpc, server: Record<string, unknown>): ConflictInfo | null {
  const localRaw = item.args["_product"] ?? item.args["_record"];
  const local = (typeof localRaw === "object" && localRaw !== null ? localRaw : {}) as Record<
    string,
    unknown
  >;
  const localBaseMs = (() => {
    const value = local["updated_at"];
    if (typeof value === "string" && value) {
      const parsed = Date.parse(value);
      if (!Number.isNaN(parsed)) return parsed;
    }
    return item.createdAt;
  })();
  const serverUpdatedAt = typeof server["updated_at"] === "string" ? server["updated_at"] : null;
  const serverMs = serverUpdatedAt ? Date.parse(serverUpdatedAt) : Number.NaN;
  if (!Number.isFinite(serverMs) || serverMs <= localBaseMs) return null;
  return { server, local, serverUpdatedAt };
}

type FetchedRow = {
  eq: (
    column: string,
    value: unknown,
  ) => {
    maybeSingle: () => Promise<{
      data: Record<string, unknown> | null;
      error: { message: string } | null;
    }>;
  };
};

async function detectProductConflict(item: QueuedRpc): Promise<ConflictInfo | null> {
  const id = item.args["_id"];
  if (typeof id !== "string") return null;
  const data = await findVisibleProduct(id);
  if (!data) return null;
  return buildConflictInfo(item, data);
}

/** Configuraciones (categories/warehouses/units/custom_fields): verifica `updated_at` antes de `save_catalog_setting_offline`. */
async function fetchCatalogSetting(
  table: string,
  id: string,
): Promise<Record<string, unknown> | null> {
  const query = supabase
    .from(table as TableName)
    .select("id, updated_at, name") as unknown as FetchedRow;
  const { data, error } = await query.eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

async function detectCatalogSettingConflict(item: QueuedRpc): Promise<ConflictInfo | null> {
  const table = item.args["_table"];
  const id = item.args["_id"];
  if (typeof table !== "string" || typeof id !== "string") return null;
  const data = await fetchCatalogSetting(table, id);
  if (!data) return null;
  return buildConflictInfo(item, data);
}

type SyncResult = {
  synced: number;
  remaining: number;
  errors: string[];
  failedIds: string[];
};

let currentSync: Promise<SyncResult> | undefined;

type SyncOptions = { forceIds?: string[]; onlyIds?: string[]; automatic?: boolean };

export async function syncQueuedRpc(options?: SyncOptions): Promise<SyncResult> {
  // Online events, the timer and route remounts may all request the same replay.
  if (currentSync) {
    if (!options?.forceIds?.length && !options?.onlyIds?.length) return currentSync;
    await currentSync.catch(() => undefined);
    return syncQueuedRpc(options);
  }
  currentSync = runQueuedRpc(options).finally(() => {
    currentSync = undefined;
  });
  return currentSync;
}

async function runQueuedRpc(options?: SyncOptions): Promise<SyncResult> {
  const queue = await getRpcQueue();
  if (!queue.length) return { synced: 0, remaining: 0, errors: [], failedIds: [] };
  const { data: authData } = await supabase.auth.getSession();
  if (!authData.session) {
    return {
      synced: 0,
      remaining: queue.length,
      errors: ["سجّل الدخول بالحساب نفسه لمزامنة العمليات المحفوظة"],
      failedIds: [],
    };
  }
  const ownerId = authData.session.user.id;
  const now = Date.now();
  const candidates = options?.automatic
    ? queue.filter(
        (item) =>
          (!item.ownerId || item.ownerId === ownerId) &&
          !item.stockConflict &&
          !item.conflict &&
          item.status !== "manual" &&
          rpcShouldAutoRetry(item.attempts) &&
          (item.attempts === 0 ||
            now - (item.lastAttemptedAt ?? item.createdAt) >= rpcBackoffDelayMs(item.attempts)),
      )
    : queue;
  if (!candidates.length) return { synced: 0, remaining: queue.length, errors: [], failedIds: [] };
  let allowedRpcNames: Set<string>;
  try {
    allowedRpcNames = await getAllowedRpcNames();
  } catch {
    return {
      synced: 0,
      remaining: queue.length,
      errors: ["تعذّر التحقق من الصلاحيات؛ بقيت العمليات محفوظة للمزامنة"],
      failedIds: [],
    };
  }
  let synced = 0;
  const errors: string[] = [];
  const failedIds: string[] = [];
  const force = new Set(options?.forceIds ?? []);
  const selected = new Set([...(options?.onlyIds ?? []), ...(options?.forceIds ?? [])]);
  const pending = new Set(queue.map((item) => item.id));
  const fail = async (id: string, message: string, item?: QueuedRpc) => {
    errors.push(message);
    failedIds.push(id);
    await recordRpcFailure(id);
    if (item) {
      const meta = describeRpcOperation(item.name);
      recordSyncHistory(ownerId, {
        operationId: item.id,
        title: meta.title,
        categoryLabel: meta.categoryLabel,
        summary: item.name,
        outcome: "failed",
        detail: message,
      });
    }
  };
  for (const item of candidates) {
    if (selected.size && !selected.has(item.id)) continue;
    if ((item.stockConflict || item.conflict) && !force.has(item.id)) continue;
    if (item.status === "manual") continue;
    if (item.after && pending.has(item.after)) continue;
    if (item.ownerId && item.ownerId !== authData.session.user.id) {
      errors.push("هناك عمليات محفوظة بحساب مستخدم آخر؛ افتح الحساب الذي أنشأها لمزامنتها");
      continue;
    }
    try {
      if (!allowedRpcNames.has(item.name)) {
        await fail(item.id, `هذه العملية غير مسموح بها دون اتصال: ${item.name}`);
        continue;
      }
      if (item.name === "upload_product_image_offline") {
        const productId = item.args["_product_id"];
        const operationId = item.args["_operation_id"];
        const dataUrl = item.args["_data_url"];
        if (
          typeof productId !== "string" ||
          typeof operationId !== "string" ||
          typeof dataUrl !== "string"
        ) {
          await fail(item.id, "بيانات صورة الصنف المحفوظة غير صالحة");
          continue;
        }
        const imageUrl = await uploadProductImage(
          authData.session.user.id,
          productId,
          operationId,
          dataUrl,
        );
        const { error } = await supabase
          .from("products")
          .update({ image_url: imageUrl })
          .eq("id", productId);
        if (error) {
          await fail(item.id, `رفع صورة الصنف: ${error.message}`, item);
          continue;
        }
        await removeRpc(item.id);
        pending.delete(item.id);
        synced++;
        const imgMeta = describeRpcOperation(item.name);
        recordSyncHistory(ownerId, {
          operationId: item.id,
          title: imgMeta.title,
          categoryLabel: imgMeta.categoryLabel,
          summary: String(productId).slice(0, 8),
          outcome: "synced",
        });
        continue;
      }
      // عند التحديثات على المنتجات/الأسعار والإعدادات: أوقف عندما يكون الخادم أحدث من التعديل المحلي
      if (
        !force.has(item.id) &&
        (item.name === "save_product_offline" || item.name === "save_catalog_setting_offline")
      ) {
        const conflict =
          item.name === "save_product_offline"
            ? await detectProductConflict(item)
            : await detectCatalogSettingConflict(item);
        if (conflict) {
          await setRpcConflict(item.id, conflict);
          continue;
        }
      }
      const client = supabase as unknown as {
        rpc: (
          name: string,
          args: Record<string, unknown>,
        ) => Promise<{ error: { message: string } | null }>;
      };
      const { error } = await client.rpc(item.name, item.args);
      if (error) {
        if (
          (item.name === "post_sale_offline" || item.name === "post_sale_with_payments") &&
          /الرصيد غير كاف|المخزون غير كاف|insufficient stock/i.test(error.message)
        ) {
          await pauseStockConflict(item.id);
          errors.push("الرصيد غير كافٍ؛ راجع مخزون الفاتورة ثم أعد المزامنة");
          failedIds.push(item.id);
          continue;
        }
        await fail(item.id, `${item.name}: ${error.message}`, item);
        continue;
      }
      await removeRpc(item.id);
      pending.delete(item.id);
      synced++;
      const opMeta = describeRpcOperation(item.name);
      recordSyncHistory(ownerId, {
        operationId: item.id,
        title: opMeta.title,
        categoryLabel: opMeta.categoryLabel,
        summary: String(item.args["_id"] ?? item.id).slice(0, 8),
        outcome: force.has(item.id) ? "resolved_local" : "synced",
      });
    } catch (error) {
      await fail(item.id, `${item.name}: ${errorMessage(error)}`, item);
    }
  }
  return { synced, remaining: (await getRpcQueue()).length, errors, failedIds };
}

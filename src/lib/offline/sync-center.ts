import type { ConflictInfo, QueuedRpc } from "./rpc-queue";
import type { PendingItem } from "./store";

export type SyncCategory = "sales" | "purchases" | "inventory" | "finance" | "catalog" | "settings";

export type SyncEntryStatus =
  "conflict" | "stock_conflict" | "manual" | "max_attempts" | "retrying" | "ready";

export type SyncQueueEntry = {
  id: string;
  kind: "rpc" | "table";
  rawName: string;
  title: string;
  category: SyncCategory;
  categoryLabel: string;
  summary: string;
  reference: string | null;
  createdAt: number;
  attempts: number;
  lastAttemptedAt?: number | undefined;
  after?: string | undefined;
  status: SyncEntryStatus;
  statusLabel: string;
  conflict?: ConflictInfo | undefined;
  stockConflict?: boolean | undefined;
  isManual?: boolean | undefined;
  ownerId?: string | undefined;
  rawPayload: Record<string, unknown>;
};

export type SyncQueueStats = {
  total: number;
  ready: number;
  retrying: number;
  conflicts: number;
  stockConflicts: number;
  manual: number;
  maxAttempts: number;
  attentionNeeded: number;
};

export type ConflictDiffRow = {
  field: string;
  label: string;
  localValue: string;
  serverValue: string;
  changed: boolean;
};

export type SyncHistoryOutcome =
  "synced" | "resolved_local" | "resolved_server" | "manual" | "removed" | "failed";

export type SyncHistoryEntry = {
  id: string;
  operationId: string;
  title: string;
  categoryLabel: string;
  summary: string;
  outcome: SyncHistoryOutcome;
  outcomeLabel: string;
  timestamp: number;
  detail?: string | undefined;
};

export const SYNC_HISTORY_UPDATED = "erp:sync-history-updated";
const SYNC_HISTORY_STORAGE_PREFIX = "erp.offline-sync-history.v1.";
const MAX_HISTORY_ENTRIES = 50;
const RPC_AUTO_RETRY_LIMIT = 6;

const CATEGORY_LABELS: Record<SyncCategory, string> = {
  sales: "المبيعات والعملاء",
  purchases: "المشتريات والموردون",
  inventory: "المخزون والجرد",
  finance: "الصندوق والمالية",
  catalog: "الأصناف والأسعار",
  settings: "الإعدادات",
};

const RPC_METADATA: Record<QueuedRpc["name"], { title: string; category: SyncCategory }> = {
  save_payment_plan: { title: "حفظ خطة سداد", category: "finance" },
  save_sale_draft_offline: { title: "حفظ مسودة فاتورة بيع", category: "sales" },
  save_purchase_order_draft_offline: { title: "حفظ مسودة أمر شراء", category: "purchases" },
  post_sale_offline: { title: "ترحيل فاتورة بيع", category: "sales" },
  post_sale_with_payments: { title: "ترحيل فاتورة بيع مع الدفعات", category: "sales" },
  post_return_offline: { title: "ترحيل مرتجع مبيعات", category: "sales" },
  post_purchase_offline: { title: "ترحيل فاتورة مشتريات", category: "purchases" },
  set_stock_offline: { title: "تعديل رصيد صنف", category: "inventory" },
  set_stock_batch_offline: { title: "اعتماد جرد دفعة أصناف", category: "inventory" },
  transfer_shelf_stock_offline: { title: "تحويل مخزون بين المواقع", category: "inventory" },
  close_daily_cash_offline: { title: "إقفال الصندوق اليومي", category: "finance" },
  save_voucher_draft_offline: { title: "حفظ مسودة سند", category: "finance" },
  post_voucher_offline: { title: "ترحيل سند مالي", category: "finance" },
  save_customer_offline: { title: "حفظ بيانات عميل", category: "sales" },
  save_supplier_offline: { title: "حفظ بيانات مورد", category: "purchases" },
  save_product_supplier_offline: { title: "ربط صنف بمورد", category: "purchases" },
  save_product_offline: { title: "حفظ بيانات صنف", category: "catalog" },
  save_product_units_offline: { title: "حفظ وحدات الصنف", category: "catalog" },
  save_product_opening_balances_offline: { title: "حفظ الأرصدة الافتتاحية", category: "inventory" },
  save_product_suppliers_offline: { title: "حفظ موردي الصنف", category: "purchases" },
  save_catalog_setting_offline: { title: "حفظ إعداد الكتالوج/المخزن", category: "settings" },
  upload_product_image_offline: { title: "رفع صورة صنف", category: "catalog" },
  record_general_expense_offline: { title: "تسجيل مصروف عام", category: "finance" },
  save_supplier_return_offline: { title: "تسجيل مرتجع مورد", category: "purchases" },
};

const TABLE_METADATA: Record<string, { title: string; category: SyncCategory }> = {
  app_settings: { title: "تحديث إعدادات المنشأة", category: "settings" },
  backups: { title: "حفظ نسخة احتياطية", category: "settings" },
  categories: { title: "حفظ فئة أصناف", category: "catalog" },
  customers: { title: "إضافة/تحديث عميل", category: "sales" },
  currencies: { title: "حفظ عملة", category: "finance" },
  daily_cash_closings: { title: "إقفال الصندوق اليومي", category: "finance" },
  custom_fields: { title: "حفظ حقل مخصص", category: "settings" },
  cash_transactions: { title: "تسجيل حركة صندوق", category: "finance" },
  sales_invoices: { title: "حفظ فاتورة مبيعات", category: "sales" },
  sales_items: { title: "حفظ بند مبيعات", category: "sales" },
  vouchers: { title: "حفظ سند قبض/صرف", category: "finance" },
  exchange_rates: { title: "تحديث سعر صرف", category: "finance" },
  products: { title: "حفظ صنف", category: "catalog" },
  purchase_invoices: { title: "حفظ فاتورة مشتريات", category: "purchases" },
  purchase_items: { title: "حفظ بند مشتريات", category: "purchases" },
  reorder_requests: { title: "طلب توريد مخزون", category: "purchases" },
  shelf_stock: { title: "تحديث مخزون الرف", category: "inventory" },
  stock: { title: "تحديث رصيد مخزون", category: "inventory" },
  stock_minimums: { title: "تحديث الحد الأدنى للمخزون", category: "inventory" },
  stock_movements: { title: "تسجيل حركة مخزون", category: "inventory" },
  units: { title: "حفظ وحدة قياس", category: "catalog" },
  warehouses: { title: "حفظ بيانات مستودع", category: "inventory" },
};

const CONFLICT_FIELD_DEFS: Array<{ field: string; permissionKey: string; label: string }> = [
  { field: "name", permissionKey: "name", label: "الاسم" },
  { field: "code", permissionKey: "code", label: "الكود" },
  { field: "barcode", permissionKey: "barcode", label: "الباركود" },
  { field: "custom_barcode", permissionKey: "custom_barcode", label: "الباركود المولد" },
  { field: "price", permissionKey: "price", label: "سعر البيع" },
  { field: "cost", permissionKey: "cost", label: "تكلفة الشراء" },
  { field: "price_special", permissionKey: "price_special", label: "السعر الخاص" },
  { field: "price_half", permissionKey: "price_half", label: "نصف جملة" },
  { field: "price_wholesale", permissionKey: "price_wholesale", label: "سعر الجملة" },
  { field: "price_bulk", permissionKey: "price_bulk", label: "جملة الجملة" },
  { field: "unit", permissionKey: "unit", label: "الوحدة الأساسية" },
  { field: "major_unit", permissionKey: "major_unit", label: "الوحدة الكبرى" },
  { field: "pack_capacity", permissionKey: "pack_capacity", label: "سعة العبوة" },
  { field: "factor", permissionKey: "unit", label: "معامل التحويل" },
  { field: "shelf", permissionKey: "shelf", label: "الرف" },
  { field: "supplier", permissionKey: "supplier", label: "المورد" },
  { field: "reorder_level", permissionKey: "reorder_level", label: "حد الطلب" },
  { field: "reorder_qty", permissionKey: "reorder_qty", label: "كمية التوريد" },
];

const OUTCOME_LABELS: Record<SyncHistoryOutcome, string> = {
  synced: "تمت المزامنة",
  resolved_local: "اعتماد النسخة المحلية",
  resolved_server: "اعتماد نسخة الخادم",
  manual: "محوّل للمراجعة اليدوية",
  removed: "تم الحذف من الطابور",
  failed: "فشلت المزامنة",
};

function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readString(obj: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "string" && val.trim()) return val.trim();
  }
  return null;
}

function readNumber(obj: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "number" && Number.isFinite(val)) return val;
    if (typeof val === "string" && val.trim() && Number.isFinite(Number(val))) return Number(val);
  }
  return null;
}

export function formatConflictValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export function describeRpcOperation(name: QueuedRpc["name"] | string): {
  title: string;
  category: SyncCategory;
  categoryLabel: string;
} {
  const meta =
    name in RPC_METADATA
      ? RPC_METADATA[name as QueuedRpc["name"]]
      : { title: name, category: "settings" as SyncCategory };
  return {
    title: meta.title,
    category: meta.category,
    categoryLabel: CATEGORY_LABELS[meta.category],
  };
}

export function describeTableOperation(table: string): {
  title: string;
  category: SyncCategory;
  categoryLabel: string;
} {
  const meta = TABLE_METADATA[table] ?? {
    title: `حفظ في ${table}`,
    category: "settings" as SyncCategory,
  };
  return {
    title: meta.title,
    category: meta.category,
    categoryLabel: CATEGORY_LABELS[meta.category],
  };
}

function extractRpcSummary(item: QueuedRpc): { summary: string; reference: string | null } {
  const args = asObject(item.args);
  const nested = asObject(
    args["_product"] ?? args["_record"] ?? args["_customer"] ?? args["_supplier"],
  );
  const parts: string[] = [];

  const invoiceNo = readString(args, [
    "_invoice_number",
    "_voucher_number",
    "_order_number",
    "_code",
  ]);
  const refId = readString(args, ["_id", "_product_id", "_customer_id", "_supplier_id"]);
  const entityName =
    readString(nested, ["name", "full_name", "title"]) ??
    readString(args, [
      "_customer_name",
      "_supplier_name",
      "_product_name",
      "_description",
      "_notes",
    ]);

  if (entityName) parts.push(entityName);

  const amount =
    readNumber(args, ["_total", "_amount", "_paid_amount", "_net_total", "_closing_balance"]) ??
    readNumber(nested, ["price", "amount"]);
  if (amount !== null) parts.push(`المبلغ: ${amount.toLocaleString("ar-EG")}`);

  const qty = readNumber(args, ["_quantity", "_qty", "_new_qty"]);
  if (qty !== null) parts.push(`الكمية: ${qty.toLocaleString("ar-EG")}`);

  const items = args["_items"];
  if (Array.isArray(items) && items.length > 0) {
    parts.push(`عدد البنود: ${items.length}`);
  }

  if (item.name === "save_catalog_setting_offline") {
    const table = readString(args, ["_table"]);
    if (table) parts.push(`الجدول: ${table}`);
  }

  const reference = invoiceNo ?? (refId ? refId.slice(0, 8) : null);
  return {
    summary: parts.join(" · ") || "عملية محفوظة بانتظار المزامنة مع الخادم",
    reference,
  };
}

function extractTableSummary(item: PendingItem): { summary: string; reference: string | null } {
  const payload = asObject(item.data);
  const parts: string[] = [];
  const label = readString(payload, [
    "name",
    "full_name",
    "title",
    "description",
    "notes",
    "invoice_number",
  ]);
  if (label) parts.push(label);
  const amount = readNumber(payload, ["total", "amount", "price", "balance"]);
  if (amount !== null) parts.push(`المبلغ: ${amount.toLocaleString("ar-EG")}`);
  const reference = readString(payload, ["invoice_number", "code", "id"]);
  return {
    summary: parts.join(" · ") || `سجل بانتظار الإرسال إلى ${item.table}`,
    reference: reference ? reference.slice(0, 8) : null,
  };
}

function resolveRpcStatus(item: QueuedRpc): { status: SyncEntryStatus; label: string } {
  if (item.conflict) return { status: "conflict", label: "تعارض بيانات" };
  if (item.stockConflict) return { status: "stock_conflict", label: "تعارض مخزون" };
  if (item.status === "manual") return { status: "manual", label: "مراجعة يدوية" };
  if ((item.attempts ?? 0) >= RPC_AUTO_RETRY_LIMIT) {
    return { status: "max_attempts", label: "تجاوز حد المحاولات" };
  }
  if ((item.attempts ?? 0) > 0) {
    return { status: "retrying", label: "إعادة المحاولة" };
  }
  return { status: "ready", label: "جاهز للمزامنة" };
}

export function normalizeSyncQueue(
  rpcItems: QueuedRpc[],
  tableItems: PendingItem[],
  currentUserId?: string | null,
): SyncQueueEntry[] {
  const ownRpc = currentUserId
    ? rpcItems.filter((item) => !item.ownerId || item.ownerId === currentUserId)
    : [];

  const normalizedRpc: SyncQueueEntry[] = ownRpc.map((item) => {
    const meta = describeRpcOperation(item.name);
    const { summary, reference } = extractRpcSummary(item);
    const { status, label } = resolveRpcStatus(item);
    return {
      id: item.id,
      kind: "rpc",
      rawName: item.name,
      title: meta.title,
      category: meta.category,
      categoryLabel: meta.categoryLabel,
      summary,
      reference,
      createdAt: item.createdAt,
      attempts: item.attempts ?? 0,
      lastAttemptedAt: item.lastAttemptedAt,
      after: item.after,
      status,
      statusLabel: label,
      conflict: item.conflict,
      stockConflict: item.stockConflict,
      isManual: item.status === "manual",
      ownerId: item.ownerId,
      rawPayload: asObject(item.args),
    };
  });

  const normalizedTable: SyncQueueEntry[] = currentUserId
    ? tableItems.map((item) => {
        const meta = describeTableOperation(item.table);
        const { summary, reference } = extractTableSummary(item);
        return {
          id: item.id,
          kind: "table",
          rawName: item.table,
          title: meta.title,
          category: meta.category,
          categoryLabel: meta.categoryLabel,
          summary,
          reference,
          createdAt: item.createdAt,
          attempts: 0,
          status: "ready" as const,
          statusLabel: "جاهز للمزامنة",
          rawPayload: asObject(item.data),
        };
      })
    : [];

  return [...normalizedRpc, ...normalizedTable].sort((a, b) => a.createdAt - b.createdAt);
}

export function computeSyncQueueStats(entries: SyncQueueEntry[]): SyncQueueStats {
  let ready = 0;
  let retrying = 0;
  let conflicts = 0;
  let stockConflicts = 0;
  let manual = 0;
  let maxAttempts = 0;

  for (const entry of entries) {
    if (entry.status === "conflict") conflicts++;
    else if (entry.status === "stock_conflict") stockConflicts++;
    else if (entry.status === "manual") manual++;
    else if (entry.status === "max_attempts") maxAttempts++;
    else if (entry.status === "retrying") retrying++;
    else ready++;
  }

  return {
    total: entries.length,
    ready,
    retrying,
    conflicts,
    stockConflicts,
    manual,
    maxAttempts,
    attentionNeeded: conflicts + stockConflicts + manual + maxAttempts,
  };
}

export type SyncCenterFilter = "all" | "ready" | "conflicts" | "stock" | "attention";

export function filterSyncQueueEntries(
  entries: SyncQueueEntry[],
  filter: SyncCenterFilter,
  query: string,
): SyncQueueEntry[] {
  const q = query.trim().toLowerCase();
  return entries.filter((entry) => {
    if (filter === "ready" && entry.status !== "ready" && entry.status !== "retrying") {
      return false;
    }
    if (filter === "conflicts" && entry.status !== "conflict") {
      return false;
    }
    if (filter === "stock" && entry.status !== "stock_conflict") {
      return false;
    }
    if (
      filter === "attention" &&
      entry.status !== "conflict" &&
      entry.status !== "stock_conflict" &&
      entry.status !== "manual" &&
      entry.status !== "max_attempts"
    ) {
      return false;
    }
    if (!q) return true;
    return (
      entry.title.toLowerCase().includes(q) ||
      entry.rawName.toLowerCase().includes(q) ||
      entry.summary.toLowerCase().includes(q) ||
      entry.categoryLabel.toLowerCase().includes(q) ||
      (entry.reference?.toLowerCase().includes(q) ?? false)
    );
  });
}

export function buildConflictDiffRows(
  conflict: ConflictInfo,
  canField: (key: string) => boolean,
): ConflictDiffRow[] {
  const rows: ConflictDiffRow[] = [];
  for (const def of CONFLICT_FIELD_DEFS) {
    if (!canField(def.permissionKey)) continue;
    if (!(def.field in conflict.local) && !(def.field in conflict.server)) continue;
    const localValue = formatConflictValue(conflict.local[def.field]);
    const serverValue = formatConflictValue(conflict.server[def.field]);
    rows.push({
      field: def.field,
      label: def.label,
      localValue,
      serverValue,
      changed: localValue !== serverValue,
    });
  }
  return rows;
}

export function buildOfflineQueueBackupPayload(
  entries: SyncQueueEntry[],
  userId?: string | null,
): string {
  const payload = {
    exportedAt: new Date().toISOString(),
    version: 1,
    userId: userId ?? null,
    count: entries.length,
    operations: entries.map((entry) => ({
      id: entry.id,
      kind: entry.kind,
      operation: entry.rawName,
      title: entry.title,
      status: entry.status,
      createdAt: new Date(entry.createdAt).toISOString(),
      attempts: entry.attempts,
      after: entry.after ?? null,
      conflict: entry.conflict ?? null,
      payload: entry.rawPayload,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

function historyStorageKey(userId: string): string {
  return `${SYNC_HISTORY_STORAGE_PREFIX}${userId}`;
}

export function readSyncHistory(userId: string | null | undefined): SyncHistoryEntry[] {
  if (!userId || typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(historyStorageKey(userId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SyncHistoryEntry =>
        item !== null &&
        typeof item === "object" &&
        typeof (item as SyncHistoryEntry).id === "string" &&
        typeof (item as SyncHistoryEntry).timestamp === "number",
    );
  } catch {
    return [];
  }
}

export function recordSyncHistory(
  userId: string | null | undefined,
  entry: Omit<SyncHistoryEntry, "id" | "outcomeLabel" | "timestamp"> & { timestamp?: number },
): void {
  if (!userId || typeof localStorage === "undefined") return;
  try {
    const next: SyncHistoryEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      operationId: entry.operationId,
      title: entry.title,
      categoryLabel: entry.categoryLabel,
      summary: entry.summary,
      outcome: entry.outcome,
      outcomeLabel: OUTCOME_LABELS[entry.outcome],
      timestamp: entry.timestamp ?? Date.now(),
      detail: entry.detail,
    };
    const existing = readSyncHistory(userId);
    const updated = [next, ...existing].slice(0, MAX_HISTORY_ENTRIES);
    localStorage.setItem(historyStorageKey(userId), JSON.stringify(updated));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(SYNC_HISTORY_UPDATED));
    }
  } catch {
    // Ignore localStorage quota/privacy errors for telemetry-free history log.
  }
}

export function clearSyncHistory(userId: string | null | undefined): void {
  if (!userId || typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(historyStorageKey(userId));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(SYNC_HISTORY_UPDATED));
    }
  } catch {
    // Ignore storage errors.
  }
}

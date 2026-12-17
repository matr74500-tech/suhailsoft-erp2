import { catalogPages } from "@/lib/catalog-pages";
import { loadVisibleProducts } from "@/lib/visible-products";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
const TABLES = [
  "app_settings",
  "profiles",
  "user_roles",
  "employee_permissions",
  "categories",
  "units",
  "custom_fields",
  "warehouses",
  "currencies",
  "exchange_rates",
  "products",
  "stock",
  "stock_minimums",
  "stock_movements",
  "purchase_invoices",
  "purchase_items",
  "purchase_orders",
  "purchase_order_items",
  "suppliers",
  "product_suppliers",
  "reorder_requests",
  "customers",
  "customer_payment_plans",
  "sales_invoices",
  "sales_items",
  "vouchers",
  "cash_transactions",
  "daily_cash_closings",
] as const;

type TableName = keyof Database["public"]["Tables"];

export type BackupData = {
  app?: string;
  version?: number;
  created_at?: string;
  table_count?: number;
  row_counts?: Record<string, number>;
  tables?: Record<string, unknown[]>;
};

const CURRENT_BACKUP_VERSION = 2;

/** Dependencias entre tablas (FKs) para un orden seguro al restaurar. */
const RESTORE_DEPS: Record<string, string[]> = {
  products: ["categories", "warehouses"],
  purchase_invoices: ["warehouses"],
  purchase_items: ["products", "purchase_invoices"],
  reorder_requests: ["products", "warehouses"],
  stock: ["products", "warehouses"],
  stock_minimums: ["products", "warehouses"],
  stock_movements: ["products", "warehouses"],
  customer_payment_plans: ["customers"],
  sales_invoices: ["customers"],
  sales_items: ["sales_invoices", "products"],
  vouchers: ["customers"],
  product_suppliers: ["products", "suppliers"],
  purchase_order_items: ["purchase_orders", "products"],
  daily_cash_closings: ["currencies"],
};

const RESTORE_KEYS: Record<string, string> = {
  currencies: "code",
  employee_permissions: "user_id",
  stock: "product_id,warehouse_id",
  stock_minimums: "product_id,warehouse_id",
  product_suppliers: "product_id,supplier_id",
  daily_cash_closings: "business_date,currency_code",
};

function restoreOrder(names: string[]): string[] {
  const wanted = new Set(names);
  const done = new Set<string>();
  const out: string[] = [];
  const visit = (t: string) => {
    if (done.has(t) || !wanted.has(t)) return;
    done.add(t);
    for (const dep of RESTORE_DEPS[t] ?? []) visit(dep);
    out.push(t);
  };
  names.forEach(visit);
  return out;
}

/** Lee y valida estructura + compatibilidad del archivo JSON del backup. */
export async function readBackupFile(file: File): Promise<BackupData | string> {
  let text: string;
  try {
    text = await file.text();
  } catch {
    return "تعذر قراءة الملف";
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return "الملف ليس JSON صالحاً";
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return "تنسيق الملف غير صالح (يجب أن يكون كائنًا)";
  }
  const obj = data as Record<string, unknown>;
  if (obj["app"] !== undefined && obj["app"] !== "suhailsoft") {
    return "هذا الملف لمنصة أخرى";
  }
  const version = obj["version"];
  if (typeof version === "number" && version > CURRENT_BACKUP_VERSION) {
    return `نسخة الملف أحدث من هذه النسخة (${version} > ${CURRENT_BACKUP_VERSION})`;
  }
  const tables = obj["tables"];
  if (typeof tables !== "object" || tables === null || Array.isArray(tables)) {
    return "تنسيق الملف غير صالح (القسم tables مفقود)";
  }
  for (const [name, rows] of Object.entries(tables)) {
    if (!Array.isArray(rows)) return `الجدول "${name}" لا يحتوي على مصفوفة صالحة`;
    if (rows.some((row) => typeof row !== "object" || row === null || Array.isArray(row))) {
      return `الجدول "${name}" يحتوي على سجل غير صالح`;
    }
  }
  if (obj["table_count"] !== undefined && obj["table_count"] !== Object.keys(tables).length)
    return "عدد الجداول لا يطابق محتوى النسخة";
  const counts = obj["row_counts"];
  if (counts !== undefined) {
    if (
      !counts ||
      typeof counts !== "object" ||
      Array.isArray(counts) ||
      Object.keys(counts).length !== Object.keys(tables).length
    )
      return "بيانات أعداد السجلات غير صالحة";
    for (const [name, rows] of Object.entries(tables)) {
      if ((counts as Record<string, unknown>)[name] !== rows.length)
        return "عدد السجلات لا يطابق محتوى الجدول: " + name;
    }
  }
  return data as BackupData;
}

/** ملخص معاينة: عدد السجلات لكل جدول موجود في الملف. */
export function previewRows(data: BackupData): Array<{ name: string; count: number }> {
  const counts = data.row_counts ?? {};
  return Object.entries(data.tables ?? {}).map(([name, rows]) => ({
    name,
    count: Array.isArray(rows) ? rows.length : (counts[name] ?? 0),
  }));
}

export async function executeRestore(
  data: BackupData,
  allowedTables: Set<string>,
): Promise<{ ok: boolean; message: string }> {
  const tables = data.tables ?? {};
  const skipped = Object.keys(tables).filter(
    (t) => Array.isArray(tables[t]) && tables[t].length > 0 && !allowedTables.has(t),
  );
  const names = Object.keys(tables).filter((t) => {
    const rows = tables[t];
    return Array.isArray(rows) && rows.length > 0 && allowedTables.has(t);
  });
  if (!names.length) return { ok: false, message: "لا توجد سجلات مسموح باستعادتها" };
  let total = 0;
  for (const t of restoreOrder(names)) {
    const rows = tables[t] as Record<string, unknown>[];
    const { error } = await supabase
      .from(t as TableName)
      .upsert(rows as never, { onConflict: RESTORE_KEYS[t] ?? "id", ignoreDuplicates: true });
    if (error)
      return {
        ok: false,
        message: `توقفت الاستعادة عند ${t}: ${error.message}. تمت معالجة ${total} سجل قبل الخطأ وقد تكون الاستعادة جزئية`,
      };
    total += rows.length;
  }
  const skippedText = skipped.length ? `؛ تم تجاهل ${skipped.length} جدول غير مسموح` : "";
  return { ok: true, message: `تمت معالجة ${total} سجل؛ تم تجاهل السجلات الموجودة${skippedText}` };
}

export async function collect() {
  const out: Record<string, unknown[]> = {};
  const rowCounts: Record<string, number> = {};
  for (const t of TABLES) {
    if (t === "products") {
      const { data: rows } = await loadVisibleProducts();
      out[t] = rows;
      rowCounts[t] = rows.length;
      continue;
    }

    const columns = (RESTORE_KEYS[t] ?? "id").split(",");
    const { data: rows } = await catalogPages(
      (from, to) => {
        let query = supabase.from(t).select("*", { count: "exact" });
        for (const column of columns) query = query.order(column);
        return query.range(from, to);
      },
      (row) => {
        const values = columns.map((column) => (row as Record<string, unknown>)[column]);
        return values.some((value) => value == null) ? "" : JSON.stringify(values);
      },
    );
    out[t] = rows;
    rowCounts[t] = rows.length;
  }
  return {
    app: "suhailsoft",
    version: 2,
    created_at: new Date().toISOString(),
    table_count: TABLES.length,
    row_counts: rowCounts,
    tables: out,
  };
}

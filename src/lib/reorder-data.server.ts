import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { catalogPages } from "./catalog-pages";
import { buildReorderRows } from "./reorder-analysis";
import { loadVisibleProducts } from "./visible-products";
import { applyBranchFilter, branchSupportEnabled } from "./branch-scope";

const MAX_ROWS = 20_000;

export class ReorderDataLimitError extends Error {
  constructor() {
    super("تجاوزت البيانات الحد المسموح للتحليل");
  }
}

type Page<T> = { data: T[] | null; error: unknown; count: number | null };

/** Refuse partial input, even when PostgREST returns less than the requested range. */
async function readAll<T>(
  page: (from: number, to: number) => PromiseLike<Page<T>>,
  key: (row: T) => string,
): Promise<T[]> {
  const result = await catalogPages(async (from, to) => {
    // Probe one extra row if the server does not return an exact count.
    const response = await page(from, Math.min(to, MAX_ROWS));
    if (
      (response.count !== null && response.count > MAX_ROWS) ||
      from + (response.data?.length ?? 0) > MAX_ROWS
    ) {
      throw new ReorderDataLimitError();
    }
    return response;
  }, key);
  return result.data;
}

/** Read using the authenticated caller's permissions, never a privileged client. */
export async function loadReorderInputs(
  client: SupabaseClient<Database>,
  userId: string,
  since: string,
) {
  const permissions = await Promise.all([
    client.rpc("employee_can", { _user_id: userId, _kind: "pages", _key: "sales" }),
    client.rpc("employee_can", { _user_id: userId, _kind: "pages", _key: "reports" }),
    client.rpc("employee_can", { _user_id: userId, _kind: "actions", _key: "reports.view" }),
  ]);
  if (permissions.some((result) => result.error || result.data === null))
    throw new Error("تعذّر التحقق من صلاحية قراءة المبيعات");
  const salesAvailable =
    permissions[0]!.data === true ||
    (permissions[1]!.data === true && permissions[2]!.data === true);

  const branchEnabled = await branchSupportEnabled(client);
  const [products, stock, sales, pending] = await Promise.all([
    loadVisibleProducts(client),
    readAll(
      (from, to) =>
        applyBranchFilter(
          client
            .from("stock")
            .select("product_id, warehouse_id, quantity", { count: "exact" })
            .order("product_id")
            .order("warehouse_id")
            .range(from, to),
          branchEnabled,
        ),
      (row) => JSON.stringify([row.product_id, row.warehouse_id]),
    ),
    salesAvailable
      ? readAll(
          (from, to) =>
            client
              .from("sales_items")
              .select("id, product_id, quantity, sales_invoices!inner(status, document_date)", {
                count: "exact",
              })
              .eq("sales_invoices.status", "posted")
              .gte("sales_invoices.document_date", since)
              .order("id")
              .range(from, to),
          (row) => row.id,
        )
      : Promise.resolve([]),
    readAll(
      (from, to) =>
        applyBranchFilter(
          client
            .from("reorder_requests")
            .select("id, product_id, quantity", { count: "exact" })
            .eq("status", "pending")
            .order("id")
            .range(from, to),
          branchEnabled,
        ),
      (row) => row.id,
    ),
  ]);

  const presentText = (value: unknown) => (typeof value === "string" && value ? value : null);
  const list = products.data.map((product) => ({
    id: product.id,
    name: presentText(product.name),
    code: presentText(product.code),
    unit: presentText(product.unit),
    reorder_level: Number(product.reorder_level) || 0,
    reorder_qty: Number(product.reorder_qty) || 0,
  }));
  return {
    rows: buildReorderRows(list, stock, sales, pending),
    salesLines: sales.length,
    salesAvailable,
  };
}

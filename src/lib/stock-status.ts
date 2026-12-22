import type { Product, StockMin } from "@/hooks/use-inventory";

export function warehouseStockScope(
  warehouse: string | undefined,
  balances: { product_id: string; warehouse_id: string }[],
  minimums: StockMin[],
) {
  const assigned = new Set(
    warehouse
      ? balances.filter((row) => row.warehouse_id === warehouse).map((row) => row.product_id)
      : [],
  );
  const thresholds = new Map(
    warehouse
      ? minimums
          .filter((row) => row.warehouse_id === warehouse)
          .map((row) => [row.product_id, Number(row.min_qty)])
      : [],
  );
  return {
    includes: (product: Pick<Product, "id" | "warehouse_id">) =>
      !warehouse ||
      product.warehouse_id === warehouse ||
      assigned.has(product.id) ||
      thresholds.has(product.id),
    threshold: (product: Pick<Product, "id" | "reorder_level">) =>
      thresholds.get(product.id) ?? Number(product.reorder_level ?? 0),
  };
}

/** Warehouse-specific stock calculations for the free assistant. */
export type StockProduct = {
  id: string;
  name: string;
  code: string | null;
  reorder_level: number | null;
};
export type StockBalance = { product_id: string; warehouse_id: string; quantity: number };
export type StockMinimum = { product_id: string; warehouse_id: string; min_qty: number };
export type StockWarehouse = { id: string; name: string };

export function lowStockByWarehouse(
  products: StockProduct[],
  stock: StockBalance[],
  minimums: StockMinimum[],
  warehouses: StockWarehouse[],
) {
  const productsById = new Map(products.map((product) => [product.id, product]));
  const warehousesById = new Map(warehouses.map((warehouse) => [warehouse.id, warehouse.name]));
  const pair = (product: string, warehouse: string) => JSON.stringify([product, warehouse]);
  const balances = new Map(stock.map((row) => [pair(row.product_id, row.warehouse_id), row]));
  const limits = new Map(
    minimums.map((row) => [pair(row.product_id, row.warehouse_id), row.min_qty]),
  );
  // An explicit warehouse minimum also identifies a missing balance as zero.
  for (const row of minimums) {
    const key = pair(row.product_id, row.warehouse_id);
    if (!balances.has(key)) balances.set(key, { ...row, quantity: 0 });
  }
  return [...balances.values()]
    .flatMap((row) => {
      const product = productsById.get(row.product_id);
      const warehouseName = warehousesById.get(row.warehouse_id);
      if (!product || warehouseName === undefined) return [];
      const reorderLevel =
        limits.get(pair(row.product_id, row.warehouse_id)) ?? product.reorder_level ?? 0;
      if (reorderLevel <= 0 || row.quantity > reorderLevel) return [];
      return [
        {
          id: product.id,
          name: product.name,
          code: product.code,
          currentQty: row.quantity,
          reorderLevel,
          shortage: Math.max(0, reorderLevel - row.quantity),
          warehouseId: row.warehouse_id,
          warehouseName,
        },
      ];
    })
    .sort((a, b) => b.shortage - a.shortage);
}

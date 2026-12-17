import type { Product, ShelfStock } from "@/hooks/use-inventory";

/** Shelf balances are warehouse-specific. A product's default shelf belongs only to its default warehouse. */
export function shelfLocation(
  product: Pick<Product, "id" | "shelf" | "warehouse_id">,
  warehouseId: string | null | undefined,
  shelfStock: readonly Pick<ShelfStock, "product_id" | "warehouse_id" | "shelf" | "quantity">[],
  canSeeShelf: boolean,
  canSeeQuantity: boolean,
): string | null {
  if (!canSeeShelf || !warehouseId) return null;
  const names = canSeeQuantity
    ? shelfStock
        .filter(
          (row) =>
            row.product_id === product.id &&
            row.warehouse_id === warehouseId &&
            Number(row.quantity) > 0,
        )
        .map((row) => row.shelf.trim())
        .filter(Boolean)
    : [];
  if (names.length) return [...new Set(names)].sort((a, b) => a.localeCompare(b, "ar")).join("، ");
  return product.warehouse_id === warehouseId ? product.shelf?.trim() || null : null;
}

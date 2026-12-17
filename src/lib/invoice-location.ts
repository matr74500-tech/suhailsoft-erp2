import type { Product, ShelfStock, Warehouse } from "@/hooks/use-inventory";
import { shelfLocation } from "@/lib/shelf-location";

/** Resolve the current location only from fields visible to the current user. */
export function invoiceLocation(
  product: Pick<Product, "id" | "shelf" | "warehouse_id"> | null | undefined,
  warehouseId: string,
  warehouses: readonly Pick<Warehouse, "id" | "name">[],
  shelves: readonly Pick<ShelfStock, "product_id" | "warehouse_id" | "shelf" | "quantity">[],
  canSeeShelf: boolean,
  canSeeQuantity: boolean,
): string | null {
  if (!canSeeShelf || !product || !warehouseId) return null;
  const warehouse = warehouses.find((row) => row.id === warehouseId)?.name ?? "—";
  const shelf = shelfLocation(product, warehouseId, shelves, true, canSeeQuantity) ?? "—";
  return `${warehouse} / ${shelf}`;
}

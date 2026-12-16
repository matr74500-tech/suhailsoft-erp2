import { unitFactor } from "./product-units";

export type WarehouseOption = { id: string; name: string };
type Product = { id: string; pack_capacity?: number | null };
type Line = {
  product: Product;
  warehouseId: string;
  qty: number;
  bonusQty?: number;
  unitName: string;
};

export function orderSaleWarehouses<T extends WarehouseOption>(
  warehouses: readonly T[],
  priority: readonly string[],
): T[] {
  const available = new Map(warehouses.map((warehouse) => [warehouse.id, warehouse]));
  const ordered: T[] = [];
  for (const id of priority) {
    const warehouse = available.get(id);
    if (warehouse) ordered.push(warehouse);
    available.delete(id);
  }
  return [...ordered, ...available.values()];
}

export function warehouseReservations(lines: readonly Line[]) {
  const totals = new Map<string, number>();
  for (const line of lines) {
    const key = `${line.product.id}:${line.warehouseId}`;
    const quantity = (line.qty + (line.bonusQty ?? 0)) * unitFactor(line.product, line.unitName);
    totals.set(key, (totals.get(key) ?? 0) + quantity);
  }
  return totals;
}

export function selectSaleWarehouse(
  warehouses: readonly WarehouseOption[],
  qty: (productId: string, warehouseId: string) => number,
  reserved: ReadonlyMap<string, number>,
  productId: string,
  required: number,
) {
  if (!Number.isFinite(required) || required <= 0) return undefined;
  return warehouses.find(
    ({ id }) => qty(productId, id) >= required + (reserved.get(`${productId}:${id}`) ?? 0),
  )?.id;
}

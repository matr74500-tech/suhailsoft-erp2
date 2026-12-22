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

/** Reserve stock in base units, including bonuses and other lines of the same item. */
export function reservedSaleQuantity(
  lines: readonly (Line & { id?: string })[],
  productId: string,
  warehouseId: string,
  excludeLineId?: string,
) {
  return lines.reduce((total, line) => {
    if (
      line.product.id !== productId ||
      line.warehouseId !== warehouseId ||
      (excludeLineId !== undefined && line.id === excludeLineId)
    )
      return total;
    return total + (line.qty + (line.bonusQty ?? 0)) * unitFactor(line.product, line.unitName);
  }, 0);
}

export function canIncreaseSaleReservation(
  current: Line & { id: string },
  next: Line & { id: string },
  lines: readonly (Line & { id?: string })[],
  qty: (productId: string, warehouseId: string) => number,
) {
  const needed = reservedSaleQuantity([next], next.product.id, next.warehouseId);
  if (!Number.isFinite(needed) || next.qty <= 0 || (next.bonusQty ?? 0) < 0) return false;
  if (
    current.warehouseId === next.warehouseId &&
    needed <= reservedSaleQuantity([current], current.product.id, current.warehouseId)
  )
    return true;
  const reserved = reservedSaleQuantity(lines, next.product.id, next.warehouseId, current.id);
  return needed + reserved <= qty(next.product.id, next.warehouseId);
}

export function firstUnavailableSaleItem<T extends Line>(
  lines: readonly T[],
  qty: (productId: string, warehouseId: string) => number,
) {
  const reserved = warehouseReservations(lines);
  return lines.find((line) => {
    const total = reserved.get(`${line.product.id}:${line.warehouseId}`) ?? 0;
    return (
      !line.warehouseId ||
      !Number.isFinite(total) ||
      line.qty <= 0 ||
      (line.bonusQty ?? 0) < 0 ||
      total > qty(line.product.id, line.warehouseId)
    );
  });
}

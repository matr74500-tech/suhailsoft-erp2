import { describe, expect, it } from "vitest";
import {
  canIncreaseSaleReservation,
  firstUnavailableSaleItem,
  orderSaleWarehouses,
  selectSaleWarehouse,
  warehouseReservations,
} from "./sale-warehouse";

const a = { id: "a", name: "A" };
const b = { id: "b", name: "B" };
const c = { id: "c", name: "C" };

describe("automatic warehouse allocation", () => {
  it("ranks only available warehouses and appends new warehouses", () => {
    expect(orderSaleWarehouses([a, b, c], ["b", "deleted", "b", "a"])).toEqual([b, a, c]);
  });

  it("accounts for larger units, bonus units, and other lines before using a fallback", () => {
    const product = { id: "p", pack_capacity: 24 };
    const reserved = warehouseReservations([
      { product, warehouseId: "a", qty: 1, bonusQty: 1, unitName: "كرتون" },
      { product, warehouseId: "a", qty: 1, unitName: "حبة" },
    ]);
    const qty = (_product: string, warehouse: string) => (warehouse === "a" ? 49 : 2);
    expect(selectSaleWarehouse([a, b], qty, reserved, "p", 2)).toBe("b");
    expect(selectSaleWarehouse([a, b], qty, reserved, "p", 3)).toBeUndefined();
  });

  it("does not split one requested quantity across two warehouses", () => {
    expect(selectSaleWarehouse([a, b], () => 2, new Map(), "p", 3)).toBeUndefined();
  });
});

describe("sale quantities already in the cart", () => {
  const product = { id: "plate", pack_capacity: 12 };
  const pack = { id: "a-pack", product, warehouseId: "a", qty: 1, unitName: "كرتون" };
  const unit = { id: "a-piece", product, warehouseId: "a", qty: 1, unitName: "حبة" };
  const otherWarehouse = { ...pack, id: "b-pack", warehouseId: "b", qty: 2 };
  const qty = (_product: string, warehouse: string) => (warehouse === "a" ? 13 : 24);

  it("keeps the remaining shelf stock separate between warehouses and rejects a bonus exceeding the balance", () => {
    const next = { ...unit, bonusQty: 1 };
    expect(canIncreaseSaleReservation(unit, next, [pack, unit, otherWarehouse], qty)).toBe(false);
    expect(firstUnavailableSaleItem([pack, next, otherWarehouse], qty)?.warehouseId).toBe("a");
    expect(firstUnavailableSaleItem([pack, unit, otherWarehouse], qty)).toBeUndefined();
  });

  it("permits reducing an existing over-reservation to let the operator resolve a shortage", () => {
    const old = { ...pack, qty: 3 };
    expect(canIncreaseSaleReservation(old, { ...old, qty: 2 }, [old], qty)).toBe(true);
  });
});

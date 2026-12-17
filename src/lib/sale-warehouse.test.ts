import { describe, expect, it } from "vitest";
import { orderSaleWarehouses, selectSaleWarehouse, warehouseReservations } from "./sale-warehouse";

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

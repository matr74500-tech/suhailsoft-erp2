import { describe, expect, it } from "vitest";
import { lowStockByWarehouse } from "./assistant-stock";

describe("free assistant stock by warehouse", () => {
  it("keeps each warehouse separate and includes explicit minimums with no balance", () => {
    const items = lowStockByWarehouse(
      [{ id: "p", name: "صنف", code: "A", reorder_level: 3 }],
      [
        { product_id: "p", warehouse_id: "w1", quantity: 1 },
        { product_id: "p", warehouse_id: "w2", quantity: 20 },
      ],
      [
        { product_id: "p", warehouse_id: "w1", min_qty: 5 },
        { product_id: "p", warehouse_id: "w3", min_qty: 7 },
        { product_id: "p", warehouse_id: "outside", min_qty: 20 },
      ],
      [
        { id: "w1", name: "الأول" },
        { id: "w2", name: "الثاني" },
        { id: "w3", name: "الثالث" },
      ],
    );
    expect(
      items.map(({ warehouseId, currentQty, shortage }) => ({ warehouseId, currentQty, shortage })),
    ).toEqual([
      { warehouseId: "w3", currentQty: 0, shortage: 7 },
      { warehouseId: "w1", currentQty: 1, shortage: 4 },
    ]);
  });

  it("respects an explicit zero minimum and the product fallback only for existing balances", () => {
    expect(
      lowStockByWarehouse(
        [{ id: "p", name: "صنف", code: null, reorder_level: 5 }],
        [
          { product_id: "p", warehouse_id: "a", quantity: 0 },
          { product_id: "p", warehouse_id: "b", quantity: 3 },
        ],
        [{ product_id: "p", warehouse_id: "a", min_qty: 0 }],
        [
          { id: "a", name: "أ" },
          { id: "b", name: "ب" },
          { id: "c", name: "ج" },
        ],
      ).map((item) => item.warehouseId),
    ).toEqual(["b"]);
  });
});

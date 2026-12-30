import { describe, expect, it } from "vitest";
import {
  computeSmartTransferSuggestions,
  computeSupplierPriceComparisons,
  mergePriceChangeQueue,
  renderQuickWhatsAppTemplate,
  resolveDashboardKpiItems,
} from "@/lib/phase5-ops";

describe("phase5-ops pure helpers", () => {
  it("computes balanced cross-warehouse transfer suggestions without over-drawing surplus", () => {
    const products = [{ id: "p1", name: "سكر 50 كجم", unit: "كيس", reorder_level: 0 }];
    const warehouses = [
      { id: "w1", name: "الرئيسي" },
      { id: "w2", name: "فرع الميناء" },
      { id: "w3", name: "فرع السوق" },
    ];
    const minimums = [
      { product_id: "p1", warehouse_id: "w1", min_qty: 5 },
      { product_id: "p1", warehouse_id: "w2", min_qty: 8 },
      { product_id: "p1", warehouse_id: "w3", min_qty: 6 },
    ];
    const stock: Record<string, number> = {
      "p1:w1": 20,
      "p1:w2": 0,
      "p1:w3": 2,
    };
    const suggestions = computeSmartTransferSuggestions(
      products,
      warehouses,
      minimums,
      (p, w) => stock[`${p}:${w}`] ?? 0,
    );
    expect(suggestions).toHaveLength(2);
    expect(suggestions[0]?.toWarehouseId).toBe("w2");
    expect(suggestions[0]?.priority).toBe("critical");
    expect(suggestions[0]?.suggestedQty).toBe(8);
    expect(suggestions[1]?.toWarehouseId).toBe("w3");
    expect(suggestions[1]?.suggestedQty).toBe(4);
  });

  it("compares supplier purchase prices and flags increases above threshold", () => {
    const history = [
      { productId: "p1", supplier: "المورد أ", cost: 1200, date: "2026-12-20T00:00:00Z" },
      { productId: "p1", supplier: "المورد أ", cost: 1000, date: "2026-12-01T00:00:00Z" },
      { productId: "p1", supplier: "المورد ب", cost: 950, date: "2026-12-10T00:00:00Z" },
    ];
    const result = computeSupplierPriceComparisons(history, new Map([["p1", "زيت طبخ"]]), 5);
    expect(result).toHaveLength(1);
    const row = result[0]!;
    expect(row.productName).toBe("زيت طبخ");
    expect(row.bestSupplier).toBe("المورد ب");
    expect(row.bestCost).toBe(950);
    expect(row.highestSupplier).toBe("المورد أ");
    expect(row.hasIncreaseAlert).toBe(true);
    expect(row.priceIncreasePercent).toBeGreaterThan(20);
  });

  it("merges price-change label queue entries cleanly without duplicates", () => {
    const merged = mergePriceChangeQueue(
      [
        {
          productId: "p1",
          name: "حليب",
          tier: "price",
          oldPrice: 100,
          newPrice: 110,
          changedAt: "2026-12-01T00:00:00Z",
        },
        {
          productId: "p2",
          name: "أرز",
          tier: "price",
          oldPrice: 200,
          newPrice: 220,
          changedAt: "2026-12-02T00:00:00Z",
        },
      ],
      [
        {
          productId: "p1",
          name: "حليب",
          tier: "price",
          oldPrice: 110,
          newPrice: 125,
          changedAt: "2026-12-03T00:00:00Z",
        },
      ],
    );
    expect(merged).toHaveLength(2);
    expect(merged[0]?.productId).toBe("p1");
    expect(merged[0]?.newPrice).toBe(125);
  });

  it("renders quick WhatsApp template placeholders safely", () => {
    const text = renderQuickWhatsAppTemplate(
      "مرحباً {{customerName}}، رصيدك {{balance}} ر.ي لدى {{shopName}} ({{unknown}})",
      { customerName: "أحمد", balance: "50,000", shopName: "متجر النور" },
    );
    expect(text).toBe("مرحباً أحمد، رصيدك 50,000 ر.ي لدى متجر النور ({{unknown}})");
  });

  it("filters and orders dashboard KPIs according to user preferences", () => {
    const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
    const visible = resolveDashboardKpiItems(items, { order: ["c", "a", "b"], hidden: ["b"] });
    expect(visible.map((i) => i.id)).toEqual(["c", "a"]);
    const all = resolveDashboardKpiItems(items, { order: ["c", "a", "b"], hidden: ["b"] }, true);
    expect(all).toEqual([
      { id: "c", visible: true },
      { id: "a", visible: true },
      { id: "b", visible: false },
    ]);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  products: vi.fn(),
  tables: {} as Record<string, unknown[]>,
  fail: "",
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("./visible-products", () => ({ loadVisibleProducts: mock.products }));
vi.mock("./branch-scope", () => ({
  branchScoped: (run: (apply: (query: unknown) => unknown) => unknown) => run((query) => query),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      const query = {
        select: () => query,
        order: () => query,
        range: () => query,
        then: (resolve: (value: unknown) => void) =>
          resolve({
            data: mock.tables[table] ?? [],
            count: (mock.tables[table] ?? []).length,
            error: mock.fail === table ? { message: "offline" } : null,
          }),
      };
      return query;
    },
  },
}));

import { getExpiringItems, getLowStockItems, getStagnantItems } from "./assistant";

describe("assistant warehouse results", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-20T12:00:00Z"));
    mock.fail = "";
    mock.products.mockResolvedValue({
      data: [{ id: "p", name: "صنف", code: "A", reorder_level: 5, expiry_date: "2026-01-25" }],
    });
    mock.tables = {
      stock: [
        { product_id: "p", warehouse_id: "w1", quantity: 2 },
        { product_id: "p", warehouse_id: "w2", quantity: 10 },
      ],
      stock_minimums: [{ product_id: "p", warehouse_id: "w1", min_qty: 4 }],
      stock_movements: [
        { id: "m2", product_id: "p", warehouse_id: "w2", created_at: "2026-01-19T10:00:00Z" },
        { id: "m1", product_id: "p", warehouse_id: "w1", created_at: "2025-10-01T10:00:00Z" },
      ],
      warehouses: [
        { id: "w1", name: "الأول" },
        { id: "w2", name: "الثاني" },
      ],
    };
  });
  afterEach(() => vi.useRealTimers());

  it("uses the matching warehouse for shortage, last movement and expiry", async () => {
    expect(await getLowStockItems(true)).toMatchObject([
      { warehouseId: "w1", currentQty: 2, shortage: 2 },
    ]);
    expect(await getStagnantItems(90, true)).toMatchObject([
      { warehouseId: "w1", daysStagnant: 111 },
    ]);
    expect((await getExpiringItems(7, true)).map((item) => item.warehouseId)).toEqual(["w1", "w2"]);
  });

  it("propagates failures for the assistant rather than reporting zero", async () => {
    mock.fail = "stock";
    await expect(getLowStockItems(true)).rejects.toMatchObject({ message: "offline" });
  });
});

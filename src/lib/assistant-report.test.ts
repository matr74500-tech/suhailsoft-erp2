import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ scoped: false, failInvoices: false, filters: [] as string[] }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("./visible-products", () => ({
  loadVisibleProducts: async () => ({ data: [{ id: "p1", name: "قلم" }] }),
}));
vi.mock("./branch-scope", () => ({
  branchScoped: (run: (apply: (query: unknown) => unknown) => unknown) => {
    mock.scoped = true;
    try {
      return run((query) => query);
    } finally {
      mock.scoped = false;
    }
  },
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      if (table === "products") throw new Error("Direct product reads are forbidden");
      if (table === "sales_invoices" && !mock.scoped)
        throw new Error("Invoice query lacks branch scope");
      const rows: Record<string, unknown[]> = {
        sales_invoices: [
          {
            id: "i1",
            number: 1,
            customer_id: "c1",
            customer_name: "عميل",
            total_yer: 200,
            document_date: "2026-01-20",
          },
        ],
        sales_items: [
          { id: "s1", product_id: "p1", quantity: 2, unit_price_yer: 100, conversion_factor: 12 },
        ],
      };
      const query = {
        select: () => query,
        order: () => query,
        range: () => query,
        gte: (column: string, value: string) => {
          if (table === "sales_invoices") mock.filters.push(`gte:${column}:${value}`);
          return query;
        },
        lte: () => query,
        lt: (column: string, value: string) => {
          if (table === "sales_invoices") mock.filters.push(`lt:${column}:${value}`);
          return query;
        },
        eq: () => query,
        gt: () => query,
        in: () => query,
        then: (resolve: (value: unknown) => void) =>
          resolve({
            data: rows[table] ?? [],
            count: (rows[table] ?? []).length,
            error: table === "sales_invoices" && mock.failInvoices ? { message: "offline" } : null,
          }),
      };
      return query;
    },
  },
}));
import { getWeeklyReportSummary } from "./assistant";
describe("assistant weekly report", () => {
  beforeEach(() => {
    mock.failInvoices = false;
    mock.filters = [];
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-21T12:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());
  it("scopes invoices by branch and resolves names through the permitted catalog", async () => {
    const report = await getWeeklyReportSummary(true);
    expect(report.totalSales).toBe(200);
    expect(mock.filters).toContain("gte:document_date:2026-01-19");
    expect(mock.filters).toContain("lt:document_date:2026-01-26");
    expect(report.topCustomers).toEqual([{ name: "عميل", total: 200 }]);
    expect(report.topProducts).toEqual([{ name: "قلم", qty: 24, revenue: 200 }]);
  });
  it("reports read errors to the assistant instead of returning a zero report", async () => {
    mock.failInvoices = true;
    await expect(getWeeklyReportSummary(true)).rejects.toMatchObject({ message: "offline" });
  });
});

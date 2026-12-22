import { expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { warehouseStockScope } from "@/lib/stock-status";
import { summarizeShiftByCurrency } from "@/lib/cash-history";
import { summarizeDailySales } from "@/lib/dashboard-analytics";

it("includes zero balances in the selected warehouse and honors a disabled minimum", () => {
  const product = { id: "item", warehouse_id: "first", reorder_level: 7 };
  const balances = [{ product_id: "item", warehouse_id: "second", quantity: 0 }];
  const scope = warehouseStockScope("second", balances, [
    { product_id: "item", warehouse_id: "second", min_qty: 0 },
  ]);
  expect(scope.includes(product)).toBe(true);
  expect(scope.threshold(product)).toBe(0);
  expect(warehouseStockScope("third", balances, []).includes(product)).toBe(false);
  expect(warehouseStockScope(undefined, balances, []).threshold(product)).toBe(7);
});

it("never adds sales in different currencies or counts a return as an outgoing voucher", () => {
  const byCurrency = new Map(
    summarizeShiftByCurrency([
      { currency_code: "YER", source_type: "sale", amount: 2000 },
      { currency_code: "SAR", source_type: "sale", amount: 25 },
      { currency_code: "SAR", source_type: "return", amount: -10 },
      { currency_code: "YER", source_type: "voucher", amount: -400 },
    ]),
  );
  expect(byCurrency.get("SAR")).toMatchObject({ sales: 25, refunds: -10, payments: 0 });
  expect(byCurrency.get("YER")).toMatchObject({ sales: 2000, refunds: 0, payments: -400 });
});

it("uses stable document dates across month boundaries for daily sales", () => {
  const rows = summarizeDailySales("2026-11-28", [
    { document_date: "2026-11-28", total_yer: 7 },
    { document_date: "2026-12-01", total_yer: 21 },
    { document_date: "2026-12-01", total_yer: 9 },
    { document_date: "2026-12-05", total_yer: 60 },
  ]);
  expect(rows.map((row) => row.sales)).toEqual([7, 0, 0, 30, 0, 0, 0]);
  expect(rows[3]).toMatchObject({ date: "2026-12-01", invoices: 2 });
});

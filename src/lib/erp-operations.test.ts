import { expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { resolveSaleSettings } from "@/hooks/use-sale-settings";
import { inconsistentPriceTiers } from "@/lib/price-order";
import { periodIncome } from "@/lib/income-summary";

const settings = {
  apply_to_quick_sales: true,
  apply_to_new_invoice: false,
  default_customer_id: "buyer",
  default_warehouse_id: "second",
  is_customer_required: false,
  is_warehouse_required: false,
};
const customers = [{ id: "buyer" }];
const warehouses = [{ id: "first" }, { id: "second" }];

it("uses defaults only in enabled sales modes, and preserves an explicit cash selection", () => {
  expect(
    resolveSaleSettings(settings, "quick", customers, warehouses, undefined, ""),
  ).toMatchObject({
    customer: { id: "buyer" },
    warehouse: "second",
  });
  expect(
    resolveSaleSettings(settings, "quick", customers, warehouses, null, "first"),
  ).toMatchObject({
    customer: null,
    warehouse: "first",
  });
  expect(
    resolveSaleSettings(settings, "invoice", customers, warehouses, undefined, ""),
  ).toMatchObject({
    customer: null,
    warehouse: "first",
  });
  expect(
    resolveSaleSettings(
      { ...settings, is_customer_required: true, is_warehouse_required: true },
      "quick",
      customers,
      warehouses,
      undefined,
      "",
    ),
  ).toMatchObject({
    customer: null,
    warehouse: "",
    requiresCustomer: true,
    requiresWarehouse: true,
  });
});

it("warns about inverted standard prices even when a tier is missing, and excludes special prices", () => {
  expect(
    inconsistentPriceTiers({ price_bulk: 100, price_wholesale: 0, price: 98, price_special: 1 }),
  ).toEqual(["جملة الجملة", "تجزئة"]);
  expect(
    inconsistentPriceTiers({ price_bulk: 80, price_wholesale: 90, price: 100, price_special: 130 }),
  ).toBeNull();
});

it("subtracts the opening balance and excludes cash assets from income", () => {
  const income = { id: "1", code: "4000", name_ar: "Income", account_type: "revenue", balance: 25 };
  const expense = {
    id: "2",
    code: "5000",
    name_ar: "Expense",
    account_type: "expense",
    balance: 19,
  };
  const { revenue, expenses } = periodIncome(
    [
      { ...income, balance: 125 },
      { ...expense, balance: 50 },
      { id: "3", code: "1000", name_ar: "Cash", account_type: "asset", balance: 200 },
    ],
    [income, expense],
  );
  expect(revenue.map(({ amount }) => amount)).toEqual([100]);
  expect(expenses.map(({ amount }) => amount)).toEqual([31]);
});

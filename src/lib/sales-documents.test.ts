import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/offline/rpc-queue", () => ({ enqueueRpc: vi.fn() }));

import {
  saleLineTotalYer,
  salePaidAmount,
  saleTotalYer,
  splitSalePayments,
} from "./sales-documents";

describe("sales document totals", () => {
  it("line total is quantity x price minus line discount plus line tax", () => {
    expect(
      saleLineTotalYer({
        productId: "p",
        quantity: 1,
        unitPriceYer: 150,
        lineDiscountYer: 0,
        lineTaxYer: 22.5,
      }),
    ).toBe(172.5);
    expect(
      saleLineTotalYer({ productId: "p", quantity: 3, unitPriceYer: 100, lineDiscountYer: 50 }),
    ).toBe(250);
  });

  it("invoice total is the sum of lines minus invoice discount plus invoice tax", () => {
    const lines = [
      { productId: "a", quantity: 2, unitPriceYer: 150 },
      { productId: "b", quantity: 1, unitPriceYer: 100, lineDiscountYer: 10 },
    ];
    expect(saleTotalYer(lines, 40, 15)).toBe(365);
    expect(saleTotalYer(lines, 1000, 0)).toBe(0);
  });

  it("preserves split payment destinations when converting excess to invoice currency", () => {
    const rate = 140;
    const amount = salePaidAmount(1000, rate, false, 1120);
    expect(
      splitSalePayments(
        [
          { method: "cash", amount: 301 },
          { method: "wallet", amount: 819 },
        ],
        [{ name: "wallet", id: "w1" }],
        amount,
        rate,
      ),
    ).toEqual([
      { payment_method: "cash", amount: 2.15 },
      { payment_method: "wallet", wallet_id: "w1", amount: 5.85 },
    ]);
  });

  it("a credit sale collects nothing and a paid sale never collects more than the total", () => {
    expect(salePaidAmount(450, 1, true)).toBe(0);
    expect(salePaidAmount(450, 1, false)).toBe(450);
    const paid = salePaidAmount(100, 140, false);
    expect(paid).toBe(0.71);
    expect(paid * 140).toBeLessThanOrEqual(100);
  });
});

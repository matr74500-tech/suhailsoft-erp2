import { describe, expect, it } from "vitest";
import {
  buildUnifiedStatementHtml,
  buildUnifiedStatementWhatsAppText,
  buildWinBackWhatsAppText,
  computeBranchPnl,
  computeCashierPerformance,
  computeCustomerLoyaltyAndDormancy,
  computeDemandForecasts,
} from "@/lib/phase4-ops";

describe("phase4-ops pure helpers", () => {
  it("computes demand forecasts and suggested reorder quantities accurately", () => {
    const rows = computeDemandForecasts(
      [
        { id: "p1", name: "شاي", cost: 500, unit: "علبة" },
        { id: "p2", name: "بن", cost: 1000, unit: "كيس" },
      ],
      [
        { product_id: "p1", quantity: 60 },
        { product_id: "p2", quantity: 10 },
      ],
      (id) => (id === "p1" ? 5 : 100),
      30,
      30,
    );

    const tea = rows.find((r) => r.productId === "p1")!;
    expect(tea.dailyVelocity).toBe(2);
    expect(tea.daysOfCover).toBe(2.5);
    expect(tea.risk).toBe("critical");
    expect(tea.suggestedQty).toBe(55);
    expect(tea.estimatedCost).toBe(27500);

    const coffee = rows.find((r) => r.productId === "p2")!;
    expect(coffee.risk).toBe("healthy");
    expect(coffee.suggestedQty).toBe(0);
  });

  it("computes cashier performance and shift cash variance", () => {
    const names = new Map([["u1", "أحمد"]]);
    const rows = computeCashierPerformance(
      [
        { created_by: "u1", total_yer: 10000, discount_yer: 500, status: "posted" },
        { created_by: "u1", total_yer: 5000, discount_yer: 0, status: "posted" },
      ],
      [{ created_by: "u1", total_yer: 2000, status: "posted" }],
      [
        { opened_by: "u1", closed_by: "u1", status: "closed", difference: { YER: -300 } },
        { opened_by: "u1", closed_by: "u1", status: "closed", difference: { YER: 0 } },
      ],
      names,
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      operatorLabel: "أحمد",
      invoiceCount: 2,
      grossSales: 15000,
      returnsTotal: 2000,
      netSales: 13000,
      averageTicket: 7500,
      shiftCount: 2,
      totalVarianceYer: -300,
      discrepancyShifts: 1,
    });
  });

  it("detects customer loyalty tiers and dormant customers", () => {
    const { dormant, vip } = computeCustomerLoyaltyAndDormancy(
      [
        { id: "c1", name: "عميل قديم", phone: "777000111" },
        { id: "c2", name: "عميل نشط", phone: "777000222" },
      ],
      [
        { customer_id: "c1", total_yer: 200000, document_date: "2026-10-01", status: "posted" },
        { customer_id: "c2", total_yer: 500000, document_date: "2026-12-25", status: "posted" },
      ],
      { todayIso: "2026-12-30", dormancyDays: 45 },
    );

    expect(dormant).toHaveLength(1);
    expect(dormant[0]?.customerId).toBe("c1");
    expect(dormant[0]?.tier).toBe("فضي");
    expect(dormant[0]?.points).toBe(200);
    expect(vip[0]?.tier).toBe("ذهبي");
    expect(buildWinBackWhatsAppText("عميل قديم", "متجرنا", 90, 200)).toContain("90 يوماً");
  });

  it("escapes HTML in printable account statements and formats WhatsApp summaries", () => {
    const input = {
      partyType: "customer" as const,
      partyName: 'شركة <أحمد> & "شركاه"',
      shopName: "مخزوني",
      asOfDate: "2026-12-30",
      metrics: [{ label: "السقف", value: "50,000 ر.ي" }],
      closingBalanceLabel: "الرصيد المستحق",
      closingBalanceValue: "25,000 ر.ي",
    };
    const html = buildUnifiedStatementHtml(input);
    expect(html).toContain("&lt;أحمد&gt;");
    expect(html).not.toContain("<أحمد>");
    expect(buildUnifiedStatementWhatsAppText(input)).toContain("25,000 ر.ي");
  });

  it("computes consolidated multi-branch P&L", () => {
    const { rows, totals } = computeBranchPnl(
      [
        { id: "b1", name: "الفرع الرئيسي" },
        { id: "b2", name: "فرع التحرير" },
      ],
      [{ id: "w2", branch_id: "b2" }],
      [
        { id: "i1", branch_id: "b1", total_yer: 10000, status: "posted" },
        { id: "i2", warehouse_id: "w2", total_yer: 6000, status: "posted" },
      ],
      [
        { id: "l1", invoice_id: "i1", product_id: "p1", quantity: 5 },
        { id: "l2", invoice_id: "i2", product_id: "p1", quantity: 3 },
      ],
      new Map([["l1", 1000]]),
      new Map([["p1", 1200]]),
      [{ warehouse_id: "w2", total_yer: 1000, status: "posted" }],
      [{ amount: 1500, exchange_rate_to_yer: 1 }],
    );

    const b1 = rows.find((r) => r.branchId === "b1")!;
    expect(b1.cogs).toBe(5000);
    expect(b1.grossProfit).toBe(5000);

    const b2 = rows.find((r) => r.branchId === "b2")!;
    expect(b2.netSales).toBe(5000);
    expect(b2.cogs).toBe(3600);
    expect(b2.grossProfit).toBe(1400);

    expect(totals.netSales).toBe(15000);
    expect(totals.cogs).toBe(8600);
    expect(totals.expenses).toBe(1500);
    expect(totals.netProfit).toBe(4900);
  });
});

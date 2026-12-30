import { describe, expect, it, beforeEach } from "vitest";
import {
  buildClosingChecklistItems,
  buildDebtReminderText,
  buildEndOfDayPrintHtml,
  buildEndOfDayWhatsAppText,
  buildSupplierOrderWhatsAppText,
  checklistPeriodKey,
  classifyDebtCustomers,
  classifyPaymentMethod,
  comparePeriodMetrics,
  computeDiscountedPrice,
  computeEndOfDaySummary,
  computePeriodProfitMetrics,
  DEFAULT_EXPENSE_TEMPLATES,
  estimateStockValueAtRisk,
  findLowMarginProducts,
  groupReordersBySupplier,
  readChecklistTicks,
  readExpenseTemplates,
  summarizeRepReconciliation,
  summarizeSupplierReconciliation,
  writeChecklistTicks,
  writeExpenseTemplates,
} from "@/lib/daily-ops";

describe("daily-ops helpers", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("computes end-of-day summary by payment method, returns, vouchers, expenses, and drawer", () => {
    const summary = computeEndOfDaySummary({
      invoices: [
        { total_yer: 10000, payment_method: "نقدي", status: "posted" },
        { total_yer: 5000, payment_method: "آجل", status: "posted" },
        { total_yer: 3000, payment_method: "تحويل بنكي", status: "posted" },
        { total_yer: 2000, payment_method: "بطاقة", status: "posted" },
        { total_yer: 1500, payment_method: "محفظة جيب", status: "posted" },
        { total_yer: 9999, payment_method: "نقدي", status: "draft" },
      ],
      returns: [
        { total_yer: 1000, status: "posted" },
        { total_yer: 500, status: "draft" },
      ],
      expenses: [{ amount: 2500 }],
      vouchers: [
        { kind: "receipt", amount: 4000, exchange_rate_to_yer: 1, status: "posted" },
        { kind: "payment", amount: 10, exchange_rate_to_yer: 500, status: "posted" },
      ],
    });

    expect(summary.invoiceCount).toBe(5);
    expect(summary.grossSalesYer).toBe(21500);
    expect(summary.cashSalesYer).toBe(10000);
    expect(summary.creditSalesYer).toBe(5000);
    expect(summary.transferSalesYer).toBe(3000);
    expect(summary.cardSalesYer).toBe(2000);
    expect(summary.walletSalesYer).toBe(1500);
    expect(summary.returnsYer).toBe(1000);
    expect(summary.netSalesYer).toBe(20500);
    expect(summary.expensesYer).toBe(2500);
    expect(summary.receiptVouchersYer).toBe(4000);
    expect(summary.paymentVouchersYer).toBe(5000);
    expect(summary.netDrawerYer).toBe(5500);

    const waText = buildEndOfDayWhatsAppText(summary, {
      date: "2026-12-30",
      shopName: "متجر النور",
    });
    expect(waText).toContain("ملخص إقفال اليوم");
    expect(waText).toContain("متجر النور");
    const html = buildEndOfDayPrintHtml(summary, { date: "2026-12-30", shopName: "<script>" });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("classifies payment methods accurately", () => {
    expect(classifyPaymentMethod("نقدي YER")).toBe("cash");
    expect(classifyPaymentMethod("آجل")).toBe("credit");
    expect(classifyPaymentMethod("تحويل بنكي")).toBe("transfer");
    expect(classifyPaymentMethod("شبكة / بطاقة")).toBe("card");
    expect(classifyPaymentMethod("محفظة إلكترونية")).toBe("wallet");
  });

  it("classifies debt customers prioritizing over-limit and calculating overdue days", () => {
    const now = Date.parse("2026-12-30T00:00:00Z");
    const result = classifyDebtCustomers(
      [
        {
          id: "c1",
          name: "عميل منتظم",
          phone: "777000111",
          balance: 80000,
          credit_limit: 100000,
          customer_type: "credit",
          created_at: "2026-01-01T00:00:00Z",
        },
        {
          id: "c2",
          name: "عميل متجاوز",
          phone: "777000222",
          balance: 50000,
          credit_limit: 30000,
          customer_type: "credit",
          created_at: "2026-01-01T00:00:00Z",
        },
        {
          id: "c3",
          name: "عميل بدون مديونية",
          phone: "777000333",
          balance: 0,
          credit_limit: 10000,
          customer_type: "cash",
          created_at: "2026-01-01T00:00:00Z",
        },
      ],
      new Map([
        ["c1", "2026-11-15T00:00:00Z"],
        ["c2", "2026-12-25T00:00:00Z"],
      ]),
      now,
      30,
    );

    expect(result).toHaveLength(2);
    expect(result[0]?.customer.id).toBe("c2");
    expect(result[0]?.overLimit).toBe(true);
    expect(result[0]?.overdue).toBe(false);
    expect(result[1]?.customer.id).toBe("c1");
    expect(result[1]?.overdue).toBe(true);
    expect(result[1]?.daysSinceLastPayment).toBe(45);

    const reminder = buildDebtReminderText(result[1]!.customer, "متجر النور", 45);
    expect(reminder).toContain("عميل منتظم");
    expect(reminder).toContain("45 يوماً");
  });

  it("persists expense templates and falls back to defaults", () => {
    expect(readExpenseTemplates("u1")).toEqual(DEFAULT_EXPENSE_TEMPLATES);
    const custom = [
      {
        id: "t1",
        title: "حراسة",
        expenseType: "monthly" as const,
        category: "other",
        amount: 25000,
        paymentMethod: "نقدي",
        description: "أجرة حراسة",
      },
    ];
    writeExpenseTemplates("u1", custom);
    expect(readExpenseTemplates("u1")).toEqual(custom);
    expect(readExpenseTemplates("u2")).toEqual(DEFAULT_EXPENSE_TEMPLATES);
  });

  it("groups reorders by primary supplier and formats WhatsApp PO text", () => {
    const groups = groupReordersBySupplier(
      [
        { id: "r1", product_id: "p1", warehouse_id: "w1", quantity: 5 },
        { id: "r2", product_id: "p2", warehouse_id: "w1", quantity: 10 },
        { id: "r3", product_id: "p1", warehouse_id: "w2", quantity: 3 },
        { id: "r4", product_id: "p3", warehouse_id: "w1", quantity: 2 },
      ],
      [
        { product_id: "p1", supplier_id: "s1", last_cost: 100, is_primary: true },
        { product_id: "p2", supplier_id: "s1", last_cost: 50, is_primary: true },
      ],
      [{ id: "s1", name: "مورد الأمل", phone: "777123456" }],
      [
        { id: "p1", name: "سكر", cost: 90, unit: "كيس" },
        { id: "p2", name: "أرز", cost: 40, unit: "كيس" },
        { id: "p3", name: "زيت", cost: 200, unit: "علبة" },
      ],
    );

    expect(groups).toHaveLength(2);
    expect(groups[0]?.supplierName).toBe("مورد الأمل");
    expect(groups[0]?.lines.find((l) => l.productId === "p1")?.quantity).toBe(8);
    expect(groups[0]?.totalCost).toBe(8 * 100 + 10 * 50);
    expect(groups[1]?.supplierId).toBeNull();
    expect(groups[1]?.totalCost).toBe(400);

    const text = buildSupplierOrderWhatsAppText(groups[0]!, {
      shopName: "متجر النور",
      warehouseName: "المستودع الرئيسي",
    });
    expect(text).toContain("مورد الأمل");
    expect(text).toContain("سكر");
  });

  it("computes discounted price, stock value at risk, profit comparison, and low margins", () => {
    expect(computeDiscountedPrice(1000, 20)).toBe(800);
    expect(estimateStockValueAtRisk([{ id: "p1", cost: 100, price: 150 }], () => 4)).toEqual({
      costValue: 400,
      retailValue: 600,
      units: 4,
    });

    const current = computePeriodProfitMetrics({
      grossSalesYer: 10000,
      returnsYer: 1000,
      cogsYer: 5000,
      expensesYer: 1500,
    });
    const prev = computePeriodProfitMetrics({
      grossSalesYer: 8000,
      returnsYer: 0,
      cogsYer: 4000,
      expensesYer: 2000,
    });
    expect(current.netSalesYer).toBe(9000);
    expect(current.grossProfitYer).toBe(4000);
    expect(current.netProfitYer).toBe(2500);
    const delta = comparePeriodMetrics(current, prev);
    expect(delta.netProfit.diff).toBe(500);
    expect(delta.netProfit.pct).toBe(25);

    const lowMargins = findLowMarginProducts([
      { id: "a", name: "خاسر", cost: 120, price: 100 },
      { id: "b", name: "هامش ضعيف", cost: 95, price: 100 },
      { id: "c", name: "ممتاز", cost: 50, price: 100 },
    ]);
    expect(lowMargins).toHaveLength(2);
    expect(lowMargins[0]?.id).toBe("a");
    expect(lowMargins[0]?.belowCost).toBe(true);
  });

  it("summarizes supplier and rep reconciliation and checklist ticks", () => {
    const supRows = summarizeSupplierReconciliation(
      [{ id: "s1", name: "شركة النور", phone: "777" }],
      [{ supplier: "شركة النور", total: 10000 }],
      [{ supplier_id: "s1", total_cost: 2000, status: "posted" }],
      [
        {
          supplier_id: "s1",
          kind: "payment",
          amount: 3000,
          exchange_rate_to_yer: 1,
          status: "posted",
        },
      ],
    );
    expect(supRows[0]?.estimatedDue).toBe(5000);

    const repRows = summarizeRepReconciliation(
      [{ id: "rep1", name: "أحمد", phone: "771" }],
      [
        {
          sales_rep_id: "rep1",
          total_yer: 12000,
          paid_amount: 8000,
          exchange_rate_to_yer: 1,
          status: "posted",
        },
      ],
      [
        { rep_id: "rep1", commission_amount: 500, paid: true },
        { rep_id: "rep1", commission_amount: 300, paid: false },
      ],
    );
    expect(repRows[0]?.salesTotal).toBe(12000);
    expect(repRows[0]?.unpaidCommissions).toBe(300);

    expect(checklistPeriodKey("monthly", "2026-12-30")).toBe("2026-12");
    writeChecklistTicks("u1", "daily", "2026-12-30", { "daily-expenses-review": true });
    expect(readChecklistTicks("u1", "daily", "2026-12-30")).toEqual({
      "daily-expenses-review": true,
    });

    const items = buildClosingChecklistItems({
      cashClosedToday: true,
      hasOpenShift: false,
      pendingOfflineOps: 2,
      lowStockCount: 3,
      expiringSoonCount: 1,
      pendingReordersCount: 2,
      daysSinceLastBackup: 0,
    });
    expect(items.find((i) => i.id === "daily-cash-close")?.autoChecked).toBe(true);
    expect(items.find((i) => i.id === "daily-offline-sync")?.autoChecked).toBe(false);
    expect(items.find((i) => i.id === "daily-backup")?.autoChecked).toBe(true);
  });
});

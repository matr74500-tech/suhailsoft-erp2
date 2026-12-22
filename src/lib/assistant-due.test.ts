import { describe, expect, it } from "vitest";
import { dueCustomersForReview } from "./assistant-due";

describe("due invoices for review", () => {
  it("requires an active balance and an unpaid-at-sale invoice with a past due date", () => {
    const customer = {
      id: "a",
      name: "أ",
      phone: null,
      email: null,
      balance_yer: 50,
      credit_limit_yer: 100,
      last_sale_at: null,
    };
    const base = { customer_id: "a", total_yer: 100, paid_amount: 0, exchange_rate_to_yer: 1 };
    const result = dueCustomersForReview(
      [customer, { ...customer, id: "settled", balance_yer: 0 }],
      [
        { ...base, due_date: "2026-01-08" },
        { ...base, due_date: "2026-01-01", paid_amount: 100 },
        { ...base, due_date: "2026-01-10" },
        { ...base, due_date: null },
        { ...base, customer_id: "settled", due_date: "2026-01-01" },
      ],
      "2026-01-10",
    );
    expect(result).toMatchObject([
      { id: "a", balanceYer: 50, daysOverdue: 2, oldestDueDate: "2026-01-08" },
    ]);
  });
});

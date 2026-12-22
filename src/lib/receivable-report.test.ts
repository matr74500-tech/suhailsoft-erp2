import { describe, expect, it } from "vitest";
import { invoiceReceivable, receivableAge, receivableVoucher } from "./receivable-report";

describe("posted customer receivables", () => {
  it("excludes the amount received at sale and does not count excess payments as a debt", () => {
    const invoice = { total_yer: 500, paid_amount: 10, exchange_rate_to_yer: 35 };
    expect(invoiceReceivable(invoice)).toBe(150);
    expect(invoiceReceivable({ ...invoice, paid_amount: 20 })).toBe(0);
  });

  it("treats posted receipts and payments as opposite movements at their stored exchange rate", () => {
    const voucher = { amount: 7, exchange_rate_to_yer: 25 };
    expect(receivableVoucher({ ...voucher, kind: "receipt" })).toEqual({ debit: 0, credit: 175 });
    expect(receivableVoucher({ ...voucher, kind: "payment" })).toEqual({ debit: 175, credit: 0 });
  });

  it("uses the calendar due date and keeps undated balances out of late buckets", () => {
    const today = "2026-12-21";
    expect(receivableAge("2026-12-21", today)).toBe("notDue");
    expect(receivableAge("2026-11-21", today)).toBe("1To30");
    expect(receivableAge("2026-11-20", today)).toBe("31To60");
    expect(receivableAge("2026-09-21", today)).toBe("90Plus");
    expect(receivableAge(null, today)).toBe("undated");
  });
});

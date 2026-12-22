const round2 = (amount: number) => Math.round(amount * 100) / 100;

export function invoiceReceivable(invoice: {
  total_yer: number;
  paid_amount: number;
  exchange_rate_to_yer: number;
}) {
  return round2(
    Math.max(
      0,
      Number(invoice.total_yer) -
        Number(invoice.paid_amount) * Number(invoice.exchange_rate_to_yer),
    ),
  );
}

export function receivableVoucher(voucher: {
  kind: string;
  amount: number;
  exchange_rate_to_yer: number;
}) {
  const amount = round2(Number(voucher.amount) * Number(voucher.exchange_rate_to_yer));
  if (voucher.kind === "receipt") return { debit: 0, credit: amount };
  if (voucher.kind === "payment") return { debit: amount, credit: 0 };
  return null;
}

export const agingBuckets = ["notDue", "1To30", "31To60", "61To90", "90Plus", "undated"] as const;
export type AgingBucket = (typeof agingBuckets)[number];
export function receivableAge(dueDate: string | null, today: string): AgingBucket {
  if (!dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return "undated";
  const days = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / 86_400_000;
  if (!Number.isFinite(days)) return "undated";
  if (days <= 0) return "notDue";
  if (days <= 30) return "1To30";
  if (days <= 60) return "31To60";
  if (days <= 90) return "61To90";
  return "90Plus";
}

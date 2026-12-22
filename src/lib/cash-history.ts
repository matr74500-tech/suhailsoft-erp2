import type { Tables } from "@/integrations/supabase/types";

type Entry = Pick<Tables<"cash_transactions">, "amount" | "currency_code" | "source_type">;

export function summarizeShiftByCurrency(rows: Entry[]) {
  const totals = new Map<
    string,
    { sales: number; receipts: number; payments: number; refunds: number; services: number }
  >();
  for (const row of rows) {
    const code = row.currency_code;
    const total = totals.get(code) ?? {
      sales: 0,
      receipts: 0,
      payments: 0,
      refunds: 0,
      services: 0,
    };
    const amount = Number(row.amount);
    if (row.source_type === "sale") total.sales += amount;
    else if (row.source_type === "return") total.refunds += amount;
    else if (row.source_type === "service_order") total.services += amount;
    else if (row.source_type === "voucher" && amount >= 0) total.receipts += amount;
    else if (row.source_type === "voucher" && amount < 0) total.payments += amount;
    totals.set(code, total);
  }
  return [...totals.entries()].sort(([left], [right]) => left.localeCompare(right));
}

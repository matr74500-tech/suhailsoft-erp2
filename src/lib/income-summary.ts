import { supabase } from "@/integrations/supabase/client";
import { addDaysISO } from "@/lib/dates";

type AccountBalance = {
  id: string;
  code: string;
  name_ar: string;
  account_type: string;
  balance: number;
};

export function periodIncome(end: AccountBalance[], opening: AccountBalance[]) {
  const earlier = new Map(opening.map(({ id, balance }) => [id, Number(balance)]));
  const rows = end.map((row) => ({
    ...row,
    amount: Number(row.balance) - (earlier.get(row.id) ?? 0),
  }));
  return {
    revenue: rows.filter((row) => row.account_type === "revenue"),
    expenses: rows.filter((row) => row.account_type === "expense"),
  };
}

export async function fetchPeriodIncome(from: string, to: string) {
  if (!from || !to || from > to) throw new Error("حدد فترة صالحة");
  const [opening, closing] = await Promise.all([
    supabase.rpc("get_balances_at_date", { p_date: addDaysISO(from, -1) }),
    supabase.rpc("get_balances_at_date", { p_date: to }),
  ]);
  if (opening.error) throw opening.error;
  if (closing.error) throw closing.error;
  const data = periodIncome(closing.data ?? [], opening.data ?? []);
  const net =
    data.revenue.reduce((sum, row) => sum + row.amount, 0) -
    data.expenses.reduce((sum, row) => sum + row.amount, 0);
  return { ...data, net };
}

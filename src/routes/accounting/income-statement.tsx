type BalanceRow = {
  id: string;
  code: string;
  name_ar: string;
  account_type: string;
  balance?: number;
  amount?: number;
};

import { useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney } from "@/lib/money";
import { useTranslation } from "@/lib/i18n";

export const Route = createFileRoute("/accounting/income-statement")({
  head: () => ({
    meta: [
      { title: "قائمة الدخل | نظام المخزون الذكي" },
      { name: "description", content: "قائمة الدخل وإدارة بياناتها في نظام المخزون الذكي." },
      { property: "og:title", content: "قائمة الدخل | نظام المخزون الذكي" },
      { property: "og:description", content: "قائمة الدخل وإدارة بياناتها في نظام المخزون الذكي." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: IncomeStatementPage,
});

function IncomeStatementPage() {
  const { t } = useTranslation();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [revenue, setRevenue] = useState<BalanceRow[]>([]);
  const [expenses, setExpenses] = useState<BalanceRow[]>([]);

  useEffect(() => {
    if (!to) return;
    supabase.rpc("get_balances_at_date", { p_date: to }).then(({ data }) => {
      setRevenue((data ?? []).filter((r) => r.account_type === "revenue"));
      setExpenses((data ?? []).filter((r) => r.account_type === "expense"));
    });
  }, [to]);

  const sum = (arr: BalanceRow[]) => arr.reduce((s, r) => s + (r.amount || 0), 0);
  const net = sum(revenue) - sum(expenses);

  return (
    <AppShell title={t("incomeStatement")}>
      <div className="p-4 space-y-4">
        <h1 className="text-xl font-bold">{t("incomeStatement")}</h1>
        <div className="flex gap-2">
          <div>
            <Label>{t("fromDate")}</Label>
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <Label>{t("toDate")}</Label>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>
        <div className="border p-4">
          <h3 className="font-bold mb-2">{t("revenue")}</h3>
          {revenue.map((r) => (
            <div key={r.id} className="flex justify-between">
              <span>
                {r.code} {r.name_ar}
              </span>
              <span>{formatMoney(r.amount ?? 0)}</span>
            </div>
          ))}
          <div className="border-t pt-2 font-bold flex justify-between">
            <span>{t("totalRevenue")}</span>
            <span>{formatMoney(sum(revenue))}</span>
          </div>
        </div>
        <div className="border p-4">
          <h3 className="font-bold mb-2">{t("expenses")}</h3>
          {expenses.map((e) => (
            <div key={e.id} className="flex justify-between">
              <span>
                {e.code} {e.name_ar}
              </span>
              <span>{formatMoney(e.amount ?? 0)}</span>
            </div>
          ))}
          <div className="border-t pt-2 font-bold flex justify-between">
            <span>{t("totalExpenses")}</span>
            <span>{formatMoney(sum(expenses))}</span>
          </div>
        </div>
        <div className="font-bold text-lg border-t pt-2 flex justify-between">
          <span>{t("netProfitLoss")}</span>
          <span className={net >= 0 ? "text-green-600" : "text-red-600"}>{formatMoney(net)}</span>
        </div>
      </div>
    </AppShell>
  );
}

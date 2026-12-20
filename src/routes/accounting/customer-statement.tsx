type CustomerStatementRow = {
  date: string | null;
  ref: string;
  debit: number;
  credit: number;
  balance: number;
};

import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { formatSystemDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { useTranslation } from "@/lib/i18n";

export const Route = createFileRoute("/accounting/customer-statement")({
  head: () => ({
    meta: [
      { title: "كشف حساب العميل | نظام المخزون الذكي" },
      { name: "description", content: "كشف حساب العميل وإدارة بياناتها في نظام المخزون الذكي." },
      { property: "og:title", content: "كشف حساب العميل | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "كشف حساب العميل وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CustomerStatementPage,
});

function CustomerStatementPage() {
  const { t } = useTranslation();
  const [customerId, setCustomerId] = useState("");
  const [rows, setRows] = useState<CustomerStatementRow[]>([]);
  async function load() {
    const { data: invs } = await supabase
      .from("sales_invoices")
      .select("posted_at, number, total_yer")
      .eq("customer_id", customerId)
      .eq("status", "posted");
    const { data: vchs } = await supabase
      .from("vouchers")
      .select("posted_at, number, amount, kind")
      .eq("customer_id", customerId);
    const combined = [
      ...(invs ?? []).map((i) => ({
        date: i.posted_at,
        ref: "INV-" + i.number,
        debit: i.total_yer,
        credit: 0,
      })),
      ...(vchs ?? []).map((v) => ({
        date: v.posted_at,
        ref: "VCH-" + v.number,
        debit: 0,
        credit: v.amount,
      })),
    ].sort((a, b) => String(a.date).localeCompare(String(b.date)));
    let bal = 0;
    setRows(
      combined.map((r) => {
        bal += (r.debit || 0) - (r.credit || 0);
        return { ...r, balance: bal };
      }),
    );
  }
  return (
    <AppShell title={t("customerStatement")}>
      <div className="p-4 space-y-4">
        <h1 className="text-xl font-bold">{t("customerStatement")}</h1>
        <div className="flex flex-wrap gap-2">
          <Input
            placeholder={t("customerId")}
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
          />
          <Button onClick={load}>{t("view")}</Button>
        </div>
        <div className="max-w-full overflow-x-auto rounded-lg border border-border">
          <table className="w-full border">
            <thead>
              <tr>
                <th>{t("date")}</th>
                <th>{t("ref")}</th>
                <th>{t("debit")}</th>
                <th>{t("credit")}</th>
                <th>{t("balance")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>{formatSystemDate(r.date, null, "date")}</td>
                  <td>{r.ref}</td>
                  <td>{formatMoney(r.debit)}</td>
                  <td>{formatMoney(r.credit)}</td>
                  <td>{formatMoney(r.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}

import { useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fetchPeriodIncome } from "@/lib/income-summary";
import { todayISO, useSystemTimezone } from "@/lib/dates";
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
  const zone = useSystemTimezone();
  const today = todayISO(zone);
  const [dateFrom, setFrom] = useState("");
  const [dateTo, setTo] = useState("");
  const from = dateFrom || today.slice(0, 7) + "-01";
  const to = dateTo || today;
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof fetchPeriodIncome>> | null>(
    null,
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setSummary(null);
    setFailed(false);
    void fetchPeriodIncome(from, to)
      .then((data) => {
        if (active) setSummary(data);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [from, to]);

  const revenue = summary?.revenue ?? [];
  const expenses = summary?.expenses ?? [];
  const sum = (arr: typeof revenue) => arr.reduce((s, r) => s + (r.amount || 0), 0);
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
        {failed && (
          <p role="alert">{from > to ? "تاريخ البداية بعد النهاية" : "تعذّر تحميل قائمة الدخل"}</p>
        )}
        {!failed && !summary && <p role="status">جارٍ تحميل قائمة الدخل…</p>}
        {summary && (
          <div className="space-y-4">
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
              <span className={net >= 0 ? "text-green-600" : "text-red-600"}>
                {formatMoney(net)}
              </span>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

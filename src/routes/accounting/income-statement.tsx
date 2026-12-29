import { useState, useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpLeft } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DateRangePresets } from "@/components/DateRangePresets";
import { ErrorState, LoadingState, PageHeader } from "@/components/PageState";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fetchPeriodIncome } from "@/lib/income-summary";
import { todayISO, useSystemTimezone } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { useTranslation } from "@/lib/i18n";
import { useAuth } from "@/lib/use-auth";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  readOfflineSnapshot,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";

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

  const { session } = useAuth();
  const userId = session?.user.id;
  useEffect(() => {
    let active = true;
    const cacheKey = `accounting-income:${from}:${to}`;
    const load = async () => {
      const cached = await readOfflineSnapshot<Awaited<ReturnType<typeof fetchPeriodIncome>>>(
        userId,
        cacheKey,
      );
      if (!active) return;
      if (cached) {
        setSummary(cached);
        setFailed(false);
      } else {
        setSummary(null);
        setFailed(false);
      }
      if (isBrowserOffline()) {
        if (!cached) setFailed(true);
        return;
      }
      try {
        const data = await fetchPeriodIncome(from, to);
        if (!active) return;
        setSummary(data);
        setFailed(false);
        void writeOfflineSnapshot(userId, cacheKey, data);
      } catch (err) {
        if (active && (!cached || !isOfflineNetworkError(err))) setFailed(true);
      }
    };
    void load();
    const onOnline = () => void load();
    window.addEventListener("online", onOnline);
    return () => {
      active = false;
      window.removeEventListener("online", onOnline);
    };
  }, [from, to, userId]);

  const revenue = summary?.revenue ?? [];
  const expenses = summary?.expenses ?? [];
  const sum = (arr: typeof revenue) => arr.reduce((s, r) => s + (r.amount || 0), 0);
  const totalRevenue = sum(revenue);
  const totalExpenses = sum(expenses);
  const net = totalRevenue - totalExpenses;

  return (
    <AppShell title={t("incomeStatement")}>
      <div className="space-y-5 p-4">
        <PageHeader title={t("incomeStatement")} />
        <div className="space-y-3 rounded-xl border border-border bg-card p-3.5">
          <DateRangePresets
            from={from}
            to={to}
            onChange={(nextFrom, nextTo) => {
              setFrom(nextFrom);
              setTo(nextTo);
            }}
          />
          <div className="flex flex-wrap gap-3">
            <div className="space-y-1">
              <Label>{t("fromDate")}</Label>
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>{t("toDate")}</Label>
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>
        </div>
        {failed && (
          <ErrorState
            message={from > to ? "تاريخ البداية بعد النهاية" : "تعذّر تحميل قائمة الدخل"}
          />
        )}
        {!failed && !summary && <LoadingState label="جارٍ تحميل قائمة الدخل…" />}
        {summary && (
          <div className="space-y-4">
            <div className="space-y-2 rounded-xl border border-border bg-card p-4">
              <h3 className="font-bold">{t("revenue")}</h3>
              {revenue.length === 0 ? (
                <p className="text-sm text-muted-foreground">لا توجد إيرادات في هذه الفترة</p>
              ) : (
                <div className="divide-y divide-border">
                  {revenue.map((r) => (
                    <Link
                      key={r.id}
                      to="/accounting/general-ledger"
                      search={{ page: 1, from, to, account: r.code, account_type: "" }}
                      className="group flex justify-between rounded px-1.5 py-2 text-sm transition-colors hover:bg-muted/40"
                    >
                      <span className="inline-flex items-center gap-1.5 group-hover:text-primary">
                        <span className="font-mono text-muted-foreground">{r.code}</span>
                        <span>{r.name_ar}</span>
                        <ArrowUpLeft
                          className="size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-hover:text-primary"
                          aria-hidden="true"
                        />
                      </span>
                      <span className="tabular-nums font-medium">{formatMoney(r.amount ?? 0)}</span>
                    </Link>
                  ))}
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-2 font-bold">
                <span>{t("totalRevenue")}</span>
                <span className="text-success tabular-nums">{formatMoney(totalRevenue)}</span>
              </div>
            </div>
            <div className="space-y-2 rounded-xl border border-border bg-card p-4">
              <h3 className="font-bold">{t("expenses")}</h3>
              {expenses.length === 0 ? (
                <p className="text-sm text-muted-foreground">لا توجد مصروفات في هذه الفترة</p>
              ) : (
                <div className="divide-y divide-border">
                  {expenses.map((e) => (
                    <Link
                      key={e.id}
                      to="/accounting/general-ledger"
                      search={{ page: 1, from, to, account: e.code, account_type: "" }}
                      className="group flex justify-between rounded px-1.5 py-2 text-sm transition-colors hover:bg-muted/40"
                    >
                      <span className="inline-flex items-center gap-1.5 group-hover:text-primary">
                        <span className="font-mono text-muted-foreground">{e.code}</span>
                        <span>{e.name_ar}</span>
                        <ArrowUpLeft
                          className="size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-hover:text-primary"
                          aria-hidden="true"
                        />
                      </span>
                      <span className="tabular-nums font-medium">{formatMoney(e.amount ?? 0)}</span>
                    </Link>
                  ))}
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-2 font-bold">
                <span>{t("totalExpenses")}</span>
                <span className="text-destructive tabular-nums">{formatMoney(totalExpenses)}</span>
              </div>
            </div>
            <div
              className={`flex justify-between rounded-xl border p-4 text-lg font-bold ${
                net >= 0
                  ? "border-success/40 bg-success-soft/50 text-success"
                  : "border-destructive/40 bg-danger-soft/50 text-destructive"
              }`}
            >
              <span>{t("netProfitLoss")}</span>
              <span className="tabular-nums">{formatMoney(net)}</span>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

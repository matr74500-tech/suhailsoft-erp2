import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpLeft, RefreshCw, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ErrorState, LoadingState, PageHeader } from "@/components/PageState";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMoney } from "@/lib/money";
import { useTranslation } from "@/lib/i18n";
import { useAuth } from "@/lib/use-auth";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  offlineActionMessage,
  readOfflineSnapshot,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";

interface PeriodDelta {
  pct: number;
  isUp: boolean;
  isZero: boolean;
}

function PeriodDeltaBadge({
  delta,
  invertColor = false,
}: {
  delta: PeriodDelta;
  invertColor?: boolean;
}) {
  if (delta.isZero) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-normal text-muted-foreground mt-1">
        <Minus className="size-3" /> بدون تغير (30 يوم)
      </span>
    );
  }
  const isPositiveEffect = invertColor ? !delta.isUp : delta.isUp;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold mt-1.5 w-fit ${
        isPositiveEffect ? "bg-success/15 text-success" : "bg-destructive/15 text-destructive"
      }`}
    >
      {delta.isUp ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}
      {delta.isUp ? `+${delta.pct}%` : `-${delta.pct}%`} (مقارنة بـ 30 يوم)
    </span>
  );
}

export const Route = createFileRoute("/accounting/dashboard")({
  head: () => ({
    meta: [
      { title: "لوحة المحاسبة | نظام المخزون الذكي" },
      { name: "description", content: "لوحة المحاسبة وإدارة بياناتها في نظام المخزون الذكي." },
      { property: "og:title", content: "لوحة المحاسبة | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "لوحة المحاسبة وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AccountingDashboardPage,
});

function AccountingDashboardPage() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const userId = session?.user.id;
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [kpis, setKpis] = useState({
    cash: 0,
    bank: 0,
    ar: 0,
    ap: 0,
    revenue: 0,
    expenses: 0,
    net: 0,
    arAging: { b0: 0, b1: 0, b2: 0, b3: 0 },
    apAging: { b0: 0, b1: 0, b2: 0, b3: 0 },
  });
  const [deltas, setDeltas] = useState<{
    revenue: PeriodDelta;
    expenses: PeriodDelta;
    net: PeriodDelta;
  }>({
    revenue: { pct: 0, isUp: false, isZero: true },
    expenses: { pct: 0, isUp: false, isZero: true },
    net: { pct: 0, isUp: false, isZero: true },
  });

  const loadDashboard = useCallback(async () => {
    const cached = await readOfflineSnapshot<{
      kpis: typeof kpis;
      deltas: typeof deltas;
    }>(userId, "accounting-dashboard");
    if (cached) {
      setKpis(cached.kpis);
      setDeltas(cached.deltas);
      setLoadError(null);
      setLoading(false);
    } else {
      setLoading(true);
      setLoadError(null);
    }
    if (isBrowserOffline()) {
      if (!cached) setLoadError(offlineActionMessage("تحميل لوحة المحاسبة"));
      setLoading(false);
      return;
    }
    try {
      const now = Date.now();
      const thirtyDaysMs = 30 * 86400000;
      const t30 = now - thirtyDaysMs;
      const t60 = now - 2 * thirtyDaysMs;

      const [tb, inv, exp] = await Promise.all([
        supabase.from("v_trial_balance").select("*"),
        supabase
          .from("sales_invoices")
          .select("total_yer, posted_at, customer_id, customers(name)")
          .eq("status", "posted"),
        supabase
          .from("general_expenses")
          .select("amount, created_at")
          .gte("created_at", new Date(t60).toISOString()),
      ]);
      if (tb.error) throw tb.error;
      if (inv.error) throw inv.error;

      const balances = tb.data ?? [];
      const cash = balances.find((r) => r.code === "1000")?.net_balance || 0;
      const bank = balances.find((r) => r.code === "1100")?.net_balance || 0;
      const ar = balances.find((r) => r.code === "1200")?.net_balance || 0;
      const ap = balances.find((r) => r.code === "2000")?.net_balance || 0;
      const revenue = balances
        .filter((r) => r.account_type === "revenue")
        .reduce((s, r) => s + (r.net_balance ?? 0), 0);
      const expenses = balances
        .filter((r) => r.account_type === "expense")
        .reduce((s, r) => s + (r.net_balance ?? 0), 0);

      let ar0 = 0,
        ar1 = 0,
        ar2 = 0,
        ar3 = 0;
      let salesCurr = 0;
      let salesPrev = 0;

      (inv.data ?? []).forEach((i) => {
        const t = new Date(i.posted_at ?? 0).getTime();
        const amt = i.total_yer || 0;
        const days = Math.floor((now - t) / 86400000);
        if (days <= 0) ar0 += amt;
        else if (days <= 30) ar1 += amt;
        else if (days <= 60) ar2 += amt;
        else ar3 += amt;

        if (t >= t30) salesCurr += amt;
        else if (t >= t60 && t < t30) salesPrev += amt;
      });

      let expCurr = 0;
      let expPrev = 0;
      (exp.data ?? []).forEach((e) => {
        const t = new Date(e.created_at).getTime();
        const amt = Number(e.amount || 0);
        if (t >= t30) expCurr += amt;
        else if (t >= t60 && t < t30) expPrev += amt;
      });

      const calcPct = (curr: number, prev: number): PeriodDelta => {
        if (prev === 0) {
          return { pct: curr > 0 ? 100 : 0, isUp: curr > 0, isZero: curr === 0 };
        }
        const diff = curr - prev;
        const pct = Math.round((Math.abs(diff) / prev) * 1000) / 10;
        return { pct, isUp: diff > 0, isZero: diff === 0 };
      };

      const nextDeltas = {
        revenue: calcPct(salesCurr, salesPrev),
        expenses: calcPct(expCurr, expPrev),
        net: calcPct(salesCurr - expCurr, salesPrev - expPrev),
      };
      const nextKpis = {
        cash,
        bank,
        ar,
        ap,
        revenue,
        expenses,
        net: revenue - expenses,
        arAging: { b0: ar0, b1: ar1, b2: ar2, b3: ar3 },
        apAging: { b0: 0, b1: 0, b2: 0, b3: 0 },
      };
      setDeltas(nextDeltas);
      setKpis(nextKpis);
      void writeOfflineSnapshot(userId, "accounting-dashboard", {
        kpis: nextKpis,
        deltas: nextDeltas,
      });
    } catch (err) {
      if (!cached || !isOfflineNetworkError(err)) {
        setLoadError(
          isOfflineNetworkError(err)
            ? offlineActionMessage("تحميل لوحة المحاسبة")
            : err instanceof Error
              ? err.message
              : "تعذّر تحميل بيانات لوحة المحاسبة",
        );
      }
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void loadDashboard();
    const onOnline = () => void loadDashboard();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [loadDashboard]);

  return (
    <AppShell title={t("accountingDashboard")}>
      <div className="space-y-5 p-4">
        <PageHeader
          title={t("accountingDashboard")}
          actions={
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadDashboard()}
              disabled={loading}
            >
              <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
              تحديث
            </Button>
          }
        />

        {loading ? (
          <LoadingState label="جارٍ تحميل المؤشرات المحاسبية…" />
        ) : loadError ? (
          <ErrorState message={loadError} onRetry={() => void loadDashboard()} />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Link
                to="/accounting/general-ledger"
                search={{ page: 1, from: "", to: "", account: "1000", account_type: "" }}
                className="group block focus:outline-none"
              >
                <Card className="transition-colors hover:border-primary/45 hover:bg-muted/20">
                  <CardHeader className="flex flex-row items-center justify-between pb-2 text-muted-foreground">
                    <CardTitle className="text-sm font-medium">{t("cashAccount")}</CardTitle>
                    <ArrowUpLeft className="size-3.5 opacity-50 transition-opacity group-hover:opacity-100" />
                  </CardHeader>
                  <CardContent className="text-2xl font-bold tabular-nums">
                    {formatMoney(kpis.cash)}
                  </CardContent>
                </Card>
              </Link>
              <Link
                to="/accounting/general-ledger"
                search={{ page: 1, from: "", to: "", account: "1100", account_type: "" }}
                className="group block focus:outline-none"
              >
                <Card className="transition-colors hover:border-primary/45 hover:bg-muted/20">
                  <CardHeader className="flex flex-row items-center justify-between pb-2 text-muted-foreground">
                    <CardTitle className="text-sm font-medium">{t("bankAccount")}</CardTitle>
                    <ArrowUpLeft className="size-3.5 opacity-50 transition-opacity group-hover:opacity-100" />
                  </CardHeader>
                  <CardContent className="text-2xl font-bold tabular-nums">
                    {formatMoney(kpis.bank)}
                  </CardContent>
                </Card>
              </Link>
              <Link
                to="/accounting/general-ledger"
                search={{ page: 1, from: "", to: "", account: "1200", account_type: "" }}
                className="group block focus:outline-none"
              >
                <Card className="transition-colors hover:border-primary/45 hover:bg-muted/20">
                  <CardHeader className="flex flex-row items-center justify-between pb-2 text-muted-foreground">
                    <CardTitle className="text-sm font-medium">{t("accountsReceivable")}</CardTitle>
                    <ArrowUpLeft className="size-3.5 opacity-50 transition-opacity group-hover:opacity-100" />
                  </CardHeader>
                  <CardContent className="text-2xl font-bold text-info tabular-nums">
                    {formatMoney(kpis.ar)}
                  </CardContent>
                </Card>
              </Link>
              <Link
                to="/accounting/general-ledger"
                search={{ page: 1, from: "", to: "", account: "2000", account_type: "" }}
                className="group block focus:outline-none"
              >
                <Card className="transition-colors hover:border-primary/45 hover:bg-muted/20">
                  <CardHeader className="flex flex-row items-center justify-between pb-2 text-muted-foreground">
                    <CardTitle className="text-sm font-medium">{t("accountsPayable")}</CardTitle>
                    <ArrowUpLeft className="size-3.5 opacity-50 transition-opacity group-hover:opacity-100" />
                  </CardHeader>
                  <CardContent className="text-2xl font-bold text-destructive tabular-nums">
                    {formatMoney(kpis.ap)}
                  </CardContent>
                </Card>
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Link
                to="/accounting/general-ledger"
                search={{ page: 1, from: "", to: "", account: "", account_type: "revenue" }}
                className="group block focus:outline-none"
              >
                <Card className="bg-success-soft/40 transition-colors hover:border-success/50">
                  <CardHeader className="flex flex-row items-center justify-between pb-2 text-success">
                    <CardTitle className="text-sm font-semibold">{t("revenue")}</CardTitle>
                    <ArrowUpLeft className="size-3.5 opacity-50 transition-opacity group-hover:opacity-100" />
                  </CardHeader>
                  <CardContent className="flex flex-col text-2xl font-bold text-success tabular-nums">
                    <span>{formatMoney(kpis.revenue)}</span>
                    <PeriodDeltaBadge delta={deltas.revenue} />
                  </CardContent>
                </Card>
              </Link>
              <Link
                to="/accounting/general-ledger"
                search={{ page: 1, from: "", to: "", account: "", account_type: "expense" }}
                className="group block focus:outline-none"
              >
                <Card className="bg-danger-soft/40 transition-colors hover:border-destructive/50">
                  <CardHeader className="flex flex-row items-center justify-between pb-2 text-destructive">
                    <CardTitle className="text-sm font-semibold">{t("expenses")}</CardTitle>
                    <ArrowUpLeft className="size-3.5 opacity-50 transition-opacity group-hover:opacity-100" />
                  </CardHeader>
                  <CardContent className="flex flex-col text-2xl font-bold text-destructive tabular-nums">
                    <span>{formatMoney(kpis.expenses)}</span>
                    <PeriodDeltaBadge delta={deltas.expenses} invertColor />
                  </CardContent>
                </Card>
              </Link>
              <Link to="/accounting/income-statement" className="group block focus:outline-none">
                <Card className="bg-info-soft/40 transition-colors hover:border-info/50">
                  <CardHeader className="flex flex-row items-center justify-between pb-2 text-info">
                    <CardTitle className="text-sm font-semibold">{t("netProfit")}</CardTitle>
                    <ArrowUpLeft className="size-3.5 opacity-50 transition-opacity group-hover:opacity-100" />
                  </CardHeader>
                  <CardContent className="flex flex-col text-2xl font-bold text-info tabular-nums">
                    <span>{formatMoney(kpis.net)}</span>
                    <PeriodDeltaBadge delta={deltas.net} />
                  </CardContent>
                </Card>
              </Link>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <CardTitle className="text-base">{t("agingReceivable")}</CardTitle>
                  <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
                    <Link to="/accounting/aging">
                      تفاصيل أعمار الديون
                      <ArrowUpLeft className="size-3.5 ms-1" />
                    </Link>
                  </Button>
                </CardHeader>
                <CardContent>
                  <div className="divide-y divide-border text-sm">
                    <Link
                      to="/accounting/aging"
                      className="flex justify-between py-2 transition-colors hover:text-primary"
                    >
                      <span className="text-muted-foreground">{t("notDue")}</span>
                      <span className="font-medium tabular-nums">
                        {formatMoney(kpis.arAging.b0)}
                      </span>
                    </Link>
                    <Link
                      to="/accounting/aging"
                      className="flex justify-between py-2 transition-colors hover:text-primary"
                    >
                      <span className="text-muted-foreground">{t("days1To30")}</span>
                      <span className="font-medium tabular-nums">
                        {formatMoney(kpis.arAging.b1)}
                      </span>
                    </Link>
                    <Link
                      to="/accounting/aging"
                      className="flex justify-between py-2 transition-colors hover:text-primary"
                    >
                      <span className="text-muted-foreground">{t("days31To60")}</span>
                      <span className="font-medium tabular-nums">
                        {formatMoney(kpis.arAging.b2)}
                      </span>
                    </Link>
                    <Link
                      to="/accounting/aging"
                      className="flex justify-between py-2 transition-colors hover:text-primary"
                    >
                      <span className="text-muted-foreground">{t("days90Plus")}</span>
                      <span className="font-medium tabular-nums">
                        {formatMoney(kpis.arAging.b3)}
                      </span>
                    </Link>
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">{t("agingPayable")}</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="divide-y divide-border text-sm">
                    <div className="flex justify-between py-2">
                      <span className="text-muted-foreground">{t("notDue")}</span>
                      <span className="font-medium tabular-nums">
                        {formatMoney(kpis.apAging.b0)}
                      </span>
                    </div>
                    <div className="flex justify-between py-2">
                      <span className="text-muted-foreground">{t("days1To30")}</span>
                      <span className="font-medium tabular-nums">
                        {formatMoney(kpis.apAging.b1)}
                      </span>
                    </div>
                    <div className="flex justify-between py-2">
                      <span className="text-muted-foreground">{t("days31To60")}</span>
                      <span className="font-medium tabular-nums">
                        {formatMoney(kpis.apAging.b2)}
                      </span>
                    </div>
                    <div className="flex justify-between py-2">
                      <span className="text-muted-foreground">{t("days90Plus")}</span>
                      <span className="font-medium tabular-nums">
                        {formatMoney(kpis.apAging.b3)}
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Loader2,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useInventory } from "@/hooks/use-inventory";
import { useAuth } from "@/lib/use-auth";
import { formatMoney } from "@/lib/money";
import { addDaysISO, todayISO, useSystemTimezone } from "@/lib/dates";
import { branchScoped } from "@/lib/branch-scope";
import {
  comparePeriodMetrics,
  computePeriodProfitMetrics,
  findLowMarginProducts,
  type MetricDelta,
} from "@/lib/daily-ops";
import { cn } from "@/lib/utils";

type CompareMode = "day" | "week" | "month";

function getRanges(
  mode: CompareMode,
  today: string,
): {
  current: { from: string; to: string; label: string };
  previous: { from: string; to: string; label: string };
} {
  if (mode === "day") {
    const yesterday = addDaysISO(today, -1);
    return {
      current: { from: today, to: today, label: "اليوم" },
      previous: { from: yesterday, to: yesterday, label: "أمس" },
    };
  }
  if (mode === "week") {
    return {
      current: { from: addDaysISO(today, -6), to: today, label: "آخر 7 أيام" },
      previous: {
        from: addDaysISO(today, -13),
        to: addDaysISO(today, -7),
        label: "الـ 7 أيام السابقة",
      },
    };
  }
  const monthStart = `${today.slice(0, 7)}-01`;
  const prevMonthEnd = addDaysISO(monthStart, -1);
  const prevMonthStart = `${prevMonthEnd.slice(0, 7)}-01`;
  return {
    current: { from: monthStart, to: today, label: "هذا الشهر" },
    previous: { from: prevMonthStart, to: prevMonthEnd, label: "الشهر السابق" },
  };
}

function DeltaBadge({ delta, invert = false }: { delta: MetricDelta; invert?: boolean }) {
  const positive = invert ? delta.diff <= 0 : delta.diff >= 0;
  const Icon = delta.diff >= 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums",
        delta.diff === 0
          ? "bg-muted text-muted-foreground"
          : positive
            ? "bg-success-soft text-success"
            : "bg-danger-soft text-destructive",
      )}
    >
      <Icon className="size-3" aria-hidden="true" />
      {delta.pct !== null
        ? `${Math.abs(delta.pct).toFixed(1)}%`
        : formatMoney(Math.abs(delta.diff))}
    </span>
  );
}

export function ProfitComparisonPanel() {
  const { products = [] } = useInventory();
  const { canField } = useAuth();
  const canCost = canField("cost");
  const tz = useSystemTimezone();
  const today = useMemo(() => todayISO(tz), [tz]);
  const [mode, setMode] = useState<CompareMode>("month");
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const [currentRaw, setCurrentRaw] = useState({
    grossSalesYer: 0,
    returnsYer: 0,
    cogsYer: 0,
    expensesYer: 0,
  });
  const [previousRaw, setPreviousRaw] = useState({
    grossSalesYer: 0,
    returnsYer: 0,
    cogsYer: 0,
    expensesYer: 0,
  });

  const ranges = useMemo(() => getRanges(mode, today), [mode, today]);
  const productCostById = useMemo(
    () => new Map(products.map((p) => [p.id, Number(p.cost) || 0])),
    [products],
  );

  const loadComparison = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    const minDate = ranges.previous.from;
    const maxDate = ranges.current.to;
    try {
      const [invRes, retRes, expRes] = await Promise.all([
        branchScoped((apply) =>
          apply(
            supabase
              .from("sales_invoices")
              .select("id,document_date,total_yer,status")
              .eq("status", "posted")
              .gte("document_date", minDate)
              .lte("document_date", maxDate),
          ),
        ),
        supabase
          .from("sales_returns")
          .select("document_date,total_yer,status")
          .eq("status", "posted")
          .gte("document_date", minDate)
          .lte("document_date", maxDate),
        supabase
          .from("general_expenses")
          .select("expense_date,amount")
          .gte("expense_date", minDate)
          .lte("expense_date", maxDate),
      ]);

      const invoices = invRes.data ?? [];
      const returns = retRes.data ?? [];
      const expenses = expRes.data ?? [];

      const invoiceDateById = new Map<string, string>();
      for (const inv of invoices) invoiceDateById.set(inv.id, inv.document_date);

      let cogsByPeriod = { current: 0, previous: 0 };
      if (canCost && invoices.length > 0) {
        const ids = invoices.map((i) => i.id).slice(0, 500);
        const { data: items } = await supabase
          .from("sales_items")
          .select("id,invoice_id,product_id,quantity")
          .in("invoice_id", ids);
        const lineIds = (items ?? []).map((it) => it.id);
        const snapshotCost = new Map<string, number>();
        if (lineIds.length > 0) {
          const { data: snaps } = await supabase
            .from("sale_line_snapshots")
            .select("line_id,unit_cost")
            .in("line_id", lineIds.slice(0, 1000));
          for (const s of snaps ?? []) snapshotCost.set(s.line_id, Number(s.unit_cost) || 0);
        }
        for (const it of items ?? []) {
          const docDate = invoiceDateById.get(it.invoice_id) ?? "";
          const unitCost = snapshotCost.get(it.id) ?? productCostById.get(it.product_id) ?? 0;
          const cost = (Number(it.quantity) || 0) * unitCost;
          if (docDate >= ranges.current.from && docDate <= ranges.current.to) {
            cogsByPeriod = { ...cogsByPeriod, current: cogsByPeriod.current + cost };
          } else if (docDate >= ranges.previous.from && docDate <= ranges.previous.to) {
            cogsByPeriod = { ...cogsByPeriod, previous: cogsByPeriod.previous + cost };
          }
        }
      }

      const inCurr = (d: string) => d >= ranges.current.from && d <= ranges.current.to;
      const inPrev = (d: string) => d >= ranges.previous.from && d <= ranges.previous.to;

      setCurrentRaw({
        grossSalesYer: invoices
          .filter((i) => inCurr(i.document_date))
          .reduce((s, i) => s + (Number(i.total_yer) || 0), 0),
        returnsYer: returns
          .filter((r) => inCurr(r.document_date))
          .reduce((s, r) => s + (Number(r.total_yer) || 0), 0),
        cogsYer: cogsByPeriod.current,
        expensesYer: expenses
          .filter((e) => inCurr(e.expense_date))
          .reduce((s, e) => s + (Number(e.amount) || 0), 0),
      });
      setPreviousRaw({
        grossSalesYer: invoices
          .filter((i) => inPrev(i.document_date))
          .reduce((s, i) => s + (Number(i.total_yer) || 0), 0),
        returnsYer: returns
          .filter((r) => inPrev(r.document_date))
          .reduce((s, r) => s + (Number(r.total_yer) || 0), 0),
        cogsYer: cogsByPeriod.previous,
        expensesYer: expenses
          .filter((e) => inPrev(e.expense_date))
          .reduce((s, e) => s + (Number(e.amount) || 0), 0),
      });
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [ranges, canCost, productCostById]);

  useEffect(() => {
    void loadComparison();
  }, [loadComparison]);

  const current = useMemo(() => computePeriodProfitMetrics(currentRaw), [currentRaw]);
  const previous = useMemo(() => computePeriodProfitMetrics(previousRaw), [previousRaw]);
  const delta = useMemo(() => comparePeriodMetrics(current, previous), [current, previous]);

  const lowMarginItems = useMemo(
    () => (canCost ? findLowMarginProducts(products, 10) : []),
    [products, canCost],
  );

  return (
    <div className="space-y-5" dir="rtl">
      <section className="rounded-xl border border-border bg-card p-5 shadow-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
              <TrendingUp className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-bold text-foreground">
                تقرير صافي الربح الحقيقي ومقارنة الفترات
              </h2>
              <p className="text-xs text-muted-foreground">
                {ranges.current.label} ({ranges.current.from} إلى {ranges.current.to}) مقابل{" "}
                {ranges.previous.label}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 rounded-xl bg-muted/70 p-1">
              {[
                { id: "day" as const, label: "اليوم / أمس" },
                { id: "week" as const, label: "الأسبوع" },
                { id: "month" as const, label: "الشهر" },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setMode(t.id)}
                  className={cn(
                    "h-8 rounded-lg px-3 text-xs font-bold transition-colors",
                    mode === t.id
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadComparison()}
              disabled={loading}
            >
              {loading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <RefreshCw className="size-4" />
              )}
              تحديث
            </Button>
          </div>
        </div>

        {failed && (
          <div
            role="alert"
            className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-destructive"
          >
            تعذّر تحميل بيانات مقارنة الأرباح.
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>صافي المبيعات</span>
              <DeltaBadge delta={delta.netSales} />
            </div>
            <div dir="ltr" className="text-start text-xl font-bold tabular-nums text-foreground">
              {formatMoney(current.netSalesYer)} ر.ي
            </div>
            <div className="text-[11px] text-muted-foreground tabular-nums">
              {ranges.previous.label}: {formatMoney(previous.netSalesYer)} ر.ي
            </div>
          </div>

          <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>مجمل الربح ({current.grossMarginPct}%)</span>
              <DeltaBadge delta={delta.grossProfit} />
            </div>
            <div dir="ltr" className="text-start text-xl font-bold tabular-nums text-success">
              {canCost ? `${formatMoney(current.grossProfitYer)} ر.ي` : "—"}
            </div>
            <div className="text-[11px] text-muted-foreground tabular-nums">
              تكلفة البضاعة: {canCost ? `${formatMoney(current.cogsYer)} ر.ي` : "مخفية"}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>المصروفات التشغيلية</span>
              <DeltaBadge delta={delta.expenses} invert />
            </div>
            <div dir="ltr" className="text-start text-xl font-bold tabular-nums text-destructive">
              {formatMoney(current.expensesYer)} ر.ي
            </div>
            <div className="text-[11px] text-muted-foreground tabular-nums">
              {ranges.previous.label}: {formatMoney(previous.expensesYer)} ر.ي
            </div>
          </div>

          <div className="rounded-xl border border-primary/30 bg-secondary/35 p-4 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-primary">
              <span>صافي الربح ({current.netMarginPct}%)</span>
              <DeltaBadge delta={delta.netProfit} />
            </div>
            <div
              dir="ltr"
              className={cn(
                "text-start text-2xl font-extrabold tabular-nums",
                current.netProfitYer >= 0 ? "text-primary" : "text-destructive",
              )}
            >
              {canCost ? `${formatMoney(current.netProfitYer)} ر.ي` : "—"}
            </div>
            <div className="text-[11px] text-muted-foreground tabular-nums">
              {ranges.previous.label}: {canCost ? `${formatMoney(previous.netProfitYer)} ر.ي` : "—"}
            </div>
          </div>
        </div>
      </section>

      {canCost && (
        <section className="rounded-xl border border-border bg-card p-5 shadow-card space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="size-5 text-warning-foreground" aria-hidden="true" />
            <div>
              <h3 className="font-bold text-foreground">
                تنبيه الأصناف بأقل من التكلفة أو بهامش ربح ضعيف ({lowMarginItems.length})
              </h3>
              <p className="text-xs text-muted-foreground">
                أصناف هامش ربحها أقل من 10% أو سعر بيعها أقل من التكلفة المسجّلة
              </p>
            </div>
          </div>

          {lowMarginItems.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-5 text-center text-xs text-muted-foreground">
              ممتاز! جميع الأصناف المسعّرة تحقق هامش ربح أعلى من 10%.
            </p>
          ) : (
            <div className="divide-y divide-border rounded-xl border border-border overflow-hidden max-h-80 overflow-y-auto">
              {lowMarginItems.slice(0, 30).map((item) => (
                <div
                  key={item.id}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm",
                    item.belowCost ? "bg-danger-soft/45" : "bg-warning-soft/35",
                  )}
                >
                  <div className="font-semibold text-foreground">{item.name}</div>
                  <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
                    <span className="text-muted-foreground">
                      التكلفة: <strong className="text-foreground">{formatMoney(item.cost)}</strong>
                    </span>
                    <span className="text-muted-foreground">
                      البيع: <strong className="text-foreground">{formatMoney(item.price)}</strong>
                    </span>
                    <span
                      className={cn(
                        "rounded-md px-2 py-0.5 font-bold",
                        item.belowCost
                          ? "bg-destructive text-destructive-foreground"
                          : "bg-warning text-warning-foreground",
                      )}
                    >
                      {item.belowCost ? `خسارة (${item.marginPct}%)` : `هامش ${item.marginPct}%`}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

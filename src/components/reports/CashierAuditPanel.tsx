import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Award, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/use-auth";
import { formatMoney } from "@/lib/money";
import { addDaysISO, todayISO, useSystemTimezone } from "@/lib/dates";
import { branchScoped } from "@/lib/branch-scope";
import {
  computeCashierPerformance,
  type AuditInvoiceInput,
  type AuditReturnInput,
  type AuditShiftInput,
} from "@/lib/phase4-ops";
import { cn } from "@/lib/utils";

type RangePreset = "today" | "week" | "month";

export function CashierAuditPanel() {
  const { can } = useAuth();
  const tz = useSystemTimezone();
  const [preset, setPreset] = useState<RangePreset>("month");
  const [loading, setLoading] = useState(false);
  const [invoices, setInvoices] = useState<AuditInvoiceInput[]>([]);
  const [returns, setReturns] = useState<AuditReturnInput[]>([]);
  const [shifts, setShifts] = useState<AuditShiftInput[]>([]);
  const [profileNames, setProfileNames] = useState<Map<string, string>>(new Map());

  const range = useMemo(() => {
    const today = todayISO(tz);
    if (preset === "today") return { from: today, to: today };
    if (preset === "week") return { from: addDaysISO(today, -6), to: today };
    return { from: `${today.slice(0, 7)}-01`, to: today };
  }, [preset, tz]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const fromIso = `${range.from}T00:00:00Z`;
      const toIso = `${addDaysISO(range.to, 1)}T00:00:00Z`;
      const [invRes, retRes, shiftRes, profRes] = await Promise.all([
        branchScoped((apply) =>
          apply(
            supabase
              .from("sales_invoices")
              .select("created_by,total_yer,discount_yer,status")
              .eq("status", "posted")
              .gte("document_date", range.from)
              .lte("document_date", range.to)
              .limit(2000),
          ),
        ),
        supabase
          .from("sales_returns")
          .select("created_by,total_yer,status")
          .eq("status", "posted")
          .gte("document_date", range.from)
          .lte("document_date", range.to)
          .limit(1000),
        supabase
          .from("cash_shifts")
          .select("opened_by,closed_by,status,difference")
          .eq("status", "closed")
          .gte("opened_at", fromIso)
          .lt("opened_at", toIso)
          .limit(500),
        can("admin")
          ? supabase.from("profiles").select("id,full_name,username").limit(200)
          : Promise.resolve({
              data: [] as Array<{ id: string; full_name: string | null; username: string }>,
            }),
      ]);

      setInvoices(invRes.data ?? []);
      setReturns(retRes.data ?? []);
      setShifts(shiftRes.data ?? []);

      const map = new Map<string, string>();
      for (const p of profRes.data ?? []) {
        map.set(p.id, (p.full_name || p.username || "").trim() || p.username);
      }
      setProfileNames(map);
    } finally {
      setLoading(false);
    }
  }, [range, can]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(
    () => computeCashierPerformance(invoices, returns, shifts, profileNames),
    [invoices, returns, shifts, profileNames],
  );

  const summary = useMemo(
    () => ({
      totalSales: rows.reduce((s, r) => s + r.netSales, 0),
      totalInvoices: rows.reduce((s, r) => s + r.invoiceCount, 0),
      totalDiscrepancies: rows.reduce((s, r) => s + r.discrepancyShifts, 0),
      totalVariance: rows.reduce((s, r) => s + r.totalVarianceYer, 0),
    }),
    [rows],
  );

  return (
    <section
      className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-card"
      dir="rtl"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
            <Award className="size-4 text-primary" />
            أداء الكاشيرين ومراجعة فروقات الورديات
          </h2>
          <p className="text-xs text-muted-foreground">
            مقارنة صافي المبيعات والمرتجعات وفروقات الصندوق لكل مستخدم من {range.from} إلى{" "}
            {range.to}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs">
            {(
              [
                ["today", "اليوم"],
                ["week", "آخر 7 أيام"],
                ["month", "هذا الشهر"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPreset(id)}
                className={cn(
                  "rounded-md px-3 py-1 font-semibold transition-colors",
                  preset === id
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            onClick={() => void load()}
            disabled={loading}
            aria-label="تحديث أداء الكاشيرين"
          >
            {loading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-border bg-muted/30 p-3">
          <div className="text-xs text-muted-foreground">إجمالي صافي المبيعات</div>
          <div className="mt-1 text-lg font-bold text-primary tabular-nums">
            {formatMoney(summary.totalSales)}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-muted/30 p-3">
          <div className="text-xs text-muted-foreground">عدد الفواتير المرحلة</div>
          <div className="mt-1 text-lg font-bold tabular-nums">{summary.totalInvoices}</div>
        </div>
        <div className="rounded-lg border border-border bg-muted/30 p-3">
          <div className="text-xs text-muted-foreground">ورديات بها فرق صندوق</div>
          <div
            className={cn(
              "mt-1 text-lg font-bold tabular-nums",
              summary.totalDiscrepancies > 0 ? "text-destructive" : "text-success",
            )}
          >
            {summary.totalDiscrepancies}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-muted/30 p-3">
          <div className="text-xs text-muted-foreground">صافي الفروقات (ر.ي)</div>
          <div
            dir="ltr"
            className={cn(
              "mt-1 text-end text-lg font-bold tabular-nums",
              Math.abs(summary.totalVariance) > 0.01 ? "text-destructive" : "text-success",
            )}
          >
            {formatMoney(summary.totalVariance)}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="p-8 text-center text-sm text-muted-foreground">جارٍ تحليل الأداء…</div>
      ) : rows.length === 0 ? (
        <div className="p-8 text-center text-sm text-muted-foreground">
          لا توجد عمليات بيع أو ورديات مغلقة خلال هذه الفترة.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[680px] text-xs [&_th]:bg-muted/45 [&_th]:px-3 [&_th]:py-2.5 [&_th]:text-start [&_td]:px-3 [&_td]:py-2.5">
            <thead>
              <tr className="border-b border-border">
                <th>الكاشير / المستخدم</th>
                <th className="text-center">الفواتير</th>
                <th className="text-end">متوسط الفاتورة</th>
                <th className="text-end">المرتجعات</th>
                <th className="text-end">صافي المبيعات</th>
                <th className="text-center">الورديات</th>
                <th className="text-end">فروقات الصندوق</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border tabular-nums">
              {rows.map((row) => (
                <tr key={row.operatorId} className="hover:bg-muted/25">
                  <td className="font-semibold text-foreground">{row.operatorLabel}</td>
                  <td className="text-center">{row.invoiceCount}</td>
                  <td className="text-end">{formatMoney(row.averageTicket)}</td>
                  <td
                    className={cn(
                      "text-end",
                      row.returnsTotal > 0 ? "text-warning-foreground" : "text-muted-foreground",
                    )}
                  >
                    {row.returnCount > 0
                      ? `${formatMoney(row.returnsTotal)} (${row.returnCount})`
                      : "—"}
                  </td>
                  <td className="text-end font-bold text-primary">{formatMoney(row.netSales)}</td>
                  <td className="text-center">{row.shiftCount}</td>
                  <td className="text-end">
                    {row.shiftCount === 0 ? (
                      <span className="text-muted-foreground">—</span>
                    ) : row.discrepancyShifts === 0 ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-success">
                        <ShieldCheck className="size-3.5" />
                        مطابق
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-bold text-destructive">
                        <AlertTriangle className="size-3.5" />
                        <span dir="ltr">{formatMoney(row.totalVarianceYer)}</span>
                        <span className="text-[10px] font-normal">
                          ({row.discrepancyShifts} وردية)
                        </span>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

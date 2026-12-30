import { useCallback, useEffect, useMemo, useState } from "react";
import { ClipboardList, Loader2, RefreshCw, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney } from "@/lib/money";
import { addDaysISO, todayISO, useSystemTimezone } from "@/lib/dates";
import { branchScoped } from "@/lib/branch-scope";
import { computeDemandForecasts, type ForecastSaleItemInput } from "@/lib/phase4-ops";
import type { ReorderItemForPo } from "@/lib/daily-ops";
import { cn } from "@/lib/utils";

interface DemandForecastPanelProps {
  products: Array<{
    id: string;
    name: string;
    code?: string | null;
    unit?: string | null;
    cost?: number | null;
    reorder_level?: number | null;
  }>;
  defaultWarehouseId: string;
  getStock: (productId: string) => number;
  canSeeCost?: boolean;
  onCreateGroupedPo?: (reorders: ReorderItemForPo[]) => void;
}

const RISK_META = {
  critical: { label: "حرج", className: "bg-destructive/15 text-destructive" },
  warning: { label: "متابعة", className: "bg-warning-soft text-warning-foreground" },
  healthy: { label: "آمن", className: "bg-success/15 text-success" },
  idle: { label: "راكد", className: "bg-muted text-muted-foreground" },
} as const;

export function DemandForecastPanel({
  products = [],
  defaultWarehouseId,
  getStock,
  canSeeCost = true,
  onCreateGroupedPo,
}: DemandForecastPanelProps) {
  const tz = useSystemTimezone();
  const [windowDays, setWindowDays] = useState<30 | 90>(30);
  const [targetCoverDays, setTargetCoverDays] = useState<14 | 30 | 60>(30);
  const [loading, setLoading] = useState(false);
  const [salesItems, setSalesItems] = useState<ForecastSaleItemInput[]>([]);

  const loadVelocity = useCallback(async () => {
    setLoading(true);
    try {
      const today = todayISO(tz);
      const fromDate = addDaysISO(today, -windowDays);
      const { data: invoices } = await branchScoped((apply) =>
        apply(
          supabase
            .from("sales_invoices")
            .select("id")
            .eq("status", "posted")
            .gte("document_date", fromDate)
            .lte("document_date", today)
            .limit(1000),
        ),
      );
      const invoiceIds = (invoices ?? []).map((inv) => inv.id);
      if (invoiceIds.length === 0) {
        setSalesItems([]);
        return;
      }
      const chunks: string[][] = [];
      for (let i = 0; i < invoiceIds.length; i += 200) {
        chunks.push(invoiceIds.slice(i, i + 200));
      }
      const allItems: ForecastSaleItemInput[] = [];
      for (const chunk of chunks) {
        const { data } = await supabase
          .from("sales_items")
          .select("product_id,quantity")
          .in("invoice_id", chunk)
          .limit(2000);
        if (data) {
          for (const row of data) {
            allItems.push({
              product_id: row.product_id,
              quantity: Number(row.quantity) || 0,
            });
          }
        }
      }
      setSalesItems(allItems);
    } finally {
      setLoading(false);
    }
  }, [tz, windowDays]);

  useEffect(() => {
    void loadVelocity();
  }, [loadVelocity]);

  const rows = useMemo(
    () =>
      computeDemandForecasts(products, salesItems, getStock, windowDays, targetCoverDays).filter(
        (r) => r.suggestedQty > 0 || r.soldInWindow > 0,
      ),
    [products, salesItems, getStock, windowDays, targetCoverDays],
  );

  const actionable = useMemo(() => rows.filter((r) => r.suggestedQty > 0), [rows]);
  const estimatedBudget = useMemo(
    () => actionable.reduce((sum, r) => sum + r.estimatedCost, 0),
    [actionable],
  );

  return (
    <section
      aria-label="توقع الطلب واقتراح كميات التوريد الذكية"
      className="mb-4 overflow-hidden rounded-xl border border-border bg-card shadow-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/25 p-3.5">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
            <TrendingUp className="size-4 text-primary" />
            توقع الطلب واقتراح كميات التوريد الذكية
          </h2>
          <p className="text-xs text-muted-foreground tabular-nums">
            {actionable.length} صنف يحتاج توريد لتغطية {targetCoverDays} يوماً
            {canSeeCost && actionable.length > 0 && (
              <>
                {" "}
                · التكلفة التقديرية:{" "}
                <strong className="text-foreground">{formatMoney(estimatedBudget)}</strong>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex rounded-lg border border-border bg-background p-0.5 text-xs">
            {([30, 90] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setWindowDays(d)}
                className={cn(
                  "rounded-md px-2.5 py-1 font-semibold transition-colors",
                  windowDays === d
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                آخر {d} يوم
              </button>
            ))}
          </div>
          <select
            aria-label="مدة التغطية المستهدفة"
            value={targetCoverDays}
            onChange={(e) => setTargetCoverDays(Number(e.target.value) as 14 | 30 | 60)}
            className="h-8 rounded-lg border border-border bg-background px-2 text-xs font-medium"
          >
            <option value={14}>تغطية 14 يوم</option>
            <option value={30}>تغطية 30 يوم</option>
            <option value={60}>تغطية 60 يوم</option>
          </select>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            onClick={() => void loadVelocity()}
            disabled={loading}
            aria-label="تحديث التوقعات"
          >
            {loading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
          </Button>
          {onCreateGroupedPo && actionable.length > 0 && defaultWarehouseId && (
            <Button
              type="button"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={() =>
                onCreateGroupedPo(
                  actionable.map((r) => ({
                    id: `forecast-${r.productId}`,
                    product_id: r.productId,
                    warehouse_id: defaultWarehouseId,
                    quantity: r.suggestedQty,
                  })),
                )
              }
            >
              <ClipboardList className="size-3.5" />
              إنشاء أوامر شراء مقترحة ({actionable.length})
            </Button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="p-6 text-center text-xs text-muted-foreground">جارٍ تحليل سرعة البيع…</div>
      ) : rows.length === 0 ? (
        <div className="p-6 text-center text-xs text-muted-foreground">
          لا توجد حركة مبيعات كافية في هذه الفترة لاقتراح كميات توريد.
        </div>
      ) : (
        <div className="max-h-72 overflow-auto">
          <table className="w-full text-xs [&_th]:bg-muted/40 [&_th]:px-3 [&_th]:py-2 [&_th]:text-start [&_td]:px-3 [&_td]:py-2">
            <thead>
              <tr className="border-b border-border">
                <th>الصنف</th>
                <th className="text-center">المتوفر</th>
                <th className="text-center">مباع ({windowDays} يوم)</th>
                <th className="text-center">البيع اليومي</th>
                <th className="text-center">يكفي لـ</th>
                <th className="text-center">المقترح طلبه</th>
                <th className="text-center">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border tabular-nums">
              {rows.slice(0, 25).map((r) => {
                const risk = RISK_META[r.risk];
                return (
                  <tr key={r.productId} className="hover:bg-muted/25">
                    <td className="font-semibold text-foreground">{r.productName}</td>
                    <td className="text-center">
                      {r.currentStock} {r.unit}
                    </td>
                    <td className="text-center text-muted-foreground">{r.soldInWindow}</td>
                    <td className="text-center">{r.dailyVelocity.toFixed(2)}</td>
                    <td className="text-center">
                      {r.daysOfCover !== null ? `${r.daysOfCover} يوم` : "—"}
                    </td>
                    <td className="text-center font-bold text-primary">
                      {r.suggestedQty > 0 ? `${r.suggestedQty} ${r.unit}` : "—"}
                    </td>
                    <td className="text-center">
                      <span
                        className={cn(
                          "inline-block rounded px-2 py-0.5 text-[11px] font-bold",
                          risk.className,
                        )}
                      >
                        {risk.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

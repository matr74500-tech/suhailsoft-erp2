import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, Loader2, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney } from "@/lib/money";
import { computeSupplierPriceComparisons, type PurchaseHistoryEntry } from "@/lib/phase5-ops";
import { cn } from "@/lib/utils";

interface PurchasePriceComparePanelProps {
  products: Array<{ id: string; name: string }>;
  onSelectSupplier?: (supplierName: string) => void;
}

export function PurchasePriceComparePanel({
  products,
  onSelectSupplier,
}: PurchasePriceComparePanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [onlyAlerts, setOnlyAlerts] = useState(false);
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<PurchaseHistoryEntry[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const { data: invoices, error: invErr } = await supabase
          .from("purchase_invoices")
          .select("id,supplier,created_at")
          .order("created_at", { ascending: false })
          .limit(120);
        if (invErr) throw invErr;
        if (!invoices || invoices.length === 0) {
          if (active) setHistory([]);
          return;
        }
        const invMap = new Map(
          invoices.map((inv) => [
            inv.id,
            { supplier: inv.supplier?.trim() || "مورد غير محدد", date: inv.created_at },
          ]),
        );
        const { data: items, error: itemErr } = await supabase
          .from("purchase_items")
          .select("invoice_id,product_id,cost")
          .in(
            "invoice_id",
            invoices.map((i) => i.id),
          );
        if (itemErr) throw itemErr;
        const rows: PurchaseHistoryEntry[] = [];
        for (const item of items ?? []) {
          const meta = invMap.get(item.invoice_id);
          if (!meta) continue;
          rows.push({
            productId: item.product_id,
            supplier: meta.supplier,
            cost: Number(item.cost || 0),
            date: meta.date,
          });
        }
        if (active) setHistory(rows);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "تعذر تحميل سجل أسعار المشتريات");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const productNames = useMemo(() => new Map(products.map((p) => [p.id, p.name])), [products]);

  const comparisons = useMemo(
    () => computeSupplierPriceComparisons(history, productNames, 5),
    [history, productNames],
  );

  const alertCount = comparisons.filter((c) => c.hasIncreaseAlert).length;
  const displayed = onlyAlerts ? comparisons.filter((c) => c.hasIncreaseAlert) : comparisons;

  return (
    <section
      aria-label="مقارنة أسعار الشراء وتنبيهات الموردين"
      className="rounded-xl border border-warning/35 bg-card p-4 shadow-card space-y-3"
      dir="rtl"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-2 text-start"
          aria-expanded={expanded}
        >
          <span
            className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-warning-soft text-warning-foreground"
            aria-hidden="true"
          >
            <TrendingUp className="size-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-foreground">
              مقارنة أسعار الشراء وتنبيهات الموردين
            </h2>
            <p className="text-xs text-muted-foreground tabular-nums">
              {loading
                ? "جارٍ تحليل سجل المشتريات…"
                : `${comparisons.length} صنف محلّل · ${alertCount} تنبيه ارتفاع سعر (+5% أو أكثر)`}
            </p>
          </div>
          {expanded ? (
            <ChevronUp className="size-4 text-muted-foreground" aria-hidden="true" />
          ) : (
            <ChevronDown className="size-4 text-muted-foreground" aria-hidden="true" />
          )}
        </button>

        {expanded && alertCount > 0 && (
          <Button
            type="button"
            size="sm"
            variant={onlyAlerts ? "default" : "outline"}
            onClick={() => setOnlyAlerts((v) => !v)}
          >
            <AlertTriangle className="size-3.5" aria-hidden="true" />
            {onlyAlerts ? "عرض الكل" : `الارتفاعات فقط (${alertCount})`}
          </Button>
        )}
      </div>

      {expanded && (
        <>
          {loading ? (
            <div className="flex items-center justify-center py-6 text-xs text-muted-foreground gap-2">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              جارٍ تحميل مقارنة الموردين…
            </div>
          ) : error ? (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          ) : displayed.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
              لا توجد بيانات مشتريات كافية لعرض مقارنة الأسعار حالياً.
            </p>
          ) : (
            <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-background">
              {displayed.slice(0, 12).map((row) => (
                <div key={row.productId} className="space-y-2 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-foreground">{row.productName}</span>
                      {row.hasIncreaseAlert && row.priceIncreasePercent !== null && (
                        <span className="rounded bg-danger-soft px-1.5 py-0.5 font-semibold text-destructive tabular-nums">
                          ارتفاع +{row.priceIncreasePercent}%
                        </span>
                      )}
                      {row.spreadPercent > 0 && row.suppliers.length > 1 && (
                        <span className="rounded bg-warning-soft px-1.5 py-0.5 font-semibold text-warning-foreground tabular-nums">
                          فرق بين الموردين {row.spreadPercent}%
                        </span>
                      )}
                    </div>
                    <span className="text-muted-foreground tabular-nums">
                      الأرخص: <strong className="text-success">{row.bestSupplier}</strong> (
                      {formatMoney(row.bestCost)} ر.ي)
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {row.suppliers.map((sup) => (
                      <button
                        key={sup.supplier}
                        type="button"
                        onClick={() => onSelectSupplier?.(sup.supplier)}
                        className={cn(
                          "rounded-md border px-2 py-1 text-[11px] transition-colors hover:border-primary",
                          sup.supplier === row.bestSupplier
                            ? "border-success/40 bg-success-soft/60 text-success"
                            : "border-border bg-card text-foreground",
                        )}
                      >
                        <span className="font-semibold">{sup.supplier}</span>:{" "}
                        <span className="tabular-nums">{formatMoney(sup.latestCost)} ر.ي</span>
                        {sup.changePercent !== null && sup.changePercent !== 0 && (
                          <span
                            className={cn(
                              "ms-1 tabular-nums",
                              sup.changePercent > 0 ? "text-destructive" : "text-success",
                            )}
                          >
                            ({sup.changePercent > 0 ? `+${sup.changePercent}` : sup.changePercent}%)
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}

import { useMemo, useState } from "react";
import { ArrowLeftRight, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  computeSmartTransferSuggestions,
  type BalancerMinimum,
  type BalancerProduct,
  type BalancerWarehouse,
  type SmartTransferSuggestion,
} from "@/lib/phase5-ops";
import { cn } from "@/lib/utils";

interface SmartTransferBalancerPanelProps {
  products: BalancerProduct[];
  warehouses: BalancerWarehouse[];
  minimums: BalancerMinimum[];
  qty: (productId: string, warehouseId: string) => number;
  onApplySuggestion: (suggestion: SmartTransferSuggestion) => void;
}

export function SmartTransferBalancerPanel({
  products,
  warehouses,
  minimums,
  qty,
  onApplySuggestion,
}: SmartTransferBalancerPanelProps) {
  const [onlyCritical, setOnlyCritical] = useState(false);

  const suggestions = useMemo(
    () =>
      computeSmartTransferSuggestions(products, warehouses, minimums, qty, {
        maxSuggestions: 40,
      }),
    [products, warehouses, minimums, qty],
  );

  const displayed = useMemo(
    () => (onlyCritical ? suggestions.filter((s) => s.priority === "critical") : suggestions),
    [suggestions, onlyCritical],
  );

  const criticalCount = suggestions.filter((s) => s.priority === "critical").length;

  return (
    <section
      aria-label="موازن التحويل الذكي بين المخازن"
      className="rounded-xl border border-primary/25 bg-card p-4 shadow-card space-y-3"
      dir="rtl"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
            aria-hidden="true"
          >
            <Sparkles className="size-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-foreground">موازن التحويل الذكي بين المخازن</h2>
            <p className="text-xs text-muted-foreground tabular-nums">
              {suggestions.length} اقتراح تحويل لتعويض النقص من الفائض ({criticalCount} نافد تماماً)
            </p>
          </div>
        </div>
        {criticalCount > 0 && (
          <Button
            type="button"
            size="sm"
            variant={onlyCritical ? "default" : "outline"}
            onClick={() => setOnlyCritical((v) => !v)}
          >
            {onlyCritical ? "عرض كل الاقتراحات" : `النافدة فقط (${criticalCount})`}
          </Button>
        )}
      </div>

      {displayed.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
          توزيع المخزون متوازن حالياً بين المستودعات ولا توجد تحويلات مقترحة.
        </p>
      ) : (
        <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-background">
          {displayed.slice(0, 12).map((item, idx) => (
            <div
              key={`${item.productId}:${item.fromWarehouseId}:${item.toWarehouseId}:${idx}`}
              className="flex flex-wrap items-center justify-between gap-3 p-3 text-xs"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-foreground">{item.productName}</span>
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[11px] font-semibold",
                      item.priority === "critical"
                        ? "bg-danger-soft text-destructive"
                        : "bg-warning-soft text-warning-foreground",
                    )}
                  >
                    {item.priority === "critical" ? "نافد في الوجهة" : "أقل من الحد"}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-muted-foreground tabular-nums">
                  <span>
                    من <strong className="text-foreground">{item.fromWarehouseName}</strong> (متوفر{" "}
                    {item.sourceQty})
                  </span>
                  <ArrowLeftRight className="size-3 shrink-0" aria-hidden="true" />
                  <span>
                    إلى <strong className="text-foreground">{item.toWarehouseName}</strong> (الحالي{" "}
                    {item.targetQty} / الحد {item.targetMin})
                  </span>
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onApplySuggestion(item)}
                className="shrink-0"
              >
                تحويل {item.suggestedQty} {item.unit}
              </Button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

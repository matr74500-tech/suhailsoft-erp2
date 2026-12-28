import { AlertCircle, AlertTriangle, Info } from "lucide-react";
import { PRICE_TIERS } from "@/lib/inventory-utils";
import { evaluatePriceTier, PRICE_TIER_ORDER_LABEL, type PriceTierProduct } from "@/lib/price-tier";
import { cn } from "@/lib/utils";

interface PriceTierHintProps {
  product: PriceTierProduct;
  currentPrice: number;
  activeTier?: string | null;
  factor?: number;
  adjustedByAmount?: boolean;
  className?: string;
}

/**
 * Compact RTL indicator beside cashier price inputs showing the tier hierarchy
 * (سعر خاص ← جملة الجملة ← جملة ← نص جملة ← تجزئة) and alerting on prices
 * below retail or below the special price floor.
 */
export function PriceTierHint({
  product,
  currentPrice,
  activeTier,
  factor = 1,
  adjustedByAmount = false,
  className,
}: PriceTierHintProps) {
  const safeFactor = Number.isFinite(factor) && factor > 0 ? factor : 1;
  const evaluation = evaluatePriceTier(product, currentPrice, safeFactor);

  const tooltipText = [
    `الترتيب: ${PRICE_TIER_ORDER_LABEL}`,
    ...PRICE_TIERS.map((tier) => {
      const raw = Number(product[tier.key] ?? 0);
      if (!Number.isFinite(raw) || raw <= 0) return null;
      const scaled = (raw * safeFactor).toFixed(2);
      return `${tier.label}: ${scaled}${activeTier === tier.key ? " (الحالي)" : ""}`;
    }).filter((line): line is string => line !== null),
  ].join("\n");

  const activeLabel = PRICE_TIERS.find((t) => t.key === activeTier)?.label;

  return (
    <div className={cn("flex flex-wrap items-center gap-1.5 text-[11px] leading-snug", className)}>
      <span
        title={tooltipText}
        aria-label={tooltipText}
        className="inline-flex cursor-help items-center gap-1 text-muted-foreground underline decoration-dotted underline-offset-2"
      >
        <Info className="size-3 shrink-0" aria-hidden="true" />
        <span className="truncate max-w-[14rem]">
          {activeLabel ? `الشريحة: ${activeLabel}` : "تدرّج الأسعار"}
        </span>
      </span>

      {adjustedByAmount && (
        <span className="inline-flex items-center rounded bg-info-soft px-1.5 py-0.5 font-medium text-info">
          حسب المبلغ المستلم
        </span>
      )}

      {evaluation.status === "below_special" && evaluation.message && (
        <span
          role="alert"
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold bg-danger-soft text-destructive tabular-nums"
        >
          <AlertCircle className="size-3 shrink-0" aria-hidden="true" />
          <span>{evaluation.message}</span>
        </span>
      )}

      {evaluation.status === "below_retail" && evaluation.message && (
        <span
          role="status"
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium bg-warning-soft text-warning-foreground tabular-nums"
        >
          <AlertTriangle className="size-3 shrink-0" aria-hidden="true" />
          <span>{evaluation.message}</span>
        </span>
      )}
    </div>
  );
}

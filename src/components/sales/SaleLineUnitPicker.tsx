import { useMemo } from "react";
import { RefreshCw } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  buildLineUnitOptions,
  resolveLineUnitFactor,
  type ExtraUnitDef,
} from "@/lib/sale-unit-switch";
import { cn } from "@/lib/utils";

interface SaleLineUnitPickerProps {
  product: { name: string; unit?: string | null; pack_capacity?: number | null };
  unitName: string;
  extraUnits?: readonly ExtraUnitDef[];
  compact?: boolean;
  onSelectUnit: (unitName: string) => void;
  onCycleUnit?: () => void;
}

export function SaleLineUnitPicker({
  product,
  unitName,
  extraUnits = [],
  compact = false,
  onSelectUnit,
  onCycleUnit,
}: SaleLineUnitPickerProps) {
  const options = useMemo(() => buildLineUnitOptions(product, extraUnits), [product, extraUnits]);
  const currentFactor = resolveLineUnitFactor(product, unitName, extraUnits);

  return (
    <div className="flex min-w-0 items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
      <Select value={unitName} onValueChange={onSelectUnit}>
        <SelectTrigger
          aria-label={`وحدة الصنف ${product.name}`}
          className={cn(
            "bg-card text-xs font-medium",
            compact
              ? "h-7 min-w-0 flex-1 max-w-full px-1.5 text-[11px]"
              : "h-8 w-full min-w-24 px-2",
          )}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((u) => (
            <SelectItem key={u.name} value={u.name} textValue={u.name}>
              <span>{u.name}</span>
              {u.factor !== 1 && (
                <span
                  aria-hidden="true"
                  className="ms-1.5 text-[10px] text-muted-foreground tabular-nums"
                >
                  (×{u.factor})
                </span>
              )}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {onCycleUnit && (
        <button
          type="button"
          onClick={onCycleUnit}
          title="تبديل الوحدة التالية (F7)"
          aria-label={`تبديل وحدة ${product.name}`}
          className={cn(
            "inline-flex shrink-0 items-center justify-center rounded border border-border bg-muted/40 text-muted-foreground transition-colors hover:border-primary/45 hover:bg-primary/10 hover:text-primary",
            compact ? "size-7" : "size-8",
          )}
        >
          <RefreshCw className={compact ? "size-3" : "size-3.5"} />
        </button>
      )}
      {!compact && currentFactor > 1 && (
        <span className="sr-only">معامل التحويل {currentFactor}</span>
      )}
    </div>
  );
}

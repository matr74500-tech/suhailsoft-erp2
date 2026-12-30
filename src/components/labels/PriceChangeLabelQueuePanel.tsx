import { Tags, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import { usePriceChangeLabelQueue } from "@/lib/optional-features";

interface PriceChangeLabelQueuePanelProps {
  userId?: string | null | undefined;
  onAddAllToPrint: (productIds: string[]) => void;
}

export function PriceChangeLabelQueuePanel({
  userId,
  onAddAllToPrint,
}: PriceChangeLabelQueuePanelProps) {
  const { entries, clear, remove } = usePriceChangeLabelQueue(userId);

  if (entries.length === 0) {
    return (
      <section
        aria-label="ملصقات الأسعار المتغيرة"
        className="rounded-xl border border-dashed border-border bg-card p-3 text-xs text-muted-foreground no-print"
        dir="rtl"
      >
        لا توجد أصناف تغيرت أسعارها مؤخراً في قائمة الانتظار. عند تعديل الأسعار في شاشة «تحديث
        الأسعار» ستظهر هنا تلقائياً لطباعة ملصقات الرف.
      </section>
    );
  }

  return (
    <section
      aria-label="ملصقات الأسعار المتغيرة"
      className="rounded-xl border border-primary/35 bg-card p-4 shadow-card space-y-3 no-print"
      dir="rtl"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Tags className="size-4 text-primary" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-bold text-foreground">
              أصناف تغيّرت أسعارها مؤخراً ({entries.length})
            </h2>
            <p className="text-xs text-muted-foreground">
              أضفها دفعة واحدة لطباعة ملصقات الرف الجديدة.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            onClick={() => onAddAllToPrint([...new Set(entries.map((e) => e.productId))])}
          >
            إضافة الكل للطباعة
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={clear}>
            <Trash2 className="size-3.5" aria-hidden="true" />
            مسح القائمة
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {entries.map((item) => (
          <div
            key={`${item.productId}:${item.tier}`}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs"
          >
            <span className="font-semibold text-foreground">{item.name}</span>
            <span className="text-muted-foreground tabular-nums">
              {formatMoney(item.oldPrice)} ←{" "}
              <strong className="text-primary">{formatMoney(item.newPrice)}</strong>
            </span>
            <button
              type="button"
              onClick={() => remove(item.productId)}
              aria-label={`إزالة ${item.name} من قائمة الملصقات`}
              className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

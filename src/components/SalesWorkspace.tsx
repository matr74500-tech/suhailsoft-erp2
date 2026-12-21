import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { FileText, Zap, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";

export function SalesDocumentHeader({
  mode,
  status,
  actions,
}: {
  mode: "quick" | "invoice";
  status?: ReactNode;
  actions?: ReactNode;
}) {
  const Icon = mode === "quick" ? Zap : FileText;
  return (
    <header className="space-y-3 rounded-xl border bg-card p-3 shadow-card sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Icon className="size-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-muted-foreground">المبيعات</div>
            <h1 className="text-xl font-bold sm:text-2xl">
              {mode === "quick" ? "المبيعات السريعة" : "فاتورة مبيعات مفصّلة"}
            </h1>
          </div>
          {status}
        </div>
        <nav aria-label="نوع فاتورة المبيعات" className="flex flex-wrap gap-2">
          <Button asChild variant={mode === "quick" ? "default" : "outline"}>
            <Link to="/sales/quick" search={{ view: "pos" }}>
              <Zap />
              بيع سريع
            </Link>
          </Button>
          <Button asChild variant={mode === "invoice" ? "default" : "outline"}>
            <Link to="/sales/invoice" search={{ view: "invoice" }}>
              <FileText />
              فاتورة مفصّلة
            </Link>
          </Button>
        </nav>
      </div>
      {actions && (
        <div className="flex flex-wrap items-center justify-between gap-3">{actions}</div>
      )}
    </header>
  );
}

export function SalesTotals({
  subtotal,
  discount,
  tax,
  total,
  count,
}: {
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  count: number;
}) {
  const amount = (value: number) =>
    value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <section aria-label="ملخص الفاتورة" className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <Receipt className="size-5 text-primary" />
          ملخص الفاتورة
        </h2>
        <span className="text-sm text-muted-foreground">{count} أصناف</span>
      </div>
      <dl className="space-y-3 text-sm">
        <div className="flex justify-between gap-3">
          <dt>مجموع الأصناف</dt>
          <dd dir="ltr" className="font-bold tabular-nums">
            {amount(subtotal)}
          </dd>
        </div>
        <div className="flex justify-between gap-3 text-success">
          <dt>إجمالي الخصم</dt>
          <dd dir="ltr" className="font-bold tabular-nums">
            −{amount(discount)}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>الضريبة</dt>
          <dd dir="ltr" className="font-bold tabular-nums">
            {amount(tax)}
          </dd>
        </div>
      </dl>
      <div className="border-y border-primary/20 bg-secondary px-4 py-5">
        <div className="mb-2 text-sm font-bold text-secondary-foreground">
          الإجمالي المستحق <span className="font-normal">/ ر.ي</span>
        </div>
        <div
          dir="ltr"
          className="text-start text-3xl font-bold tabular-nums text-primary"
          data-testid="sales-total"
        >
          {amount(total)}
        </div>
      </div>
    </section>
  );
}

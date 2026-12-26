import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { FileText, Zap, Receipt, ScanBarcode } from "lucide-react";

const MODES = [
  {
    id: "pos" as const,
    label: "نقطة البيع",
    title: "نقطة البيع",
    icon: ScanBarcode,
  },
  {
    id: "quick" as const,
    label: "بيع سريع",
    title: "البيع السريع",
    icon: Zap,
  },
  {
    id: "invoice" as const,
    label: "فاتورة مفصّلة",
    title: "فاتورة مبيعات مفصّلة",
    icon: FileText,
  },
];

export function SalesDocumentHeader({
  mode,
  status,
  actions,
}: {
  mode: "pos" | "quick" | "invoice";
  status?: ReactNode;
  actions?: ReactNode;
}) {
  const current = MODES.find((item) => item.id === mode) ?? MODES[1]!;
  const Icon = current.icon;

  return (
    <header className="rounded-lg border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2 sm:px-3.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
            <Icon className="size-4" />
          </div>
          <div className="flex min-w-0 items-baseline gap-2">
            <h1 className="truncate text-base font-semibold leading-tight text-foreground sm:text-lg">
              {current.title}
            </h1>
            <span className="hidden text-xs text-muted-foreground sm:inline">المبيعات</span>
          </div>
          {status && <div className="flex items-center gap-1.5 text-xs">{status}</div>}
        </div>

        <nav
          aria-label="نوع فاتورة المبيعات"
          className="inline-flex shrink-0 items-center rounded-md border border-border/70 bg-muted/60 p-0.5"
        >
          {MODES.map((item) => {
            const active = item.id === mode;
            const ItemIcon = item.icon;
            const activeCls =
              item.id === "pos"
                ? "bg-primary text-primary-foreground shadow-xs"
                : item.id === "quick"
                  ? "bg-success text-success-foreground shadow-xs"
                  : "bg-info text-primary-foreground shadow-xs";
            const cls = active
              ? `inline-flex h-7 items-center gap-1.5 rounded-[5px] px-2.5 text-xs font-semibold transition-colors ${activeCls}`
              : "inline-flex h-7 items-center gap-1.5 rounded-[5px] px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-card/80 hover:text-foreground";
            const content = (
              <>
                <ItemIcon className="size-3.5" />
                <span>{item.label}</span>
              </>
            );
            if (item.id === "pos") {
              return (
                <Link
                  key={item.id}
                  to="/sales/pos"
                  search={{ view: "pos" }}
                  aria-current={active ? "page" : undefined}
                  className={cls}
                >
                  {content}
                </Link>
              );
            }
            if (item.id === "quick") {
              return (
                <Link
                  key={item.id}
                  to="/sales/quick"
                  search={{ view: "pos" }}
                  aria-current={active ? "page" : undefined}
                  className={cls}
                >
                  {content}
                </Link>
              );
            }
            return (
              <Link
                key={item.id}
                to="/sales/invoice"
                search={{ view: "invoice" }}
                aria-current={active ? "page" : undefined}
                className={cls}
              >
                {content}
              </Link>
            );
          })}
        </nav>
      </div>

      {actions && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-muted/20 px-3 py-1.5 sm:px-3.5">
          {actions}
        </div>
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
    <section aria-label="ملخص الفاتورة" className="space-y-2.5">
      <div className="flex items-center justify-between border-b border-border/70 pb-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <Receipt className="size-4 text-primary" />
          ملخص الفاتورة
        </h2>
        <span className="text-xs font-medium text-muted-foreground tabular-nums">
          {count} {count === 1 ? "صنف" : "أصناف"}
        </span>
      </div>
      <dl className="divide-y divide-border/50 text-xs">
        <div className="flex items-center justify-between gap-3 py-1.5">
          <dt className="text-muted-foreground">مجموع الأصناف</dt>
          <dd dir="ltr" className="font-semibold text-foreground tabular-nums">
            {amount(subtotal)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-3 py-1.5">
          <dt className="text-muted-foreground">إجمالي الخصم</dt>
          <dd
            dir="ltr"
            className={`font-semibold tabular-nums ${discount > 0 ? "text-success" : "text-muted-foreground"}`}
          >
            {discount > 0 ? `−${amount(discount)}` : "0.00"}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-3 py-1.5">
          <dt className="text-muted-foreground">الضريبة</dt>
          <dd dir="ltr" className="font-semibold text-foreground tabular-nums">
            {amount(tax)}
          </dd>
        </div>
      </dl>
      <div className="rounded-md bg-primary px-3 py-2.5 text-primary-foreground shadow-xs">
        <div className="mb-0.5 flex items-center justify-between text-xs font-medium text-primary-foreground/85">
          <span>الإجمالي المستحق</span>
          <span>ر.ي</span>
        </div>
        <div
          dir="ltr"
          className="text-start text-2xl font-bold leading-tight tracking-tight text-primary-foreground tabular-nums"
          data-testid="sales-total"
        >
          {amount(total)}
        </div>
      </div>
    </section>
  );
}

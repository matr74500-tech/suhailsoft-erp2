import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Users, Wallet, ReceiptText, FileSpreadsheet, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

type FinancePage = "customers" | "cash" | "expenses" | "statements";

const PAGES: {
  id: FinancePage;
  label: string;
  to: "/customers" | "/cash" | "/expenses" | "/account_statements";
  icon: LucideIcon;
}[] = [
  { id: "customers", label: "العملاء والسندات", to: "/customers", icon: Users },
  { id: "cash", label: "الصندوق", to: "/cash", icon: Wallet },
  { id: "expenses", label: "المصروفات", to: "/expenses", icon: ReceiptText },
  { id: "statements", label: "كشوف الحساب", to: "/account_statements", icon: FileSpreadsheet },
];

export function FinancePageHeader({
  page,
  title,
  description,
  actions,
}: {
  page: FinancePage;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  const Icon = PAGES.find((p) => p.id === page)!.icon;
  return (
    <header className="space-y-3 rounded-xl border bg-card p-3 shadow-card sm:p-4 print:hidden">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:flex lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Icon className="size-5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-muted-foreground">العملاء والمالية</div>
            <h1 className="text-xl font-bold sm:text-2xl">{title}</h1>
            <p className="text-sm text-muted-foreground">{description}</p>
          </div>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      <nav aria-label="صفحات العملاء والمالية" className="flex flex-wrap gap-1.5">
        {PAGES.map((p) => (
          <Button
            key={p.id}
            asChild
            variant={p.id === page ? "default" : "outline"}
            className="shrink-0"
          >
            <Link to={p.to} aria-current={p.id === page ? "page" : undefined}>
              <p.icon />
              {p.label}
            </Link>
          </Button>
        ))}
      </nav>
    </header>
  );
}

export function FinanceStat({
  label,
  value,
  tone = "primary",
}: {
  label: string;
  value: ReactNode;
  tone?: "primary" | "warning" | "destructive" | "success";
}) {
  const tones = {
    primary: "border-border bg-card text-primary",
    warning: "border-warning/40 bg-warning-soft/50 text-warning-foreground",
    destructive: "border-destructive/30 bg-danger-soft/40 text-destructive",
    success: "border-success/30 bg-success-soft/40 text-success",
  } as const;
  return (
    <div className={`rounded-lg border p-4 shadow-card ${tones[tone]}`}>
      <div className="text-sm font-bold text-muted-foreground">{label}</div>
      <div className="mt-1 text-3xl font-bold tabular-nums">{value}</div>
    </div>
  );
}

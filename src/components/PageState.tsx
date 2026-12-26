import type { ReactNode } from "react";
import { AlertCircle, Inbox, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  eyebrow?: string;
  actions?: ReactNode;
  className?: string;
}

/** Unified RTL page header with single-elevation border surface and responsive actions. */
export function PageHeader({
  title,
  description,
  icon,
  eyebrow,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <header
      className={cn(
        "flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4",
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        {icon && (
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary">
            {icon}
          </div>
        )}
        <div className="min-w-0">
          {eyebrow && <div className="section-eyebrow">{eyebrow}</div>}
          <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">{title}</h1>
          {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </header>
  );
}

export function LoadingState({
  label = "جارٍ تحميل البيانات…",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex min-h-48 flex-col items-center justify-center gap-3 text-muted-foreground",
        className,
      )}
    >
      <Loader2 className="size-7 animate-spin text-primary" aria-hidden="true" />
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  className,
}: {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="status"
      className={cn(
        "flex min-h-48 flex-col items-center justify-center gap-2.5 rounded-lg border border-dashed border-border bg-card px-4 py-8 text-center",
        className,
      )}
    >
      <div className="text-muted-foreground/70">{icon ?? <Inbox className="size-9" />}</div>
      <h2 className="text-base font-bold text-foreground">{title}</h2>
      {description && <p className="max-w-md text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = "تعذّر تحميل البيانات",
  message,
  onRetry,
  className,
}: {
  title?: string;
  message?: string | null;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex min-h-40 flex-col items-center justify-center gap-2.5 rounded-lg border border-destructive/30 bg-danger-soft px-4 py-6 text-center",
        className,
      )}
    >
      <AlertCircle className="size-8 text-destructive" aria-hidden="true" />
      <h2 className="text-base font-bold text-destructive">{title}</h2>
      {message && <p className="max-w-md text-sm text-foreground/80">{message}</p>}
      {onRetry && (
        <Button type="button" variant="outline" size="sm" onClick={onRetry} className="mt-1">
          إعادة المحاولة
        </Button>
      )}
    </div>
  );
}

import { useCallback, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";

export type ConfirmVariant = "destructive" | "warning" | "primary";

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: ConfirmVariant;
}

const VARIANT_STYLES: Record<
  ConfirmVariant,
  { iconWrap: string; action: string; defaultLabel: string }
> = {
  destructive: {
    iconWrap: "bg-danger-soft text-destructive",
    action: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
    defaultLabel: "تأكيد الحذف",
  },
  warning: {
    iconWrap: "bg-warning-soft text-warning-foreground",
    action: "bg-warning text-warning-foreground hover:bg-warning/90",
    defaultLabel: "متابعة",
  },
  primary: {
    iconWrap: "bg-secondary text-primary",
    action: "bg-primary text-primary-foreground hover:bg-primary/90",
    defaultLabel: "تأكيد",
  },
};

export function useConfirmDialog() {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolverRef = useRef<((confirmed: boolean) => void) | null>(null);

  const settle = useCallback((confirmed: boolean) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setOptions(null);
    resolve?.(confirmed);
  }, []);

  const confirmAction = useCallback((input: string | ConfirmOptions): Promise<boolean> => {
    if (resolverRef.current) {
      resolverRef.current(false);
    }
    const next: ConfirmOptions = typeof input === "string" ? { title: input } : input;
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
      setOptions(next);
    });
  }, []);

  const variant: ConfirmVariant = options?.variant ?? "warning";
  const styles = VARIANT_STYLES[variant];
  const Icon =
    variant === "destructive" ? Trash2 : variant === "primary" ? CheckCircle2 : AlertTriangle;

  const confirmDialog = (
    <AlertDialog
      open={options !== null}
      onOpenChange={(open) => {
        if (!open) settle(false);
      }}
    >
      <AlertDialogContent dir="rtl" className="max-w-md gap-3 p-4">
        <AlertDialogHeader className="flex-row items-start gap-3 border-b border-border/70 pb-3">
          <span
            className={cn(
              "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg",
              styles.iconWrap,
            )}
          >
            <Icon className="size-4.5" />
          </span>
          <div className="min-w-0 flex-1 space-y-1 text-start">
            <AlertDialogTitle className="text-base font-bold leading-snug text-foreground">
              {options?.title}
            </AlertDialogTitle>
            {options?.description && (
              <AlertDialogDescription className="text-xs leading-relaxed text-muted-foreground">
                {options.description}
              </AlertDialogDescription>
            )}
          </div>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-row justify-end gap-2 border-t-0 pt-1">
          <AlertDialogCancel
            className="mt-0 h-8 rounded-md px-3 text-xs font-semibold"
            onClick={() => settle(false)}
          >
            {options?.cancelLabel ?? "إلغاء"}
          </AlertDialogCancel>
          <AlertDialogAction
            className={cn("h-8 rounded-md px-3.5 text-xs font-semibold shadow-xs", styles.action)}
            onClick={() => settle(true)}
          >
            {options?.confirmLabel ?? styles.defaultLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return { confirmAction, confirmDialog };
}

import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpLeft,
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { getRpcQueue, RPC_QUEUE_CHANGED } from "@/lib/offline/rpc-queue";
import { todayISO, useSystemTimezone } from "@/lib/dates";
import { expiryStatus } from "@/lib/inventory-utils";
import {
  buildClosingChecklistItems,
  readChecklistTicks,
  writeChecklistTicks,
  type ChecklistCadence,
} from "@/lib/daily-ops";
import { cn } from "@/lib/utils";
import type { FileRouteTypes } from "@/routeTree.gen";

interface ClosingChecklistCardProps {
  userId?: string | undefined;
  lowStockCount: number;
  pendingReordersCount: number;
  products?: Array<{ expiry_date?: string | null }>;
  canAdmin?: boolean;
}

const CADENCE_LABELS: { id: ChecklistCadence; label: string }[] = [
  { id: "daily", label: "يومي" },
  { id: "weekly", label: "أسبوعي" },
  { id: "monthly", label: "شهري" },
];

export function ClosingChecklistCard({
  userId,
  lowStockCount,
  pendingReordersCount,
  products = [],
  canAdmin = false,
}: ClosingChecklistCardProps) {
  const tz = useSystemTimezone();
  const dateISO = useMemo(() => todayISO(tz), [tz]);
  const [expanded, setExpanded] = useState(false);
  const [cadence, setCadence] = useState<ChecklistCadence>("daily");
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [cashClosedToday, setCashClosedToday] = useState(false);
  const [hasOpenShift, setHasOpenShift] = useState(false);
  const [pendingOfflineOps, setPendingOfflineOps] = useState(0);
  const [daysSinceLastBackup, setDaysSinceLastBackup] = useState<number | null>(null);

  useEffect(() => {
    setTicks(readChecklistTicks(userId, cadence, dateISO));
  }, [userId, cadence, dateISO]);

  const loadAutoStatus = useCallback(async () => {
    try {
      const queue = await getRpcQueue();
      setPendingOfflineOps(queue.length);
    } catch {
      setPendingOfflineOps(0);
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) return;

    try {
      const [closingRes, shiftRes] = await Promise.all([
        supabase.from("daily_cash_closings").select("id").eq("business_date", dateISO).limit(1),
        supabase.from("cash_shifts").select("id").eq("status", "open").limit(1),
      ]);
      if (!closingRes.error) setCashClosedToday((closingRes.data ?? []).length > 0);
      if (!shiftRes.error) setHasOpenShift((shiftRes.data ?? []).length > 0);

      if (canAdmin) {
        const backupRes = await supabase
          .from("backups")
          .select("created_at")
          .order("created_at", { ascending: false })
          .limit(1);
        const latest = backupRes.data?.[0]?.created_at;
        if (latest) {
          const diffDays = Math.max(0, Math.floor((Date.now() - Date.parse(latest)) / 86400000));
          setDaysSinceLastBackup(Number.isFinite(diffDays) ? diffDays : null);
        }
      }
    } catch {
      // Non-critical live status check; keep current UI cleanly.
    }
  }, [dateISO, canAdmin]);

  useEffect(() => {
    void loadAutoStatus();
    const onQueueChanged = () => {
      void getRpcQueue()
        .then((q) => setPendingOfflineOps(q.length))
        .catch(() => undefined);
    };
    window.addEventListener(RPC_QUEUE_CHANGED, onQueueChanged);
    return () => window.removeEventListener(RPC_QUEUE_CHANGED, onQueueChanged);
  }, [loadAutoStatus]);

  const expiringSoonCount = useMemo(
    () =>
      products.filter((p) => {
        if (!p.expiry_date) return false;
        const st = expiryStatus(p.expiry_date);
        return st === "expired" || st === "soon";
      }).length,
    [products],
  );

  const allItems = useMemo(
    () =>
      buildClosingChecklistItems({
        cashClosedToday,
        hasOpenShift,
        pendingOfflineOps,
        lowStockCount,
        expiringSoonCount,
        pendingReordersCount,
        daysSinceLastBackup,
      }),
    [
      cashClosedToday,
      hasOpenShift,
      pendingOfflineOps,
      lowStockCount,
      expiringSoonCount,
      pendingReordersCount,
      daysSinceLastBackup,
    ],
  );

  const visibleItems = useMemo(
    () => allItems.filter((item) => item.cadence === cadence),
    [allItems, cadence],
  );

  const isDone = (itemId: string, autoChecked: boolean | null) =>
    ticks[itemId] !== undefined ? Boolean(ticks[itemId]) : Boolean(autoChecked);

  const doneCount = visibleItems.filter((i) => isDone(i.id, i.autoChecked)).length;
  const pct = visibleItems.length ? Math.round((doneCount / visibleItems.length) * 100) : 0;

  function toggleItem(itemId: string, current: boolean) {
    const next = { ...ticks, [itemId]: !current };
    setTicks(next);
    writeChecklistTicks(userId, cadence, dateISO, next);
  }

  return (
    <section
      aria-label="قائمة مهام الإغلاق الدوري"
      className="overflow-hidden rounded-2xl border border-border bg-card shadow-card"
      dir="rtl"
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-start transition-colors hover:bg-muted/25 sm:px-5"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success">
            <CalendarCheck className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-bold text-sm sm:text-base text-foreground">
                قائمة مهام الإغلاق الدوري
              </h2>
              <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-bold tabular-nums text-foreground">
                {doneCount}/{visibleItems.length} ({pct}%)
              </span>
            </div>
            <p className="truncate text-xs text-muted-foreground">
              متابعة تلقائية ويدوية لإقفال الصندوق والمزامنة والنسخ الاحتياطي والمراجعة الدورية
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden sm:block h-2 w-28 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-success transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
          <span className="flex size-8 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground">
            {expanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
          </span>
        </div>
      </button>

      {expanded && (
        <div className="border-t border-border p-4 space-y-3 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className="inline-flex items-center gap-1 rounded-xl bg-muted/70 p-1"
              role="tablist"
            >
              {CADENCE_LABELS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={cadence === tab.id}
                  onClick={() => setCadence(tab.id)}
                  className={cn(
                    "h-9 rounded-lg px-4 text-xs font-bold transition-colors",
                    cadence === tab.id
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
              <span>بعض المهام تُتحقق تلقائياً من حالة النظام</span>
            </div>
          </div>

          <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
            {visibleItems.map((item) => {
              const checked = isDone(item.id, item.autoChecked);
              return (
                <div
                  key={item.id}
                  className={cn(
                    "flex flex-wrap items-center gap-3 px-3.5 py-3 transition-colors",
                    checked ? "bg-success-soft/35" : "bg-card hover:bg-muted/20",
                  )}
                >
                  <button
                    type="button"
                    aria-label={checked ? `إلغاء إتمام ${item.title}` : `تحديد إتمام ${item.title}`}
                    onClick={() => toggleItem(item.id, checked)}
                    className="shrink-0 text-success focus-visible:outline-2 focus-visible:outline-primary rounded-full"
                  >
                    {checked ? (
                      <CheckCircle2 className="size-5 text-success" />
                    ) : (
                      <Circle className="size-5 text-muted-foreground/60" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div
                      className={cn(
                        "text-sm font-semibold",
                        checked ? "line-through text-muted-foreground" : "text-foreground",
                      )}
                    >
                      {item.title}
                    </div>
                    <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-2">
                      <span>{item.hint}</span>
                      {item.statusLabel && (
                        <span
                          className={cn(
                            "font-semibold",
                            item.autoChecked === true
                              ? "text-success"
                              : item.autoChecked === false
                                ? "text-warning-foreground"
                                : "text-muted-foreground",
                          )}
                        >
                          · {item.statusLabel}
                        </span>
                      )}
                    </div>
                  </div>
                  <Button asChild size="sm" variant="outline" className="h-8 text-xs shrink-0">
                    <Link to={item.to as FileRouteTypes["to"]}>
                      فتح
                      <ArrowUpLeft className="size-3.5 ms-1" />
                    </Link>
                  </Button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

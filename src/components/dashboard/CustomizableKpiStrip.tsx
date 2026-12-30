import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpLeft,
  RotateCcw,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDashboardKpiPreferences } from "@/lib/optional-features";
import { resolveDashboardKpiItems } from "@/lib/phase5-ops";
import { cn } from "@/lib/utils";
import type { FileRouteTypes } from "@/routeTree.gen";

export type DashboardKpiItem = {
  id: string;
  label: string;
  value: string;
  unit: string;
  icon: LucideIcon;
  tone: string;
  borderTone: string;
  to?: FileRouteTypes["to"];
};

interface CustomizableKpiStripProps {
  userId?: string | null | undefined;
  items: DashboardKpiItem[];
  customizable: boolean;
}

export function CustomizableKpiStrip({ userId, items, customizable }: CustomizableKpiStripProps) {
  const { prefs, update, reset } = useDashboardKpiPreferences(userId);
  const [open, setOpen] = useState(false);

  const orderedAll = useMemo(
    () =>
      customizable
        ? resolveDashboardKpiItems(items, prefs, true)
        : items.map((i) => ({ ...i, visible: true })),
    [customizable, items, prefs],
  );
  const visibleItems = useMemo(() => orderedAll.filter((item) => item.visible), [orderedAll]);

  if (items.length === 0) return null;

  const toggleVisibility = (id: string) => {
    const hiddenSet = new Set(prefs.hidden);
    if (hiddenSet.has(id)) hiddenSet.delete(id);
    else hiddenSet.add(id);
    update({
      order: orderedAll.map((item) => item.id),
      hidden: [...hiddenSet],
    });
  };

  const move = (id: string, delta: -1 | 1) => {
    const ids = orderedAll.map((item) => item.id);
    const idx = ids.indexOf(id);
    const nextIdx = idx + delta;
    if (idx < 0 || nextIdx < 0 || nextIdx >= ids.length) return;
    const swapped = [...ids];
    [swapped[idx], swapped[nextIdx]] = [swapped[nextIdx]!, swapped[idx]!];
    update({ order: swapped, hidden: prefs.hidden });
  };

  return (
    <section aria-label="متابعة النشاط" className="space-y-2.5">
      {customizable && (
        <div className="flex items-center justify-end">
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <Button type="button" variant="outline" size="sm" className="gap-1.5 text-xs">
                <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                <span>تخصيص المؤشرات</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 space-y-3" dir="rtl">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-foreground">اختيار وترتيب البطاقات</span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={reset}
                >
                  <RotateCcw className="size-3" aria-hidden="true" />
                  افتراضي
                </Button>
              </div>
              <div className="divide-y divide-border rounded-lg border border-border">
                {orderedAll.map((item, idx) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 text-xs"
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                      <Checkbox
                        checked={item.visible}
                        onCheckedChange={() => toggleVisibility(item.id)}
                      />
                      <span className="truncate font-medium">{item.label}</span>
                    </label>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="size-6"
                        disabled={idx === 0}
                        aria-label={`رفع ${item.label}`}
                        onClick={() => move(item.id, -1)}
                      >
                        <ArrowUp className="size-3" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="size-6"
                        disabled={idx === orderedAll.length - 1}
                        aria-label={`خفض ${item.label}`}
                        onClick={() => move(item.id, 1)}
                      >
                        <ArrowDown className="size-3" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </PopoverContent>
          </Popover>
        </div>
      )}

      {visibleItems.length > 0 ? (
        <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {visibleItems.map((metric) => {
            const inner = (
              <>
                <span
                  className={cn(
                    "flex size-12 shrink-0 items-center justify-center rounded-xl transition-transform duration-150 group-hover:scale-105",
                    metric.tone,
                  )}
                  aria-hidden="true"
                >
                  <metric.icon className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-muted-foreground">
                    {metric.label}
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-1.5">
                    <span dir="ltr" className="text-start text-2xl font-bold tabular-nums">
                      {metric.value}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-xs text-muted-foreground">{metric.unit}</div>
                </div>
                {metric.to && (
                  <ArrowUpLeft
                    className="size-4 shrink-0 text-muted-foreground/50 transition-[transform,color] duration-150 group-hover:-translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                    aria-hidden="true"
                  />
                )}
              </>
            );

            if (!metric.to) {
              return (
                <div
                  key={metric.id}
                  className="flex items-center gap-3.5 rounded-2xl border border-border bg-card p-4 shadow-card"
                >
                  {inner}
                </div>
              );
            }

            return (
              <Link
                key={metric.id}
                to={metric.to}
                className={cn(
                  "group flex items-center gap-3.5 rounded-2xl border border-border bg-card p-4 shadow-card transition-[transform,border-color,background-color] duration-150 hover:-translate-y-0.5 active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                  metric.borderTone,
                )}
              >
                {inner}
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border bg-card p-4 text-center text-xs text-muted-foreground">
          تم إخفاء جميع بطاقات المؤشرات. اضغط «تخصيص المؤشرات» لإظهارها مجدداً.
        </div>
      )}
    </section>
  );
}

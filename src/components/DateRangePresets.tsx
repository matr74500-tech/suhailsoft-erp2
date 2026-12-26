import { useMemo } from "react";
import { CalendarDays, X } from "lucide-react";
import { addDaysISO, todayISO, useSystemTimezone } from "@/lib/dates";
import { cn } from "@/lib/utils";

type DatePreset = {
  id: string;
  label: string;
  from: string;
  to: string;
};

type SingleDatePreset = {
  id: string;
  label: string;
  date: string;
};

function parseUTC(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
}

function toISO(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(
    date.getUTCDate(),
  ).padStart(2, "0")}`;
}

function buildDatePresets(today: string): DatePreset[] {
  const base = parseUTC(today);
  const year = base.getUTCFullYear();
  const month = base.getUTCMonth();

  // Business week starts on Saturday (day 6 -> 0 days back, Sunday 0 -> 1 day back, etc.)
  const daysSinceSaturday = (base.getUTCDay() + 1) % 7;
  const weekStart = addDaysISO(today, -daysSinceSaturday);
  const monthStart = `${year}-${String(month + 1).padStart(2, "0")}-01`;

  const prevMonthEnd = toISO(new Date(Date.UTC(year, month, 0)));
  const prevMonthStart = `${prevMonthEnd.slice(0, 7)}-01`;

  const quarterStartMonth = Math.floor(month / 3) * 3;
  const quarterStart = toISO(new Date(Date.UTC(year, quarterStartMonth, 1)));
  const yearStart = `${year}-01-01`;

  return [
    { id: "today", label: "اليوم", from: today, to: today },
    { id: "week", label: "هذا الأسبوع", from: weekStart, to: today },
    { id: "month", label: "هذا الشهر", from: monthStart, to: today },
    { id: "prev-month", label: "الشهر الماضي", from: prevMonthStart, to: prevMonthEnd },
    { id: "quarter", label: "الربع الحالي", from: quarterStart, to: today },
    { id: "year", label: "هذا العام", from: yearStart, to: today },
  ];
}

function buildPointDatePresets(today: string): SingleDatePreset[] {
  const base = parseUTC(today);
  const year = base.getUTCFullYear();
  const month = base.getUTCMonth();
  const prevMonthEnd = toISO(new Date(Date.UTC(year, month, 0)));
  const quarterStartMonth = Math.floor(month / 3) * 3;
  const prevQuarterEnd = toISO(new Date(Date.UTC(year, quarterStartMonth, 0)));
  const prevYearEnd = `${year - 1}-12-31`;

  return [
    { id: "today", label: "اليوم", date: today },
    { id: "prev-month-end", label: "نهاية الشهر الماضي", date: prevMonthEnd },
    { id: "prev-quarter-end", label: "نهاية الربع السابق", date: prevQuarterEnd },
    { id: "prev-year-end", label: "نهاية العام الماضي", date: prevYearEnd },
  ];
}

export function DateRangePresets({
  from,
  to,
  onChange,
  onClear,
  className,
}: {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
  onClear?: () => void;
  className?: string;
}) {
  const zone = useSystemTimezone();
  const today = todayISO(zone);
  const presets = useMemo(() => buildDatePresets(today), [today]);

  return (
    <div
      role="group"
      aria-label="فترات تاريخ سريعة"
      className={cn("flex flex-wrap items-center gap-1.5", className)}
    >
      <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
        <CalendarDays className="size-3.5" aria-hidden="true" />
        فترة سريعة:
      </span>
      {presets.map((preset) => {
        const active = from === preset.from && to === preset.to;
        return (
          <button
            key={preset.id}
            type="button"
            onClick={() => onChange(preset.from, preset.to)}
            aria-pressed={active}
            className={cn(
              "inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-md border px-2.5 text-xs font-medium transition-colors duration-100",
              active
                ? "border-primary/45 bg-primary/10 font-bold text-primary"
                : "border-border bg-background text-muted-foreground hover:border-primary/35 hover:text-foreground",
            )}
          >
            {preset.label}
          </button>
        );
      })}
      {onClear && (from || to) && (
        <button
          type="button"
          onClick={onClear}
          className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-border bg-muted/40 px-2 text-xs text-muted-foreground transition-colors duration-100 hover:text-foreground"
        >
          <X className="size-3" aria-hidden="true" />
          كل الفترات
        </button>
      )}
    </div>
  );
}

export function PointDatePresets({
  value,
  onChange,
  className,
}: {
  value: string;
  onChange: (date: string) => void;
  className?: string;
}) {
  const zone = useSystemTimezone();
  const today = todayISO(zone);
  const presets = useMemo(() => buildPointDatePresets(today), [today]);

  return (
    <div
      role="group"
      aria-label="تواريخ إقفال سريعة"
      className={cn("flex flex-wrap items-center gap-1.5", className)}
    >
      <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
        <CalendarDays className="size-3.5" aria-hidden="true" />
        تاريخ سريع:
      </span>
      {presets.map((preset) => {
        const active = value === preset.date;
        return (
          <button
            key={preset.id}
            type="button"
            onClick={() => onChange(preset.date)}
            aria-pressed={active}
            className={cn(
              "inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-md border px-2.5 text-xs font-medium transition-colors duration-100",
              active
                ? "border-primary/45 bg-primary/10 font-bold text-primary"
                : "border-border bg-background text-muted-foreground hover:border-primary/35 hover:text-foreground",
            )}
          >
            {preset.label}
          </button>
        );
      })}
    </div>
  );
}

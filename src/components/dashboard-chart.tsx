/**
 * dashboard-chart.tsx
 * مكون الرسم البياني للوحة التحكم المتقدمة (KPI Dashboard).
 * يعرض مبيعات الأيام السبعة الماضية باستخدام Recharts.
 */

import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { BarChart3 } from "lucide-react";
import { formatMoney } from "@/lib/dashboard-analytics";
import type { DailySalesPoint } from "@/lib/dashboard-analytics";

export function DashboardSalesChart({
  data,
  height = 280,
}: {
  data: DailySalesPoint[];
  height?: number;
}) {
  const hasData = data.some((d) => d.sales > 0);
  const totalWeek = data.reduce((sum, d) => sum + Number(d.sales || 0), 0);

  const salesFormatter = (value: number) => {
    if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
    if (value >= 1_000) return `${(value / 1_000).toFixed(0)}k`;
    return formatMoney(value);
  };

  return (
    <div className="w-full space-y-3">
      {hasData && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <span className="inline-block size-2.5 rounded-full bg-primary" aria-hidden="true" />
            <span className="font-medium text-foreground">المبيعات اليومية</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span>إجمالي الفترة:</span>
            <span dir="ltr" className="font-bold text-foreground tabular-nums">
              {formatMoney(totalWeek)}
            </span>
            <span>ر.ي</span>
          </div>
        </div>
      )}

      <div className="w-full" style={{ height }}>
        {!hasData ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/40 px-4 text-center">
            <span className="flex size-10 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
              <BarChart3 className="size-5" aria-hidden="true" />
            </span>
            <div className="text-sm font-medium text-foreground">لا توجد بيانات مبيعات للعرض</div>
            <p className="text-xs text-muted-foreground">
              ستظهر حركة المبيعات اليومية تلقائياً عند ترحيل الفواتير.
            </p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={height}>
            <AreaChart data={data} margin={{ top: 12, right: 16, bottom: 4, left: 0 }}>
              <defs>
                <linearGradient id="dashboardSalesGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="var(--primary)" stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                axisLine={false}
                tickLine={false}
                tickMargin={10}
              />
              <YAxis
                tickFormatter={salesFormatter}
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                axisLine={false}
                tickLine={false}
                width={64}
              />
              <Tooltip
                content={<ChartTooltipContent />}
                cursor={{ stroke: "var(--primary)", strokeWidth: 1, strokeDasharray: "4 4" }}
              />
              <Area
                type="monotone"
                dataKey="sales"
                name="المبيعات"
                stroke="var(--primary)"
                strokeWidth={2.5}
                fill="url(#dashboardSalesGradient)"
                dot={{ r: 3, fill: "var(--card)", stroke: "var(--primary)", strokeWidth: 2 }}
                activeDot={{ r: 5, fill: "var(--primary)", stroke: "var(--card)", strokeWidth: 2 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}

function ChartTooltipContent({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ value: number; payload?: DailySalesPoint }>;
  label?: string;
}) {
  if (!active || !payload || !payload.length) return null;
  const point = payload[0];
  if (!point) return null;
  const dateText = point.payload?.date ?? label ?? "";

  return (
    <div
      dir="rtl"
      className="min-w-[160px] rounded-lg border border-border bg-card p-3 shadow-elevated"
    >
      <div className="mb-1 flex items-center justify-between gap-3 text-xs text-muted-foreground">
        <span>{label}</span>
        {dateText && dateText !== label && (
          <span dir="ltr" className="tabular-nums">
            {dateText}
          </span>
        )}
      </div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-xs font-medium text-muted-foreground">المبيعات</span>
        <span className="text-sm font-bold text-foreground">
          <span dir="ltr" className="tabular-nums">
            {formatMoney(Number(point.value))}
          </span>{" "}
          <span className="text-xs font-normal text-muted-foreground">ر.ي</span>
        </span>
      </div>
    </div>
  );
}

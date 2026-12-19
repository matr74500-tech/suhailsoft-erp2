/**
 * dashboard-chart.tsx
 * مكون الرسم البياني للوحة التحكم المتقدمة (KPI Dashboard).
 * يعرض مبيعات الأيام السبعة الماضية باستخدام Recharts.
 */

import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { formatMoney } from "@/lib/dashboard-analytics";
import type { DailySalesPoint } from "@/lib/dashboard-analytics";

export function DashboardSalesChart({
  data,
  height = 260,
}: {
  data: DailySalesPoint[];
  height?: number;
}) {
  const hasData = data.some((d) => d.sales > 0);

  const salesFormatter = (value: number) => formatMoney(value);

  return (
    <div className="w-full h-[260px]">
      {!hasData ? (
        <div className="flex h-full items-center justify-center rounded-lg border border-dashed bg-muted/50 text-muted-foreground text-sm">
          لا توجد بيانات مبيعات للعرض
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={height}>
          <LineChart data={data} margin={{ top: 20, right: 30, bottom: 20, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 12 }}
              axisLine={false}
              tickLine={false}
              tickMargin={8}
            />
            <YAxis
              tickFormatter={salesFormatter}
              tick={{ fontSize: 12 }}
              axisLine={false}
              tickLine={false}
              width={60}
            />
            <Tooltip content={<ChartTooltipContent />} cursor={{ strokeDasharray: "3 3" }} />
            <Legend verticalAlign="top" align="right" height={36} />
            <Line
              type="monotone"
              dataKey="sales"
              stroke="hsl(var(--primary))"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 6 }}
            />
          </LineChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}

function ChartTooltipContent({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ value: number; name: string }>;
}) {
  if (active && payload && payload.length) {
    const point = payload[0];
    if (!point) return null;
    return (
      <div className="bg-card border border-border p-3 rounded-lg shadow-md min-w-[120px]">
        <div className="text-xs font-medium text-muted-foreground mb-1">{String(point.name)}</div>
        <div className="text-sm font-bold dir-ltr tabular-nums">
          {formatMoney(Number(point.value))}
        </div>
      </div>
    );
  }
  return null;
}

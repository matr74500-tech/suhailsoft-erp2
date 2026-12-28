/**
 * dashboard-stats.tsx
 * مكون بطاقات الإحصاءات (KPI Cards) للوحة التحكم المتقدمة.
 * يعرض المؤشرات الرئيسية في بطاقات مدمجة وقابلة للنقر بألوان دلالية.
 */

import { Link } from "@tanstack/react-router";
import {
  DollarSign,
  ShoppingCart,
  Users,
  Package,
  AlertCircle,
  Clock,
  Truck,
  FileText,
  ArrowUpLeft,
  TrendingUp,
  TrendingDown,
} from "lucide-react";
import { useAuth } from "@/lib/use-auth";
import { pageForPath } from "@/lib/permissions";
import { formatCount, formatMoney } from "@/lib/dashboard-analytics";
import { cn } from "@/lib/utils";
import type { DashboardKPIs } from "@/lib/dashboard-analytics";

type StatCardProps = {
  title: string;
  value: string;
  unit?: string;
  subtitle?: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?:
    | "bg-success-soft text-success"
    | "bg-warning-soft text-warning-foreground dark:text-warning"
    | "bg-info-soft text-info"
    | "bg-secondary text-primary"
    | "bg-destructive/10 text-destructive";
  linkTo?: string;
  delta?: React.ReactNode;
};

/** مؤشر التغير النسبي مقارنة بالفترة السابقة (صعود = أخضر، هبوط = أحمر، ثابت = رمادي) */
function SalesDelta({ current, previous }: { current: number; previous: number }) {
  if (previous <= 0) {
    return current > 0 ? (
      <span className="text-xs font-medium text-success">جديد — لا توجد بيانات سابقة</span>
    ) : null;
  }
  const change = ((current - previous) / previous) * 100;
  const isPositive = change >= 0.01;
  const isNegative = change <= -0.01;
  const absChange = Math.abs(change).toFixed(1);
  return (
    <span
      className={cn(
        "text-xs font-medium flex items-center gap-1",
        isPositive ? "text-success" : isNegative ? "text-destructive" : "text-muted-foreground",
      )}
    >
      {isPositive ? (
        <TrendingUp className="size-3.5" />
      ) : isNegative ? (
        <TrendingDown className="size-3.5" />
      ) : (
        <span className="size-3.5" aria-hidden="true">
          —
        </span>
      )}
      {absChange}% عن الفترة السابقة
    </span>
  );
}

export function StatCard({
  title,
  value,
  unit,
  subtitle,
  icon: Icon,
  tone = "bg-secondary text-primary",
  linkTo,
  delta,
}: StatCardProps) {
  const { canPage } = useAuth();
  const canOpen = Boolean(linkTo && canPage(pageForPath(linkTo)));

  const content = (
    <>
      <span
        className={cn("flex size-9 shrink-0 items-center justify-center rounded-md", tone)}
        aria-hidden="true"
      >
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-xs font-medium text-muted-foreground">{title}</div>
        <div className="flex flex-wrap items-baseline gap-1">
          <span dir="ltr" className="text-start text-lg font-bold tracking-tight tabular-nums">
            {value}
          </span>
          {unit && <span className="text-[11px] font-medium text-muted-foreground">{unit}</span>}
        </div>
        {subtitle && <p className="line-clamp-2 text-[11px] text-muted-foreground">{subtitle}</p>}
        {delta && <p className="text-[10px] leading-none">{delta}</p>}
      </div>
      {canOpen && (
        <ArrowUpLeft
          className="size-3.5 shrink-0 text-muted-foreground/60 transition-transform duration-150 group-hover:-translate-x-0.5 group-hover:text-primary"
          aria-hidden="true"
        />
      )}
    </>
  );

  if (canOpen && linkTo) {
    return (
      <Link
        to={linkTo}
        className="group flex items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-3 transition-colors hover:border-primary/40 hover:bg-secondary/25 focus-visible:outline-2 focus-visible:outline-primary"
      >
        {content}
      </Link>
    );
  }

  return (
    <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-3">
      {content}
    </div>
  );
}

export function DashboardStats({ kpis }: { kpis: DashboardKPIs }) {
  const { canPage, canField } = useAuth();
  const sales = canPage("sales");
  const customers = canPage("customers");
  const inventory = canPage("inventory");

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {sales && (
        <StatCard
          title="مبيعات اليوم"
          value={formatMoney(kpis.todaySales.totalSales)}
          unit="ر.ي"
          subtitle={
            kpis.todaySales.totalInvoices > 0
              ? `${formatCount(kpis.todaySales.totalInvoices)} فاتورة · متوسط ${formatMoney(kpis.todaySales.avgInvoiceValue)}`
              : "لا توجد مبيعات اليوم"
          }
          icon={DollarSign}
          tone="bg-success-soft text-success"
          linkTo="/sales"
          delta={
            <SalesDelta
              current={kpis.todaySales.totalSales}
              previous={kpis.todaySales.previousTotalSales}
            />
          }
        />
      )}
      {sales && (
        <StatCard
          title="مبيعات الأسبوع"
          value={formatMoney(kpis.weekSales.totalSales)}
          unit="ر.ي"
          subtitle={
            kpis.weekSales.totalInvoices > 0
              ? `${formatCount(kpis.weekSales.totalInvoices)} فاتورة · متوسط ${formatMoney(kpis.weekSales.avgInvoiceValue)}`
              : "لا توجد مبيعات هذا الأسبوع"
          }
          icon={ShoppingCart}
          tone="bg-info-soft text-info"
          linkTo="/sales"
          delta={
            <SalesDelta
              current={kpis.weekSales.totalSales}
              previous={kpis.weekSales.previousTotalSales}
            />
          }
        />
      )}
      {sales && (
        <StatCard
          title="مبيعات الشهر"
          value={formatMoney(kpis.monthSales.totalSales)}
          unit="ر.ي"
          subtitle={
            kpis.monthSales.totalInvoices > 0
              ? `${formatCount(kpis.monthSales.totalInvoices)} فاتورة · متوسط ${formatMoney(kpis.monthSales.avgInvoiceValue)}`
              : "لا توجد مبيعات هذا الشهر"
          }
          icon={FileText}
          tone="bg-info-soft text-info"
          linkTo="/reports"
          delta={
            <SalesDelta
              current={kpis.monthSales.totalSales}
              previous={kpis.monthSales.previousTotalSales}
            />
          }
        />
      )}
      {inventory && canField("quantity") && canField("reorder_level") && (
        <StatCard
          title="الأصناف الناقصة"
          value={formatCount(kpis.lowStockCount)}
          unit="صنف"
          subtitle={kpis.lowStockCount > 0 ? "تحتاج إعادة طلب" : "الأرصدة مستقرة"}
          icon={AlertCircle}
          tone={
            kpis.lowStockCount > 0
              ? "bg-warning-soft text-warning-foreground dark:text-warning"
              : "bg-success-soft text-success"
          }
          linkTo="/alerts"
        />
      )}
      {customers && sales && (
        <StatCard
          title="استحقاقات للمراجعة"
          value={formatCount(kpis.overdueCustomersCount)}
          unit="حساب"
          subtitle={kpis.overdueCustomersCount > 0 ? "تحقق من التسويات" : "لا توجد متأخرات"}
          icon={Clock}
          tone={
            kpis.overdueCustomersCount > 0
              ? "bg-destructive/10 text-destructive"
              : "bg-success-soft text-success"
          }
          linkTo="/assistant"
        />
      )}
      {inventory && (
        <StatCard
          title="إجمالي الأصناف"
          value={formatCount(kpis.totalProducts)}
          unit="صنف"
          subtitle="مسجّل في الكتالوج"
          icon={Package}
          tone="bg-secondary text-primary"
          linkTo="/inventory"
        />
      )}
      {canPage("reorders") && (
        <StatCard
          title="طلبات التوريد"
          value={formatCount(kpis.pendingReorders)}
          unit="طلب"
          subtitle={kpis.pendingReorders > 0 ? "بانتظار الاستلام" : "لا توجد طلبات معلقة"}
          icon={Truck}
          tone={
            kpis.pendingReorders > 0
              ? "bg-warning-soft text-warning-foreground dark:text-warning"
              : "bg-success-soft text-success"
          }
          linkTo="/reorders"
        />
      )}
      {customers && (
        <StatCard
          title="إجمالي العملاء"
          value={formatCount(kpis.totalCustomers)}
          unit="عميل"
          subtitle={
            kpis.newCustomersToday > 0
              ? `${formatCount(kpis.newCustomersToday)} جديد اليوم`
              : "لا يوجد عملاء جدد اليوم"
          }
          icon={Users}
          tone="bg-secondary text-primary"
          linkTo="/customers"
        />
      )}
    </div>
  );
}

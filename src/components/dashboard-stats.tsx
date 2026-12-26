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
    | "bg-warning-soft text-warning-foreground"
    | "bg-info-soft text-info"
    | "bg-secondary text-primary"
    | "bg-destructive/10 text-destructive";
  linkTo?: string;
};

export function StatCard({
  title,
  value,
  unit,
  subtitle,
  icon: Icon,
  tone = "bg-secondary text-primary",
  linkTo,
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
        {subtitle && <p className="truncate text-[11px] text-muted-foreground">{subtitle}</p>}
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
              ? "bg-warning-soft text-warning-foreground"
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
              ? "bg-warning-soft text-warning-foreground"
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

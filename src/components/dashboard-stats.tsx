import { useAuth } from "@/lib/use-auth";
import { pageForPath } from "@/lib/permissions";
/**
 * dashboard-stats.tsx
 * مكون بطاقات الإحصاءات (KPI Cards) للوحة التحكم المتقدمة.
 * يعرض المؤشرات الرئيسية في بطاقات أنيقة مع ألوان دلالية.
 */

import { formatCount, formatMoney } from "@/lib/dashboard-analytics";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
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
} from "lucide-react";
import type { DashboardKPIs } from "@/lib/dashboard-analytics";

type StatCardProps = {
  title: string;
  value: string;
  subtitle?: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?:
    | "bg-success-soft text-success"
    | "bg-warning-soft text-warning-foreground"
    | "bg-info-soft text-info"
    | "bg-secondary text-primary"
    | "bg-destructive/10 text-destructive";
  linkTo?: string;
  linkLabel?: string;
  trend?: { label: string; value: string; positive: boolean } | undefined;
};

export function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  tone = "bg-secondary text-primary",
  linkTo,
  linkLabel,
  trend,
}: StatCardProps) {
  const { canPage } = useAuth();
  const canOpen = linkTo && canPage(pageForPath(linkTo));
  return (
    <Card className="rounded-xl border border-border bg-card shadow-[var(--shadow-card)]">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        <Icon className="h-4 w-4" />
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold tabular-nums dir-ltr">{value}</div>
        {subtitle && <div className="text-xs text-muted-foreground mt-1">{subtitle}</div>}
        {trend && (
          <div className="mt-2 flex items-center gap-1 text-xs">
            <span
              className={cn(
                "flex items-center gap-1 font-medium",
                trend.positive ? "text-success" : "text-destructive",
              )}
            >
              {trend.positive ? "▲" : "▼"} {trend.value}
            </span>
            <span className="text-muted-foreground">{trend.label}</span>
          </div>
        )}
      </CardContent>
      {canOpen && linkTo && (
        <CardFooter>
          <Button size="sm" asChild variant="outline">
            <Link to={linkTo}>{linkLabel}</Link>
          </Button>
        </CardFooter>
      )}
    </Card>
  );
}

export function DashboardStats({ kpis }: { kpis: DashboardKPIs }) {
  const { canPage, canField } = useAuth();
  const sales = canPage("sales");
  const customers = canPage("customers");
  const inventory = canPage("inventory");
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {/* مبيعات اليوم */}
      {sales && (
        <StatCard
          title="مبيعات اليوم"
          value={formatMoney(kpis.todaySales.totalSales)}
          subtitle={
            kpis.todaySales.totalInvoices > 0
              ? `${formatCount(kpis.todaySales.totalInvoices)} فاتورة • متوسط ${formatMoney(kpis.todaySales.avgInvoiceValue)}`
              : "لا توجد مبيعات اليوم"
          }
          icon={DollarSign}
          tone="bg-success-soft text-success"
          linkTo="/sales"
          linkLabel="عرض المبيعات"
          trend={
            kpis.todaySales.totalInvoices > 0
              ? {
                  label: "اليوم",
                  value: `${formatCount(kpis.todaySales.totalInvoices)} فاتورة`,
                  positive: true,
                }
              : undefined
          }
        />
      )}

      {/* مبيعات الأسبوع */}
      {sales && (
        <StatCard
          title="مبيعات الأسبوع"
          value={formatMoney(kpis.weekSales.totalSales)}
          subtitle={
            kpis.weekSales.totalInvoices > 0
              ? `${formatCount(kpis.weekSales.totalInvoices)} فاتورة • متوسط ${formatMoney(kpis.weekSales.avgInvoiceValue)}`
              : "لا توجد مبيعات هذا الأسبوع"
          }
          icon={ShoppingCart}
          tone="bg-info-soft text-info"
          linkTo="/sales"
          linkLabel="عرض المبيعات"
        />
      )}

      {/* مبيعات الشهر */}
      {sales && (
        <StatCard
          title="مبيعات الشهر"
          value={formatMoney(kpis.monthSales.totalSales)}
          subtitle={
            kpis.monthSales.totalInvoices > 0
              ? `${formatCount(kpis.monthSales.totalInvoices)} فاتورة • متوسط ${formatMoney(kpis.monthSales.avgInvoiceValue)}`
              : "لا توجد مبيعات هذا الشهر"
          }
          icon={FileText}
          tone="bg-info-soft text-info"
          linkTo="/reports"
          linkLabel="عرض التقارير"
        />
      )}

      {/* الأصناف الناقصة */}
      {inventory && canField("quantity") && canField("reorder_level") && (
        <StatCard
          title="الأصناف الناقصة"
          value={formatCount(kpis.lowStockCount)}
          subtitle="تحتاج إعادة طلب"
          icon={AlertCircle}
          tone={
            kpis.lowStockCount > 0
              ? "bg-warning-soft text-warning-foreground"
              : "bg-success-soft text-success"
          }
          linkTo="/alerts"
          linkLabel="مراجعة التنبيهات"
        />
      )}

      {/* العملاء المتأخرون */}
      {customers && sales && (
        <StatCard
          title="استحقاقات للمراجعة"
          value={formatCount(kpis.overdueCustomersCount)}
          subtitle="تحقق من التسويات"
          icon={Clock}
          tone={
            kpis.overdueCustomersCount > 0
              ? "bg-destructive/10 text-destructive"
              : "bg-success-soft text-success"
          }
          linkTo="/assistant"
          linkLabel="فتح المساعد"
        />
      )}

      {/* إجمالي الأصناف */}
      {inventory && (
        <StatCard
          title="إجمالي الأصناف"
          value={formatCount(kpis.totalProducts)}
          subtitle="في الكتالوج"
          icon={Package}
          tone="bg-secondary text-primary"
          linkTo="/inventory"
          linkLabel="عرض الأصناف"
        />
      )}

      {/* طلبات التوريد المعلقة */}
      {canPage("reorders") && (
        <StatCard
          title="طلبات التوريد"
          value={formatCount(kpis.pendingReorders)}
          subtitle="معلقة"
          icon={Truck}
          tone={
            kpis.pendingReorders > 0
              ? "bg-warning-soft text-warning-foreground"
              : "bg-success-soft text-success"
          }
          linkTo="/reorders"
          linkLabel="مراجعة التوريد"
        />
      )}

      {/* إجمالي العملاء */}
      {customers && (
        <StatCard
          title="إجمالي العملاء"
          value={formatCount(kpis.totalCustomers)}
          subtitle={
            kpis.newCustomersToday > 0
              ? `${formatCount(kpis.newCustomersToday)} جديد اليوم`
              : "لا يوجد عملاء جدد اليوم"
          }
          icon={Users}
          tone="bg-secondary text-primary"
          linkTo="/customers"
          linkLabel="عرض العملاء"
        />
      )}
    </div>
  );
}

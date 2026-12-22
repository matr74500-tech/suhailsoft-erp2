import { supabase } from "@/integrations/supabase/client";
import { addDaysISO, todayISO, useSystemTimezone } from "@/lib/dates";
import { formatCurrency } from "@/lib/arabic";
/**
 * dashboard.tsx
 * صفحة لوحة التحكم المتقدمة (KPI Dashboard).
 * المسار: /dashboard
 *
 * تظهر المؤشرات الرئيسية للمبيعات والمخزون والعملاء مع رسم بياني.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/lib/use-auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { DollarSign, Package, Users, FileText, Loader2, RefreshCw } from "lucide-react";
import { fetchDashboardKPIs, type DashboardKPIs } from "@/lib/dashboard-analytics";
import { DashboardStats } from "@/components/dashboard-stats";
import { DashboardSalesChart } from "@/components/dashboard-chart";

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      {
        title: "لوحة التحكم المتقدمة | نظام المخزون الذكي",
      },
      {
        name: "description",
        content:
          "لوحة تحكم متقدمة تعرض مؤشرات الأداء الرئيسية (KPIs) للمبيعات والمخزون والعملاء مع رسم بياني للمبيعات اليومية.",
      },
      { property: "og:title", content: "لوحة التحكم المتقدمة | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "لوحة تحكم متقدمة تعرض مؤشرات الأداء الرئيسية (KPIs) للمبيعات والمخزون والعملاء.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DashboardPage,
});

function DashboardPage() {
  const { canPage, canField } = useAuth();
  const [kpis, setKpis] = useState<DashboardKPIs | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [period, setPeriod] = useState<"today" | "week" | "month">("today");
  const [collections, setCollections] = useState<number | null>(null);
  const [receiptError, setReceiptError] = useState(false);
  const tz = useSystemTimezone();
  const to = todayISO(tz);
  const from =
    period === "today"
      ? to
      : period === "week"
        ? addDaysISO(to, -((new Date(to + "T00:00:00Z").getUTCDay() + 6) % 7))
        : to.slice(0, 7) + "-01";
  const canViewCash = canPage("cash");
  const currentCollectionRequest = useRef(0);

  const loadCollections = useCallback(async () => {
    const request = ++currentCollectionRequest.current;
    if (!canViewCash) return;
    setCollections(null);
    setReceiptError(false);
    try {
      const { data, error } = await supabase.rpc("dashboard_receipt_collections", {
        _from: from,
        _to: to,
      });
      if (error) throw error;
      if (currentCollectionRequest.current === request) setCollections(data);
    } catch {
      if (currentCollectionRequest.current === request) setReceiptError(true);
    }
  }, [canViewCash, from, to]);
  useEffect(() => {
    void loadCollections();
  }, [loadCollections]);

  const canViewSales = canPage("sales");
  const canViewInventory = canPage("inventory");
  const canViewCustomers = canPage("customers");
  const canViewReports = canPage("reports");

  const canViewShortages = canViewInventory && canField("quantity") && canField("reorder_level");
  const canViewReorders = canPage("reorders");
  const loadKPIs = useCallback(async () => {
    setLoading(true);
    setRefreshing(true);
    try {
      const data = await fetchDashboardKPIs({
        sales: canViewSales,
        customers: canViewCustomers,
        inventory: canViewInventory,
        shortages: canViewShortages,
        reorders: canViewReorders,
      });
      setKpis(data);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [canViewSales, canViewCustomers, canViewInventory, canViewShortages, canViewReorders]);

  useEffect(() => {
    void loadKPIs();
  }, [loadKPIs]);

  const selectedSales =
    kpis?.[period === "today" ? "todaySales" : period === "week" ? "weekSales" : "monthSales"];

  if (loading) {
    return (
      <AppShell title="لوحة التحكم المتقدمة">
        <div className="p-6 flex h-[60vh] items-center justify-center">
          <div className="flex flex-col items-center gap-2 text-muted-foreground">
            <Loader2 className="h-8 w-8 animate-spin" />
            <p>جاري تحميل بيانات لوحة التحكم…</p>
          </div>
        </div>
      </AppShell>
    );
  }

  if (!kpis) {
    return (
      <AppShell title="لوحة التحكم المتقدمة">
        <div className="p-6 text-center text-muted-foreground">
          <p>تعذر تحميل بيانات لوحة التحكم. يرجى المحاولة مرة أخرى.</p>
          <Button onClick={() => void loadKPIs()}>
            <RefreshCw className="size-4 mr-2" /> إعادة المحاولة
          </Button>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell title="لوحة التحكم المتقدمة">
      <div className="p-6 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">لوحة التحكم المتقدمة</h1>
            <p className="text-muted-foreground">
              مؤشرات الأداء الرئيسية (KPIs) للمبيعات والمخزون والعملاء.
            </p>
          </div>
          <Button
            onClick={() => {
              void loadKPIs();
              void loadCollections();
            }}
            disabled={refreshing}
            className="flex items-center gap-2"
          >
            <RefreshCw className={`size-4 ${refreshing && "animate-spin"}`} />
            تحديث البيانات
          </Button>
        </div>

        <section className="space-y-3" aria-label="متابعة الإدارة">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold">متابعة الإدارة</h2>
            <div className="flex flex-wrap gap-1" aria-label="الفترة">
              {(["today", "week", "month"] as const).map((key) => (
                <Button
                  key={key}
                  type="button"
                  size="sm"
                  variant={period === key ? "default" : "outline"}
                  aria-pressed={period === key}
                  onClick={() => setPeriod(key)}
                >
                  {{ today: "اليوم", week: "الأسبوع", month: "الشهر" }[key]}
                </Button>
              ))}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            الفترة من {from} إلى {to}. النواقص والاستحقاقات تعرض الوضع الحالي.
          </p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {canViewSales && (
              <SummaryLink
                to="/sales"
                title="المبيعات"
                value={
                  selectedSales?.dateRange
                    ? formatCurrency(selectedSales.totalSales)
                    : "تعذّر التحميل"
                }
              />
            )}
            {canViewCash && (
              <SummaryLink
                to="/cash"
                title="سندات القبض المرحلة"
                value={
                  receiptError
                    ? "تعذّر التحميل"
                    : collections == null
                      ? "—"
                      : formatCurrency(collections)
                }
              />
            )}
            {canViewShortages && (
              <SummaryLink
                to={canPage("alerts") ? "/alerts" : "/inventory"}
                title="تنبيهات النقص"
                value={String(kpis.lowStockCount)}
              />
            )}
            {canViewCustomers && canViewSales && (
              <SummaryLink
                to="/customers"
                title="استحقاقات تحتاج مراجعة"
                value={String(kpis.overdueCustomersCount)}
              />
            )}
          </div>
        </section>

        {/* KPI Cards */}
        <DashboardStats kpis={kpis} />

        {/* Charts & Insights Section */}
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Sales chart - takes 2 columns */}
          <div className="lg:col-span-2" hidden={!canViewSales}>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-bold">مبيعات الأيام السبعة الماضية</CardTitle>
                <Badge variant="secondary">
                  {kpis.dailySalesChart[0]?.date ?? "—"} إلى {to}
                </Badge>
              </CardHeader>
              <CardContent>
                <DashboardSalesChart data={kpis.dailySalesChart} />
              </CardContent>
            </Card>
          </div>

          {/* Top products */}
          <div className="lg:col-span-1" hidden={!canViewSales || !canViewInventory}>
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-bold">أفضل الأصناف مبيعاً (الشهر)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {kpis.topProducts.length > 0 ? (
                  <div className="overflow-y-auto max-h-[300px]">
                    <table className="w-full text-sm">
                      <tbody>
                        {kpis.topProducts.map((p, i) => (
                          <tr key={p.id} className="border-b last:border-0">
                            <td className="p-2 text-right">
                              <div className="font-medium text-sm">{p.name}</div>
                              <div className="text-xs text-muted-foreground">
                                {p.code ?? "بدون رمز"}
                              </div>
                            </td>
                            <td className="p-2 dir-ltr tabular-nums text-sm">
                              {p.qty} {p.unit}
                            </td>
                            <td className="p-2 dir-ltr tabular-nums text-sm text-muted-foreground">
                              {p.revenue.toLocaleString("en-US", {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-4 text-center text-muted-foreground text-sm">
                    لا توجد بيانات مبيعات هذا الشهر
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Top customers */}
          <div className="lg:col-span-1" hidden={!canViewSales || !canViewCustomers}>
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-bold">أفضل العملاء (الشهر)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {kpis.topCustomers.length > 0 ? (
                  <div className="overflow-y-auto max-h-[300px]">
                    <table className="w-full text-sm">
                      <tbody>
                        {kpis.topCustomers.map((c) => (
                          <tr key={c.name} className="border-b last:border-0">
                            <td className="p-2 text-right">
                              <div className="font-medium text-sm">{c.name}</div>
                              <div className="text-xs text-muted-foreground">{c.phone ?? "—"}</div>
                            </td>
                            <td className="p-2 dir-ltr tabular-nums text-sm">
                              {c.total.toLocaleString("en-US", {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </td>
                            <td className="p-2 dir-ltr tabular-nums text-sm text-muted-foreground">
                              {c.invoiceCount} فاتورة
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-4 text-center text-muted-foreground text-sm">
                    لا توجد بيانات عملاء هذا الشهر
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>

        <Separator />

        {/* Quick Actions */}
        <section aria-label="إجراءات سريعة">
          <h2 className="text-lg font-bold mb-4">إجراءات سريعة</h2>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {canViewSales && (
              <Card className="cursor-pointer hover:shadow-[var(--shadow-elevated)] transition-shadow">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">فاتورة مبيعات جديدة</CardTitle>
                  <DollarSign className="size-4 text-primary" />
                </CardHeader>
                <CardContent className="pt-0">
                  <p className="text-xs text-muted-foreground">إنشاء فاتورة مبيعات وتسجيل الدفع</p>
                </CardContent>
                <CardFooter>
                  <Button size="sm" asChild variant="outline">
                    <Link to="/sales/pos" search={{ view: "pos" }}>
                      إنشاء فاتورة <ArrowRight className="ml-1 size-4" />
                    </Link>
                  </Button>
                </CardFooter>
              </Card>
            )}
            {canViewInventory && (
              <Card className="cursor-pointer hover:shadow-[var(--shadow-elevated)] transition-shadow">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">إضافة صنف جديد</CardTitle>
                  <Package className="size-4 text-primary" />
                </CardHeader>
                <CardContent className="pt-0">
                  <p className="text-xs text-muted-foreground">إضافة صنف جديد إلى الكتالوج</p>
                </CardContent>
                <CardFooter>
                  <Button size="sm" asChild variant="outline">
                    <Link to="/inventory" search={{ q: "" }}>
                      إضافة صنف
                    </Link>
                  </Button>
                </CardFooter>
              </Card>
            )}
            {canViewCustomers && (
              <Card className="cursor-pointer hover:shadow-[var(--shadow-elevated)] transition-shadow">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">إضافة عميل جديد</CardTitle>
                  <Users className="size-4 text-primary" />
                </CardHeader>
                <CardContent className="pt-0">
                  <p className="text-xs text-muted-foreground">تسجيل عميل جديد في النظام</p>
                </CardContent>
                <CardFooter>
                  <Button size="sm" asChild variant="outline">
                    <Link to="/customers" search={{}}>
                      إضافة عميل
                    </Link>
                  </Button>
                </CardFooter>
              </Card>
            )}
            {canViewReports && (
              <Card className="cursor-pointer hover:shadow-[var(--shadow-elevated)] transition-shadow">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">التقارير المالية</CardTitle>
                  <FileText className="size-4 text-primary" />
                </CardHeader>
                <CardContent className="pt-0">
                  <p className="text-xs text-muted-foreground">عرض تقارير المبيعات والمخزون</p>
                </CardContent>
                <CardFooter>
                  <Button size="sm" asChild variant="outline">
                    <Link to="/reports" search={{}}>
                      عرض التقارير
                    </Link>
                  </Button>
                </CardFooter>
              </Card>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}

function ArrowRight({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m5 12 14 0" />
      <path d="m12 5 7 7" />
      <path d="m12 19 7-7" />
    </svg>
  );
}

function SummaryLink({
  to,
  title,
  value,
}: {
  to: "/sales" | "/cash" | "/inventory" | "/alerts" | "/customers";
  title: string;
  value: string;
}) {
  return (
    <Link
      to={to}
      className="block rounded-xl border bg-card p-4 hover:bg-muted focus-visible:outline focus-visible:outline-primary"
    >
      <span className="block text-sm text-muted-foreground">{title}</span>
      <strong className="block text-lg tabular-nums">{value}</strong>
    </Link>
  );
}

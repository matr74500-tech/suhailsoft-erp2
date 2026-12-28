/**
 * dashboard.tsx
 * صفحة لوحة التحكم المتقدمة (KPI Dashboard).
 * المسار: /dashboard
 *
 * تظهر المؤشرات الرئيسية للمبيعات والمخزون والعملاء مع رسم بياني.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  DollarSign,
  Package,
  Users,
  FileText,
  RefreshCw,
  ArrowUpLeft,
  Wallet,
  AlertTriangle,
  Clock,
  Home,
  TrendingUp,
  Activity,
  Receipt,
  RotateCcw,
  CreditCard,
  WalletCards,
  Star,
  Download,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { addDaysISO, todayISO, useSystemTimezone } from "@/lib/dates";
import { formatCurrency } from "@/lib/arabic";
import { cn } from "@/lib/utils";
import { AppShell } from "@/components/AppShell";
import { ErrorState, LoadingState } from "@/components/PageState";
import { useAuth } from "@/lib/use-auth";
import { Button } from "@/components/ui/button";
import { fetchDashboardKPIs, type DashboardKPIs } from "@/lib/dashboard-analytics";
import { DashboardStats } from "@/components/dashboard-stats";
import { DashboardSalesChart } from "@/components/dashboard-chart";
import { resolveSavedShortcuts, type DashboardShortcut } from "@/lib/dashboard-shortcuts";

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
  const { canPage, canField, session, can, canAction } = useAuth();
  const [kpis, setKpis] = useState<DashboardKPIs | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [period, setPeriod] = useState<"today" | "week" | "month">("today");
  const [collections, setCollections] = useState<number | null>(null);
  const [receiptError, setReceiptError] = useState(false);
  const [userShortcuts, setUserShortcuts] = useState<DashboardShortcut[]>([]);
  const [salesTarget, setSalesTarget] = useState<number>(() => {
    try {
      return Number(localStorage.getItem("dashboard_sales_target") ?? "0") || 0;
    } catch {
      return 0;
    }
  });
  const [targetInput, setTargetInput] = useState("");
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

  const loadUserShortcuts = useCallback(async () => {
    const userId = session?.user.id;
    if (!userId) return;
    const { data, error } = await supabase
      .from("home_shortcuts")
      .select("*")
      .eq("user_id", userId)
      .order("sort_order");
    if (error) return;
    const resolved = resolveSavedShortcuts(
      (data ?? []) as { id: string; label: string; page_path: string; icon: string }[],
      canPage,
      can("admin"),
    );
    setUserShortcuts(resolved);
  }, [session?.user.id, canPage, can]);

  useEffect(() => {
    void loadUserShortcuts();
  }, [loadUserShortcuts]);

  const canViewSales = canPage("sales");
  const canViewInventory = canPage("inventory");
  const canViewCustomers = canPage("customers");
  const canViewReports = canPage("reports");

  const canViewShortages = canViewInventory && canField("quantity") && canField("reorder_level");
  const canViewReorders = canPage("reorders");
  const canShowTopProducts = canViewSales && canViewInventory;
  const canShowTopCustomers = canViewSales && canViewCustomers;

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
        <LoadingState label="جاري تحميل بيانات لوحة التحكم…" className="min-h-[60vh]" />
      </AppShell>
    );
  }

  if (!kpis) {
    return (
      <AppShell title="لوحة التحكم المتقدمة">
        <div className="p-4">
          <ErrorState
            message="تعذر تحميل بيانات لوحة التحكم. يرجى المحاولة مرة أخرى."
            onRetry={() => void loadKPIs()}
          />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell title="لوحة التحكم المتقدمة">
      <div className="space-y-4" dir="rtl">
        {/* Compact Executive Header + Period Filter */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
              المؤشرات المالية والإدارية
            </h1>
            <p className="text-sm text-muted-foreground tabular-nums mt-1">
              الفترة:{" "}
              <span dir="ltr" className="font-medium">
                {from}
              </span>{" "}
              إلى{" "}
              <span dir="ltr" className="font-medium">
                {to}
              </span>{" "}
              · النواقص والاستحقاقات تعرض الوضع الحالي
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/50 p-1"
              role="group"
              aria-label="الفترة"
            >
              {(["today", "week", "month"] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={period === key}
                  onClick={() => setPeriod(key)}
                  className={cn(
                    "h-8 rounded-md px-4 text-sm font-bold transition-all duration-200",
                    period === key
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted",
                  )}
                >
                  {{ today: "اليوم", week: "الأسبوع", month: "الشهر" }[key]}
                </button>
              ))}
            </div>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs whitespace-nowrap gap-1.5"
              onClick={() => {
                const activeSales = selectedSales?.totalSales ?? 0;
                const activeInvoices = selectedSales?.totalInvoices ?? 0;
                const avgInvoice = selectedSales?.avgInvoiceValue ?? 0;
                const rows: string[] = [
                  "المؤشر,القيمة",
                  `المبيعات,${activeSales.toLocaleString("en-US")}`,
                  `عدد الفواتير,${activeInvoices.toLocaleString("en-US")}`,
                  `متوسط الفاتورة,${avgInvoice.toLocaleString("en-US")}`,
                  `المقبوضات,${(collections ?? 0).toLocaleString("en-US")}`,
                  `النواقص,${kpis.lowStockCount}`,
                ];
                const blob = new Blob(["\uFEFF" + rows.join("\n")], {
                  type: "text/csv;charset=utf-8;",
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `dashboard-${period}.csv`;
                a.click();
                URL.revokeObjectURL(url);
              }}
            >
              <Download className="size-3.5" />
              تصدير
            </Button>
            <Button variant="outline" size="sm" asChild className="h-8 text-xs whitespace-nowrap">
              <Link to="/">
                <Home className="size-3.5" />
                الرئيسية
              </Link>
            </Button>
            <Button
              size="sm"
              className="h-8 text-xs whitespace-nowrap"
              onClick={() => {
                void loadKPIs();
                void loadCollections();
              }}
              disabled={refreshing}
            >
              <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
              {refreshing ? "جارٍ التحديث…" : "تحديث"}
            </Button>
          </div>
        </header>

        {/* Period Summary Strip */}
        <section aria-label="ملخص الفترة" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {canViewSales && (
            <SummaryLink
              to="/sales"
              title="إجمالي المبيعات"
              value={
                selectedSales?.dateRange ? formatCurrency(selectedSales.totalSales) : "تعذّر التحميل"
              }
              icon={TrendingUp}
              tone="bg-success-soft text-success"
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
              icon={Wallet}
              tone="bg-info-soft text-info"
            />
          )}
          {canViewShortages && (
            <SummaryLink
              to={canPage("alerts") ? "/alerts" : "/inventory"}
              title="تنبيهات النقص"
              value={kpis.lowStockCount.toLocaleString("en-US")}
              subtitle={kpis.lowStockCount > 0 ? "عند حد الطلب" : "مستقر"}
              icon={AlertTriangle}
              tone={
                kpis.lowStockCount > 0
                  ? "bg-warning-soft text-warning-foreground dark:text-warning"
                  : "bg-success-soft text-success"
              }
            />
          )}
          {canViewCustomers && canViewSales && (
            <SummaryLink
              to="/customers"
              title="استحقاقات للمراجعة"
              value={kpis.overdueCustomersCount.toLocaleString("en-US")}
              subtitle={kpis.overdueCustomersCount > 0 ? "تحتاج متابعة" : "لا توجد متأخرات"}
              icon={Clock}
              tone={
                kpis.overdueCustomersCount > 0
                  ? "bg-destructive/10 text-destructive"
                  : "bg-success-soft text-success"
              }
            />
          )}
        </section>

        {/* Compact KPI Grid */}
        <DashboardStats kpis={kpis} />

        {/* Sales Chart */}
        {canViewSales && (
          <section className="rounded-lg border border-border bg-card p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-foreground">مبيعات الأيام السبعة الماضية</h2>
              <span className="text-xs text-muted-foreground tabular-nums">
                <span dir="ltr">{kpis.dailySalesChart[0]?.date ?? "—"}</span>
                <span className="mx-1">إلى</span>
                <span dir="ltr">{to}</span>
              </span>
            </div>
            <DashboardSalesChart data={kpis.dailySalesChart} height={240} />
          </section>
        )}

        {/* Balanced Top Products & Top Customers */}
        {(canShowTopProducts || canShowTopCustomers) && (
          <div
            className={cn(
              "grid items-stretch gap-4",
              canShowTopProducts && canShowTopCustomers ? "lg:grid-cols-2" : "lg:grid-cols-1",
            )}
          >
            {canShowTopProducts && (
              <section className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-card">
                <div className="flex items-center justify-between border-b border-border bg-muted/30 px-3.5 py-2.5">
                  <h2 className="text-sm font-bold text-foreground">أفضل الأصناف مبيعاً (الشهر)</h2>
                  <Button asChild variant="link" size="sm" className="h-auto px-0 text-xs">
                    <Link to="/inventory" search={{ q: "" }}>
                      عرض الكل
                      <ArrowUpLeft className="size-3.5" />
                    </Link>
                  </Button>
                </div>
                {kpis.topProducts.length > 0 ? (
                  <div className="max-h-[300px] overflow-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr>
                          <th className="w-9 text-center">#</th>
                          <th>الصنف</th>
                          <th>الكمية</th>
                          <th>الإيراد (ر.ي)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {kpis.topProducts.map((p, i) => (
                          <tr key={p.id}>
                            <td className="text-center text-xs font-semibold text-muted-foreground tabular-nums">
                              {i + 1}
                            </td>
                            <td>
                              <div className="font-semibold text-foreground">{p.name}</div>
                              <div className="text-[11px] text-muted-foreground">
                                {p.code ?? "بدون رمز"}
                              </div>
                            </td>
                            <td className="tabular-nums whitespace-nowrap">
                              {p.qty} {p.unit}
                            </td>
                            <td
                              dir="ltr"
                              className="text-start font-semibold text-foreground tabular-nums whitespace-nowrap"
                            >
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
                  <div className="flex flex-1 items-center justify-center p-8 text-center text-xs text-muted-foreground">
                    لا توجد بيانات مبيعات للأصناف هذا الشهر
                  </div>
                )}
              </section>
            )}

            {canShowTopCustomers && (
              <section className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-card">
                <div className="flex items-center justify-between border-b border-border bg-muted/30 px-3.5 py-2.5">
                  <h2 className="text-sm font-bold text-foreground">أفضل العملاء (الشهر)</h2>
                  <Button asChild variant="link" size="sm" className="h-auto px-0 text-xs">
                    <Link to="/customers" search={{}}>
                      عرض الكل
                      <ArrowUpLeft className="size-3.5" />
                    </Link>
                  </Button>
                </div>
                {kpis.topCustomers.length > 0 ? (
                  <div className="max-h-[300px] overflow-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr>
                          <th className="w-9 text-center">#</th>
                          <th>العميل</th>
                          <th>الفواتير</th>
                          <th>الإجمالي (ر.ي)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {kpis.topCustomers.map((c, i) => (
                          <tr key={c.name}>
                            <td className="text-center text-xs font-semibold text-muted-foreground tabular-nums">
                              {i + 1}
                            </td>
                            <td>
                              <div className="font-semibold text-foreground">{c.name}</div>
                              <div
                                dir="ltr"
                                className="text-start text-[11px] text-muted-foreground tabular-nums"
                              >
                                {c.phone ?? "—"}
                              </div>
                            </td>
                            <td className="text-muted-foreground tabular-nums whitespace-nowrap">
                              {c.invoiceCount} فاتورة
                            </td>
                            <td
                              dir="ltr"
                              className="text-start font-semibold text-foreground tabular-nums whitespace-nowrap"
                            >
                              {c.total.toLocaleString("en-US", {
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
                  <div className="flex flex-1 items-center justify-center p-8 text-center text-xs text-muted-foreground">
                    لا توجد بيانات عملاء هذا الشهر
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {/* Recent Activity Feed */}
        {kpis.recentActivity.length > 0 && (
          <section
            aria-label="الحركات الأخيرة"
            className="rounded-xl border border-border bg-card p-4 shadow-sm"
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-foreground">آخر الحركات</h2>
              <span className="text-xs text-muted-foreground tabular-nums">
                {kpis.recentActivity.length} حركة
              </span>
            </div>
            <ul className="space-y-2">
              {kpis.recentActivity.map((activity) => {
                const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
                  sale: DollarSign,
                  return: RotateCcw,
                  receipt: Receipt,
                  payment: CreditCard,
                  expense: WalletCards,
                };
                const Icon = iconMap[activity.type] ?? FileText;
                const toneMap: Record<string, string> = {
                  sale: "bg-success-soft text-success",
                  return: "bg-warning-soft text-warning-foreground dark:text-warning",
                  receipt: "bg-info-soft text-info",
                  payment: "bg-destructive/10 text-destructive",
                  expense: "bg-secondary text-primary",
                };
                return (
                  <li
                    key={activity.id}
                    className="flex items-center gap-3 rounded-md border border-border/50 bg-muted/20 px-3 py-2 text-sm"
                  >
                    <span
                      className={cn(
                        "flex size-10 shrink-0 items-center justify-center rounded-xl",
                        toneMap[activity.type] ?? "bg-secondary text-primary",
                      )}
                      aria-hidden="true"
                    >
                      <Icon className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-foreground">{activity.label}</div>
                      {activity.customerName && (
                        <div className="truncate text-[11px] text-muted-foreground">
                          {activity.customerName}
                        </div>
                      )}
                    </div>
                    <div className="shrink-0 text-end">
                      <div dir="ltr" className="font-semibold tabular-nums">
                        {activity.amount.toLocaleString("en-US", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </div>
                      <div className="text-[10px] text-muted-foreground">{activity.date}</div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* Custom Quick Actions from user shortcuts */}
        {userShortcuts.length > 0 && (
          <section aria-label="اختصاراتي السريعة" className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-foreground">اختصاراتي السريعة</h2>
              <Link to="/home_shortcuts" className="text-xs text-primary hover:underline">
                إدارة الاختصارات
              </Link>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {userShortcuts.map((shortcut) => (
                <QuickActionLink
                  key={shortcut.id}
                  to={shortcut.to}
                  search={shortcut.search ?? {}}
                  title={shortcut.label}
                  icon={Star}
                  tone="bg-warning-soft text-warning-foreground dark:text-warning"
                />
              ))}
            </div>
          </section>
        )}
        {userShortcuts.length === 0 && canAction("settings.manage") && (
          <section
            aria-label="اختصاراتي السريعة"
            className="rounded-lg border border-dashed border-border bg-muted/20 p-3 text-center"
          >
            <p className="text-xs text-muted-foreground mb-2">لا توجد اختصارات مخصصة بعد</p>
            <Link to="/home_shortcuts" className="text-xs text-primary hover:underline">
              إضافة اختصار
            </Link>
          </section>
        )}

        {/* Sales vs Target */}
        <section
          aria-label="الهدف مقابل الإيراد"
          className="rounded-xl border border-border bg-card p-4 shadow-sm"
        >
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-foreground">الهدف مقابل الإيراد</h2>
            <span className="text-xs text-muted-foreground tabular-nums">
              {salesTarget > 0
                ? `${Math.min(100, Math.round(((selectedSales?.totalSales ?? 0) / salesTarget) * 100))}%`
                : "غير محدد"}
            </span>
          </div>
          {salesTarget > 0 ? (
            <div className="space-y-2">
              <div className="h-3 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-500"
                  style={{
                    width: `${Math.min(100, ((selectedSales?.totalSales ?? 0) / salesTarget) * 100)}%`,
                  }}
                />
              </div>
              <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
                <span>الفعلي: {(selectedSales?.totalSales ?? 0).toLocaleString("en-US")}</span>
                <span>الهدف: {salesTarget.toLocaleString("en-US")}</span>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <input
                type="number"
                placeholder="أدخل الهدف"
                value={targetInput}
                onChange={(e) => setTargetInput(e.target.value)}
                className="flex-1 rounded-md border border-border bg-background px-3 py-1.5 text-sm"
              />
              <Button
                size="sm"
                onClick={() => {
                  const v = Number(targetInput);
                  if (v > 0) {
                    setSalesTarget(v);
                    try {
                      localStorage.setItem("dashboard_sales_target", String(v));
                    } catch {
                      /* ignore */
                    }
                    setTargetInput("");
                  }
                }}
              >
                حفظ
              </Button>
            </div>
          )}
          {salesTarget > 0 && (
            <button
              type="button"
              onClick={() => {
                setSalesTarget(0);
                try {
                  localStorage.removeItem("dashboard_sales_target");
                } catch {
                  /* ignore */
                }
              }}
              className="mt-2 text-xs text-muted-foreground hover:text-destructive"
            >
              إلغاء الهدف
            </button>
          )}
        </section>

        {/* Compact Quick Actions */}
        <section aria-label="إجراءات سريعة" className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {canViewSales && (
            <QuickActionLink
              to="/sales/pos"
              search={{ view: "pos" }}
              title="فاتورة مبيعات جديدة"
              icon={DollarSign}
              tone="bg-success-soft text-success"
            />
          )}
          {canViewInventory && (
            <QuickActionLink
              to="/inventory"
              search={{ q: "" }}
              title="إضافة صنف جديد"
              icon={Package}
              tone="bg-secondary text-primary"
            />
          )}
          {canViewCustomers && (
            <QuickActionLink
              to="/customers"
              search={{}}
              title="إضافة عميل جديد"
              icon={Users}
              tone="bg-info-soft text-info"
            />
          )}
          {canViewReports && (
            <QuickActionLink
              to="/reports"
              search={{}}
              title="التقارير المالية"
              icon={FileText}
              tone="bg-warning-soft text-warning-foreground dark:text-warning"
            />
          )}
        </section>
      </div>
    </AppShell>
  );
}

function QuickActionLink({
  to,
  search,
  title,
  icon: Icon,
  tone,
}: {
  to: string;
  search: Record<string, string | undefined>;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: string;
}) {
  return (
    <Link
      to={to}
      search={search}
      className="group flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3.5 shadow-sm transition-all duration-200 hover:border-primary/50 hover:bg-secondary/30 hover:shadow-md focus-visible:outline-2 focus-visible:outline-primary"
    >
      <span
        className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg", tone)}
        aria-hidden="true"
      >
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-bold text-foreground">{title}</span>
      <ArrowUpLeft
        className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:-translate-x-1 group-hover:text-primary"
        aria-hidden="true"
      />
    </Link>
  );
}

function SummaryLink({
  to,
  title,
  value,
  subtitle,
  icon: Icon,
  tone,
}: {
  to: "/sales" | "/cash" | "/inventory" | "/alerts" | "/customers";
  title: string;
  value: string;
  subtitle?: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: string;
}) {
  return (
    <Link
      to={to}
      className="group flex items-center gap-4 rounded-xl border border-border bg-card px-4 py-4 shadow-sm transition-all duration-200 hover:border-primary/50 hover:bg-secondary/30 hover:shadow-md focus-visible:outline-2 focus-visible:outline-primary"
    >
      <span
        className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", tone)}
        aria-hidden="true"
      >
        <Icon className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <span className="block truncate text-xs font-semibold text-muted-foreground">{title}</span>
        <strong dir="ltr" className="block text-start text-xl font-extrabold tabular-nums">
          {value}
        </strong>
        {subtitle && (
          <span className="block truncate text-[11px] text-muted-foreground">{subtitle}</span>
        )}
      </div>
      <ArrowUpLeft
        className="size-4 shrink-0 text-muted-foreground/60 transition-transform duration-150 group-hover:-translate-x-1 group-hover:text-primary"
        aria-hidden="true"
      />
    </Link>
  );
}

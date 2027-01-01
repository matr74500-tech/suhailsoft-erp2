import { addDaysISO, loadSystemTimezoneSetting, todayISO, type SystemTimezone } from "@/lib/dates";
import { loadVisibleProducts } from "@/lib/visible-products";
/**
 * dashboard-analytics.ts
 * مكتبة تحليلات لوحة التحكم المتقدمة (KPI Dashboard).
 *
 * توفر دوال لجلب وتحليل بيانات المبيعات والمخزون والعملاء لعرضها على لوحة التحكم.
 * جميع الدوال تعتمد على استعلامات قاعدة البيانات المباشرة والجداول الموجودة في المشروع.
 */

import { supabase } from "@/integrations/supabase/client";
import { branchScoped } from "@/lib/branch-scope";
import type { Tables } from "@/integrations/supabase/types";
import { formatNumber, formatCurrency } from "@/lib/arabic";
import {
  getOverdueCustomers,
  getAssistantSalesTotals,
  loadReportInvoices,
  loadReportReturns,
  loadReportItems,
  getLowStockItems,
  type OverdueCustomer,
  type LowStockItem,
} from "@/lib/assistant";
import { toast } from "sonner";
import { errorMessage } from "./utils";

/** أنواع الفترات الزمنية للتقارير */
export type DashboardPeriod = "today" | "week" | "month";

/** بيانات المبيعات لفترة زمنية */
export type SalesSummary = {
  period: DashboardPeriod;
  totalSales: number;
  totalInvoices: number;
  avgInvoiceValue: number;
  dateRange: string;
  /** بيانات الفترة المقابلة من المدة السابقة للمقارنة */
  previousTotalSales: number;
  previousTotalInvoices: number;
  previousDateRange: string;
};

/** بيانات الرسم البياني (مبيعات يومية) */
export type DailySalesPoint = {
  date: string;
  label: string;
  sales: number;
  invoices: number;
};

/** أفضل المنتجات مبيعاً */
export type TopProduct = {
  id: string;
  unit: string;
  name: string;
  code: string | null;
  qty: number;
  revenue: number;
};

/** أفضل العملاء */
export type TopCustomer = {
  name: string;
  phone: string | null;
  total: number;
  invoiceCount: number;
};

/** حركة أخيرة في النظام (فاتورة، سند، مصروف، مرتجع) */
export type RecentActivity = {
  id: string;
  date: string;
  type: "sale" | "return" | "receipt" | "payment" | "expense";
  label: string;
  customerName: string | null;
  amount: number;
  status: string;
};

/** ملخص لوحة التحكم الكامل */
export type DashboardKPIs = {
  todaySales: SalesSummary;
  weekSales: SalesSummary;
  monthSales: SalesSummary;
  totalCustomers: number;
  newCustomersToday: number;
  lowStockCount: number;
  overdueCustomersCount: number;
  totalProducts: number;
  pendingReorders: number;
  dailySalesChart: DailySalesPoint[];
  topProducts: TopProduct[];
  topCustomers: TopCustomer[];
  recentActivity: RecentActivity[];
};

/** 가져 اسم المتجر من الإعدادات */
async function getShopName(): Promise<string> {
  try {
    const { data } = await supabase
      .from("app_settings")
      .select("business_name, shop_name")
      .maybeSingle();
    return data?.business_name || data?.shop_name || "متجري";
  } catch {
    return "متجري";
  }
}

/** يحسب حدود الفترة السابقة للمقارنة (نفس المدة الزمنية، لل الفترة التي تسبق الحالية مباشرة) */
function previousPeriodBounds(
  period: DashboardPeriod,
  tzSetting?: SystemTimezone | null,
): { start: string; end: string } {
  const end = todayISO(tzSetting);
  const day = new Date(end + "T00:00:00Z").getUTCDay();

  if (period === "today") {
    // أمس بالكامل
    const yesterday = addDaysISO(end, -1);
    return { start: yesterday, end: addDaysISO(yesterday, 1) };
  }
  if (period === "week") {
    // الأسبوع السابق: نفس أيام الأسبوع قبل 7 أيام
    const weekStart = addDaysISO(end, -((day + 6) % 7));
    const prevStart = addDaysISO(weekStart, -7);
    const prevEnd = addDaysISO(end, -7);
    return { start: prevStart, end: addDaysISO(prevEnd, 1) };
  }
  // "month": الشهر السابق بالكامل
  const firstOfCurrent = end.slice(0, 7) + "-01";
  const firstOfPrevious = addDaysISO(firstOfCurrent, -1).slice(0, 7) + "-01";
  return { start: firstOfPrevious, end: firstOfCurrent };
}

/** جلب ملخص المبيعات لفترة زمنية مع بيانات الفترة السابقة للمقارنة */
async function fetchSalesSummary(period: DashboardPeriod): Promise<SalesSummary> {
  try {
    const tzSetting = await loadSystemTimezoneSetting();
    const { start, end, total, count } = await getAssistantSalesTotals(
      period === "today" ? "day" : period,
    );

    const { start: prevStart, end: prevEnd } = previousPeriodBounds(period, tzSetting);
    const [{ data: prevInvoices }, { data: prevReturns }] = await Promise.all([
      loadReportInvoices(prevStart, prevEnd),
      loadReportReturns(prevStart, prevEnd).catch(() => ({ data: [] as { total_yer: number }[] })),
    ]);
    const prevGross = prevInvoices.reduce((sum, row) => sum + Number(row.total_yer), 0);
    const prevRet = prevReturns.reduce((sum, row) => sum + Number(row.total_yer), 0);
    const prevTotal = prevGross - prevRet;

    return {
      period,
      totalSales: total,
      totalInvoices: count,
      avgInvoiceValue: count ? total / count : 0,
      dateRange: start === end ? end : `${start} — ${end}`,
      previousTotalSales: prevTotal,
      previousTotalInvoices: prevInvoices.length,
      previousDateRange:
        prevStart === addDaysISO(prevEnd, -1)
          ? prevEnd
          : `${prevStart} — ${addDaysISO(prevEnd, -1)}`,
    };
  } catch (error) {
    toast.error(`تعذر جلب ملخص المبيعات: ${errorMessage(error)}`);
    return {
      period,
      totalSales: 0,
      totalInvoices: 0,
      avgInvoiceValue: 0,
      dateRange: "",
      previousTotalSales: 0,
      previousTotalInvoices: 0,
      previousDateRange: "",
    };
  }
}

/** جلب بيانات الرسم البياني للمبيعات اليومية (آخر 7 أيام) */
async function fetchDailySalesChart(): Promise<DailySalesPoint[]> {
  try {
    const end = todayISO(await loadSystemTimezoneSetting());
    const start = addDaysISO(end, -6);
    const endExclusive = addDaysISO(end, 1);
    const [{ data }, { data: returns }] = await Promise.all([
      loadReportInvoices(start, endExclusive),
      loadReportReturns(start, endExclusive).catch(() => ({
        data: [] as { document_date: string; total_yer: number }[],
      })),
    ]);
    return summarizeDailySales(start, data, returns);
  } catch (error) {
    toast.error(`تعذر جلب بيانات الرسم البياني: ${errorMessage(error)}`);
    return [];
  }
}

export function summarizeDailySales(
  start: string,
  invoices: { document_date: string; total_yer: number }[],
  returns: { document_date: string; total_yer: number }[] = [],
): DailySalesPoint[] {
  const days = Array.from({ length: 7 }, (_, offset) => {
    const date = addDaysISO(start, offset);
    return {
      date,
      label: new Intl.DateTimeFormat("ar", { weekday: "short", timeZone: "UTC" }).format(
        new Date(date + "T00:00:00Z"),
      ),
      sales: 0,
      invoices: 0,
    };
  });
  const byDate = new Map(days.map((day) => [day.date, day]));
  for (const invoice of invoices) {
    const day = byDate.get(invoice.document_date);
    if (day) {
      day.sales += Number(invoice.total_yer);
      day.invoices += 1;
    }
  }
  for (const ret of returns) {
    const day = byDate.get(ret.document_date);
    if (day) {
      day.sales -= Number(ret.total_yer);
    }
  }
  return days;
}

/** جلب أفضل المنتجات مبيعاً (الفترة الحالية - الشهر) */
async function fetchTopProducts(limit: number = 5): Promise<TopProduct[]> {
  try {
    const end = todayISO(await loadSystemTimezoneSetting());
    const { data: invoices } = await loadReportInvoices(
      end.slice(0, 7) + "-01",
      addDaysISO(end, 1),
    );
    if (!invoices.length) return [];
    const [items, catalog] = await Promise.all([
      loadReportItems(invoices.map(({ id }) => id)),
      loadVisibleProducts(),
    ]);
    const products = new Map(catalog.data.map((product) => [product.id, product]));
    const totals = new Map<string, TopProduct>();
    for (const row of items) {
      const product = products.get(row.product_id);
      if (!product) continue;
      const entry = totals.get(row.product_id) ?? {
        id: row.product_id,
        name: product.name || "—",
        code: product.code,
        qty: 0,
        revenue: 0,
        unit: product.unit,
      };
      entry.qty += Number(row.quantity) * (Number(row.conversion_factor) || 1);
      entry.revenue += Number(row.quantity) * Number(row.unit_price_yer);
      totals.set(row.product_id, entry);
    }
    return [...totals.values()].sort((x, y) => y.revenue - x.revenue).slice(0, limit);
  } catch (error) {
    toast.error(`تعذر جلب أفضل المنتجات: ${errorMessage(error)}`);
    return [];
  }
}

/** جلب أفضل العملاء (الفترة الحالية - الشهر) */
async function fetchTopCustomers(limit: number = 5): Promise<TopCustomer[]> {
  try {
    const end = todayISO(await loadSystemTimezoneSetting());
    const { data: invoices } = await loadReportInvoices(
      end.slice(0, 7) + "-01",
      addDaysISO(end, 1),
    );

    const customerMap = new Map<string, { name: string; total: number; count: number }>();
    (invoices ?? []).forEach((inv) => {
      if (!inv.customer_id) return;
      const existing = customerMap.get(inv.customer_id) ?? {
        name: inv.customer_name || "عميل",
        total: 0,
        count: 0,
      };
      existing.total += Number(inv.total_yer || 0);
      existing.count += 1;
      customerMap.set(inv.customer_id, existing);
    });

    const result: TopCustomer[] = [];
    for (const [id, data] of customerMap) {
      result.push({
        name: data.name,
        phone: null, // We don't have phone in this query, can be fetched separately if needed
        total: data.total,
        invoiceCount: data.count,
      });
    }

    return result.sort((a, b) => b.total - a.total).slice(0, limit);
  } catch (error) {
    toast.error(`تعذر جلب أفضل العملاء: ${errorMessage(error)}`);
    return [];
  }
}

/** جلب عدد الأصناف المسجلة إجمالياً */
async function fetchTotalProducts(): Promise<number> {
  try {
    return (await loadVisibleProducts()).data.length;
  } catch {
    return 0;
  }
}

/** جلب عدد طلبات التوريد المعلقة */
async function fetchPendingReorders(): Promise<number> {
  try {
    const { count, error } = await branchScoped((apply) =>
      apply(
        supabase
          .from("reorder_requests")
          .select("*", { count: "exact", head: true })
          .eq("status", "pending"),
      ),
    );
    if (error) throw error;
    return count ?? 0;
  } catch {
    return 0;
  }
}

/** جلب عدد العملاء الإجمالي والعملاء الجدد اليوم */
async function fetchCustomerStats(): Promise<{
  totalCustomers: number;
  newCustomersToday: number;
}> {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const startISO = today.toISOString();
    const endISO = new Date(today);
    endISO.setHours(23, 59, 59, 999);

    const [totalResult, newResult] = await Promise.all([
      branchScoped((apply) =>
        apply(supabase.from("customers").select("*", { count: "exact", head: true })),
      ),
      branchScoped((apply) =>
        apply(
          supabase
            .from("customers")
            .select("id")
            .gte("created_at", startISO)
            .lte("created_at", endISO.toISOString()),
        ),
      ),
    ]);

    if (totalResult.error) throw totalResult.error;
    if (newResult.error) throw newResult.error;

    return {
      totalCustomers: totalResult.count ?? 0,
      newCustomersToday: (newResult.data ?? []).length,
    };
  } catch {
    return { totalCustomers: 0, newCustomersToday: 0 };
  }
}

/** جلب الحركات الأخيرة (آخر 10) عبر الفواتير، المرتجعات، السندات، والمصروفات */
async function fetchRecentActivity(): Promise<RecentActivity[]> {
  try {
    const [invoices, returns, vouchers, expenses] = await Promise.all([
      supabase
        .from("sales_invoices")
        .select("id, document_date, total_yer, status, customer_name, number")
        .eq("status", "posted")
        .order("document_date", { ascending: false })
        .limit(5),
      supabase
        .from("sales_returns")
        .select("id, document_date, total_yer, status, customer_name")
        .eq("status", "posted")
        .order("document_date", { ascending: false })
        .limit(5),
      supabase
        .from("vouchers")
        .select("id, document_date, amount, status, payee, kind")
        .eq("status", "posted")
        .order("document_date", { ascending: false })
        .limit(5),
      supabase
        .from("general_expenses")
        .select("id, expense_date, amount, category, description")
        .order("expense_date", { ascending: false })
        .limit(5),
    ]);

    const activities: RecentActivity[] = [];

    invoices.data?.forEach((inv) => {
      activities.push({
        id: inv.id,
        date: inv.document_date,
        type: "sale",
        label: `فاتورة مبيعات${inv.number ? ` #${inv.number}` : ""}`,
        customerName: inv.customer_name ?? null,
        amount: Number(inv.total_yer ?? 0),
        status: inv.status,
      });
    });

    returns.data?.forEach((ret) => {
      activities.push({
        id: ret.id,
        date: ret.document_date,
        type: "return",
        label: "مرتجع مبيعات",
        customerName: ret.customer_name ?? null,
        amount: Number(ret.total_yer ?? 0),
        status: ret.status,
      });
    });

    vouchers.data?.forEach((v) => {
      const isReceipt = v.kind === "receipt";
      activities.push({
        id: v.id,
        date: v.document_date,
        type: isReceipt ? "receipt" : "payment",
        label: isReceipt ? "سند قبض" : "سند صرف",
        customerName: v.payee ?? null,
        amount: Number(v.amount ?? 0),
        status: v.status,
      });
    });

    expenses.data?.forEach((e) => {
      activities.push({
        id: e.id,
        date: e.expense_date,
        type: "expense",
        label: e.description || e.category || "مصروف",
        customerName: null,
        amount: Number(e.amount ?? 0),
        status: "posted",
      });
    });

    return activities.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);
  } catch {
    return [];
  }
}

/** جلب جميع مؤشرات لوحة التحكم (KPIs) */
export async function fetchDashboardKPIs(access: {
  sales: boolean;
  customers: boolean;
  inventory: boolean;
  shortages: boolean;
  reorders: boolean;
}): Promise<DashboardKPIs> {
  function noSales(period: DashboardPeriod): SalesSummary {
    return {
      period,
      totalSales: 0,
      totalInvoices: 0,
      avgInvoiceValue: 0,
      dateRange: "",
      previousTotalSales: 0,
      previousTotalInvoices: 0,
      previousDateRange: "",
    };
  }
  try {
    const [
      todaySales,
      weekSales,
      monthSales,
      customerStats,
      lowStockItems,
      overdueCustomers,
      totalProducts,
      pendingReorders,
      dailySalesChart,
      topProducts,
      topCustomers,
      recentActivity,
    ] = await Promise.all([
      access.sales ? fetchSalesSummary("today") : noSales("today"),
      access.sales ? fetchSalesSummary("week") : noSales("week"),
      access.sales ? fetchSalesSummary("month") : noSales("month"),
      access.customers ? fetchCustomerStats() : { totalCustomers: 0, newCustomersToday: 0 },
      access.shortages ? getLowStockItems() : [],
      access.customers && access.sales ? getOverdueCustomers() : [],
      access.inventory ? fetchTotalProducts() : 0,
      access.reorders ? fetchPendingReorders() : 0,
      access.sales ? fetchDailySalesChart() : [],
      access.sales && access.inventory ? fetchTopProducts(5) : [],
      access.sales && access.customers ? fetchTopCustomers(5) : [],
      access.sales ? fetchRecentActivity() : [],
    ]);

    return {
      todaySales,
      weekSales,
      monthSales,
      totalCustomers: customerStats.totalCustomers,
      newCustomersToday: customerStats.newCustomersToday,
      lowStockCount: lowStockItems.length,
      overdueCustomersCount: overdueCustomers.length,
      totalProducts,
      pendingReorders,
      dailySalesChart,
      topProducts,
      topCustomers,
      recentActivity,
    };
  } catch (error) {
    toast.error(`تعذر جلب بيانات لوحة التحكم: ${errorMessage(error)}`);
    return {
      todaySales: {
        ...noSales("today"),
        dateRange: "اليوم",
      },
      weekSales: {
        ...noSales("week"),
        dateRange: "الأسبوع",
      },
      monthSales: {
        ...noSales("month"),
        dateRange: "الشهر",
      },
      totalCustomers: 0,
      newCustomersToday: 0,
      lowStockCount: 0,
      overdueCustomersCount: 0,
      totalProducts: 0,
      pendingReorders: 0,
      dailySalesChart: [],
      topProducts: [],
      topCustomers: [],
      recentActivity: [],
    };
  }
}

/** تنسيق العملة للعرض في بطاقات الإحصاءات */
export function formatMoney(value: number): string {
  return formatCurrency(value);
}

/** تنسيق الرقم للعرض */
export function formatCount(value: number): string {
  return formatNumber(value);
}

/** الحصول على لون الحالة بناءً على القيمة والهدف */
export function getStatusTone(
  current: number,
  target: number | null,
):
  | "bg-success-soft text-success"
  | "bg-warning-soft text-warning-foreground"
  | "bg-info-soft text-info"
  | "bg-secondary text-primary" {
  if (target === null) return "bg-secondary text-primary";
  if (current >= target) return "bg-success-soft text-success";
  if (current >= target * 0.7) return "bg-warning-soft text-warning-foreground";
  return "bg-info-soft text-info";
}

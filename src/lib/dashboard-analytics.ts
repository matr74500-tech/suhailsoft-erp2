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
  getLowStockItems,
  type OverdueCustomer,
  type LowStockItem,
} from "@/lib/assistant";
import { toast } from "sonner";

/** أنواع الفترات الزمنية للتقارير */
export type DashboardPeriod = "today" | "week" | "month";

/** بيانات المبيعات لفترة زمنية */
export type SalesSummary = {
  period: DashboardPeriod;
  totalSales: number;
  totalInvoices: number;
  avgInvoiceValue: number;
  dateRange: string;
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

/** جلب ملخص المبيعات لفترة زمنية */
async function fetchSalesSummary(period: DashboardPeriod): Promise<SalesSummary> {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let startDate: Date;
    let endDate: Date;
    let label: string;

    if (period === "today") {
      startDate = new Date(today);
      endDate = new Date(today);
      endDate.setHours(23, 59, 59, 999);
      label = today.toLocaleDateString("ar-SA", {
        weekday: "short",
        day: "numeric",
        month: "short",
      });
    } else if (period === "week") {
      startDate = new Date(today);
      startDate.setDate(today.getDate() - 6);
      startDate.setHours(0, 0, 0, 0);
      endDate = new Date(today);
      endDate.setHours(23, 59, 59, 999);
      label = "آخر 7 أيام";
    } else {
      // month
      startDate = new Date(today.getFullYear(), today.getMonth(), 1);
      startDate.setHours(0, 0, 0, 0);
      endDate = new Date(today);
      endDate.setHours(23, 59, 59, 999);
      label = today.toLocaleDateString("ar-SA", { month: "long" });
    }

    const startISO = startDate.toISOString();
    const endISO = endDate.toISOString();

    const { data: invoices, error } = await branchScoped((apply) =>
      apply(
        supabase
          .from("sales_invoices")
          .select("id, number, total_yer, created_at, customer_id")
          .gte("created_at", startISO)
          .lte("created_at", endISO)
          .eq("status", "posted"),
      ),
    );

    if (error) throw error;

    const postedInvoices = invoices ?? [];
    const totalSales = postedInvoices.reduce((sum, inv) => sum + Number(inv.total_yer || 0), 0);
    const totalInvoices = postedInvoices.length;
    const avgInvoiceValue = totalInvoices > 0 ? totalSales / totalInvoices : 0;

    return {
      period,
      totalSales,
      totalInvoices,
      avgInvoiceValue,
      dateRange: label,
    };
  } catch (error) {
    toast.error(
      `تعذر جلب ملخص المبيعات: ${error instanceof Error ? error.message : String(error)}`,
    );
    return {
      period,
      totalSales: 0,
      totalInvoices: 0,
      avgInvoiceValue: 0,
      dateRange: "",
    };
  }
}

/** جلب بيانات الرسم البياني للمبيعات اليومية (آخر 7 أيام) */
async function fetchDailySalesChart(): Promise<DailySalesPoint[]> {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const startDate = new Date(today);
    startDate.setDate(today.getDate() - 6);
    startDate.setHours(0, 0, 0, 0);

    const endDate = new Date(today);
    endDate.setHours(23, 59, 59, 999);

    const startISO = startDate.toISOString();
    const endISO = endDate.toISOString();

    const { data: invoices, error } = await branchScoped((apply) =>
      apply(
        supabase
          .from("sales_invoices")
          .select("id, total_yer, created_at")
          .gte("created_at", startISO)
          .lte("created_at", endISO)
          .eq("status", "posted")
          .order("created_at", { ascending: true }),
      ),
    );

    if (error) throw error;

    const postedInvoices = invoices ?? [];

    // Initialize 7 days with zero
    const days: DailySalesPoint[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() - (6 - i));
      d.setHours(0, 0, 0, 0);
      days.push({
        date: d.toISOString().slice(0, 10),
        label: d.toLocaleDateString("ar-SA", { weekday: "short" }),
        sales: 0,
        invoices: 0,
      });
    }

    // Aggregate sales per day
    postedInvoices.forEach((inv) => {
      const invDate = new Date(inv.created_at);
      invDate.setHours(0, 0, 0, 0);
      const dayIndex = Math.floor(
        (invDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24),
      );
      if (dayIndex >= 0 && dayIndex < 7) {
        const day = days[dayIndex];
        if (day) {
          day.sales += Number(inv.total_yer || 0);
          day.invoices += 1;
        }
      }
    });

    return days;
  } catch (error) {
    toast.error(
      `تعذر جلب بيانات الرسم البياني: ${error instanceof Error ? error.message : String(error)}`,
    );
    return [];
  }
}

/** جلب أفضل المنتجات مبيعاً (الفترة الحالية - الشهر) */
async function fetchTopProducts(limit: number = 5): Promise<TopProduct[]> {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const startDate = new Date(today.getFullYear(), today.getMonth(), 1);
    startDate.setHours(0, 0, 0, 0);
    const endDate = new Date(today);
    endDate.setHours(23, 59, 59, 999);

    const { data: invoices, error: invoicesError } = await branchScoped((apply) =>
      apply(
        supabase
          .from("sales_invoices")
          .select("id")
          .gte("created_at", startDate.toISOString())
          .lte("created_at", endDate.toISOString())
          .eq("status", "posted"),
      ),
    );

    if (invoicesError) throw invoicesError;

    const invoiceIds = (invoices ?? []).map((inv) => inv.id);

    if (invoiceIds.length === 0) return [];

    const { data: items, error: itemsError } = await supabase
      .from("sales_items")
      .select("product_id, quantity, unit_price_yer")
      .in("invoice_id", invoiceIds);

    if (itemsError) throw itemsError;

    const productMap = new Map<string, { qty: number; revenue: number }>();
    (items ?? []).forEach((item) => {
      const existing = productMap.get(item.product_id) ?? { qty: 0, revenue: 0 };
      existing.qty += Number(item.quantity);
      existing.revenue += Number(item.quantity) * Number(item.unit_price_yer);
      productMap.set(item.product_id, existing);
    });

    const productIds = Array.from(productMap.keys());
    const { data: productNames, error: namesError } = await supabase
      .from("products")
      .select("id, name, code")
      .in("id", productIds);

    if (!namesError) {
      (productNames ?? []).forEach((p) => {
        const existing = productMap.get(p.id);
        if (existing) {
          // Store name and code in a separate map since we can't modify the value type easily
          // We'll handle this below
        }
      });
    }

    // Build result with names
    const result: TopProduct[] = [];
    for (const [id, data] of productMap) {
      const productInfo = (productNames ?? []).find((p) => p.id === id);
      result.push({
        name: productInfo?.name || "صنف غير محدد",
        code: productInfo?.code ?? null,
        qty: data.qty,
        revenue: data.revenue,
      });
    }

    return result.sort((a, b) => b.revenue - a.revenue).slice(0, limit);
  } catch (error) {
    toast.error(
      `تعذر جلب أفضل المنتجات: ${error instanceof Error ? error.message : String(error)}`,
    );
    return [];
  }
}

/** جلب أفضل العملاء (الفترة الحالية - الشهر) */
async function fetchTopCustomers(limit: number = 5): Promise<TopCustomer[]> {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const startDate = new Date(today.getFullYear(), today.getMonth(), 1);
    startDate.setHours(0, 0, 0, 0);
    const endDate = new Date(today);
    endDate.setHours(23, 59, 59, 999);

    const { data: invoices, error } = await branchScoped((apply) =>
      apply(
        supabase
          .from("sales_invoices")
          .select("id, total_yer, customer_id, customer_name")
          .gte("created_at", startDate.toISOString())
          .lte("created_at", endDate.toISOString())
          .eq("status", "posted"),
      ),
    );

    if (error) throw error;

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
    toast.error(`تعذر جلب أفضل العملاء: ${error instanceof Error ? error.message : String(error)}`);
    return [];
  }
}

/** جلب عدد الأصناف المسجلة إجمالياً */
async function fetchTotalProducts(): Promise<number> {
  try {
    const { count, error } = await branchScoped((apply) =>
      apply(supabase.from("products").select("*", { count: "exact", head: true })),
    );
    if (error) throw error;
    return count ?? 0;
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
          .neq("status", "received"),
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

/** جلب جميع مؤشرات لوحة التحكم (KPIs) */
export async function fetchDashboardKPIs(): Promise<DashboardKPIs> {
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
    ] = await Promise.all([
      fetchSalesSummary("today"),
      fetchSalesSummary("week"),
      fetchSalesSummary("month"),
      fetchCustomerStats(),
      getLowStockItems(),
      getOverdueCustomers(),
      fetchTotalProducts(),
      fetchPendingReorders(),
      fetchDailySalesChart(),
      fetchTopProducts(5),
      fetchTopCustomers(5),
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
    };
  } catch (error) {
    toast.error(
      `تعذر جلب بيانات لوحة التحكم: ${error instanceof Error ? error.message : String(error)}`,
    );
    return {
      todaySales: {
        period: "today",
        totalSales: 0,
        totalInvoices: 0,
        avgInvoiceValue: 0,
        dateRange: "اليوم",
      },
      weekSales: {
        period: "week",
        totalSales: 0,
        totalInvoices: 0,
        avgInvoiceValue: 0,
        dateRange: "الأسبوع",
      },
      monthSales: {
        period: "month",
        totalSales: 0,
        totalInvoices: 0,
        avgInvoiceValue: 0,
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

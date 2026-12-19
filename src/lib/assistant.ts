/**
 * assistant.ts
 * مكتبة نظام المساعد المجاني (Free Assistant).
 *
 * يقدم المساعد مهام تجارية تلقائية ومجانية بالكامل بدون أي خدمات خارجية مدفوعة:
 * - عروض العملاء التلقائية (إرسال عروض للعملاء بناءً على تاريخ الشراء)
 * - متابعة المتأخرين في السداد (قائمة العملاء المتأخرين)
 * - الأصناف الناقصة (قائمة الأصناف التي وصلت لمستوى إعادة الطلب)
 * - الأصناف الراكدة (قائمة الأصناف التي لا توجد لها حركة منذ فترة)
 * - الأصناف القريبة من انتهاء الصلاحية (قائمة الأصناف التي تقترب من انتهاء صلاحيتها)
 * - تقارير يومية/أسبوعية يمكن إرسالها عبر واتساب/بريد إلكتروني/رسائل نصية
 *
 * جميع الوظائف تعتمد على استعلامات قاعدة البيانات المباشرة والجداول الموجودة في المشروع.
 */

import { supabase } from "@/integrations/supabase/client";
import { branchScoped } from "@/lib/branch-scope";
import type { Tables } from "@/integrations/supabase/types";
import { formatNumber, formatCurrency } from "@/lib/arabic";
import { buildWhatsAppUrl, type SharePayload } from "@/lib/share";
import { toast } from "sonner";

/** أنواع مهام المساعد */
export type AssistantTaskType =
  | "customer_offers" // عروض العملاء التلقائية
  | "overdue_payments" // متابعة المتأخرين في السداد
  | "low_stock" // الأصناف الناقصة
  | "stagnant_stock" // الأصناف الراكدة
  | "expiring_stock" // الأصناف القريبة من انتهاء الصلاحية
  | "daily_report" // تقرير يومي
  | "weekly_report"; // تقرير أسبوعي

/** حالة المهمة */
export type AssistantTaskStatus = "pending" | "completed" | "failed";

/** نتيجة مهمة المساعد */
export type AssistantTaskResult = {
  id: string;
  type: AssistantTaskType;
  status: AssistantTaskStatus;
  message: string;
  data?: unknown;
  createdAt: string;
  sentVia?: "whatsapp" | "email" | "sms" | "none";
};

/** إعدادات المساعد */
export type AssistantSettings = {
  /** تفعيل/تعطيل المساعد بالكامل */
  enabled: boolean;
  /** عدد الأيام التي تعتبر بعدها الصنف راكداً (بدون حركة) */
  stagnantDays: number;
  /** عدد الأيام التي تعتبر بعدها الصنف قريباً من انتهاء الصلاحية */
  expiringDays: number;
  /** تفعيل إرسال العروض للعملاء تلقائياً */
  autoSendCustomerOffers: boolean;
  /** تفعيل إرسال تنبيهات المتأخرين تلقائياً */
  autoSendOverdueAlerts: boolean;
  /** تفعيل إرسال تنبيهات المخزون تلقائياً */
  autoSendStockAlerts: boolean;
  /** قناة الإرسال المفضلة */
  preferredChannel: "whatsapp" | "email" | "sms";
};

/** إعدادات المساعد الافتراضية */
export const DEFAULT_ASSISTANT_SETTINGS: AssistantSettings = {
  enabled: true,
  stagnantDays: 90,
  expiringDays: 30,
  autoSendCustomerOffers: false,
  autoSendOverdueAlerts: false,
  autoSendStockAlerts: false,
  preferredChannel: "whatsapp",
};

/** عميل متأخر في السداد */
export type OverdueCustomer = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  balanceYer: number;
  creditLimitYer: number;
  lastSaleAt: string | null;
  daysOverdue: number;
};

/** صنف ناقص */
export type LowStockItem = {
  id: string;
  name: string;
  code: string | null;
  currentQty: number;
  reorderLevel: number;
  shortage: number;
  warehouseId: string;
  warehouseName: string | null;
};

/** صنف راكد */
export type StagnantItem = {
  id: string;
  name: string;
  code: string | null;
  currentQty: number;
  lastMovementAt: string | null;
  daysStagnant: number;
  warehouseId: string;
  warehouseName: string | null;
};

/** صنف قريب من انتهاء الصلاحية */
export type ExpiringItem = {
  id: string;
  name: string;
  code: string | null;
  expiryDate: string | null;
  daysUntilExpiry: number;
  currentQty: number;
  warehouseId: string;
  warehouseName: string | null;
};

/** ملخص تقرير يومي */
export type DailyReportSummary = {
  date: string;
  totalSales: number;
  totalInvoices: number;
  avgInvoiceValue: number;
  newCustomers: number;
  lowStockCount: number;
  overdueCustomersCount: number;
  topProducts: Array<{ name: string; qty: number; revenue: number }>;
};

/** ملخص تقرير أسبوعي */
export type WeeklyReportSummary = {
  weekStart: string;
  weekEnd: string;
  totalSales: number;
  totalInvoices: number;
  avgDailySales: number;
  topCustomers: Array<{ name: string; total: number }>;
  topProducts: Array<{ name: string; qty: number; revenue: number }>;
  lowStockCount: number;
  overdueCustomersCount: number;
};

/** جلب العملاء المتأخرين في السداد */
export async function getOverdueCustomers(): Promise<OverdueCustomer[]> {
  try {
    const { data: customers, error } = await branchScoped((apply) =>
      apply(
        supabase
          .from("customers")
          .select("id, name, phone, email, balance_yer, credit_limit_yer, last_sale_at")
          .eq("active", true)
          .gt("balance_yer", 0)
          .order("balance_yer", { ascending: false }),
      ),
    );

    if (error) throw error;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return (customers ?? []).map((c) => {
      const lastSale = c.last_sale_at ? new Date(c.last_sale_at) : null;
      const daysOverdue = lastSale
        ? Math.floor((today.getTime() - lastSale.getTime()) / (1000 * 60 * 60 * 24))
        : 999;

      return {
        id: c.id,
        name: c.name,
        phone: c.phone ?? null,
        email: c.email ?? null,
        balanceYer: c.balance_yer,
        creditLimitYer: c.credit_limit_yer,
        lastSaleAt: c.last_sale_at,
        daysOverdue: Math.max(0, daysOverdue),
      };
    });
  } catch (error) {
    toast.error(
      `تعذر جلب العملاء المتأخرين: ${error instanceof Error ? error.message : String(error)}`,
    );
    return [];
  }
}

/** جلب الأصناف الناقصة (التي وصلت لمستوى إعادة الطلب) */
export async function getLowStockItems(): Promise<LowStockItem[]> {
  try {
    const { data: products, error: productsError } = await supabase
      .rpc("visible_products")
      .order("pgrst_scalar->>name");

    if (productsError) throw productsError;

    const visibleProducts = (products as unknown as Tables<"products">[]) ?? [];

    const { data: stock, error: stockError } = await branchScoped((apply) =>
      apply(supabase.from("stock").select("product_id, quantity, warehouse_id")),
    );

    if (stockError) throw stockError;

    const { data: minimums, error: minimumsError } = await supabase
      .from("stock_minimums")
      .select("product_id, min_qty, warehouse_id");

    if (minimumsError) throw minimumsError;

    const { data: warehouses, error: warehousesError } = await branchScoped((apply) =>
      apply(supabase.from("warehouses").select("id, name")),
    );

    if (warehousesError) throw warehousesError;

    const warehouseMap = new Map((warehouses ?? []).map((w) => [w.id, w.name]));

    const stockMap = new Map<string, { quantity: number; warehouse_id: string }>();
    (stock ?? []).forEach((s) => {
      stockMap.set(s.product_id, { quantity: s.quantity, warehouse_id: s.warehouse_id });
    });

    const minimumsMap = new Map<string, number>();
    (minimums ?? []).forEach((m) => {
      const key = `${m.product_id}:${m.warehouse_id}`;
      const existing = minimumsMap.get(key) ?? 0;
      minimumsMap.set(key, Math.max(existing, m.min_qty));
    });

    const lowStock: LowStockItem[] = [];

    for (const product of visibleProducts) {
      const productStock = stockMap.get(product.id);
      if (!productStock) continue;

      const warehouseId = productStock.warehouse_id;
      const minKey = `${product.id}:${warehouseId}`;
      const reorderLevel = minimumsMap.get(minKey) ?? product.reorder_level ?? 0;

      if (productStock.quantity <= reorderLevel && reorderLevel > 0) {
        lowStock.push({
          id: product.id,
          name: product.name,
          code: product.code ?? null,
          currentQty: productStock.quantity,
          reorderLevel,
          shortage: Math.max(0, reorderLevel - productStock.quantity),
          warehouseId,
          warehouseName: warehouseMap.get(warehouseId) ?? null,
        });
      }
    }

    return lowStock.sort((a, b) => b.shortage - a.shortage);
  } catch (error) {
    toast.error(
      `تعذر جلب الأصناف الناقصة: ${error instanceof Error ? error.message : String(error)}`,
    );
    return [];
  }
}

/** جلب الأصناف الراكدة (بدون حركة منذ فترة محددة) */
export async function getStagnantItems(daysStagnant: number = 90): Promise<StagnantItem[]> {
  try {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - daysStagnant);
    cutoffDate.setHours(0, 0, 0, 0);

    const { data: products, error: productsError } = await supabase
      .rpc("visible_products")
      .order("pgrst_scalar->>name");

    if (productsError) throw productsError;

    const visibleProducts = (products as unknown as Tables<"products">[]) ?? [];

    const { data: stock, error: stockError } = await branchScoped((apply) =>
      apply(supabase.from("stock").select("product_id, quantity, warehouse_id")),
    );

    if (stockError) throw stockError;

    const { data: movements, error: movementsError } = await branchScoped((apply) =>
      apply(
        supabase
          .from("stock_movements")
          .select("product_id, created_at")
          .order("created_at", { ascending: false }),
      ),
    );

    if (movementsError) throw movementsError;

    const { data: warehouses, error: warehousesError } = await branchScoped((apply) =>
      apply(supabase.from("warehouses").select("id, name")),
    );

    if (warehousesError) throw warehousesError;

    const warehouseMap = new Map((warehouses ?? []).map((w) => [w.id, w.name]));

    const stockMap = new Map<string, { quantity: number; warehouse_id: string }>();
    (stock ?? []).forEach((s) => {
      stockMap.set(s.product_id, { quantity: s.quantity, warehouse_id: s.warehouse_id });
    });

    // latest movement per product
    const latestMovementMap = new Map<string, string>();
    (movements ?? []).forEach((m) => {
      if (!latestMovementMap.has(m.product_id)) {
        latestMovementMap.set(m.product_id, m.created_at);
      }
    });

    const stagnant: StagnantItem[] = [];

    for (const product of visibleProducts) {
      const productStock = stockMap.get(product.id);
      if (!productStock) continue;

      const lastMovement = latestMovementMap.get(product.id);
      if (!lastMovement) continue; // no movement history at all

      const movementDate = new Date(lastMovement);
      const daysSince = Math.floor(
        (cutoffDate.getTime() - movementDate.getTime()) / (1000 * 60 * 60 * 24),
      );

      if (daysSince >= daysStagnant) {
        stagnant.push({
          id: product.id,
          name: product.name,
          code: product.code ?? null,
          currentQty: productStock.quantity,
          lastMovementAt: lastMovement,
          daysStagnant: Math.max(0, daysSince),
          warehouseId: productStock.warehouse_id,
          warehouseName: warehouseMap.get(productStock.warehouse_id) ?? null,
        });
      }
    }

    return stagnant.sort((a, b) => b.daysStagnant - a.daysStagnant);
  } catch (error) {
    toast.error(
      `تعذر جلب الأصناف الراكدة: ${error instanceof Error ? error.message : String(error)}`,
    );
    return [];
  }
}

/** جلب الأصناف القريبة من انتهاء الصلاحية */
export async function getExpiringItems(daysUntilExpiry: number = 30): Promise<ExpiringItem[]> {
  try {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() + daysUntilExpiry);
    cutoffDate.setHours(0, 0, 0, 0);

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const { data: products, error: productsError } = await supabase
      .rpc("visible_products")
      .order("pgrst_scalar->>name");

    if (productsError) throw productsError;

    const visibleProducts = (products as unknown as Tables<"products">[]) ?? [];

    const { data: stock, error: stockError } = await branchScoped((apply) =>
      apply(supabase.from("stock").select("product_id, quantity, warehouse_id")),
    );

    if (stockError) throw stockError;

    const { data: warehouses, error: warehousesError } = await branchScoped((apply) =>
      apply(supabase.from("warehouses").select("id, name")),
    );

    if (warehousesError) throw warehousesError;

    const warehouseMap = new Map((warehouses ?? []).map((w) => [w.id, w.name]));

    const stockMap = new Map<string, { quantity: number; warehouse_id: string }>();
    (stock ?? []).forEach((s) => {
      stockMap.set(s.product_id, { quantity: s.quantity, warehouse_id: s.warehouse_id });
    });

    const expiring: ExpiringItem[] = [];

    for (const product of visibleProducts) {
      if (!product.expiry_date) continue;

      const expiryDate = new Date(product.expiry_date);
      if (expiryDate <= today) continue; // already expired

      const daysUntil = Math.floor(
        (expiryDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
      );

      if (daysUntil <= daysUntilExpiry) {
        const productStock = stockMap.get(product.id);
        expiring.push({
          id: product.id,
          name: product.name,
          code: product.code ?? null,
          expiryDate: product.expiry_date,
          daysUntilExpiry: daysUntil,
          currentQty: productStock ? productStock.quantity : 0,
          warehouseId: productStock?.warehouse_id ?? "",
          warehouseName: productStock
            ? (warehouseMap.get(productStock.warehouse_id) ?? null)
            : null,
        });
      }
    }

    return expiring.sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);
  } catch (error) {
    toast.error(
      `تعذر جلب الأصناف القريبة من انتهاء الصلاحية: ${error instanceof Error ? error.message : String(error)}`,
    );
    return [];
  }
}

/** جلب ملخص التقرير اليومي */
export async function getDailyReportSummary(date?: string): Promise<DailyReportSummary> {
  try {
    const targetDate = date || new Date().toISOString().slice(0, 10);
    const startDate = `${targetDate}T00:00:00Z`;
    const endDate = `${targetDate}T23:59:59Z`;

    const { data: invoices, error: invoicesError } = await branchScoped((apply) =>
      apply(
        supabase
          .from("sales_invoices")
          .select("id, number, total_yer, customer_id, created_at")
          .gte("created_at", startDate)
          .lte("created_at", endDate)
          .eq("status", "posted"),
      ),
    );

    if (invoicesError) throw invoicesError;

    const postedInvoices = invoices ?? [];
    const totalSales = postedInvoices.reduce((sum, inv) => sum + Number(inv.total_yer), 0);
    const totalInvoices = postedInvoices.length;
    const avgInvoiceValue = totalInvoices > 0 ? totalSales / totalInvoices : 0;

    // new customers (first purchase today)
    const todayCustomerIds = new Set(postedInvoices.map((inv) => inv.customer_id).filter(Boolean));
    const newCustomers = todayCustomerIds.size;

    // low stock count
    const lowStockItems = await getLowStockItems();

    // overdue customers count
    const overdueCustomers = await getOverdueCustomers();

    // top products
    const { data: items, error: itemsError } = await supabase
      .from("sales_items")
      .select("product_id, quantity, unit_price_yer")
      .in(
        "invoice_id",
        postedInvoices.map((inv) => inv.id),
      );

    if (itemsError) throw itemsError;

    const productMap = new Map<string, { name: string; qty: number; revenue: number }>();
    (items ?? []).forEach((item) => {
      const existing = productMap.get(item.product_id) ?? { name: "", qty: 0, revenue: 0 };
      existing.qty += Number(item.quantity);
      existing.revenue += Number(item.quantity) * Number(item.unit_price_yer);
      productMap.set(item.product_id, existing);
    });

    // fetch product names
    const productIds = Array.from(productMap.keys());
    const { data: productNames, error: namesError } = await supabase
      .from("products")
      .select("id, name")
      .in("id", productIds);

    if (!namesError) {
      (productNames ?? []).forEach((p) => {
        const existing = productMap.get(p.id);
        if (existing) existing.name = p.name;
      });
    }

    const topProducts = Array.from(productMap.entries())
      .map(([id, data]) => ({ id, ...data }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5)
      .map(({ id, name, qty, revenue }) => ({ name, qty, revenue }));

    return {
      date: targetDate,
      totalSales,
      totalInvoices,
      avgInvoiceValue,
      newCustomers,
      lowStockCount: lowStockItems.length,
      overdueCustomersCount: overdueCustomers.length,
      topProducts,
    };
  } catch (error) {
    toast.error(
      `تعذر جلب التقرير اليومي: ${error instanceof Error ? error.message : String(error)}`,
    );
    return {
      date: date || new Date().toISOString().slice(0, 10),
      totalSales: 0,
      totalInvoices: 0,
      avgInvoiceValue: 0,
      newCustomers: 0,
      lowStockCount: 0,
      overdueCustomersCount: 0,
      topProducts: [],
    };
  }
}

/** جلب ملخص التقرير الأسبوعي */
export async function getWeeklyReportSummary(): Promise<WeeklyReportSummary> {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // week start (Saturday in ar-SA locale context)
    const dayOfWeek = today.getDay(); // 0 = Sunday
    const daysToSubtract = dayOfWeek === 0 ? 6 : dayOfWeek - 1; // Saturday start
    const weekStart = new Date(today);
    weekStart.setDate(today.getDate() - daysToSubtract);
    weekStart.setHours(0, 0, 0, 0);

    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);
    weekEnd.setHours(23, 59, 59, 999);

    const startISO = weekStart.toISOString();
    const endISO = weekEnd.toISOString();

    const { data: invoices, error: invoicesError } = await supabase
      .from("sales_invoices")
      .select("id, number, total_yer, customer_id, created_at")
      .gte("created_at", startISO)
      .lte("created_at", endISO)
      .eq("status", "posted");

    if (invoicesError) throw invoicesError;

    const postedInvoices = invoices ?? [];
    const totalSales = postedInvoices.reduce((sum, inv) => sum + Number(inv.total_yer), 0);
    const totalInvoices = postedInvoices.length;
    const avgDailySales = totalSales / 7;

    // daily sales array
    const dailySales: number[] = Array(7).fill(0);
    postedInvoices.forEach((inv) => {
      const invDate = new Date(inv.created_at);
      const dayIndex = Math.floor(
        (invDate.getTime() - weekStart.getTime()) / (1000 * 60 * 60 * 24),
      );
      if (dayIndex >= 0 && dayIndex < 7) {
        const yer = inv.total_yer;
        if (yer !== undefined) {
          dailySales[dayIndex] = (dailySales[dayIndex] ?? 0) + Number(yer);
        }
      }
    });

    // top customers
    const customerMap = new Map<string, { name: string; total: number }>();
    postedInvoices.forEach((inv) => {
      if (!inv.customer_id) return;
      const existing = customerMap.get(inv.customer_id) ?? {
        name: "عميل",
        total: 0,
      };
      existing.total += Number(inv.total_yer);
      customerMap.set(inv.customer_id, existing);
    });

    const topCustomers = Array.from(customerMap.entries())
      .map(([id, data]) => ({ id, ...data }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 5)
      .map(({ id, name, total }) => ({ name, total }));

    // top products
    const { data: items, error: itemsError } = await supabase
      .from("sales_items")
      .select("product_id, quantity, unit_price_yer")
      .in(
        "invoice_id",
        postedInvoices.map((inv) => inv.id),
      );

    if (itemsError) throw itemsError;

    const productMap = new Map<string, { name: string; qty: number; revenue: number }>();
    (items ?? []).forEach((item) => {
      const existing = productMap.get(item.product_id) ?? { name: "", qty: 0, revenue: 0 };
      existing.qty += Number(item.quantity);
      existing.revenue += Number(item.quantity) * Number(item.unit_price_yer);
      productMap.set(item.product_id, existing);
    });

    const productIds = Array.from(productMap.keys());
    const { data: productNames, error: namesError } = await supabase
      .from("products")
      .select("id, name")
      .in("id", productIds);

    if (!namesError) {
      (productNames ?? []).forEach((p) => {
        const existing = productMap.get(p.id);
        if (existing) existing.name = p.name;
      });
    }

    const topProducts = Array.from(productMap.entries())
      .map(([id, data]) => ({ id, ...data }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5)
      .map(({ id, name, qty, revenue }) => ({ name, qty, revenue }));

    const lowStockItems = await getLowStockItems();
    const overdueCustomers = await getOverdueCustomers();

    return {
      weekStart: weekStart.toISOString().slice(0, 10),
      weekEnd: weekEnd.toISOString().slice(0, 10),
      totalSales,
      totalInvoices,
      avgDailySales,
      topCustomers,
      topProducts,
      lowStockCount: lowStockItems.length,
      overdueCustomersCount: overdueCustomers.length,
    };
  } catch (error) {
    toast.error(
      `تعذر جلب التقرير الأسبوعي: ${error instanceof Error ? error.message : String(error)}`,
    );
    return {
      weekStart: "",
      weekEnd: "",
      totalSales: 0,
      totalInvoices: 0,
      avgDailySales: 0,
      topCustomers: [],
      topProducts: [],
      lowStockCount: 0,
      overdueCustomersCount: 0,
    };
  }
}

/** إنشاء رسالة عرض عميل تلقائي */
export function buildCustomerOfferMessage({
  customerName,
  shopName,
  offerType = "special_discount",
  discountPercent = 10,
  validUntil,
}: {
  customerName: string;
  shopName: string;
  offerType?: "special_discount" | "loyalty_reward" | "welcome_offer";
  discountPercent?: number;
  validUntil?: string;
}): string {
  const typeLabels: Record<string, string> = {
    special_discount: "عرض خاص",
    loyalty_reward: "مكافأة الولاء",
    welcome_offer: "عرض ترحيبي",
  };

  const validText = validUntil ? `ساري حتى: ${validUntil}` : "ساري لعدد محدود من الأيام";

  return [
    `مرحباً ${customerName}،`,
    `لديك عرض خاص من ${shopName}!`,
    `${typeLabels[offerType]}: خصم ${discountPercent}% على مشترياتك القادمة.`,
    validText,
    `لاستخدام العرض، زور متجرنا أو تواصل معنا.`,
    `شكراً لتعاملكم معنا.`,
  ].join("\n");
}

/** إنشاء رسالة تذكير بالمتأخرين في السداد */
export function buildOverdueReminderMessage({
  customerName,
  shopName,
  balanceYer,
  daysOverdue,
}: {
  customerName: string;
  shopName: string;
  balanceYer: number;
  daysOverdue: number;
}): string {
  return [
    `مرحباً ${customerName}،`,
    `تذكير لطيف من ${shopName}:`,
    `لديك رصيد مستحق بقيمة ${formatNumber(balanceYer)} ريال.`,
    `مدة التأخير: ${daysOverdue} يوم.`,
    `يرجى السداد في أقرب وقت ممكن أو التواصل معنا لترتيب السداد.`,
    `شكراً لتعاملكم معنا.`,
  ].join("\n");
}

/** إنشاء رسالة تنبيه بالمخزون الناقص */
export function buildLowStockAlertMessage({
  shopName,
  itemsCount,
  shortageItems,
}: {
  shopName: string;
  itemsCount: number;
  shortageItems: Array<{ name: string; shortage: number }>;
}): string {
  const topItems = shortageItems
    .slice(0, 3)
    .map((i) => `- ${i.name}: ناقص ${formatNumber(i.shortage)}`)
    .join("\n");
  return [
    `تنبيه من ${shopName}:`,
    `هناك ${itemsCount} صنف ناقص في المخزون وتحتاج إلى إعادة طلب.`,
    topItems,
    `يرجى مراجعة الأصناف وإعداد أوامر الشراء اللازمة.`,
    `شكراً.`,
  ].join("\n");
}

/** إنشاء نص التقرير اليومي */
export function buildDailyReportText({
  summary,
  shopName,
}: {
  summary: DailyReportSummary;
  shopName: string;
}): string {
  return [
    `تقرير مبيعات يومي - ${summary.date}`,
    `من: ${shopName}`,
    `المبيعات الإجمالية: ${formatCurrency(summary.totalSales)}`,
    `عدد الفواتير: ${summary.totalInvoices}`,
    `متوسط قيمة الفاتورة: ${formatCurrency(summary.avgInvoiceValue)}`,
    `العملاء الجدد: ${summary.newCustomers}`,
    `الأصناف الناقصة: ${summary.lowStockCount}`,
    `العملاء المتأخرون: ${summary.overdueCustomersCount}`,
    "",
    "الأصناف الأكثر مبيعاً:",
    ...summary.topProducts.map(
      (p) => `- ${p.name}: ${formatNumber(p.qty)} قطعة (${formatCurrency(p.revenue)})`,
    ),
    "",
    "شكراً لاستخدام نظام مخزوني ERP",
  ].join("\n");
}

/** إنشاء نص التقرير الأسبوعي */
export function buildWeeklyReportText({
  summary,
  shopName,
}: {
  summary: WeeklyReportSummary;
  shopName: string;
}): string {
  return [
    `تقرير مبيعات أسبوعي - من ${summary.weekStart} إلى ${summary.weekEnd}`,
    `من: ${shopName}`,
    `المبيعات الإجمالية: ${formatCurrency(summary.totalSales)}`,
    `عدد الفواتير: ${summary.totalInvoices}`,
    `متوسط المبيعات اليومية: ${formatCurrency(summary.avgDailySales)}`,
    `الأصناف الناقصة: ${summary.lowStockCount}`,
    `العملاء المتأخرون: ${summary.overdueCustomersCount}`,
    "",
    "أفضل العملاء:",
    ...summary.topCustomers.map((c) => `- ${c.name}: ${formatCurrency(c.total)}`),
    "",
    "أفضل الأصناف مبيعاً:",
    ...summary.topProducts.map(
      (p) => `- ${p.name}: ${formatNumber(p.qty)} قطعة (${formatCurrency(p.revenue)})`,
    ),
    "",
    "شكراً لاستخدام نظام مخزوني ERP",
  ].join("\n");
}

/** إرسال عرض عميل عبر واتساب */
export async function sendCustomerOfferWhatsApp({
  phone,
  customerName,
  shopName,
  discountPercent = 10,
  validUntil,
}: {
  phone: string;
  customerName: string;
  shopName: string;
  discountPercent?: number;
  validUntil?: string;
}): Promise<{ success: boolean; url?: string }> {
  try {
    const message = buildCustomerOfferMessage({
      customerName,
      shopName,
      discountPercent: discountPercent ?? 10,
      validUntil: validUntil ?? "",
    });
    const url = buildWhatsAppUrl(message, phone);
    return { success: true, url };
  } catch (error) {
    toast.error(
      `تعذر إرسال عرض الواتساب: ${error instanceof Error ? error.message : String(error)}`,
    );
    return { success: false };
  }
}

/** إرسال تذكير بالمتأخرين عبر واتساب */
export async function sendOverdueReminderWhatsApp({
  phone,
  customerName,
  shopName,
  balanceYer,
  daysOverdue,
}: {
  phone: string;
  customerName: string;
  shopName: string;
  balanceYer: number;
  daysOverdue: number;
}): Promise<{ success: boolean; url?: string }> {
  try {
    const message = buildOverdueReminderMessage({
      customerName,
      shopName,
      balanceYer,
      daysOverdue,
    });
    const url = buildWhatsAppUrl(message, phone);
    return { success: true, url };
  } catch (error) {
    toast.error(
      `تعذر إرسال تذكير الواتساب: ${error instanceof Error ? error.message : String(error)}`,
    );
    return { success: false };
  }
}

/** إرسال تنبيه المخزون عبر واتساب */
export async function sendLowStockAlertWhatsApp({
  phone,
  shopName,
  itemsCount,
  shortageItems,
}: {
  phone: string;
  shopName: string;
  itemsCount: number;
  shortageItems: Array<{ name: string; shortage: number }>;
}): Promise<{ success: boolean; url?: string }> {
  try {
    const message = buildLowStockAlertMessage({ shopName, itemsCount, shortageItems });
    const url = buildWhatsAppUrl(message, phone);
    return { success: true, url };
  } catch (error) {
    toast.error(
      `تعذر إرسال تنبيه المخزون: ${error instanceof Error ? error.message : String(error)}`,
    );
    return { success: false };
  }
}

/** جلب اسم المتجر من الإعدادات */
export async function getShopName(): Promise<string> {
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

/** جلب رقم هاتف المتجر من الإعدادات */
export async function getShopPhone(): Promise<string | null> {
  try {
    const { data } = await supabase
      .from("app_settings")
      .select("contact_numbers, phone")
      .maybeSingle();

    return data?.contact_numbers || data?.phone || null;
  } catch {
    return null;
  }
}

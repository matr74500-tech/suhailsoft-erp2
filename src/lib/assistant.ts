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
import { errorMessage } from "./utils";
import { toast } from "sonner";
import { lowStockByWarehouse } from "./assistant-stock";
import { loadVisibleProducts } from "./visible-products";
import { addDaysISO, todayISO, toDateOnly, loadSystemTimezoneSetting } from "./dates";
import { catalogPages } from "./catalog-pages";
import { dueCustomersForReview } from "./assistant-due";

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
export type BalanceCustomer = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  balanceYer: number;
  creditLimitYer: number;
  lastSaleAt: string | null;
};

export type OverdueCustomer = BalanceCustomer & {
  daysOverdue: number;
  oldestDueDate: string;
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

async function loadBalanceRows() {
  const { data: customers } = await catalogPages(
    (start, end) =>
      branchScoped((apply) =>
        apply(
          supabase
            .from("customers")
            .select("id, name, phone, email, balance_yer, credit_limit_yer, last_sale_at", {
              count: "exact",
            })
            .eq("active", true)
            .gt("balance_yer", 0)
            .order("id")
            .range(start, end),
        ),
      ),
    (customer) => customer.id,
  );
  return customers;
}

export async function getCustomerBalances(strict = false): Promise<BalanceCustomer[]> {
  try {
    const customers = await loadBalanceRows();
    return customers
      .map((customer) => ({
        id: customer.id,
        name: customer.name,
        phone: customer.phone ?? null,
        email: customer.email ?? null,
        balanceYer: customer.balance_yer,
        creditLimitYer: customer.credit_limit_yer,
        lastSaleAt: customer.last_sale_at,
      }))
      .sort((a, b) => b.balanceYer - a.balanceYer);
  } catch (error) {
    if (strict) throw error;
    toast.error(`تعذر جلب أرصدة العملاء: ${errorMessage(error)}`);
    return [];
  }
}

/** جلب العملاء المتأخرين في السداد */
export async function getOverdueCustomers(strict = false): Promise<OverdueCustomer[]> {
  try {
    const today = todayISO(await loadSystemTimezoneSetting());
    const customers = await loadBalanceRows();
    if (!customers.length) return [];
    const { data: invoices } = await catalogPages(
      (start, end) =>
        branchScoped((apply) =>
          apply(
            supabase
              .from("sales_invoices")
              .select("id, customer_id, due_date, total_yer, paid_amount, exchange_rate_to_yer", {
                count: "exact",
              })
              .eq("status", "posted")
              .lt("due_date", today)
              .order("id")
              .range(start, end),
          ),
        ),
      (invoice) => invoice.id,
    );
    return dueCustomersForReview(customers, invoices, today).sort(
      (a, b) => b.daysOverdue - a.daysOverdue,
    );
  } catch (error) {
    if (strict) throw error;
    toast.error(`تعذر جلب العملاء المتأخرين: ${errorMessage(error)}`);
    return [];
  }
}

async function loadAssistantStock() {
  return catalogPages(
    (start, end) =>
      branchScoped((apply) =>
        apply(
          supabase
            .from("stock")
            .select("product_id, quantity, warehouse_id", { count: "exact" })
            .order("product_id")
            .order("warehouse_id")
            .range(start, end),
        ),
      ),
    (row) => JSON.stringify([row.product_id, row.warehouse_id]),
  );
}

async function loadAssistantWarehouses() {
  return catalogPages(
    (start, end) =>
      branchScoped((apply) =>
        apply(
          supabase
            .from("warehouses")
            .select("id, name", { count: "exact" })
            .order("id")
            .range(start, end),
        ),
      ),
    (row) => row.id,
  );
}

/** جلب الأصناف الناقصة (التي وصلت لمستوى إعادة الطلب) */
export async function getLowStockItems(strict = false): Promise<LowStockItem[]> {
  try {
    const { data: visibleProducts } = await loadVisibleProducts();

    const { data: stock } = await loadAssistantStock();

    const { data: minimums } = await catalogPages(
      (start, end) =>
        supabase
          .from("stock_minimums")
          .select("product_id, min_qty, warehouse_id", { count: "exact" })
          .order("product_id")
          .order("warehouse_id")
          .range(start, end),
      (row) => JSON.stringify([row.product_id, row.warehouse_id]),
    );

    const { data: warehouses } = await loadAssistantWarehouses();

    return lowStockByWarehouse(visibleProducts, stock ?? [], minimums ?? [], warehouses ?? []);
  } catch (error) {
    if (strict) throw error;
    toast.error(`تعذر جلب الأصناف الناقصة: ${errorMessage(error)}`);
    return [];
  }
}

/** جلب الأصناف الراكدة (بدون حركة منذ فترة محددة) */
export async function getStagnantItems(
  daysStagnant: number = 90,
  strict = false,
): Promise<StagnantItem[]> {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const { data: visibleProducts } = await loadVisibleProducts();

    const { data: stock } = await loadAssistantStock();

    const { data: movements } = await catalogPages(
      (start, end) =>
        branchScoped((apply) =>
          apply(
            supabase
              .from("stock_movements")
              .select("id, product_id, warehouse_id, created_at", { count: "exact" })
              .order("created_at", { ascending: false })
              .order("id")
              .range(start, end),
          ),
        ),
      (row) => row.id,
    );

    const { data: warehouses } = await loadAssistantWarehouses();

    const warehouseMap = new Map((warehouses ?? []).map((w) => [w.id, w.name]));

    const productMap = new Map(visibleProducts.map((product) => [product.id, product]));
    const key = (product: string, warehouse: string) => JSON.stringify([product, warehouse]);
    const latestMovementMap = new Map<string, string>();
    (movements ?? []).forEach((movement) => {
      const id = key(movement.product_id, movement.warehouse_id);
      if (!latestMovementMap.has(id)) latestMovementMap.set(id, movement.created_at);
    });
    const stagnant: StagnantItem[] = [];
    for (const row of stock ?? []) {
      const product = productMap.get(row.product_id);
      const lastMovement = latestMovementMap.get(key(row.product_id, row.warehouse_id));
      if (!product || !lastMovement || !warehouseMap.has(row.warehouse_id)) continue;
      const movementDate = new Date(lastMovement);
      movementDate.setHours(0, 0, 0, 0);
      const calendarDay = (date: Date) =>
        Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
      const daysSince = Math.floor((calendarDay(today) - calendarDay(movementDate)) / 86400000);
      if (daysSince >= daysStagnant)
        stagnant.push({
          id: product.id,
          name: product.name,
          code: product.code ?? null,
          currentQty: row.quantity,
          lastMovementAt: lastMovement,
          daysStagnant: daysSince,
          warehouseId: row.warehouse_id,
          warehouseName: warehouseMap.get(row.warehouse_id) ?? null,
        });
    }

    return stagnant.sort((a, b) => b.daysStagnant - a.daysStagnant);
  } catch (error) {
    if (strict) throw error;
    toast.error(`تعذر جلب الأصناف الراكدة: ${errorMessage(error)}`);
    return [];
  }
}

/** جلب الأصناف القريبة من انتهاء الصلاحية */
export async function getExpiringItems(
  daysUntilExpiry: number = 30,
  strict = false,
): Promise<ExpiringItem[]> {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const { data: visibleProducts } = await loadVisibleProducts();

    const { data: stock } = await loadAssistantStock();

    const { data: warehouses } = await loadAssistantWarehouses();

    const warehouseMap = new Map((warehouses ?? []).map((w) => [w.id, w.name]));

    const productsById = new Map(visibleProducts.map((product) => [product.id, product]));
    const expiring: ExpiringItem[] = [];
    for (const row of stock ?? []) {
      const product = productsById.get(row.product_id);
      if (!product?.expiry_date || !warehouseMap.has(row.warehouse_id)) continue;
      const expiryDate = new Date(product.expiry_date);
      if (expiryDate <= today) continue;
      const daysUntil = Math.floor((expiryDate.getTime() - today.getTime()) / 86400000);
      if (daysUntil <= daysUntilExpiry)
        expiring.push({
          id: product.id,
          name: product.name,
          code: product.code ?? null,
          expiryDate: product.expiry_date,
          daysUntilExpiry: daysUntil,
          currentQty: row.quantity,
          warehouseId: row.warehouse_id,
          warehouseName: warehouseMap.get(row.warehouse_id) ?? null,
        });
    }

    // Preserve products without a stock row, marking their warehouse as unknown.
    const withStock = new Set((stock ?? []).map((row) => row.product_id));
    for (const product of visibleProducts) {
      if (!product.expiry_date || withStock.has(product.id)) continue;
      const expiryDate = new Date(product.expiry_date);
      if (expiryDate <= today) continue;
      const daysUntil = Math.floor((expiryDate.getTime() - today.getTime()) / 86400000);
      if (daysUntil <= daysUntilExpiry)
        expiring.push({
          id: product.id,
          name: product.name,
          code: product.code ?? null,
          expiryDate: product.expiry_date,
          daysUntilExpiry: daysUntil,
          currentQty: 0,
          warehouseId: "",
          warehouseName: null,
        });
    }
    return expiring.sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);
  } catch (error) {
    if (strict) throw error;
    toast.error(`تعذر جلب الأصناف القريبة من انتهاء الصلاحية: ${errorMessage(error)}`);
    return [];
  }
}

export async function loadReportInvoices(start: string, end: string) {
  return catalogPages(
    (offset, last) =>
      branchScoped((apply) =>
        apply(
          supabase
            .from("sales_invoices")
            .select("id, total_yer, customer_id, customer_name, document_date", { count: "exact" })
            .gte("document_date", start)
            .lt("document_date", end)
            .eq("status", "posted")
            .order("id")
            .range(offset, last),
        ),
      ),
    (row) => row.id,
  );
}

export async function loadReportReturns(start: string, end: string) {
  return catalogPages(
    (offset, last) =>
      supabase
        .from("sales_returns")
        .select(
          "id, total_yer, customer_id, customer_name, document_date, warehouse_id, invoice_id",
          {
            count: "exact",
          },
        )
        .gte("document_date", start)
        .lt("document_date", end)
        .eq("status", "posted")
        .order("id")
        .range(offset, last),
    (row) => row.id,
  );
}

/** Assistant and dashboard totals use posted document dates and deduct posted returns. */
export async function getAssistantSalesTotals(period: "day" | "week" | "month") {
  const end = todayISO(await loadSystemTimezoneSetting());
  const day = new Date(end + "T00:00:00Z").getUTCDay();
  const start =
    period === "week"
      ? addDaysISO(end, -((day + 6) % 7))
      : period === "month"
        ? end.slice(0, 7) + "-01"
        : end;
  const endExclusive = addDaysISO(end, 1);
  const [{ data: invoices }, { data: returns }] = await Promise.all([
    loadReportInvoices(start, endExclusive),
    loadReportReturns(start, endExclusive).catch(() => ({ data: [] as { total_yer: number }[] })),
  ]);
  const grossTotal = invoices.reduce((sum, row) => sum + Number(row.total_yer), 0);
  const returnsTotal = returns.reduce((sum, row) => sum + Number(row.total_yer), 0);
  return {
    start,
    end,
    grossTotal,
    returnsTotal,
    returnsCount: returns.length,
    total: grossTotal - returnsTotal,
    count: invoices.length,
  };
}

/** Count movements rather than adding quantities from incompatible units. */
export async function getAssistantStockActivity(period: "day" | "week" | "month") {
  const timezone = await loadSystemTimezoneSetting();
  const end = todayISO(timezone);
  const weekday = new Date(end + "T00:00:00Z").getUTCDay();
  const start =
    period === "day"
      ? end
      : period === "week"
        ? addDaysISO(end, -((weekday + 6) % 7))
        : end.slice(0, 7) + "-01";
  // Broaden the UTC query by one day on either side, then compare business dates.
  const { data } = await catalogPages(
    (offset, last) =>
      branchScoped((apply) =>
        apply(
          supabase
            .from("stock_movements")
            .select("id, product_id, created_at, quantity", { count: "exact" })
            .gte("created_at", addDaysISO(start, -1) + "T00:00:00Z")
            .lt("created_at", addDaysISO(end, 2) + "T00:00:00Z")
            .order("id")
            .range(offset, last),
        ),
      ),
    (row) => row.id,
  );
  const movementRows = data.filter((row) => {
    const day = toDateOnly(row.created_at, timezone);
    return day >= start && day <= end;
  });
  return {
    start,
    end,
    count: movementRows.length,
    products: new Set(movementRows.map((row) => row.product_id)).size,
    inbound: movementRows.filter((row) => Number(row.quantity) > 0).length,
    outbound: movementRows.filter((row) => Number(row.quantity) < 0).length,
  };
}

export async function loadReportItems(invoiceIds: string[]) {
  const result: Array<
    Pick<
      Tables<"sales_items">,
      "id" | "product_id" | "quantity" | "unit_price_yer" | "conversion_factor"
    >
  > = [];
  for (let i = 0; i < invoiceIds.length; i += 100) {
    const ids = invoiceIds.slice(i, i + 100);
    const { data } = await catalogPages(
      (offset, last) =>
        supabase
          .from("sales_items")
          .select("id, product_id, quantity, unit_price_yer, conversion_factor", { count: "exact" })
          .in("invoice_id", ids)
          .order("id")
          .range(offset, last),
      (row) => row.id,
    );
    result.push(...data);
  }
  return result;
}

/** جلب ملخص التقرير اليومي */
export async function getDailyReportSummary(
  date?: string,
  strict = false,
): Promise<DailyReportSummary> {
  try {
    const targetDate = date || todayISO(await loadSystemTimezoneSetting());
    const { data: postedInvoices } = await loadReportInvoices(
      targetDate,
      addDaysISO(targetDate, 1),
    );
    const totalSales = postedInvoices.reduce((sum, inv) => sum + Number(inv.total_yer), 0);
    const totalInvoices = postedInvoices.length;
    const avgInvoiceValue = totalInvoices > 0 ? totalSales / totalInvoices : 0;

    // Distinct customers who purchased during the period.
    const todayCustomerIds = new Set(postedInvoices.map((inv) => inv.customer_id).filter(Boolean));
    const newCustomers = todayCustomerIds.size;

    // low stock count
    const lowStockItems = await getLowStockItems(strict);

    // overdue customers count
    const overdueCustomers = await getOverdueCustomers(strict);

    // top products
    const items = await loadReportItems(postedInvoices.map((invoice) => invoice.id));

    const productMap = new Map<string, { name: string; qty: number; revenue: number }>();
    (items ?? []).forEach((item) => {
      const existing = productMap.get(item.product_id) ?? { name: "", qty: 0, revenue: 0 };
      existing.qty += Number(item.quantity) * Number(item.conversion_factor ?? 1);
      existing.revenue += Number(item.quantity) * Number(item.unit_price_yer);
      productMap.set(item.product_id, existing);
    });

    // fetch product names
    const { data: productNames } = await loadVisibleProducts();
    productNames.forEach((product) => {
      const existing = productMap.get(product.id);
      if (existing) existing.name = product.name;
    });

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
    if (strict) throw error;
    toast.error(`تعذر جلب التقرير اليومي: ${errorMessage(error)}`);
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
export async function getWeeklyReportSummary(strict = false): Promise<WeeklyReportSummary> {
  try {
    const today = todayISO(await loadSystemTimezoneSetting());
    const day = new Date(today + "T00:00:00Z").getUTCDay();
    const weekStart = addDaysISO(today, -(day === 0 ? 6 : day - 1));
    const weekEnd = addDaysISO(weekStart, 6);
    const { data: postedInvoices } = await loadReportInvoices(weekStart, addDaysISO(weekEnd, 1));
    const totalSales = postedInvoices.reduce((sum, inv) => sum + Number(inv.total_yer), 0);
    const totalInvoices = postedInvoices.length;
    const avgDailySales = totalSales / 7;

    // top customers
    const customerMap = new Map<string, { name: string; total: number }>();
    postedInvoices.forEach((inv) => {
      if (!inv.customer_id) return;
      const existing = customerMap.get(inv.customer_id) ?? {
        name: inv.customer_name || "عميل",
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
    const items = await loadReportItems(postedInvoices.map((invoice) => invoice.id));

    const productMap = new Map<string, { name: string; qty: number; revenue: number }>();
    (items ?? []).forEach((item) => {
      const existing = productMap.get(item.product_id) ?? { name: "", qty: 0, revenue: 0 };
      existing.qty += Number(item.quantity) * Number(item.conversion_factor ?? 1);
      existing.revenue += Number(item.quantity) * Number(item.unit_price_yer);
      productMap.set(item.product_id, existing);
    });

    const { data: productNames } = await loadVisibleProducts();
    productNames.forEach((product) => {
      const existing = productMap.get(product.id);
      if (existing) existing.name = product.name;
    });

    const topProducts = Array.from(productMap.entries())
      .map(([id, data]) => ({ id, ...data }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5)
      .map(({ id, name, qty, revenue }) => ({ name, qty, revenue }));

    const lowStockItems = await getLowStockItems(strict);
    const overdueCustomers = await getOverdueCustomers(strict);

    return {
      weekStart,
      weekEnd,
      totalSales,
      totalInvoices,
      avgDailySales,
      topCustomers,
      topProducts,
      lowStockCount: lowStockItems.length,
      overdueCustomersCount: overdueCustomers.length,
    };
  } catch (error) {
    if (strict) throw error;
    toast.error(`تعذر جلب التقرير الأسبوعي: ${errorMessage(error)}`);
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
}: {
  customerName: string;
  shopName: string;
  balanceYer: number;
  daysOverdue: number;
}): string {
  return [
    `مرحباً ${customerName}،`,
    `تذكير لطيف من ${shopName}:`,
    `نود مراجعة رصيدك المسجل البالغ ${formatNumber(balanceYer)} ريال.`,

    `يرجى التواصل معنا للتحقق من الرصيد وترتيب السداد.`,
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
    `العملاء الذين اشتروا: ${summary.newCustomers}`,
    `الأصناف الناقصة: ${summary.lowStockCount}`,
    `استحقاقات للمراجعة: ${summary.overdueCustomersCount}`,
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
    `استحقاقات للمراجعة: ${summary.overdueCustomersCount}`,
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
    toast.error(`تعذر إرسال عرض الواتساب: ${errorMessage(error)}`);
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
    toast.error(`تعذر إرسال تذكير الواتساب: ${errorMessage(error)}`);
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
    toast.error(`تعذر إرسال تنبيه المخزون: ${errorMessage(error)}`);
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

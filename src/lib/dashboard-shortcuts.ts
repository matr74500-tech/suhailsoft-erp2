import type { FileRouteTypes } from "@/routeTree.gen";
import { APP_NAV, ADMIN_ONLY } from "@/components/app-navigation";
import { sectionForPath, type SectionId } from "@/lib/app-sections";
import { pageForPath } from "@/lib/permissions";

export type DashboardShortcut = {
  id: string;
  label: string;
  to: FileRouteTypes["to"];
  icon: string;
  group: Exclude<SectionId, "home">;
  search?: { voucher?: "receipt" | "payment"; view?: "pos" | "invoice" };
  hash?: string;
};

const CURATED_SHORTCUTS: (Omit<DashboardShortcut, "group"> & { group: string })[] = [
  { id: "quick", label: "بيع سريع", to: "/sales/quick", icon: "Zap", group: "sales" },
  {
    id: "invoice",
    label: "فاتورة مفصّلة",
    to: "/sales/invoice",
    icon: "FileText",
    group: "sales",
    search: { view: "invoice" },
  },
  { id: "pos", label: "نقطة البيع", to: "/sales/pos", icon: "ShoppingCart", group: "sales" },
  {
    id: "quotations",
    label: "عروض الأسعار",
    to: "/sales/quotations",
    icon: "Tags",
    group: "sales",
  },
  {
    id: "sales-orders",
    label: "طلبات البيع",
    to: "/sales/orders",
    icon: "ClipboardList",
    group: "sales",
  },
  { id: "delivery", label: "أذونات التسليم", to: "/sales/delivery", icon: "Truck", group: "sales" },
  {
    id: "sales-returns",
    label: "مرتجع مبيعات",
    to: "/sales/returns",
    icon: "RotateCcw",
    group: "sales",
  },
  { id: "customers", label: "العملاء", to: "/customers", icon: "Users", group: "sales" },
  {
    id: "receipt",
    label: "سند قبض",
    to: "/customers",
    icon: "Receipt",
    group: "accounting",
    search: { voucher: "receipt" },
  },
  {
    id: "payment",
    label: "سند صرف",
    to: "/customers",
    icon: "CreditCard",
    group: "accounting",
    search: { voucher: "payment" },
  },
  { id: "cash", label: "الصندوق والإقفال", to: "/cash", icon: "Wallet", group: "accounting" },
  {
    id: "cash-shift",
    label: "بداية الوردية والمناوبة",
    to: "/cash",
    icon: "Wallet",
    group: "finance",
    hash: "shift-handover",
  },
  { id: "expenses", label: "المصروفات", to: "/expenses", icon: "CreditCard", group: "accounting" },
  {
    id: "journal",
    label: "القيود اليومية",
    to: "/accounting/journal-entry",
    icon: "BookOpen",
    group: "accounting",
  },
  {
    id: "accounts",
    label: "دليل الحسابات",
    to: "/accounting/accounts",
    icon: "ListTree",
    group: "accounting",
  },
  {
    id: "ledger",
    label: "دفتر الأستاذ",
    to: "/accounting/general-ledger",
    icon: "BookOpen",
    group: "accounting",
  },
  {
    id: "trial",
    label: "ميزان المراجعة",
    to: "/accounting/trial-balance",
    icon: "Scale",
    group: "accounting",
  },
  {
    id: "income",
    label: "قائمة الدخل",
    to: "/accounting/income-statement",
    icon: "TrendingUp",
    group: "accounting",
  },
  {
    id: "balance",
    label: "الميزانية العمومية",
    to: "/accounting/balance-sheet",
    icon: "Landmark",
    group: "accounting",
  },
  {
    id: "statements",
    label: "كشوف الحسابات",
    to: "/account_statements",
    icon: "FileText",
    group: "accounting",
  },
  {
    id: "inventory",
    label: "الأصناف والمخزون",
    to: "/inventory",
    icon: "Boxes",
    group: "inventory",
  },
  {
    id: "stocktake",
    label: "الجرد والإدخال",
    to: "/stocktake",
    icon: "ClipboardCheck",
    group: "inventory",
  },
  {
    id: "transfers",
    label: "تحويل المخزون",
    to: "/transfers",
    icon: "ArrowLeftRight",
    group: "inventory",
  },
  { id: "reorders", label: "طلبات التوريد", to: "/reorders", icon: "Truck", group: "inventory" },
  { id: "movements", label: "حركة المخزون", to: "/movements", icon: "Move", group: "inventory" },
  { id: "prices", label: "تحديث الأسعار", to: "/prices", icon: "Tags", group: "inventory" },
  { id: "alerts", label: "تنبيهات المخزون", to: "/alerts", icon: "Bell", group: "inventory" },
  {
    id: "purchases",
    label: "فاتورة مشتريات",
    to: "/purchases",
    icon: "ShoppingBag",
    group: "purchases",
  },
  {
    id: "purchase-orders",
    label: "أوامر الشراء",
    to: "/purchase_orders",
    icon: "ClipboardList",
    group: "purchases",
  },
  { id: "suppliers", label: "الموردون", to: "/suppliers", icon: "Truck", group: "purchases" },
  {
    id: "returns",
    label: "المرتجعات والمردودات",
    to: "/returns",
    icon: "RotateCcw",
    group: "purchases",
  },
  {
    id: "documents",
    label: "مراجعة الفواتير والسندات",
    to: "/documents_review",
    icon: "FileSearch",
    group: "tools",
  },
  { id: "reports", label: "التقارير", to: "/reports", icon: "ChartNoAxesCombined", group: "tools" },
  {
    id: "sales-reports",
    label: "تقارير المبيعات",
    to: "/sales/reports",
    icon: "TrendingUp",
    group: "tools",
  },
  {
    id: "accounting",
    label: "لوحة المحاسبة",
    to: "/accounting/dashboard",
    icon: "Scale",
    group: "tools",
  },
  { id: "labels", label: "ملصقات الباركود", to: "/labels", icon: "Barcode", group: "tools" },
  { id: "catalog", label: "الكتالوج", to: "/catalog", icon: "FileText", group: "tools" },
  { id: "backup", label: "النسخ الاحتياطي", to: "/backup", icon: "Database", group: "tools" },
  {
    id: "whatsapp-notification-settings",
    label: "إشعارات واتساب",
    to: "/settings/whatsapp-notifications",
    icon: "Bell",
    group: "settings",
  },
  {
    id: "email-sms-notification-settings",
    label: "البريد والرسائل النصية",
    to: "/settings/email-sms-notifications",
    icon: "Bell",
    group: "settings",
  },
  { id: "settings", label: "الإعدادات", to: "/settings", icon: "Settings", group: "tools" },
  {
    id: "sync-center",
    label: "مركز المزامنة",
    to: "/settings/sync-center",
    icon: "RefreshCw",
    group: "settings",
  },
  {
    id: "dashboard",
    label: "لوحة التحكم المتقدمة",
    to: "/dashboard",
    icon: "BarChart",
    group: "home",
  },
  {
    id: "notifications",
    label: "مركز التنبيهات",
    to: "/notifications",
    icon: "Bell",
    group: "reports",
  },
  {
    id: "assistant",
    label: "المساعد التجاري",
    to: "/assistant",
    icon: "Target",
    group: "settings",
  },
];

// Include every page from the navigation, retaining stable IDs and saved favorites.
export const DASHBOARD_SHORTCUTS: DashboardShortcut[] = [
  ...CURATED_SHORTCUTS.map((item) => ({
    ...item,
    group:
      item.id === "receipt" || item.id === "payment"
        ? ("finance" as const)
        : (sectionForPath(item.to) as Exclude<SectionId, "home">),
  })),
  ...APP_NAV.filter(
    (item) => item.to !== "/" && !CURATED_SHORTCUTS.some((curated) => curated.to === item.to),
  ).map((item) => ({
    id: `page:${item.to}`,
    label: item.label,
    to: item.to as FileRouteTypes["to"],
    icon: item.icon.displayName ?? "FileText",
    group: sectionForPath(item.to) as Exclude<SectionId, "home">,
  })),
];

export function availableDashboardShortcuts(canPage: (page: string) => boolean, isAdmin = false) {
  return DASHBOARD_SHORTCUTS.filter(
    (shortcut) =>
      canPage(pageForPath(shortcut.to)) && (!ADMIN_ONLY.includes(shortcut.to) || isAdmin),
  );
}

export function resolveSavedShortcuts(
  rows: { id: string; label: string; page_path: string; icon: string }[],
  canPage: (page: string) => boolean,
  isAdmin = false,
): DashboardShortcut[] {
  return rows.flatMap((row) => {
    const destination = DASHBOARD_SHORTCUTS.find(
      (shortcut) => shortcut.to === row.page_path && !shortcut.search?.voucher,
    );
    if (
      !destination ||
      !canPage(pageForPath(destination.to)) ||
      (ADMIN_ONLY.includes(destination.to) && !isAdmin)
    )
      return [];
    return [{ ...destination, id: row.id, label: row.label, icon: row.icon }];
  });
}

import { getAssistantSalesTotals } from "@/lib/assistant";
import { branchScoped } from "@/lib/branch-scope";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import type { FileRouteTypes } from "@/routeTree.gen";
import {
  Boxes,
  ClipboardCheck,
  ArrowLeftRight,
  Truck,
  AlertTriangle,
  Warehouse,
  Package,
  ShoppingCart,
  FileText,
  Receipt,
  Users,
  Tags,
  Bell,
  Move,
  Wallet,
  CreditCard,
  RotateCcw,
  Settings,
  TrendingUp,
  ShoppingBag,
  ClipboardList,
  RefreshCw,
  Database,
  Zap,
  ArrowUpLeft,
  BookOpen,
  Scale,
  Landmark,
  ListTree,
  FileSearch,
  ChartNoAxesCombined,
  Barcode,
  Search,
  X,
  BarChart3,
  Plus,
  type LucideIcon,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useInventory, type Product } from "@/hooks/use-inventory";
import { useAuth } from "@/lib/use-auth";
import { useHomeShortcuts } from "@/hooks/use-home-shortcuts";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DashboardSearch } from "@/components/DashboardSearch";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { SECTION_DETAILS, sectionHubPath, type ModuleSectionId } from "@/lib/app-sections";
import {
  availableDashboardShortcuts,
  resolveSavedShortcuts,
  type DashboardShortcut,
} from "@/lib/dashboard-shortcuts";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "الرئيسية | نظام المخزون الذكي للمحاسبة والمبيعات" },
      {
        name: "description",
        content:
          "العمليات اليومية للمبيعات والمشتريات والمحاسبة والمخزون، مع الاختصارات ومتابعة الفواتير وتنبيهات التوريد.",
      },
      { property: "og:title", content: "الرئيسية | نظام المخزون الذكي للمحاسبة والمبيعات" },
      {
        property: "og:description",
        content: "مركز العمليات اليومية للمحاسبة والمبيعات وإدارة المخزون.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Dashboard,
});

const ICONS: Record<string, LucideIcon> = {
  Boxes,
  ClipboardCheck,
  ArrowLeftRight,
  Truck,
  Warehouse,
  Package,
  ShoppingCart,
  FileText,
  Receipt,
  Users,
  Tags,
  Bell,
  Move,
  Wallet,
  CreditCard,
  RotateCcw,
  Settings,
  TrendingUp,
  ShoppingBag,
  ClipboardList,
  Database,
  Zap,
  BookOpen,
  Scale,
  Landmark,
  ListTree,
  FileSearch,
  ChartNoAxesCombined,
  Barcode,
};
const GROUPS: readonly {
  id: ModuleSectionId;
  label: string;
  icon: LucideIcon;
  tone: string;
}[] = [
  {
    id: "sales",
    label: "المبيعات والعملاء",
    icon: ShoppingCart,
    tone: "bg-secondary text-primary",
  },
  {
    id: "purchases",
    label: "المشتريات والموردون",
    icon: Truck,
    tone: "bg-warning-soft text-warning-foreground",
  },
  { id: "inventory", label: "المخزون والمستودعات", icon: Boxes, tone: "bg-info-soft text-info" },
  { id: "finance", label: "الصندوق والمالية", icon: Wallet, tone: "bg-success-soft text-success" },
  { id: "accounting", label: "المحاسبة", icon: Scale, tone: "bg-success-soft text-success" },
  {
    id: "reports",
    label: "التقارير",
    icon: ChartNoAxesCombined,
    tone: "bg-secondary text-primary",
  },
  {
    id: "settings",
    label: "الإعدادات والإدارة",
    icon: Settings,
    tone: "bg-secondary text-primary",
  },
];
const PRIMARY_IDS = ["pos", "quick", "invoice", "receipt", "payment", "journal", "purchases"];
const GROUP_ICON_COLOR: Record<string, string> = {
  sales: "text-primary",
  finance: "text-success",
  accounting: "text-success",
  purchases: "text-warning-foreground",
  inventory: "text-info",
  reports: "text-primary",
  settings: "text-muted-foreground",
};
type RecentInvoice = Pick<
  Tables<"sales_invoices">,
  | "id"
  | "number"
  | "customer_id"
  | "customer_name"
  | "payment_method"
  | "currency_code"
  | "paid_amount"
  | "discount_yer"
  | "tax_yer"
  | "subtotal_yer"
  | "total_yer"
  | "status"
  | "document_date"
  | "created_at"
>;
type InspectorLine = Pick<
  Tables<"sales_items">,
  "id" | "product_id" | "quantity" | "unit_name" | "unit_price_yer" | "total_yer"
>;
type HomeMetric = {
  label: string;
  value: string;
  unit: string;
  icon: LucideIcon;
  tone: string;
  to?: "/sales" | "/inventory" | "/alerts" | "/reorders";
};
const money = (value: number) => formatMoney(value);

function CompactShortcutChip({ item }: { item: DashboardShortcut }) {
  const Icon = ICONS[item.icon] ?? FileText;
  const iconTone = GROUP_ICON_COLOR[item.group] ?? "text-muted-foreground";
  return (
    <Link
      to={item.to}
      search={{ view: "pos", voucher: undefined, q: undefined, ...item.search }}
      className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-secondary/40 focus-visible:outline-2 focus-visible:outline-primary"
    >
      <Icon className={cn("size-3.5", iconTone)} aria-hidden="true" />
      {item.label}
    </Link>
  );
}

function Shortcut({ item }: { item: DashboardShortcut }) {
  const Icon = ICONS[item.icon] ?? FileText;
  return (
    <Link
      to={item.to}
      search={{ view: "pos", voucher: undefined, q: undefined, ...item.search }}
      className="group flex h-8 items-center gap-2 rounded-md px-2 text-xs font-medium text-foreground transition-colors hover:bg-secondary/60 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
    >
      <Icon
        className="size-3.5 shrink-0 text-muted-foreground group-hover:text-primary"
        aria-hidden="true"
      />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      <ArrowUpLeft
        className="size-3 shrink-0 text-muted-foreground/50 transition-transform duration-150 group-hover:-translate-x-0.5 group-hover:text-primary"
        aria-hidden="true"
      />
    </Link>
  );
}

function Dashboard() {
  const {
    products,
    warehouses,
    reorders,
    qty,
    loading: inventoryLoading,
    reload: reloadInventory,
  } = useInventory();
  const { canPage, canField, can, session, username } = useAuth();
  const { shortcuts: savedShortcuts, reload: reloadShortcuts } = useHomeShortcuts();
  const [shortcutQuery, setShortcutQuery] = useState("");
  const [ledgerTab, setLedgerTab] = useState<"invoices" | "low">("invoices");
  const requestId = useRef(0);
  const [recentInvoices, setRecentInvoices] = useState<RecentInvoice[]>([]);
  const [todaySales, setTodaySales] = useState<number | null>(null);
  const [salesLoading, setSalesLoading] = useState(true);
  const [salesError, setSalesError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [inspectedInvoice, setInspectedInvoice] = useState<RecentInvoice | null>(null);
  const [inspectedLines, setInspectedLines] = useState<InspectorLine[]>([]);
  const [linesLoading, setLinesLoading] = useState(false);
  const [inspectedProduct, setInspectedProduct] = useState<Product | null>(null);
  const salesAllowed = canPage("sales");
  const inventoryAllowed = canPage("inventory");
  const dashboardAllowed = canPage("dashboard");
  const purchasesAllowed = canPage("purchases");
  const customersAllowed = canPage("customers");
  const canQuantity = canField("quantity");
  const canShortages = inventoryAllowed && canQuantity && canField("reorder_level");
  const low = products.filter(
    (p) => Number(p.reorder_level) > 0 && qty(p.id) <= Number(p.reorder_level),
  );
  const pending = reorders.filter((row) => row.status === "pending").length;
  const effectiveLedgerTab =
    salesAllowed && canShortages ? ledgerTab : salesAllowed ? "invoices" : "low";

  const openInvoiceInspector = useCallback(async (invoice: RecentInvoice) => {
    setInspectedInvoice(invoice);
    setInspectedLines([]);
    setLinesLoading(true);
    const { data, error } = await supabase
      .from("sales_items")
      .select("id,product_id,quantity,unit_name,unit_price_yer,total_yer")
      .eq("invoice_id", invoice.id);
    setLinesLoading(false);
    if (!error && data) {
      setInspectedLines(data);
    }
  }, []);

  const loadSales = useCallback(async () => {
    const request = ++requestId.current;
    if (!session || !salesAllowed) {
      setSalesLoading(false);
      setTodaySales(null);
      setRecentInvoices([]);
      return;
    }
    setSalesLoading(true);
    const [salesResult, recentResult] = await Promise.allSettled([
      getAssistantSalesTotals("day"),
      branchScoped((apply) =>
        apply(
          supabase
            .from("sales_invoices")
            .select(
              "id,number,customer_id,customer_name,payment_method,currency_code,paid_amount,discount_yer,tax_yer,subtotal_yer,total_yer,status,document_date,created_at",
            )
            .order("created_at", { ascending: false })
            .limit(10),
        ),
      ),
    ]);
    if (request !== requestId.current) return;
    setTodaySales(salesResult.status === "fulfilled" ? salesResult.value.total : null);
    if (recentResult.status === "fulfilled" && !recentResult.value.error) {
      setSalesError(false);
      setRecentInvoices(recentResult.value.data ?? []);
    } else {
      setSalesError(true);
      setRecentInvoices([]);
    }
    setSalesLoading(false);
  }, [session, salesAllowed]);
  useEffect(() => {
    void loadSales();
  }, [loadSales]);

  const shortcuts = useMemo(
    () => availableDashboardShortcuts(canPage, can("admin")),
    [canPage, can],
  );
  const favorites = useMemo(
    () => resolveSavedShortcuts(savedShortcuts, canPage, can("admin")),
    [savedShortcuts, canPage, can],
  );
  const primary = PRIMARY_IDS.flatMap((id) => {
    const item = shortcuts.find((item) => item.id === id);
    return item ? [item] : [];
  });
  const availableGroups = GROUPS.filter((group) =>
    shortcuts.some((item) => item.group === group.id),
  );
  const normalizedQuery = shortcutQuery.trim().toLowerCase();
  const filtered = shortcuts.filter((item) => {
    if (!normalizedQuery) return true;
    const groupLabel = GROUPS.find((g) => g.id === item.group)?.label ?? "";
    return (
      item.label.toLowerCase().includes(normalizedQuery) ||
      groupLabel.toLowerCase().includes(normalizedQuery)
    );
  });

  async function refresh() {
    setRefreshing(true);
    try {
      await Promise.all([loadSales(), reloadInventory(), reloadShortcuts()]);
    } finally {
      setRefreshing(false);
    }
  }

  const metrics: HomeMetric[] = [
    ...(salesAllowed
      ? [
          {
            label: "مبيعات اليوم",
            value: salesLoading ? "…" : todaySales === null ? "—" : money(todaySales),
            unit:
              !salesLoading && todaySales === null
                ? "تعذّر تحميل الإجمالي"
                : "ر.ي · حسب تاريخ المستند",
            icon: TrendingUp,
            tone: "bg-success-soft text-success",
            to: "/sales" as const,
          },
        ]
      : []),
    ...(inventoryAllowed
      ? [
          {
            label: "الأصناف المسجّلة",
            value: inventoryLoading ? "…" : products.length.toLocaleString("en-US"),
            unit: `${warehouses.length} مستودعات`,
            icon: Package,
            tone: "bg-secondary text-primary",
            to: "/inventory" as const,
          },
          ...(canQuantity && canField("reorder_level")
            ? [
                {
                  label: "أصناف عند حد الطلب",
                  value: inventoryLoading ? "…" : low.length.toLocaleString("en-US"),
                  unit: low.length > 0 ? "تحتاج متابعة" : "الأرصدة مستقرة",
                  icon: AlertTriangle,
                  tone:
                    low.length > 0
                      ? "bg-warning-soft text-warning-foreground"
                      : "bg-success-soft text-success",
                  to: canPage("alerts") ? ("/alerts" as const) : ("/inventory" as const),
                },
              ]
            : []),
        ]
      : []),
    ...(canPage("reorders")
      ? [
          {
            label: "طلبات توريد معلّقة",
            value: inventoryLoading ? "…" : pending.toLocaleString("en-US"),
            unit: pending > 0 ? "بانتظار الاستلام" : "لا توجد طلبات",
            icon: Truck,
            tone: pending > 0 ? "bg-info-soft text-info" : "bg-success-soft text-success",
            to: "/reorders" as const,
          },
        ]
      : []),
  ];

  const todayFormatted = new Date().toLocaleDateString("ar-SA", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <AppShell
      title="الرئيسية"
      searchContent={(close) => (
        <DashboardSearch
          key={session?.user.id ?? "local"}
          shortcuts={shortcuts}
          products={products}
          warehouses={warehouses}
          qty={qty}
          inventoryLoading={inventoryLoading}
          userId={session?.user.id}
          canPage={canPage}
          canField={canField}
          onNavigate={close}
        />
      )}
    >
      <div className="space-y-4" dir="rtl">
        {/* Compact ERP Action Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-foreground">لوحة العمل اليومية</h1>
            <p className="text-xs text-muted-foreground">
              مرحبًا {username || "بك"}
              <span className="mx-1.5" aria-hidden="true">
                ·
              </span>
              {todayFormatted}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {salesAllowed && (
              <Button
                asChild
                size="sm"
                className="h-8 shrink-0 whitespace-nowrap rounded-md px-3 text-xs font-bold shadow-none"
              >
                <Link to="/sales/pos" search={{ view: "pos" }}>
                  <Plus className="size-3.5" />
                  فاتورة بيع
                </Link>
              </Button>
            )}
            {customersAllowed && (
              <Button
                asChild
                variant="outline"
                size="sm"
                className="h-8 shrink-0 whitespace-nowrap rounded-md border-success/30 bg-success-soft px-3 text-xs font-semibold text-success shadow-none hover:border-success/50 hover:bg-success-soft/80 hover:text-success"
              >
                <Link to="/customers" search={{ voucher: "receipt" }}>
                  <Receipt className="size-3.5" />
                  سند قبض
                </Link>
              </Button>
            )}
            {purchasesAllowed && (
              <Button
                asChild
                variant="outline"
                size="sm"
                className="h-8 shrink-0 whitespace-nowrap rounded-md border-warning/40 bg-warning-soft px-3 text-xs font-semibold text-warning-foreground shadow-none hover:border-warning/60 hover:bg-warning-soft/80 hover:text-warning-foreground"
              >
                <Link to="/purchases">
                  <ShoppingBag className="size-3.5" />
                  مشتريات
                </Link>
              </Button>
            )}
            <span className="mx-0.5 hidden h-4 w-px bg-border sm:inline-block" aria-hidden="true" />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void refresh()}
              disabled={refreshing}
              className="h-8 shrink-0 whitespace-nowrap rounded-md px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
              {refreshing ? "جارٍ التحديث…" : "تحديث"}
            </Button>
          </div>
        </header>

        {/* Compact KPI Strip */}
        {metrics.length > 0 && (
          <section aria-label="متابعة النشاط" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {metrics.map((metric) => {
              const inner = (
                <>
                  <span
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-md",
                      metric.tone,
                    )}
                    aria-hidden="true"
                  >
                    <metric.icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-muted-foreground">
                      {metric.label}
                    </div>
                    <div className="flex items-baseline gap-1.5">
                      <span dir="ltr" className="text-start text-xl font-bold tabular-nums">
                        {metric.value}
                      </span>
                    </div>
                    <div className="truncate text-[11px] text-muted-foreground">{metric.unit}</div>
                  </div>
                  {metric.to && (
                    <ArrowUpLeft
                      className="size-3.5 shrink-0 text-muted-foreground/60 transition-transform duration-150 group-hover:-translate-x-0.5 group-hover:text-primary"
                      aria-hidden="true"
                    />
                  )}
                </>
              );

              if (!metric.to) {
                return (
                  <div
                    key={metric.label}
                    className="flex items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-3"
                  >
                    {inner}
                  </div>
                );
              }

              return (
                <Link
                  key={metric.label}
                  to={metric.to}
                  className="group flex items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-3 transition-colors hover:border-primary/40 hover:bg-secondary/25 focus-visible:outline-2 focus-visible:outline-primary"
                >
                  {inner}
                </Link>
              );
            })}
          </section>
        )}

        {/* Slim Inline Quick-Links Strip */}
        {(primary.length > 0 || favorites.length > 0 || dashboardAllowed) && (
          <nav aria-label="العمليات اليومية" className="flex flex-wrap items-center gap-1.5">
            {primary.map((item) => (
              <CompactShortcutChip key={item.id} item={item} />
            ))}
            {favorites.map((item) => (
              <CompactShortcutChip key={item.id} item={item} />
            ))}
            {dashboardAllowed && (
              <Link
                to="/dashboard"
                className="ms-auto inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-semibold text-primary hover:bg-primary/10"
              >
                <BarChart3 className="size-3.5" aria-hidden="true" />
                المؤشرات والرسوم
              </Link>
            )}
          </nav>
        )}

        {/* Full-Width Unified Tabbed Ledger (Recent Invoices / Low Stock) */}
        {(salesAllowed || canShortages) && (
          <section
            aria-label={
              effectiveLedgerTab === "invoices" ? "آخر فواتير المبيعات" : "متابعة المخزون"
            }
            className="min-w-0 overflow-hidden rounded-lg border border-border bg-card"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-3 py-2">
              <div className="inline-flex items-center gap-1" role="tablist">
                {salesAllowed && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveLedgerTab === "invoices"}
                    onClick={() => setLedgerTab("invoices")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-colors",
                      effectiveLedgerTab === "invoices"
                        ? "bg-card text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <FileText className="size-3.5" aria-hidden="true" />
                    آخر الفواتير
                    <span className="font-medium text-muted-foreground tabular-nums">
                      ({recentInvoices.length})
                    </span>
                  </button>
                )}
                {canShortages && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveLedgerTab === "low"}
                    onClick={() => setLedgerTab("low")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-colors",
                      effectiveLedgerTab === "low"
                        ? "bg-card text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <AlertTriangle
                      className={cn("size-3.5", low.length > 0 && "text-warning-foreground")}
                      aria-hidden="true"
                    />
                    نواقص المخزون
                    <span
                      className={cn(
                        "font-medium tabular-nums",
                        low.length > 0 ? "text-destructive" : "text-muted-foreground",
                      )}
                    >
                      ({low.length})
                    </span>
                  </button>
                )}
              </div>

              {effectiveLedgerTab === "invoices" ? (
                <Button asChild variant="link" size="sm" className="h-auto px-1 text-xs">
                  <Link to="/sales" search={{ view: "invoice" }}>
                    سجل المبيعات
                    <ArrowUpLeft className="size-3.5" />
                  </Link>
                </Button>
              ) : (
                <Button asChild variant="link" size="sm" className="h-auto px-1 text-xs">
                  <Link to="/inventory" search={{ q: undefined }}>
                    سجل الأصناف
                    <ArrowUpLeft className="size-3.5" />
                  </Link>
                </Button>
              )}
            </div>

            {effectiveLedgerTab === "invoices" ? (
              salesError ? (
                <div
                  role="status"
                  className="flex flex-wrap items-center justify-between gap-2 bg-warning-soft px-4 py-3 text-sm text-warning-foreground"
                >
                  <span>تعذّر تحميل بيانات المبيعات</span>
                  <Button variant="link" size="sm" onClick={() => void loadSales()}>
                    إعادة المحاولة
                  </Button>
                </div>
              ) : salesLoading ? (
                <TableSkeleton rows={5} cols={5} />
              ) : !recentInvoices.length ? (
                <div className="flex flex-col items-center justify-center gap-2 py-10 text-center text-xs text-muted-foreground">
                  <span>لا توجد فواتير مبيعات مسجّلة حتى الآن</span>
                  <Button asChild size="sm" variant="outline">
                    <Link to="/sales/pos" search={{ view: "pos" }}>
                      إنشاء أول فاتورة
                    </Link>
                  </Button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr>
                        <th>رقم الفاتورة</th>
                        <th>العميل</th>
                        <th>التاريخ</th>
                        <th>الإجمالي (ر.ي)</th>
                        <th>الحالة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentInvoices.map((invoice) => (
                        <tr
                          key={invoice.id}
                          onClick={() => void openInvoiceInspector(invoice)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              void openInvoiceInspector(invoice);
                            }
                          }}
                          tabIndex={0}
                          title="انقر لمعاينة تفاصيل الفاتورة"
                          className="cursor-pointer transition-colors hover:bg-muted/45 focus-visible:bg-muted/45 focus-visible:outline-none"
                        >
                          <td className="font-bold tabular-nums text-primary">#{invoice.number}</td>
                          <td className="max-w-[260px] truncate text-foreground">
                            {invoice.customer_name || "عميل نقدي"}
                          </td>
                          <td className="whitespace-nowrap text-xs text-muted-foreground">
                            {new Date(invoice.created_at).toLocaleDateString("ar-SA")}
                          </td>
                          <td
                            dir="ltr"
                            className="whitespace-nowrap text-start font-bold tabular-nums"
                          >
                            {money(Number(invoice.total_yer))}
                          </td>
                          <td className="whitespace-nowrap">
                            <span
                              className={cn(
                                "text-xs font-semibold",
                                invoice.status === "posted"
                                  ? "text-success"
                                  : invoice.status === "draft"
                                    ? "text-warning-foreground"
                                    : "text-muted-foreground",
                              )}
                            >
                              {invoice.status === "posted"
                                ? "مرحّلة"
                                : invoice.status === "draft"
                                  ? "مسودة"
                                  : invoice.status === "cancelled"
                                    ? "ملغاة"
                                    : invoice.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : !low.length ? (
              inventoryLoading ? (
                <TableSkeleton rows={5} cols={4} />
              ) : (
                <div className="py-10 text-center text-xs text-muted-foreground">
                  لا توجد أصناف وصلت إلى حد الطلب
                </div>
              )
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr>
                      <th>الصنف</th>
                      <th>المتاح</th>
                      <th>حد الطلب</th>
                      <th>الحالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {low.slice(0, 10).map((product) => {
                      const current = qty(product.id);
                      return (
                        <tr
                          key={product.id}
                          onClick={() => setInspectedProduct(product)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setInspectedProduct(product);
                            }
                          }}
                          tabIndex={0}
                          title="انقر لمعاينة أرصدة المستودعات واتخاذ إجراء"
                          className="cursor-pointer transition-colors hover:bg-muted/45 focus-visible:bg-muted/45 focus-visible:outline-none"
                        >
                          <td className="font-semibold text-foreground">{product.name}</td>
                          <td className="font-bold tabular-nums text-destructive">{current}</td>
                          <td className="tabular-nums text-muted-foreground">
                            {Number(product.reorder_level)}
                          </td>
                          <td className="whitespace-nowrap text-xs font-semibold text-warning-foreground">
                            {current <= 0 ? "نفد المخزون" : "بحاجة توريد"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* Slide-Over Quick Invoice Inspector */}
        <Sheet
          open={Boolean(inspectedInvoice)}
          onOpenChange={(open) => {
            if (!open) setInspectedInvoice(null);
          }}
        >
          <SheetContent side="left" className="w-full sm:max-w-lg" dir="rtl">
            {inspectedInvoice && (
              <div className="space-y-4">
                <SheetHeader>
                  <SheetTitle>معاينة الفاتورة #{inspectedInvoice.number}</SheetTitle>
                  <SheetDescription>
                    {inspectedInvoice.customer_name || "عميل نقدي"}
                    {" · "}
                    {new Date(inspectedInvoice.created_at).toLocaleDateString("ar-SA")}
                    {" · "}
                    {inspectedInvoice.payment_method}
                  </SheetDescription>
                </SheetHeader>

                <div className="grid grid-cols-3 gap-2 rounded-lg border border-border bg-muted/30 p-3 text-xs">
                  <div>
                    <div className="text-muted-foreground">المجموع الفرعي</div>
                    <div className="mt-0.5 font-bold tabular-nums" dir="ltr">
                      {money(Number(inspectedInvoice.subtotal_yer))}
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">الخصم / الضريبة</div>
                    <div className="mt-0.5 font-semibold tabular-nums" dir="ltr">
                      {money(Number(inspectedInvoice.discount_yer))} /{" "}
                      {money(Number(inspectedInvoice.tax_yer))}
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">الإجمالي (ر.ي)</div>
                    <div className="mt-0.5 text-sm font-bold text-primary tabular-nums" dir="ltr">
                      {money(Number(inspectedInvoice.total_yer))}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-bold text-foreground">الأصناف والبنود</h3>
                  {linesLoading ? (
                    <TableSkeleton rows={4} cols={3} />
                  ) : inspectedLines.length === 0 ? (
                    <p className="rounded-lg border border-border p-4 text-center text-xs text-muted-foreground">
                      لا توجد بنود مسجلة لهذه الفاتورة
                    </p>
                  ) : (
                    <div className="overflow-hidden rounded-lg border border-border">
                      <table className="w-full text-xs">
                        <thead>
                          <tr>
                            <th>الصنف</th>
                            <th>الكمية</th>
                            <th>الإجمالي</th>
                          </tr>
                        </thead>
                        <tbody>
                          {inspectedLines.map((line) => {
                            const productName =
                              products.find((p) => p.id === line.product_id)?.name ?? "صنف";
                            return (
                              <tr key={line.id}>
                                <td className="font-medium text-foreground">
                                  {productName}
                                  {line.unit_name ? (
                                    <span className="ms-1 text-[11px] text-muted-foreground">
                                      ({line.unit_name})
                                    </span>
                                  ) : null}
                                </td>
                                <td className="tabular-nums">{Number(line.quantity)}</td>
                                <td className="font-bold tabular-nums" dir="ltr">
                                  {money(Number(line.total_yer))}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                  <Button asChild size="sm" className="flex-1">
                    <Link to="/sales" search={{ view: "invoice", invoiceId: inspectedInvoice.id }}>
                      فتح الفاتورة في المبيعات
                      <ArrowUpLeft className="ms-1.5 size-3.5" aria-hidden="true" />
                    </Link>
                  </Button>
                  {inspectedInvoice.customer_id &&
                    customersAllowed &&
                    Math.max(
                      0,
                      Number(inspectedInvoice.total_yer ?? 0) -
                        Number(inspectedInvoice.paid_amount ?? 0),
                    ) > 0 && (
                      <Button asChild size="sm" variant="outline">
                        <Link
                          to="/customers"
                          search={{
                            voucher: "receipt",
                            prefillCustomerId: inspectedInvoice.customer_id,
                            amount: String(
                              Math.max(
                                0,
                                Number(inspectedInvoice.total_yer ?? 0) -
                                  Number(inspectedInvoice.paid_amount ?? 0),
                              ),
                            ),
                          }}
                        >
                          تحصيل سند قبض
                        </Link>
                      </Button>
                    )}
                  {inspectedInvoice.status === "posted" && canPage("returns") && (
                    <Button asChild size="sm" variant="outline">
                      <Link to="/returns" search={{ invoiceId: inspectedInvoice.id }}>
                        إنشاء مرتجع
                      </Link>
                    </Button>
                  )}
                  {inspectedInvoice.customer_id && canPage("accounting") && (
                    <Button asChild size="sm" variant="outline">
                      <Link to="/accounting/customer-statement">كشف حساب عميل</Link>
                    </Button>
                  )}
                </div>
              </div>
            )}
          </SheetContent>
        </Sheet>

        {/* Slide-Over Low-Stock Product Quick Inspector */}
        <Sheet
          open={Boolean(inspectedProduct)}
          onOpenChange={(open) => {
            if (!open) setInspectedProduct(null);
          }}
        >
          <SheetContent side="left" className="w-full sm:max-w-md" dir="rtl">
            {inspectedProduct && (
              <div className="space-y-4">
                <SheetHeader>
                  <SheetTitle>{inspectedProduct.name}</SheetTitle>
                  <SheetDescription>
                    {inspectedProduct.code ? `كود ${inspectedProduct.code}` : "تفاصيل المخزون"}
                    {" · "}
                    {inspectedProduct.unit}
                  </SheetDescription>
                </SheetHeader>

                <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-muted/30 p-3 text-xs">
                  <div>
                    <div className="text-muted-foreground">الرصيد المتاح</div>
                    <div className="mt-0.5 text-base font-bold text-destructive tabular-nums">
                      {qty(inspectedProduct.id)}
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">حد إعادة الطلب</div>
                    <div className="mt-0.5 text-base font-bold tabular-nums">
                      {Number(inspectedProduct.reorder_level)}
                    </div>
                  </div>
                  {canField("price") && (
                    <div>
                      <div className="text-muted-foreground">سعر البيع</div>
                      <div className="mt-0.5 font-bold tabular-nums" dir="ltr">
                        {money(Number(inspectedProduct.price))}
                      </div>
                    </div>
                  )}
                  {canField("cost") && (
                    <div>
                      <div className="text-muted-foreground">سعر التكلفة</div>
                      <div className="mt-0.5 font-semibold tabular-nums" dir="ltr">
                        {money(Number(inspectedProduct.cost))}
                      </div>
                    </div>
                  )}
                </div>

                {warehouses.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold text-foreground">توزيع الكميات بالمستودعات</h3>
                    <div className="divide-y divide-border rounded-lg border border-border">
                      {warehouses.map((w) => (
                        <div
                          key={w.id}
                          className="flex items-center justify-between px-3 py-2 text-xs"
                        >
                          <span className="font-medium text-foreground">{w.name}</span>
                          <span className="font-bold tabular-nums">
                            {qty(inspectedProduct.id, w.id)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                  {purchasesAllowed && (
                    <Button asChild size="sm" className="flex-1">
                      <Link to="/purchases" search={{ productId: inspectedProduct.id }}>
                        فاتورة شراء
                        <ArrowUpLeft className="ms-1.5 size-3.5" aria-hidden="true" />
                      </Link>
                    </Button>
                  )}
                  {canPage("reorders") && (
                    <Button asChild size="sm" variant="outline">
                      <Link to="/reorders">طلب توريد</Link>
                    </Button>
                  )}
                  {canPage("transfers") && (
                    <Button asChild size="sm" variant="outline">
                      <Link to="/transfers">تحويل مخزني</Link>
                    </Button>
                  )}
                  {inventoryAllowed && (
                    <Button asChild size="sm" variant="outline">
                      <Link to="/inventory" search={{ q: inspectedProduct.name }}>
                        عرض في المخزون
                      </Link>
                    </Button>
                  )}
                </div>
              </div>
            )}
          </SheetContent>
        </Sheet>

        {/* Main ERP Module Portals Grid (Dedicated Section Pages) */}
        <section aria-label="الأقسام الرئيسية" className="space-y-3 border-t border-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-foreground">
                الأقسام الرئيسية للنظام
                <span className="ms-2 text-xs font-medium text-muted-foreground tabular-nums">
                  {availableGroups.length} أقسام · {shortcuts.length} شاشة
                </span>
              </h2>
              <p className="text-xs text-muted-foreground">
                انتقل مباشرة إلى بوابة أي قسم أو افتح أحد مساراته اليومية بضغطة واحدة
              </p>
            </div>
            <div className="relative w-56 sm:w-64">
              <Search
                className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={shortcutQuery}
                onChange={(e) => setShortcutQuery(e.target.value)}
                placeholder="بحث سريع عن شاشة أو قسم…"
                aria-label="تصفية الشاشات والعمليات"
                className="h-8 bg-card ps-8 pe-7 text-xs shadow-none"
              />
              {shortcutQuery && (
                <button
                  type="button"
                  onClick={() => setShortcutQuery("")}
                  aria-label="مسح البحث"
                  className="absolute end-1.5 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3" />
                </button>
              )}
            </div>
          </div>

          {normalizedQuery ? (
            filtered.length === 0 ? (
              <div className="rounded-lg border border-border bg-card py-6 text-center text-xs text-muted-foreground">
                {`لا توجد عمليات مطابقة لـ «${shortcutQuery.trim()}»`}
                <button
                  type="button"
                  className="ms-2 font-semibold text-primary hover:underline"
                  onClick={() => setShortcutQuery("")}
                >
                  عرض الأقسام الرئيسية
                </button>
              </div>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {filtered.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-lg border border-border bg-card p-1 transition-colors hover:border-primary/40"
                  >
                    <Shortcut item={item} />
                  </div>
                ))}
              </div>
            )
          ) : availableGroups.length === 0 ? (
            <div className="rounded-lg border border-border bg-card py-6 text-center text-xs text-muted-foreground">
              لا توجد أقسام متاحة لهذا الحساب
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {availableGroups.map((group) => {
                const groupItems = shortcuts.filter((item) => item.group === group.id);
                const detail = SECTION_DETAILS[group.id];
                const hubPath = sectionHubPath(group.id) as FileRouteTypes["to"];
                const topItems = groupItems.slice(0, 3);
                return (
                  <article
                    key={group.id}
                    className={cn(
                      "flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-3.5 transition-colors duration-100",
                      detail.borderTone,
                    )}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          to={hubPath}
                          className="group flex min-w-0 flex-1 items-center gap-2.5 focus-visible:outline-2 focus-visible:outline-primary"
                        >
                          <span
                            className={cn(
                              "flex size-9 shrink-0 items-center justify-center rounded-lg",
                              detail.tone,
                            )}
                            aria-hidden="true"
                          >
                            <group.icon className="size-4.5" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <h3 className="truncate text-sm font-bold text-foreground group-hover:text-primary">
                              {group.label}
                            </h3>
                            <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                              {groupItems.length} شاشة
                            </span>
                          </div>
                        </Link>
                      </div>
                      <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                        {detail.description}
                      </p>
                      {topItems.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {topItems.map((item) => (
                            <Link
                              key={item.id}
                              to={item.to}
                              search={{
                                view: "pos",
                                voucher: undefined,
                                q: undefined,
                                ...item.search,
                              }}
                              className="inline-flex h-6 max-w-full items-center rounded border border-border/80 bg-muted/35 px-2 text-[11px] font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-secondary/50 hover:text-primary"
                            >
                              <span className="truncate">{item.label}</span>
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>

                    <Link
                      to={hubPath}
                      className="inline-flex h-8 w-full items-center justify-between rounded-md border border-border/80 bg-muted/30 px-2.5 text-xs font-bold text-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      <span>فتح قسم {group.label}</span>
                      <ArrowUpLeft className="size-3.5 shrink-0" aria-hidden="true" />
                    </Link>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}

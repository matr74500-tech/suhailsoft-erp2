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
import { sectionHubPath, type ModuleSectionId } from "@/lib/app-sections";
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
  shortLabel: string;
  icon: LucideIcon;
  tone: string;
}[] = [
  {
    id: "sales",
    label: "المبيعات والعملاء",
    shortLabel: "المبيعات",
    icon: ShoppingCart,
    tone: "bg-secondary text-primary",
  },
  {
    id: "purchases",
    label: "المشتريات والموردون",
    shortLabel: "المشتريات",
    icon: Truck,
    tone: "bg-warning-soft text-warning-foreground",
  },
  {
    id: "inventory",
    label: "المخزون والمستودعات",
    shortLabel: "المخزون",
    icon: Boxes,
    tone: "bg-info-soft text-info",
  },
  {
    id: "finance",
    label: "الصندوق والمالية",
    shortLabel: "المالية",
    icon: Wallet,
    tone: "bg-success-soft text-success",
  },
  {
    id: "accounting",
    label: "المحاسبة",
    shortLabel: "المحاسبة",
    icon: Scale,
    tone: "bg-success-soft text-success",
  },
  {
    id: "reports",
    label: "التقارير",
    shortLabel: "التقارير",
    icon: ChartNoAxesCombined,
    tone: "bg-secondary text-primary",
  },
  {
    id: "settings",
    label: "الإعدادات والإدارة",
    shortLabel: "الإعدادات",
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
      className="inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground transition-colors hover:border-primary/45 hover:bg-secondary/50 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
    >
      <Icon className={cn("size-4 shrink-0", iconTone)} aria-hidden="true" />
      <span>{item.label}</span>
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
  const { canPage, canField, can, session } = useAuth();
  const { shortcuts: savedShortcuts, reload: reloadShortcuts } = useHomeShortcuts();
  const [activeSectionTab, setActiveSectionTab] = useState<"daily" | ModuleSectionId>("daily");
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
  const activeGroup =
    activeSectionTab === "daily"
      ? undefined
      : availableGroups.find((group) => group.id === activeSectionTab);
  const effectiveSectionTab: "daily" | ModuleSectionId = activeGroup ? activeGroup.id : "daily";
  const dailyShortcuts = useMemo(() => {
    const seen = new Set<string>();
    const combined: DashboardShortcut[] = [];
    for (const item of [...primary, ...favorites]) {
      const key = `${item.to}|${item.search?.view ?? ""}|${item.search?.voucher ?? ""}|${item.label}`;
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push(item);
    }
    return combined;
  }, [primary, favorites]);
  const tabShortcuts = normalizedQuery
    ? filtered
    : activeGroup
      ? shortcuts.filter((item) => item.group === activeGroup.id)
      : dailyShortcuts;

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
        {/* Unified Top Action Bar, Section Tabs & Shortcuts */}
        <section
          aria-label="الاختصارات والتبويبات"
          className="overflow-hidden rounded-xl border border-border bg-card"
        >
          <header
            aria-label="إجراءات سريعة"
            className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/25 px-3 py-2.5"
          >
            <nav aria-label="اختصارات سريعة" className="flex flex-wrap items-center gap-2">
              {salesAllowed && (
                <Button
                  asChild
                  size="icon"
                  className="size-11 rounded-xl shadow-xs transition-transform active:scale-95 md:size-11 [&_svg]:size-5"
                >
                  <Link
                    to="/sales/pos"
                    search={{ view: "pos" }}
                    aria-label="فاتورة بيع"
                    title="فاتورة بيع"
                  >
                    <ShoppingCart className="size-5" aria-hidden="true" />
                  </Link>
                </Button>
              )}
              {customersAllowed && (
                <Button
                  asChild
                  variant="outline"
                  size="icon"
                  className="size-11 rounded-xl border-success/40 bg-success-soft text-success shadow-none transition-transform hover:border-success/65 hover:bg-success-soft/85 hover:text-success active:scale-95 md:size-11 [&_svg]:size-5"
                >
                  <Link
                    to="/customers"
                    search={{ voucher: "receipt" }}
                    aria-label="سند قبض"
                    title="سند قبض"
                  >
                    <Receipt className="size-5" aria-hidden="true" />
                  </Link>
                </Button>
              )}
              {purchasesAllowed && (
                <Button
                  asChild
                  variant="outline"
                  size="icon"
                  className="size-11 rounded-xl border-warning/45 bg-warning-soft text-warning-foreground shadow-none transition-transform hover:border-warning/70 hover:bg-warning-soft/85 hover:text-warning-foreground active:scale-95 md:size-11 [&_svg]:size-5"
                >
                  <Link to="/purchases" aria-label="مشتريات" title="مشتريات">
                    <ShoppingBag className="size-5" aria-hidden="true" />
                  </Link>
                </Button>
              )}
              {inventoryAllowed && (
                <Button
                  asChild
                  variant="outline"
                  size="icon"
                  className="size-11 rounded-xl border-info/40 bg-info-soft text-info shadow-none transition-transform hover:border-info/65 hover:bg-info-soft/85 hover:text-info active:scale-95 md:size-11 [&_svg]:size-5"
                >
                  <Link
                    to="/inventory"
                    search={{ q: undefined }}
                    aria-label="المخزون"
                    title="المخزون"
                  >
                    <Boxes className="size-5" aria-hidden="true" />
                  </Link>
                </Button>
              )}
              {dashboardAllowed && (
                <Button
                  asChild
                  variant="outline"
                  size="icon"
                  className="size-11 rounded-xl border-border bg-secondary text-primary shadow-none transition-transform hover:border-primary/45 hover:bg-secondary/80 hover:text-primary active:scale-95 md:size-11 [&_svg]:size-5"
                >
                  <Link to="/dashboard" aria-label="المؤشرات والرسوم" title="المؤشرات والرسوم">
                    <BarChart3 className="size-5" aria-hidden="true" />
                  </Link>
                </Button>
              )}
            </nav>

            {(availableGroups.length > 0 || dailyShortcuts.length > 0) && (
              <>
                <span
                  className="mx-0.5 hidden h-7 w-px bg-border sm:inline-block"
                  aria-hidden="true"
                />
                <div
                  role="tablist"
                  aria-label="أقسام النظام"
                  className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveSectionTab === "daily" && !normalizedQuery}
                    onClick={() => {
                      setActiveSectionTab("daily");
                      setShortcutQuery("");
                    }}
                    className={cn(
                      "inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-primary",
                      effectiveSectionTab === "daily" && !normalizedQuery
                        ? "border-primary/40 bg-primary/10 text-primary"
                        : "border-transparent bg-card/80 text-muted-foreground hover:border-border hover:bg-card hover:text-foreground",
                    )}
                  >
                    <Zap className="size-4 shrink-0" aria-hidden="true" />
                    اليومية
                  </button>
                  {availableGroups.map((group) => {
                    const isSelected = effectiveSectionTab === group.id && !normalizedQuery;
                    return (
                      <button
                        key={group.id}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        aria-label={group.label}
                        title={group.label}
                        onClick={() => {
                          setActiveSectionTab(group.id);
                          setShortcutQuery("");
                        }}
                        className={cn(
                          "inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-primary",
                          isSelected
                            ? "border-primary/40 bg-primary/10 text-primary"
                            : "border-transparent bg-card/80 text-muted-foreground hover:border-border hover:bg-card hover:text-foreground",
                        )}
                      >
                        <group.icon
                          className={cn(
                            "size-4 shrink-0",
                            isSelected ? "text-primary" : GROUP_ICON_COLOR[group.id],
                          )}
                          aria-hidden="true"
                        />
                        {group.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => void refresh()}
              disabled={refreshing}
              aria-label={refreshing ? "جارٍ تحديث البيانات" : "تحديث البيانات"}
              title={refreshing ? "جارٍ التحديث…" : "تحديث البيانات"}
              className="ms-auto size-11 shrink-0 rounded-xl border-border bg-card text-muted-foreground shadow-none transition-transform hover:border-primary/40 hover:bg-muted hover:text-foreground active:scale-95 md:size-11 [&_svg]:size-5"
            >
              <RefreshCw
                className={cn("size-5", refreshing && "animate-spin")}
                aria-hidden="true"
              />
            </Button>
          </header>

          <div
            role="tabpanel"
            aria-label={
              normalizedQuery
                ? "نتائج البحث عن الشاشات"
                : activeGroup
                  ? activeGroup.label
                  : "العمليات اليومية"
            }
            className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2.5"
          >
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              {tabShortcuts.length === 0 ? (
                <span className="text-xs text-muted-foreground">
                  {normalizedQuery
                    ? `لا توجد عمليات مطابقة لـ «${shortcutQuery.trim()}»`
                    : "لا توجد اختصارات متاحة في هذا التبويب"}
                </span>
              ) : (
                tabShortcuts.map((item) => <CompactShortcutChip key={item.id} item={item} />)
              )}
              {!normalizedQuery && activeGroup && (
                <Link
                  to={sectionHubPath(activeGroup.id) as FileRouteTypes["to"]}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-primary/30 bg-primary/10 px-3 text-xs font-bold text-primary transition-colors hover:border-primary/50 hover:bg-primary/15 focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <span>فتح قسم {activeGroup.label}</span>
                  <ArrowUpLeft className="size-3.5 shrink-0" aria-hidden="true" />
                </Link>
              )}
              {normalizedQuery && tabShortcuts.length === 0 && (
                <button
                  type="button"
                  onClick={() => setShortcutQuery("")}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  مسح التصفية
                </button>
              )}
            </div>

            {shortcuts.length > 0 && (
              <div className="relative w-full shrink-0 sm:w-56">
                <Search
                  className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={shortcutQuery}
                  onChange={(e) => setShortcutQuery(e.target.value)}
                  placeholder="بحث سريع عن شاشة…"
                  aria-label="تصفية الشاشات والعمليات"
                  className="h-9 bg-muted/25 ps-8 pe-7 text-xs shadow-none"
                />
                {shortcutQuery && (
                  <button
                    type="button"
                    onClick={() => setShortcutQuery("")}
                    aria-label="مسح البحث"
                    className="absolute end-1.5 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        </section>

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
      </div>
    </AppShell>
  );
}

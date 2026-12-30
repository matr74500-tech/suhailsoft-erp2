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
    tone: "bg-warning-soft text-warning-foreground dark:text-warning",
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
    tone: "bg-accent text-accent-foreground",
  },
  {
    id: "reports",
    label: "التقارير",
    shortLabel: "التقارير",
    icon: ChartNoAxesCombined,
    tone: "bg-secondary text-secondary-foreground",
  },
  {
    id: "settings",
    label: "الإعدادات والإدارة",
    shortLabel: "الإعدادات",
    icon: Settings,
    tone: "bg-muted text-foreground",
  },
];
const PRIMARY_IDS = [
  "pos",
  "quick",
  "invoice",
  "cash-shift",
  "receipt",
  "payment",
  "journal",
  "purchases",
  "expenses",
];

type GroupVisual = {
  iconColor: string;
  iconBox: string;
  cardHover: string;
  tabActive: string;
  hubLink: string;
};

const DEFAULT_GROUP_VISUAL: GroupVisual = {
  iconColor: "text-primary",
  iconBox: "bg-secondary text-primary border border-primary/15",
  cardHover: "hover:border-primary/50 hover:bg-secondary/35",
  tabActive: "bg-primary text-primary-foreground border-primary shadow-sm",
  hubLink:
    "border-primary/35 bg-secondary text-primary hover:bg-primary hover:text-primary-foreground",
};

const GROUP_VISUALS: Record<string, GroupVisual> = {
  daily: DEFAULT_GROUP_VISUAL,
  sales: {
    iconColor: "text-primary",
    iconBox: "bg-secondary text-primary border border-primary/20",
    cardHover: "hover:border-primary/55 hover:bg-secondary/40",
    tabActive: "bg-primary text-primary-foreground border-primary shadow-sm",
    hubLink:
      "border-primary/35 bg-secondary text-primary hover:bg-primary hover:text-primary-foreground",
  },
  purchases: {
    iconColor: "text-warning-foreground dark:text-warning",
    iconBox: "bg-warning-soft text-warning-foreground dark:text-warning border border-warning/35",
    cardHover: "hover:border-warning/65 hover:bg-warning-soft/55",
    tabActive: "bg-warning text-warning-foreground border-warning shadow-sm",
    hubLink:
      "border-warning/45 bg-warning-soft text-warning-foreground dark:text-warning hover:bg-warning hover:text-warning-foreground",
  },
  inventory: {
    iconColor: "text-info",
    iconBox: "bg-info-soft text-info border border-info/25",
    cardHover: "hover:border-info/55 hover:bg-info-soft/55",
    tabActive: "bg-info text-primary-foreground border-info shadow-sm",
    hubLink: "border-info/35 bg-info-soft text-info hover:bg-info hover:text-primary-foreground",
  },
  finance: {
    iconColor: "text-success",
    iconBox: "bg-success-soft text-success border border-success/25",
    cardHover: "hover:border-success/55 hover:bg-success-soft/55",
    tabActive: "bg-success text-success-foreground border-success shadow-sm",
    hubLink:
      "border-success/35 bg-success-soft text-success hover:bg-success hover:text-success-foreground",
  },
  accounting: {
    iconColor: "text-accent-foreground",
    iconBox: "bg-accent text-accent-foreground border border-accent-foreground/20",
    cardHover: "hover:border-accent-foreground/45 hover:bg-accent/60",
    tabActive: "bg-success text-success-foreground border-success shadow-sm",
    hubLink:
      "border-accent-foreground/30 bg-accent text-accent-foreground hover:bg-success hover:text-success-foreground",
  },
  reports: {
    iconColor: "text-secondary-foreground",
    iconBox: "bg-secondary text-secondary-foreground border border-primary/20",
    cardHover: "hover:border-primary/50 hover:bg-secondary/45",
    tabActive: "bg-primary text-primary-foreground border-primary shadow-sm",
    hubLink:
      "border-primary/35 bg-secondary text-secondary-foreground hover:bg-primary hover:text-primary-foreground",
  },
  settings: {
    iconColor: "text-foreground",
    iconBox: "bg-muted text-foreground border border-border",
    cardHover: "hover:border-foreground/35 hover:bg-muted/70",
    tabActive: "bg-foreground text-background border-foreground shadow-sm",
    hubLink: "border-border bg-muted text-foreground hover:bg-foreground hover:text-background",
  },
};

function getGroupVisual(groupId: string): GroupVisual {
  return GROUP_VISUALS[groupId] ?? DEFAULT_GROUP_VISUAL;
}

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
  borderTone: string;
  to?: "/sales" | "/inventory" | "/alerts" | "/reorders";
};
const money = (value: number) => formatMoney(value);

function ShortcutTile({
  item,
  showGroup = false,
  groupLabel,
}: {
  item: DashboardShortcut;
  showGroup?: boolean;
  groupLabel?: string | undefined;
}) {
  const Icon = ICONS[item.icon] ?? FileText;
  const visual = getGroupVisual(item.group);
  return (
    <Link
      to={item.to}
      search={{ view: "pos", voucher: undefined, q: undefined, ...item.search }}
      {...(item.hash ? { hash: item.hash } : {})}
      className={cn(
        "group relative flex min-h-[92px] flex-col justify-between gap-3 rounded-xl border border-border bg-card p-3.5 transition-[transform,border-color,background-color] duration-150 ease-out hover:-translate-y-0.5 active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
        visual.cardHover,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className={cn(
            "flex size-11 shrink-0 items-center justify-center rounded-xl transition-transform duration-150 group-hover:scale-105",
            visual.iconBox,
          )}
          aria-hidden="true"
        >
          <Icon className="size-5" />
        </span>
        <ArrowUpLeft
          className="size-4 shrink-0 text-muted-foreground/45 transition-[transform,color] duration-150 group-hover:-translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
          aria-hidden="true"
        />
      </div>
      <div className="min-w-0">
        <div className="line-clamp-2 text-sm font-bold leading-snug text-foreground">
          {item.label}
        </div>
        {showGroup && groupLabel ? (
          <div className="mt-0.5 truncate text-[11px] font-medium text-muted-foreground">
            {groupLabel}
          </div>
        ) : null}
      </div>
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
  const returnsAllowed = canPage("returns");
  const expensesAllowed = canPage("expenses");
  const cashAllowed = canPage("cash");
  const statementsAllowed = canPage("account_statements");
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
            tone: "bg-success-soft text-success border border-success/25",
            borderTone: "hover:border-success/50 hover:bg-success-soft/25",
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
            tone: "bg-secondary text-primary border border-primary/20",
            borderTone: "hover:border-primary/50 hover:bg-secondary/25",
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
                      ? "bg-warning-soft text-warning-foreground dark:text-warning border border-warning/35"
                      : "bg-success-soft text-success border border-success/25",
                  borderTone:
                    low.length > 0
                      ? "hover:border-warning/60 hover:bg-warning-soft/30"
                      : "hover:border-success/50 hover:bg-success-soft/25",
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
            tone:
              pending > 0
                ? "bg-info-soft text-info border border-info/25"
                : "bg-success-soft text-success border border-success/25",
            borderTone:
              pending > 0
                ? "hover:border-info/55 hover:bg-info-soft/30"
                : "hover:border-success/50 hover:bg-success-soft/25",
            to: "/reorders" as const,
          },
        ]
      : []),
  ];

  return (
    <AppShell
      title="الرئيسية"
      searchContent={(close, initialQuery) => (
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
          {...(initialQuery !== undefined ? { initialQuery } : {})}
        />
      )}
    >
      <div className="space-y-5" dir="rtl">
        {/* Prominent Action Bar, Color-Coded Section Tabs & Large Shortcut Grid */}
        <section
          aria-label="الاختصارات والتبويبات"
          className="overflow-hidden rounded-2xl border border-border bg-card shadow-card"
        >
          {/* Row 1: Prominent Labeled Quick Action Buttons */}
          <header
            aria-label="إجراءات سريعة"
            className="flex flex-col gap-3 border-b border-border bg-muted/20 p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold text-foreground sm:text-lg">
                  العمليات السريعة
                </h2>
                <p className="text-xs text-muted-foreground">
                  وصول مباشر إلى أكثر الإجراءات استخدامًا خلال اليوم
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {cashAllowed && (
                  <Button
                    asChild
                    variant="outline"
                    size="lg"
                    className="h-11 shrink-0 gap-2 whitespace-nowrap rounded-xl border-success/40 bg-success-soft px-3.5 text-sm font-bold text-success shadow-none transition-[transform,border-color,background-color] duration-150 hover:border-success hover:bg-success hover:text-success-foreground active:scale-[0.98]"
                  >
                    <Link
                      to="/cash"
                      hash="shift-handover"
                      aria-label="بداية الوردية / تبديل المستلم وجرد الصندوق"
                      title="الانتقال إلى بداية الوردية، استلام/تسليم المناوبة، وتحديد السيولة الموجودة في الصندوق"
                    >
                      <Wallet className="size-4 shrink-0" aria-hidden="true" />
                      <span>بداية الوردية / تبديل المستلم</span>
                    </Link>
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={() => void refresh()}
                  disabled={refreshing}
                  aria-label={refreshing ? "جارٍ تحديث البيانات" : "تحديث البيانات"}
                  title={refreshing ? "جارٍ التحديث…" : "تحديث البيانات"}
                  className="h-11 shrink-0 gap-2 whitespace-nowrap rounded-xl border-border bg-card px-4 text-sm font-bold text-foreground shadow-none transition-[transform,border-color,background-color] duration-150 hover:border-primary/45 hover:bg-secondary/50 hover:text-primary active:scale-[0.98]"
                >
                  <RefreshCw
                    className={cn("size-4 shrink-0", refreshing && "animate-spin")}
                    aria-hidden="true"
                  />
                  <span className="hidden sm:inline">{refreshing ? "جارٍ التحديث…" : "تحديث"}</span>
                </Button>
              </div>
            </div>

            <nav
              aria-label="اختصارات سريعة"
              className="grid grid-cols-2 gap-2.5 sm:grid-cols-2 md:grid-cols-4"
            >
              {salesAllowed && (
                <Link
                  to="/sales/pos"
                  search={{ view: "pos" }}
                  aria-label="فاتورة بيع (Alt+1)"
                  title="فاتورة بيع (Alt+1)"
                  className="group col-span-1 flex min-h-[60px] items-center gap-3 rounded-xl border border-primary bg-primary px-3.5 py-3 text-primary-foreground shadow-sm transition-[transform,filter] duration-150 ease-out hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary xl:px-4"
                >
                  <span
                    className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-foreground/18 text-primary-foreground font-mono text-xs font-bold"
                    aria-hidden="true"
                  >
                    Alt+1
                  </span>
                  <span className="min-w-0 flex-1 text-start">
                    <span className="block truncate text-sm font-bold leading-tight">
                      فاتورة بيع
                    </span>
                    <span className="block truncate text-[11px] font-medium text-primary-foreground/80">
                      نقطة البيع والكاشير السريع
                    </span>
                  </span>
                  <ArrowUpLeft
                    className="size-4 shrink-0 text-primary-foreground/80 transition-transform duration-150 group-hover:-translate-x-0.5 group-hover:-translate-y-0.5"
                    aria-hidden="true"
                  />
                </Link>
              )}

              {customersAllowed && (
                <Link
                  to="/customers"
                  search={{ voucher: "receipt" }}
                  aria-label="سند قبض (Alt+2)"
                  title="سند قبض (Alt+2)"
                  className="group flex min-h-[60px] items-center gap-3 rounded-xl border border-success/35 bg-success-soft px-3.5 py-3 text-success transition-[transform,border-color,background-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-success/70 hover:bg-success hover:text-success-foreground active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-success xl:px-4"
                >
                  <span
                    className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-card/85 text-success font-mono text-xs font-bold transition-colors group-hover:bg-success-foreground/20 group-hover:text-success-foreground dark:bg-card/50"
                    aria-hidden="true"
                  >
                    Alt+2
                  </span>
                  <span className="min-w-0 flex-1 text-start">
                    <span className="block truncate text-sm font-bold leading-tight">سند قبض</span>
                    <span className="block truncate text-[11px] font-medium opacity-80">
                      تحصيل من العملاء
                    </span>
                  </span>
                </Link>
              )}

              {purchasesAllowed && (
                <Link
                  to="/purchases"
                  aria-label="مشتريات (Alt+3)"
                  title="مشتريات (Alt+3)"
                  className="group flex min-h-[60px] items-center gap-3 rounded-xl border border-warning/45 bg-warning-soft px-3.5 py-3 text-warning-foreground transition-[transform,border-color,background-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-warning hover:bg-warning hover:text-warning-foreground active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-warning dark:text-warning dark:hover:text-warning-foreground xl:px-4"
                >
                  <span
                    className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-card/85 text-warning-foreground font-mono text-xs font-bold transition-colors group-hover:bg-warning-foreground/15 dark:bg-card/50 dark:text-warning dark:group-hover:text-warning-foreground"
                    aria-hidden="true"
                  >
                    Alt+3
                  </span>
                  <span className="min-w-0 flex-1 text-start">
                    <span className="block truncate text-sm font-bold leading-tight">مشتريات</span>
                    <span className="block truncate text-[11px] font-medium opacity-80">
                      فواتير الموردين
                    </span>
                  </span>
                </Link>
              )}

              {returnsAllowed && (
                <Link
                  to="/returns"
                  aria-label="المرتجعات والمردودات (Alt+4)"
                  title="المرتجعات والمردودات (Alt+4)"
                  className="group flex min-h-[60px] items-center gap-3 rounded-xl border border-destructive/35 bg-danger-soft px-3.5 py-3 text-destructive transition-[transform,border-color,background-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-destructive hover:bg-destructive hover:text-destructive-foreground active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destructive xl:px-4"
                >
                  <span
                    className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-card/85 text-destructive font-mono text-xs font-bold transition-colors group-hover:bg-destructive-foreground/20 group-hover:text-destructive-foreground dark:bg-card/50"
                    aria-hidden="true"
                  >
                    Alt+4
                  </span>
                  <span className="min-w-0 flex-1 text-start">
                    <span className="block truncate text-sm font-bold leading-tight">
                      المرتجعات والمردودات
                    </span>
                    <span className="block truncate text-[11px] font-medium opacity-80">
                      إرجاع المبيعات والمشتريات
                    </span>
                  </span>
                </Link>
              )}

              {expensesAllowed && (
                <Link
                  to="/expenses"
                  aria-label="المصروفات (Alt+5)"
                  title="المصروفات (Alt+5)"
                  className="group flex min-h-[60px] items-center gap-3 rounded-xl border border-accent-foreground/30 bg-accent px-3.5 py-3 text-accent-foreground transition-[transform,border-color,background-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-accent-foreground hover:bg-accent-foreground hover:text-background active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-foreground xl:px-4"
                >
                  <span
                    className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-card/85 text-accent-foreground font-mono text-xs font-bold transition-colors group-hover:bg-background/20 group-hover:text-background dark:bg-card/50"
                    aria-hidden="true"
                  >
                    Alt+5
                  </span>
                  <span className="min-w-0 flex-1 text-start">
                    <span className="block truncate text-sm font-bold leading-tight">
                      المصروفات
                    </span>
                    <span className="block truncate text-[11px] font-medium opacity-80">
                      المصروفات العامة والتشغيل
                    </span>
                  </span>
                </Link>
              )}

              {inventoryAllowed && (
                <Link
                  to="/inventory"
                  search={{ q: undefined }}
                  aria-label="المخزون (Alt+6)"
                  title="المخزون (Alt+6)"
                  className="group flex min-h-[60px] items-center gap-3 rounded-xl border border-info/35 bg-info-soft px-3.5 py-3 text-info transition-[transform,border-color,background-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-info hover:bg-info hover:text-primary-foreground active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-info xl:px-4"
                >
                  <span
                    className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-card/85 text-info font-mono text-xs font-bold transition-colors group-hover:bg-primary-foreground/20 group-hover:text-primary-foreground dark:bg-card/50"
                    aria-hidden="true"
                  >
                    Alt+6
                  </span>
                  <span className="min-w-0 flex-1 text-start">
                    <span className="block truncate text-sm font-bold leading-tight">المخزون</span>
                    <span className="block truncate text-[11px] font-medium opacity-80">
                      الأصناف والأرصدة
                    </span>
                  </span>
                </Link>
              )}

              {dashboardAllowed && (
                <Link
                  to="/dashboard"
                  aria-label="المؤشرات والرسوم (Alt+7)"
                  title="المؤشرات والرسوم (Alt+7)"
                  className="group flex min-h-[60px] items-center gap-3 rounded-xl border border-primary/25 bg-secondary px-3.5 py-3 text-secondary-foreground transition-[transform,border-color,background-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-primary/60 hover:bg-primary hover:text-primary-foreground active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary xl:px-4"
                >
                  <span
                    className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-card/85 text-primary font-mono text-xs font-bold transition-colors group-hover:bg-primary-foreground/20 group-hover:text-primary-foreground dark:bg-card/50"
                    aria-hidden="true"
                  >
                    Alt+7
                  </span>
                  <span className="min-w-0 flex-1 text-start">
                    <span className="block truncate text-sm font-bold leading-tight">
                      المؤشرات والرسوم
                    </span>
                    <span className="block truncate text-[11px] font-medium opacity-80">
                      تحليل الأداء
                    </span>
                  </span>
                </Link>
              )}

              {statementsAllowed && (
                <Link
                  to="/account_statements"
                  aria-label="الكشوفات (Alt+8)"
                  title="الكشوفات (Alt+8)"
                  className="group flex min-h-[60px] items-center gap-3 rounded-xl border border-success/35 bg-success-soft px-3.5 py-3 text-success transition-[transform,border-color,background-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-success/70 hover:bg-success hover:text-success-foreground active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-success xl:px-4"
                >
                  <span
                    className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-card/85 text-success font-mono text-xs font-bold transition-colors group-hover:bg-success-foreground/20 group-hover:text-success-foreground dark:bg-card/50"
                    aria-hidden="true"
                  >
                    Alt+8
                  </span>
                  <span className="min-w-0 flex-1 text-start">
                    <span className="block truncate text-sm font-bold leading-tight">الكشوفات</span>
                    <span className="block truncate text-[11px] font-medium opacity-80">
                      كشوفات الحسابات
                    </span>
                  </span>
                </Link>
              )}
            </nav>
          </header>

          {/* Row 2: Distinct Color-Coded Section Tabs + Live Search */}
          {(availableGroups.length > 0 || dailyShortcuts.length > 0) && (
            <div className="flex flex-col gap-3 border-b border-border bg-card px-4 py-3.5 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
              <div
                role="tablist"
                aria-label="أقسام النظام"
                className="flex min-w-0 items-center gap-2 overflow-x-auto pb-1 lg:flex-wrap lg:overflow-visible lg:pb-0"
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
                    "inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border px-4 text-sm font-bold transition-[transform,colors,border-color] duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                    effectiveSectionTab === "daily" && !normalizedQuery
                      ? getGroupVisual("daily").tabActive
                      : "border-border bg-muted/35 text-foreground hover:border-primary/40 hover:bg-secondary/50",
                  )}
                >
                  <Zap
                    className={cn(
                      "size-4 shrink-0",
                      effectiveSectionTab === "daily" && !normalizedQuery
                        ? "text-primary-foreground"
                        : "text-primary",
                    )}
                    aria-hidden="true"
                  />
                  اليومية
                </button>
                {availableGroups.map((group) => {
                  const isSelected = effectiveSectionTab === group.id && !normalizedQuery;
                  const visual = getGroupVisual(group.id);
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
                        "inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border px-4 text-sm font-bold transition-[transform,colors,border-color] duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                        isSelected
                          ? visual.tabActive
                          : "border-border bg-muted/35 text-foreground hover:border-primary/35 hover:bg-muted/70",
                      )}
                    >
                      <group.icon
                        className={cn("size-4 shrink-0", !isSelected && visual.iconColor)}
                        aria-hidden="true"
                      />
                      {group.shortLabel}
                    </button>
                  );
                })}
              </div>

              {shortcuts.length > 0 && (
                <div className="relative w-full shrink-0 lg:w-72">
                  <Search
                    className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    type="search"
                    value={shortcutQuery}
                    onChange={(e) => setShortcutQuery(e.target.value)}
                    placeholder="ابحث عن شاشة أو عملية…"
                    aria-label="تصفية الشاشات والعمليات"
                    className="h-11 rounded-xl border-input bg-muted/25 ps-10 pe-9 text-sm shadow-none focus-visible:bg-card"
                  />
                  {shortcutQuery && (
                    <button
                      type="button"
                      onClick={() => setShortcutQuery("")}
                      aria-label="مسح البحث"
                      className="absolute end-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      <X className="size-4" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Row 3: Organized Large Shortcut Tiles Grid */}
          <div
            role="tabpanel"
            aria-label={
              normalizedQuery
                ? "نتائج البحث عن الشاشات"
                : activeGroup
                  ? activeGroup.label
                  : "العمليات اليومية"
            }
            className="space-y-4 bg-muted/10 p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex min-w-0 items-center gap-2 text-sm">
                <span className="font-bold text-foreground">
                  {normalizedQuery
                    ? `نتائج البحث: «${shortcutQuery.trim()}»`
                    : activeGroup
                      ? activeGroup.label
                      : "اختصارات العمليات اليومية"}
                </span>
                <span className="text-xs text-muted-foreground" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                  {tabShortcuts.length} اختصار
                </span>
              </div>

              {!normalizedQuery && activeGroup && (
                <Link
                  to={sectionHubPath(activeGroup.id) as FileRouteTypes["to"]}
                  className={cn(
                    "inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border px-4 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                    getGroupVisual(activeGroup.id).hubLink,
                  )}
                >
                  <span>فتح قسم {activeGroup.label}</span>
                  <ArrowUpLeft className="size-4 shrink-0" aria-hidden="true" />
                </Link>
              )}

              {normalizedQuery && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShortcutQuery("")}
                  className="h-9 rounded-lg px-3 text-xs font-bold"
                >
                  مسح التصفية
                </Button>
              )}
            </div>

            {tabShortcuts.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-card px-4 py-10 text-center">
                <p className="text-sm font-medium text-muted-foreground">
                  {normalizedQuery
                    ? `لا توجد عمليات مطابقة لـ «${shortcutQuery.trim()}»`
                    : "لا توجد اختصارات متاحة في هذا التبويب"}
                </p>
                {normalizedQuery && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShortcutQuery("")}
                    className="h-10 rounded-xl px-4 text-sm font-bold"
                  >
                    عرض كل الاختصارات
                  </Button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {tabShortcuts.map((item) => (
                  <ShortcutTile
                    key={item.id}
                    item={item}
                    showGroup={Boolean(normalizedQuery) || effectiveSectionTab === "daily"}
                    groupLabel={GROUPS.find((g) => g.id === item.group)?.shortLabel}
                  />
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Elevated KPI Summary Strip */}
        {metrics.length > 0 && (
          <section
            aria-label="متابعة النشاط"
            className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            {metrics.map((metric) => {
              const inner = (
                <>
                  <span
                    className={cn(
                      "flex size-12 shrink-0 items-center justify-center rounded-xl transition-transform duration-150 group-hover:scale-105",
                      metric.tone,
                    )}
                    aria-hidden="true"
                  >
                    <metric.icon className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-muted-foreground">
                      {metric.label}
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1.5">
                      <span dir="ltr" className="text-start text-2xl font-bold tabular-nums">
                        {metric.value}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-xs text-muted-foreground">
                      {metric.unit}
                    </div>
                  </div>
                  {metric.to && (
                    <ArrowUpLeft
                      className="size-4 shrink-0 text-muted-foreground/50 transition-[transform,color] duration-150 group-hover:-translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                      aria-hidden="true"
                    />
                  )}
                </>
              );

              if (!metric.to) {
                return (
                  <div
                    key={metric.label}
                    className="flex items-center gap-3.5 rounded-2xl border border-border bg-card p-4 shadow-card"
                  >
                    {inner}
                  </div>
                );
              }

              return (
                <Link
                  key={metric.label}
                  to={metric.to}
                  className={cn(
                    "group flex items-center gap-3.5 rounded-2xl border border-border bg-card p-4 shadow-card transition-[transform,border-color,background-color] duration-150 hover:-translate-y-0.5 active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                    metric.borderTone,
                  )}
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
            className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-card"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/25 px-4 py-3">
              <div
                className="inline-flex items-center gap-1.5 rounded-xl bg-muted/70 p-1"
                role="tablist"
              >
                {salesAllowed && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveLedgerTab === "invoices"}
                    onClick={() => setLedgerTab("invoices")}
                    className={cn(
                      "inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-primary",
                      effectiveLedgerTab === "invoices"
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:bg-card/70 hover:text-foreground",
                    )}
                  >
                    <FileText className="size-4 shrink-0" aria-hidden="true" />
                    آخر الفواتير
                    <span
                      className={cn(
                        "font-semibold tabular-nums",
                        effectiveLedgerTab === "invoices"
                          ? "text-primary-foreground/85"
                          : "text-muted-foreground",
                      )}
                    >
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
                      "inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-primary",
                      effectiveLedgerTab === "low"
                        ? "bg-warning text-warning-foreground shadow-sm"
                        : "text-muted-foreground hover:bg-card/70 hover:text-foreground",
                    )}
                  >
                    <AlertTriangle
                      className={cn(
                        "size-4 shrink-0",
                        effectiveLedgerTab !== "low" &&
                          low.length > 0 &&
                          "text-warning-foreground dark:text-warning",
                      )}
                      aria-hidden="true"
                    />
                    نواقص المخزون
                    <span
                      className={cn(
                        "font-semibold tabular-nums",
                        effectiveLedgerTab === "low"
                          ? "text-warning-foreground/85"
                          : low.length > 0
                            ? "text-destructive"
                            : "text-muted-foreground",
                      )}
                    >
                      ({low.length})
                    </span>
                  </button>
                )}
              </div>

              {effectiveLedgerTab === "invoices" ? (
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="h-10 rounded-xl px-4 text-sm font-bold"
                >
                  <Link to="/sales" search={{ view: "invoice" }}>
                    سجل المبيعات
                    <ArrowUpLeft className="size-4" />
                  </Link>
                </Button>
              ) : (
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="h-10 rounded-xl px-4 text-sm font-bold"
                >
                  <Link to="/inventory" search={{ q: undefined }}>
                    سجل الأصناف
                    <ArrowUpLeft className="size-4" />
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

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useLocation } from "@tanstack/react-router";
import { pageForPath } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CommandPalette } from "@/components/CommandPalette";
import {
  LayoutDashboard,
  Boxes,
  ClipboardCheck,
  ArrowLeftRight,
  Truck,
  Users,
  LogOut,
  Loader2,
  ShieldAlert,
  ShoppingCart,
  BadgeDollarSign,
  Tags,
  FileText,
  Bell,
  Settings,
  Building2,
  FileSearch,
  Search,
  DatabaseBackup,
  Trash2,
  Wallet,
  Menu,
  X,
  RotateCcw,
  Activity,
  CreditCard,
  Barcode,
  Palette,
  Tag,
  BarChart,
  Move,
  Share2,
  Clock,
  ChevronRight,
  User,
  BookOpen,
  ChevronLeft,
  Grid,
  List,
  Maximize,
  Minimize,
  HelpCircle,
  Keyboard,
  Zap,
  TrendingUp,
  Calendar,
  Calculator,
  Target,
  Warehouse,
  Lock,
  Flag,
  ClipboardList,
  Package,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { GlobalSearch } from "@/components/GlobalSearch";
import { LowStockWatcher } from "@/components/LowStockWatcher";
import { type Role } from "@/lib/auth";
import { useAuth } from "@/lib/use-auth";
import { ROLE_LABELS } from "@/lib/auth/auth-types";
import { OfflineBanner } from "@/components/OfflineBanner";
import { OfflineQueue } from "@/components/OfflineQueue";

interface AppShellProps {
  title?: string;
  requiredRoles?: Role[];
  roles?: string[];
  children: ReactNode;
}

const NAV: {
  to: string;
  label: string;
  icon: typeof Boxes;
  roles?: Role[];
  group?: string;
  subgroup?: string;
}[] = [
  { to: "/", label: "الرئيسية", icon: LayoutDashboard, group: "الرئيسية" },
  { to: "/inventory", label: "الأصناف والمخزون", icon: Boxes, group: "المخزون" },
  {
    to: "/stocktake",
    label: "الجرد والإدخال",
    icon: ClipboardCheck,
    roles: ["storekeeper"],
    group: "المخزون",
  },
  {
    to: "/transfers",
    label: "التحويلات",
    icon: ArrowLeftRight,
    roles: ["storekeeper"],
    group: "المخزون",
  },
  { to: "/reorders", label: "التوريد", icon: Truck, roles: ["storekeeper"], group: "المخزون" },
  { to: "/labels", label: "ملصقات الباركود", icon: Tags, group: "المخزون" },
  { to: "/catalog", label: "كتالوج PDF", icon: FileText, group: "المخزون" },
  {
    to: "/purchases",
    label: "فاتورة مشتريات",
    icon: ShoppingCart,
    roles: ["storekeeper"],
    group: "المشتريات",
  },
  { to: "/suppliers", label: "الموردون", icon: Truck, roles: ["storekeeper"], group: "المشتريات" },
  {
    to: "/purchase_orders",
    label: "أوامر الشراء",
    icon: ShoppingCart,
    roles: ["storekeeper"],
    group: "المشتريات",
  },
  {
    to: "/sales/pos",
    label: "نقطة البيع",
    icon: ShoppingCart,
    group: "المبيعات",
    subgroup: "البيع والفواتير",
  },
  {
    to: "/sales/quick",
    label: "بيع سريع",
    icon: Zap,
    group: "المبيعات",
    subgroup: "البيع والفواتير",
  },
  {
    to: "/sales/invoice",
    label: "فاتورة مبيعات مفصّلة",
    icon: FileText,
    group: "المبيعات",
    subgroup: "البيع والفواتير",
  },
  {
    to: "/sales",
    label: "وحدة المبيعات والمسودات",
    icon: ClipboardList,
    group: "المبيعات",
    subgroup: "البيع والفواتير",
  },
  {
    to: "/sales/quotations",
    label: "عروض الأسعار",
    icon: Tags,
    group: "المبيعات",
    subgroup: "مستندات المبيعات",
  },
  {
    to: "/sales/orders",
    label: "طلبات البيع",
    icon: ClipboardCheck,
    group: "المبيعات",
    subgroup: "مستندات المبيعات",
  },
  {
    to: "/sales/delivery",
    label: "أذونات التسليم",
    icon: Truck,
    group: "المبيعات",
    subgroup: "مستندات المبيعات",
  },
  {
    to: "/sales/returns",
    label: "مرتجعات المبيعات",
    icon: RotateCcw,
    group: "المبيعات",
    subgroup: "مستندات المبيعات",
  },
  {
    to: "/documents_review",
    label: "مراجعة الفواتير والسندات",
    icon: FileSearch,
    group: "المبيعات",
    subgroup: "المتابعة والعملاء",
  },
  {
    to: "/sales/reports",
    label: "تقارير المبيعات",
    icon: BarChart,
    group: "المبيعات",
    subgroup: "المتابعة والعملاء",
  },
  {
    to: "/customers",
    label: "العملاء",
    icon: Users,
    group: "المبيعات",
    subgroup: "المتابعة والعملاء",
  },
  {
    to: "/account_statements",
    label: "كشوفات الحسابات",
    icon: BookOpen,
    group: "المبيعات",
    subgroup: "المتابعة والعملاء",
  },
  {
    to: "/cash",
    label: "الصندوق والإقفال",
    icon: Wallet,
    group: "المبيعات",
    subgroup: "المتابعة والعملاء",
  },
  { to: "/returns", label: "المرتجعات والمردودات", icon: RotateCcw, group: "الأدوات" },
  {
    to: "/expenses",
    label: "المصروفات العامة",
    icon: CreditCard,
    roles: ["storekeeper"],
    group: "الأدوات",
  },
  { to: "/reports", label: "التقارير", icon: FileText, roles: ["storekeeper"], group: "التقارير" },
  { to: "/alerts", label: "تنبيهات المخزون", icon: Bell, group: "التقارير" },

  {
    to: "/wallets",
    label: "المحافظ الإلكترونية",
    icon: Wallet,
    roles: ["admin"],
    group: "المحاسبة",
  },
  {
    to: "/accounting/dashboard",
    label: "لوحة تحكم المحاسبة",
    icon: LayoutDashboard,
    group: "المحاسبة",
    subgroup: "التقارير المالية",
  },
  {
    to: "/accounting/trial-balance",
    label: "ميزان المراجعة",
    icon: BookOpen,
    group: "المحاسبة",
    subgroup: "التقارير المالية",
  },
  {
    to: "/accounting/general-ledger",
    label: "دفتر الأستاذ",
    icon: BookOpen,
    group: "المحاسبة",
    subgroup: "التقارير المالية",
  },
  {
    to: "/accounting/balance-sheet",
    label: "قائمة المركز المالي",
    icon: FileText,
    group: "المحاسبة",
    subgroup: "التقارير المالية",
  },
  {
    to: "/accounting/income-statement",
    label: "قائمة الدخل",
    icon: TrendingUp,
    group: "المحاسبة",
    subgroup: "التقارير المالية",
  },
  {
    to: "/accounting/cash-flow",
    label: "التدفقات النقدية",
    icon: ArrowLeftRight,
    group: "المحاسبة",
    subgroup: "التقارير المالية",
  },
  {
    to: "/accounting/aging",
    label: "أعمار الديون",
    icon: Calendar,
    group: "المحاسبة",
    subgroup: "الذمم",
  },
  {
    to: "/accounting/customer-statement",
    label: "كشف حساب عميل",
    icon: Users,
    group: "المحاسبة",
    subgroup: "الذمم",
  },
  {
    to: "/accounting/vat-return",
    label: "إقرار ضريبة القيمة المضافة",
    icon: Calculator,
    group: "المحاسبة",
    subgroup: "الضرائب",
  },
  {
    to: "/accounting/tax-codes",
    label: "أكواد الضرائب",
    icon: Tag,
    group: "المحاسبة",
    subgroup: "الضرائب",
  },
  {
    to: "/accounting/vat-report",
    label: "تقرير ضريبة القيمة المضافة",
    icon: BarChart,
    group: "المحاسبة",
    subgroup: "الضرائب",
  },
  {
    to: "/accounting/accounts",
    label: "دليل الحسابات",
    icon: BookOpen,
    group: "المحاسبة",
    subgroup: "الإعدادات",
  },
  {
    to: "/accounting/journal-entry",
    label: "قيد يومية يدوي",
    icon: FileText,
    group: "المحاسبة",
    subgroup: "الإعدادات",
  },
  {
    to: "/accounting/recurring-journals",
    label: "القيود المتكررة",
    icon: RotateCcw,
    group: "المحاسبة",
    subgroup: "الإعدادات",
  },
  {
    to: "/accounting/exchange-rates",
    label: "أسعار الصرف",
    icon: ArrowLeftRight,
    group: "المحاسبة",
    subgroup: "الإعدادات",
  },
  {
    to: "/accounting/budgets",
    label: "الموازنات",
    icon: Target,
    group: "المحاسبة",
    subgroup: "الإعدادات",
  },
  {
    to: "/accounting/budget-vs-actual",
    label: "الموازنة مقابل الفعلي",
    icon: BarChart,
    group: "المحاسبة",
    subgroup: "الإعدادات",
  },
  {
    to: "/accounting/cost-centers",
    label: "مراكز التكلفة",
    icon: Building2,
    group: "المحاسبة",
    subgroup: "الإعدادات",
  },
  {
    to: "/accounting/projects",
    label: "المشاريع",
    icon: Flag,
    group: "المحاسبة",
    subgroup: "الإعدادات",
  },
  {
    to: "/accounting/bank-reconciliation",
    label: "مطابقة البنك",
    icon: Wallet,
    group: "المحاسبة",
    subgroup: "الأصول والبنك",
  },
  {
    to: "/accounting/fixed-assets",
    label: "الأصول الثابتة",
    icon: Package,
    group: "المحاسبة",
    subgroup: "الأصول والبنك",
  },
  {
    to: "/accounting/audit-log",
    label: "سجل التدقيق",
    icon: ClipboardList,
    group: "المحاسبة",
    subgroup: "الإعدادات",
  },
  {
    to: "/accounting/period-locks",
    label: "قفل الفترات",
    icon: Lock,
    group: "المحاسبة",
    subgroup: "الإعدادات",
  },
  {
    to: "/accounting/fx-revaluation",
    label: "إعادة تقييم العملات",
    icon: RotateCcw,
    group: "المحاسبة",
    subgroup: "الإعدادات",
  },

  {
    to: "/sales_reps",
    label: "المناديب والعمولات",
    icon: Users,
    roles: ["storekeeper"],
    group: "الإعدادات",
  },
  {
    to: "/activity_log",
    label: "سجل تحركات النظام",
    icon: Activity,
    roles: ["storekeeper"],
    group: "الإعدادات",
  },
  {
    to: "/scanner_settings",
    label: "إعدادات ماسح الباركود",
    icon: Barcode,
    roles: ["storekeeper"],
    group: "الإعدادات",
  },
  {
    to: "/barcode_labels",
    label: "إعدادات ملصقات الباركود",
    icon: Tags,
    roles: ["storekeeper"],
    group: "الإعدادات",
  },
  {
    to: "/ui_theme",
    label: "التخصيص والشكل",
    icon: Palette,
    roles: ["storekeeper"],
    group: "الإعدادات",
  },
  {
    to: "/home_shortcuts",
    label: "اختصارات الصفحة الرئيسية",
    icon: Move,
    roles: ["storekeeper"],
    group: "الإعدادات",
  },
  {
    to: "/share_settings",
    label: "إعدادات المشاركة",
    icon: Share2,
    roles: ["storekeeper"],
    group: "الإعدادات",
  },
  {
    to: "/settings_establishment",
    label: "بيانات المنشأة والتسويق",
    icon: Building2,
    roles: ["storekeeper"],
    group: "الإعدادات",
  },
  {
    to: "/system_timezone",
    label: "التوقيت الزمني",
    icon: Clock,
    roles: ["storekeeper"],
    group: "الإعدادات",
  },
  {
    to: "/settings_sales",
    label: "إعدادات البيع الافتراضية",
    icon: Settings,
    roles: ["storekeeper"],
    group: "الإعدادات",
  },
  {
    to: "/settings",
    label: "الإعدادات العامة",
    icon: Settings,
    roles: ["storekeeper"],
    group: "الإعدادات",
  },

  {
    to: "/admin/inventory",
    label: "إدارة بيانات المخزون",
    icon: Warehouse,
    roles: ["admin"],
    group: "إدارة النظام",
  },

  { to: "/profile", label: "ملفي الشخصي", icon: User },
  {
    to: "/backup",
    label: "النسخ الاحتياطي",
    icon: DatabaseBackup,
    roles: ["admin"],
    group: "إدارة النظام",
  },
  { to: "/users", label: "المستخدمون", icon: Users, roles: ["admin"], group: "إدارة النظام" },
  {
    to: "/cleanup",
    label: "حذف وتنظيف البيانات",
    icon: Trash2,
    roles: ["admin"],
    group: "إدارة النظام",
  },
];
const ADMIN_ONLY = ["/users", "/backup", "/cleanup"];

export function AppShellFn(props: AppShellProps) {
  const { title, requiredRoles, children } = props;
  const { session, loading, username, roles: myRoles, canPage, can, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [wipeLocal, setWipeLocal] = useState(true);
  const [navOpen, setNavOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  useEffect(() => {
    if (!loading && !session) navigate({ to: "/login" });
  }, [loading, session, navigate]);

  useEffect(() => {
    if (searchOpen || logoutOpen) setNavOpen(false);
  }, [searchOpen, logoutOpen]);

  const prevPath = useRef(location.pathname);
  useEffect(() => {
    if (prevPath.current !== location.pathname) {
      prevPath.current = location.pathname;
      setNavOpen(false);
    }
  }, [location.pathname]);

  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setNavOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navOpen]);

  if (loading || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="size-8 animate-spin text-primary" />
      </div>
    );
  }

  const allowed =
    canPage(pageForPath(location.pathname)) &&
    (!ADMIN_ONLY.includes(location.pathname) || can("admin"));

  // Group nav items by group, then by subgroup
  const groups = NAV.reduce<Record<string, Record<string, typeof NAV>>>((acc, n) => {
    if (!canPage(pageForPath(n.to))) return acc;
    if (ADMIN_ONLY.includes(n.to) && !can("admin")) return acc;
    const g = n.group || "الأدوات";
    const sg = n.subgroup || "عام";
    if (!acc[g]) acc[g] = {};
    if (!acc[g][sg]) acc[g][sg] = [];
    acc[g][sg].push(n);
    return acc;
  }, {});
  const groupOrder = [
    "الرئيسية",
    "المخزون",
    "المشتريات",
    "المبيعات",
    "التقارير",
    "الأدوات",
    "المحاسبة",
    "الإعدادات",
    "إدارة النظام",
  ];
  const sortedGroups = groupOrder.filter((g) => groups[g]);

  const toggleSidebar = () => setSidebarCollapsed((c) => !c);

  return (
    <div dir="rtl" className="min-h-screen bg-background print:block">
      <div
        className={`no-print fixed inset-0 z-50 bg-black/55 backdrop-blur-sm transition-opacity duration-300 print:hidden ${
          navOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={() => setNavOpen(false)}
        aria-hidden
      />

      <aside
        className={`no-print fixed inset-y-0 right-0 z-50 flex flex-col bg-white text-slate-900 shadow-2xl transition-all duration-300 ease-out print:hidden ${
          navOpen ? "translate-x-0" : "translate-x-full"
        } ${sidebarCollapsed ? "w-20" : "w-80 max-w-[calc(100vw-2rem)]"}`}
        aria-hidden={!navOpen}
        inert={!navOpen}
      >
        <div className="flex h-full w-full flex-col">
          <div className="flex items-center gap-2 border-b border-slate-200 p-5 bg-white/95 backdrop-blur">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 font-display text-xl font-bold ">
                <span className="text-blue-700">مخزوني</span>
                <span className="opacity-50">ERP</span>
              </div>
              <div className="text-xs text-slate-500 font-medium">نقاط البيع وإدارة المخزون</div>
            </div>
            {!sidebarCollapsed && (
              <Button
                variant="ghost"
                size="icon"
                onClick={toggleSidebar}
                className="rounded-lg p-2 hover:bg-accent"
                aria-label="طي القائمة"
                title="طي القائمة"
              >
                <ChevronLeft className="size-5" />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setNavOpen(false)}
              className="rounded-lg p-2 hover:bg-accent"
              aria-label="إغلاق القائمة"
            >
              <X className="size-5" />
            </Button>
          </div>
          <nav
            aria-label="صفحات التطبيق"
            className="app-navigation flex-1 overflow-y-auto p-3 flex flex-col gap-1"
          >
            {sortedGroups.map((g) => (
              <div key={g} className="mb-2">
                <h3 className="text-xs font-semibold  text-slate-500 px-3 mb-2">{g}</h3>
                {Object.entries(groups[g] ?? {}).map(([sg, items]) => (
                  <div key={sg} className="mb-1">
                    {sg !== "عام" && (
                      <h4 className="text-xs font-medium text-slate-400 px-3 mb-1">{sg}</h4>
                    )}
                    {items.map((n) => (
                      <Link
                        key={n.to}
                        to={n.to}
                        activeOptions={{ exact: true }}
                        className={cn(
                          "flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-semibold whitespace-normal transition-colors",
                          sidebarCollapsed && "justify-center px-2",
                          location.pathname === n.to
                            ? "bg-blue-50 text-blue-700 shadow-control"
                            : "hover:bg-slate-100 text-slate-700",
                        )}
                        aria-current={location.pathname === n.to ? "page" : undefined}
                        title={sidebarCollapsed ? n.label : undefined}
                      >
                        <n.icon className="size-5 shrink-0" />
                        {!sidebarCollapsed && <span>{n.label}</span>}
                      </Link>
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </nav>
          <div className="p-4 border-t border-slate-200 bg-slate-50/80 backdrop-blur">
            <div className="flex-1 min-w-0">
              {!sidebarCollapsed && (
                <>
                  <div className="font-semibold text-sm truncate text-slate-900">{username}</div>
                  <div className="text-xs text-slate-500 font-medium truncate">
                    {myRoles.map((r) => ROLE_LABELS[r]).join("، ")}
                  </div>
                </>
              )}
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setLogoutOpen(true)}
              className="rounded-lg p-2 hover:bg-accent"
              aria-label="تسجيل الخروج"
            >
              <LogOut className="size-5" />
            </Button>
            {!sidebarCollapsed && (
              <Button
                variant="ghost"
                size="icon"
                onClick={toggleSidebar}
                className="rounded-lg p-2 hover:bg-accent ml-2"
                aria-label="توسيع القائمة"
                title="توسيع القائمة"
              >
                <ChevronRight className="size-5" />
              </Button>
            )}
          </div>
        </div>
      </aside>

      <div className="no-print sticky top-0 z-30 print:hidden">
        <OfflineBanner />
        <header className="flex items-center gap-3 border-b border-border bg-card px-4 py-3 backdrop-blur-md md:px-8 z-20">
          <Button
            variant="outline"
            size="icon"
            onClick={() => setNavOpen((open) => !open)}
            className="shrink-0 rounded-lg"
            aria-label="فتح القائمة"
            title="فتح القائمة"
          >
            <Menu className="size-5" />
          </Button>
          <h1 className="flex-1 truncate text-lg md:text-xl font-bold  text-foreground">
            {title || NAV.find((item) => item.to === location.pathname)?.label || "لوحة التحكم"}
          </h1>
          {canPage("inventory") && (
            <Button
              variant="outline"
              onClick={() => setSearchOpen(true)}
              aria-label="بحث سريع عن صنف"
              title="بحث سريع عن صنف"
              className="size-11 shrink-0 p-0 sm:w-auto sm:px-3"
            >
              <Search className="size-4" />
              <span className="hidden sm:inline">بحث سريع عن صنف</span>
            </Button>
          )}
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setShortcutsOpen(true)}
              className="rounded-lg hover:bg-accent"
              aria-label="اختصارات لوحة المفاتيح"
              title="اختصارات لوحة المفاتيح"
            >
              <Keyboard className="size-5" />
            </Button>
          </div>
        </header>
      </div>

      <main className="app-workspace mx-auto w-full max-w-[1600px] p-4 md:p-6 print:p-0 print:max-w-none min-h-[calc(100vh-4rem)]">
        <OfflineQueue />
        {canPage("alerts") && <LowStockWatcher />}
        {searchOpen && <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />}
        <CommandPalette />
        {shortcutsOpen && (
          <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
            <DialogContent className="max-w-2xl max-h-[80vh] overflow-auto">
              <DialogHeader>
                <DialogTitle>اختصارات لوحة المفاتيح</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 p-4">
                <div className="grid gap-2 sm:grid-cols-2">
                  {[
                    { key: "⌘K", desc: "فتح شريط الأوامر (Command Palette)" },
                    { key: "⌘/", desc: "فتح شريط الأوامر (بديل)" },
                    { key: "Esc", desc: "إغلاق النوافذ / مسح السلة (POS)" },
                    { key: "F1", desc: "اختيار عميل (POS)" },
                    { key: "F2", desc: "التركيز على بحث الصنف (POS)" },
                    { key: "F3", desc: "فتح شاشة الدفع (POS)" },
                    { key: "F4", desc: "تعليق الفاتورة (POS)" },
                    { key: "F5", desc: "ترحيل وطباعة (POS/فاتورة)" },
                    { key: "1-9", desc: "اختصارات الصفحة الرئيسية" },
                    { key: "*", desc: "مضرب الكمية + مسح باركود (POS)" },
                    { key: "Tab", desc: "التنقل بين الحقول" },
                    { key: "Enter", desc: "تأكيد / إضافة للسلة" },
                  ].map((s, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between p-2 bg-muted/50 rounded-lg"
                    >
                      <kbd className="px-2 py-1 bg-card border rounded text-sm font-mono">
                        {s.key}
                      </kbd>
                      <span className="text-sm text-muted-foreground">{s.desc}</span>
                    </div>
                  ))}
                </div>
              </div>
            </DialogContent>
          </Dialog>
        )}
        {allowed ? (
          children
        ) : (
          <div className="rounded-xl bg-card shadow-card p-12 text-center">
            <ShieldAlert className="mx-auto size-12 text-destructive mb-3" />
            <h3 className="font-semibold mb-1">ليس لديك صلاحية للوصول إلى هذه الشاشة.</h3>
            <p className="text-sm text-muted-foreground">
              يرجى التواصل مع المسؤول للحصول على صلاحية عرض هذه الصفحة.
            </p>
          </div>
        )}
      </main>

      <Dialog open={logoutOpen} onOpenChange={setLogoutOpen}>
        <DialogContent dir="rtl" className="max-w-md">
          <DialogHeader>
            <DialogTitle>تسجيل الخروج</DialogTitle>
          </DialogHeader>
          <div className="flex items-center gap-2 py-2">
            <Checkbox
              id="wipe-local-data"
              checked={wipeLocal}
              onCheckedChange={(v) => setWipeLocal(v === true)}
            />
            <label htmlFor="wipe-local-data" className="text-sm cursor-pointer">
              مسح البيانات المحلية المخزنة على هذا الجهاز
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setLogoutOpen(false)}>
              إلغاء
            </Button>
            <Button
              onClick={() => {
                setLogoutOpen(false);
                void signOut(wipeLocal);
              }}
            >
              خروج
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export const AppShell = AppShellFn;

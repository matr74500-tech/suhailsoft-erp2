import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useLocation } from "@tanstack/react-router";
import { pageForPath } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CommandPalette } from "@/components/CommandPalette";
import {
  LogOut,
  Loader2,
  ShieldAlert,
  Search,
  Menu,
  X,
  Grid,
  List,
  Maximize,
  Minimize,
  HelpCircle,
  Keyboard,
  ChevronDown,
  Building2,
} from "lucide-react";
import { APP_NAV as NAV, ADMIN_ONLY } from "@/components/app-navigation";
import { fetchBranches, getCurrentBranchId, setCurrentBranchId, type Branch } from "@/lib/branches";
import {
  SECTIONS,
  sectionForPath,
  accountingSubgroup,
  accountingSubgroupOrder,
} from "@/lib/app-sections";
import { cn } from "@/lib/utils";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useTranslation } from "@/lib/i18n";
import { GlobalSearch } from "@/components/GlobalSearch";
import { AssistantChat } from "@/components/AssistantChat";
import { LowStockWatcher } from "@/components/LowStockWatcher";
import { type Role } from "@/lib/auth";
import { useAuth } from "@/lib/use-auth";
import { ROLE_LABELS } from "@/lib/auth/auth-types";
import { OfflineBanner } from "@/components/OfflineBanner";
import { OfflineQueue } from "@/components/OfflineQueue";
import { NotificationBell } from "@/components/notification-bell";
import { NotificationDrawer } from "@/components/notification-drawer";

interface AppShellProps {
  title?: string;
  requiredRoles?: Role[];
  roles?: string[];
  children: ReactNode;
  searchContent?: (close: () => void) => ReactNode;
}

export function AppShellFn(props: AppShellProps) {
  const { title, requiredRoles, children, searchContent } = props;
  const { session, loading, username, roles: myRoles, canPage, can, signOut } = useAuth();
  const { dir, t } = useTranslation();
  const searchLabel = searchContent ? t("globalSearch") : t("search");
  const location = useLocation();
  const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [wipeLocal, setWipeLocal] = useState(true);
  const [navOpen, setNavOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchesLoading, setBranchesLoading] = useState(true);
  const [currentBranch, setCurrentBranch] = useState<Branch | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<string[]>(() => [
    sectionForPath(location.pathname),
  ]);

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
      setExpandedGroups((current) => [...new Set([...current, sectionForPath(location.pathname)])]);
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

  useEffect(() => {
    let mounted = true;
    const loadBranches = async () => {
      if (!session) return;
      try {
        setBranchesLoading(true);
        const data = await fetchBranches({ quietIfUnavailable: true });
        if (mounted) setBranches(data);
        const currentId = getCurrentBranchId();
        const found = data.find((b) => b.id === currentId);
        if (mounted && found) setCurrentBranch(found);
      } finally {
        if (mounted) setBranchesLoading(false);
      }
    };
    void loadBranches();
    return () => {
      mounted = false;
    };
  }, [session]);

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

  const currentSection = SECTIONS.find(
    (section) => section.id === sectionForPath(location.pathname),
  );
  const groups = SECTIONS.map((section) => ({
    ...section,
    items: NAV.filter(
      (item) =>
        sectionForPath(item.to) === section.id &&
        canPage(pageForPath(item.to)) &&
        (!ADMIN_ONLY.includes(item.to) || can("admin")),
    ).sort((a, b) =>
      section.id === "accounting"
        ? accountingSubgroupOrder(a.to) - accountingSubgroupOrder(b.to)
        : 0,
    ),
  })).filter((section) => section.items.length > 0);

  return (
    <div dir={dir} className="min-h-screen bg-background print:block">
      <div
        className={`no-print fixed inset-0 z-50 bg-scrim backdrop-blur-sm transition-opacity duration-300 print:hidden ${
          navOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={() => setNavOpen(false)}
        aria-hidden
      />

      <aside
        className={`no-print fixed inset-y-0 start-0 z-50 flex flex-col border-e border-sidebar-border bg-sidebar text-sidebar-foreground shadow-elevated transition-transform duration-300 ease-out print:hidden ${
          navOpen ? "translate-x-0" : "ltr:-translate-x-full rtl:translate-x-full"
        } w-80 max-w-[calc(100vw-2rem)]`}
        id="erp-navigation"
        aria-hidden={!navOpen}
        inert={!navOpen}
      >
        <div className="flex h-full w-full flex-col">
          <div className="flex items-center gap-2 border-b border-sidebar-border bg-secondary/40 px-4 py-3">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 font-display text-xl font-bold ">
                <span className="text-primary">مخزوني</span>
                <span className="opacity-50">ERP</span>
              </div>
              <div className="text-xs text-muted-foreground font-medium">
                نقاط البيع وإدارة المخزون
              </div>
            </div>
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
            {groups.map((group) => {
              const expanded = group.id === "home" || expandedGroups.includes(group.id);
              return (
                <section key={group.id} className="mb-1">
                  {group.id !== "home" && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedGroups((current) =>
                          current.includes(group.id)
                            ? current.filter((id) => id !== group.id)
                            : [...current, group.id],
                        )
                      }
                      aria-expanded={expanded}
                      className="flex w-full items-center justify-between min-h-10 rounded-lg px-3 py-2 text-start text-sm font-bold text-sidebar-foreground hover:bg-sidebar-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      <span>{group.label}</span>
                      <ChevronDown
                        className={cn("size-4 transition-transform", expanded && "rotate-180")}
                      />
                    </button>
                  )}
                  {expanded && (
                    <div className="space-y-0.5">
                      {group.items.map((item, index) => (
                        <div key={item.to}>
                          {(() => {
                            const subgroup =
                              group.id === "accounting"
                                ? accountingSubgroup(item.to)
                                : group.id === "sales"
                                  ? item.subgroup
                                  : undefined;
                            const previous = group.items[index - 1];
                            const previousGroup =
                              previous &&
                              (group.id === "accounting"
                                ? accountingSubgroup(previous.to)
                                : group.id === "sales"
                                  ? previous.subgroup
                                  : undefined);
                            return subgroup && subgroup !== previousGroup ? (
                              <h3 className="px-3 pb-1 pt-3 text-xs font-semibold text-muted-foreground">
                                {subgroup}
                              </h3>
                            ) : null;
                          })()}
                          <Link
                            key={item.to}
                            to={item.to}
                            activeOptions={{ exact: true }}
                            className={cn(
                              "flex items-center min-h-10 border-s-2 border-transparent gap-3 rounded-md px-3 py-2 text-sm font-medium whitespace-normal transition-colors",
                              location.pathname === item.to
                                ? "border-s-sidebar-primary bg-sidebar-accent text-sidebar-accent-foreground font-bold"
                                : "hover:bg-sidebar-accent text-sidebar-foreground",
                            )}
                            aria-current={location.pathname === item.to ? "page" : undefined}
                          >
                            <item.icon className="size-5 shrink-0" />
                            <span>{item.label}</span>
                          </Link>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </nav>
          <div className="flex items-center gap-2 border-t border-sidebar-border bg-secondary/40 p-3">
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-sm truncate text-sidebar-foreground">
                {username}
              </div>
              <div className="text-xs text-muted-foreground font-medium truncate">
                {myRoles.map((r) => ROLE_LABELS[r]).join("، ")}
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setLogoutOpen(true)}
              className="rounded-lg p-2 hover:bg-accent"
              aria-label={t("logout")}
            >
              <LogOut className="size-5" />
            </Button>
          </div>
        </div>
      </aside>

      <div className="no-print relative z-30 md:sticky md:top-0 print:hidden">
        <OfflineBanner />
        <header className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 border-b border-border bg-card px-3 py-2 shadow-control sm:flex sm:flex-wrap md:px-6">
          <Button
            variant="outline"
            size="icon"
            onClick={() => setNavOpen((open) => !open)}
            className="shrink-0 rounded-lg"
            aria-expanded={navOpen}
            aria-controls="erp-navigation"
            aria-label="فتح القائمة"
            title="فتح القائمة"
          >
            <Menu className="size-5" />
          </Button>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-primary">{currentSection?.label}</div>
            <h1 className="text-base font-bold leading-snug text-foreground md:text-lg">
              {title || NAV.find((item) => item.to === location.pathname)?.label || t("dashboard")}
            </h1>
          </div>
          <div className="col-span-full flex min-w-0 flex-wrap items-center gap-1.5 sm:flex-nowrap">
            {(searchContent || canPage("inventory")) && (
              <Button
                variant="secondary"
                onClick={() => setSearchOpen(true)}
                aria-label={searchLabel}
                title={searchLabel}
                className="shrink-0 px-2.5"
              >
                <Search />
                <span>{searchLabel}</span>
              </Button>
            )}
            {allowed && location.pathname === "/" && canPage(pageForPath("/assistant")) && (
              <AssistantChat key={session.user.id} launcher />
            )}
            <LanguageSwitcher />
            {!branchesLoading && branches.length > 0 && (
              <Select
                {...(currentBranch ? { value: currentBranch.id } : {})}
                onValueChange={(branchId) => {
                  setCurrentBranchId(branchId);
                  const next = branches.find((b) => b.id === branchId);
                  if (next) {
                    setCurrentBranch(next);
                    window.location.reload();
                  }
                }}
              >
                <SelectTrigger
                  className="min-w-0 flex-1 rounded-md sm:w-36 sm:flex-none lg:w-48"
                  aria-label="اختيار الفرع الحالي"
                >
                  <Building2 className="size-4 shrink-0" />
                  <SelectValue placeholder={t("branchSelector")} />
                </SelectTrigger>
                <SelectContent>
                  {branches.map((branch) => (
                    <SelectItem key={branch.id} value={branch.id}>
                      {branch.name} ({branch.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <NotificationBell />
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

      <main className="app-workspace mx-auto w-full max-w-[1600px] p-4 md:p-6 print:p-0 print:max-w-none min-h-[calc(100dvh-4rem)]">
        <OfflineQueue />
        {canPage("alerts") && <LowStockWatcher />}
        {searchOpen &&
          (searchContent ? (
            <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
              <DialogContent className="max-w-2xl" aria-describedby={undefined}>
                <DialogHeader>
                  <DialogTitle>{searchLabel}</DialogTitle>
                </DialogHeader>
                {searchContent(() => setSearchOpen(false))}
              </DialogContent>
            </Dialog>
          ) : (
            <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />
          ))}
        <CommandPalette />
        <NotificationDrawer open={notificationsOpen} onOpenChange={setNotificationsOpen} />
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
        <DialogContent dir={dir} className="max-w-md">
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

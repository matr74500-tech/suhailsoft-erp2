import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useLocation } from "@tanstack/react-router";
import type { FileRouteTypes } from "@/routeTree.gen";
import { pageForPath } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CommandPalette } from "@/components/CommandPalette";
import {
  LogOut,
  Loader2,
  ShieldAlert,
  Home,
  Search,
  Menu,
  X,
  Keyboard,
  ChevronDown,
  Building2,
  Check,
  PanelRightClose,
  PanelRightOpen,
  Monitor,
  LayoutDashboard,
  LayoutGrid,
  ShoppingCart,
  Truck,
  Boxes,
  Wallet,
  Scale,
  ChartNoAxesCombined,
  Settings,
  ArrowUpLeft,
  Clock,
  Maximize2,
  Minimize2,
  type LucideIcon,
} from "lucide-react";
import { APP_NAV as NAV, ADMIN_ONLY } from "@/components/app-navigation";
import { fetchBranches, getCurrentBranchId, setCurrentBranchId, type Branch } from "@/lib/branches";
import {
  SECTIONS,
  sectionForPath,
  sectionHubPath,
  accountingSubgroup,
  accountingSubgroupOrder,
  type SectionId,
} from "@/lib/app-sections";
import { useRecentPages } from "@/hooks/use-recent-pages";
import { cn } from "@/lib/utils";
import {
  isCapturableSearchKey,
  isEditableElement,
  hasOpenOverlayDialog,
} from "@/lib/keyboard-capture";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { ThemeDensityCustomizer } from "@/components/ThemeDensityCustomizer";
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

const SECTION_ICONS: Record<SectionId, LucideIcon> = {
  home: LayoutDashboard,
  sales: ShoppingCart,
  purchases: Truck,
  inventory: Boxes,
  finance: Wallet,
  accounting: Scale,
  reports: ChartNoAxesCombined,
  settings: Settings,
};

const SIDEBAR_STORAGE_KEY = "erp_sidebar_collapsed";
const DESKTOP_VIEWPORT_STORAGE_KEY = "erp_desktop_viewport";
const MOBILE_VIEWPORT = "width=device-width, initial-scale=1, viewport-fit=cover";
const DESKTOP_VIEWPORT = "width=1024, initial-scale=1, viewport-fit=cover";

interface AppShellProps {
  title?: string;
  requiredRoles?: Role[];
  roles?: string[];
  children: ReactNode;
  searchContent?: (close: () => void, initialQuery?: string) => ReactNode;
}

export function AppShellFn(props: AppShellProps) {
  const { title, children, searchContent } = props;
  const { session, loading, username, roles: myRoles, canPage, can, signOut } = useAuth();
  const { dir, t } = useTranslation();
  const searchLabel = searchContent ? t("globalSearch") : t("search");
  const location = useLocation();
  const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchInitialQuery, setSearchInitialQuery] = useState("");
  const pendingSearchSeedRef = useRef("");
  const searchOpenRef = useRef(searchOpen);
  searchOpenRef.current = searchOpen;

  const handleSearchOpenChange = (open: boolean) => {
    setSearchOpen(open);
    if (!open) {
      pendingSearchSeedRef.current = "";
      setSearchInitialQuery("");
    }
  };
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [wipeLocal, setWipeLocal] = useState(true);
  const [navOpen, setNavOpen] = useState(false);
  const [navQuery, setNavQuery] = useState("");
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return typeof window !== "undefined" && localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [desktopViewport, setDesktopViewport] = useState(false);
  const [isSmallScreen, setIsSmallScreen] = useState(false);
  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
    return window.matchMedia("(min-width: 1024px)").matches;
  });
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchesLoading, setBranchesLoading] = useState(true);
  const [currentBranch, setCurrentBranch] = useState<Branch | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<string[]>(() => [
    sectionForPath(location.pathname),
  ]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, sidebarCollapsed ? "1" : "0");
    } catch {
      // ignore storage errors
    }
  }, [sidebarCollapsed]);

  useEffect(() => {
    try {
      setDesktopViewport(localStorage.getItem(DESKTOP_VIEWPORT_STORAGE_KEY) === "1");
    } catch {
      setDesktopViewport(false);
    }
    setIsSmallScreen(window.screen.width > 0 && window.screen.width < 1024);
  }, []);

  useEffect(() => {
    const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (viewport) {
      viewport.content = desktopViewport ? DESKTOP_VIEWPORT : MOBILE_VIEWPORT;
    }
    try {
      localStorage.setItem(DESKTOP_VIEWPORT_STORAGE_KEY, desktopViewport ? "1" : "0");
    } catch {
      // ignore storage errors
    }
  }, [desktopViewport]);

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
      setBranchMenuOpen(false);
      setExpandedGroups((current) => [...new Set([...current, sectionForPath(location.pathname)])]);
    }
  }, [location.pathname]);

  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && navOpen) setNavOpen(false);
      const target = e.target;
      const isTyping =
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (isTyping) return;
      if (!e.altKey && !e.ctrlKey && !e.metaKey && e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((open) => !open);
        return;
      }
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const key = e.key.toLowerCase();
      if (key === "h") {
        e.preventDefault();
        void navigate({ to: "/" });
      } else if (key === "b") {
        e.preventDefault();
        setSidebarCollapsed((c) => !c);
      } else if (key === "1" && canPage("sales")) {
        e.preventDefault();
        void navigate({ to: "/sales/pos", search: { view: "pos" } });
      } else if (key === "2" && canPage("customers")) {
        e.preventDefault();
        void navigate({ to: "/customers", search: { voucher: "receipt" } });
      } else if (key === "3" && canPage("purchases")) {
        e.preventDefault();
        void navigate({ to: "/purchases" });
      } else if (key === "4" && canPage("returns")) {
        e.preventDefault();
        void navigate({ to: "/returns" });
      } else if (key === "5" && canPage("expenses")) {
        e.preventDefault();
        void navigate({ to: "/expenses" });
      } else if (key === "6" && canPage("inventory")) {
        e.preventDefault();
        void navigate({ to: "/inventory", search: { q: undefined } });
      } else if (key === "7" && canPage("dashboard")) {
        e.preventDefault();
        void navigate({ to: "/dashboard" });
      } else if (key === "8" && canPage("account_statements")) {
        e.preventDefault();
        void navigate({ to: "/account_statements" });
      }
    };
    window.addEventListener("keydown", onGlobalKey);
    return () => window.removeEventListener("keydown", onGlobalKey);
  }, [navOpen, navigate, canPage]);

  // On Home page (/), typing or scanning a barcode automatically opens and feeds Global Search.
  const canOpenGlobalSearch = Boolean(searchContent || canPage("inventory"));
  const homeAutoSearchEnabled = location.pathname === "/" && canOpenGlobalSearch;
  useEffect(() => {
    if (!homeAutoSearchEnabled) return;
    const onHomeAutoCapture = (e: KeyboardEvent) => {
      if (e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return;
      if (!searchOpenRef.current) {
        if (
          shortcutsOpen ||
          navOpen ||
          notificationsOpen ||
          logoutOpen ||
          branchMenuOpen ||
          hasOpenOverlayDialog()
        ) {
          return;
        }
        if (isEditableElement(e.target)) return;
        if (e.key === "F8") {
          e.preventDefault();
          pendingSearchSeedRef.current = "";
          setSearchInitialQuery("");
          setSearchOpen(true);
          return;
        }
        if (isCapturableSearchKey(e)) {
          e.preventDefault();
          pendingSearchSeedRef.current = e.key;
          setSearchInitialQuery(e.key);
          setSearchOpen(true);
        }
        return;
      }

      // While the search dialog is still mounting its input, buffer fast scanner bursts.
      const mountedSearchInput = document.querySelector(
        '[aria-label="ابحث في النظام"], [placeholder="اسم، كود، أو باركود…"]',
      );
      if (mountedSearchInput || isEditableElement(e.target)) return;
      if (e.key === "F8" || e.key === "Enter") {
        e.preventDefault();
        return;
      }
      if (isCapturableSearchKey(e) && pendingSearchSeedRef.current.length < 100) {
        e.preventDefault();
        pendingSearchSeedRef.current += e.key;
        setSearchInitialQuery(pendingSearchSeedRef.current);
      }
    };
    window.addEventListener("keydown", onHomeAutoCapture, true);
    return () => window.removeEventListener("keydown", onHomeAutoCapture, true);
  }, [
    homeAutoSearchEnabled,
    shortcutsOpen,
    navOpen,
    notificationsOpen,
    logoutOpen,
    branchMenuOpen,
  ]);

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

  const normalizedNavQuery = navQuery.trim().toLowerCase();

  const groups = useMemo(() => {
    return SECTIONS.map((section) => ({
      ...section,
      items: NAV.filter((item) => {
        if (sectionForPath(item.to) !== section.id) return false;
        if (!canPage(pageForPath(item.to))) return false;
        if (ADMIN_ONLY.includes(item.to) && !can("admin")) return false;
        if (normalizedNavQuery) {
          return (
            item.label.toLowerCase().includes(normalizedNavQuery) ||
            section.label.toLowerCase().includes(normalizedNavQuery)
          );
        }
        return true;
      }).sort((a, b) =>
        section.id === "accounting"
          ? accountingSubgroupOrder(a.to) - accountingSubgroupOrder(b.to)
          : 0,
      ),
    })).filter((section) => section.items.length > 0);
  }, [canPage, can, normalizedNavQuery]);

  const currentSection = SECTIONS.find(
    (section) => section.id === sectionForPath(location.pathname),
  );
  const sectionHubMatch = location.pathname.match(/^\/sections\/([^/]+)$/);
  const sectionHubId = sectionHubMatch?.[1];
  const allowed = sectionHubId
    ? groups.some((g) => g.id === sectionHubId)
    : canPage(pageForPath(location.pathname)) &&
      (!ADMIN_ONLY.includes(location.pathname) || can("admin"));

  const resolvedTitle =
    title ||
    (sectionHubId ? currentSection?.label : undefined) ||
    NAV.find((item) => item.to === location.pathname)?.label ||
    t("dashboard");

  const { pages: recentPages, removePage: removeRecentPage } = useRecentPages(
    !loading && session && allowed && location.pathname !== "/"
      ? {
          to: location.pathname,
          label: resolvedTitle,
          sectionId: currentSection?.id ?? "home",
        }
      : null,
  );

  const visibleRecentPages = useMemo(
    () =>
      recentPages.filter((entry) => {
        if (entry.to === "/") return false;
        const hub = entry.to.match(/^\/sections\/([^/]+)$/)?.[1];
        if (hub) return groups.some((g) => g.id === hub);
        return canPage(pageForPath(entry.to)) && (!ADMIN_ONLY.includes(entry.to) || can("admin"));
      }),
    [recentPages, groups, canPage, can],
  );

  const scopedSidebarGroups = useMemo(() => {
    if (normalizedNavQuery || !currentSection || currentSection.id === "home") {
      return groups;
    }
    const activeGroup = groups.find((g) => g.id === currentSection.id);
    if (!activeGroup) return groups;
    return [activeGroup, ...groups.filter((g) => g.id !== currentSection.id)];
  }, [groups, currentSection, normalizedNavQuery]);

  if (loading || !session) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Loader2 className="size-8 animate-spin text-primary" />
      </div>
    );
  }

  const pageTitle = resolvedTitle;
  const railMode = isDesktop && sidebarCollapsed;
  const sidebarInteractive = isDesktop || navOpen;
  const userInitial = (username?.trim()?.[0] || "م").toUpperCase();
  const isFocusRoute =
    location.pathname === "/sales/pos" ||
    location.pathname === "/sales/quick" ||
    location.pathname === "/sales/invoice";

  return (
    <div dir={dir} className="min-h-dvh w-full overflow-x-clip bg-background print:block lg:flex">
      {/* Mobile Drawer Backdrop */}
      <div
        className={`no-print fixed inset-0 z-50 bg-scrim backdrop-blur-xs transition-opacity duration-200 print:hidden lg:hidden ${
          navOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={() => setNavOpen(false)}
        aria-hidden
      />

      {/* Persistent Desktop ERP Sidebar / Mobile Slide-over Drawer */}
      <aside
        className={cn(
          "no-print fixed inset-y-0 start-0 z-50 flex flex-col border-e border-sidebar-border bg-sidebar text-sidebar-foreground transition-transform duration-200 ease-out print:hidden",
          "w-72 max-w-[calc(100vw-2rem)] shadow-elevated",
          navOpen ? "translate-x-0" : "max-lg:ltr:-translate-x-full max-lg:rtl:translate-x-full",
          "lg:sticky lg:top-0 lg:z-40 lg:h-dvh lg:shrink-0 lg:translate-x-0 lg:shadow-none lg:transition-[width] lg:duration-200",
          sidebarCollapsed ? "lg:w-[68px]" : "lg:w-64",
        )}
        id="erp-navigation"
        aria-hidden={!sidebarInteractive}
        inert={!sidebarInteractive}
      >
        <div className="flex h-full w-full flex-col">
          {/* Brand Header */}
          <div
            className={cn(
              "flex h-14 shrink-0 items-center gap-2 border-b border-sidebar-border px-3",
              railMode && "lg:justify-center lg:px-2",
            )}
          >
            <Link
              to="/"
              className={cn("flex min-w-0 flex-1 items-center gap-2.5", railMode && "lg:flex-none")}
              title="مخزوني ERP"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">
                م
              </span>
              {!railMode && (
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-1 font-display text-base font-bold leading-none">
                    <span className="text-foreground">مخزوني</span>
                    <span className="text-xs font-semibold text-primary">ERP</span>
                  </div>
                  <div className="mt-0.5 truncate text-[11px] font-medium text-muted-foreground">
                    إدارة ومحاسبة
                  </div>
                </div>
              )}
            </Link>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setNavOpen(false)}
              className="size-8 rounded-md lg:hidden"
              aria-label="إغلاق القائمة"
            >
              <X className="size-4" />
            </Button>
          </div>

          {/* Quick Nav Search */}
          {!railMode && (
            <div className="shrink-0 border-b border-sidebar-border/70 px-2.5 py-2">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={navQuery}
                  onChange={(e) => setNavQuery(e.target.value)}
                  placeholder="انتقال سريع لشاشة…"
                  aria-label="تصفية القائمة الجانبية"
                  className="h-8 bg-background/70 ps-8 pe-7 text-xs shadow-none"
                />
                {navQuery && (
                  <button
                    type="button"
                    onClick={() => setNavQuery("")}
                    aria-label="مسح البحث"
                    className="absolute end-1.5 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-3" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Navigation Groups — Active Module Scoped First */}
          <nav
            aria-label="صفحات التطبيق"
            className={cn(
              "app-navigation flex flex-1 flex-col gap-0.5 overflow-y-auto px-2 py-2",
              railMode && "lg:items-center lg:gap-1",
            )}
          >
            {!railMode && !normalizedNavQuery && currentSection && currentSection.id !== "home" && (
              <Link
                to={sectionHubPath(currentSection.id) as FileRouteTypes["to"]}
                className={cn(
                  "mb-1.5 flex items-center justify-between rounded-lg border px-2.5 py-2 text-xs font-bold transition-colors",
                  sectionHubId === currentSection.id
                    ? "border-primary/45 bg-primary/10 text-primary"
                    : "border-border bg-background/70 text-foreground hover:border-primary/40 hover:bg-primary/5 hover:text-primary",
                )}
              >
                <span className="truncate">بوابة {currentSection.label}</span>
                <ArrowUpLeft className="size-3.5 shrink-0" aria-hidden="true" />
              </Link>
            )}

            {scopedSidebarGroups.length === 0 ? (
              <div className="px-2 py-6 text-center text-xs text-muted-foreground">
                لا توجد شاشات مطابقة
              </div>
            ) : (
              scopedSidebarGroups.map((group, groupIndex) => {
                const GroupIcon = SECTION_ICONS[group.id];
                const isHome = group.id === "home";
                const isActiveSection = currentSection?.id === group.id;
                const expanded =
                  isHome || Boolean(normalizedNavQuery) || expandedGroups.includes(group.id);
                const hasActiveChild = group.items.some((i) => i.to === location.pathname);
                const showOtherDivider =
                  !railMode &&
                  !normalizedNavQuery &&
                  currentSection &&
                  currentSection.id !== "home" &&
                  groupIndex === 1;

                if (railMode) {
                  const firstTarget = group.items[0]?.to ?? "/";
                  return (
                    <Link
                      key={group.id}
                      to={firstTarget as FileRouteTypes["to"]}
                      title={group.label}
                      aria-label={group.label}
                      onClick={() => {
                        setSidebarCollapsed(false);
                        setExpandedGroups((cur) => [...new Set([...cur, group.id])]);
                      }}
                      className={cn(
                        "flex size-10 items-center justify-center rounded-lg transition-colors",
                        hasActiveChild || isActiveSection
                          ? "bg-primary/12 text-primary"
                          : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground",
                      )}
                    >
                      <GroupIcon className="size-4.5" />
                    </Link>
                  );
                }

                return (
                  <section key={group.id} className="mb-0.5">
                    {showOtherDivider && (
                      <div className="mx-1.5 my-2 flex items-center gap-2 text-[11px] font-semibold text-muted-foreground">
                        <span className="h-px flex-1 bg-sidebar-border" />
                        <span>أقسام أخرى</span>
                        <span className="h-px flex-1 bg-sidebar-border" />
                      </div>
                    )}
                    {!isHome && (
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
                        className={cn(
                          "flex min-h-9 w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-start text-[13px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-primary",
                          hasActiveChild || isActiveSection
                            ? "text-primary hover:bg-sidebar-accent"
                            : "text-sidebar-foreground hover:bg-sidebar-accent",
                        )}
                      >
                        <GroupIcon
                          className={cn(
                            "size-4 shrink-0",
                            hasActiveChild || isActiveSection
                              ? "text-primary"
                              : "text-muted-foreground",
                          )}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1 truncate">{group.label}</span>
                        <ChevronDown
                          className={cn(
                            "size-3.5 shrink-0 text-muted-foreground transition-transform duration-150",
                            expanded && "rotate-180",
                          )}
                          aria-hidden="true"
                        />
                      </button>
                    )}
                    {expanded && (
                      <div
                        className={cn(
                          "space-y-0.5",
                          !isHome && "ms-3 mt-0.5 border-s border-sidebar-border/80 ps-2",
                        )}
                      >
                        {group.items.map((item, index) => {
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
                          const active = location.pathname === item.to;
                          return (
                            <div key={item.to}>
                              {subgroup && subgroup !== previousGroup && !normalizedNavQuery ? (
                                <h3 className="px-2.5 pb-0.5 pt-2 text-[11px] font-semibold text-muted-foreground">
                                  {subgroup}
                                </h3>
                              ) : null}
                              <Link
                                to={item.to as FileRouteTypes["to"]}
                                activeOptions={{ exact: true }}
                                className={cn(
                                  "flex min-h-8 items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] transition-colors",
                                  active
                                    ? "bg-primary/10 font-bold text-primary"
                                    : "font-medium text-sidebar-foreground/90 hover:bg-sidebar-accent hover:text-foreground",
                                )}
                                aria-current={active ? "page" : undefined}
                              >
                                <item.icon
                                  className={cn(
                                    "size-4 shrink-0",
                                    active ? "text-primary" : "text-muted-foreground",
                                  )}
                                  aria-hidden="true"
                                />
                                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                              </Link>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                );
              })
            )}
          </nav>

          {isSmallScreen && (
            <button
              type="button"
              onClick={() => setDesktopViewport((current) => !current)}
              aria-label={desktopViewport ? "العودة إلى عرض الهاتف" : "عرض نسخة الكمبيوتر"}
              aria-pressed={desktopViewport}
              title={desktopViewport ? "العودة إلى عرض الهاتف" : "عرض نسخة الكمبيوتر"}
              className={cn(
                "mx-2 mb-2 flex min-h-9 shrink-0 items-center gap-2 rounded-md border border-sidebar-border px-2.5 text-xs font-semibold text-sidebar-foreground transition-colors hover:bg-sidebar-accent",
                railMode && "lg:size-10 lg:justify-center lg:px-0",
              )}
            >
              <Monitor className="size-4 shrink-0" aria-hidden="true" />
              {!railMode && (
                <span>{desktopViewport ? "العودة إلى عرض الهاتف" : "عرض نسخة الكمبيوتر"}</span>
              )}
            </button>
          )}

          {/* Compact Account Footer */}
          <div
            className={cn(
              "flex shrink-0 items-center gap-2 border-t border-sidebar-border bg-muted/30 px-3 py-2.5",
              railMode && "lg:flex-col lg:gap-1.5 lg:px-1.5",
            )}
          >
            <span
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold text-secondary-foreground"
              aria-hidden="true"
            >
              {userInitial}
            </span>
            {!railMode && (
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-bold text-sidebar-foreground">{username}</div>
                <div className="truncate text-[11px] text-muted-foreground">
                  {myRoles.map((r) => ROLE_LABELS[r]).join("، ")}
                </div>
              </div>
            )}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setLogoutOpen(true)}
              className="size-8 shrink-0 rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              aria-label={t("logout")}
              title={t("logout")}
            >
              <LogOut className="size-4" />
            </Button>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="no-print sticky top-0 z-30 print:hidden">
          <OfflineBanner />
          <header className="flex h-12 items-center justify-between gap-1.5 border-b border-border/80 bg-card/90 px-2 backdrop-blur-md sm:gap-2 md:px-4">
            {/* Start Zone: Drawer/Collapse + Minimal Title/Breadcrumb */}
            <div className="flex min-w-0 flex-1 items-center gap-1 sm:gap-1.5">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setNavOpen((open) => !open)}
                className="size-9 shrink-0 rounded-lg text-foreground hover:bg-muted lg:hidden"
                aria-expanded={navOpen}
                aria-controls="erp-navigation"
                aria-label="فتح القائمة"
                title="فتح القائمة"
              >
                <Menu className="size-5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setSidebarCollapsed((c) => !c)}
                className="hidden size-9 shrink-0 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground lg:inline-flex"
                aria-label={sidebarCollapsed ? "توسيع القائمة الجانبية" : "طي القائمة الجانبية"}
                title={
                  sidebarCollapsed
                    ? "توسيع القائمة الجانبية (Alt+B)"
                    : "وضع التركيز / طي القائمة (Alt+B)"
                }
              >
                {sidebarCollapsed ? (
                  <PanelRightOpen className="size-[18px]" />
                ) : (
                  <PanelRightClose className="size-[18px]" />
                )}
              </Button>

              <Button
                asChild
                variant="ghost"
                size="icon"
                className={cn(
                  "hidden size-9 shrink-0 rounded-lg transition-colors sm:inline-flex",
                  location.pathname === "/"
                    ? "bg-secondary text-primary hover:bg-secondary/80"
                    : "text-foreground/80 hover:bg-muted hover:text-primary",
                )}
              >
                <Link
                  to="/"
                  aria-label="الرجوع إلى الصفحة الرئيسية"
                  title="الرجوع إلى الصفحة الرئيسية (Alt+H)"
                  aria-current={location.pathname === "/" ? "page" : undefined}
                >
                  <Home className="size-[18px]" aria-hidden="true" />
                </Link>
              </Button>

              <nav aria-label="مسار التصفح" className="flex min-w-0 items-baseline gap-1.5 ps-0.5">
                {location.pathname !== "/" && (
                  <>
                    <Link
                      to="/"
                      className="hidden whitespace-nowrap text-xs font-medium text-muted-foreground transition-colors hover:text-primary sm:inline"
                    >
                      الرئيسية
                    </Link>
                    <span className="hidden text-xs text-muted-foreground/60 sm:inline" aria-hidden>
                      /
                    </span>
                  </>
                )}
                {currentSection &&
                  currentSection.id !== "home" &&
                  currentSection.label !== pageTitle && (
                    <>
                      <Link
                        to={sectionHubPath(currentSection.id) as FileRouteTypes["to"]}
                        className="hidden whitespace-nowrap text-xs font-medium text-muted-foreground transition-colors hover:text-primary sm:inline"
                      >
                        {currentSection.label}
                      </Link>
                      <span
                        className="hidden text-xs text-muted-foreground/60 sm:inline"
                        aria-hidden
                      >
                        /
                      </span>
                    </>
                  )}
                <h1 className="truncate text-sm font-bold tracking-tight text-foreground sm:text-[15px]">
                  {pageTitle}
                </h1>
              </nav>
            </div>

            {/* End Zone: Sleek Icon-First Search + Prominent Icon Controls */}
            <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
              {(searchContent || canPage("inventory")) && (
                <Button
                  variant="ghost"
                  onClick={() => handleSearchOpenChange(true)}
                  aria-label={searchLabel}
                  title={`${searchLabel} (⌘K)`}
                  className="size-9 shrink-0 rounded-lg border border-border/80 bg-muted/45 p-0 text-primary shadow-none transition-colors hover:border-primary/45 hover:bg-card hover:text-primary sm:w-auto sm:gap-2 sm:px-2.5 md:min-w-[140px] md:justify-between"
                >
                  <Search className="size-[18px] shrink-0" aria-hidden="true" />
                  <kbd className="hidden shrink-0 rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground sm:inline">
                    ⌘K
                  </kbd>
                </Button>
              )}

              {canPage("cash") && (
                <Button
                  asChild
                  variant={location.pathname === "/cash" ? "secondary" : "ghost"}
                  size="sm"
                  className="h-9 shrink-0 gap-1.5 rounded-lg border border-border/70 bg-muted/35 px-2 text-xs font-semibold text-foreground/90 transition-colors hover:border-primary/40 hover:bg-card hover:text-primary"
                  title="بداية الوردية / تبديل المستلم ومطابقة الصندوق"
                >
                  <Link
                    to="/cash"
                    hash="shift-handover"
                    aria-label="بداية الوردية / تبديل المستلم ومطابقة الصندوق"
                  >
                    <Wallet className="size-4 shrink-0 text-primary" aria-hidden="true" />
                    <span className="hidden xl:inline">الوردية والصندوق</span>
                  </Link>
                </Button>
              )}

              {allowed && location.pathname === "/" && canPage(pageForPath("/assistant")) && (
                <AssistantChat key={session.user.id} launcher />
              )}

              {!branchesLoading && branches.length > 0 && (
                <Popover open={branchMenuOpen} onOpenChange={setBranchMenuOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-9 shrink-0 rounded-lg text-foreground/80 transition-colors hover:bg-muted hover:text-primary"
                      aria-label="اختيار الفرع الحالي"
                      title={currentBranch ? `الفرع: ${currentBranch.name}` : t("branchSelector")}
                    >
                      <Building2 className="size-[18px]" aria-hidden="true" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" sideOffset={6} className="w-60 p-1.5" dir={dir}>
                    <div className="px-2.5 py-1.5 text-[11px] font-bold text-muted-foreground">
                      {t("branchSelector")}
                    </div>
                    <div className="space-y-0.5">
                      {branches.map((branch) => {
                        const selected = currentBranch?.id === branch.id;
                        return (
                          <button
                            key={branch.id}
                            type="button"
                            onClick={() => {
                              setCurrentBranchId(branch.id);
                              setCurrentBranch(branch);
                              setBranchMenuOpen(false);
                              window.location.reload();
                            }}
                            className={cn(
                              "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-start text-xs transition-colors",
                              selected
                                ? "bg-secondary font-bold text-primary"
                                : "font-medium text-foreground hover:bg-muted",
                            )}
                          >
                            <span className="truncate">
                              {branch.name} ({branch.code})
                            </span>
                            {selected && <Check className="size-3.5 shrink-0 text-primary" />}
                          </button>
                        );
                      })}
                    </div>
                  </PopoverContent>
                </Popover>
              )}

              <NotificationBell onClick={() => setNotificationsOpen(true)} />
              <LanguageSwitcher />
              <ThemeDensityCustomizer />
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setShortcutsOpen(true)}
                className="hidden size-9 shrink-0 rounded-lg text-foreground/80 transition-colors hover:bg-muted hover:text-primary sm:inline-flex"
                aria-label="اختصارات لوحة المفاتيح"
                title="اختصارات لوحة المفاتيح (?)"
              >
                <Keyboard className="size-[18px]" />
              </Button>
            </div>
          </header>

          {/* Single Slim Workspace Context & Recent-Screens Strip */}
          {allowed &&
            (visibleRecentPages.length > 0 ||
              (currentSection && currentSection.id !== "home") ||
              isFocusRoute) && (
              <div className="flex min-h-9 items-center justify-between gap-2 border-b border-border bg-muted/20 px-3 py-1 md:px-5">
                <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
                  {currentSection && currentSection.id !== "home" && (
                    <Link
                      to={sectionHubPath(currentSection.id) as FileRouteTypes["to"]}
                      className={cn(
                        "inline-flex h-6.5 shrink-0 items-center gap-1 whitespace-nowrap rounded border px-2 text-[11px] font-bold transition-colors",
                        sectionHubId === currentSection.id
                          ? "border-primary/40 bg-primary/10 text-primary"
                          : "border-border bg-card text-foreground hover:border-primary/40 hover:text-primary",
                      )}
                    >
                      بوابة {currentSection.label}
                    </Link>
                  )}

                  {visibleRecentPages.length > 0 && (
                    <>
                      {currentSection && currentSection.id !== "home" && (
                        <span className="h-3.5 w-px shrink-0 bg-border" aria-hidden="true" />
                      )}
                      <span className="hidden shrink-0 items-center gap-1 text-[11px] text-muted-foreground md:inline-flex">
                        <Clock className="size-3" aria-hidden="true" />
                        الأخيرة:
                      </span>
                      <nav aria-label="الشاشات الأخيرة" className="flex items-center gap-1">
                        {visibleRecentPages.map((tab) => {
                          const isCurrent = location.pathname === tab.to;
                          return (
                            <div
                              key={tab.to}
                              className={cn(
                                "inline-flex h-6.5 shrink-0 items-center rounded border text-[11px] transition-colors",
                                isCurrent
                                  ? "border-primary/40 bg-card font-bold text-primary"
                                  : "border-transparent bg-transparent font-medium text-muted-foreground hover:border-border hover:bg-card/80 hover:text-foreground",
                              )}
                            >
                              <Link
                                to={tab.to as FileRouteTypes["to"]}
                                className="whitespace-nowrap px-2 py-0.5"
                              >
                                {tab.label}
                              </Link>
                              {!isCurrent && (
                                <button
                                  type="button"
                                  onClick={() => removeRecentPage(tab.to)}
                                  aria-label={`إزالة ${tab.label} من الشاشات الأخيرة`}
                                  className="pe-1.5 text-muted-foreground/70 hover:text-foreground"
                                >
                                  <X className="size-2.5" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </nav>
                    </>
                  )}
                </div>

                {isDesktop && (
                  <button
                    type="button"
                    onClick={() => setSidebarCollapsed((c) => !c)}
                    className="hidden shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:inline-flex"
                    title="وضع التركيز (Alt+B)"
                  >
                    {sidebarCollapsed ? (
                      <>
                        <Minimize2 className="size-3" aria-hidden="true" />
                        إظهار القائمة
                      </>
                    ) : (
                      <>
                        <Maximize2 className="size-3" aria-hidden="true" />
                        وضع التركيز
                      </>
                    )}
                  </button>
                )}
              </div>
            )}
        </div>

        <main className="app-workspace w-full flex-1 p-3 pb-[calc(4.5rem+env(safe-area-inset-bottom))] sm:p-4 sm:pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:p-5 md:pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-5 print:max-w-none print:p-0">
          <OfflineQueue />
          {canPage("alerts") && <LowStockWatcher />}
          {searchOpen &&
            (searchContent ? (
              <Dialog open={searchOpen} onOpenChange={handleSearchOpenChange}>
                <DialogContent
                  className="max-w-2xl max-h-[min(88dvh,calc(100dvh-1.5rem))] overflow-y-auto"
                  aria-describedby={undefined}
                >
                  <DialogHeader>
                    <DialogTitle>{searchLabel}</DialogTitle>
                  </DialogHeader>
                  {searchContent(() => handleSearchOpenChange(false), searchInitialQuery)}
                </DialogContent>
              </Dialog>
            ) : (
              <GlobalSearch
                open={searchOpen}
                onOpenChange={handleSearchOpenChange}
                initialQuery={searchInitialQuery}
              />
            ))}
          <CommandPalette />
          <NotificationDrawer open={notificationsOpen} onOpenChange={setNotificationsOpen} />
          {shortcutsOpen && (
            <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
              <DialogContent className="max-h-[min(88dvh,calc(100dvh-1.5rem))] max-w-2xl overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>اختصارات لوحة المفاتيح</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 p-4">
                  <div className="grid gap-2 sm:grid-cols-2">
                    {[
                      { key: "⌘K", desc: "فتح شريط الأوامر (Command Palette)" },
                      { key: "?", desc: "عرض / إخفاء دليل الاختصارات" },
                      { key: "Alt+H", desc: "الانتقال إلى الصفحة الرئيسية" },
                      { key: "Alt+B", desc: "وضع التركيز / طي القائمة الجانبية" },
                      { key: "Alt+1", desc: "نقطة البيع السريعة (POS)" },
                      { key: "Alt+2", desc: "فاتورة مبيعات مفصّلة" },
                      { key: "Alt+3", desc: "مراجعة الفواتير والسندات" },
                      { key: "Alt+4", desc: "الأصناف والمخزون" },
                      { key: "Alt+5", desc: "الصندوق والإقفال اليومي" },
                      { key: "Esc", desc: "إغلاق النوافذ / مسح السلة (POS)" },
                      { key: "F1", desc: "اختيار عميل (POS)" },
                      { key: "F2", desc: "التركيز على بحث الصنف (POS)" },
                      { key: "F3", desc: "فتح شاشة الدفع (POS)" },
                      { key: "F4", desc: "تعليق الفاتورة (POS)" },
                      { key: "F5", desc: "ترحيل وطباعة (POS/البيع السريع)" },
                      { key: "F6", desc: "تبديل شريحة السعر (المبيعات)" },
                      { key: "F9", desc: "ترحيل بدون طباعة (شاشات البيع)" },
                      { key: "*", desc: "مضرب الكمية + مسح باركود (POS)" },
                      { key: "Enter", desc: "تأكيد / إضافة للسلة" },
                    ].map((s, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between gap-2 rounded-lg bg-muted/50 p-2"
                      >
                        <kbd className="shrink-0 rounded border bg-card px-2 py-1 font-mono text-xs">
                          {s.key}
                        </kbd>
                        <span className="text-end text-xs text-muted-foreground">{s.desc}</span>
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
            <div className="rounded-xl border border-border bg-card p-12 text-center shadow-card">
              <ShieldAlert className="mx-auto mb-3 size-12 text-destructive" />
              <h3 className="mb-1 font-semibold">ليس لديك صلاحية للوصول إلى هذه الشاشة.</h3>
              <p className="text-sm text-muted-foreground">
                يرجى التواصل مع المسؤول للحصول على صلاحية عرض هذه الصفحة.
              </p>
            </div>
          )}
        </main>
      </div>

      {/* Mobile Thumb-Zone Bottom Quick Bar */}
      <nav
        aria-label="التنقل السريع للجوال"
        className="no-print fixed inset-x-0 bottom-0 z-30 flex min-h-14 items-center justify-around border-t border-border bg-card/95 px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden print:hidden"
      >
        <Link
          to="/"
          aria-current={location.pathname === "/" ? "page" : undefined}
          className={cn(
            "flex min-h-[44px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-md px-2 text-[10px] font-medium transition-colors",
            location.pathname === "/" ? "text-primary font-bold" : "text-muted-foreground",
          )}
        >
          <LayoutDashboard className="size-4.5" aria-hidden="true" />
          <span>الرئيسية</span>
        </Link>
        {canPage(pageForPath("/sales/pos")) && (
          <Link
            to={"/sales/pos" as FileRouteTypes["to"]}
            aria-current={location.pathname === "/sales/pos" ? "page" : undefined}
            className={cn(
              "flex min-h-[44px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-md px-2 text-[10px] font-medium transition-colors",
              location.pathname === "/sales/pos"
                ? "text-primary font-bold"
                : "text-muted-foreground",
            )}
          >
            <ShoppingCart className="size-4.5" aria-hidden="true" />
            <span>نقطة البيع</span>
          </Link>
        )}
        {canPage(pageForPath("/inventory")) && (
          <Link
            to={"/inventory" as FileRouteTypes["to"]}
            aria-current={location.pathname === "/inventory" ? "page" : undefined}
            className={cn(
              "flex min-h-[44px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-md px-2 text-[10px] font-medium transition-colors",
              location.pathname === "/inventory"
                ? "text-primary font-bold"
                : "text-muted-foreground",
            )}
          >
            <Boxes className="size-4.5" aria-hidden="true" />
            <span>المخزون</span>
          </Link>
        )}
        {canPage(pageForPath("/documents_review")) && (
          <Link
            to="/documents_review"
            aria-current={location.pathname === "/documents_review" ? "page" : undefined}
            className={cn(
              "flex min-h-[44px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-md px-2 text-[10px] font-medium transition-colors",
              location.pathname === "/documents_review"
                ? "text-primary font-bold"
                : "text-muted-foreground",
            )}
          >
            <Wallet className="size-4.5" aria-hidden="true" />
            <span>المستندات</span>
          </Link>
        )}
        <button
          type="button"
          onClick={() => setNavOpen(true)}
          aria-label="تبديل قائمة الأقسام"
          className="flex min-h-[44px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-md px-2 text-[10px] font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <LayoutGrid className="size-4.5" aria-hidden="true" />
          <span>الأقسام</span>
        </button>
      </nav>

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
            <label htmlFor="wipe-local-data" className="cursor-pointer text-sm">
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

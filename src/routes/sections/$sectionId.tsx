import { useMemo, useState } from "react";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import type { FileRouteTypes } from "@/routeTree.gen";
import {
  ArrowUpLeft,
  Boxes,
  ChartNoAxesCombined,
  LayoutDashboard,
  Scale,
  Search,
  Settings,
  ShoppingCart,
  Truck,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ADMIN_ONLY, APP_NAV } from "@/components/app-navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  SECTIONS,
  SECTION_DETAILS,
  accountingSubgroup,
  accountingSubgroupOrder,
  isModuleSectionId,
  sectionForPath,
  type ModuleSectionId,
} from "@/lib/app-sections";
import { pageForPath } from "@/lib/permissions";
import { useAuth } from "@/lib/use-auth";
import { useInventory } from "@/hooks/use-inventory";
import { cn } from "@/lib/utils";

const SECTION_ICONS: Record<ModuleSectionId, LucideIcon> = {
  sales: ShoppingCart,
  purchases: Truck,
  inventory: Boxes,
  finance: Wallet,
  accounting: Scale,
  reports: ChartNoAxesCombined,
  settings: Settings,
};

const SUBGROUP_FALLBACK: Record<ModuleSectionId, string> = {
  sales: "العمليات والشاشات",
  purchases: "عمليات الشراء والتوريد",
  inventory: "عمليات المخزون والمستودع",
  finance: "عمليات الصندوق والحسابات",
  accounting: "شاشات المحاسبة",
  reports: "التقارير والمتابعة",
  settings: "الإعدادات وإدارة النظام",
};

export const Route = createFileRoute("/sections/$sectionId")({
  beforeLoad: ({ params }) => {
    if (!isModuleSectionId(params.sectionId)) {
      throw notFound();
    }
  },
  head: ({ params }) => {
    const label =
      SECTIONS.find((section) => section.id === params.sectionId)?.label ?? "بوابة القسم";
    const desc = isModuleSectionId(params.sectionId)
      ? SECTION_DETAILS[params.sectionId].description
      : "تصفح شاشات وعمليات القسم.";
    return {
      meta: [
        { title: `${label} | نظام المخزون الذكي` },
        { name: "description", content: desc },
        { property: "og:title", content: `${label} | نظام المخزون الذكي` },
        { property: "og:description", content: desc },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
      ],
    };
  },
  component: SectionHubPage,
});

function SectionHubPage() {
  const { sectionId } = Route.useParams();
  const { canPage, can } = useAuth();
  const { products, warehouses, reorders, qty } = useInventory();
  const [query, setQuery] = useState("");

  const moduleId: ModuleSectionId = isModuleSectionId(sectionId) ? sectionId : "sales";
  const section = SECTIONS.find((s) => s.id === moduleId)!;
  const meta = SECTION_DETAILS[moduleId];
  const SectionIcon = SECTION_ICONS[moduleId];

  const items = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return APP_NAV.filter((item) => {
      if (sectionForPath(item.to) !== moduleId) return false;
      if (!canPage(pageForPath(item.to))) return false;
      if (ADMIN_ONLY.includes(item.to) && !can("admin")) return false;
      if (normalized && !item.label.toLowerCase().includes(normalized)) return false;
      return true;
    }).sort((a, b) =>
      moduleId === "accounting" ? accountingSubgroupOrder(a.to) - accountingSubgroupOrder(b.to) : 0,
    );
  }, [moduleId, canPage, can, query]);

  const grouped = useMemo(() => {
    const map = new Map<string, typeof items>();
    for (const item of items) {
      const groupName =
        moduleId === "accounting"
          ? accountingSubgroup(item.to)
          : (item.subgroup ?? item.group ?? SUBGROUP_FALLBACK[moduleId]);
      const bucket = map.get(groupName);
      if (bucket) bucket.push(item);
      else map.set(groupName, [item]);
    }
    return [...map.entries()];
  }, [items, moduleId]);

  const primaryItem = items.find((item) => item.to === meta.primaryPath) ?? items[0];

  const lowCount = useMemo(
    () =>
      products.filter((p) => Number(p.reorder_level) > 0 && qty(p.id) <= Number(p.reorder_level))
        .length,
    [products, qty],
  );
  const pendingReorders = useMemo(
    () => reorders.filter((r) => r.status === "pending").length,
    [reorders],
  );

  return (
    <AppShell title={section.label}>
      <div className="space-y-5" dir="rtl">
        {/* Section Hub Hero Header */}
        <header className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 shadow-card sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex min-w-0 items-center gap-3.5">
            <span
              className={cn(
                "flex size-14 shrink-0 items-center justify-center rounded-2xl border border-current/15",
                meta.tone,
              )}
              aria-hidden="true"
            >
              <SectionIcon className="size-7" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                  {section.label}
                </h1>
                <span className="text-xs text-muted-foreground" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                  {items.length} شاشة
                </span>
              </div>
              <p className="mt-0.5 text-sm text-muted-foreground">{meta.description}</p>
              {moduleId === "inventory" && (
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span>
                    الأصناف:{" "}
                    <strong className="text-foreground tabular-nums">{products.length}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    المستودعات:{" "}
                    <strong className="text-foreground tabular-nums">{warehouses.length}</strong>
                  </span>
                  {lowCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-warning-foreground dark:text-warning tabular-nums">
                        حد الطلب: {lowCount}
                      </span>
                    </>
                  )}
                </div>
              )}
              {moduleId === "purchases" && pendingReorders > 0 && (
                <div className="mt-1.5 text-xs font-semibold text-info tabular-nums">
                  طلبات توريد معلّقة: {pendingReorders}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 sm:shrink-0">
            {primaryItem && (
              <Button
                asChild
                size="lg"
                className="h-11 rounded-xl px-5 text-sm font-bold shadow-sm transition-transform active:scale-[0.98]"
              >
                <Link to={primaryItem.to as FileRouteTypes["to"]}>
                  <primaryItem.icon className="size-4" aria-hidden="true" />
                  {meta.primaryLabel}
                </Link>
              </Button>
            )}
            <Button
              asChild
              variant="outline"
              size="lg"
              className="h-11 rounded-xl px-4 text-sm font-bold shadow-none"
            >
              <Link to="/">
                <LayoutDashboard className="size-4" aria-hidden="true" />
                الرئيسية
              </Link>
            </Button>
          </div>
        </header>

        {/* Fast Search Filter Bar for Section Screens */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full max-w-sm">
            <Search
              className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`ابحث داخل ${section.label}…`}
              aria-label={`بحث في شاشات ${section.label}`}
              className="h-11 rounded-xl bg-card ps-10 pe-9 text-sm shadow-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="مسح البحث"
                className="absolute end-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
        </div>

        {/* Grouped Sub-Modules Grid */}
        {grouped.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-card p-10 text-center">
            <p className="text-sm font-medium text-muted-foreground">
              لا توجد شاشات مطابقة لبحثك في هذا القسم.
            </p>
            {query && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setQuery("")}
                className="h-10 rounded-xl px-4 text-sm font-bold"
              >
                عرض كل الشاشات
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {grouped.map(([groupTitle, groupItems]) => (
              <section key={groupTitle} className="space-y-3">
                <div className="flex items-center gap-2 border-b border-border/80 pb-2">
                  <h2 className="font-display text-sm font-bold text-foreground">{groupTitle}</h2>
                  <span className="text-xs text-muted-foreground" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-xs font-medium text-muted-foreground tabular-nums">
                    {groupItems.length}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                  {groupItems.map((item) => {
                    const ItemIcon = item.icon;
                    return (
                      <Link
                        key={item.to}
                        to={item.to as FileRouteTypes["to"]}
                        className={cn(
                          "group flex min-h-[96px] flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 transition-[transform,border-color,background-color] duration-150 ease-out hover:-translate-y-0.5 hover:bg-secondary/35 active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                          meta.borderTone,
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span
                            className={cn(
                              "flex size-11 shrink-0 items-center justify-center rounded-xl border border-current/15 transition-transform duration-150 group-hover:scale-105",
                              meta.tone,
                            )}
                            aria-hidden="true"
                          >
                            <ItemIcon className="size-5" />
                          </span>
                          <ArrowUpLeft
                            className="size-4 shrink-0 text-muted-foreground/45 transition-[transform,color] duration-150 group-hover:-translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                            aria-hidden="true"
                          />
                        </div>
                        <div className="line-clamp-2 text-sm font-bold leading-snug text-foreground group-hover:text-primary">
                          {item.label}
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}

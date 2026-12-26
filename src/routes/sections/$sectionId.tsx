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
      <div className="space-y-4" dir="rtl">
        {/* Section Hub Hero Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-xs">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className={cn(
                "flex size-11 shrink-0 items-center justify-center rounded-xl",
                meta.tone,
              )}
              aria-hidden="true"
            >
              <SectionIcon className="size-5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-foreground sm:text-xl">
                  {section.label}
                </h1>
                <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground tabular-nums">
                  {items.length} شاشة
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">{meta.description}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {moduleId === "inventory" && (
              <div className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex">
                <span className="rounded-md border border-border bg-background px-2.5 py-1 font-medium">
                  الأصناف:{" "}
                  <strong className="text-foreground tabular-nums">{products.length}</strong>
                </span>
                <span className="rounded-md border border-border bg-background px-2.5 py-1 font-medium">
                  المستودعات:{" "}
                  <strong className="text-foreground tabular-nums">{warehouses.length}</strong>
                </span>
                {lowCount > 0 && (
                  <span className="rounded-md border border-warning/40 bg-warning-soft px-2.5 py-1 font-semibold text-warning-foreground tabular-nums">
                    حد الطلب: {lowCount}
                  </span>
                )}
              </div>
            )}
            {moduleId === "purchases" && pendingReorders > 0 && (
              <span className="rounded-md border border-info/35 bg-info-soft px-2.5 py-1 text-xs font-semibold text-info tabular-nums">
                طلبات توريد معلّقة: {pendingReorders}
              </span>
            )}
            {primaryItem && (
              <Button
                asChild
                size="sm"
                className="h-8 rounded-md px-3 text-xs font-bold shadow-none"
              >
                <Link to={primaryItem.to as FileRouteTypes["to"]}>
                  <primaryItem.icon className="me-1.5 size-3.5" aria-hidden="true" />
                  {meta.primaryLabel}
                </Link>
              </Button>
            )}
            <Button asChild variant="outline" size="sm" className="h-8 rounded-md px-2.5 text-xs">
              <Link to="/">
                <LayoutDashboard className="me-1.5 size-3.5" aria-hidden="true" />
                الرئيسية
              </Link>
            </Button>
          </div>
        </header>

        {/* Fast Search Filter Bar for Section Screens */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative w-full max-w-xs">
            <Search
              className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`ابحث داخل ${section.label}…`}
              aria-label={`بحث في شاشات ${section.label}`}
              className="h-8 bg-card ps-8 pe-7 text-xs shadow-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="مسح البحث"
                className="absolute end-1.5 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3" />
              </button>
            )}
          </div>
        </div>

        {/* Grouped Sub-Modules Grid (Zero Dropdowns) */}
        {grouped.length === 0 ? (
          <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            لا توجد شاشات مطابقة لبحثك في هذا القسم.
          </div>
        ) : (
          <div className="space-y-4">
            {grouped.map(([groupTitle, groupItems]) => (
              <section key={groupTitle} className="space-y-2">
                <div className="flex items-center justify-between border-b border-border/70 pb-1.5">
                  <h2 className="text-xs font-bold text-foreground">{groupTitle}</h2>
                  <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                    {groupItems.length}
                  </span>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {groupItems.map((item) => {
                    const ItemIcon = item.icon;
                    return (
                      <Link
                        key={item.to}
                        to={item.to as FileRouteTypes["to"]}
                        className={cn(
                          "group flex items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-3 transition-all duration-100 hover:bg-secondary/35 focus-visible:outline-2 focus-visible:outline-primary",
                          meta.borderTone,
                        )}
                      >
                        <span
                          className={cn(
                            "flex size-9 shrink-0 items-center justify-center rounded-lg",
                            meta.tone,
                          )}
                          aria-hidden="true"
                        >
                          <ItemIcon className="size-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-bold text-foreground group-hover:text-primary">
                            {item.label}
                          </div>
                        </div>
                        <ArrowUpLeft
                          className="size-4 shrink-0 text-muted-foreground/50 transition-transform duration-100 group-hover:-translate-x-0.5 group-hover:text-primary"
                          aria-hidden="true"
                        />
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

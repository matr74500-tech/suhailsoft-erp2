import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpLeft,
  FileText,
  LayoutGrid,
  Package,
  Receipt,
  Search,
  Truck,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { searchRecordSource } from "@/lib/dashboard-record-search";
import {
  SEARCH_CATEGORIES,
  pageSearchResults,
  parseDashboardQuery,
  productSearchResults,
  rankSearchResults,
  type RecordSource,
  type SearchCategory,
  type SearchResult,
} from "@/lib/dashboard-search";
import type { DashboardShortcut } from "@/lib/dashboard-shortcuts";
import type { Product } from "@/lib/inventory-utils";

const icons = {
  invoices: FileText,
  vouchers: Receipt,
  customers: Users,
  products: Package,
  suppliers: Truck,
  pages: LayoutGrid,
};

function destination(result: SearchResult, documentsAllowed: boolean) {
  switch (result.kind) {
    case "page":
      return { to: result.shortcut.to, search: result.shortcut.search ?? {} };
    case "product":
      return { to: "/inventory" as const, search: { q: result.lookup } };
    case "sale":
      return documentsAllowed
        ? { to: "/documents_review" as const, search: { tab: "sales", documentId: result.id } }
        : { to: "/sales" as const, search: { view: "invoice" as const, invoiceId: result.id } };
    case "purchase":
      return {
        to: "/purchases" as const,
        search: { invoiceId: result.id },
        hash: "purchase-history",
      };
    case "voucher":
      return documentsAllowed
        ? {
            to: "/documents_review" as const,
            search: { tab: result.voucherTab, documentId: result.id },
          }
        : { to: "/customers" as const, search: { voucherId: result.id } };
    case "customer":
      return { to: "/customers" as const, search: { customerId: result.id } };
    case "supplier":
      return {
        to: "/suppliers" as const,
        search: { supplierId: result.id },
        hash: "supplier-directory",
      };
  }
}

type Props = {
  shortcuts: DashboardShortcut[];
  products: Product[];
  inventoryLoading: boolean;
  userId?: string | undefined;
  canPage: (page: string) => boolean;
  canField: (field: string) => boolean;
};

type Snapshot = { key: string; results: SearchResult[]; failed: boolean };
type Filter = SearchCategory | "all";

export function DashboardSearch({
  shortcuts,
  products,
  inventoryLoading,
  userId,
  canPage,
  canField,
}: Props) {
  const [rawQuery, setRawQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const section = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const options = {
    sales: canPage("sales"),
    purchases: canPage("purchases") && ["cost", "quantity", "supplier"].every(canField),
    vouchers: canPage("customers") || (canPage("cash") && canPage("documents_review")),
    customers: canPage("customers"),
    products: canPage("inventory"),
    suppliers: canPage("suppliers"),
  };
  const documentsAllowed = canPage("documents_review");
  const allowed: Record<SearchCategory, boolean> = {
    invoices: options.sales || options.purchases,
    vouchers: options.vouchers,
    customers: options.customers,
    products: options.products,
    suppliers: options.suppliers,
    pages: true,
  };
  const { query, category, mode } = parseDashboardQuery(rawQuery, filter);
  const show = (kind: SearchCategory) => allowed[kind] && (category === "all" || category === kind);

  const sources: RecordSource[] = [];
  if (show("invoices") && options.sales && mode !== "purchases") sources.push("sales");
  if (show("invoices") && options.purchases && mode !== "sales") sources.push("purchases");
  if (show("vouchers")) sources.push("vouchers");
  if (show("customers")) sources.push("customers");
  if (show("suppliers")) sources.push("suppliers");
  const sourceKey = sources.join(",");
  const canSearchRecords = query.length >= 2 || /^[0-9]$/.test(query);
  const fetchKey =
    userId && canSearchRecords && sourceKey ? JSON.stringify([userId, query, sourceKey, mode]) : "";
  const activeSnapshot = snapshot?.key === fetchKey ? snapshot : undefined;
  const localPages = useMemo(() => pageSearchResults(shortcuts), [shortcuts]);
  const localProducts = useMemo(() => productSearchResults(products), [products]);

  useEffect(() => {
    if (!fetchKey) return;
    const abort = new AbortController();
    const timer = setTimeout(() => {
      const activeSources = sourceKey.split(",") as RecordSource[];
      void Promise.allSettled(
        activeSources.map((source) =>
          mode === "receipt" || mode === "payment"
            ? searchRecordSource(source, query, abort.signal, mode)
            : searchRecordSource(source, query, abort.signal),
        ),
      ).then((responses) => {
        if (abort.signal.aborted) return;
        setSnapshot({
          key: fetchKey,
          failed: responses.some((response) => response.status === "rejected"),
          results: responses.flatMap((response) =>
            response.status === "fulfilled" ? response.value : [],
          ),
        });
      });
    }, 275);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [fetchKey, mode, query, sourceKey]);

  const productVisible = show("products");
  const pagesVisible = show("pages");
  const results = useMemo(
    () =>
      rankSearchResults(
        [
          ...(productVisible ? localProducts : []),
          ...(pagesVisible ? localPages : []),
          ...(activeSnapshot?.results ?? []),
        ],
        query,
      ),
    [activeSnapshot, localPages, localProducts, pagesVisible, productVisible, query],
  );
  const searching = Boolean(fetchKey && !activeSnapshot) || (productVisible && inventoryLoading);
  const groups = SEARCH_CATEGORIES.flatMap(([key, label]) => {
    const matches = results.filter((result) => result.category === key);
    return matches.length ? [{ key, label, matches }] : [];
  }).sort((a, b) => results.indexOf(a.matches[0]!) - results.indexOf(b.matches[0]!));

  function submit(event: FormEvent) {
    event.preventDefault();
    section.current?.querySelector<HTMLAnchorElement>("[data-search-result]")?.click();
  }

  return (
    <section
      ref={section}
      aria-label="البحث الشامل"
      className="space-y-4 rounded-xl border bg-card p-4 sm:p-5"
    >
      <div className="space-y-1">
        <h2 className="text-lg font-bold">البحث الشامل</h2>
        <p className="text-sm text-muted-foreground">
          ابحث باسم، رقم مستند، رمز صنف، باركود أو اسم صفحة.
        </p>
      </div>
      <form onSubmit={submit} role="search" className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          ref={input}
          aria-label="ابحث في النظام"
          autoComplete="off"
          maxLength={100}
          placeholder="مثال: فاتورة ١٢٥، اسم عميل، أو نقطة البيع"
          className="h-12 ps-10 pe-12"
          value={rawQuery}
          onChange={(event) => setRawQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter" && event.repeat) event.preventDefault();
            if (event.key === "ArrowDown") {
              const first =
                section.current?.querySelector<HTMLAnchorElement>("[data-search-result]");
              if (first) {
                event.preventDefault();
                first.focus();
              }
            }
            if (event.key === "Escape" && rawQuery) {
              event.preventDefault();
              setRawQuery("");
            }
          }}
        />
        {rawQuery && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="مسح البحث"
            className="absolute end-1 top-1"
            onClick={() => {
              setRawQuery("");
              input.current?.focus();
            }}
          >
            <X />
          </Button>
        )}
      </form>
      <div role="group" aria-label="تصفية نتائج البحث" className="flex flex-wrap gap-2">
        {([["all", "الكل"], ...SEARCH_CATEGORIES] as const).map(([key, label]) => {
          if (key !== "all" && !allowed[key]) return null;
          const Icon = key === "all" ? Search : icons[key];
          return (
            <Button
              key={key}
              type="button"
              size="sm"
              variant={filter === key ? "default" : "outline"}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              <Icon aria-hidden="true" />
              {label}
            </Button>
          );
        })}
      </div>
      {rawQuery.trim() && (
        <div className="space-y-3 border-t pt-3" aria-busy={searching}>
          {groups.map(({ key, label, matches }) => {
            const Icon = icons[key];
            return (
              <div key={key} className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">{label}</h3>
                  {filter === "all" && matches.length > 5 && (
                    <Button size="sm" type="button" variant="link" onClick={() => setFilter(key)}>
                      المزيد من {label}
                    </Button>
                  )}
                </div>
                <ul className="divide-y rounded-md border">
                  {matches.slice(0, filter === "all" ? 5 : 20).map((result) => (
                    <li key={`${result.kind}:${result.id}`}>
                      <Link
                        {...destination(result, documentsAllowed)}
                        data-search-result=""
                        className="flex min-h-12 items-center gap-3 rounded-md px-3 py-2 text-start hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                      >
                        <Icon aria-hidden="true" className="size-4 shrink-0 text-primary" />
                        <span className="min-w-0 flex-1 break-words">
                          <span className="block font-medium">{result.title}</span>
                          {result.detail && (
                            <span className="block text-xs text-muted-foreground">
                              {result.detail}
                            </span>
                          )}
                        </span>
                        <ArrowUpLeft
                          aria-hidden="true"
                          className="size-4 shrink-0 text-muted-foreground"
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          <div role="status" className="text-sm text-muted-foreground">
            {searching
              ? "جارٍ البحث…"
              : activeSnapshot?.failed
                ? "تعذر تحميل بعض مصادر البحث. تحقق من الاتصال ثم أعد المحاولة."
                : !canSearchRecords && !results.length
                  ? "اكتب حرفين أو أكثر للبحث في السجلات."
                  : !results.length
                    ? "لا توجد نتائج مطابقة. جرّب رقمًا أو اسمًا آخر."
                    : null}
          </div>
        </div>
      )}
    </section>
  );
}

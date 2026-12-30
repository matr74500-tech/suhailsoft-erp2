import { useCallback, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Barcode, Package, RefreshCw, Search, Tag, Warehouse } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { BarcodeScanner } from "@/components/BarcodeScanner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useInventory, type Product } from "@/hooks/use-inventory";
import { useAutoFocusSearch } from "@/hooks/use-auto-focus-search";
import { useAuth } from "@/lib/use-auth";
import { findByCode } from "@/lib/inventory-utils";
import { catalogMatcher } from "@/lib/catalog-search";
import { formatMoney } from "@/lib/money";
import { playScanBeep } from "@/lib/scan-sound";
import { buildLineUnitOptions, resolvePriceForUnit } from "@/lib/sale-unit-switch";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/price-checker")({
  head: () => ({
    meta: [
      { title: "كشك التحقق من السعر | نظام المخزون الذكي" },
      {
        name: "description",
        content: "شاشة سريعة لفحص أسعار الأصناف والوحدات والأرصدة بالباركود.",
      },
      { property: "og:title", content: "كشك التحقق من السعر | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "فحص فوري للسعر والرصيد عبر قارئ الباركود أو الكاميرا.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PriceCheckerPage,
});

function PriceCheckerPage() {
  const { canField } = useAuth();
  const { products, units = [], warehouses, qty, exchangeRates } = useInventory();
  const [query, setQuery] = useState("");
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [notFoundCode, setNotFoundCode] = useState<string | null>(null);
  const [currency, setCurrency] = useState<"YER" | "USD" | "SAR">("YER");
  const inputRef = useRef<HTMLInputElement>(null);

  const canQuantity = canField("quantity");

  const rateToYer = useMemo(() => {
    if (currency === "YER") return 1;
    const found = exchangeRates.find((r) => r.currency_code === currency);
    return Number(found?.rate_to_yer) > 0 ? Number(found?.rate_to_yer) : 1;
  }, [currency, exchangeRates]);

  const formatPrice = useCallback(
    (amountYer: number) => {
      if (currency === "YER") return formatMoney(amountYer);
      const converted = amountYer / rateToYer;
      return `${converted.toFixed(2)} ${currency}`;
    },
    [currency, rateToYer],
  );

  const handleLookup = useCallback(
    (rawCode: string): boolean => {
      const code = rawCode.trim();
      if (!code) return false;
      const byCode = findByCode(products, code);
      const match =
        byCode ??
        (() => {
          const filtered = products.filter(catalogMatcher(products, code));
          return filtered.length === 1 ? filtered[0] : null;
        })();

      if (!match) {
        playScanBeep("error");
        setSelectedProduct(null);
        setNotFoundCode(code);
        toast.error(`لم يتم العثور على الصنف: ${code}`);
        setQuery("");
        requestAnimationFrame(() => inputRef.current?.focus());
        return false;
      }

      playScanBeep("ok");
      setSelectedProduct(match);
      setNotFoundCode(null);
      setQuery("");
      requestAnimationFrame(() => inputRef.current?.focus());
      return true;
    },
    [products],
  );

  useAutoFocusSearch({
    enabled: true,
    inputRef,
    value: query,
    onChange: setQuery,
    onF8Scan: (code) => {
      void handleLookup(code);
    },
  });

  const suggestions = useMemo(() => {
    const q = query.trim();
    if (!q) return [];
    return products.filter(catalogMatcher(products, q)).slice(0, 6);
  }, [products, query]);

  const unitPrices = useMemo(() => {
    if (!selectedProduct) return [];
    return buildLineUnitOptions(selectedProduct, units).map((u) => {
      const resolved = resolvePriceForUnit(selectedProduct, "price", u.name, units);
      return {
        name: u.name,
        factor: u.factor,
        priceYer: resolved.price,
      };
    });
  }, [selectedProduct, units]);

  const totalStock = selectedProduct && canQuantity ? qty(selectedProduct.id) : 0;

  return (
    <AppShell title="كشك التحقق من السعر">
      <div className="mx-auto max-w-4xl space-y-5" dir="rtl">
        {/* Scanner & Currency Header */}
        <section className="rounded-xl border border-border bg-card p-5 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Barcode className="size-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-foreground">
                  امسح الباركود لعرض السعر فوراً
                </h2>
                <p className="text-xs text-muted-foreground">
                  يعمل مع قارئ الباركود، الكاميرا، أو البحث السريع بالاسم والكود
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
              {(["YER", "SAR", "USD"] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setCurrency(code)}
                  className={cn(
                    "rounded-md px-3 py-1 text-xs font-bold transition-colors",
                    currency === code
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-primary" />
              <Input
                ref={inputRef}
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && query.trim()) {
                    e.preventDefault();
                    handleLookup(query);
                  }
                }}
                placeholder="امسح الباركود أو اكتب اسم الصنف…"
                aria-label="فحص سعر الصنف بالباركود"
                className="h-14 border-primary/40 bg-background ps-11 text-lg font-bold shadow-2xs"
              />
            </div>
            <BarcodeScanner onDetected={(code) => handleLookup(code)} />
            {(selectedProduct || notFoundCode) && (
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="h-14 gap-1.5"
                onClick={() => {
                  setSelectedProduct(null);
                  setNotFoundCode(null);
                  setQuery("");
                  inputRef.current?.focus();
                }}
              >
                <RefreshCw className="size-4" />
                مسح
              </Button>
            )}
          </div>

          {suggestions.length > 0 && (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {suggestions.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedProduct(item);
                    setNotFoundCode(null);
                    setQuery("");
                    playScanBeep("ok");
                    inputRef.current?.focus();
                  }}
                  className="flex items-center justify-between rounded-lg border border-border bg-background p-3 text-start transition-colors hover:border-primary/45 hover:bg-primary/5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-foreground">{item.name}</div>
                    <div className="text-[11px] font-mono text-muted-foreground" dir="ltr">
                      {item.barcode || item.code || "—"}
                    </div>
                  </div>
                  <span className="shrink-0 ps-2 text-sm font-bold text-primary tabular-nums">
                    {formatPrice(Number(item.price || 0))}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Big Kiosk Display */}
        {selectedProduct ? (
          <section className="overflow-hidden rounded-2xl border-2 border-primary/35 bg-card shadow-card">
            <div className="border-b border-border bg-primary/8 p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <Package className="size-4" />
                    <span>{selectedProduct.unit}</span>
                    {selectedProduct.barcode && (
                      <span className="font-mono text-muted-foreground" dir="ltr">
                        · {selectedProduct.barcode}
                      </span>
                    )}
                  </div>
                  <h1 className="text-2xl font-extrabold text-foreground sm:text-3xl">
                    {selectedProduct.name}
                  </h1>
                  {selectedProduct.code && (
                    <div className="text-xs text-muted-foreground">
                      رمز الصنف: <span className="font-mono">{selectedProduct.code}</span>
                    </div>
                  )}
                </div>

                <div className="rounded-xl bg-primary px-6 py-4 text-center text-primary-foreground">
                  <div className="text-xs font-medium opacity-85">
                    السعر ({selectedProduct.unit})
                  </div>
                  <div className="mt-1 text-3xl font-black tabular-nums sm:text-4xl" dir="ltr">
                    {formatPrice(Number(selectedProduct.price || 0))}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid gap-5 p-6 md:grid-cols-2">
              {/* All Unit Conversions */}
              <div className="space-y-2.5">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                  <Tag className="size-4 text-primary" />
                  أسعار الوحدات المتاحة
                </h3>
                <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                  {unitPrices.map((u) => (
                    <div
                      key={u.name}
                      className="flex items-center justify-between px-4 py-2.5 text-sm"
                    >
                      <span className="font-semibold text-foreground">
                        {u.name}
                        {u.factor !== 1 && (
                          <span className="ms-1.5 text-xs font-normal text-muted-foreground tabular-nums">
                            (×{u.factor})
                          </span>
                        )}
                      </span>
                      <span className="font-bold text-primary tabular-nums" dir="ltr">
                        {formatPrice(u.priceYer)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Warehouse Availability */}
              {canQuantity && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                      <Warehouse className="size-4 text-primary" />
                      التوفر في المخزون
                    </h3>
                    <span
                      className={cn(
                        "rounded-md px-2.5 py-0.5 text-xs font-bold tabular-nums",
                        totalStock > 0
                          ? "bg-success/15 text-success"
                          : "bg-destructive/15 text-destructive",
                      )}
                    >
                      {totalStock > 0
                        ? `متوفر: ${totalStock} ${selectedProduct.unit}`
                        : "غير متوفر حالياً"}
                    </span>
                  </div>
                  <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                    {warehouses.map((w) => {
                      const stockQty = qty(selectedProduct.id, w.id);
                      return (
                        <div
                          key={w.id}
                          className="flex items-center justify-between px-4 py-2.5 text-sm"
                        >
                          <span className="text-foreground">{w.name}</span>
                          <span
                            className={cn(
                              "font-bold tabular-nums",
                              stockQty > 0 ? "text-success" : "text-muted-foreground",
                            )}
                          >
                            {stockQty} {selectedProduct.unit}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </section>
        ) : notFoundCode ? (
          <section className="rounded-2xl border border-destructive/40 bg-danger-soft p-10 text-center">
            <Barcode className="mx-auto mb-3 size-12 text-destructive" />
            <h2 className="text-xl font-bold text-destructive">الصنف غير مسجّل</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              الباركود <span className="font-mono font-bold text-foreground">{notFoundCode}</span>{" "}
              غير موجود في قائمة الأصناف.
            </p>
          </section>
        ) : (
          <section className="rounded-2xl border border-dashed border-border bg-card/60 p-14 text-center">
            <Barcode className="mx-auto mb-3 size-14 text-muted-foreground/60" />
            <h2 className="text-lg font-bold text-foreground">جاهز للفحص السريع</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              مرّر أي صنف أمام قارئ الباركود أو اضغط زر الكاميرا لعرض السعر وأسعار الدرزن والشدة
              والرصيد المتاح.
            </p>
          </section>
        )}
      </div>
    </AppShell>
  );
}

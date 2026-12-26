import { matchesSearch } from "@/lib/arabic";
import { formatSystemDate, toDateOnly, useSystemTimezone } from "@/lib/dates";
import { branchScoped } from "@/lib/branch-scope";
import { useState, useEffect, useMemo } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  History,
  User,
  Calendar,
  AlertTriangle,
  Filter,
  Search,
  Eye,
  ExternalLink,
  Package,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DateRangePresets } from "@/components/DateRangePresets";
import { SavedFilterViews } from "@/components/SavedFilterViews";
import { supabase } from "@/integrations/supabase/client";
import { useInventory } from "@/hooks/use-inventory";
import { useGridPreferences, type GridPreferences } from "@/hooks/use-grid-preferences";
import { useAuth } from "@/lib/use-auth";
import { formatMoney } from "@/lib/money";
import type { Tables } from "@/integrations/supabase/types";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Separator } from "@/components/ui/separator";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

import { uniqueChannelName } from "@/lib/realtime";

const MOVEMENTS_TABS = ["movements"] as const;
const MOVEMENTS_GRID_DEFAULTS: GridPreferences<(typeof MOVEMENTS_TABS)[number]> = {
  visibleColumns: { movements: ["kind", "product", "quantity", "created_at"] },
  pageSize: 50,
  sortBy: "date_desc",
  sortDesc: true,
};
export const Route = createFileRoute("/movements")({
  head: () => ({
    meta: [
      { title: "سجل حركات الأصناف التدقيقي | نظام المخزون الذكي" },
      {
        name: "description",
        content: "سجل تفصيلي لجميع الحركات المخزنية مع تفاصيل المستخدم والوقت والسبب.",
      },

      { property: "og:title", content: "سجل حركات الأصناف التدقيقي | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "سجل تفصيلي لجميع الحركات المخزنية مع تفاصيل المستخدم والوقت والسبب.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MovementsPage,
});

const KIND_LABELS: Record<string, string> = {
  sale: "بيع",
  service_use: "استهلاك مادة لعمل",
  service_restore: "إعادة مادة من عمل",
  purchase: "شراء",
  return: "مرتجع",
  adjustment: "تعديل مخزون",
  transfer: "تحويل",
  stocktake: "جرد",
  receipt: "إيداع",
  payment: "صرف",
};

const KIND_VARIANT: Record<string, string> = {
  sale: "destructive",
  purchase: "success",
  return: "warning",
  adjustment: "secondary",
  transfer: "primary",
  stocktake: "secondary",
  receipt: "success",
  payment: "secondary",
};

function MovementsPage() {
  const { canPage, canAction, canField, session } = useAuth();
  const { products, warehouses, qty } = useInventory();
  const { prefs: gridPrefs, updatePrefs: updateGridPrefs } = useGridPreferences(
    "movements",
    session?.user?.id,
    MOVEMENTS_GRID_DEFAULTS,
    MOVEMENTS_TABS,
  );
  const sortBy = gridPrefs.sortBy;
  const [movements, setMovements] = useState<Tables<"stock_movements">[]>([]);
  const [hasError, setHasError] = useState(false);
  const [q, setQ] = useState("");
  const [kindFilter, setKindFilter] = useState("all");
  const [warehouseFilter, setWarehouseFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [inspectedMovement, setInspectedMovement] = useState<Tables<"stock_movements"> | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const zone = useSystemTimezone();

  const productNames = useMemo(() => new Map(products.map((item) => [item.id, item])), [products]);
  const warehouseNames = useMemo(
    () => new Map(warehouses.map((item) => [item.id, item.name])),
    [warehouses],
  );

  const uniqueKinds = useMemo(
    () => [...new Set(movements.map((m) => m.kind).filter(Boolean))],
    [movements],
  );

  useEffect(() => {
    let active = true;
    const loadMovements = async () => {
      const { data, error } = await branchScoped((apply) => {
        const query = supabase
          .from("stock_movements")
          .select("*")
          .order("created_at", { ascending: false })
          .order("id")
          .limit(200);
        if (warehouseFilter !== "all") query.eq("warehouse_id", warehouseFilter);
        return apply(query);
      });
      if (!active) return;
      setLoading(false);
      if (error) {
        setHasError(true);
        setMovements([]);
      } else {
        setHasError(false);
        setMovements(data ?? []);
      }
    };
    setLoading(true);
    setKindFilter("all");
    setMovements([]);
    void loadMovements();
    const channel = supabase
      .channel(uniqueChannelName("stock-movements-page"))
      .on("postgres_changes", { event: "*", schema: "public", table: "stock_movements" }, () => {
        void loadMovements();
      })
      .subscribe();
    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [warehouseFilter, retry]);

  const filtered = useMemo(() => {
    const list = movements.filter((m) => {
      const product = productNames.get(m.product_id);
      const matchesText = matchesSearch([product?.name, product?.code, m.product_id, m.note], q);
      const matchesKind = kindFilter === "all" || m.kind === kindFilter;
      const day = toDateOnly(m.created_at, zone);
      const matchesFrom = !dateFrom || (day && day >= dateFrom);
      const matchesTo = !dateTo || (day && day <= dateTo);
      return matchesText && matchesKind && matchesFrom && matchesTo;
    });
    if (sortBy === "date_asc") {
      return [...list].sort((a, b) => a.created_at.localeCompare(b.created_at));
    }
    if (sortBy === "qty_desc") {
      return [...list].sort((a, b) => Math.abs(Number(b.quantity)) - Math.abs(Number(a.quantity)));
    }
    if (sortBy === "qty_asc") {
      return [...list].sort((a, b) => Math.abs(Number(a.quantity)) - Math.abs(Number(b.quantity)));
    }
    return list;
  }, [movements, q, kindFilter, dateFrom, dateTo, zone, sortBy, productNames]);

  return (
    <AppShell title="سجل حركة الأصناف والتدقيق">
      <div className="space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight">سجل الحركات المخزنية</h1>
            <p className="text-xs text-muted-foreground">
              سجل تفصيلي لجميع الحركات المخزنية مع تفاصيل المستخدم والوقت والسبب.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 sm:flex-nowrap">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setQ("");
                setKindFilter("all");
                setWarehouseFilter("all");
                setDateFrom("");
                setDateTo("");
              }}
            >
              <Filter className="size-4 me-2" /> إعادة تعيين الفلاتر
            </Button>
          </div>
        </div>
        <Separator />

        {/* Stats */}
        <div className="grid sm:grid-cols-4 gap-3">
          <Card className="p-4 shadow-sm border">
            <CardHeader className="px-0 py-2">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                إجمالي الحركات
              </CardTitle>
            </CardHeader>
            <CardContent className="pb-0">
              <div className="text-2xl font-bold text-primary">{filtered.length}</div>
            </CardContent>
          </Card>
          <Card className="p-4 shadow-sm border">
            <CardHeader className="px-0 py-2">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                حركات إخراج
              </CardTitle>
            </CardHeader>
            <CardContent className="pb-0">
              <div className="text-2xl font-bold text-destructive">
                {filtered.filter((m) => Number(m.quantity) < 0).length}
              </div>
            </CardContent>
          </Card>
          <Card className="p-4 shadow-sm border">
            <CardHeader className="px-0 py-2">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                حركات إضافة
              </CardTitle>
            </CardHeader>
            <CardContent className="pb-0">
              <div className="text-2xl font-bold text-success">
                {filtered.filter((m) => Number(m.quantity) > 0).length}
              </div>
            </CardContent>
          </Card>
          <Card className="p-4 shadow-sm border">
            <CardHeader className="px-0 py-2">
              <CardTitle className="text-xs font-medium text-muted-foreground">آخر حركة</CardTitle>
            </CardHeader>
            <CardContent className="pb-0">
              <div className="text-sm font-semibold">
                {filtered[0] ? formatSystemDate(filtered[0].created_at, zone, "date") : "—"}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Filters */}
        <div className="space-y-3 border-b border-border pb-3 mb-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-0 flex-1 basis-56">
              <Search className="absolute start-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <Input
                className="ps-10 h-10 bg-card"
                aria-label="بحث في الحركات المخزنية"
                placeholder="ابحث باسم الصنف أو الكود أو الملاحظة…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <Select value={warehouseFilter} onValueChange={setWarehouseFilter}>
              <SelectTrigger aria-label="مستودع حركة المخزون" className="h-10 w-full sm:w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">كل المستودعات</SelectItem>
                {warehouses.map((row) => (
                  <SelectItem key={row.id} value={row.id}>
                    {row.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={kindFilter} onValueChange={setKindFilter}>
              <SelectTrigger className="h-10 min-w-[140px] sm:w-44">
                <SelectValue placeholder="كل أنواع الحركات" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">كل أنواع الحركات</SelectItem>
                {uniqueKinds.map((k) => (
                  <SelectItem key={k} value={k ?? ""}>
                    {KIND_LABELS[k ?? ""] || k}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              type="date"
              aria-label="من تاريخ"
              className="h-10 w-36 bg-card"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
            />
            <Input
              type="date"
              aria-label="إلى تاريخ"
              className="h-10 w-36 bg-card"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
            />
            <Select
              value={sortBy}
              onValueChange={(value) => updateGridPrefs((prev) => ({ ...prev, sortBy: value }))}
            >
              <SelectTrigger aria-label="ترتيب الحركات" className="h-10 w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="date_desc">الأحدث أولاً</SelectItem>
                <SelectItem value="date_asc">الأقدم أولاً</SelectItem>
                <SelectItem value="qty_desc">الأكبر كمية</SelectItem>
                <SelectItem value="qty_asc">الأصغر كمية</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <SavedFilterViews
            storageKey="movements"
            userId={session?.user?.id}
            currentFilters={{ q, kindFilter, warehouseFilter, dateFrom, dateTo, sortBy }}
            onApply={(f) => {
              if (f.q !== undefined) setQ(f.q as string);
              if (f.kindFilter) setKindFilter(f.kindFilter as string);
              if (f.warehouseFilter) setWarehouseFilter(f.warehouseFilter as string);
              if (f.dateFrom !== undefined) setDateFrom(f.dateFrom as string);
              if (f.dateTo !== undefined) setDateTo(f.dateTo as string);
              if (f.sortBy) updateGridPrefs((prev) => ({ ...prev, sortBy: f.sortBy as string }));
            }}
          />
          <DateRangePresets
            from={dateFrom}
            to={dateTo}
            onChange={(from, to) => {
              setDateFrom(from);
              setDateTo(to);
            }}
            onClear={() => {
              setDateFrom("");
              setDateTo("");
            }}
          />
        </div>

        {/* Error state */}
        {hasError && (
          <Card className="border-destructive bg-destructive/5 shadow-sm">
            <CardContent className="p-4 flex items-center gap-2">
              <AlertTriangle className="size-5 text-destructive" />
              <span className="text-sm text-destructive">
                تعذر تحميل سجل الحركات من قاعدة البيانات.
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setRetry((previous) => previous + 1)}
                >
                  إعادة المحاولة
                </Button>
              </span>
            </CardContent>
          </Card>
        )}

        {/* Table */}
        <Card className="shadow-sm border overflow-hidden">
          <CardHeader className="px-5 py-3">
            <CardTitle className="text-sm font-medium">تفاصيل الحركات</CardTitle>
            <CardDescription className="text-xs text-muted-foreground">
              {loading
                ? "جارٍ تحميل الحركات…"
                : `${filtered.length} نتيجة ضمن آخر ${movements.length} حركة محمّلة`}
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0 overflow-auto max-h-[65vh]">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-xs border-b text-muted-foreground">
                <tr>
                  <th className="p-3 text-start">نوع الحركة</th>
                  <th className="p-3 text-start">الصنف</th>
                  <th className="p-3 text-start">المستودع</th>
                  <th className="p-3 text-start">الكمية</th>
                  <th className="p-3 text-start">المستخدم</th>
                  <th className="p-3 text-start">التاريخ والوقت</th>
                  <th className="p-3 text-start">السبب / الملاحظة</th>
                  <th className="w-12 p-3 text-center">معاينة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((m) => {
                  const formattedDate = formatSystemDate(m.created_at, zone) || "—";
                  const quantitySign =
                    Number(m.quantity) < 0 ? "-" : Number(m.quantity) > 0 ? "+" : "";
                  return (
                    <tr
                      key={m.id}
                      onClick={() => setInspectedMovement(m)}
                      className="even:bg-muted/20 hover:bg-muted/40 transition-colors cursor-pointer"
                    >
                      <td className="p-3 font-semibold">
                        <Badge
                          variant={
                            (KIND_VARIANT[m.kind ?? ""] as
                              "default" | "destructive" | "outline" | "secondary") ?? "secondary"
                          }
                        >
                          {KIND_LABELS[m.kind ?? ""] || m.kind || "حركة"}
                        </Badge>
                      </td>
                      <td className="p-3 text-xs font-medium">
                        {productNames.get(m.product_id)?.name || m.product_id}
                      </td>
                      <td className="p-3 text-xs text-muted-foreground">
                        {warehouseNames.get(m.warehouse_id) || "المستودع"}
                      </td>
                      <td className="p-3 font-mono font-bold text-start tabular-nums">
                        {quantitySign} {Math.abs(m.quantity)}
                      </td>
                      <td className="p-3 flex items-center gap-1.5">
                        <User className="size-4 text-muted-foreground" /> {m.user_id || "النظام"}
                      </td>
                      <td className="p-3 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="size-3.5" /> {formattedDate}
                        </span>
                      </td>
                      <td className="p-3 text-muted-foreground line-clamp-1">{m.note || "—"}</td>
                      <td className="p-2 text-center">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="size-7"
                          aria-label="معاينة تفاصيل الحركة"
                          onClick={(e) => {
                            e.stopPropagation();
                            setInspectedMovement(m);
                          }}
                        >
                          <Eye className="size-3.5 text-muted-foreground" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td
                      colSpan={8}
                      className="p-12 text-center text-muted-foreground flex flex-col items-center gap-2"
                    >
                      <History className="size-16 opacity-30" />
                      <p>لا توجد حركات مسجلة في السجل بعد</p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>

      {/* Slide-Over Movement & Product Distribution Inspector */}
      <Sheet
        open={Boolean(inspectedMovement)}
        onOpenChange={(open) => !open && setInspectedMovement(null)}
      >
        <SheetContent side="left" className="w-full overflow-y-auto sm:max-w-lg" dir="rtl">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <Package className="size-4 text-primary" />
              <span>تفاصيل الحركة المخزنية</span>
            </SheetTitle>
            <SheetDescription>
              {inspectedMovement ? formatSystemDate(inspectedMovement.created_at, zone) || "" : ""}
            </SheetDescription>
          </SheetHeader>
          {inspectedMovement &&
            (() => {
              const product = productNames.get(inspectedMovement.product_id);
              const qVal = Number(inspectedMovement.quantity);
              const sign = qVal > 0 ? "+" : qVal < 0 ? "-" : "";
              return (
                <div className="mt-4 space-y-4 text-sm">
                  <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border bg-muted/30 p-3 text-xs">
                    <div>
                      <div className="text-muted-foreground">نوع الحركة</div>
                      <div className="mt-1">
                        <Badge
                          variant={
                            (KIND_VARIANT[inspectedMovement.kind ?? ""] as
                              "default" | "destructive" | "outline" | "secondary") ?? "secondary"
                          }
                        >
                          {KIND_LABELS[inspectedMovement.kind ?? ""] || inspectedMovement.kind}
                        </Badge>
                      </div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">التغيير في الكمية</div>
                      <div
                        className={`mt-1 text-base font-bold tabular-nums ${
                          qVal > 0 ? "text-success" : qVal < 0 ? "text-destructive" : ""
                        }`}
                      >
                        {sign} {Math.abs(qVal)}
                      </div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">الصنف</div>
                      <div className="mt-0.5 font-semibold">
                        {product?.name || inspectedMovement.product_id}
                      </div>
                      {product?.code && (
                        <div className="text-[11px] font-mono text-muted-foreground">
                          {product.code}
                        </div>
                      )}
                    </div>
                    <div>
                      <div className="text-muted-foreground">المستودع</div>
                      <div className="mt-0.5 font-medium">
                        {warehouseNames.get(inspectedMovement.warehouse_id) || "المستودع"}
                      </div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">المستخدم</div>
                      <div className="mt-0.5 font-medium">
                        {inspectedMovement.user_id || "النظام"}
                      </div>
                    </div>
                    {canField("price") && product && (
                      <div>
                        <div className="text-muted-foreground">سعر البيع</div>
                        <div className="mt-0.5 font-bold tabular-nums">
                          {formatMoney(product.price)}
                        </div>
                      </div>
                    )}
                  </div>

                  {inspectedMovement.note && (
                    <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs text-muted-foreground">
                      <strong className="text-foreground">السبب / الملاحظة: </strong>
                      {inspectedMovement.note}
                    </div>
                  )}

                  {product && canField("quantity") && (
                    <div className="space-y-2">
                      <h4 className="font-bold">توزيع الرصيد الحالي في المستودعات</h4>
                      <div className="divide-y divide-border overflow-hidden rounded-lg border border-border text-xs">
                        {warehouses.map((w) => {
                          const wQty = qty(product.id, w.id);
                          const isCurrent = w.id === inspectedMovement.warehouse_id;
                          return (
                            <div
                              key={w.id}
                              className={`flex items-center justify-between px-3 py-2 ${
                                isCurrent ? "bg-primary/5 font-semibold" : ""
                              }`}
                            >
                              <span>
                                {w.name}
                                {isCurrent && (
                                  <span className="ms-1.5 text-[10px] text-primary">
                                    (مستودع الحركة)
                                  </span>
                                )}
                              </span>
                              <span className="tabular-nums font-bold">{wQty}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {product && (
                    <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                      {canPage("inventory") && (
                        <Button asChild size="sm" variant="outline" className="flex-1">
                          <Link to="/inventory" search={{ q: product.code || product.name }}>
                            أرصدة المخزون
                            <ExternalLink className="size-3.5 ms-1.5" />
                          </Link>
                        </Button>
                      )}
                      {canPage("purchases") && canAction("purchases.post") && (
                        <Button asChild size="sm" className="flex-1">
                          <Link to="/purchases" search={{ productId: product.id }}>
                            فاتورة مشتريات
                            <ExternalLink className="size-3.5 ms-1.5" />
                          </Link>
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
        </SheetContent>
      </Sheet>
    </AppShell>
  );
}

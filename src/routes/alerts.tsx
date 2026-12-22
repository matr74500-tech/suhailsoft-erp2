import { warehouseStockScope } from "@/lib/stock-status";
import { catalogPages } from "@/lib/catalog-pages";
import { useAuth } from "@/lib/use-auth";
import type { Product } from "@/hooks/use-inventory";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  AlertTriangle,
  CalendarClock,
  Moon,
  PackageX,
  RotateCcw,
  Warehouse as WhIcon,
} from "lucide-react";
import { ExpiryBadge } from "@/components/ExpiryBadge";
import { expiryStatus } from "@/lib/inventory-utils";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { useInventory } from "@/hooks/use-inventory";
import { formatMoney } from "@/lib/money";
import { supabase } from "@/integrations/supabase/client";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { useTranslation } from "@/lib/i18n";

export const Route = createFileRoute("/alerts")({
  head: () => ({
    meta: [
      { title: "تنبيهات المخزون | نظام المخزون الذكي" },
      { name: "description", content: "الأصناف النافدة والتي اقتربت على النفاد والأصناف الراكدة." },
      { property: "og:title", content: "تنبيهات المخزون | نظام المخزون الذكي" },
      { property: "og:description", content: "لوحة تنبيهات النفاد والركود." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AlertsPage,
});

function AlertsPage() {
  const { t } = useTranslation();
  const { canField } = useAuth();
  const canQuantity = canField("quantity");
  const canMinimum = canQuantity && canField("reorder_level");
  const { products, qty, stock, minimums, warehouses } = useInventory();
  const [days, setDays] = useState("60");
  const [warehouseId, setWarehouseId] = useState("all");
  const [movementError, setMovementError] = useState(false);
  const warehouse = warehouseId === "all" ? undefined : warehouseId;
  const scope = useMemo(
    () => warehouseStockScope(warehouse, stock, minimums),
    [warehouse, stock, minimums],
  );
  const scopedProducts = useMemo(() => products.filter(scope.includes), [products, scope]);
  const [pageSize, setPageSize] = useState(10);
  const [moved, setMoved] = useState<Set<string> | null>(null);
  const [returnsInfo, setReturnsInfo] = useState({
    count: 0,
    total: 0,
    damaged: 0,
    supplierCount: 0,
    supplierCost: 0,
  });

  useEffect(() => {
    let active = true;
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    const load = async () => {
      const [ret, dam, sup] = await Promise.all([
        supabase
          .from("sales_returns")
          .select("id, total_yer")
          .eq("status", "posted")
          .gte("posted_at", since)
          .limit(500),
        supabase
          .from("sales_return_items")
          .select("id")
          .in("condition", ["damaged", "other"])
          .limit(1000),
        supabase
          .from("supplier_returns")
          .select("id, total_cost")
          .eq("status", "posted")
          .limit(500),
      ]);
      if (!active) return;
      const rets = ret.data ?? [];
      const sups = sup.data ?? [];
      setReturnsInfo({
        count: rets.length,
        total: rets.reduce((s, r) => s + Number(r.total_yer), 0),
        damaged: (dam.data ?? []).length,
        supplierCount: sups.length,
        supplierCost: sups.reduce((s, r) => s + Number(r.total_cost), 0),
      });
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setMovementError(false);
    setMoved(null);
    if (canQuantity) {
      const since = new Date(Date.now() - Number(days) * 864e5).toISOString();
      void catalogPages(
        (first, last) => {
          const query = supabase
            .from("stock_movements")
            .select("id,product_id", { count: "exact" })
            .gte("created_at", since)
            .neq("kind", "count")
            .order("id")
            .range(first, last);
          if (warehouse) query.eq("warehouse_id", warehouse);
          return query;
        },
        (row) => row.id,
      )
        .then(({ data }) => {
          if (active) setMoved(new Set(data.map((row) => row.product_id)));
        })
        .catch(() => {
          if (active) setMovementError(true);
        });
    }
    return () => {
      active = false;
    };
  }, [days, warehouse, canQuantity, stock]);

  const out = canQuantity ? scopedProducts.filter((p) => qty(p.id, warehouse) <= 0) : [];
  const low = canMinimum
    ? scopedProducts.filter((p) => {
        const amount = qty(p.id, warehouse);
        const limit = scope.threshold(p);
        return amount > 0 && limit > 0 && amount <= limit;
      })
    : [];
  const stale =
    moved && canQuantity
      ? scopedProducts.filter(
          (p) =>
            qty(p.id, warehouse) > 0 &&
            !moved.has(p.id) &&
            Date.now() - new Date(p.created_at).getTime() > Number(days) * 864e5,
        )
      : [];
  const expiring = scopedProducts
    .filter((p) => p.expiry_date)
    .sort((a, b) => String(a.expiry_date).localeCompare(String(b.expiry_date)));

  const belowMin = useMemo(
    () =>
      minimums
        .filter(
          (m) =>
            canMinimum &&
            (!warehouse || m.warehouse_id === warehouse) &&
            Number(m.min_qty) > 0 &&
            qty(m.product_id, m.warehouse_id) < Number(m.min_qty),
        )
        .map((m) => ({
          key: m.product_id + m.warehouse_id,
          name: products.find((p) => p.id === m.product_id)?.name ?? "",
          wh: warehouses.find((w) => w.id === m.warehouse_id)?.name ?? "",
          q: qty(m.product_id, m.warehouse_id),
          min: Number(m.min_qty),
        })),
    [minimums, qty, products, warehouses, warehouse, canMinimum],
  );
  const tone = { expired: "bg-destructive/10", soon: "bg-warning/15", ok: "", none: "" } as const;

  return (
    <AppShell title="تنبيهات المخزون">
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <Select
          value={warehouseId}
          onValueChange={(value) => {
            setWarehouseId(value);
            setPageSize(10);
          }}
        >
          <SelectTrigger aria-label="مستودع التنبيهات" className="w-full sm:w-52 bg-card">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل المستودعات</SelectItem>
            {warehouses.map((w) => (
              <SelectItem key={w.id} value={w.id}>
                {w.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        الراكد: بلا حركة بيع أو شراء أو تحويل منذ
        <Select value={days} onValueChange={setDays}>
          <SelectTrigger aria-label="مدة الركود" className="w-28 bg-card">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {["30", "60", "90", "180"].map((d) => (
              <SelectItem key={d} value={d}>
                {d} يوم
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid md:grid-cols-3 gap-4">
        <StockAlertSection
          title="نفد من المخزون"
          icon={PackageX}
          tone="text-destructive"
          items={out}
          sub={() => "0"}
          moreLabel={t("showMore")}
        />
        <StockAlertSection
          title="اقترب على النفاد"
          icon={AlertTriangle}
          tone="text-warning"
          items={low}
          sub={(p) => `${qty(p.id, warehouse)} / حد ${scope.threshold(p)}`}
          moreLabel={t("showMore")}
        />
        <StockAlertSection
          title="أصناف راكدة"
          icon={Moon}
          tone="text-muted-foreground"
          items={stale}
          sub={(p) => `${qty(p.id, warehouse)} ${p.unit}`}
          emptyLabel={
            movementError
              ? "تعذر تحميل سجل الحركة"
              : !moved && canQuantity
                ? "جارٍ تحميل سجل الحركة…"
                : undefined
          }
          moreLabel={t("showMore")}
        />
      </div>
      <div className="grid md:grid-cols-2 gap-4 mt-4">
        <div className="rounded-xl bg-card shadow-card">
          <div className="flex items-center gap-2 p-4 border-b font-bold text-destructive">
            <WhIcon className="size-5" /> تحت الحد الأدنى للمستودع{" "}
            <span className="mr-auto rounded-full bg-muted px-2 text-sm">{belowMin.length}</span>
          </div>
          <div className="divide-y max-h-[60vh] overflow-y-auto">
            {belowMin.slice(0, pageSize).map((r) => (
              <div key={r.key} className="flex justify-between gap-2 p-3 text-sm">
                <span>
                  {r.name} <span className="text-muted-foreground">— {r.wh}</span>
                </span>
                <span className="text-destructive">
                  {r.q} / حد {r.min}
                </span>
              </div>
            ))}
            {belowMin.length > pageSize && (
              <div className="p-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPageSize((s) => s + 10)}
                  className="w-full"
                >
                  {t("showMore")}
                </Button>
              </div>
            )}
            {!belowMin.length && (
              <div className="p-6 text-center text-sm text-muted-foreground">
                لا شيء — حدد الحدود من الإعدادات
              </div>
            )}
          </div>
        </div>
        <div className="rounded-xl bg-card shadow-card">
          <div className="flex items-center gap-2 p-4 border-b font-bold">
            <CalendarClock className="size-5" /> تواريخ الصلاحية{" "}
            <span className="mr-auto rounded-full bg-muted px-2 text-sm">
              {expiring.filter((p) => expiryStatus(p.expiry_date) !== "ok").length}
            </span>
          </div>
          <div className="divide-y max-h-[60vh] overflow-y-auto">
            {expiring.slice(0, pageSize).map((p) => (
              <div
                key={p.id}
                className={`flex justify-between items-center gap-2 p-3 text-sm ${tone[expiryStatus(p.expiry_date)]}`}
              >
                <span>{p.name}</span>
                <ExpiryBadge date={p.expiry_date} />
              </div>
            ))}
            {expiring.length > pageSize && (
              <div className="p-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPageSize((s) => s + 10)}
                  className="w-full"
                >
                  {t("showMore")}
                </Button>
              </div>
            )}
            {!expiring.length && (
              <div className="p-6 text-center text-sm text-muted-foreground">
                لا توجد أصناف بتاريخ انتهاء
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="mt-4 rounded-xl bg-card shadow-card">
        <div className="flex items-center gap-2 p-4 border-b font-bold text-warning">
          <RotateCcw className="size-5" /> تنبيهات المرتجعات والمردودات
          <span className="mr-auto rounded-full bg-muted px-2 text-sm">
            {returnsInfo.count +
              (returnsInfo.damaged ? 1 : 0) +
              (returnsInfo.supplierCount ? 1 : 0)}
          </span>
        </div>
        <div className="divide-y">
          <div className="flex justify-between gap-2 p-3 text-sm">
            <span>مرتجعات آخر 30 يومًا</span>
            <span className="text-muted-foreground">
              {returnsInfo.count} مرتجع · {formatMoney(returnsInfo.total)} (إجمالي القيمة)
            </span>
          </div>
          <div className="flex justify-between gap-2 p-3 text-sm">
            <span>أصناف تالفة / غير صالحة مرتجعة</span>
            <span className={returnsInfo.damaged ? "text-destructive" : "text-muted-foreground"}>
              {returnsInfo.damaged} صنف
            </span>
          </div>
          <div className="flex justify-between gap-2 p-3 text-sm">
            <span>مردودات للموردين (تحتاج متابعة)</span>
            <span className={returnsInfo.supplierCount ? "text-warning" : "text-muted-foreground"}>
              {returnsInfo.supplierCount} مردود · {formatMoney(returnsInfo.supplierCost)} (تكلفة)
            </span>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

function StockAlertSection({
  title,
  icon: Icon,
  tone,
  items,
  sub,
  moreLabel,
  emptyLabel,
}: {
  title: string;
  icon: typeof Moon;
  tone: string;
  items: Product[];
  sub: (p: Product) => string;
  moreLabel?: string;
  emptyLabel?: string | undefined;
}) {
  const { t } = useTranslation();
  const [showAll, setShowAll] = useState(false);
  const displayItems = showAll ? items : items.slice(0, 10);
  const hasMore = !showAll && items.length > 10;
  return (
    <div className="rounded-xl bg-card shadow-card">
      <div className={`flex items-center gap-2 p-4 border-b font-bold ${tone}`}>
        <Icon className="size-5" /> {title}{" "}
        <span className="mr-auto rounded-full bg-muted px-2 text-sm">{items.length}</span>
      </div>
      <div className="divide-y max-h-[60vh] overflow-y-auto">
        {displayItems.map((p) => (
          <div key={p.id} className="flex justify-between gap-2 p-3 text-sm">
            <span>{p.name}</span>
            <span className="text-muted-foreground">{sub(p)}</span>
          </div>
        ))}
        {!displayItems.length && (
          <div className="p-6 text-center text-sm text-muted-foreground">
            {emptyLabel ?? t("noData")}
          </div>
        )}
      </div>
      {hasMore && (
        <div className="p-2">
          <Button variant="outline" size="sm" onClick={() => setShowAll(true)} className="w-full">
            {moreLabel ?? t("showMore")}
          </Button>
        </div>
      )}
    </div>
  );
}

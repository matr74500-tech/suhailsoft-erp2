import { matchesSearch } from "@/lib/arabic";
import { Input } from "@/components/ui/input";
import { formatSystemDate, useSystemTimezone } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { errorMessage } from "@/lib/utils";
import { useAuth } from "@/lib/use-auth";
import { useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowUpLeft,
  ClipboardList,
  Eye,
  Loader2,
  Package,
  PackageCheck,
  ShoppingBag,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { useInventory } from "@/hooks/use-inventory";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ReorderAiPanel } from "@/components/ReorderAiPanel";
import { SmartReorderAssistant } from "@/components/SmartReorderAssistant";
import { GroupedPurchaseOrderDialog } from "@/components/reorders/GroupedPurchaseOrderDialog";
import { DemandForecastPanel } from "@/components/reorders/DemandForecastPanel";
import { useAdvancedOpsSettings } from "@/lib/advanced-ops-settings";
import type { ReorderItemForPo } from "@/lib/daily-ops";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

export const Route = createFileRoute("/reorders")({
  head: () => ({
    meta: [
      { title: "طلبات التوريد | نظام المخزون الذكي" },
      { name: "description", content: "طلبات إعادة التوريد التلقائية عند وصول الصنف لحد الطلب." },
      { property: "og:title", content: "طلبات التوريد | نظام المخزون الذكي" },
      { property: "og:description", content: "إدارة إعادة التوريد واستلام البضاعة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ReordersPage,
});

function ReordersPage() {
  const { canAction, canField, canPage, session } = useAuth();
  const { settings: advancedOps } = useAdvancedOpsSettings(session?.user.id);
  const { reorders, products, warehouses, qty, minimums, loading, reload, settings } =
    useInventory();
  const [busy, setBusy] = useState<string | null>(null);
  const submitting = useRef(false);
  const [received, setReceived] = useState<Set<string>>(new Set());
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [poDialogOpen, setPoDialogOpen] = useState(false);
  const [forecastPoOverride, setForecastPoOverride] = useState<ReorderItemForPo[] | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [warehouse, setWarehouse] = useState("all");
  const [inspectedReorder, setInspectedReorder] = useState<(typeof reorders)[number] | null>(null);
  const tz = useSystemTimezone();
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const warehouseById = useMemo(() => new Map(warehouses.map((w) => [w.id, w])), [warehouses]);
  const pName = (id: string) => productById.get(id)?.name ?? "—";
  const wName = (id: string) => warehouseById.get(id)?.name ?? "—";
  const canCreatePurchase = canPage("purchases") && canAction("purchases.post");
  const canViewInventory = canPage("inventory");
  const canQuantity = canField("quantity");

  const isPending = (row: (typeof reorders)[number]) =>
    row.status === "pending" && !received.has(row.id);
  const visible = reorders
    .filter(
      (row) =>
        (warehouse === "all" || row.warehouse_id === warehouse) &&
        (filter === "all" || (filter === "pending" ? isPending(row) : !isPending(row))) &&
        matchesSearch([pName(row.product_id), wName(row.warehouse_id)], query),
    )
    .sort(
      (a, b) =>
        Number(isPending(b)) - Number(isPending(a)) || b.created_at.localeCompare(a.created_at),
    );

  const summary = useMemo(() => {
    let pendingCount = 0;
    let receivedCount = 0;
    let pendingUnits = 0;
    for (const row of visible) {
      if (isPending(row)) {
        pendingCount++;
        pendingUnits += Number(row.quantity || 0);
      } else {
        receivedCount++;
      }
    }
    return { pendingCount, receivedCount, pendingUnits };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, received]);

  const pendingVisible = visible.filter(isPending);
  const selectedPending = pendingVisible.filter((r) => selectedIds.has(r.id));
  const allPendingSelected =
    pendingVisible.length > 0 && pendingVisible.every((r) => selectedIds.has(r.id));
  const poSourceReorders = selectedPending.length > 0 ? selectedPending : pendingVisible;
  const shopName = settings?.business_name || settings?.shop_name || "مخزوني ERP";

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAllPending() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allPendingSelected) {
        for (const r of pendingVisible) next.delete(r.id);
      } else {
        for (const r of pendingVisible) next.add(r.id);
      }
      return next;
    });
  }

  async function receive(id: string) {
    if (submitting.current || received.has(id) || !canAction("reorders.receive")) return;
    submitting.current = true;
    setBusy(id);
    try {
      const { error } = await supabase.rpc("receive_reorder", { _id: id });
      if (error) throw error;
      setReceived((prev) => new Set([...prev, id]));
      toast.success("تم استلام التوريد وإضافته للمخزون");
      await reload();
    } catch (error) {
      toast.error(`تعذّر استلام الطلب: ${errorMessage(error)}`);
    } finally {
      submitting.current = false;
      setBusy(null);
    }
  }

  const inspectedProduct = inspectedReorder ? productById.get(inspectedReorder.product_id) : null;

  return (
    <AppShell title="طلبات التوريد" roles={["storekeeper"]}>
      <ReorderAiPanel />
      <SmartReorderAssistant products={products} warehouses={warehouses} qty={qty} />
      {advancedOps.aiDemandForecast && (
        <DemandForecastPanel
          products={products}
          defaultWarehouseId={warehouse !== "all" ? warehouse : (warehouses[0]?.id ?? "")}
          getStock={(productId) => qty(productId, warehouse !== "all" ? warehouse : undefined)}
          canSeeCost={canField("cost")}
          onCreateGroupedPo={(items) => {
            setForecastPoOverride(items);
            setPoDialogOpen(true);
          }}
        />
      )}
      <p className="text-sm text-muted-foreground mb-4">
        تُنشأ الطلبات تلقائياً عندما تنخفض كمية صنف إلى حد الطلب في أي مستودع.
      </p>
      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        <Input
          aria-label="بحث بطلبات التوريد"
          placeholder="ابحث بالصنف أو المستودع"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select
          aria-label="حالة طلب التوريد"
          className="h-10 rounded-md border bg-card px-3"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        >
          <option value="all">كل الطلبات</option>
          <option value="pending">قيد الانتظار</option>
          <option value="received">المستلمة</option>
        </select>
        <select
          aria-label="مستودع التوريد"
          className="h-10 rounded-md border bg-card px-3"
          value={warehouse}
          onChange={(event) => setWarehouse(event.target.value)}
        >
          <option value="all">كل المستودعات</option>
          {warehouses.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
            </option>
          ))}
        </select>
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground tabular-nums">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span role="status">
            {loading ? "جارٍ تحميل طلبات التوريد…" : `${visible.length} طلب مطابق`}
          </span>
          <span>
            قيد الانتظار:{" "}
            <strong className="text-warning-foreground">{summary.pendingCount}</strong>
          </span>
          <span>
            المستلمة: <strong className="text-success">{summary.receivedCount}</strong>
          </span>
          {canQuantity && summary.pendingUnits > 0 && (
            <span>
              إجمالي الكميات المطلوبة:{" "}
              <strong className="text-foreground">{summary.pendingUnits}</strong>
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {pendingVisible.length > 0 && (
            <>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-foreground">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={allPendingSelected}
                  onChange={toggleSelectAllPending}
                />
                <span>تحديد الكل (قيد الانتظار)</span>
              </label>
              <Button
                type="button"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={() => setPoDialogOpen(true)}
              >
                <ClipboardList className="size-3.5" />
                <span>أوامر شراء مجمّعة حسب المورد ({poSourceReorders.length})</span>
              </Button>
            </>
          )}
          {(query || filter !== "all" || warehouse !== "all") && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7"
              onClick={() => {
                setQuery("");
                setFilter("all");
                setWarehouse("all");
              }}
            >
              مسح التصفية
            </Button>
          )}
        </div>
      </div>

      <div className="rounded-xl bg-card shadow-card divide-y">
        {visible.map((r) => (
          <div
            key={r.id}
            role="button"
            tabIndex={0}
            onClick={() => setInspectedReorder(r)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setInspectedReorder(r);
              }
            }}
            className="flex flex-wrap items-center gap-3 p-4 hover:bg-muted/35 transition-colors cursor-pointer"
          >
            {isPending(r) && (
              <input
                type="checkbox"
                aria-label={`تحديد طلب ${pName(r.product_id)}`}
                className="size-4 shrink-0 accent-primary"
                checked={selectedIds.has(r.id)}
                onClick={(e) => e.stopPropagation()}
                onChange={() => toggleSelected(r.id)}
              />
            )}
            <Truck
              className={`size-5 shrink-0 ${isPending(r) ? "text-warning" : "text-success"}`}
            />
            <div className="flex-1 min-w-44">
              <div className="font-medium">{pName(r.product_id)}</div>
              <div className="text-xs text-muted-foreground tabular-nums">
                {wName(r.warehouse_id)} {canQuantity && `· الكمية المطلوبة: ${Number(r.quantity)}`}{" "}
                · {formatSystemDate(r.created_at, tz, "date")}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
              {canCreatePurchase && (
                <Button asChild size="sm" variant="outline" className="h-8 text-xs">
                  <Link to="/purchases" search={{ productId: r.product_id }}>
                    <ShoppingBag className="size-3.5 me-1" />
                    شراء
                  </Link>
                </Button>
              )}
              {isPending(r) ? (
                <Button
                  size="sm"
                  className="h-8"
                  onClick={() => receive(r.id)}
                  disabled={!canAction("reorders.receive") || busy !== null}
                >
                  {busy === r.id ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <PackageCheck className="size-4" />
                  )}{" "}
                  استلام
                </Button>
              ) : (
                <span className="text-xs rounded-md bg-success/15 text-success px-2.5 py-1 font-medium">
                  مُستلم
                </span>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 shrink-0"
                aria-label={`معاينة ${pName(r.product_id)}`}
                onClick={() => setInspectedReorder(r)}
              >
                <Eye className="size-4 text-muted-foreground" />
              </Button>
            </div>
          </div>
        ))}
        {!loading && visible.length === 0 && (
          <p className="p-8 text-center text-muted-foreground">لا توجد طلبات توريد تطابق الفلاتر</p>
        )}
      </div>

      {/* Slide-Over Reorder Product Stock Inspector */}
      <Sheet
        open={Boolean(inspectedReorder)}
        onOpenChange={(open) => !open && setInspectedReorder(null)}
      >
        <SheetContent side="left" className="w-full overflow-y-auto sm:max-w-md" dir="rtl">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <Package className="size-4 text-primary" />
              <span>{inspectedReorder ? pName(inspectedReorder.product_id) : ""}</span>
            </SheetTitle>
            <SheetDescription>
              {inspectedReorder ? wName(inspectedReorder.warehouse_id) : ""} ·{" "}
              {inspectedReorder ? formatSystemDate(inspectedReorder.created_at, tz, "date") : ""}
            </SheetDescription>
          </SheetHeader>
          {inspectedReorder && (
            <div className="mt-4 space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border bg-muted/30 p-3">
                <div>
                  <div className="text-xs text-muted-foreground">الحالة</div>
                  <div
                    className={`font-bold ${
                      isPending(inspectedReorder) ? "text-warning-foreground" : "text-success"
                    }`}
                  >
                    {isPending(inspectedReorder) ? "قيد الانتظار" : "مُستلم"}
                  </div>
                </div>
                {canQuantity && (
                  <div>
                    <div className="text-xs text-muted-foreground">الكمية المطلوبة</div>
                    <div className="text-lg font-bold text-primary tabular-nums">
                      {Number(inspectedReorder.quantity)} {inspectedProduct?.unit ?? ""}
                    </div>
                  </div>
                )}
                {inspectedProduct && canField("cost") && (
                  <div>
                    <div className="text-xs text-muted-foreground">التكلفة</div>
                    <div className="font-semibold tabular-nums">
                      {formatMoney(Number(inspectedProduct.cost))}
                    </div>
                  </div>
                )}
                {inspectedProduct && canField("price") && (
                  <div>
                    <div className="text-xs text-muted-foreground">سعر البيع</div>
                    <div className="font-semibold tabular-nums">
                      {formatMoney(Number(inspectedProduct.price))}
                    </div>
                  </div>
                )}
              </div>

              {canQuantity && (
                <div className="space-y-2">
                  <h4 className="font-bold">توزيع المخزون عبر المستودعات</h4>
                  <div className="overflow-hidden rounded-lg border border-border">
                    <table className="w-full text-xs [&_th]:bg-muted/50 [&_th]:px-2.5 [&_th]:py-2 [&_th]:text-start [&_td]:px-2.5 [&_td]:py-2">
                      <thead>
                        <tr className="border-b border-border">
                          <th>المستودع</th>
                          <th className="text-end">المتاح</th>
                          {canField("reorder_level") && <th className="text-end">حد الطلب</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {warehouses.map((w) => {
                          const currentQty = qty(inspectedReorder.product_id, w.id);
                          const whMin = minimums.find(
                            (m) =>
                              m.product_id === inspectedReorder.product_id &&
                              m.warehouse_id === w.id,
                          );
                          const limit =
                            whMin && Number(whMin.min_qty) > 0
                              ? Number(whMin.min_qty)
                              : Number(inspectedProduct?.reorder_level || 0);
                          return (
                            <tr
                              key={w.id}
                              className={
                                w.id === inspectedReorder.warehouse_id ? "bg-muted/35" : ""
                              }
                            >
                              <td className="font-medium">{w.name}</td>
                              <td
                                className={`text-end font-semibold tabular-nums ${
                                  currentQty <= 0
                                    ? "text-destructive"
                                    : limit > 0 && currentQty <= limit
                                      ? "text-warning-foreground"
                                      : ""
                                }`}
                              >
                                {currentQty}
                              </td>
                              {canField("reorder_level") && (
                                <td className="text-end tabular-nums text-muted-foreground">
                                  {limit || "—"}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                {canCreatePurchase && (
                  <Button asChild size="sm" className="flex-1">
                    <Link to="/purchases" search={{ productId: inspectedReorder.product_id }}>
                      <ShoppingBag className="size-3.5 me-1.5" />
                      فتح فاتورة مشتريات
                    </Link>
                  </Button>
                )}
                {isPending(inspectedReorder) && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void receive(inspectedReorder.id)}
                    disabled={!canAction("reorders.receive") || busy !== null}
                  >
                    <PackageCheck className="size-3.5 me-1" />
                    استلام فوري
                  </Button>
                )}
                {canViewInventory && inspectedProduct && (
                  <Button asChild size="sm" variant="outline">
                    <Link to="/inventory" search={{ q: inspectedProduct.name }}>
                      أرصدة المخزون
                      <ArrowUpLeft className="size-3.5 ms-1" />
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>

      <GroupedPurchaseOrderDialog
        open={poDialogOpen}
        onOpenChange={(open) => {
          setPoDialogOpen(open);
          if (!open) setForecastPoOverride(null);
        }}
        reorders={
          forecastPoOverride ??
          poSourceReorders.map((r) => ({
            id: r.id,
            product_id: r.product_id,
            warehouse_id: r.warehouse_id,
            quantity: Number(r.quantity),
          }))
        }
        products={products.map((p) => ({
          id: p.id,
          name: p.name,
          cost: Number(p.cost || 0),
          unit: p.unit,
        }))}
        warehouses={warehouses.map((w) => ({ id: w.id, name: w.name }))}
        shopName={shopName}
        canManagePo={canAction("purchase_orders.manage")}
        onCreated={() => {
          setSelectedIds(new Set());
          setForecastPoOverride(null);
          void reload();
        }}
      />
    </AppShell>
  );
}

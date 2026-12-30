import { cn, errorMessage } from "@/lib/utils";
import { useAuth } from "@/lib/use-auth";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowLeftRight,
  CheckCircle2,
  Layers,
  Loader2,
  MapPin,
  Search,
  Warehouse,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { BarcodeScanner } from "@/components/BarcodeScanner";
import { SmartTransferBalancerPanel } from "@/components/transfers/SmartTransferBalancerPanel";
import { useInventory } from "@/hooks/use-inventory";
import { useOptionalFeatures } from "@/lib/optional-features";
import { supabase } from "@/integrations/supabase/client";
import { matchesSearch } from "@/lib/arabic";
import { patchCachedInventoryRow } from "@/lib/offline/inventory-cache";
import { enqueueRpc, isTransientNetworkError, sendOrQueueRpc } from "@/lib/offline/rpc-queue";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type TransferMode = "shelf" | "change_shelf" | "warehouse";

const VALID_MODES = new Set<TransferMode>(["shelf", "change_shelf", "warehouse"]);

export const Route = createFileRoute("/transfers")({
  validateSearch: (search: Record<string, unknown>) => {
    const out: { productId?: string; mode?: TransferMode } = {};
    if (typeof search["productId"] === "string" && search["productId"].trim()) {
      out.productId = search["productId"].trim();
    }
    if (typeof search["mode"] === "string" && VALID_MODES.has(search["mode"] as TransferMode)) {
      out.mode = search["mode"] as TransferMode;
    }
    return out;
  },
  head: () => ({
    meta: [
      { title: "التحويلات وإدارة الرفوف | نظام المخزون الذكي" },
      {
        name: "description",
        content:
          "حوّل الكميات بين الرفوف داخل المستودع نفسه، غيّر الرف الافتراضي للأصناف، أو حوّل بين المستودعات.",
      },
      { property: "og:title", content: "التحويلات وإدارة الرفوف | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "تحويل المخزون بين الرفوف والمستودعات وتغيير الرف الافتراضي للأصناف.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TransfersPage,
});

function sortShelfNames(values: Iterable<string>): string[] {
  const unique = new Set<string>();
  for (const raw of values) {
    const trimmed = raw.trim();
    if (trimmed) unique.add(trimmed);
  }
  return [...unique].sort((a, b) => a.localeCompare(b, "ar"));
}

function TransfersPage() {
  const searchParams = Route.useSearch();
  const { session, canAction, canField, canPage } = useAuth();
  const { features } = useOptionalFeatures(session?.user.id);
  const { products, warehouses, minimums, qty, shelfStock, reload } = useInventory();

  const canSeeQty = canField("quantity");
  const canSeeShelf = canField("shelf");
  const canPostTransfer = canAction("transfers.post") && canSeeQty;
  const canChangeDefaultShelf =
    canSeeShelf &&
    ((canPage("inventory") && canAction("inventory.edit")) ||
      (canPage("prices") && canAction("prices.update")));

  const initialMode: TransferMode = (() => {
    if (searchParams.mode === "change_shelf" && canSeeShelf) return "change_shelf";
    if (searchParams.mode === "warehouse" && canSeeQty) return "warehouse";
    if (searchParams.mode === "shelf" && canSeeQty) return "shelf";
    if (canSeeQty) return "shelf";
    return "change_shelf";
  })();

  const [mode, setMode] = useState<TransferMode>(initialMode);
  const [productQuery, setProductQuery] = useState("");
  const [product, setProduct] = useState(searchParams.productId ?? "");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [fromShelf, setFromShelf] = useState("");
  const [toShelf, setToShelf] = useState("");
  const [amount, setAmount] = useState("");
  const [newDefaultShelf, setNewDefaultShelf] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [lastStatus, setLastStatus] = useState("");
  const initializedProductRef = useRef(false);

  const selectedProduct = useMemo(
    () => products.find((row) => row.id === product),
    [products, product],
  );

  // Sync URL query product once products load
  useEffect(() => {
    if (initializedProductRef.current || !searchParams.productId || !products.length) return;
    const found = products.find((p) => p.id === searchParams.productId);
    if (!found) return;
    initializedProductRef.current = true;
    setProduct(found.id);
    setNewDefaultShelf(found.shelf ?? "");
    const targetWh = found.warehouse_id || warehouses[0]?.id || "";
    if (targetWh) {
      setFrom((cur) => cur || targetWh);
      if (mode === "shelf") setTo(targetWh);
    }
  }, [products, warehouses, searchParams.productId, mode]);

  // Keep destination warehouse synced with source warehouse in shelf mode
  const effectiveTo = mode === "shelf" ? from : to;

  // Auto-select first warehouse when transferring between shelves if none chosen
  useEffect(() => {
    if (from || !warehouses.length) return;
    const preferred =
      selectedProduct?.warehouse_id && warehouses.some((w) => w.id === selectedProduct.warehouse_id)
        ? selectedProduct.warehouse_id
        : warehouses[0]?.id;
    if (preferred) {
      setFrom(preferred);
      if (mode === "shelf") setTo(preferred);
    }
  }, [from, warehouses, selectedProduct, mode]);

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim();
    if (!q) return products.slice(0, 60);
    return products
      .filter((p) => matchesSearch([p.name, p.code, p.barcode, p.custom_barcode, p.model_no], q))
      .slice(0, 60);
  }, [products, productQuery]);

  const selectProduct = (id: string) => {
    const found = products.find((p) => p.id === id);
    setProduct(id);
    setFromShelf("");
    setToShelf("");
    setAmount("");
    setNewDefaultShelf(found?.shelf ?? "");
    if (found?.warehouse_id && warehouses.some((w) => w.id === found.warehouse_id)) {
      if (mode === "shelf" || !from) {
        setFrom(found.warehouse_id);
        if (mode === "shelf") setTo(found.warehouse_id);
      }
    }
  };

  const handleBarcodeDetected = (code: string) => {
    const needle = code.trim().toLowerCase();
    if (!needle) return false;
    const match = products.find(
      (p) =>
        p.barcode?.trim().toLowerCase() === needle ||
        p.custom_barcode?.trim().toLowerCase() === needle ||
        p.code?.trim().toLowerCase() === needle ||
        p.model_no?.trim().toLowerCase() === needle,
    );
    if (!match) {
      toast.error(`لم يُعثر على صنف للباركود: ${code}`);
      return false;
    }
    selectProduct(match.id);
    setProductQuery(match.name);
    toast.success(`تم اختيار الصنف: ${match.name}`);
    return true;
  };

  const source = warehouses.find((row) => row.id === from);
  const destination = warehouses.find((row) => row.id === effectiveTo);

  const sourceShelves = useMemo(
    () =>
      shelfStock
        .filter(
          (row) =>
            row.warehouse_id === from && row.product_id === product && Number(row.quantity) > 0,
        )
        .sort((a, b) => a.shelf.localeCompare(b.shelf, "ar")),
    [shelfStock, from, product],
  );

  const totalAtSource = product && from ? qty(product, from) : 0;
  const assignedAtSource = useMemo(
    () =>
      shelfStock
        .filter((row) => row.product_id === product && row.warehouse_id === from)
        .reduce((sum, row) => sum + Number(row.quantity), 0),
    [shelfStock, product, from],
  );
  const unassignedAtSource = Math.max(0, totalAtSource - assignedAtSource);

  const availableAtSource = fromShelf.trim()
    ? Number(
        shelfStock.find(
          (row) =>
            row.product_id === product &&
            row.warehouse_id === from &&
            row.shelf === fromShelf.trim(),
        )?.quantity ?? 0,
      )
    : unassignedAtSource;

  const destinationShelfSuggestions = useMemo(() => {
    if (!canSeeShelf) return [];
    const targetWh = effectiveTo;
    const names: string[] = [];
    for (const row of shelfStock) {
      if (!targetWh || row.warehouse_id === targetWh) names.push(row.shelf);
    }
    for (const p of products) {
      if (p.shelf && (!targetWh || !p.warehouse_id || p.warehouse_id === targetWh)) {
        names.push(p.shelf);
      }
    }
    return sortShelfNames(names);
  }, [canSeeShelf, effectiveTo, shelfStock, products]);

  const allShelfSuggestions = useMemo(() => {
    if (!canSeeShelf) return [];
    return sortShelfNames([
      ...shelfStock.map((row) => row.shelf),
      ...products.map((p) => p.shelf ?? ""),
    ]);
  }, [canSeeShelf, shelfStock, products]);

  const quickDestinationShelves = useMemo(
    () =>
      destinationShelfSuggestions
        .filter((s) => !(from === effectiveTo && s === fromShelf.trim()))
        .slice(0, 8),
    [destinationShelfSuggestions, from, effectiveTo, fromShelf],
  );

  const productWarehouseShelves = useMemo(() => {
    if (!selectedProduct || !canSeeQty || !canSeeShelf) return [];
    return shelfStock
      .filter((row) => row.product_id === selectedProduct.id && Number(row.quantity) > 0)
      .map((row) => ({
        ...row,
        warehouseName: warehouses.find((w) => w.id === row.warehouse_id)?.name ?? "—",
      }))
      .sort((a, b) => a.warehouseName.localeCompare(b.warehouseName, "ar"));
  }, [selectedProduct, canSeeQty, canSeeShelf, shelfStock, warehouses]);

  const switchMode = (nextMode: TransferMode) => {
    setMode(nextMode);
    setLastStatus("");
    if (nextMode === "shelf" && from) {
      setTo(from);
    }
    if (nextMode === "change_shelf" && selectedProduct) {
      setNewDefaultShelf(selectedProduct.shelf ?? "");
    }
  };

  async function submitTransfer(e: FormEvent) {
    e.preventDefault();
    if (busyRef.current || !canPostTransfer) return;
    const targetWh = mode === "shelf" ? from : to;
    const targetWarehouse = warehouses.find((row) => row.id === targetWh);
    const amountToSend = Number(amount);
    if (
      !selectedProduct ||
      !source ||
      !targetWarehouse ||
      !Number.isFinite(amountToSend) ||
      amountToSend <= 0
    ) {
      toast.error("أكمل بيانات الصنف والمستودع والكمية");
      return;
    }
    const cleanFromShelf = fromShelf.trim();
    const cleanToShelf = toShelf.trim();
    if (from === targetWh && cleanFromShelf === cleanToShelf) {
      toast.error(
        mode === "shelf" ? "اختر رفًا مختلفًا عن رف المصدر" : "اختر رفًا مختلفًا أو مستودعًا مختلفًا",
      );
      return;
    }
    if (amountToSend > availableAtSource) {
      toast.error("الكمية تتجاوز الرصيد المتاح في موقع المصدر");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const operationId = crypto.randomUUID();
      const args = {
        _operation_id: operationId,
        _product: product,
        _from_wh: from,
        _from_shelf: cleanFromShelf,
        _to_wh: targetWh,
        _to_shelf: cleanToShelf,
        _qty: amountToSend,
      };
      const result = await sendOrQueueRpc(
        { id: operationId, name: "transfer_shelf_stock_offline", args },
        () => supabase.rpc("transfer_shelf_stock_offline", args),
      );
      const fromLabel = cleanFromShelf ? `رف ${cleanFromShelf}` : "غير موزع";
      const toLabel = cleanToShelf ? `رف ${cleanToShelf}` : "غير موزع";
      const summary =
        mode === "shelf"
          ? `${result === "queued" ? "حُفظ نقل الرف للمزامنة" : "تم نقل الكمية بين الرفوف"}: ${amountToSend} ${selectedProduct.unit} من ${fromLabel} إلى ${toLabel} (${source.name})`
          : `${result === "queued" ? "حُفظ التحويل للمزامنة" : "تم تحويل الكمية"}: ${amountToSend} ${selectedProduct.unit} من ${source.name} (${fromLabel}) إلى ${targetWarehouse.name} (${toLabel})`;
      setLastStatus(summary);
      toast.success(
        result === "queued"
          ? "حُفظت العملية للمزامنة عند عودة الاتصال"
          : mode === "shelf"
            ? "تم تحويل الكمية بين الرفوف بنجاح"
            : "تم تحويل الكمية بنجاح",
      );
      setAmount("");
      if (result !== "queued") {
        await reload();
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function submitChangeShelf(e: FormEvent) {
    e.preventDefault();
    if (busyRef.current || !canChangeDefaultShelf || !selectedProduct) return;
    const trimmed = newDefaultShelf.trim();
    const nextShelf = trimmed ? trimmed : null;
    if ((selectedProduct.shelf?.trim() || null) === nextShelf) {
      toast.error("الرف الجديد مطابق للرف الحالي");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const { error } = await supabase
        .from("products")
        .update({ shelf: nextShelf, updated_at: new Date().toISOString() })
        .eq("id", selectedProduct.id);

      let queued = false;
      if (error) {
        if (!isTransientNetworkError(error)) {
          throw error;
        }
        const operationId = crypto.randomUUID();
        await enqueueRpc({
          id: operationId,
          name: "save_product_offline",
          args: {
            _operation_id: operationId,
            _id: selectedProduct.id,
            _product: { shelf: nextShelf } as never,
            _attributes: {},
            _balances: [],
          },
        });
        queued = true;
        if (session?.user.id) {
          await patchCachedInventoryRow(session.user.id, "products", selectedProduct.id, {
            shelf: nextShelf,
          });
        }
      }

      const label = nextShelf ? `رف ${nextShelf}` : "بدون رف محدد";
      const summary = queued
        ? `حُفظ تغيير الرف للمزامنة: ${selectedProduct.name} ← ${label}`
        : `تم تغيير الرف الافتراضي للصنف ${selectedProduct.name} إلى ${label}`;
      setLastStatus(summary);
      toast.success(queued ? "حُفظ تغيير الرف للمزامنة" : "تم تحديث الرف الافتراضي بنجاح");
      if (!queued) {
        await reload();
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  if (!canSeeQty && !canChangeDefaultShelf) {
    return (
      <AppShell title="التحويلات وإدارة الرفوف">
        <p className="text-sm text-muted-foreground">
          عرض هذه الشاشة يحتاج صلاحية الكميات أو صلاحية تعديل الرف.
        </p>
      </AppShell>
    );
  }

  const sameLocationError =
    mode === "shelf"
      ? Boolean(from && fromShelf.trim() === toShelf.trim())
      : Boolean(from && to && from === to && fromShelf.trim() === toShelf.trim());

  const tabs: Array<{ id: TransferMode; label: string; icon: typeof Layers; disabled: boolean }> = [
    { id: "shelf", label: "تحويل بين الرفوف", icon: Layers, disabled: !canSeeQty },
    { id: "change_shelf", label: "تغيير الرف الافتراضي", icon: MapPin, disabled: !canSeeShelf },
    { id: "warehouse", label: "تحويل بين المستودعات", icon: Warehouse, disabled: !canSeeQty },
  ];

  return (
    <AppShell title="التحويلات وإدارة الرفوف" roles={["storekeeper"]}>
      <div className="max-w-3xl space-y-4">
        {features.smartTransferBalancer && canSeeQty && warehouses.length >= 2 && (
          <SmartTransferBalancerPanel
            products={products}
            warehouses={warehouses}
            minimums={minimums}
            qty={qty}
            onApplySuggestion={(suggestion) => {
              setMode("warehouse");
              setProduct(suggestion.productId);
              setProductQuery(suggestion.productName);
              setFrom(suggestion.fromWarehouseId);
              setTo(suggestion.toWarehouseId);
              setFromShelf("");
              setToShelf("");
              setAmount(String(suggestion.suggestedQty));
              setLastStatus("");
              toast.info(
                `تم تجهيز اقتراح تحويل ${suggestion.suggestedQty} ${suggestion.unit} من ${suggestion.productName}`,
              );
            }}
          />
        )}
        {/* Mode Switcher */}
        <div
          role="tablist"
          aria-label="نوع عملية التحويل"
          className="grid grid-cols-1 gap-2 rounded-xl bg-card p-1.5 shadow-card sm:grid-cols-3"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                disabled={tab.disabled}
                onClick={() => switchMode(tab.id)}
                className={cn(
                  "flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  tab.disabled && "cursor-not-allowed opacity-50",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Shared Product Picker */}
        <section className="rounded-xl bg-card p-4 shadow-card sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor="transfer-product-search" className="text-sm font-semibold">
              اختيار الصنف
            </Label>
            <BarcodeScanner onDetected={handleBarcodeDetected} />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="transfer-product-search"
                value={productQuery}
                onChange={(e) => setProductQuery(e.target.value)}
                placeholder="ابحث بالاسم أو الكود أو الباركود..."
                className="ps-9 pe-8"
              />
              {productQuery && (
                <button
                  type="button"
                  aria-label="مسح البحث"
                  onClick={() => setProductQuery("")}
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
            <Select value={product} onValueChange={selectProduct}>
              <SelectTrigger aria-label="الصنف المراد تحويله">
                <SelectValue placeholder="اختر الصنف" />
              </SelectTrigger>
              <SelectContent>
                {filteredProducts.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                    {p.code ? ` (${p.code})` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {selectedProduct && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">{selectedProduct.name}</span>
              {selectedProduct.code && <span>كود: {selectedProduct.code}</span>}
              <span>الوحدة: {selectedProduct.unit}</span>
              {canSeeShelf && (
                <span>
                  الرف الافتراضي:{" "}
                  <strong className="text-foreground">
                    {selectedProduct.shelf?.trim() || "غير محدد"}
                  </strong>
                </span>
              )}
            </div>
          )}
        </section>

        {/* Status feedback */}
        {lastStatus && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl border border-success/30 bg-success-soft px-4 py-3 text-sm text-success-foreground dark:text-success"
          >
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{lastStatus}</span>
          </div>
        )}

        {/* Mode 1 & Mode 3: Stock Transfers (same-warehouse shelves OR cross-warehouse) */}
        {(mode === "shelf" || mode === "warehouse") && (
          <form
            onSubmit={submitTransfer}
            className="rounded-xl bg-card p-4 shadow-card sm:p-6 space-y-4"
          >
            <p className="text-sm text-muted-foreground">
              {mode === "shelf"
                ? "انقل الكمية بين رفوف المستودع نفسه بضغطة واحدة. اترك الرف فارغًا للكمية غير الموزعة على رف."
                : "يمكنك نقل الكمية بين مستودعين مع تحديد رف المصدر والوجهة، أو ترك الرف فارغًا للكمية غير الموزعة."}
            </p>

            {/* Warehouse selectors */}
            {mode === "shelf" ? (
              <div className="space-y-1">
                <Label>المستودع</Label>
                <Select
                  value={from}
                  onValueChange={(value) => {
                    setFrom(value);
                    setTo(value);
                    setFromShelf("");
                    setToShelf("");
                    setAmount("");
                  }}
                >
                  <SelectTrigger aria-label="المستودع">
                    <SelectValue placeholder="اختر المستودع" />
                  </SelectTrigger>
                  <SelectContent>
                    {warehouses.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="grid items-end gap-2 sm:grid-cols-[1fr_auto_1fr]">
                <div className="space-y-1">
                  <Label>من مستودع</Label>
                  <Select
                    value={from}
                    onValueChange={(value) => {
                      setFrom(value);
                      setFromShelf("");
                      setAmount("");
                    }}
                  >
                    <SelectTrigger aria-label="مستودع المصدر">
                      <SelectValue placeholder="المصدر" />
                    </SelectTrigger>
                    <SelectContent>
                      {warehouses.map((w) => (
                        <SelectItem key={w.id} value={w.id}>
                          {w.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <ArrowLeftRight
                  className="mb-2.5 hidden size-5 text-muted-foreground sm:block"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <Label>إلى مستودع</Label>
                  <Select
                    value={to}
                    onValueChange={(value) => {
                      setTo(value);
                      setToShelf("");
                    }}
                  >
                    <SelectTrigger aria-label="مستودع الوجهة">
                      <SelectValue placeholder="الوجهة" />
                    </SelectTrigger>
                    <SelectContent>
                      {warehouses.map((w) => (
                        <SelectItem key={w.id} value={w.id}>
                          {w.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}

            {/* Current shelf allocation cards for selected product & source warehouse */}
            {product && from && (
              <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-foreground">
                    توزيع الرصيد في {source?.name ?? "المستودع"}
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    الإجمالي: <strong className="text-foreground">{totalAtSource}</strong> · موزع:{" "}
                    <strong className="text-foreground">{assignedAtSource}</strong> · غير موزع:{" "}
                    <strong className="text-foreground">{unassignedAtSource}</strong>
                  </span>
                </div>

                {canSeeShelf && (sourceShelves.length > 0 || unassignedAtSource > 0) ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {sourceShelves.map((row) => {
                      const active = fromShelf.trim() === row.shelf;
                      return (
                        <div
                          key={row.shelf}
                          className={cn(
                            "flex items-center justify-between gap-2 rounded-lg border p-2.5 text-sm transition-colors",
                            active
                              ? "border-primary bg-primary-soft/60"
                              : "border-border bg-card hover:border-primary/50",
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => setFromShelf(row.shelf)}
                            className="flex flex-1 flex-col items-start text-start"
                          >
                            <span className="font-semibold text-foreground">رف {row.shelf}</span>
                            <span className="text-xs text-muted-foreground tabular-nums">
                              المتاح: {row.quantity} {selectedProduct?.unit ?? ""}
                            </span>
                          </button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setFromShelf(row.shelf);
                              setAmount(String(row.quantity));
                            }}
                          >
                            نقل الكل
                          </Button>
                        </div>
                      );
                    })}
                    {unassignedAtSource > 0 && (
                      <div
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-lg border p-2.5 text-sm transition-colors",
                          fromShelf.trim() === ""
                            ? "border-primary bg-primary-soft/60"
                            : "border-border bg-card hover:border-primary/50",
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => setFromShelf("")}
                          className="flex flex-1 flex-col items-start text-start"
                        >
                          <span className="font-semibold text-foreground">غير موزع على رف</span>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            المتاح: {unassignedAtSource} {selectedProduct?.unit ?? ""}
                          </span>
                        </button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setFromShelf("");
                            setAmount(String(unassignedAtSource));
                          }}
                        >
                          نقل الكل
                        </Button>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    لا توجد كميات متوفرة لهذا الصنف في هذا المستودع.
                  </p>
                )}
              </div>
            )}

            {/* Source & destination shelves */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="transfer-origin-shelf">رف المصدر</Label>
                <Input
                  id="transfer-origin-shelf"
                  list={canSeeShelf ? "transfer-source-shelves" : undefined}
                  value={fromShelf}
                  onChange={(e) => setFromShelf(e.target.value)}
                  placeholder="اتركه فارغًا للكمية غير الموزعة"
                />
                {canSeeShelf && (
                  <datalist id="transfer-source-shelves">
                    {sourceShelves.map((row) => (
                      <option key={row.shelf} value={row.shelf} />
                    ))}
                  </datalist>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="transfer-dest-shelf">رف الوجهة</Label>
                <Input
                  id="transfer-dest-shelf"
                  list={canSeeShelf ? "transfer-dest-shelves" : undefined}
                  value={toShelf}
                  onChange={(e) => setToShelf(e.target.value)}
                  placeholder={mode === "shelf" ? "مثال: B-02" : "اختياري"}
                />
                {canSeeShelf && (
                  <datalist id="transfer-dest-shelves">
                    {destinationShelfSuggestions.map((shelf) => (
                      <option key={shelf} value={shelf} />
                    ))}
                  </datalist>
                )}
              </div>
            </div>

            {canSeeShelf && quickDestinationShelves.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted-foreground">رفوف مقترحة للوجهة:</span>
                {quickDestinationShelves.map((shelf) => (
                  <button
                    key={shelf}
                    type="button"
                    onClick={() => setToShelf(shelf)}
                    className={cn(
                      "rounded-md border px-2 py-0.5 text-xs transition-colors",
                      toShelf.trim() === shelf
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-muted/50 text-foreground hover:border-primary/60",
                    )}
                  >
                    {shelf}
                  </button>
                ))}
              </div>
            )}

            {product && from && (
              <p className="text-sm text-muted-foreground">
                المتوفر في المصدر
                {fromShelf.trim() ? ` على رف ${fromShelf.trim()}` : " غير الموزع على الرفوف"}:{" "}
                <strong className="text-foreground tabular-nums">{availableAtSource}</strong>
              </p>
            )}

            {sameLocationError && (
              <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning-foreground dark:text-warning">
                {mode === "shelf"
                  ? "رف المصدر ورف الوجهة متطابقان. اختر رفًا مختلفًا للوجهة."
                  : "المستودع والرف متطابقان في المصدر والوجهة."}
              </p>
            )}

            <div className="space-y-1">
              <Label htmlFor="transfer-amount">
                الكمية {selectedProduct ? `(${selectedProduct.unit})` : ""}
              </Label>
              <div className="flex gap-2">
                <Input
                  id="transfer-amount"
                  type="number"
                  min="0"
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={!product || !from || availableAtSource <= 0}
                  onClick={() => setAmount(String(availableAtSource))}
                >
                  الكل
                </Button>
              </div>
            </div>

            <Button
              type="submit"
              className="w-full sm:w-auto"
              disabled={
                !canPostTransfer ||
                busy ||
                !product ||
                !from ||
                !destination ||
                sameLocationError ||
                Number(amount) <= 0 ||
                Number(amount) > availableAtSource
              }
            >
              {busy && <Loader2 className="size-4 animate-spin" />}
              {mode === "shelf" ? "تنفيذ النقل بين الرفوف" : "تنفيذ التحويل"}
            </Button>
          </form>
        )}

        {/* Mode 2: Change Product Default Shelf */}
        {mode === "change_shelf" && (
          <form
            onSubmit={submitChangeShelf}
            className="rounded-xl bg-card p-4 shadow-card sm:p-6 space-y-4"
          >
            <p className="text-sm text-muted-foreground">
              غيّر الرف الافتراضي المسجّل للصنف في بطاقة الصنف دون التأثير على أرصدة المخزون أو
              حركاته. لنقل كمية فعلية من رف إلى آخر استخدم تبويب «تحويل بين الرفوف».
            </p>

            {!canChangeDefaultShelf && (
              <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning-foreground dark:text-warning">
                تغيير الرف الافتراضي يتطلب صلاحية تعديل الأصناف (أو تحديث الأسعار) وصلاحية حقل الرف.
              </p>
            )}

            {selectedProduct && (
              <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-muted-foreground">الرف الافتراضي الحالي:</span>
                  <span className="font-semibold text-foreground">
                    {selectedProduct.shelf?.trim() || "غير محدد"}
                  </span>
                </div>
                {productWarehouseShelves.length > 0 && (
                  <div className="space-y-1 border-t border-border pt-2">
                    <span className="text-xs text-muted-foreground">
                      الرفوف التي تحتوي على رصيد حالي لهذا الصنف:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {productWarehouseShelves.map((row) => (
                        <button
                          key={`${row.warehouse_id}:${row.shelf}`}
                          type="button"
                          onClick={() => setNewDefaultShelf(row.shelf)}
                          className="rounded-md border border-border bg-card px-2 py-1 text-xs hover:border-primary"
                        >
                          {row.warehouseName}: <strong>{row.shelf}</strong> ({row.quantity})
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1">
              <Label htmlFor="new-default-shelf">الرف الجديد</Label>
              <div className="flex gap-2">
                <Input
                  id="new-default-shelf"
                  list="all-shelves-list"
                  value={newDefaultShelf}
                  onChange={(e) => setNewDefaultShelf(e.target.value)}
                  placeholder="مثال: A-01 (أو اتركه فارغًا لإزالة الرف)"
                  disabled={!selectedProduct || !canChangeDefaultShelf}
                />
                {newDefaultShelf && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!selectedProduct || !canChangeDefaultShelf}
                    onClick={() => setNewDefaultShelf("")}
                  >
                    مسح
                  </Button>
                )}
              </div>
              <datalist id="all-shelves-list">
                {allShelfSuggestions.map((shelf) => (
                  <option key={shelf} value={shelf} />
                ))}
              </datalist>
            </div>

            {allShelfSuggestions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted-foreground">اختيار سريع:</span>
                {allShelfSuggestions.slice(0, 10).map((shelf) => (
                  <button
                    key={shelf}
                    type="button"
                    disabled={!selectedProduct || !canChangeDefaultShelf}
                    onClick={() => setNewDefaultShelf(shelf)}
                    className={cn(
                      "rounded-md border px-2 py-0.5 text-xs transition-colors",
                      newDefaultShelf.trim() === shelf
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-muted/50 text-foreground hover:border-primary/60",
                      (!selectedProduct || !canChangeDefaultShelf) && "opacity-50",
                    )}
                  >
                    {shelf}
                  </button>
                ))}
              </div>
            )}

            <Button
              type="submit"
              className="w-full sm:w-auto"
              disabled={
                !canChangeDefaultShelf ||
                !selectedProduct ||
                busy ||
                (selectedProduct.shelf?.trim() || "") === newDefaultShelf.trim()
              }
            >
              {busy && <Loader2 className="size-4 animate-spin" />}
              حفظ الرف الجديد
            </Button>
          </form>
        )}
      </div>
    </AppShell>
  );
}

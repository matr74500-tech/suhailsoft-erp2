import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Barcode, Check, Loader2, Lock, Plus, Unlock } from "lucide-react";
import { toast } from "sonner";
import { BarcodeScanner } from "@/components/BarcodeScanner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Category, Unit, Warehouse } from "@/hooks/use-inventory";
import { supabase } from "@/integrations/supabase/client";
import { dedupeDoubleBarcode, normalizeBarcodeScan } from "@/lib/barcode-dedupe";
import { enqueueRpc, sendOrQueueRpc } from "@/lib/offline/rpc-queue";
import { useAuth } from "@/lib/use-auth";
import { errorMessage, isMissingFunction } from "@/lib/utils";
import {
  FIXED_UNITS,
  calculateAllUnitBalances,
  formatUnitBalanceAmount,
  mergeSystemUnits,
} from "@/lib/product-units";

const NONE = "__none";

export interface QuickProductEntryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialBarcode?: string | undefined;
  defaultWarehouseId?: string | undefined;
  categories: Category[];
  warehouses: Warehouse[];
  units: Unit[];
  onSaved?: (productId: string, name: string) => void;
}

export function QuickProductEntryDialog({
  open,
  onOpenChange,
  initialBarcode,
  defaultWarehouseId,
  categories = [],
  warehouses = [],
  units = [],
  onSaved,
}: QuickProductEntryDialogProps) {
  const { canAction, canField } = useAuth();
  const [busy, setBusy] = useState(false);
  const [addedCount, setAddedCount] = useState(0);

  // Sticky defaults kept across consecutive items
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? NONE);
  const [warehouseId, setWarehouseId] = useState(defaultWarehouseId ?? warehouses[0]?.id ?? NONE);
  const systemUnits = mergeSystemUnits(units);
  const [unit, setUnit] = useState<string>(FIXED_UNITS[0].name);
  const [lockShelf, setLockShelf] = useState(true);
  const [shelf, setShelf] = useState("");

  // Per-item fields
  const [barcode, setBarcode] = useState("");
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [cost, setCost] = useState("");
  const [openingQty, setOpeningQty] = useState("1");

  const barcodeRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const lastScannedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (defaultWarehouseId) setWarehouseId(defaultWarehouseId);
    else if (warehouseId === NONE && warehouses[0]?.id) setWarehouseId(warehouses[0].id);
    if (categoryId === NONE && categories[0]?.id) setCategoryId(categories[0].id);
    const cleaned = normalizeBarcodeScan(initialBarcode ?? "");
    setBarcode(cleaned);
    lastScannedRef.current = cleaned || null;
    setName("");
    setPrice("");
    setCost("");
    setOpeningQty("1");
    setAddedCount(0);
    requestAnimationFrame(() => {
      if (cleaned) nameRef.current?.focus();
      else barcodeRef.current?.focus();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialBarcode, defaultWarehouseId]);

  const applyScannedBarcode = useCallback((raw: string) => {
    const clean = dedupeDoubleBarcode(raw, lastScannedRef.current);
    if (!clean) return false;
    const isRepeat = lastScannedRef.current === clean;
    lastScannedRef.current = clean;
    setBarcode(clean);
    if (isRepeat) {
      toast.info("تم مسح هذا الباركود مسبقاً؛ بقي الكود مسجلاً مرة واحدة");
    } else {
      requestAnimationFrame(() => nameRef.current?.focus());
    }
    return true;
  }, []);

  async function saveItem(keepOpen: boolean) {
    if (busy || !canAction("inventory.create")) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      toast.error("أدخل اسم الصنف");
      nameRef.current?.focus();
      return;
    }
    const priceNum = Number(price);
    if (canField("price") && (!Number.isFinite(priceNum) || priceNum <= 0)) {
      toast.error("أدخل سعر بيع صحيحاً أكبر من صفر");
      return;
    }
    const costNum = cost.trim() === "" ? 0 : Number(cost);
    if (canField("cost") && (!Number.isFinite(costNum) || costNum < 0)) {
      toast.error("قيمة التكلفة غير صالحة");
      return;
    }
    const qtyNum = openingQty.trim() === "" ? 0 : Number(openingQty);
    if (!Number.isFinite(qtyNum) || qtyNum < 0) {
      toast.error("الكمية الافتتاحية يجب أن تكون صفراً أو أكبر");
      return;
    }

    const activeWarehouse =
      warehouseId !== NONE ? warehouseId : (defaultWarehouseId ?? warehouses[0]?.id ?? null);
    const activeCategory = categoryId !== NONE ? categoryId : null;
    const cleanBarcode = dedupeDoubleBarcode(barcode, lastScannedRef.current) || null;

    const balanceAllowed = canField("quantity") && canAction("stocktake.adjust");
    const calc = calculateAllUnitBalances(qtyNum, unit || FIXED_UNITS[0].name, systemUnits);
    // Always store the base unit "حبة" when a multi-piece entry unit (e.g. درزن) is chosen
    // so downstream sales and stock checks never double-multiply the already-converted balance.
    const savedProductUnit = calc.entry_factor > 1 ? FIXED_UNITS[0].name : calc.entry_unit;

    const productPayload: Record<string, unknown> = {
      name: trimmedName,
      unit: savedProductUnit,
      ...(canField("barcode") ? { barcode: cleanBarcode } : {}),
      ...(canField("price") ? { price: priceNum } : {}),
      ...(canField("cost") ? { cost: costNum } : {}),
      ...(canField("category_id") ? { category_id: activeCategory } : {}),
      ...(canField("warehouse_id") ? { warehouse_id: activeWarehouse } : {}),
      ...(canField("shelf") && shelf.trim() ? { shelf: shelf.trim() } : {}),
    };

    const openingBalances =
      balanceAllowed && activeWarehouse && calc.base_quantity > 0
        ? [
            {
              warehouse_id: activeWarehouse,
              quantity: calc.base_quantity,
              shelf: canField("shelf") ? shelf.trim() : "",
              entry_unit: calc.entry_unit,
              entry_quantity: calc.entry_quantity,
              entry_factor: calc.entry_factor,
              unit_balances: calc.units.map((u) => ({
                unit_name: u.unit_name,
                factor: u.factor,
                balance: u.balance,
              })),
            },
          ]
        : [];

    setBusy(true);
    const productId = crypto.randomUUID();
    const operationId = crypto.randomUUID();
    try {
      const rpcArgs = {
        _operation_id: operationId,
        _id: productId,
        _product: productPayload,
        _attributes: {},
        _balances: [] as { warehouse_id: string; quantity: number }[],
      };
      const outcome = await sendOrQueueRpc(
        { id: operationId, name: "save_product_offline", args: rpcArgs as never },
        () => supabase.rpc("save_product_offline", rpcArgs as never),
      );
      if (openingBalances.length > 0) {
        const balanceOpId = crypto.randomUUID();
        if (outcome === "queued") {
          await enqueueRpc({
            id: balanceOpId,
            name: "save_product_opening_balances_offline",
            args: {
              _operation_id: balanceOpId,
              _product: productId,
              _balances: openingBalances,
            } as never,
          });
        } else {
          const { error: balError } = await supabase.rpc("save_product_opening_balances", {
            _product: productId,
            _balances: openingBalances,
          } as never);
          if (isMissingFunction(balError)) {
            const legacy = await supabase.rpc("set_initial_stocks", {
              _product: productId,
              _balances: openingBalances.map((b) => ({
                warehouse_id: b.warehouse_id,
                quantity: b.quantity,
              })),
            } as never);
            if (legacy.error) throw new Error(`تعذر حفظ الرصيد الافتتاحي: ${legacy.error.message}`);
          } else if (balError) {
            throw new Error(`تعذر حفظ الرصيد الافتتاحي: ${errorMessage(balError)}`);
          }
        }
      }
      setAddedCount((c) => c + 1);
      onSaved?.(productId, trimmedName);
      toast.success(
        outcome === "queued"
          ? `تم حفظ «${trimmedName}» محلياً للمزامنة`
          : `تمت إضافة «${trimmedName}» بنجاح`,
      );

      if (keepOpen) {
        setBarcode("");
        lastScannedRef.current = null;
        setName("");
        setPrice("");
        setCost("");
        setOpeningQty("1");
        if (!lockShelf) setShelf("");
        requestAnimationFrame(() => barcodeRef.current?.focus());
      } else {
        onOpenChange(false);
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void saveItem(true);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir="rtl"
        className="flex max-w-lg max-h-[min(88dvh,calc(100dvh-1.5rem))] flex-col gap-0 overflow-hidden p-0"
      >
        <DialogHeader className="shrink-0 border-b px-5 py-4">
          <DialogTitle className="flex items-center justify-between gap-2">
            <span>إدخال سريع متتالي</span>
            {addedCount > 0 && (
              <span className="rounded-md bg-success-soft px-2 py-0.5 text-xs font-semibold text-success">
                أُضيف: {addedCount}
              </span>
            )}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {/* Sticky Defaults Row */}
            <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                <Lock className="size-3.5" />
                <span>القيم المثبّتة تلقائياً بين الأصناف المتتالية</span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {canField("category_id") && (
                  <div className="space-y-1">
                    <Label className="text-xs">الفئة</Label>
                    <Select value={categoryId} onValueChange={setCategoryId}>
                      <SelectTrigger className="h-9 bg-card">
                        <SelectValue placeholder="اختر" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE}>بدون فئة</SelectItem>
                        {categories.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                {canField("warehouse_id") && (
                  <div className="space-y-1">
                    <Label className="text-xs">المستودع</Label>
                    <Select value={warehouseId} onValueChange={setWarehouseId}>
                      <SelectTrigger className="h-9 bg-card">
                        <SelectValue placeholder="اختر" />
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
                )}
                {canField("unit") && (
                  <div className="space-y-1">
                    <Label className="text-xs">الوحدة</Label>
                    <Select value={unit} onValueChange={setUnit}>
                      <SelectTrigger className="h-9 bg-card">
                        <SelectValue placeholder="الوحدة" />
                      </SelectTrigger>
                      <SelectContent>
                        {systemUnits.map((u) => (
                          <SelectItem key={u.name} value={u.name}>
                            {u.name}
                            {Number(u.factor) > 1 ? ` (${Number(u.factor)})` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            </div>

            {/* Fast Item Fields */}
            {canField("barcode") && (
              <div className="space-y-1">
                <Label htmlFor="quick-entry-barcode">الباركود (اختياري)</Label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Barcode className="absolute start-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                    <Input
                      id="quick-entry-barcode"
                      ref={barcodeRef}
                      dir="ltr"
                      className="ps-9"
                      placeholder="امسح أو اكتب الباركود"
                      value={barcode}
                      onChange={(e) => {
                        const clean = dedupeDoubleBarcode(e.target.value, lastScannedRef.current);
                        setBarcode(clean);
                        if (!clean) lastScannedRef.current = null;
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          const clean = dedupeDoubleBarcode(barcode, lastScannedRef.current);
                          if (clean) {
                            lastScannedRef.current = clean;
                            setBarcode(clean);
                          }
                          nameRef.current?.focus();
                        }
                      }}
                    />
                  </div>
                  <BarcodeScanner onDetected={applyScannedBarcode} />
                </div>
              </div>
            )}

            <div className="space-y-1">
              <Label htmlFor="quick-entry-name">اسم الصنف *</Label>
              <Input
                id="quick-entry-name"
                ref={nameRef}
                required
                placeholder="مثال: عصير برتقال 1 لتر"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {canField("price") && (
                <div className="space-y-1">
                  <Label htmlFor="quick-entry-price">سعر البيع *</Label>
                  <Input
                    id="quick-entry-price"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    required
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                  />
                </div>
              )}
              {canField("cost") && (
                <div className="space-y-1">
                  <Label htmlFor="quick-entry-cost">التكلفة</Label>
                  <Input
                    id="quick-entry-cost"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={cost}
                    onChange={(e) => setCost(e.target.value)}
                  />
                </div>
              )}
              {canField("quantity") && canAction("stocktake.adjust") && (
                <div className="space-y-1 col-span-2 sm:col-span-1">
                  <Label htmlFor="quick-entry-qty">الكمية الافتتاحية ({unit || "حبة"})</Label>
                  <Input
                    id="quick-entry-qty"
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    value={openingQty}
                    onChange={(e) => setOpeningQty(e.target.value)}
                  />
                </div>
              )}
            </div>

            {(() => {
              if (!canField("quantity") || !canAction("stocktake.adjust")) return null;
              const previewQty = Number(openingQty);
              const previewCalc = calculateAllUnitBalances(
                Number.isFinite(previewQty) && previewQty > 0 ? previewQty : 0,
                unit || FIXED_UNITS[0].name,
                systemUnits,
              );
              if (previewCalc.entry_factor <= 1 || previewCalc.base_quantity <= 0) return null;
              return (
                <p className="rounded-md bg-muted/60 px-3 py-1.5 text-xs font-medium text-muted-foreground">
                  سيُحفظ الرصيد بوحدة الحبة:{" "}
                  <span className="font-semibold text-foreground tabular-nums">
                    {formatUnitBalanceAmount(previewCalc.entry_quantity)} {previewCalc.entry_unit} ={" "}
                    {formatUnitBalanceAmount(previewCalc.base_quantity)} {FIXED_UNITS[0].name}
                  </span>
                </p>
              );
            })()}

            {canField("shelf") && (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="quick-entry-shelf">موقع الرف (اختياري)</Label>
                  <button
                    type="button"
                    onClick={() => setLockShelf((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary"
                  >
                    {lockShelf ? <Lock className="size-3" /> : <Unlock className="size-3" />}
                    <span>{lockShelf ? "مثبّت للصنف التالي" : "غير مثبّت"}</span>
                  </button>
                </div>
                <Input
                  id="quick-entry-shelf"
                  placeholder="مثال: A3"
                  value={shelf}
                  onChange={(e) => setShelf(e.target.value)}
                />
              </div>
            )}
          </div>

          <DialogFooter className="shrink-0 flex-row justify-end gap-2 border-t bg-muted/30 px-5 py-3">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void saveItem(false)}
            >
              <Check className="size-4" />
              حفظ وإغلاق
            </Button>
            <Button type="submit" disabled={busy || !canAction("inventory.create")}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
              حفظ وإضافة التالي
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

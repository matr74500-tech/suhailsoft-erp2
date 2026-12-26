import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus, Trash2, RefreshCw, Loader2, Eye, ShoppingBag, ArrowUpLeft } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { useAuth } from "@/lib/use-auth";
import { errorMessage } from "@/lib/utils";
import { formatMoney } from "@/lib/money";
import { useInventory, type Product } from "@/hooks/use-inventory";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { getRpcQueue, sendOrQueueRpc } from "@/lib/offline/rpc-queue";

import { uniqueChannelName } from "@/lib/realtime";
export const Route = createFileRoute("/purchase_orders")({
  head: () => ({
    meta: [
      { title: "أوامر الشراء والنواقص | نظام المخزون الذكي" },
      {
        name: "description",
        content: "أوامر الشراء والنواقص وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:title", content: "أوامر الشراء والنواقص | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "أوامر الشراء والنواقص وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PurchaseOrdersPage,
});

type Supplier = Tables<"suppliers">;
type PurchaseOrder = Tables<"purchase_orders">;
type PurchaseOrderItem = Tables<"purchase_order_items">;
type OrderLine = { product: Product; quantity: string; unitCost: string };

function PurchaseOrdersPage() {
  const { canAction, canPage, session } = useAuth();
  const { products, warehouses } = useInventory();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [orderItems, setOrderItems] = useState<PurchaseOrderItem[]>([]);
  const [supplierId, setSupplierId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<OrderLine[]>([]);
  const [productToAdd, setProductToAdd] = useState("");
  const [draftId, setDraftId] = useState<string | null>(null);
  const [inspectedOrder, setInspectedOrder] = useState<PurchaseOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const [genBusy, setGenBusy] = useState(false);
  const busyRef = useRef(false);
  const operationRef = useRef<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");

  const loadAll = useCallback(async () => {
    const [supplierResult, orderResult, itemResult] = await Promise.all([
      supabase.from("suppliers").select("*").eq("active", true).order("name"),
      supabase.from("purchase_orders").select("*").order("created_at", { ascending: false }),
      supabase.from("purchase_order_items").select("*"),
    ]);
    if (supplierResult.error) toast.error(`تعذر تحميل الموردين: ${supplierResult.error.message}`);
    else setSuppliers(supplierResult.data ?? []);
    if (orderResult.error) toast.error(`تعذر تحميل أوامر الشراء: ${orderResult.error.message}`);
    else setOrders(orderResult.data ?? []);
    if (itemResult.error) toast.error(`تعذر تحميل تفاصيل الأوامر: ${itemResult.error.message}`);
    else setOrderItems(itemResult.data ?? []);
  }, []);

  useEffect(() => {
    void loadAll();
    const channel = supabase
      .channel(uniqueChannelName("purchase-order-list"))
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "purchase_orders" },
        () => void loadAll(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadAll]);

  const runGeneration = useCallback(
    async (silent = false) => {
      if (!canAction("purchase_orders.manage")) return;
      setGenBusy(true);
      try {
        const { data, error } = await supabase.rpc("generate_purchase_orders");
        if (error) {
          if (!silent) toast.error(`تعذر توليد أوامر الشراء: ${error.message}`);
          return;
        }
        const res = (data ?? {}) as { drafts?: number; submitted?: number };
        const drafts = res.drafts ?? 0;
        const submitted = res.submitted ?? 0;
        if (drafts > 0 || submitted > 0) {
          toast.success(`تم توليد ${drafts} طلب شراء وتسجيل ${submitted} بحالة «مرسل» تلقائيًا`);
          await loadAll();
        }
      } catch (error) {
        if (!silent) toast.error(`تعذر الاتصال لتوليد أوامر الشراء: ${errorMessage(error)}`);
      } finally {
        setGenBusy(false);
      }
    },
    [canAction, loadAll],
  );

  function addProduct() {
    const product = products.find((item) => item.id === productToAdd);
    if (!product) return;
    setLines((items) =>
      items.some((item) => item.product.id === product.id)
        ? items
        : [...items, { product, quantity: "1", unitCost: String(product.cost) }],
    );
    setProductToAdd("");
  }

  async function saveDraft(): Promise<{ id: string; pending: boolean } | null> {
    if (
      !supplierId?.trim() ||
      !warehouseId?.trim() ||
      warehouseId === "undefined" ||
      warehouseId === "null" ||
      !lines.length
    ) {
      toast.error("اختر المورد والمستودع وأضف صنفاً واحداً على الأقل");
      return null;
    }
    const items = lines.map((line) => ({
      product_id: line.product.id,
      quantity: Number(line.quantity),
      unit_cost: Number(line.unitCost),
    }));
    if (
      items.some(
        (item) =>
          !Number.isFinite(item.quantity) ||
          item.quantity <= 0 ||
          !Number.isFinite(item.unit_cost) ||
          item.unit_cost < 0,
      )
    ) {
      toast.error("تحقق من الكميات والتكاليف المدخلة");
      return null;
    }
    const operationId = (operationRef.current ??= draftId ?? crypto.randomUUID());
    const safeSupplierId = supplierId?.trim() || "";
    const safeWarehouseId = warehouseId?.trim() || "";
    const args = {
      _id: operationId,
      _supplier_id: safeSupplierId,
      _warehouse: safeWarehouseId,
      _notes: notes.trim() || "",
      _items: items,
    };
    const pending = (await getRpcQueue()).find((item) => item.id === operationId);
    if (pending) {
      if (
        !session?.user.id ||
        pending.ownerId !== session.user.id ||
        pending.status === "manual" ||
        pending.conflict
      ) {
        throw new Error("راجع أمر الشراء المعلّق في شاشة المزامنة");
      }
      toast.info("توجد مسودة محفوظة بانتظار المزامنة؛ انتظر تأكيدها قبل تعديلها أو إرسالها");
      return null;
    }
    const result = await sendOrQueueRpc(
      { id: operationId, name: "save_purchase_order_draft_offline", args },
      () => supabase.rpc("save_purchase_order_draft_offline", args),
    );
    setDraftId(operationId);
    return { id: operationId, pending: result === "queued" };
  }

  async function runOrderOperation(work: () => Promise<void>) {
    if (busyRef.current || !canAction("purchase_orders.manage")) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await work();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function handleSave(event: FormEvent) {
    event.preventDefault();
    return runOrderOperation(async () => {
      const saved = await saveDraft();
      if (!saved) return;
      if (saved.pending) toast.success("حُفظت المسودة على هذا الجهاز بانتظار المزامنة");
      else {
        toast.success("تم حفظ الأمر كمسودة");
        await loadAll();
      }
    });
  }

  function submitOrder() {
    return runOrderOperation(async () => {
      const saved = await saveDraft();
      if (!saved) return;
      if (saved.pending) {
        toast.info("حُفظت المسودة محليًا. سجّل الإرسال بعد تأكيد المزامنة.");
        return;
      }
      const { error } = await supabase.rpc("submit_purchase_order", { _id: saved.id });
      if (error) {
        const { data } = await supabase
          .from("purchase_orders")
          .select("status")
          .eq("id", saved.id)
          .maybeSingle();
        if (data?.status !== "ordered") {
          toast.error(`تعذر تأكيد الإرسال؛ راجع حالة المسودة قبل المحاولة مجددًا: ${error.message}`);
          await loadAll();
          return;
        }
      }
      toast.success("تم تسجيل أمر الشراء بحالة «مرسل للمورد»");
      closeDraft();
      await loadAll();
    });
  }

  function receiveOrder(id: string) {
    if (!canAction("purchases.post")) return;
    return runOrderOperation(async () => {
      const { error } = await supabase.rpc("receive_purchase_order", { _id: id });
      if (error) throw error;
      toast.success("تم استلام الطلب وإنشاء فاتورة الشراء وتحديث المخزون");
      await loadAll();
    });
  }

  function closeDraft() {
    operationRef.current = null;
    setDraftId(null);
    setLines([]);
    setNotes("");
  }

  async function loadDraft(order: PurchaseOrder) {
    if (busyRef.current) return;
    const savedItems = orderItems.filter((item) => item.order_id === order.id);
    if (!savedItems.length) {
      toast.error("لا توجد أصناف محفوظة في هذا الأمر");
      return;
    }
    const restored: OrderLine[] = [];
    for (const item of savedItems) {
      const product = products.find((candidate) => candidate.id === item.product_id);
      if (!product) {
        toast.error(`تعذر استعادة الأمر: الصنف ${item.product_id} غير متاح بصلاحياتك`);
        return;
      }
      restored.push({ product, quantity: String(item.quantity), unitCost: String(item.unit_cost) });
    }
    operationRef.current = order.id;
    setDraftId(order.id);
    setSupplierId(order.supplier_id);
    setWarehouseId(order.warehouse_id);
    setNotes(order.notes ?? "");
    setLines(restored);
    toast.success(`تم فتح المسودة #${order.number}`);
  }

  const statusLabels: Record<string, string> = {
    draft: "مسودة",
    ordered: "مرسل للمورد",
    received: "مستلم",
    cancelled: "ملغي",
  };

  const visibleOrders = orders.filter(
    (order) => statusFilter === "all" || order.status === statusFilter,
  );

  return (
    <AppShell title="أوامر الشراء والنواقص">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-card p-4 shadow-card">
          <div className="flex-1">
            <div className="font-bold">التوريد التلقائي</div>
            <p className="text-xs text-muted-foreground">
              توليد طلبات شراء حسب الأصناف التي بلغت حد الطلب، ثم تسجيلها بحالة «مرسل» أو إبقاؤها
              كمسودة حسب إعداد المورد. لا ترسل هذه العملية رسالة للمورد.
            </p>
          </div>
          <Button
            type="button"
            onClick={() => void runGeneration(false)}
            disabled={genBusy || !canAction("purchase_orders.manage")}
          >
            {genBusy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}{" "}
            توليد طلبات الشراء
          </Button>
        </div>
        <form onSubmit={handleSave} className="rounded-xl bg-card p-5 shadow-card space-y-4">
          <h2 className="font-bold">{draftId ? "تعديل مسودة أمر الشراء" : "إنشاء أمر شراء"}</h2>
          <p className="text-sm text-muted-foreground">
            يسجّل النظام حالة الإرسال. تواصل مع المورد بالطريقة المتفق عليها معه.
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1">
              <Label>المورد</Label>
              <Select value={supplierId} onValueChange={setSupplierId}>
                <SelectTrigger>
                  <SelectValue placeholder="اختر المورد" />
                </SelectTrigger>
                <SelectContent>
                  {suppliers.map((supplier) => (
                    <SelectItem key={supplier.id} value={supplier.id}>
                      {supplier.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>المستودع المستلم</Label>
              <Select value={warehouseId} onValueChange={setWarehouseId}>
                <SelectTrigger>
                  <SelectValue placeholder="اختر المستودع" />
                </SelectTrigger>
                <SelectContent>
                  {warehouses.map((warehouse) => (
                    <SelectItem key={warehouse.id} value={warehouse.id}>
                      {warehouse.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex gap-2">
            <Select value={productToAdd} onValueChange={setProductToAdd}>
              <SelectTrigger className="flex-1">
                <SelectValue placeholder="اختر صنفاً لإضافته" />
              </SelectTrigger>
              <SelectContent>
                {products.map((product) => (
                  <SelectItem key={product.id} value={product.id}>
                    {product.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button type="button" variant="outline" onClick={addProduct} disabled={!productToAdd}>
              <Plus className="size-4 ml-1" /> إضافة صنف
            </Button>
          </div>
          <div className="divide-y rounded-lg border">
            {lines.map((line, index) => (
              <div
                key={line.product.id}
                className="grid items-center gap-2 p-3 sm:grid-cols-[1fr_130px_150px_auto]"
              >
                <strong>{line.product.name}</strong>
                <Input
                  aria-label={`كمية ${line.product.name}`}
                  type="number"
                  min="0.01"
                  step="any"
                  value={line.quantity}
                  onChange={(event) =>
                    setLines((items) =>
                      items.map((item, row) =>
                        row === index ? { ...item, quantity: event.target.value } : item,
                      ),
                    )
                  }
                />
                <Input
                  aria-label={`تكلفة ${line.product.name}`}
                  type="number"
                  min="0"
                  step="any"
                  value={line.unitCost}
                  onChange={(event) =>
                    setLines((items) =>
                      items.map((item, row) =>
                        row === index ? { ...item, unitCost: event.target.value } : item,
                      ),
                    )
                  }
                />
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label="حذف الصنف"
                  onClick={() => setLines((items) => items.filter((_, row) => row !== index))}
                >
                  <Trash2 className="size-4 text-destructive" />
                </Button>
              </div>
            ))}
            {!lines.length && (
              <p className="p-5 text-center text-sm text-muted-foreground">
                أضف الأصناف الناقصة إلى الأمر.
              </p>
            )}
          </div>
          <div className="space-y-1">
            <Label htmlFor="purchase-order-notes">ملاحظات</Label>
            <Input
              id="purchase-order-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              variant="outline"
              disabled={busy || !canAction("purchase_orders.manage")}
            >
              حفظ كمسودة
            </Button>
            <Button
              type="button"
              onClick={submitOrder}
              disabled={busy || !canAction("purchase_orders.manage")}
            >
              {busy ? "جارٍ الحفظ…" : "حفظ وتسجيل الإرسال"}
            </Button>
            {draftId && (
              <Button type="button" variant="ghost" disabled={busy} onClick={closeDraft}>
                إلغاء المسودة الحالية
              </Button>
            )}
          </div>
        </form>

        <section className="rounded-xl bg-card shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
            <h2 className="font-bold">متابعة أوامر الشراء</h2>
            <div className="flex items-center gap-2">
              <Label htmlFor="purchase-order-status">الحالة</Label>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger id="purchase-order-status" className="min-w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">كل الحالات</SelectItem>
                  {Object.entries(statusLabels).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="divide-y">
            {visibleOrders.map((order) => (
              <div
                key={order.id}
                role="button"
                tabIndex={0}
                onClick={() => setInspectedOrder(order)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setInspectedOrder(order);
                  }
                }}
                className="flex flex-wrap items-center gap-3 p-4 text-sm transition-colors hover:bg-muted/40 cursor-pointer"
              >
                <strong>أمر #{order.number}</strong>
                <span className="flex-1">
                  {suppliers.find((supplier) => supplier.id === order.supplier_id)?.name ?? "مورد"}
                </span>
                <span>
                  {warehouses.find((warehouse) => warehouse.id === order.warehouse_id)?.name ??
                    "مستودع"}
                </span>
                <span className="rounded-md border border-border bg-muted/60 px-2.5 py-0.5 text-xs font-medium">
                  {statusLabels[order.status] ?? order.status}
                </span>
                {order.status === "draft" && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || !products.length}
                    onClick={(e) => {
                      e.stopPropagation();
                      void loadDraft(order);
                    }}
                  >
                    فتح المسودة
                  </Button>
                )}
                {order.status === "ordered" && (
                  <Button
                    size="sm"
                    disabled={
                      busy || !canAction("purchase_orders.manage") || !canAction("purchases.post")
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      void receiveOrder(order.id);
                    }}
                  >
                    استلام وإضافة للمخزون
                  </Button>
                )}
                {(order.status === "draft" || order.status === "ordered") &&
                  canPage("purchases") &&
                  canAction("purchases.post") && (
                    <Button
                      asChild
                      size="sm"
                      variant="outline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Link to="/purchases" search={{ poId: order.id }}>
                        <ShoppingBag className="size-3.5 me-1" />
                        فاتورة مشتريات
                      </Link>
                    </Button>
                  )}
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-8 shrink-0"
                  aria-label={`معاينة أمر #${order.number}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setInspectedOrder(order);
                  }}
                >
                  <Eye className="size-4 text-muted-foreground" />
                </Button>
                <div className="basis-full text-xs text-muted-foreground">
                  {orderItems
                    .filter((item) => item.order_id === order.id)
                    .map(
                      (item) =>
                        `${products.find((product) => product.id === item.product_id)?.name ?? "صنف"} × ${Number(item.quantity)} (تكلفة ${Number(item.unit_cost)})`,
                    )
                    .join(" · ")}
                </div>
              </div>
            ))}
            {visibleOrders.length === 0 && (
              <p className="p-8 text-center text-muted-foreground">
                لا توجد أوامر شراء مطابقة للحالة المحددة.
              </p>
            )}
          </div>
        </section>
      </div>

      {/* Slide-Over Purchase Order Quick Inspector */}
      <Sheet
        open={Boolean(inspectedOrder)}
        onOpenChange={(open) => !open && setInspectedOrder(null)}
      >
        <SheetContent side="left" className="w-full overflow-y-auto sm:max-w-md" dir="rtl">
          <SheetHeader>
            <SheetTitle>أمر شراء #{inspectedOrder?.number}</SheetTitle>
            <SheetDescription>
              {suppliers.find((s) => s.id === inspectedOrder?.supplier_id)?.name ?? "مورد"} ·{" "}
              {warehouses.find((w) => w.id === inspectedOrder?.warehouse_id)?.name ?? "مستودع"}
            </SheetDescription>
          </SheetHeader>
          {inspectedOrder &&
            (() => {
              const items = orderItems.filter((item) => item.order_id === inspectedOrder.id);
              const poTotal = items.reduce(
                (s, item) => s + Number(item.quantity) * Number(item.unit_cost),
                0,
              );
              return (
                <div className="mt-4 space-y-4 text-sm">
                  <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border bg-muted/30 p-3">
                    <div>
                      <div className="text-xs text-muted-foreground">الحالة</div>
                      <div className="mt-0.5 font-bold">
                        {statusLabels[inspectedOrder.status] ?? inspectedOrder.status}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">التكلفة التقديرية</div>
                      <div className="mt-0.5 text-base font-bold text-primary tabular-nums">
                        {formatMoney(poTotal)}
                      </div>
                    </div>
                  </div>
                  <div className="overflow-hidden rounded-lg border border-border">
                    <table className="w-full text-xs [&_th]:bg-muted/50 [&_th]:px-2.5 [&_th]:py-2 [&_th]:text-start [&_td]:px-2.5 [&_td]:py-2">
                      <thead>
                        <tr className="border-b border-border">
                          <th>الصنف</th>
                          <th className="text-end">الكمية</th>
                          <th className="text-end">التكلفة</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {items.map((item) => (
                          <tr key={item.id}>
                            <td className="font-medium">
                              {products.find((p) => p.id === item.product_id)?.name ?? "صنف"}
                            </td>
                            <td className="text-end tabular-nums">{Number(item.quantity)}</td>
                            <td className="text-end font-semibold tabular-nums">
                              {formatMoney(Number(item.unit_cost))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                    {canPage("purchases") && canAction("purchases.post") && (
                      <Button asChild size="sm" className="flex-1">
                        <Link to="/purchases" search={{ poId: inspectedOrder.id }}>
                          <ShoppingBag className="size-3.5 me-1.5" />
                          تحويل لفاتورة مشتريات
                          <ArrowUpLeft className="size-3.5 ms-1" />
                        </Link>
                      </Button>
                    )}
                    {inspectedOrder.status === "ordered" &&
                      canAction("purchase_orders.manage") &&
                      canAction("purchases.post") && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            const id = inspectedOrder.id;
                            setInspectedOrder(null);
                            void receiveOrder(id);
                          }}
                        >
                          استلام مباشر للمخزون
                        </Button>
                      )}
                  </div>
                </div>
              );
            })()}
        </SheetContent>
      </Sheet>
    </AppShell>
  );
}

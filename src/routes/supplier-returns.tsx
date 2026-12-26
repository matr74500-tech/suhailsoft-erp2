import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Search, RotateCcw, Loader2, Truck, RefreshCw, Eye } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/lib/use-auth";
import { useInventory } from "@/hooks/use-inventory";
import { matchesSearch } from "@/lib/arabic";
import { searchRecordId } from "@/lib/dashboard-search";
import { formatMoney } from "@/lib/money";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { enqueueRpc, isTransientNetworkError } from "@/lib/offline/rpc-queue";
import { uniqueChannelName } from "@/lib/realtime";
import { errorMessage } from "@/lib/utils";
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { TableSkeleton } from "@/components/ui/table-skeleton";

export const Route = createFileRoute("/supplier-returns")({
  validateSearch: (search: Record<string, unknown>): { invoiceId?: string | undefined } => ({
    invoiceId: searchRecordId(search["invoiceId"]),
  }),
  head: () => ({
    meta: [
      {
        title: "إرجاع المشتريات للموردين | نظام المخزون الذكي",
      },
      {
        name: "description",
        content: "إرجاع أصناف من فواتير المشتريات إلى الموردين، وتحديث المخزون وتسجيل المردودات.",
      },
    ],
  }),
  component: SupplierReturnsPage,
});

type PurchaseInvoice = Tables<"purchase_invoices">;
type PurchaseItem = Tables<"purchase_items">;
type SupplierReturn = Tables<"supplier_returns">;
type SupplierReturnItem = Tables<"supplier_return_items">;
type Supplier = Tables<"suppliers">;

type ReturnLine = {
  purchaseItemId: string;
  productId: string;
  name: string;
  unitCost: number;
  purchasedQty: number;
  returnQty: string;
};

function fmtDate(value: string | null): string {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleString("ar", { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return value;
  }
}

function SupplierReturnsPage() {
  const { invoiceId } = Route.useSearch();
  const { canAction, session } = useAuth();
  const { products, warehouses } = useInventory();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [invoices, setInvoices] = useState<PurchaseInvoice[]>([]);
  const [invoiceItems, setInvoiceItems] = useState<PurchaseItem[]>([]);
  const [selectedInvoice, setSelectedInvoice] = useState<PurchaseInvoice | null>(null);
  const [lines, setLines] = useState<ReturnLine[]>([]);
  const [warehouseId, setWarehouseId] = useState("");
  const [notes, setNotes] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [returnsList, setReturnsList] = useState<SupplierReturn[]>([]);
  const [inspectedReturn, setInspectedReturn] = useState<SupplierReturn | null>(null);
  const [inspectedReturnItems, setInspectedReturnItems] = useState<SupplierReturnItem[]>([]);
  const [inspectorLoading, setInspectorLoading] = useState(false);
  const submittingRef = useRef(false);
  const prefilledInvoiceRef = useRef<string | null>(null);
  const currentUserRef = useRef(session?.user.id);
  currentUserRef.current = session?.user.id;
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [supResult, invResult, itemResult, retResult] = await Promise.all([
        supabase.from("suppliers").select("*").eq("active", true).order("name"),
        supabase
          .from("purchase_invoices")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(100),
        supabase.from("purchase_items").select("*"),
        supabase
          .from("supplier_returns")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(100),
      ]);
      if (supResult.error) toast.error(`تعذر تحميل الموردين: ${supResult.error.message}`);
      else setSuppliers(supResult.data ?? []);
      if (invResult.error) toast.error(`تعذر تحميل فواتير المشتريات: ${invResult.error.message}`);
      else setInvoices(invResult.data ?? []);
      if (itemResult.error) toast.error(`تعذر تحميل أصناف المشتريات: ${itemResult.error.message}`);
      else setInvoiceItems(itemResult.data ?? []);
      if (retResult.error) toast.error(`تعذر تحميل المرتجعات: ${retResult.error.message}`);
      else setReturnsList(retResult.data ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
    const channel = supabase
      .channel(uniqueChannelName("supplier-returns-list"))
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "supplier_returns" },
        () => void loadAll(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadAll]);

  const selectedInvoiceItems = useMemo(() => {
    if (!selectedInvoice) return [];
    return invoiceItems.filter((item) => item.invoice_id === selectedInvoice.id);
  }, [selectedInvoice, invoiceItems]);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  useEffect(() => {
    if (!selectedInvoice) {
      setLines([]);
      return;
    }
    const built: ReturnLine[] = selectedInvoiceItems.map((item) => {
      const product = productMap.get(item.product_id);
      return {
        purchaseItemId: item.id,
        productId: item.product_id,
        name: product?.name ?? item.product_id,
        unitCost: Number(item.cost),
        purchasedQty: Number(item.quantity),
        returnQty: "",
      };
    });
    setLines(built);
  }, [selectedInvoice, selectedInvoiceItems, productMap]);

  useEffect(() => {
    if (!invoiceId || !invoices.length || prefilledInvoiceRef.current === invoiceId) return;
    const match = invoices.find((inv) => inv.id === invoiceId);
    if (!match) return;
    prefilledInvoiceRef.current = invoiceId;
    setSelectedInvoice(match);
    if (match.warehouse_id && warehouses.some((w) => w.id === match.warehouse_id)) {
      setWarehouseId(match.warehouse_id);
    }
  }, [invoiceId, invoices, warehouses]);

  useEffect(() => {
    if (!inspectedReturn) {
      setInspectedReturnItems([]);
      return;
    }
    let active = true;
    setInspectorLoading(true);
    setInspectedReturnItems([]);
    void supabase
      .from("supplier_return_items")
      .select("*")
      .eq("supplier_return_id", inspectedReturn.id)
      .order("id")
      .then(({ data }) => {
        if (!active) return;
        setInspectorLoading(false);
        setInspectedReturnItems(data ?? []);
      });
    return () => {
      active = false;
    };
  }, [inspectedReturn]);

  const filteredInvoices = useMemo(
    () =>
      invoices.filter((inv) => matchesSearch([String(inv.number), inv.supplier, inv.id], query)),
    [invoices, query],
  );

  const filteredReturns = useMemo(
    () =>
      returnsList.filter((ret) => {
        const supName = suppliers.find((s) => s.id === ret.supplier_id)?.name ?? "";
        const whName = warehouses.find((w) => w.id === ret.warehouse_id)?.name ?? "";
        return matchesSearch([String(ret.number), supName, whName, ret.notes], query);
      }),
    [returnsList, suppliers, warehouses, query],
  );

  const returnsTotalCost = useMemo(
    () => filteredReturns.reduce((sum, r) => sum + Number(r.total_cost ?? 0), 0),
    [filteredReturns],
  );

  const updateLine = (purchaseItemId: string, patch: Partial<ReturnLine>) => {
    setLines((prev) =>
      prev.map((l) => (l.purchaseItemId === purchaseItemId ? { ...l, ...patch } : l)),
    );
  };

  const includedLines = lines.filter((l) => Number(l.returnQty) > 0);
  const overReturn = includedLines.some((l) => Number(l.returnQty) > l.purchasedQty);
  const totalCost = includedLines.reduce((sum, l) => sum + Number(l.returnQty) * l.unitCost, 0);

  const resolveSupplierId = (invoice: PurchaseInvoice): string => {
    if (!invoice.supplier) return "";
    const match = suppliers.find((s) => s.name === invoice.supplier);
    return match?.id ?? "";
  };

  const submit = async () => {
    if (submittingRef.current) return;
    if (!canAction("purchases.post")) {
      toast.error("ليس لديك صلاحية اعتماد إرجاع المشتريات");
      return;
    }
    if (!selectedInvoice) {
      toast.error("اختر فاتورة مشتريات أولاً");
      return;
    }
    if (!includedLines.length) {
      toast.error("أدخل كمية مرتجعة لصنف واحد على الأقل");
      return;
    }
    if (overReturn) {
      toast.error("كمية الإرجاع أكبر من الكمية المشتراة لأحد الأصناف");
      return;
    }
    if (!warehouseId || !warehouses.some((w) => w.id === warehouseId)) {
      toast.error("اختر مستودع الإرجاع");
      return;
    }

    const operationId = crypto.randomUUID();
    const returnNumber = Date.now();
    const supplierId = resolveSupplierId(selectedInvoice);
    const returnRow = {
      number: returnNumber,
      status: "posted",
      supplier_id: supplierId,
      warehouse_id: warehouseId,
      total_cost: totalCost,
      notes: notes.trim() || null,
      created_by: session?.user.id ?? null,
    };

    const offlineArgs = {
      ...returnRow,
      _items: includedLines.map((l) => ({
        product_id: l.productId,
        quantity: Number(l.returnQty),
        unit_cost: l.unitCost,
      })),
    };

    submittingRef.current = true;
    setBusy(true);
    try {
      if (!navigator.onLine) {
        await enqueueRpc({
          id: operationId,
          name: "save_supplier_return_offline",
          args: offlineArgs as never,
        });
        toast.success("تم حفظ المرتجع محليًا وستتم مزامنته عند عودة الاتصال");
        resetBuilder();
        return;
      }

      const { error: retError, data: retData } = await supabase
        .from("supplier_returns")
        .insert(returnRow)
        .select("id")
        .single();

      if (retError) {
        if (/network|fetch|offline|failed/i.test(retError.message)) {
          await enqueueRpc({
            id: operationId,
            name: "save_supplier_return_offline",
            args: offlineArgs as never,
          });
          toast.success("تعذر الاتصال؛ حُفظ المرتجع للمزامنة");
          resetBuilder();
          return;
        }
        toast.error(`تعذر اعتماد المرتجع: ${retError.message}`);
        return;
      }

      const returnId = retData?.id;
      if (!returnId) {
        toast.error("تعذر استلام معرف المرتجع بعد الإنشاء");
        return;
      }

      const itemsRows = includedLines.map((l) => ({
        supplier_return_id: returnId,
        product_id: l.productId,
        quantity: Number(l.returnQty),
        unit_cost: l.unitCost,
      }));

      const { error: itemsError } = await supabase.from("supplier_return_items").insert(itemsRows);

      if (itemsError) {
        toast.error(`تم إنشاء المرتجع لكن تعذر حفظ أصنافه: ${itemsError.message}`);
        return;
      }

      toast.success("تم اعتماد إرجاع المشتريات وتحديث السجلات");
      resetBuilder();
      void loadAll();
    } catch (error) {
      if (!mountedRef.current) return;
      if (isTransientNetworkError(error)) {
        await enqueueRpc({
          id: operationId,
          name: "save_supplier_return_offline",
          args: {
            ...returnRow,
            _items: includedLines.map((l) => ({
              product_id: l.productId,
              quantity: Number(l.returnQty),
              unit_cost: l.unitCost,
            })),
          } as never,
        });
        toast.success("انقطع الاتصال؛ حُفظ المرتجع للمزامنة");
        resetBuilder();
        return;
      }
      toast.error(`تعذر اعتماد المرتجع: ${errorMessage(error)}`);
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  };

  const resetBuilder = () => {
    setSelectedInvoice(null);
    setWarehouseId("");
    setLines([]);
    setNotes("");
  };

  useEffect(() => {
    const onShortcut = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key === "Enter" &&
        !busy &&
        selectedInvoice &&
        includedLines.length > 0 &&
        !overReturn &&
        Boolean(warehouseId) &&
        canAction("purchases.post")
      ) {
        e.preventDefault();
        void submit();
      }
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  });

  if (loading) {
    return (
      <div className="flex h-[40vh] items-center justify-center">
        <div className="flex flex-col items-center gap-2 text-muted-foreground">
          <Loader2 className="h-8 w-8 animate-spin" />
          <p>جاري التحميل...</p>
        </div>
      </div>
    );
  }

  return (
    <AppShell title="إرجاع المشتريات للموردين">
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-56">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              aria-label="بحث في فواتير المشتريات والمرتجعات"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="بحث برقم الفاتورة أو اسم المورد أو رقم المرتجع…"
              className="ps-9"
            />
          </div>
          <Button type="button" variant="outline" onClick={() => void loadAll()} disabled={busy}>
            <RefreshCw className="size-4 me-1" /> تحديث
          </Button>
        </div>

        <div className="grid lg:grid-cols-2 gap-4">
          <div className="rounded-xl bg-card shadow-card">
            <div className="flex items-center gap-2 p-4 border-b font-bold">
              <Truck className="size-5 text-primary" /> فواتير المشتريات
              <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                {filteredInvoices.length}
              </span>
            </div>
            <div className="divide-y max-h-[55vh] overflow-y-auto">
              {filteredInvoices.map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setSelectedInvoice(inv);
                    if (inv.warehouse_id && warehouses.some((w) => w.id === inv.warehouse_id)) {
                      setWarehouseId(inv.warehouse_id);
                    }
                  }}
                  className={`flex w-full items-center justify-between gap-2 p-3 text-start text-sm hover:bg-accent ${
                    selectedInvoice?.id === inv.id ? "bg-accent" : ""
                  }`}
                >
                  <span>
                    <span className="font-semibold">فاتورة #{inv.number}</span>{" "}
                    <span className="text-muted-foreground">
                      — {inv.supplier ?? "مورد غير محدد"}
                    </span>
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    {fmtDate(inv.created_at)} · {Number(inv.total).toLocaleString("ar")}
                  </span>
                </button>
              ))}
              {!filteredInvoices.length && (
                <div className="p-6 text-center text-sm text-muted-foreground">
                  لا توجد فواتير مشتريات مطابقة
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-card shadow-card p-4">
            {selectedInvoice ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-bold">إرجاع من فاتورة #{selectedInvoice.number}</div>
                    <div className="text-xs text-muted-foreground">
                      {selectedInvoice.supplier ?? "مورد غير محدد"} ·{" "}
                      {Number(selectedInvoice.total).toLocaleString("ar")}
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" onClick={resetBuilder} disabled={busy}>
                    إلغاء
                  </Button>
                </div>

                <div className="overflow-x-auto">
                  {selectedInvoiceItems.length === 0 && (
                    <p className="p-4 text-center text-sm text-muted-foreground">
                      لا توجد أصناف في هذه الفاتورة
                    </p>
                  )}
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-start text-muted-foreground border-b">
                        <th className="p-2">الصنف</th>
                        <th className="p-2">المشترى</th>
                        <th className="p-2">الإرجاع</th>
                        <th className="p-2">التكلفة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedInvoiceItems.map((item) => {
                        const line = lines.find((l) => l.purchaseItemId === item.id);
                        return (
                          <tr key={item.id} className="border-b last:border-0">
                            <td className="p-2">
                              <div className="max-w-40 truncate">
                                {productMap.get(item.product_id)?.name ?? item.product_id}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                تكلفة الشراء: {Number(item.cost).toLocaleString("ar")}
                              </div>
                            </td>
                            <td className="p-2">{Number(item.quantity)}</td>
                            <td className="p-2">
                              <Input
                                type="number"
                                min={0}
                                max={Number(item.quantity)}
                                value={line?.returnQty ?? ""}
                                disabled={busy}
                                onChange={(e) => updateLine(item.id, { returnQty: e.target.value })}
                                className="w-20"
                              />
                            </td>
                            <td className="p-2">{Number(item.cost).toLocaleString("ar")}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-end gap-3">
                  <div className="space-y-1">
                    <Label>المستودع</Label>
                    <Select value={warehouseId} onValueChange={setWarehouseId} disabled={busy}>
                      <SelectTrigger className="w-48">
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
                  <div className="space-y-1">
                    <Label>ملاحظات</Label>
                    <Input
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      disabled={busy}
                      placeholder="ملاحظات الإرجاع"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>الإجمالي المتوقع</Label>
                    <p className="text-sm font-medium">{totalCost.toLocaleString("ar")}</p>
                  </div>
                </div>

                <div className="mt-4">
                  <Button
                    onClick={submit}
                    disabled={
                      busy ||
                      !includedLines.length ||
                      overReturn ||
                      !warehouseId ||
                      !canAction("purchases.post")
                    }
                  >
                    {busy ? "جارٍ الاعتماد..." : "اعتماد إرجاع المشتريات"}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-muted-foreground">
                <p className="text-sm">اختر فاتورة مشتريات لبدء الإرجاع</p>
              </div>
            )}
          </div>
        </div>

        <section className="rounded-xl bg-card shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2 p-4 border-b">
            <div className="flex items-center gap-2 font-bold">
              <RotateCcw className="size-5 text-primary" /> المرتجعات المسجلة
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
              <span>{filteredReturns.length} مرتجع</span>
              <span>
                إجمالي التكلفة:{" "}
                <strong className="text-foreground">{formatMoney(returnsTotalCost)}</strong>
              </span>
            </div>
          </div>
          <div className="divide-y max-h-[50vh] overflow-y-auto">
            {filteredReturns.map((ret) => (
              <div
                key={ret.id}
                role="button"
                tabIndex={0}
                onClick={() => setInspectedReturn(ret)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setInspectedReturn(ret);
                  }
                }}
                className="flex flex-wrap items-center gap-3 p-4 text-sm hover:bg-muted/35 transition-colors cursor-pointer"
              >
                <strong className="tabular-nums">مردود #{ret.number}</strong>
                <span className="flex-1 min-w-36">
                  {suppliers.find((s) => s.id === ret.supplier_id)?.name ?? "مورد"}
                </span>
                <span className="text-muted-foreground">
                  {warehouses.find((w) => w.id === ret.warehouse_id)?.name ?? "مستودع"}
                </span>
                <span className="rounded-md bg-muted px-2.5 py-0.5 text-xs font-medium">
                  {ret.status === "posted" ? "معتمد" : ret.status}
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {fmtDate(ret.created_at)}
                </span>
                <span className="font-semibold tabular-nums">
                  {formatMoney(Number(ret.total_cost ?? 0))}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0"
                  aria-label={`معاينة مردود #${ret.number}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setInspectedReturn(ret);
                  }}
                >
                  <Eye className="size-4 text-muted-foreground" />
                </Button>
                {ret.notes && (
                  <div className="basis-full text-xs text-muted-foreground">{ret.notes}</div>
                )}
              </div>
            ))}
            {filteredReturns.length === 0 && (
              <p className="p-8 text-center text-muted-foreground">
                لا توجد مرتجعات مشتريات مطابقة حتى الآن.
              </p>
            )}
          </div>
        </section>
      </div>

      {/* Slide-Over Supplier Return Quick Inspector */}
      <Sheet
        open={Boolean(inspectedReturn)}
        onOpenChange={(open) => !open && setInspectedReturn(null)}
      >
        <SheetContent side="left" className="w-full overflow-y-auto sm:max-w-md" dir="rtl">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <RotateCcw className="size-4 text-primary" />
              <span>مردود مشتريات #{inspectedReturn?.number}</span>
            </SheetTitle>
            <SheetDescription>
              {suppliers.find((s) => s.id === inspectedReturn?.supplier_id)?.name ?? "مورد"} ·{" "}
              {warehouses.find((w) => w.id === inspectedReturn?.warehouse_id)?.name ?? "مستودع"} ·{" "}
              {inspectedReturn ? fmtDate(inspectedReturn.created_at) : ""}
            </SheetDescription>
          </SheetHeader>
          {inspectedReturn && (
            <div className="mt-4 space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border bg-muted/30 p-3">
                <div>
                  <div className="text-xs text-muted-foreground">إجمالي تكلفة المرتجع</div>
                  <div className="text-lg font-bold text-primary tabular-nums">
                    {formatMoney(Number(inspectedReturn.total_cost ?? 0))}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">الحالة</div>
                  <div className="text-base font-bold text-success">
                    {inspectedReturn.status === "posted" ? "معتمد" : inspectedReturn.status}
                  </div>
                </div>
              </div>

              {inspectedReturn.notes && (
                <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs text-muted-foreground">
                  <strong className="text-foreground">ملاحظات: </strong>
                  {inspectedReturn.notes}
                </div>
              )}

              <div className="space-y-2">
                <h4 className="font-bold">الأصناف المرتجعة</h4>
                {inspectorLoading ? (
                  <TableSkeleton rows={3} cols={3} />
                ) : inspectedReturnItems.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                    لا توجد أصناف مسجلة لهذا المرتجع
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-lg border border-border">
                    <table className="w-full text-xs [&_th]:bg-muted/50 [&_th]:px-2.5 [&_th]:py-2 [&_th]:text-start [&_td]:px-2.5 [&_td]:py-2">
                      <thead>
                        <tr className="border-b border-border">
                          <th>الصنف</th>
                          <th className="text-end">الكمية</th>
                          <th className="text-end">التكلفة</th>
                          <th className="text-end">الإجمالي</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {inspectedReturnItems.map((item) => (
                          <tr key={item.id}>
                            <td className="font-medium">
                              {productMap.get(item.product_id)?.name ?? item.product_id.slice(0, 8)}
                            </td>
                            <td className="text-end tabular-nums">{Number(item.quantity)}</td>
                            <td className="text-end tabular-nums">
                              {formatMoney(Number(item.unit_cost))}
                            </td>
                            <td className="text-end font-semibold tabular-nums">
                              {formatMoney(Number(item.quantity) * Number(item.unit_cost))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </AppShell>
  );
}

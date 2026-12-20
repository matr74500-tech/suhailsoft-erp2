import { requestErrorMessage } from "@/lib/request-error";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Search, RotateCcw, Loader2, Truck, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/lib/use-auth";
import { useInventory } from "@/hooks/use-inventory";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { enqueueRpc, isTransientNetworkError } from "@/lib/offline/rpc-queue";
import { uniqueChannelName } from "@/lib/realtime";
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

export const Route = createFileRoute("/supplier-returns")({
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

export function SupplierReturnsPage() {
  const { canAction, session } = useAuth();
  const { products, warehouses } = useInventory();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [invoices, setInvoices] = useState<PurchaseInvoice[]>([]);
  const [invoiceItems, setInvoiceItems] = useState<PurchaseItem[]>([]);
  const [selectedInvoice, setSelectedInvoice] = useState<PurchaseInvoice | null>(null);
  const [lines, setLines] = useState<ReturnLine[]>([]);
  const [warehouseId, setWarehouseId] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [returnsList, setReturnsList] = useState<SupplierReturn[]>([]);
  const submittingRef = useRef(false);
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
      toast.error(`تعذر اعتماد المرتجع: ${requestErrorMessage(error)}`);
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
              value=""
              onChange={() => {}}
              placeholder="بحث برقم الفاتورة أو اسم المورد"
              className="pr-9"
              readOnly
            />
          </div>
          <Button
            type="button"
            onClick={() => void loadAll()}
            disabled={busy}
            className="hidden sm:block"
          >
            <RefreshCw className="size-4 mr-1" /> تحديث
          </Button>
        </div>

        <div className="grid lg:grid-cols-2 gap-4">
          <div className="rounded-xl bg-card shadow-card">
            <div className="flex items-center gap-2 p-4 border-b font-bold">
              <Truck className="size-5 text-primary" /> فواتير المشتريات
              <span className="ml-auto text-xs text-muted-foreground">{invoices.length}</span>
            </div>
            <div className="divide-y max-h-[55vh] overflow-y-auto">
              {invoices.map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  disabled={busy}
                  onClick={() => setSelectedInvoice(inv)}
                  className={`flex w-full items-center justify-between gap-2 p-3 text-right text-sm hover:bg-accent ${
                    selectedInvoice?.id === inv.id ? "bg-accent" : ""
                  }`}
                >
                  <span>
                    <span className="font-semibold">فاتورة #{inv.number}</span>{" "}
                    <span className="text-muted-foreground">
                      — {inv.supplier ?? "مورد غير محدد"}
                    </span>
                  </span>
                  <span className="text-muted-foreground">
                    {fmtDate(inv.created_at)} · {Number(inv.total).toLocaleString("ar")}
                  </span>
                </button>
              ))}
              {!invoices.length && (
                <div className="p-6 text-center text-sm text-muted-foreground">
                  لا توجد فواتير مشتريات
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
                      <tr className="text-right text-muted-foreground border-b">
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
          <div className="flex items-center gap-2 p-4 border-b font-bold">
            <RotateCcw className="size-5 text-primary" /> المرتجعات المسجلة
          </div>
          <div className="divide-y max-h-[50vh] overflow-y-auto">
            {returnsList.map((ret) => (
              <div key={ret.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
                <strong>مردود #{ret.number}</strong>
                <span className="flex-1">
                  {suppliers.find((s) => s.id === ret.supplier_id)?.name ?? "مورد"}
                </span>
                <span>{warehouses.find((w) => w.id === ret.warehouse_id)?.name ?? "مستودع"}</span>
                <span className="rounded-full bg-muted px-3 py-1">
                  {ret.status === "posted" ? "معتمد" : ret.status}
                </span>
                <span className="text-muted-foreground">{fmtDate(ret.created_at)}</span>
                <span className="font-medium">
                  {Number(ret.total_cost ?? 0).toLocaleString("ar")}
                </span>
                <div className="basis-full text-xs text-muted-foreground mt-1">
                  {ret.notes ?? "بدون ملاحظات"}
                </div>
              </div>
            ))}
            {returnsList.length === 0 && (
              <p className="p-8 text-center text-muted-foreground">
                لا توجد مرتجعات مشتريات مسجلة حتى الآن.
              </p>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}

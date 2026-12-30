import { useEffect, useMemo, useState } from "react";
import { Loader2, MessageSquare, ShoppingBag, Truck } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { sendOrQueueRpc } from "@/lib/offline/rpc-queue";
import { formatMoney } from "@/lib/money";
import { buildWhatsAppUrl } from "@/lib/share";
import {
  buildSupplierOrderWhatsAppText,
  groupReordersBySupplier,
  type ProductRef,
  type ProductSupplierLink,
  type ReorderItemForPo,
  type SupplierRef,
} from "@/lib/daily-ops";
import { errorMessage } from "@/lib/utils";

interface GroupedPurchaseOrderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reorders: ReorderItemForPo[];
  products: ProductRef[];
  warehouses: Array<{ id: string; name: string }>;
  shopName: string;
  canManagePo?: boolean;
  onCreated?: () => void;
}

export function GroupedPurchaseOrderDialog({
  open,
  onOpenChange,
  reorders = [],
  products = [],
  warehouses = [],
  shopName,
  canManagePo = false,
  onCreated,
}: GroupedPurchaseOrderDialogProps) {
  const [suppliers, setSuppliers] = useState<SupplierRef[]>([]);
  const [links, setLinks] = useState<ProductSupplierLink[]>([]);
  const [warehouseId, setWarehouseId] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (!warehouseId && warehouses[0]?.id) {
      setWarehouseId(reorders[0]?.warehouse_id || warehouses[0].id);
    }
    let active = true;
    setLoading(true);
    void Promise.all([
      supabase.from("suppliers").select("id,name,phone").eq("active", true).order("name"),
      supabase.from("product_suppliers").select("product_id,supplier_id,last_cost,is_primary"),
    ])
      .then(([supRes, linkRes]) => {
        if (!active) return;
        setSuppliers((supRes.data ?? []) as SupplierRef[]);
        setLinks((linkRes.data ?? []) as ProductSupplierLink[]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, warehouseId, warehouses, reorders]);

  const groups = useMemo(
    () => groupReordersBySupplier(reorders, links, suppliers, products),
    [reorders, links, suppliers, products],
  );

  const selectedWhName = warehouses.find((w) => w.id === warehouseId)?.name ?? "";
  const creatableGroups = groups.filter((g) => g.supplierId !== null);

  async function createDraftOrders() {
    if (!canManagePo) {
      toast.error("ليس لديك صلاحية إنشاء أوامر الشراء");
      return;
    }
    if (!warehouseId) {
      toast.error("اختر المستودع المستلم");
      return;
    }
    if (creatableGroups.length === 0) {
      toast.error("لا توجد أصناف مرتبطة بموردين محددين لإنشاء أوامر شراء");
      return;
    }
    setCreating(true);
    let created = 0;
    let queued = 0;
    try {
      for (const group of creatableGroups) {
        const orderId = crypto.randomUUID();
        const args = {
          _id: orderId,
          _supplier_id: group.supplierId!,
          _warehouse: warehouseId,
          _notes: `أمر شراء مجمّع من النواقص (${group.lines.length} أصناف)`,
          _items: group.lines.map((line) => ({
            product_id: line.productId,
            quantity: line.quantity,
            unit_cost: line.unitCost,
          })),
        };
        const status = await sendOrQueueRpc(
          { id: orderId, name: "save_purchase_order_draft_offline", args },
          () => supabase.rpc("save_purchase_order_draft_offline", args),
        );
        if (status === "queued") queued += 1;
        else created += 1;
      }
      toast.success(
        `تم إنشاء ${created} مسودة أمر شراء${queued > 0 ? ` وحفظ ${queued} للمزامنة` : ""}`,
      );
      onCreated?.();
      onOpenChange(false);
    } catch (error) {
      toast.error(`تعذر إنشاء أوامر الشراء: ${errorMessage(error)}`);
    } finally {
      setCreating(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-w-3xl max-h-[min(88dvh,calc(100dvh-1.5rem))] flex-col gap-0 overflow-hidden p-0"
        dir="rtl"
      >
        <DialogHeader className="shrink-0 border-b px-5 py-4">
          <DialogTitle className="flex items-center gap-2">
            <ShoppingBag className="size-5 text-primary" />
            تحويل النواقص إلى أوامر شراء مجمّعة
          </DialogTitle>
          <DialogDescription>
            تم تجميع {reorders.length} طلب توريد تلقائياً حسب المورد الأساسي لكل صنف.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto p-5 space-y-4">
          <div className="max-w-xs space-y-1">
            <Label>المستودع المستلم</Label>
            <Select value={warehouseId} onValueChange={setWarehouseId}>
              <SelectTrigger>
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

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              جارٍ تجميع الأصناف حسب الموردين…
            </div>
          ) : groups.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              لا توجد أصناف محددة للتحويل.
            </p>
          ) : (
            <div className="space-y-3">
              {groups.map((group) => {
                const waText = buildSupplierOrderWhatsAppText(group, {
                  shopName,
                  warehouseName: selectedWhName,
                });
                const waUrl = buildWhatsAppUrl(waText, group.supplierPhone);
                return (
                  <div
                    key={group.supplierId ?? "unassigned"}
                    className="rounded-xl border border-border bg-muted/20 p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Truck className="size-4 text-primary" />
                        <span className="font-bold text-foreground">{group.supplierName}</span>
                        <span className="rounded-md bg-card px-2 py-0.5 text-xs font-semibold border border-border tabular-nums">
                          {group.lines.length} أصناف
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-primary tabular-nums">
                          التقديري: {formatMoney(group.totalCost)} ر.ي
                        </span>
                        <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                          <a href={waUrl} target="_blank" rel="noopener noreferrer">
                            <MessageSquare className="size-3.5 text-success" />
                            واتساب
                          </a>
                        </Button>
                      </div>
                    </div>
                    <div className="divide-y divide-border rounded-lg border border-border bg-card text-xs">
                      {group.lines.map((line) => (
                        <div
                          key={line.productId}
                          className="flex items-center justify-between px-3 py-2"
                        >
                          <span className="font-medium text-foreground">{line.productName}</span>
                          <span className="text-muted-foreground tabular-nums">
                            {line.quantity} {line.unit} × {formatMoney(line.unitCost)} ={" "}
                            <strong className="text-foreground">
                              {formatMoney(line.quantity * line.unitCost)}
                            </strong>
                          </span>
                        </div>
                      ))}
                    </div>
                    {!group.supplierId && (
                      <p className="text-[11px] text-warning-foreground">
                        هذه الأصناف غير مربوطة بمورد أساسي؛ يمكنك مشاركة القائمة عبر واتساب أو ربطها
                        من شاشة الموردين.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <DialogFooter className="shrink-0 border-t px-5 py-3">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            إغلاق
          </Button>
          <Button
            type="button"
            disabled={creating || !canManagePo || creatableGroups.length === 0 || !warehouseId}
            onClick={() => void createDraftOrders()}
          >
            {creating ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <ShoppingBag className="size-4" />
            )}
            إنشاء {creatableGroups.length} مسودة أمر شراء
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

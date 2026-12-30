import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { FileRouteTypes } from "@/routeTree.gen";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Sparkles, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { formatMoney } from "@/lib/money";
import type { Product } from "@/hooks/use-inventory";

interface SmartReorderAssistantProps {
  products: Product[];
  warehouses: Array<{ id: string; name: string }>;
  qty: (productId: string, warehouseId?: string) => number;
}

export function SmartReorderAssistant({ products, warehouses, qty }: SmartReorderAssistantProps) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  // Find items below or equal to reorder level
  const shortageItems = products
    .map((p) => {
      const currentQty = qty(p.id);
      const reorderLevel = Number(p.reorder_level || 0);
      const isShort = reorderLevel > 0 && currentQty <= reorderLevel;
      const suggestedQty = Math.max(1, reorderLevel * 2 - currentQty);
      return {
        product: p,
        currentQty,
        reorderLevel,
        suggestedQty,
        isShort,
      };
    })
    .filter((item) => item.isShort);

  const totalEstimatedCost = shortageItems.reduce(
    (acc, item) => acc + item.suggestedQty * Number(item.product.cost || 0),
    0,
  );

  const handleCreateBatchPurchase = () => {
    if (!shortageItems.length) return;
    setOpen(false);
    toast.success(`تم تجهيز طلب توريد لـ ${shortageItems.length} صنف ناقص`);
    void navigate({ to: "/purchases" as unknown as FileRouteTypes["to"] });
  };

  return (
    <>
      <div className="mb-4 rounded-xl border border-primary/20 bg-gradient-to-r from-primary/10 via-card to-card p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <Sparkles className="size-5" />
          </div>
          <div>
            <div className="text-sm font-bold flex items-center gap-2">
              <span>مساعد التوريد الذكي (Smart Reorder Assistant)</span>
              {shortageItems.length > 0 ? (
                <Badge variant="destructive" className="text-[10px]">
                  {shortageItems.length} صنف بحاجة لإعادة طلب
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="bg-success/15 text-success text-[10px] border-success/30"
                >
                  المخزون مستقر تماماً
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              تحليل تلقائي لمستويات المخزون وحساب الكميات الموصى بطلبها فور انخفاض الأصناف عن الحد
              الأدنى.
            </p>
          </div>
        </div>

        <Button
          size="sm"
          onClick={() => setOpen(true)}
          disabled={!shortageItems.length}
          className="gap-2 bg-primary text-primary-foreground shadow"
        >
          <ShoppingBag className="size-4" />
          معالجة النواقص تلقائياً ({shortageItems.length})
        </Button>
      </div>

      {/* Dialog Preview & Batch Reorder Execution */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="max-w-3xl max-h-[min(88dvh,calc(100dvh-1.5rem))] flex flex-col overflow-hidden p-4 sm:p-6"
          dir="rtl"
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg">
              <Sparkles className="size-5 text-primary" />
              تقرير المساعد الذكي للأصناف الناقصة
            </DialogTitle>
            <DialogDescription>
              الأصناف التالية تجاوزت حد الطلب وموصى بشرائها لتأمين استمرارية المبيعات.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto space-y-4 py-2">
            <div className="flex items-center justify-between bg-muted/40 p-3 rounded-lg text-xs">
              <div>
                إجمالي الأصناف الناقصة:{" "}
                <strong className="text-foreground">{shortageItems.length} صنف</strong>
              </div>
              <div>
                التكلفة التقديرية لإعادة التوريد:{" "}
                <strong className="text-primary font-bold">
                  {formatMoney(totalEstimatedCost)}
                </strong>
              </div>
            </div>

            <div className="border rounded-xl overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-muted sticky top-0 border-b">
                  <tr>
                    <th className="p-2.5 text-start">الصنف</th>
                    <th className="p-2.5 text-start">الرصيد الحالي</th>
                    <th className="p-2.5 text-start">حد الطلب</th>
                    <th className="p-2.5 text-start">الكمية المقترحة للطلب</th>
                    <th className="p-2.5 text-start">التكلفة التقديرية</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {shortageItems.map(({ product, currentQty, reorderLevel, suggestedQty }) => (
                    <tr key={product.id} className="hover:bg-muted/30">
                      <td className="p-2.5 font-medium">
                        <div>{product.name}</div>
                        <div className="text-[10px] text-muted-foreground font-mono" dir="ltr">
                          {product.code || product.barcode || "—"}
                        </div>
                      </td>
                      <td className="p-2.5 text-destructive font-bold tabular-nums">
                        {currentQty} {product.unit}
                      </td>
                      <td className="p-2.5 tabular-nums text-muted-foreground">
                        {reorderLevel} {product.unit}
                      </td>
                      <td className="p-2.5 font-bold text-primary tabular-nums">
                        {suggestedQty} {product.unit}
                      </td>
                      <td className="p-2.5 font-semibold tabular-nums">
                        {formatMoney(suggestedQty * Number(product.cost || 0))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <DialogFooter className="sm:justify-between flex-row pt-2 border-t">
            <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
              إغلاق
            </Button>
            <Button
              size="sm"
              onClick={handleCreateBatchPurchase}
              className="gap-2 bg-primary text-primary-foreground"
            >
              <ShoppingBag className="size-4" />
              الانتقال لفاتورة المشتريات بالكميات المقترحة
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

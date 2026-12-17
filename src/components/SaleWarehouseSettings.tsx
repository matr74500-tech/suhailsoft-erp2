import { useState } from "react";
import { useSaleWarehousePreference } from "@/hooks/use-sale-warehouse";
import { orderSaleWarehouses, type WarehouseOption } from "@/lib/sale-warehouse";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export function SaleWarehouseSettings({
  owner,
  warehouses,
}: {
  owner: string;
  warehouses: readonly WarehouseOption[];
}) {
  const [busy, setBusy] = useState(false);
  const { value, save, publish } = useSaleWarehousePreference(owner);
  const ordered = orderSaleWarehouses(warehouses, value.priority);
  function persist(next: typeof value) {
    try {
      save(next);
    } catch {
      toast.error("تعذر حفظ إعداد المستودعات في هذا المتصفح");
    }
  }
  function move(index: number, delta: number) {
    const priority = ordered.map(({ id }) => id);
    const next = index + delta;
    if (!priority[index] || !priority[next]) return;
    [priority[index], priority[next]] = [priority[next], priority[index]];
    persist({ ...value, priority });
  }
  return (
    <section className="space-y-3 rounded-lg border p-4" aria-label="أولوية مستودعات البيع">
      <h3 className="font-semibold">أولوية مستودعات البيع</h3>
      <div className="flex items-center gap-2">
        <Checkbox
          id="sale-warehouse-auto"
          checked={value.automatic}
          onCheckedChange={(checked) => persist({ ...value, automatic: checked === true })}
        />
        <Label htmlFor="sale-warehouse-auto">اختيار المستودع تلقائيًا حسب الرصيد</Label>
      </div>
      <p className="text-sm text-muted-foreground">
        تُحفظ التغييرات محليًا. اضغط مزامنة لتطبيقها على أجهزة الحساب الأخرى عند فتح شاشة البيع أو
        العودة إليها. عند تفعيله، يبدأ التطبيق بأعلى مستودع في القائمة لديه رصيد يكفي البند. يتطلب
        الوضع التلقائي صلاحية عرض الكميات.
      </p>
      <ol className="list-decimal space-y-2 ps-6">
        {ordered.map((warehouse, index) => (
          <li key={warehouse.id}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="me-auto">{warehouse.name}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={index === 0}
                onClick={() => move(index, -1)}
                aria-label={`رفع أولوية ${warehouse.name}`}
              >
                أعلى
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={index === ordered.length - 1}
                onClick={() => move(index, 1)}
                aria-label={`خفض أولوية ${warehouse.name}`}
              >
                أسفل
              </Button>
            </div>
          </li>
        ))}
      </ol>
      <Button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await publish();
            toast.success("تم حفظ الأولويات على الحساب");
          } catch {
            toast.error("تعذرت المزامنة. بقي إعداد هذا المتصفح محفوظًا، أعد المحاولة.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "جارٍ الحفظ…" : "مزامنة الأولويات مع أجهزة الحساب"}
      </Button>
    </section>
  );
}

import { Button } from "@/components/ui/button";

export function UnconfirmedSalesNotice({
  invoiceIds,
  acknowledge,
  temporary,
}: {
  invoiceIds: string[];
  acknowledge: (id: string) => void;
  temporary: boolean;
}) {
  if (!invoiceIds.length) return null;
  return (
    <div
      role="alert"
      className="m-4 space-y-2 rounded-lg border border-destructive bg-card p-4 text-sm"
    >
      <p>
        تعذّر تأكيد ترحيل الفواتير التالية أو حفظ طلب مزامنتها. تحقق من حالتها في سجل الفواتير قبل
        إعادة البيع؛ إذا كانت مرحّلة فامسح السلة دون إعادة ترحيلها.
      </p>
      {temporary && (
        <p>
          تعذّر حفظ التنبيه في المتصفح؛ احتفظ بمعرّف الفاتورة لأن التنبيه قد يختفي بعد إغلاق الصفحة.
        </p>
      )}
      {invoiceIds.map((id) => (
        <div key={id} className="flex flex-wrap items-center gap-2">
          <code dir="ltr">{id}</code>
          <Button type="button" variant="outline" size="sm" onClick={() => acknowledge(id)}>
            تحققت من حالة الفاتورة
          </Button>
        </div>
      ))}
    </div>
  );
}

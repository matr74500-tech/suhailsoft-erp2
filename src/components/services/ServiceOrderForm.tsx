import { useEffect, useRef, useState, type FormEvent } from "react";
import { Plus, Wrench } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useInventory } from "@/hooks/use-inventory";
import { useServiceTypes } from "@/hooks/use-service-types";
import { useAuth } from "@/lib/use-auth";
import { formatNumber } from "@/lib/arabic";
import {
  SERVICE_MATERIAL_POLICY,
  SERVICE_PAYMENTS,
  localServiceDate,
  serviceTotals,
  type ServiceMaterial,
  type ServiceOrder,
} from "@/lib/service-orders";

const control = "h-10 w-full rounded-md border bg-background px-2 text-sm";
type Material = {
  key: string;
  productId: string;
  warehouseId: string;
  description: string;
  quantity: string;
  cost: string;
};
type Customer = { id: string; name: string };
type Wallet = { id: string; name: string };

export function ServiceOrderForm({
  order,
  initialMaterials = [],
  returnLabel,
  onSaved,
}: {
  order?: ServiceOrder;
  initialMaterials?: ServiceMaterial[];
  returnLabel?: string;
  onSaved: () => void;
}) {
  const { canPage, canAction, canField, username } = useAuth();
  const { warehouses, products, currencies, exchangeRates } = useInventory();
  const { types, error, reload } = useServiceTypes();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [typeId, setTypeId] = useState(order?.service_type_id ?? "");
  const [name, setName] = useState(order?.service_name ?? "");
  const [customerId, setCustomerId] = useState(order?.customer_id ?? "");
  const [recipient, setRecipient] = useState(order?.received_by ?? (username || ""));
  const [performers, setPerformers] = useState(order?.performers.join("\n") ?? "");
  const [currency, setCurrency] = useState(order?.currency_code ?? "YER");
  const [payment, setPayment] = useState(order?.payment_method ?? "cash");
  const [walletId, setWalletId] = useState(order?.wallet_id ?? "");
  const [date, setDate] = useState(order?.service_date ?? localServiceDate());
  const [quantity, setQuantity] = useState(String(order?.quantity ?? 1));
  const [revenue, setRevenue] = useState(String(order?.revenue ?? ""));
  const [labor, setLabor] = useState(String(order?.labor_cost ?? 0));
  const [other, setOther] = useState(String(order?.other_cost ?? 0));
  const [notes, setNotes] = useState(order?.notes ?? "");
  const [materials, setMaterials] = useState<Material[]>(
    initialMaterials.map((line) => ({
      key: line.id,
      productId: line.product_id ?? "",
      warehouseId: line.warehouse_id ?? "",
      description: line.description,
      quantity: String(line.quantity),
      cost: String(line.unit_cost),
    })),
  );
  const [advanced, setAdvanced] = useState(Boolean(order));
  const [addingType, setAddingType] = useState(false);
  const [category, setCategory] = useState("");
  const [materialPolicy, setMaterialPolicy] = useState("optional");
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const identity = useRef(order?.id ?? "");
  const attempt = useRef<{ operationId: string; signature: string } | null>(null);
  const canLinkCustomer = canPage("customers");
  const canUseStock = canPage("inventory") && canField("cost") && canField("quantity");
  const selectedType = types.find((type) => type.id === typeId);
  const rate =
    order?.currency_code === currency
      ? Number(order.rate_to_yer)
      : currency === "YER"
        ? 1
        : Number(exchangeRates.find((entry) => entry.currency_code === currency)?.rate_to_yer ?? 0);

  useEffect(() => {
    const abort = new AbortController();
    if (canLinkCustomer) {
      void supabase
        .from("customers")
        .select("id,name")
        .eq("active", true)
        .order("name")
        .limit(1000)
        .abortSignal(abort.signal)
        .then(({ data }) => {
          if (!abort.signal.aborted) setCustomers(data ?? []);
        });
    }
    void supabase
      .rpc("service_wallet_options")
      .abortSignal(abort.signal)
      .then(({ data }) => {
        if (!abort.signal.aborted) setWallets(data ?? []);
      });
    return () => abort.abort();
  }, [canLinkCustomer]);

  const prices = materials.map((line) => ({
    quantity: Number(line.quantity),
    unitCost: line.productId
      ? Number(products.find((p) => p.id === line.productId)?.cost ?? Number(line.cost) * rate) /
        (rate || 1)
      : Number(line.cost),
  }));
  const totals = serviceTotals(Number(revenue), Number(labor), Number(other), prices);

  function updateLine(index: number, patch: Partial<Material>) {
    setMaterials((current) =>
      current.map((line, i) => (i === index ? { ...line, ...patch } : line)),
    );
  }

  async function addType() {
    if (writing.current || !name.trim() || !rate) return;
    writing.current = true;
    setBusy(true);
    try {
      const { data, error: issue } = await supabase.rpc("save_service_type", {
        _id: null,
        _name: name.trim(),
        _category: category.trim() || null,
        _default_price: Number((Number(revenue || 0) * rate).toFixed(4)),
        _material_policy: materialPolicy,
        _active: true,
      });
      if (issue || !data) throw new Error(issue?.message || "تعذر إضافة النوع");
      await reload();
      setTypeId(data);
      setAddingType(false);
      toast.success("أضيف نوع العمل للقائمة");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر إضافة النوع");
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (writing.current) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const status =
      submitter?.value === "pending" || !canAction("sales.post") ? "pending" : "completed";
    if ((!typeId && !name.trim()) || !recipient.trim() || !revenue.trim() || !rate) {
      toast.error("أدخل اسم العمل والمستلم والمبلغ واختر عملة لها سعر صرف");
      return;
    }
    if (payment === "wallet" && !walletId) {
      toast.error("اختر المحفظة");
      return;
    }
    if (
      materials.some(
        (line) =>
          Number(line.quantity) <= 0 ||
          (line.productId ? !line.warehouseId : !line.description.trim()),
      )
    ) {
      toast.error("أكمل بيانات كل مادة والكمية والمستودع عند الارتباط بالمخزون");
      return;
    }
    const header = {
      service_type_id: typeId || null,
      service_name: name.trim(),
      customer_id: customerId || null,
      received_by: recipient.trim(),
      performers: performers
        .split(/\r?\n/)
        .map((value) => value.trim())
        .filter(Boolean),
      currency_code: currency,
      payment_method: payment,
      wallet_id: walletId || null,
      service_date: date,
      quantity: Number(quantity),
      revenue: Number(revenue),
      labor_cost: Number(labor),
      other_cost: Number(other),
      notes,
      status,
    };
    const rows = materials.map((line) => ({
      product_id: line.productId || null,
      warehouse_id: line.productId ? line.warehouseId : null,
      description: line.description,
      quantity: Number(line.quantity),
      unit_cost: Number(line.cost),
    }));
    const signature = JSON.stringify([header, rows]);
    if (!identity.current) identity.current = crypto.randomUUID();
    if (attempt.current?.signature !== signature)
      attempt.current = { signature, operationId: crypto.randomUUID() };
    writing.current = true;
    setBusy(true);
    try {
      const response = await supabase.rpc("save_service_order", {
        _id: identity.current,
        _operation_id: attempt.current.operationId,
        _expected_revision: order?.revision ?? 0,
        _order: header,
        _materials: rows,
      });
      if (response.error || !response.data)
        throw new Error(response.error?.message || "تعذر تأكيد الحفظ؛ أعد المحاولة من هذه النافذة");
      toast.success(status === "completed" ? "تم اعتماد العمل" : "حُفظ العمل قيد التنفيذ");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر حفظ العملية؛ أعد المحاولة");
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  return (
    <form dir="rtl" onSubmit={(event) => void save(event)} className="space-y-4">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          تعذر تحميل أنواع الأعمال؛ تأكد من الاتصال وتطبيق ترحيل الخدمات.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Label className="grid gap-1">
          نوع العمل
          <select
            className={control}
            value={typeId}
            onChange={(event) => {
              setTypeId(event.target.value);
              const current = types.find((type) => type.id === event.target.value);
              if (current && rate)
                setRevenue(String(Number((current.default_price / rate).toFixed(4))));
              if (current?.material_policy === "required") setAdvanced(true);
            }}
          >
            <option value="">عمل حر دون نوع محفوظ</option>
            {types
              .filter((type) => type.active || type.id === typeId)
              .map((type) => (
                <option key={type.id} value={type.id}>
                  {type.category ? `${type.category} · ` : ""}
                  {type.name}
                </option>
              ))}
          </select>
        </Label>
        {!typeId && (
          <Label className="grid gap-1">
            اسم العمل
            <Input
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="أي عمل أو خدمة أو مهمة"
            />
          </Label>
        )}
        <Label className="grid gap-1">
          المستلم
          <Input
            required
            value={recipient}
            onChange={(event) => setRecipient(event.target.value)}
          />
        </Label>
        <Label className="grid gap-1">
          الإيراد الإجمالي
          <Input
            required
            type="number"
            min="0"
            step="0.0001"
            value={revenue}
            onChange={(event) => setRevenue(event.target.value)}
          />
        </Label>
        <Label className="grid gap-1">
          العملة
          <select
            className={control}
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
          >
            <option value="YER">ريال يمني (YER)</option>
            {currencies
              .filter((entry) => entry.active && entry.code !== "YER")
              .map((entry) => (
                <option key={entry.code} value={entry.code}>
                  {entry.name} ({entry.code})
                </option>
              ))}
          </select>
        </Label>
        <Label className="grid gap-1">
          طريقة الدفع
          <select
            className={control}
            value={payment}
            onChange={(event) => setPayment(event.target.value)}
          >
            {Object.entries(SERVICE_PAYMENTS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </Label>
        {payment === "wallet" && (
          <Label className="grid gap-1">
            المحفظة
            <select
              required
              className={control}
              value={walletId}
              onChange={(event) => setWalletId(event.target.value)}
            >
              <option value="">اختر المحفظة</option>
              {wallets.map((wallet) => (
                <option key={wallet.id} value={wallet.id}>
                  {wallet.name}
                </option>
              ))}
            </select>
          </Label>
        )}
      </div>
      {!typeId && (
        <Button type="button" variant="outline" onClick={() => setAddingType(!addingType)}>
          إضافة نوع عمل للقائمة
        </Button>
      )}
      {addingType && !typeId && (
        <div className="grid gap-2 rounded-lg border p-3 sm:grid-cols-2">
          <Label className="grid gap-1">
            تصنيف النوع
            <Input value={category} onChange={(event) => setCategory(event.target.value)} />
          </Label>
          <Label className="grid gap-1">
            المواد لهذا النوع
            <select
              className={control}
              value={materialPolicy}
              onChange={(event) => setMaterialPolicy(event.target.value)}
            >
              {Object.entries(SERVICE_MATERIAL_POLICY).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </Label>
          <Button
            type="button"
            disabled={!name.trim() || !rate || busy}
            onClick={() => void addType()}
          >
            حفظ النوع بالسعر الحالي
          </Button>
        </div>
      )}
      <Button
        type="button"
        variant="outline"
        aria-expanded={advanced}
        onClick={() => setAdvanced(!advanced)}
      >
        التفاصيل والمواد والتكاليف
      </Button>
      {advanced && (
        <div className="space-y-3 rounded-lg border p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Label className="grid gap-1">
              التاريخ
              <Input
                type="date"
                required
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </Label>
            <Label className="grid gap-1">
              كمية العمل
              <Input
                type="number"
                min="0.0001"
                step="0.0001"
                required
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
              />
            </Label>
            {canLinkCustomer && (
              <Label className="grid gap-1">
                العميل (اختياري)
                <select
                  className={control}
                  value={customerId}
                  onChange={(event) => setCustomerId(event.target.value)}
                >
                  <option value="">دون عميل مرتبط</option>
                  {customerId && !customers.some((entry) => entry.id === customerId) && (
                    <option value={customerId}>العميل المرتبط</option>
                  )}
                  {customers.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name}
                    </option>
                  ))}
                </select>
              </Label>
            )}
            <Label className="grid gap-1">
              المنفذون (اسم في كل سطر)
              <textarea
                className="min-h-16 rounded-md border bg-background p-2"
                value={performers}
                onChange={(event) => setPerformers(event.target.value)}
              />
            </Label>
            <Label className="grid gap-1">
              أجرة التنفيذ والعمولات
              <Input
                type="number"
                min="0"
                step="0.0001"
                value={labor}
                onChange={(event) => setLabor(event.target.value)}
              />
            </Label>
            <Label className="grid gap-1">
              تكاليف مباشرة أخرى
              <Input
                type="number"
                min="0"
                step="0.0001"
                value={other}
                onChange={(event) => setOther(event.target.value)}
              />
            </Label>
            <Label className="grid gap-1 sm:col-span-2">
              ملاحظات
              <Input value={notes} onChange={(event) => setNotes(event.target.value)} />
            </Label>
          </div>
          {selectedType?.material_policy !== "none" && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setMaterials([
                  ...materials,
                  {
                    key: crypto.randomUUID(),
                    productId: "",
                    warehouseId: "",
                    description: "",
                    quantity: "1",
                    cost: "0",
                  },
                ])
              }
            >
              <Plus />
              إضافة مادة
            </Button>
          )}
          {materials.map((line, index) => (
            <div key={line.key} className="grid gap-2 rounded-md border p-2 sm:grid-cols-2">
              {canUseStock && (
                <Label className="grid gap-1">
                  صنف من المخزون
                  <select
                    className={control}
                    value={line.productId}
                    onChange={(event) =>
                      updateLine(index, { productId: event.target.value, warehouseId: "" })
                    }
                  >
                    <option value="">مادة خارج المخزون</option>
                    {products.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.name} {product.code && `· ${product.code}`}
                      </option>
                    ))}
                  </select>
                </Label>
              )}
              {line.productId ? (
                <Label className="grid gap-1">
                  المستودع
                  <select
                    required
                    className={control}
                    value={line.warehouseId}
                    onChange={(event) => updateLine(index, { warehouseId: event.target.value })}
                  >
                    <option value="">اختر المستودع</option>
                    {warehouses.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.name}
                      </option>
                    ))}
                  </select>
                </Label>
              ) : (
                <Label className="grid gap-1">
                  وصف المادة
                  <Input
                    required
                    value={line.description}
                    onChange={(event) => updateLine(index, { description: event.target.value })}
                  />
                </Label>
              )}
              <Label className="grid gap-1">
                {line.productId ? "الكمية بالوحدة الأساسية" : "كمية المادة"}
                <Input
                  type="number"
                  min="0.0001"
                  step="0.0001"
                  required
                  value={line.quantity}
                  onChange={(event) => updateLine(index, { quantity: event.target.value })}
                />
              </Label>
              {line.productId ? (
                <p className="self-end text-sm">
                  تكلفة الوحدة: {formatNumber(prices[index]?.unitCost ?? 0)}
                </p>
              ) : (
                <Label className="grid gap-1">
                  تكلفة الوحدة
                  <Input
                    type="number"
                    min="0"
                    step="0.0001"
                    required
                    value={line.cost}
                    onChange={(event) => updateLine(index, { cost: event.target.value })}
                  />
                </Label>
              )}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setMaterials(materials.filter((item) => item.key !== line.key))}
              >
                حذف المادة
              </Button>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">
            الأجور والتكاليف غير المخزنية تُسجّل كمستحقات عند الاعتماد.
          </p>
        </div>
      )}
      <div aria-live="polite" className="rounded-lg border bg-muted/50 p-3 text-sm">
        {formatNumber(Number(revenue))} إيراد − {formatNumber(totals.materialCost)} مواد −{" "}
        {formatNumber(Number(labor) + Number(other))} تكاليف مباشرة
        <strong className="mt-1 block">
          صافي {totals.netProfit < 0 ? "الخسارة" : "الربح"}: {formatNumber(totals.netProfit)}{" "}
          {currency}
        </strong>
      </div>
      <div className="flex flex-wrap gap-2">
        {canAction("sales.post") && (
          <Button type="submit" value="completed" disabled={busy}>
            {returnLabel ?? "اعتماد العمل"}
          </Button>
        )}
        <Button
          type="submit"
          value="pending"
          variant="outline"
          disabled={busy || (!canAction("sales.post") && order?.status === "completed")}
        >
          حفظ قيد التنفيذ
        </Button>
      </div>
    </form>
  );
}

export function QuickServiceButton({
  source,
  disabled,
}: {
  source: "pos" | "quick";
  disabled?: boolean;
}) {
  const { canAction, session } = useAuth();
  const [open, setOpen] = useState(false);
  if (!session?.user.id || !canAction("sales.draft")) return null;
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-8 rounded-md border-accent-foreground/30 bg-accent px-2.5 text-xs font-semibold text-accent-foreground shadow-2xs hover:bg-accent/80 hover:text-accent-foreground"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <Wrench className="size-3.5" />
        تسجيل عمل أو خدمة
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          dir="rtl"
          data-service-order-dialog=""
          className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"
        >
          <DialogHeader>
            <DialogTitle>تسجيل عمل أو خدمة</DialogTitle>
            <DialogDescription>احفظ العمل ثم تابع البيع من السلة نفسها.</DialogDescription>
          </DialogHeader>
          {open && (
            <ServiceOrderForm
              returnLabel={
                source === "pos" ? "حفظ والعودة لنقطة البيع" : "حفظ والعودة للبيع السريع"
              }
              onSaved={() => setOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

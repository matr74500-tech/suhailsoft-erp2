import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { isTransientNetworkError } from "@/lib/offline/rpc-queue";
import { useAuth } from "@/lib/use-auth";
import type { SalesCustomer } from "@/hooks/use-sales-customers";
import { ContactPickerButton } from "@/components/ContactPickerButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** Creates a confirmed customer before allowing a sale to refer to it. */
export function NewSalesCustomerDialog({
  open,
  onOpenChange,
  onCreated,
  initialName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (customer: SalesCustomer) => void;
  initialName?: string | undefined;
}) {
  const { canAction, session } = useAuth();
  const [name, setName] = useState(initialName ?? "");
  const [phone, setPhone] = useState("");
  const [customerType, setCustomerType] = useState<"cash" | "credit" | "wholesale">("cash");
  const [creditLimit, setCreditLimit] = useState("0");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open && initialName) {
      setName(initialName);
    }
  }, [open, initialName]);
  const [uncertain, setUncertain] = useState(false);
  const pending = useRef<{
    userId: string;
    operationId: string;
    customerId: string;
    name: string;
    phone: string;
    customerType: "cash" | "credit" | "wholesale";
    creditLimit: number;
  } | null>(null);
  const saving = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    if (!canAction("customers.manage") || !session?.user.id) {
      toast.error("غير مصرح بإضافة عميل");
      return;
    }
    if (!navigator.onLine) {
      toast.error("إضافة العميل من نقطة البيع تحتاج اتصالاً بالإنترنت");
      return;
    }
    if (!name.trim() || !phone.trim()) {
      toast.error("الاسم ورقم الهاتف مطلوبان");
      return;
    }
    if (!Number.isFinite(Number(creditLimit)) || Number(creditLimit) < 0) {
      toast.error("سقف المديونية يجب أن يكون رقماً موجباً أو صفراً");
      return;
    }
    if (pending.current?.userId !== session.user.id) pending.current = null;
    const operation = pending.current ?? {
      userId: session.user.id,
      operationId: crypto.randomUUID(),
      customerId: crypto.randomUUID(),
      name: name.trim(),
      phone: phone.trim(),
      customerType,
      creditLimit: Number(creditLimit),
    };
    pending.current = operation;
    saving.current = true;
    setBusy(true);
    try {
      let confirmed: SalesCustomer | undefined;
      try {
        const { data, error } = await supabase.rpc("save_customer_offline", {
          _operation_id: operation.operationId,
          _id: operation.customerId,
          _name: operation.name,
          _code: "",
          _phone: operation.phone,
          _secondary_phone: "",
          _address: "",
          _customer_type: operation.customerType,
          _credit_limit_yer: operation.creditLimit,
          _inactive_alert_enabled: true,
        });
        if (error) throw error;
        if (data)
          confirmed = {
            id: data,
            name: operation.name,
            phone: operation.phone,
            code: null,
            balance_yer: 0,
          };
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : ((error as { message?: string } | null)?.message ?? "");
        if (!isTransientNetworkError(error) && !isTransientNetworkError(message)) throw error;
      }
      if (!confirmed) {
        // Some deployments return no ID, or lose the response after committing.
        // Confirm by the original client UUID instead of issuing a second create.
        const { data } = await supabase
          .from("customers")
          .select("id,name,phone,code,balance_yer")
          .eq("id", operation.customerId)
          .eq("active", true)
          .maybeSingle();
        if (data) {
          confirmed = data;
        } else {
          // Also reconcile by the operation UUID if the server assigned the customer ID.
          const { data: byOperation } = await supabase
            .from("customers")
            .select("id,name,phone,code,balance_yer")
            .eq("operation_id", operation.operationId)
            .eq("active", true)
            .maybeSingle();
          if (!byOperation) throw new Error("لم يؤكد الخادم معرف العميل؛ أعد المحاولة");
          confirmed = byOperation;
        }
      }
      if (!mounted.current) return;
      pending.current = null;
      setUncertain(false);
      setName("");
      setPhone("");
      setCustomerType("cash");
      setCreditLimit("0");
      onCreated(confirmed);
      onOpenChange(false);
      toast.success("تم حفظ العميل واختياره");
    } catch (error) {
      if (!mounted.current) return;
      const message =
        error &&
        typeof error === "object" &&
        "message" in error &&
        typeof error.message === "string"
          ? error.message
          : "";
      // The server may have committed even if its response was lost. Retain the same
      // operation and payload for a retry; never select an unconfirmed customer.
      if (
        isTransientNetworkError(error) ||
        isTransientNetworkError(message) ||
        (error instanceof Error && error.message.includes("لم يؤكد"))
      ) {
        setUncertain(true);
        toast.error("تعذر التأكد من الحفظ؛ أعد المحاولة عند عودة الاتصال");
      } else {
        pending.current = null;
        setUncertain(false);
        toast.error(message || "تعذر حفظ العميل");
      }
    } finally {
      saving.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!busy) onOpenChange(value);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>إضافة عميل جديد</DialogTitle>
          <DialogDescription>يحفظ العميل ثم يختار للفاتورة.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="sale-new-customer-name">اسم العميل</Label>
            <Input
              id="sale-new-customer-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={busy || uncertain}
              required
            />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="sale-new-customer-phone">رقم الهاتف</Label>
              <ContactPickerButton
                disabled={busy || uncertain}
                onPick={(picked) => {
                  setPhone(picked.phone);
                  if (picked.name && !name.trim()) setName(picked.name);
                }}
              />
            </div>
            <Input
              id="sale-new-customer-phone"
              type="tel"
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={busy || uncertain}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="sale-new-customer-type">طبيعة العميل</Label>
            <select
              id="sale-new-customer-type"
              className="w-full rounded-md border bg-background p-2"
              value={customerType}
              onChange={(event) =>
                setCustomerType(event.target.value as "cash" | "credit" | "wholesale")
              }
              disabled={busy || uncertain}
            >
              <option value="cash">نقدي</option>
              <option value="credit">آجل</option>
              <option value="wholesale">جملة</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="sale-new-customer-limit">سقف المديونية (ر.ي)</Label>
            <Input
              id="sale-new-customer-limit"
              type="number"
              min="0"
              step="any"
              value={creditLimit}
              onChange={(event) => setCreditLimit(event.target.value)}
              disabled={busy || uncertain}
            />
          </div>
          {uncertain && (
            <p className="text-sm text-muted-foreground">
              أعد المحاولة بالبيانات نفسها للتحقق من الحفظ السابق.
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={busy}
            >
              إغلاق
            </Button>
            <Button type="submit" disabled={busy || !canAction("customers.manage")}>
              {busy ? "جارٍ الحفظ…" : "حفظ العميل"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

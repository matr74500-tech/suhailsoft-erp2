import { useState } from "react";
import { Plus, Repeat, Trash2, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { readExpenseTemplates, writeExpenseTemplates, type ExpenseTemplate } from "@/lib/daily-ops";
import { formatMoney } from "@/lib/money";

interface ExpenseTemplatesBarProps {
  userId?: string | undefined;
  expenseTypes: { value: string; label: string }[];
  expenseCategories: { value: string; label: string }[];
  paymentMethods: string[];
  disabled?: boolean;
  onApplyTemplate: (template: ExpenseTemplate) => void;
}

export function ExpenseTemplatesBar({
  userId,
  expenseTypes,
  expenseCategories,
  paymentMethods,
  disabled = false,
  onApplyTemplate,
}: ExpenseTemplatesBarProps) {
  const [templates, setTemplates] = useState<ExpenseTemplate[]>(() => readExpenseTemplates(userId));
  const [openAdd, setOpenAdd] = useState(false);
  const [title, setTitle] = useState("");
  const [expenseType, setExpenseType] = useState<ExpenseTemplate["expenseType"]>("monthly");
  const [category, setCategory] = useState("other");
  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState(paymentMethods[0] ?? "نقدي");
  const [description, setDescription] = useState("");

  function persist(next: ExpenseTemplate[]) {
    setTemplates(next);
    writeExpenseTemplates(userId, next);
  }

  function addTemplate() {
    if (!title.trim()) {
      toast.error("أدخل اسم القالب");
      return;
    }
    const created: ExpenseTemplate = {
      id: `tpl-${crypto.randomUUID()}`,
      title: title.trim(),
      expenseType,
      category,
      amount: Math.max(0, Number(amount) || 0),
      paymentMethod,
      description: description.trim() || title.trim(),
    };
    persist([created, ...templates]);
    setTitle("");
    setAmount("");
    setDescription("");
    setOpenAdd(false);
    toast.success("تم حفظ قالب المصروف المتكرر");
  }

  function removeTemplate(id: string) {
    persist(templates.filter((t) => t.id !== id));
    toast.success("تم حذف القالب");
  }

  return (
    <section
      aria-label="قوالب المصروفات المتكررة"
      className="rounded-xl border border-border bg-card p-4 shadow-card space-y-3"
      dir="rtl"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Repeat className="size-4 text-primary" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-bold text-foreground">قوالب المصروفات المتكررة</h3>
            <p className="text-[11px] text-muted-foreground">
              اضغط على أي قالب لتعبئة نموذج المصروف فوراً بتاريخ اليوم
            </p>
          </div>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => setOpenAdd(true)}>
          <Plus className="size-3.5" />
          قالب جديد
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        {templates.map((tpl) => (
          <div
            key={tpl.id}
            className="group inline-flex items-center rounded-xl border border-border bg-muted/30 transition-colors hover:border-primary/45 hover:bg-secondary/45"
          >
            <button
              type="button"
              disabled={disabled}
              onClick={() => onApplyTemplate(tpl)}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-foreground disabled:opacity-50"
            >
              <Zap className="size-3.5 text-primary shrink-0" aria-hidden="true" />
              <span>{tpl.title}</span>
              {tpl.amount > 0 && (
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  ({formatMoney(tpl.amount)})
                </span>
              )}
            </button>
            <button
              type="button"
              aria-label={`حذف قالب ${tpl.title}`}
              onClick={() => removeTemplate(tpl.id)}
              className="pe-2 ps-1 py-2 text-muted-foreground/60 transition-colors hover:text-destructive"
            >
              <Trash2 className="size-3" />
            </button>
          </div>
        ))}
        {templates.length === 0 && (
          <p className="text-xs text-muted-foreground">لا توجد قوالب محفوظة بعد.</p>
        )}
      </div>

      <Dialog open={openAdd} onOpenChange={setOpenAdd}>
        <DialogContent
          className="max-w-md max-h-[min(88dvh,calc(100dvh-1.5rem))] overflow-y-auto"
          dir="rtl"
        >
          <DialogHeader>
            <DialogTitle>إضافة قالب مصروف متكرر</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>اسم القالب</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: إيجار المستودع"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>النوع</Label>
                <Select
                  value={expenseType}
                  onValueChange={(v) => setExpenseType(v as ExpenseTemplate["expenseType"])}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {expenseTypes.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>الفئة</Label>
                <Select value={category} onValueChange={setCategory}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {expenseCategories.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>المبلغ الافتراضي (اختياري)</Label>
                <Input
                  type="number"
                  min="0"
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0"
                />
              </div>
              <div className="space-y-1">
                <Label>طريقة الدفع</Label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {paymentMethods.map((m) => (
                      <SelectItem key={m} value={m}>
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>وصف افتراضي</Label>
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="مثال: سداد إيجار المستودع الشهري"
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpenAdd(false)}>
              إلغاء
            </Button>
            <Button type="button" onClick={addTemplate}>
              حفظ القالب
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

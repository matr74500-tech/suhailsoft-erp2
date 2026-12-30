import { useConfirmDialog } from "@/components/ConfirmDialog";
import { catalogPages } from "@/lib/catalog-pages";
import { FinancePageHeader } from "@/components/FinanceWorkspace";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Plus,
  RotateCcw,
  Filter,
  CreditCard,
  Calendar,
  Loader2,
  Trash2,
  Paperclip,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { DocumentAttachmentsPanel } from "@/components/DocumentAttachmentsPanel";
import { savePendingAttachments, type PendingAttachment } from "@/lib/document-attachments";
import { DateRangePresets } from "@/components/DateRangePresets";
import { SavedFilterViews } from "@/components/SavedFilterViews";
import { ExpenseTemplatesBar } from "@/components/expenses/ExpenseTemplatesBar";
import { todayISO, useSystemTimezone } from "@/lib/dates";
import { useAuth } from "@/lib/use-auth";
import { useInventory } from "@/hooks/use-inventory";
import { useGridPreferences, type GridPreferences } from "@/hooks/use-grid-preferences";
import { errorMessage } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { enqueueRpc, isTransientNetworkError } from "@/lib/offline/rpc-queue";
import { formatMoney } from "@/lib/money";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { format, subDays, startOfMonth, endOfMonth, startOfWeek, endOfWeek } from "date-fns";

import { uniqueChannelName } from "@/lib/realtime";
export const Route = createFileRoute("/expenses")({
  head: () => ({
    meta: [
      { title: "المصروفات العامة | نظام المخزون الذكي" },
      {
        name: "description",
        content: "تسجيل المصروفات اليومية والشهرية والدورية والتشغيلية وربطها بحركات الصندوق.",
      },

      { property: "og:title", content: "المصروفات العامة | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "تسجيل المصروفات اليومية والشهرية والدورية والتشغيلية وربطها بحركات الصندوق.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ExpensesPage,
});

type Expense = Tables<"general_expenses">;

const EXPENSE_TYPES: { value: string; label: string }[] = [
  { value: "daily", label: "يومي" },
  { value: "monthly", label: "شهري" },
  { value: "recurring", label: "دوري" },
  { value: "operational", label: "تشغيلي" },
];

const EXPENSE_CATEGORIES: { value: string; label: string }[] = [
  { value: "rent", label: "إيجار" },
  { value: "salaries", label: "رواتب" },
  { value: "utilities", label: "مرافق (كهرباء/ماء/إنترنت)" },
  { value: "maintenance", label: "صيانة" },
  { value: "office_supplies", label: "مستلزمات مكتبية" },
  { value: "transport", label: "مواصلات" },
  { value: "marketing", label: "تسويق وإعلان" },
  { value: "other", label: "أخرى" },
];

const PAYMENT_METHODS = ["نقدي", "تحويل بنكي", "محفظة إلكترونية"];

const EXPENSE_TABS = ["expenses"] as const;
const EXPENSE_GRID_DEFAULTS: GridPreferences<(typeof EXPENSE_TABS)[number]> = {
  visibleColumns: { expenses: ["expense_date", "amount"] },
  pageSize: 50,
  sortBy: "date_desc",
  sortDesc: true,
};

function ExpensesPage() {
  const { canAction, can, session } = useAuth();
  const { currencies } = useInventory();
  const tz = useSystemTimezone();
  const activeCurrencies = currencies.filter((c) => c.active);
  const { prefs: gridPrefs, updatePrefs: updateGridPrefs } = useGridPreferences(
    "expenses",
    session?.user?.id,
    EXPENSE_GRID_DEFAULTS,
    EXPENSE_TABS,
  );
  const sortBy = gridPrefs.sortBy;

  const { confirmAction, confirmDialog } = useConfirmDialog();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [openForm, setOpenForm] = useState(false);

  // Form state
  const [expenseType, setExpenseType] = useState<string>("operational");
  const [category, setCategory] = useState<string>("other");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [currencyCode, setCurrencyCode] = useState<string>(activeCurrencies[0]?.code ?? "YER");
  const [rateToYer, setRateToYer] = useState<number>(1);
  const [expenseDate, setExpenseDate] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<string>("نقدي");
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const [attachExpense, setAttachExpense] = useState<Expense | null>(null);

  // Filter state
  const [filterType, setFilterType] = useState<string>("all");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");
  const [loadError, setLoadError] = useState("");
  const lastRequest = useRef(0);
  const invalidateLoad = useCallback(() => {
    lastRequest.current += 1;
  }, []);
  const loadExpenses = useCallback(async () => {
    const request = ++lastRequest.current;
    setLoading(true);
    setLoadError("");
    setExpenses([]);
    try {
      if (filterDateFrom && filterDateTo && filterDateFrom > filterDateTo) {
        throw new Error("تاريخ البداية بعد تاريخ النهاية");
      }
      const { data } = await catalogPages(
        (first, last) => {
          const query = supabase
            .from("general_expenses")
            .select("*", { count: "exact" })
            .order("expense_date", { ascending: false })
            .order("created_at", { ascending: false })
            .order("id")
            .range(first, last);
          if (filterType !== "all") query.eq("expense_type", filterType);
          if (filterDateFrom) query.gte("expense_date", filterDateFrom);
          if (filterDateTo) query.lte("expense_date", filterDateTo);
          return query;
        },
        (row) => row.id,
      );
      if (request === lastRequest.current) setExpenses(data);
    } catch (error) {
      if (request === lastRequest.current) setLoadError(errorMessage(error));
    } finally {
      if (request === lastRequest.current) setLoading(false);
    }
  }, [filterType, filterDateFrom, filterDateTo]);

  useEffect(() => {
    void loadExpenses();
    const channel = supabase
      .channel(uniqueChannelName("general-expenses"))
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "general_expenses" },
        () => void loadExpenses(),
      )
      .subscribe();
    return () => {
      invalidateLoad();
      void supabase.removeChannel(channel);
    };
  }, [loadExpenses, invalidateLoad]);

  const totalExpenses = useMemo(
    () => expenses.reduce((sum, e) => sum + Number(e.amount), 0),
    [expenses],
  );

  const filteredExpenses = useMemo(() => {
    const list = expenses.filter((e) => {
      if (filterType !== "all" && e.expense_type !== filterType) return false;
      if (filterDateFrom && e.expense_date < filterDateFrom) return false;
      if (filterDateTo && e.expense_date > filterDateTo) return false;
      return true;
    });
    if (sortBy === "amount_desc")
      return [...list].sort((a, b) => Number(b.amount) - Number(a.amount));
    if (sortBy === "amount_asc")
      return [...list].sort((a, b) => Number(a.amount) - Number(b.amount));
    if (sortBy === "date_asc")
      return [...list].sort((a, b) => a.expense_date.localeCompare(b.expense_date));
    return list;
  }, [expenses, filterType, filterDateFrom, filterDateTo, sortBy]);

  const categoryTotals = useMemo(() => {
    const map = new Map<string, number>();
    for (const exp of filteredExpenses) {
      map.set(exp.category, (map.get(exp.category) ?? 0) + Number(exp.amount));
    }
    return [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([cat, sum]) => ({
        label: EXPENSE_CATEGORIES.find((c) => c.value === cat)?.label ?? cat,
        sum,
      }));
  }, [filteredExpenses]);

  async function saveExpense() {
    if (!canAction("expenses.manage")) {
      toast.error("ليس لديك صلاحية تسجيل المصروفات");
      return;
    }
    const amt = Number(amount);
    if (!amt || amt <= 0) {
      toast.error("أدخل مبلغًا صحيحًا");
      return;
    }
    if (!expenseDate) {
      toast.error("اختر تاريخ المصروف");
      return;
    }
    if (!currencyCode) {
      toast.error("اختر العملة");
      return;
    }

    setBusy(true);
    const operationId = crypto.randomUUID();
    const args = {
      _expense_type: expenseType,
      _category: category,
      _description: description.trim() || "",
      _amount: amt,
      _currency_code: currencyCode,
      _rate_to_yer: rateToYer,
      _expense_date: expenseDate,
      _payment_method: paymentMethod,
    };

    try {
      if (!navigator.onLine) {
        await enqueueRpc({
          id: operationId,
          name: "record_general_expense_offline",
          args: { ...args, _operation_id: operationId },
        });
        toast.success("تم حفظ المصروف محليًا للمزامنة عند عودة الاتصال");
        if (session?.user.id && pendingAttachments.length > 0) {
          await savePendingAttachments(session.user.id, "expense", operationId, pendingAttachments);
        }
        resetForm();
        setOpenForm(false);
        setBusy(false);
        return;
      }
      const { error } = await supabase.rpc("record_general_expense", args);
      if (error) {
        if (/network|fetch|offline|failed/i.test(error.message)) {
          await enqueueRpc({
            id: operationId,
            name: "record_general_expense_offline",
            args: { ...args, _operation_id: operationId },
          });
          if (session?.user.id && pendingAttachments.length > 0) {
            await savePendingAttachments(
              session.user.id,
              "expense",
              operationId,
              pendingAttachments,
            );
          }
          toast.success("تعذر الاتصال؛ حُفظ المصروف للمزامنة");
        } else {
          toast.error(`تعذر تسجيل المصروف: ${error.message}`);
        }
      } else {
        if (session?.user.id && pendingAttachments.length > 0) {
          const { data: latest } = await supabase
            .from("general_expenses")
            .select("id")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          await savePendingAttachments(
            session.user.id,
            "expense",
            latest?.id ?? operationId,
            pendingAttachments,
          );
        }
        toast.success("تم تسجيل المصروف وإنشاء حركة الصندوق المقابلة");
        resetForm();
        setOpenForm(false);
      }
    } catch (error) {
      if (isTransientNetworkError(error)) {
        await enqueueRpc({
          id: operationId,
          name: "record_general_expense_offline",
          args: { ...args, _operation_id: operationId },
        });
        toast.success("انقطع الاتصال؛ حُفظ المصروف للمزامنة");
      } else {
        toast.error(`تعذر تسجيل المصروف: ${errorMessage(error)}`);
      }
    } finally {
      setBusy(false);
    }
  }

  function resetForm() {
    setExpenseType("operational");
    setCategory("other");
    setDescription("");
    setAmount("");
    setPaymentMethod("نقدي");
    setExpenseDate("");
    setPendingAttachments([]);
  }

  async function deleteExpense(id: string) {
    if (
      !(await confirmAction({
        title: "تأكيد حذف المصروف؟",
        description: "سيتم حذف المصروف وإلغاء أثره المحاسبي إن وجد.",
        confirmLabel: "حذف المصروف",
        variant: "destructive",
      }))
    )
      return;
    const { error } = await supabase.rpc("delete_general_expense", { _id: id });
    if (error) toast.error(`تعذر الحذف: ${error.message}`);
    else {
      toast.success("تم حذف المصروف");
      void loadExpenses();
    }
  }

  const fmtDate = (val: string | null) => {
    if (!val) return "—";
    try {
      return new Date(val).toLocaleDateString("ar", {
        dateStyle: "medium",
      });
    } catch {
      return val;
    }
  };

  const typeLabels: Record<string, string> = {
    daily: "يومي",
    monthly: "شهري",
    recurring: "دوري",
    operational: "تشغيلي",
  };

  return (
    <AppShell title="المصروفات العامة" roles={["storekeeper"]}>
      <div className="space-y-5">
        <FinancePageHeader
          page="expenses"
          title="المصروفات العامة"
          description="تسجيل المصروفات ومتابعة إجماليها حسب التصنيف."
        />
        {/* Header: total + add button */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-lg">ملخص المصروفات</h2>
            <p className="text-sm text-muted-foreground">
              إجمالي المصروفات المعروضة:{" "}
              <span className="font-medium">{formatMoney(totalExpenses, "YER")}</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button onClick={() => setOpenForm(true)} disabled={!canAction("expenses.manage")}>
              <Plus className="size-4" /> مصروف جديد
            </Button>
          </div>
        </div>

        <ExpenseTemplatesBar
          userId={session?.user?.id}
          expenseTypes={EXPENSE_TYPES}
          expenseCategories={EXPENSE_CATEGORIES}
          paymentMethods={PAYMENT_METHODS}
          disabled={!canAction("expenses.manage")}
          onApplyTemplate={(tpl) => {
            setExpenseType(tpl.expenseType);
            setCategory(tpl.category);
            setDescription(tpl.description);
            setAmount(tpl.amount > 0 ? String(tpl.amount) : "");
            setPaymentMethod(tpl.paymentMethod);
            setExpenseDate(todayISO(tz));
            setOpenForm(true);
          }}
        />

        {/* Filters */}
        <div className="rounded-xl bg-card p-4 shadow-card space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Filter className="size-4" /> تصفية
          </div>
          <div className="grid gap-3 md:grid-cols-4">
            <Select value={filterType} onValueChange={setFilterType}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="النوع" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">الكل</SelectItem>
                {EXPENSE_TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              type="date"
              value={filterDateFrom}
              onChange={(e) => setFilterDateFrom(e.target.value)}
              placeholder="من تاريخ"
            />
            <Input
              type="date"
              value={filterDateTo}
              onChange={(e) => setFilterDateTo(e.target.value)}
              placeholder="إلى تاريخ"
            />
            <Select
              value={sortBy}
              onValueChange={(value) => updateGridPrefs((prev) => ({ ...prev, sortBy: value }))}
            >
              <SelectTrigger aria-label="ترتيب المصروفات" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="date_desc">الأحدث تاريخاً</SelectItem>
                <SelectItem value="date_asc">الأقدم تاريخاً</SelectItem>
                <SelectItem value="amount_desc">الأعلى مبلغاً</SelectItem>
                <SelectItem value="amount_asc">الأقل مبلغاً</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <SavedFilterViews
            storageKey="expenses"
            userId={session?.user?.id}
            currentFilters={{ filterType, filterDateFrom, filterDateTo, sortBy }}
            onApply={(f) => {
              if (f.filterType) setFilterType(f.filterType as string);
              if (f.filterDateFrom !== undefined) setFilterDateFrom(f.filterDateFrom as string);
              if (f.filterDateTo !== undefined) setFilterDateTo(f.filterDateTo as string);
              if (f.sortBy) updateGridPrefs((prev) => ({ ...prev, sortBy: f.sortBy as string }));
            }}
          />
          <DateRangePresets
            from={filterDateFrom}
            to={filterDateTo}
            onChange={(from, to) => {
              setFilterDateFrom(from);
              setFilterDateTo(to);
            }}
            onClear={() => {
              setFilterDateFrom("");
              setFilterDateTo("");
            }}
          />
          {categoryTotals.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-2.5 text-xs text-muted-foreground tabular-nums">
              <span>أعلى التصنيفات:</span>
              {categoryTotals.map((item) => (
                <span key={item.label}>
                  {item.label}:{" "}
                  <strong className="text-foreground">{formatMoney(item.sum, "YER")}</strong>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Add expense form */}
        <DialogForm
          open={openForm}
          onOpenChange={setOpenForm}
          onSave={saveExpense}
          busy={busy}
          expenseType={expenseType}
          setExpenseType={setExpenseType}
          category={category}
          setCategory={setCategory}
          description={description}
          setDescription={setDescription}
          amount={amount}
          setAmount={setAmount}
          currencyCode={currencyCode}
          setCurrencyCode={setCurrencyCode}
          rateToYer={rateToYer}
          setRateToYer={setRateToYer}
          expenseDate={expenseDate}
          setExpenseDate={setExpenseDate}
          paymentMethod={paymentMethod}
          setPaymentMethod={setPaymentMethod}
          activeCurrencies={activeCurrencies}
          expenseTypes={EXPENSE_TYPES}
          expenseCategories={EXPENSE_CATEGORIES}
          paymentMethods={PAYMENT_METHODS}
          canSave={canAction("expenses.manage")}
          pendingAttachments={pendingAttachments}
          onPendingAttachmentsChange={setPendingAttachments}
        />

        {/* Expenses list */}
        <div className="rounded-xl bg-card shadow-card">
          <div className="border-b p-4">
            <h2 className="font-bold">سجل المصروفات</h2>
            <p className="text-sm text-muted-foreground">
              {filteredExpenses.length} مصروف · {formatMoney(totalExpenses, "YER")} إجمالي
            </p>
          </div>
          {loading ? (
            <p className="p-8 text-center text-muted-foreground">جارٍ التحميل…</p>
          ) : loadError ? (
            <div role="alert" className="space-y-2 p-6 text-center text-muted-foreground">
              <p>تعذّر تحميل سجل المصروفات: {loadError}</p>
              <Button variant="outline" size="sm" onClick={() => void loadExpenses()}>
                إعادة المحاولة
              </Button>
            </div>
          ) : filteredExpenses.length === 0 ? (
            <p className="p-8 text-center text-muted-foreground">لا توجد مصروفات مدرجة.</p>
          ) : (
            <div className="divide-y">
              {filteredExpenses.map((exp) => (
                <div
                  key={exp.id}
                  className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm"
                >
                  <div className="flex-1 min-w-40">
                    <div className="font-medium">
                      {exp.category} —{" "}
                      {exp.expense_type === "operational"
                        ? typeLabels[exp.expense_type]
                        : typeLabels[exp.expense_type]}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {exp.description || "بدون وصف"} · {fmtDate(exp.expense_date)}
                    </div>
                  </div>
                  <div className="text-right flex items-center gap-2">
                    <span
                      className={`font-medium ${Number(exp.amount) >= 0 ? "text-destructive" : ""}`}
                    >
                      -{formatMoney(Math.abs(Number(exp.amount)), "YER")}
                    </span>
                    {exp.currency_code !== "YER" && Number(exp.rate_to_yer) > 0 && (
                      <span className="text-xs text-muted-foreground">
                        {formatMoney(
                          Number(exp.amount) / Number(exp.rate_to_yer),
                          exp.currency_code,
                        )}
                      </span>
                    )}
                    {exp.cash_transaction_id && (
                      <span className="text-xs text-muted-foreground">مرتبط بالصندوق</span>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setAttachExpense(exp)}
                      aria-label="صور ومرفقات المصروف"
                      title="صور ومرفقات المصروف"
                    >
                      <Paperclip className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => deleteExpense(exp.id)}
                      disabled={!canAction("expenses.manage")}
                      aria-label="حذف المصروف"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <Dialog open={Boolean(attachExpense)} onOpenChange={(o) => !o && setAttachExpense(null)}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>
              صور ومرفقات المصروف{" "}
              {attachExpense ? `— ${attachExpense.description || attachExpense.category}` : ""}
            </DialogTitle>
          </DialogHeader>
          {attachExpense && (
            <DocumentAttachmentsPanel entityType="expense" entityId={attachExpense.id} compact />
          )}
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </AppShell>
  );
}

function DialogForm({
  open,
  onOpenChange,
  onSave,
  busy,
  expenseType,
  setExpenseType,
  category,
  setCategory,
  description,
  setDescription,
  amount,
  setAmount,
  currencyCode,
  setCurrencyCode,
  rateToYer,
  setRateToYer,
  expenseDate,
  setExpenseDate,
  paymentMethod,
  setPaymentMethod,
  activeCurrencies,
  expenseTypes,
  expenseCategories,
  paymentMethods,
  canSave,
  pendingAttachments,
  onPendingAttachmentsChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSave: () => void;
  busy: boolean;
  expenseType: string;
  setExpenseType: (v: string) => void;
  category: string;
  setCategory: (v: string) => void;
  description: string;
  setDescription: (v: string) => void;
  amount: string;
  setAmount: (v: string) => void;
  currencyCode: string;
  setCurrencyCode: (v: string) => void;
  rateToYer: number;
  setRateToYer: (v: number) => void;
  expenseDate: string;
  setExpenseDate: (v: string) => void;
  paymentMethod: string;
  setPaymentMethod: (v: string) => void;
  activeCurrencies: Tables<"currencies">[];
  expenseTypes: { value: string; label: string }[];
  expenseCategories: { value: string; label: string }[];
  paymentMethods: string[];
  canSave: boolean;
  pendingAttachments: PendingAttachment[];
  onPendingAttachmentsChange: (next: PendingAttachment[]) => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        if (!busy && canSave) onSave();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, busy, canSave, onSave]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl">
        <DialogHeader>
          <DialogTitle>تسجيل مصروف جديد</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSave();
          }}
          className="space-y-4"
        >
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1">
              <Label>نوع المصروف</Label>
              <Select value={expenseType} onValueChange={setExpenseType}>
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
          <div className="space-y-1">
            <Label>وصف المصروف</Label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="مثال: إيجار المتجر لشهر نوفمبر"
            />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1">
              <Label>المبلغ بالريال اليمني</Label>
              <Input
                type="number"
                step="any"
                min="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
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
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1">
              <Label>العملة</Label>
              <Select value={currencyCode} onValueChange={setCurrencyCode}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {activeCurrencies.map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.name} ({c.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>سعر الصرف إلى الريال</Label>
              <Input
                type="number"
                step="any"
                min="0"
                value={String(rateToYer)}
                onChange={(e) => setRateToYer(Number(e.target.value) || 1)}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label>تاريخ المصروف</Label>
            <Input
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
            />
          </div>
          <DocumentAttachmentsPanel
            entityType="expense"
            pending={pendingAttachments}
            onPendingChange={onPendingAttachmentsChange}
            title="صورة الفاتورة / الإيصال (اختياري)"
            compact
          />
          <div className="flex justify-end">
            <Button type="submit" disabled={busy || !canSave}>
              {busy ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <CreditCard className="size-4" />
              )}
              {" تسجيل المصروف"}
              <kbd className="ms-1.5 hidden rounded border border-primary-foreground/30 px-1 text-[10px] font-mono sm:inline">
                Ctrl+Enter
              </kbd>
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type AccountOption = { id: string; code: string; name_ar: string };

import { useCallback, useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { todayISO, useSystemTimezone } from "@/lib/dates";
import type { Tables } from "@/integrations/supabase/types";
import { useAuth } from "@/lib/use-auth";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  offlineActionMessage,
  readOfflineSnapshot,
  useOnlineReload,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/accounting/recurring-journals")({
  head: () => ({
    meta: [
      { title: "القيود المتكررة | نظام المخزون الذكي" },
      { name: "description", content: "القيود المتكررة وإدارة بياناتها في نظام المخزون الذكي." },
      { property: "og:title", content: "القيود المتكررة | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "القيود المتكررة وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RecurringJournalsPage,
});

function RecurringJournalsPage() {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [journals, setJournals] = useState<Tables<"recurring_journals">[]>([]);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Tables<"recurring_journals"> | null>(null);
  const tz = useSystemTimezone();
  const today = todayISO(tz);
  const [form, setForm] = useState({
    name: "",
    description: "",
    frequency: "monthly",
    next_run_date: today,
    end_date: "",
    entry_type: "manual",
    currency_code: "YER",
    exchange_rate: 1,
    lines: [{ account_id: "", debit: 0, credit: 0, description: "" }],
  });

  const loadData = useCallback(async () => {
    const journalsKey = "accounting-recurring-journals";
    const accountsKey = "accounting-recurring-accounts";
    const loadCached = async () => {
      const [cachedJournals, cachedAccounts] = await Promise.all([
        readOfflineSnapshot<Tables<"recurring_journals">[]>(userId, journalsKey),
        readOfflineSnapshot<AccountOption[]>(userId, accountsKey),
      ]);
      if (cachedJournals) setJournals(cachedJournals);
      if (cachedAccounts) setAccounts(cachedAccounts);
    };
    if (isBrowserOffline()) {
      await loadCached();
      return;
    }
    try {
      const [journalsRes, accountsRes] = await Promise.all([
        supabase.from("recurring_journals").select("*").order("created_at", { ascending: false }),
        supabase.from("accounts").select("id,code,name_ar").eq("is_group", false).order("code"),
      ]);
      if (journalsRes.error || accountsRes.error) {
        if (isOfflineNetworkError(journalsRes.error) || isOfflineNetworkError(accountsRes.error)) {
          await loadCached();
        }
        return;
      }
      const nextJournals = journalsRes.data ?? [];
      const nextAccounts = accountsRes.data ?? [];
      setJournals(nextJournals);
      setAccounts(nextAccounts);
      void writeOfflineSnapshot(userId, journalsKey, nextJournals);
      void writeOfflineSnapshot(userId, accountsKey, nextAccounts);
    } catch (cause) {
      if (isOfflineNetworkError(cause)) await loadCached();
    }
  }, [userId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useOnlineReload(() => {
    void loadData();
  });

  function addLine() {
    setForm((f) => ({
      ...f,
      lines: [...f.lines, { account_id: "", debit: 0, credit: 0, description: "" }],
    }));
  }
  function removeLine(i: number) {
    setForm((f) => ({ ...f, lines: f.lines.filter((_, idx) => idx !== i) }));
  }
  function updateLine(
    i: number,
    patch: Partial<{ account_id: string; debit: number; credit: number; description: string }>,
  ) {
    setForm((f) => ({
      ...f,
      lines: f.lines.map((l, idx) => (idx === i ? { ...l, ...patch } : l)),
    }));
  }

  async function save() {
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("حفظ القيد المتكرر"));
      return;
    }
    const totalDebit = form.lines.reduce((s, l) => s + (l.debit || 0), 0);
    const totalCredit = form.lines.reduce((s, l) => s + (l.credit || 0), 0);
    if (totalDebit !== totalCredit) {
      toast.error("يجب أن يتساوى إجمالي المدين والدائن");
      return;
    }
    const { lines: journalLines, ...journalForm } = form;
    let journalId = editing?.id as string | undefined;
    if (editing) {
      await supabase
        .from("recurring_journals")
        .update({ ...journalForm, updated_at: new Date().toISOString() })
        .eq("id", editing.id);
      await supabase
        .from("recurring_journal_lines")
        .delete()
        .eq("recurring_journal_id", editing.id);
    } else {
      const { data } = await supabase
        .from("recurring_journals")
        .insert(journalForm)
        .select()
        .single();
      journalId = data?.id;
      setEditing(data);
    }
    if (!journalId) return;
    const lines = journalLines.map((l, i) => ({
      recurring_journal_id: journalId,
      line_no: i + 1,
      account_id: l.account_id,
      description: l.description ?? "",
      debit_base: l.debit,
      credit_base: l.credit,
    }));
    await supabase.from("recurring_journal_lines").insert(lines);
    setOpen(false);
    void loadData();
  }

  function edit(j: Tables<"recurring_journals">) {
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("تحميل تفاصيل القيد المتكرر"));
      return;
    }
    setEditing(j);
    supabase
      .from("recurring_journal_lines")
      .select("*")
      .eq("recurring_journal_id", j.id)
      .order("line_no")
      .then(({ data }) => {
        setForm({
          name: j.name,
          description: j.description ?? "",
          frequency: j.frequency,
          next_run_date: j.next_run_date,
          end_date: j.end_date ?? "",
          entry_type: j.entry_type,
          currency_code: j.currency_code,
          exchange_rate: j.exchange_rate,
          lines: (data ?? []).map((l) => ({
            account_id: l.account_id,
            debit: l.debit_base,
            credit: l.credit_base,
            description: l.description ?? "",
          })),
        });
        setOpen(true);
      });
  }

  async function del(id: string) {
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("حذف القيد المتكرر"));
      return;
    }
    await supabase.from("recurring_journal_lines").delete().eq("recurring_journal_id", id);
    await supabase.from("recurring_journals").delete().eq("id", id);
    const next = journals.filter((j) => j.id !== id);
    setJournals(next);
    void writeOfflineSnapshot(userId, "accounting-recurring-journals", next);
  }

  return (
    <AppShell>
      <div className="p-4 space-y-4">
        <div className="flex justify-between">
          <h1 className="text-xl font-bold">القيود المتكررة</h1>
          <Button
            onClick={() => {
              setEditing(null);
              setForm({
                name: "",
                description: "",
                frequency: "monthly",
                next_run_date: today,
                end_date: "",
                entry_type: "manual",
                currency_code: "YER",
                exchange_rate: 1,
                lines: [{ account_id: "", debit: 0, credit: 0, description: "" }],
              });
              setOpen(true);
            }}
          >
            جديد
          </Button>
        </div>
        <div className="max-w-full overflow-x-auto rounded-lg border border-border">
          <table className="w-full border">
            <thead>
              <tr>
                <th>الاسم</th>
                <th>التكرار</th>
                <th>التاريخ القادم</th>
                <th>النوع</th>
                <th>الحالة</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {journals.map((j) => (
                <tr key={j.id}>
                  <td>{j.name}</td>
                  <td>{j.frequency}</td>
                  <td>{j.next_run_date}</td>
                  <td>{j.entry_type}</td>
                  <td>{j.status}</td>
                  <td className="flex gap-1">
                    <Button size="sm" variant="outline" onClick={() => edit(j)}>
                      تعديل
                    </Button>
                    <Button size="sm" variant="destructive" onClick={() => del(j.id)}>
                      حذف
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl max-h-[80vh] overflow-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "تعديل" : "جديد"} قيد متكرر</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 p-4">
            <Label>الاسم</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Label>الوصف</Label>
            <Input
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
            <Label>التكرار</Label>
            <Select
              value={form.frequency}
              onValueChange={(v) => setForm({ ...form, frequency: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["daily", "weekly", "monthly", "quarterly", "yearly"].map((f) => (
                  <SelectItem key={f} value={f}>
                    {f}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Label>التاريخ القادم</Label>
            <Input
              type="date"
              value={form.next_run_date}
              onChange={(e) => setForm({ ...form, next_run_date: e.target.value })}
            />
            <Label>تاريخ النهاية (اختياري)</Label>
            <Input
              type="date"
              value={form.end_date}
              onChange={(e) => setForm({ ...form, end_date: e.target.value })}
            />
            <Label>نوع القيد</Label>
            <Select
              value={form.entry_type}
              onValueChange={(v) => setForm({ ...form, entry_type: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["manual", "sales", "purchase", "expense", "cash_movement", "depreciation"].map(
                  (t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ),
                )}
              </SelectContent>
            </Select>
            <Label>العملة</Label>
            <Input
              value={form.currency_code}
              onChange={(e) => setForm({ ...form, currency_code: e.target.value })}
            />
            <Label>سعر الصرف</Label>
            <Input
              type="number"
              step="0.00000001"
              value={form.exchange_rate}
              onChange={(e) => setForm({ ...form, exchange_rate: +e.target.value })}
            />
            <h4 className="font-bold mt-4">السطور</h4>
            {form.lines.map((l, i) => (
              <div key={i} className="flex gap-2 border p-2">
                <Select
                  value={l.account_id}
                  onValueChange={(v) => updateLine(i, { account_id: v })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="الحساب" />
                  </SelectTrigger>
                  <SelectContent>
                    {accounts.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.code} {a.name_ar}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  type="number"
                  step="0.01"
                  value={l.debit}
                  onChange={(e) => updateLine(i, { debit: +e.target.value })}
                  placeholder="مدين"
                  className="w-24"
                />
                <Input
                  type="number"
                  step="0.01"
                  value={l.credit}
                  onChange={(e) => updateLine(i, { credit: +e.target.value })}
                  placeholder="دائن"
                  className="w-24"
                />
                <Input
                  value={l.description}
                  onChange={(e) => updateLine(i, { description: e.target.value })}
                  placeholder="البيان"
                />
                <Button variant="destructive" size="sm" onClick={() => removeLine(i)}>
                  ×
                </Button>
              </div>
            ))}
            <Button variant="outline" onClick={addLine}>
              + إضافة سطر
            </Button>
            <div className="font-bold">
              المجموع: مدين {form.lines.reduce((s, l) => s + (l.debit || 0), 0)} | دائن{" "}
              {form.lines.reduce((s, l) => s + (l.credit || 0), 0)}
            </div>
          </div>
          <DialogFooter>
            <Button onClick={save}>حفظ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

type AccountOption = {
  id: string;
  code: string;
  name_ar: string;
  is_group?: boolean;
  is_active?: boolean;
};

import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { toast } from "sonner";
import { useDefaultTodayDate } from "@/lib/dates";

export const Route = createFileRoute("/accounting/journal-entry")({
  head: () => ({
    meta: [
      { title: "القيود اليومية | نظام المخزون الذكي" },
      { name: "description", content: "القيود اليومية وإدارة بياناتها في نظام المخزون الذكي." },
      { property: "og:title", content: "القيود اليومية | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "القيود اليومية وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: JournalEntryPage,
});

type Line = { account_id: string; debit: number; credit: number; description: string };

function JournalEntryPage() {
  const [date, setDate] = useDefaultTodayDate();
  const [description, setDescription] = useState("");
  const [lines, setLines] = useState<Line[]>([
    { account_id: "", debit: 0, credit: 0, description: "" },
  ]);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);

  useState(() => {
    supabase
      .from("accounts")
      .select("id,code,name_ar,is_group,is_active")
      .eq("is_group", false)
      .then(({ data }) => setAccounts(data ?? []));
  });

  const totalDebit = lines.reduce((s, l) => s + (l.debit || 0), 0);
  const totalCredit = lines.reduce((s, l) => s + (l.credit || 0), 0);
  const diff = totalDebit - totalCredit;

  function addLine() {
    setLines([...lines, { account_id: "", debit: 0, credit: 0, description: "" }]);
  }
  function removeLine(i: number) {
    setLines(lines.filter((_, idx) => idx !== i));
  }
  function update(i: number, patch: Partial<Line>) {
    setLines(lines.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  }

  async function save(draft: boolean) {
    const { data: fy } = await supabase
      .from("fiscal_years")
      .select("id")
      .eq("is_current", true)
      .single();
    const { data: fp } = await supabase
      .from("fiscal_periods")
      .select("id")
      .eq("fiscal_year_id", fy?.id ?? "")
      .limit(1)
      .single();
    if (!fy || !fp) {
      toast.error("لا توجد سنة أو فترة مالية مفتوحة");
      return;
    }
    const { data: je, error } = await supabase
      .from("journal_entries")
      .insert({
        fiscal_year_id: fy.id,
        fiscal_period_id: fp.id,
        entry_date: date,
        entry_type: "manual",
        description,
        status: draft ? "draft" : "posted",
        currency_code: "YER",
        total_debit_base: totalDebit,
        total_credit_base: totalCredit,
        total_debit_foreign: totalDebit,
        total_credit_foreign: totalCredit,
      })
      .select()
      .single();
    if (error) {
      toast.error(error.message);
      return;
    }
    await supabase.from("journal_lines").insert(
      lines.map((l, i) => ({
        journal_entry_id: je.id,
        line_no: i + 1,
        account_id: l.account_id,
        debit_base: l.debit,
        credit_base: l.credit,
        debit_foreign: l.debit,
        credit_foreign: l.credit,
        description: l.description,
        currency_code: "YER",
      })),
    );
    toast.success(draft ? "Draft saved" : "Posted");
  }

  return (
    <AppShell>
      <div className="p-4 space-y-4">
        <h1 className="text-xl font-bold">قيد يومية</h1>
        <div className="grid grid-cols-1 gap-3 rounded-xl border bg-card p-3 shadow-card sm:grid-cols-2">
          <div>
            <Label>التاريخ</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <Label>الوصف</Label>
            <Input value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
        </div>
        <div className="max-w-full overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[40rem]">
            <thead>
              <tr>
                <th>الحساب</th>
                <th>مدين</th>
                <th>دائن</th>
                <th>بيان</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i}>
                  <td>
                    <select
                      value={l.account_id}
                      onChange={(e) => update(i, { account_id: e.target.value })}
                      className="border rounded p-1 w-full"
                    >
                      <option value="">اختر</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.code} {a.name_ar}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <Input
                      type="number"
                      value={l.debit}
                      onChange={(e) => update(i, { debit: +e.target.value })}
                    />
                  </td>
                  <td>
                    <Input
                      type="number"
                      value={l.credit}
                      onChange={(e) => update(i, { credit: +e.target.value })}
                    />
                  </td>
                  <td>
                    <Input
                      value={l.description}
                      onChange={(e) => update(i, { description: e.target.value })}
                    />
                  </td>
                  <td>
                    <Button variant="destructive" size="sm" onClick={() => removeLine(i)}>
                      ×
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Button variant="secondary" onClick={addLine}>
          إضافة سطر
        </Button>
        <div className="flex flex-wrap gap-x-5 gap-y-1 rounded-lg border bg-secondary p-3 font-bold tabular-nums text-secondary-foreground">
          <span>إجمالي المدين: {totalDebit}</span>
          <span>إجمالي الدائن: {totalCredit}</span>
          <span>الفرق: {diff}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => save(true)}>
            حفظ كمسودة
          </Button>
          <Button onClick={() => save(false)} disabled={diff !== 0}>
            ترحيل القيد
          </Button>
        </div>
      </div>
    </AppShell>
  );
}

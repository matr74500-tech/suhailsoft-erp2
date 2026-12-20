type AccountOption = { id: string; code: string; name_ar: string };
type BudgetRow = Tables<"budgets"> & { accounts?: { code: string; name_ar: string } | null };

import { useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { formatMoney } from "@/lib/money";
import { useTranslation } from "@/lib/i18n";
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

export const Route = createFileRoute("/accounting/budgets")({
  head: () => ({
    meta: [
      { title: "الموازنات | نظام المخزون الذكي" },
      { name: "description", content: "الموازنات وإدارة بياناتها في نظام المخزون الذكي." },
      { property: "og:title", content: "الموازنات | نظام المخزون الذكي" },
      { property: "og:description", content: "الموازنات وإدارة بياناتها في نظام المخزون الذكي." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BudgetsPage,
});

function BudgetsPage() {
  const { t } = useTranslation();
  const [budgets, setBudgets] = useState<BudgetRow[]>([]);
  const [years, setYears] = useState<Tables<"fiscal_years">[]>([]);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [selectedYear, setSelectedYear] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ account_id: "", amount: 0, period_number: 1 });

  useEffect(() => {
    supabase
      .from("fiscal_years")
      .select("*")
      .order("start_date", { ascending: false })
      .then(({ data }) => setYears(data ?? []));
    supabase
      .from("accounts")
      .select("id,code,name_ar")
      .eq("is_group", false)
      .order("code")
      .then(({ data }) => setAccounts(data ?? []));
  }, []);

  useEffect(() => {
    if (selectedYear) {
      supabase
        .from("budgets")
        .select("*, accounts(code,name_ar)")
        .eq("fiscal_year_id", selectedYear)
        .then(({ data }) => setBudgets(data ?? []));
    }
  }, [selectedYear]);

  async function save() {
    await supabase.from("budgets").upsert({ ...form, fiscal_year_id: selectedYear });
    setOpen(false);
    supabase
      .from("budgets")
      .select("*, accounts(code,name_ar)")
      .eq("fiscal_year_id", selectedYear)
      .then(({ data }) => setBudgets(data ?? []));
  }

  return (
    <AppShell title={t("budgets")}>
      <div className="p-4 space-y-4">
        <div className="flex justify-between items-center">
          <h1 className="text-xl font-bold">{t("budgets")}</h1>
          <div className="flex gap-2 items-center">
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="border rounded p-2"
            >
              <option value="">{t("selectYear")}</option>
              {years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.code} - {y.name}
                </option>
              ))}
            </select>
            <Button onClick={() => setOpen(true)}>{t("addBudget")}</Button>
          </div>
        </div>
        <div className="max-w-full overflow-x-auto rounded-lg border border-border">
          <table className="w-full border">
            <thead>
              <tr>
                <th>{t("account")}</th>
                <th>{t("period")}</th>
                <th>{t("amount")}</th>
              </tr>
            </thead>
            <tbody>
              {budgets.map((b) => (
                <tr key={b.id}>
                  <td>
                    {b.accounts?.code} {b.accounts?.name_ar}
                  </td>
                  <td>{b.period_number ?? t("annually")}</td>
                  <td>{formatMoney(b.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("newBudget")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label>{t("account")}</Label>
            <Select
              value={form.account_id}
              onValueChange={(v) => setForm({ ...form, account_id: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {accounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.code} {a.name_ar}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Label>{t("amount")}</Label>
            <Input
              type="number"
              step="0.01"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: +e.target.value })}
            />
            <Label>{t("periodNumber")}</Label>
            <Input
              type="number"
              min="1"
              max="13"
              value={form.period_number}
              onChange={(e) => setForm({ ...form, period_number: +e.target.value })}
            />
          </div>
          <DialogFooter>
            <Button onClick={save}>{t("save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

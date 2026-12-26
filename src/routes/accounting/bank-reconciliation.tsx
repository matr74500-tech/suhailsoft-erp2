import { useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { EmptyState, PageHeader } from "@/components/PageState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatSystemDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { useTranslation } from "@/lib/i18n";

import type { BankAccount, ReconciliationLine } from "@/lib/accounting-types";

export const Route = createFileRoute("/accounting/bank-reconciliation")({
  head: () => ({
    meta: [
      { title: "التسوية البنكية | نظام المخزون الذكي" },
      { name: "description", content: "التسوية البنكية وإدارة بياناتها في نظام المخزون الذكي." },
      { property: "og:title", content: "التسوية البنكية | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "التسوية البنكية وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BankReconPage,
});

function BankReconPage() {
  const { t } = useTranslation();
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [accountId, setAccountId] = useState("");
  const [statementDate, setStatementDate] = useState("");
  const [statementBalance, setStatementBalance] = useState("");
  const [rows, setRows] = useState<ReconciliationLine[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void Promise.all([
      supabase
        .from("accounts")
        .select("id,code,name_ar")
        .eq("account_type", "asset")
        .ilike("sub_type", "%bank%"),
      supabase
        .from("accounts")
        .select("id,code,name_ar")
        .eq("account_type", "asset")
        .ilike("sub_type", "%cash%"),
    ]).then(([bankRes, cashRes]) => {
      if (bankRes.error || cashRes.error) {
        toast.error("تعذر تحميل الحسابات البنكية والصناديق");
        return;
      }
      setAccounts([...(bankRes.data ?? []), ...(cashRes.data ?? [])]);
    });
  }, []);

  async function load() {
    if (!accountId) return;
    setLoading(true);
    try {
      const [recRes, linesRes] = await Promise.all([
        supabase
          .from("bank_reconciliations")
          .select("*")
          .eq("account_id", accountId)
          .order("statement_date", { ascending: false })
          .limit(1),
        supabase
          .from("journal_lines")
          .select("debit_base,credit_base,description,journal_entries(entry_date,entry_number)")
          .eq("account_id", accountId),
      ]);
      if (recRes.error || linesRes.error) {
        toast.error("تعذر تحميل بيانات التسوية");
        return;
      }
      if (recRes.data?.[0]) {
        setStatementDate(recRes.data[0].statement_date);
        setStatementBalance(String(recRes.data[0].statement_balance));
      }
      setRows(
        (linesRes.data ?? []).map((l) => ({
          date: l.journal_entries.entry_date,
          ref: l.journal_entries.entry_number ?? null,
          desc: l.description ?? null,
          debit: l.debit_base ?? 0,
          credit: l.credit_base ?? 0,
        })),
      );
    } finally {
      setLoading(false);
    }
  }

  async function save() {
    if (!accountId || !statementDate) {
      toast.error("اختر الحساب وتاريخ الكشف أولًا");
      return;
    }
    setSaving(true);
    try {
      const bookBal = rows.reduce((s, r) => s + (r.debit || 0) - (r.credit || 0), 0);
      const { error } = await supabase.from("bank_reconciliations").upsert({
        account_id: accountId,
        statement_date: statementDate,
        statement_balance: Number(statementBalance),
        book_balance: bookBal,
        status: Number(statementBalance) === bookBal ? "completed" : "open",
      });
      if (error) {
        toast.error(`تعذر حفظ التسوية: ${error.message}`);
        return;
      }
      toast.success("تم حفظ التسوية البنكية");
      await load();
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell title={t("bankReconciliation")}>
      <div className="space-y-5 p-4">
        <PageHeader title={t("bankReconciliation")} />
        <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-card p-3">
          <div className="space-y-1 w-full sm:w-64">
            <Label>{t("account")}</Label>
            <Select value={accountId} onValueChange={setAccountId}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder={t("choose")} />
              </SelectTrigger>
              <SelectContent>
                {accounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.code} {a.name_ar}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>{t("statementDate")}</Label>
            <Input
              type="date"
              value={statementDate}
              onChange={(e) => setStatementDate(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label>{t("statementBalance")}</Label>
            <Input
              type="number"
              step="0.01"
              value={statementBalance}
              onChange={(e) => setStatementBalance(e.target.value)}
            />
          </div>
          <Button onClick={() => void load()} disabled={!accountId || loading}>
            {loading && <Loader2 className="size-4 animate-spin" />}
            {t("loadData")}
          </Button>
          <Button
            onClick={() => void save()}
            variant="outline"
            disabled={!accountId || !statementDate || saving}
          >
            {saving && <Loader2 className="size-4 animate-spin" />}
            {t("saveReconciliation")}
          </Button>
        </div>

        {rows.length === 0 ? (
          <EmptyState
            title="لا توجد حركات محمّلة"
            description="اختر الحساب البنكي أو الصندوق واضغط تحميل البيانات لعرض القيود."
          />
        ) : (
          <div className="max-w-full overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th>{t("date")}</th>
                  <th>{t("ref")}</th>
                  <th>{t("description")}</th>
                  <th>{t("debit")}</th>
                  <th>{t("credit")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className="border-b border-border">
                    <td className="whitespace-nowrap">{formatSystemDate(r.date, null, "date")}</td>
                    <td className="font-mono text-muted-foreground">{r.ref}</td>
                    <td>{r.desc}</td>
                    <td className="tabular-nums">{formatMoney(r.debit)}</td>
                    <td className="tabular-nums">{formatMoney(r.credit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}

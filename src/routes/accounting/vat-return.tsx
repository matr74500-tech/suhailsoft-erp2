type VatReturnData = {
  period_from: string;
  period_to: string;
  sales_vatable: number;
  sales_exempt: number;
  output_tax: number;
  purchases_vatable: number;
  input_tax: number;
  net_tax_due: number;
};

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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/accounting/vat-return")({
  head: () => ({
    meta: [
      { title: "إقرار ضريبة القيمة المضافة | نظام المخزون الذكي" },
      {
        name: "description",
        content: "إقرار ضريبة القيمة المضافة وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:title", content: "إقرار ضريبة القيمة المضافة | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "إقرار ضريبة القيمة المضافة وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: VatReturnPage,
});

function VatReturnPage() {
  const { t } = useTranslation();
  const [years, setYears] = useState<Tables<"fiscal_years">[]>([]);
  const [periods, setPeriods] = useState<Tables<"fiscal_periods">[]>([]);
  const [yearId, setYearId] = useState("");
  const [periodId, setPeriodId] = useState("");
  const [data, setData] = useState<VatReturnData | null>(null);

  useEffect(() => {
    supabase
      .from("fiscal_years")
      .select("*")
      .order("start_date", { ascending: false })
      .then(({ data }) => setYears(data ?? []));
  }, []);

  useEffect(() => {
    if (yearId) {
      supabase
        .from("fiscal_periods")
        .select("*")
        .eq("fiscal_year_id", yearId)
        .eq("status", "open")
        .order("period_number")
        .then(({ data }) => setPeriods(data ?? []));
    }
  }, [yearId]);

  async function calculate() {
    if (!periodId) return;
    const { data: pd } = await supabase
      .from("fiscal_periods")
      .select("*")
      .eq("id", periodId)
      .single();
    if (!pd) return;

    const { data: sales } = await supabase
      .from("journal_lines")
      .select("debit_base, credit_base, accounts!inner(code, account_type)")
      .eq("journal_entries.status", "posted")
      .gte("journal_entries.entry_date", pd.start_date)
      .lte("journal_entries.entry_date", pd.end_date)
      .in("accounts.code", ["4000"]);

    const { data: purchases } = await supabase
      .from("journal_lines")
      .select("debit_base, credit_base, accounts!inner(code, account_type)")
      .eq("journal_entries.status", "posted")
      .gte("journal_entries.entry_date", pd.start_date)
      .lte("journal_entries.entry_date", pd.end_date)
      .in("accounts.code", ["1300"]);

    const salesVatable = (sales ?? []).reduce(
      (s, l) => s + (l.credit_base || 0) - (l.debit_base || 0),
      0,
    );
    const outputTax = salesVatable * 0.15;
    const purchasesVatable = (purchases ?? []).reduce(
      (s, l) => s + (l.debit_base || 0) - (l.credit_base || 0),
      0,
    );
    const inputTax = purchasesVatable * 0.15;

    setData({
      period_from: pd.start_date,
      period_to: pd.end_date,
      sales_vatable: salesVatable,
      sales_exempt: 0,
      output_tax: outputTax,
      purchases_vatable: purchasesVatable,
      input_tax: inputTax,
      net_tax_due: outputTax - inputTax,
    });
  }

  async function save() {
    if (!data || !periodId) return;
    await supabase.from("vat_returns").upsert({
      fiscal_year_id: yearId,
      fiscal_period_id: periodId,
      ...data,
      status: "draft",
    });
    alert(t("saveDraftSuccess"));
  }

  return (
    <AppShell title={t("vatReturn")}>
      <div className="p-4 space-y-4">
        <h1 className="text-xl font-bold">{t("vatReturn")}</h1>
        <div className="flex gap-2">
          <Select value={yearId} onValueChange={setYearId}>
            <SelectTrigger className="w-48">
              <SelectValue placeholder={t("year")} />
            </SelectTrigger>
            <SelectContent>
              {years.map((y) => (
                <SelectItem key={y.id} value={y.id}>
                  {y.code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={periodId} onValueChange={setPeriodId}>
            <SelectTrigger className="w-48">
              <SelectValue placeholder={t("period")} />
            </SelectTrigger>
            <SelectContent>
              {periods.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.period_number}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button onClick={calculate}>{t("calculate")}</Button>
          <Button onClick={save} disabled={!data}>
            {t("saveDraft")}
          </Button>
        </div>
        {data && (
          <div className="grid md:grid-cols-2 gap-4">
            <div className="border p-4">
              <h3 className="font-bold mb-2">{t("sales")}</h3>
              <div className="flex justify-between">
                <span>{t("vatVatable")}</span>
                <span>{formatMoney(data.sales_vatable)}</span>
              </div>
              <div className="flex justify-between">
                <span>{t("vatExempt")}</span>
                <span>{formatMoney(data.sales_exempt)}</span>
              </div>
              <div className="flex justify-between font-bold">
                <span>{t("outputTax")}</span>
                <span>{formatMoney(data.output_tax)}</span>
              </div>
            </div>
            <div className="border p-4">
              <h3 className="font-bold mb-2">{t("purchases")}</h3>
              <div className="flex justify-between">
                <span>{t("vatVatable")}</span>
                <span>{formatMoney(data.purchases_vatable)}</span>
              </div>
              <div className="flex justify-between font-bold">
                <span>{t("inputTax")}</span>
                <span>{formatMoney(data.input_tax)}</span>
              </div>
            </div>
            <div className="border p-4 md:col-span-2 bg-yellow-50">
              <h3 className="font-bold mb-2">{t("summary")}</h3>
              <div className="flex justify-between">
                <span>{t("totalOutputTax")}</span>
                <span>{formatMoney(data.output_tax)}</span>
              </div>
              <div className="flex justify-between">
                <span>{t("totalInputTax")}</span>
                <span>{formatMoney(data.input_tax)}</span>
              </div>
              <div className="flex justify-between font-bold text-lg">
                <span>{t("netTaxDue")}</span>
                <span className={data.net_tax_due >= 0 ? "text-red-600" : "text-green-600"}>
                  {formatMoney(data.net_tax_due)}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

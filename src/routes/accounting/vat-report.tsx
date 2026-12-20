import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney } from "@/lib/money";
import { useTranslation } from "@/lib/i18n";

export const Route = createFileRoute("/accounting/vat-report")({
  head: () => ({
    meta: [
      { title: "تقرير ضريبة القيمة المضافة | نظام المخزون الذكي" },
      {
        name: "description",
        content: "تقرير ضريبة القيمة المضافة وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:title", content: "تقرير ضريبة القيمة المضافة | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "تقرير ضريبة القيمة المضافة وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: VatReportPage,
});

function VatReportPage() {
  const { t } = useTranslation();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [out, setOut] = useState(0);
  const [inp, setInp] = useState(0);
  async function load() {
    const { data } = await supabase.from("v_trial_balance").select("*");
    setOut((data ?? []).find((r) => r.code === "2400")?.total_credit ?? 0);
    setInp((data ?? []).find((r) => r.code === "1400")?.total_debit ?? 0);
  }
  return (
    <AppShell title={t("vatReport")}>
      <div className="p-4 space-y-4">
        <h1 className="text-xl font-bold">{t("vatReport")}</h1>
        <div className="flex gap-2">
          <div>
            <Label>{t("fromDate")}</Label>
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <Label>{t("toDate")}</Label>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <Button onClick={load}>{t("view")}</Button>
        </div>
        <div className="flex justify-between">
          <span>{t("outputTax")}</span>
          <span>{formatMoney(out)}</span>
        </div>
        <div className="flex justify-between">
          <span>{t("inputTax")}</span>
          <span>{formatMoney(inp)}</span>
        </div>
        <div className="flex justify-between font-bold">
          <span>{t("netTaxDue")}</span>
          <span>{formatMoney(out - inp)}</span>
        </div>
      </div>
    </AppShell>
  );
}

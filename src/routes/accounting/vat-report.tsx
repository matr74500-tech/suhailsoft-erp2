import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney } from "@/lib/money";
import { useTranslation } from "@/lib/i18n";
import { useAuth } from "@/lib/use-auth";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  readOfflineSnapshot,
  useOnlineReload,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";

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
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [out, setOut] = useState(0);
  const [inp, setInp] = useState(0);
  const load = useCallback(async () => {
    const cacheKey = "accounting-vat-report";
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<{ out: number; inp: number }>(userId, cacheKey);
      if (!cached) return false;
      setOut(cached.out);
      setInp(cached.inp);
      return true;
    };
    if (isBrowserOffline()) {
      const found = await loadCached();
      if (!found) toast.info("لا يوجد اتصال بالإنترنت ولا توجد نسخة محفوظة لهذا التقرير");
      return;
    }
    try {
      const { data, error } = await supabase.from("v_trial_balance").select("*");
      if (error) {
        if (isOfflineNetworkError(error) && (await loadCached())) return;
        toast.error(error.message);
        return;
      }
      const nextOut = (data ?? []).find((r) => r.code === "2400")?.total_credit ?? 0;
      const nextInp = (data ?? []).find((r) => r.code === "1400")?.total_debit ?? 0;
      setOut(nextOut);
      setInp(nextInp);
      void writeOfflineSnapshot(userId, cacheKey, { out: nextOut, inp: nextInp });
    } catch (cause) {
      if (isOfflineNetworkError(cause) && (await loadCached())) return;
      toast.error("تعذر تحميل تقرير الضريبة");
    }
  }, [userId]);
  useEffect(() => {
    void load();
  }, [load]);
  useOnlineReload(() => {
    void load();
  });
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

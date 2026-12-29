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

import { useCallback, useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { EmptyState, PageHeader } from "@/components/PageState";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { formatMoney } from "@/lib/money";
import { useTranslation } from "@/lib/i18n";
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
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [years, setYears] = useState<Tables<"fiscal_years">[]>([]);
  const [periods, setPeriods] = useState<Tables<"fiscal_periods">[]>([]);
  const [yearId, setYearId] = useState("");
  const [periodId, setPeriodId] = useState("");
  const [data, setData] = useState<VatReturnData | null>(null);
  const [calculating, setCalculating] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadYears = useCallback(async () => {
    const cacheKey = "accounting-vat-fiscal-years";
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<Tables<"fiscal_years">[]>(userId, cacheKey);
      if (cached) setYears(cached);
    };
    if (isBrowserOffline()) {
      await loadCached();
      return;
    }
    try {
      const { data: rows, error } = await supabase
        .from("fiscal_years")
        .select("*")
        .order("start_date", { ascending: false });
      if (error) {
        if (isOfflineNetworkError(error)) {
          await loadCached();
          return;
        }
        toast.error(`تعذر تحميل السنوات المالية: ${error.message}`);
        return;
      }
      const next = rows ?? [];
      setYears(next);
      void writeOfflineSnapshot(userId, cacheKey, next);
    } catch (cause) {
      if (isOfflineNetworkError(cause)) await loadCached();
      else toast.error("تعذر تحميل السنوات المالية");
    }
  }, [userId]);

  const loadPeriods = useCallback(async () => {
    if (!yearId) {
      setPeriods([]);
      return;
    }
    const cacheKey = `accounting-vat-fiscal-periods:${yearId}`;
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<Tables<"fiscal_periods">[]>(userId, cacheKey);
      if (cached) setPeriods(cached);
    };
    if (isBrowserOffline()) {
      await loadCached();
      return;
    }
    try {
      const { data: rows, error } = await supabase
        .from("fiscal_periods")
        .select("*")
        .eq("fiscal_year_id", yearId)
        .eq("status", "open")
        .order("period_number");
      if (error) {
        if (isOfflineNetworkError(error)) {
          await loadCached();
          return;
        }
        toast.error(`تعذر تحميل الفترات المالية: ${error.message}`);
        return;
      }
      const next = rows ?? [];
      setPeriods(next);
      void writeOfflineSnapshot(userId, cacheKey, next);
    } catch (cause) {
      if (isOfflineNetworkError(cause)) await loadCached();
      else toast.error("تعذر تحميل الفترات المالية");
    }
  }, [userId, yearId]);

  useEffect(() => {
    void loadYears();
  }, [loadYears]);

  useEffect(() => {
    void loadPeriods();
  }, [loadPeriods]);

  useOnlineReload(() => {
    void loadYears();
    void loadPeriods();
  });

  async function calculate() {
    if (!periodId) return;
    const cacheKey = `accounting-vat-return:${periodId}`;
    if (isBrowserOffline()) {
      const cached = await readOfflineSnapshot<VatReturnData>(userId, cacheKey);
      if (cached) {
        setData(cached);
        toast.info("تم عرض آخر احتساب محفوظ محلياً");
      } else {
        toast.error(offlineActionMessage("احتساب إقرار الضريبة"));
      }
      return;
    }
    setCalculating(true);
    try {
      const { data: pd, error: pdError } = await supabase
        .from("fiscal_periods")
        .select("*")
        .eq("id", periodId)
        .single();
      if (pdError || !pd) {
        toast.error(
          pdError ? `تعذر تحميل الفترة المالية: ${pdError.message}` : "الفترة غير موجودة",
        );
        return;
      }

      const [salesRes, purchasesRes] = await Promise.all([
        supabase
          .from("journal_lines")
          .select("debit_base, credit_base, accounts!inner(code, account_type)")
          .eq("journal_entries.status", "posted")
          .gte("journal_entries.entry_date", pd.start_date)
          .lte("journal_entries.entry_date", pd.end_date)
          .in("accounts.code", ["4000"]),
        supabase
          .from("journal_lines")
          .select("debit_base, credit_base, accounts!inner(code, account_type)")
          .eq("journal_entries.status", "posted")
          .gte("journal_entries.entry_date", pd.start_date)
          .lte("journal_entries.entry_date", pd.end_date)
          .in("accounts.code", ["1300"]),
      ]);

      if (salesRes.error) {
        toast.error(`تعذر احتساب ضريبة المبيعات: ${salesRes.error.message}`);
        return;
      }
      if (purchasesRes.error) {
        toast.error(`تعذر احتساب ضريبة المشتريات: ${purchasesRes.error.message}`);
        return;
      }

      const salesVatable = (salesRes.data ?? []).reduce(
        (s, l) => s + (l.credit_base || 0) - (l.debit_base || 0),
        0,
      );
      const outputTax = salesVatable * 0.15;
      const purchasesVatable = (purchasesRes.data ?? []).reduce(
        (s, l) => s + (l.debit_base || 0) - (l.credit_base || 0),
        0,
      );
      const inputTax = purchasesVatable * 0.15;

      const nextData: VatReturnData = {
        period_from: pd.start_date,
        period_to: pd.end_date,
        sales_vatable: salesVatable,
        sales_exempt: 0,
        output_tax: outputTax,
        purchases_vatable: purchasesVatable,
        input_tax: inputTax,
        net_tax_due: outputTax - inputTax,
      };
      setData(nextData);
      void writeOfflineSnapshot(userId, cacheKey, nextData);
    } catch (cause) {
      if (isOfflineNetworkError(cause)) {
        const cached = await readOfflineSnapshot<VatReturnData>(userId, cacheKey);
        if (cached) {
          setData(cached);
          toast.info("تم عرض آخر احتساب محفوظ محلياً");
          return;
        }
      }
      toast.error("تعذر احتساب إقرار الضريبة");
    } finally {
      setCalculating(false);
    }
  }

  async function save() {
    if (!data || !periodId) return;
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("حفظ مسودة إقرار الضريبة"));
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase.from("vat_returns").upsert({
        fiscal_year_id: yearId,
        fiscal_period_id: periodId,
        ...data,
        status: "draft",
      });
      if (error) {
        toast.error(`تعذر حفظ المسودة: ${error.message}`);
        return;
      }
      toast.success(t("saveDraftSuccess"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell title={t("vatReturn")}>
      <div className="space-y-5 p-4">
        <PageHeader title={t("vatReturn")} />
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-3">
          <Select value={yearId} onValueChange={setYearId}>
            <SelectTrigger className="w-full sm:w-48">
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
            <SelectTrigger className="w-full sm:w-48">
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
          <Button onClick={() => void calculate()} disabled={!periodId || calculating}>
            {calculating && <Loader2 className="size-4 animate-spin" />}
            {t("calculate")}
          </Button>
          <Button variant="outline" onClick={() => void save()} disabled={!data || saving}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            {t("saveDraft")}
          </Button>
        </div>

        {!data ? (
          <EmptyState
            title="اختر السنة والفترة المالية ثم اضغط احتساب"
            description="سيتم احتساب ضريبة المخرجات والمدخلات وصافي الضريبة المستحقة."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2 rounded-lg border border-border bg-card p-4">
              <h3 className="font-bold">{t("sales")}</h3>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">{t("vatVatable")}</span>
                <span className="tabular-nums">{formatMoney(data.sales_vatable)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">{t("vatExempt")}</span>
                <span className="tabular-nums">{formatMoney(data.sales_exempt)}</span>
              </div>
              <div className="flex justify-between border-t border-border pt-2 font-bold">
                <span>{t("outputTax")}</span>
                <span className="tabular-nums">{formatMoney(data.output_tax)}</span>
              </div>
            </div>
            <div className="space-y-2 rounded-lg border border-border bg-card p-4">
              <h3 className="font-bold">{t("purchases")}</h3>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">{t("vatVatable")}</span>
                <span className="tabular-nums">{formatMoney(data.purchases_vatable)}</span>
              </div>
              <div className="flex justify-between border-t border-border pt-2 font-bold">
                <span>{t("inputTax")}</span>
                <span className="tabular-nums">{formatMoney(data.input_tax)}</span>
              </div>
            </div>
            <div className="space-y-2 rounded-lg border border-warning bg-warning-soft/70 p-4 md:col-span-2">
              <h3 className="font-bold text-warning-foreground">{t("summary")}</h3>
              <div className="flex justify-between text-sm">
                <span className="text-warning-foreground/80">{t("totalOutputTax")}</span>
                <span className="tabular-nums">{formatMoney(data.output_tax)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-warning-foreground/80">{t("totalInputTax")}</span>
                <span className="tabular-nums">{formatMoney(data.input_tax)}</span>
              </div>
              <div className="flex justify-between border-t border-warning/40 pt-2 text-lg font-bold">
                <span>{t("netTaxDue")}</span>
                <span
                  className={`tabular-nums ${data.net_tax_due >= 0 ? "text-destructive" : "text-success"}`}
                >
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

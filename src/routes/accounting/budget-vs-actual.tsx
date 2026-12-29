import { useCallback, useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/accounting/budget-vs-actual")({
  head: () => ({
    meta: [
      { title: "الموازنة مقارنة بالفعلي | نظام المخزون الذكي" },
      {
        name: "description",
        content: "الموازنة مقارنة بالفعلي وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:title", content: "الموازنة مقارنة بالفعلي | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "الموازنة مقارنة بالفعلي وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BudgetVsActualPage,
});

function BudgetVsActualPage() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [years, setYears] = useState<Database["public"]["Tables"]["fiscal_years"]["Row"][]>([]);
  const [yearId, setYearId] = useState("");
  const [rows, setRows] = useState<Database["public"]["Views"]["v_budget_vs_actual"]["Row"][]>([]);

  const loadYears = useCallback(async () => {
    const cacheKey = "accounting-bva-years";
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<
        Database["public"]["Tables"]["fiscal_years"]["Row"][]
      >(userId, cacheKey);
      if (cached) setYears(cached);
    };
    if (isBrowserOffline()) {
      await loadCached();
      return;
    }
    try {
      const { data, error } = await supabase
        .from("fiscal_years")
        .select("*")
        .order("start_date", { ascending: false });
      if (error) {
        if (isOfflineNetworkError(error)) await loadCached();
        return;
      }
      const next = data ?? [];
      setYears(next);
      void writeOfflineSnapshot(userId, cacheKey, next);
    } catch (cause) {
      if (isOfflineNetworkError(cause)) await loadCached();
    }
  }, [userId]);

  const loadRows = useCallback(async () => {
    if (!yearId) return;
    const cacheKey = `accounting-bva:${yearId}`;
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<
        Database["public"]["Views"]["v_budget_vs_actual"]["Row"][]
      >(userId, cacheKey);
      if (cached) setRows(cached);
    };
    if (isBrowserOffline()) {
      await loadCached();
      return;
    }
    try {
      const { data, error } = await supabase
        .from("v_budget_vs_actual")
        .select("*")
        .eq("fiscal_year_id", yearId);
      if (error) {
        if (isOfflineNetworkError(error)) await loadCached();
        return;
      }
      const next = data ?? [];
      setRows(next);
      void writeOfflineSnapshot(userId, cacheKey, next);
    } catch (cause) {
      if (isOfflineNetworkError(cause)) await loadCached();
    }
  }, [yearId, userId]);

  useEffect(() => {
    void loadYears();
  }, [loadYears]);

  useEffect(() => {
    void loadRows();
  }, [loadRows]);

  useOnlineReload(() => {
    void loadYears();
    void loadRows();
  });

  return (
    <AppShell title={t("budgetVsActual")}>
      <div className="p-4 space-y-4">
        <h1 className="text-xl font-bold">{t("budgetVsActual")}</h1>
        <div className="flex flex-wrap gap-2">
          <Select value={yearId} onValueChange={setYearId}>
            <SelectTrigger className="w-64">
              <SelectValue placeholder={t("selectYear")} />
            </SelectTrigger>
            <SelectContent>
              {years.map((y) => (
                <SelectItem key={y.id} value={y.id}>
                  {y.code} - {y.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="max-w-full overflow-x-auto rounded-lg border border-border">
          <table className="w-full border text-sm">
            <thead>
              <tr>
                <th>{t("account")}</th>
                <th>{t("period")}</th>
                <th>{t("budget")}</th>
                <th>{t("actual")}</th>
                <th>{t("variance")}</th>
                <th>%</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>
                    {r.code} {r.name_ar}
                  </td>
                  <td>{r.period_number ?? t("annually")}</td>
                  <td>{formatMoney(r.budget_amount ?? 0)}</td>
                  <td>{formatMoney(r.actual_amount ?? 0)}</td>
                  <td className={(r.variance ?? 0) >= 0 ? "text-success" : "text-destructive"}>
                    {formatMoney(r.variance ?? 0)}
                  </td>
                  <td>
                    {(r.budget_amount ?? 0) !== 0
                      ? (((r.variance ?? 0) / (r.budget_amount ?? 0)) * 100).toFixed(1) + "%"
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}

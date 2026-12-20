import { useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Badge } from "@/components/ui/badge";
import { useTranslation } from "@/lib/i18n";

export const Route = createFileRoute("/accounting/period-locks")({
  head: () => ({
    meta: [
      { title: "إقفال الفترات المالية | نظام المخزون الذكي" },
      {
        name: "description",
        content: "إقفال الفترات المالية وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:title", content: "إقفال الفترات المالية | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "إقفال الفترات المالية وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PeriodLocksPage,
});

function PeriodLocksPage() {
  const { t } = useTranslation();
  const [years, setYears] = useState<Tables<"fiscal_years">[]>([]);
  const [periods, setPeriods] = useState<Tables<"fiscal_periods">[]>([]);
  const [selectedYear, setSelectedYear] = useState("");

  useEffect(() => {
    supabase
      .from("fiscal_years")
      .select("*")
      .order("start_date", { ascending: false })
      .then(({ data }) => setYears(data ?? []));
  }, []);

  useEffect(() => {
    if (selectedYear) {
      supabase
        .from("fiscal_periods")
        .select("*")
        .eq("fiscal_year_id", selectedYear)
        .order("period_number")
        .then(({ data }) => setPeriods(data ?? []));
    }
  }, [selectedYear]);

  async function toggle(period: Tables<"fiscal_periods">) {
    const newStatus = period.status === "open" ? "temporarily_closed" : "open";
    await supabase
      .from("fiscal_periods")
      .update({
        status: newStatus,
        closed_at: newStatus !== "open" ? new Date().toISOString() : null,
        closed_by:
          newStatus !== "open" ? ((await supabase.auth.getUser()).data.user?.id ?? null) : null,
      })
      .eq("id", period.id);
    setPeriods(periods.map((p) => (p.id === period.id ? { ...p, status: newStatus } : p)));
  }

  return (
    <AppShell title={t("periodLocks")}>
      <div className="p-4 space-y-4">
        <h1 className="text-xl font-bold">{t("periodLocks")}</h1>
        <div className="flex flex-wrap gap-2">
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
        </div>
        <div className="max-w-full overflow-x-auto rounded-lg border border-border">
          <table className="w-full border">
            <thead>
              <tr>
                <th>{t("period")}</th>
                <th>{t("fromDate")}</th>
                <th>{t("toDate")}</th>
                <th>{t("status")}</th>
                <th>{t("action")}</th>
              </tr>
            </thead>
            <tbody>
              {periods.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}</td>
                  <td>{p.start_date}</td>
                  <td>{p.end_date}</td>
                  <td>
                    <Badge variant={p.status === "open" ? "default" : "destructive"}>
                      {p.status === "open" ? t("openStatus") : t("closedStatus")}
                    </Badge>
                  </td>
                  <td>
                    <Button size="sm" variant="outline" onClick={() => toggle(p)}>
                      {p.status === "open" ? t("lock") : t("unlock")}
                    </Button>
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

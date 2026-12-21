import { useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { formatMoney } from "@/lib/money";
import { useTranslation } from "@/lib/i18n";

export const Route = createFileRoute("/accounting/trial-balance")({
  head: () => ({
    meta: [
      { title: "ميزان المراجعة | نظام المخزون الذكي" },
      { name: "description", content: "ميزان المراجعة وإدارة بياناتها في نظام المخزون الذكي." },
      { property: "og:title", content: "ميزان المراجعة | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "ميزان المراجعة وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TrialBalancePage,
});

function TrialBalancePage() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<Database["public"]["Views"]["v_trial_balance"]["Row"][]>([]);
  useEffect(() => {
    supabase
      .from("v_trial_balance")
      .select("*")
      .order("code")
      .then(({ data }) => setRows(data ?? []));
  }, []);
  const td = rows.reduce((s, r) => s + (r.total_debit || 0), 0);
  const tc = rows.reduce((s, r) => s + (r.total_credit || 0), 0);
  return (
    <AppShell title={t("trialBalance")}>
      <div className="p-4">
        <h1 className="text-xl font-bold mb-4">{t("trialBalance")}</h1>
        <div className="max-w-full overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-0 text-sm max-sm:[&_:is(th,td)]:px-1.5">
            <thead>
              <tr>
                <th>{t("code")}</th>
                <th>{t("account")}</th>
                <th className="text-end">{t("debit")}</th>
                <th className="text-end">{t("credit")}</th>
                <th className="text-end">{t("balance")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.account_id}>
                  <td>{r.code}</td>
                  <td>{r.name_ar}</td>
                  <td className="text-end">
                    <bdi>{formatMoney(r.total_debit ?? 0)}</bdi>
                  </td>
                  <td className="text-end">
                    <bdi>{formatMoney(r.total_credit ?? 0)}</bdi>
                  </td>
                  <td className="text-end">
                    <bdi>{formatMoney(r.net_balance ?? 0)}</bdi>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2}>{t("totalLabel")}</td>
                <td className="text-end">
                  <bdi>{formatMoney(td)}</bdi>
                </td>
                <td className="text-end">
                  <bdi>{formatMoney(tc)}</bdi>
                </td>
                <td className="text-end">
                  <bdi>{formatMoney(td - tc)}</bdi>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </AppShell>
  );
}

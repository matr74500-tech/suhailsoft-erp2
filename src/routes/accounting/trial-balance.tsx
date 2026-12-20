import { useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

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
    <AppShell>
      <div className="p-4">
        <h1 className="text-xl font-bold mb-4">ميزان المراجعة</h1>
        <div className="max-w-full overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-0 text-sm max-sm:[&_:is(th,td)]:px-1.5">
            <thead>
              <tr>
                <th>الكود</th>
                <th>الحساب</th>
                <th className="text-end">مدين</th>
                <th className="text-end">دائن</th>
                <th className="text-end">الرصيد</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.account_id}>
                  <td>{r.code}</td>
                  <td>{r.name_ar}</td>
                  <td className="text-end">
                    <bdi>{r.total_debit}</bdi>
                  </td>
                  <td className="text-end">
                    <bdi>{r.total_credit}</bdi>
                  </td>
                  <td className="text-end">
                    <bdi>{r.net_balance}</bdi>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2}>الإجمالي</td>
                <td className="text-end">
                  <bdi>{td}</bdi>
                </td>
                <td className="text-end">
                  <bdi>{tc}</bdi>
                </td>
                <td className="text-end">
                  <bdi>{td - tc}</bdi>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </AppShell>
  );
}

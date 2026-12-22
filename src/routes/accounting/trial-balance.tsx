import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { matchesSearch } from "@/lib/arabic";
import { catalogPages } from "@/lib/catalog-pages";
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
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [withMovement, setWithMovement] = useState(false);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed(false);
    void catalogPages(
      (first, last) =>
        supabase
          .from("v_trial_balance")
          .select("*", { count: "exact" })
          .order("code")
          .order("account_id")
          .range(first, last),
      (row) => row.account_id ?? "",
    )
      .then(({ data }) => {
        if (active) setRows(data);
      })
      .catch(() => {
        if (active) setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  const visible = rows.filter(
    (row) =>
      matchesSearch([row.code, row.name_ar], query) &&
      (!withMovement || Number(row.total_debit) !== 0 || Number(row.total_credit) !== 0),
  );
  const td = rows.reduce((s, r) => s + Number(r.total_debit ?? 0), 0);
  const tc = rows.reduce((s, r) => s + Number(r.total_credit ?? 0), 0);
  return (
    <AppShell title={t("trialBalance")}>
      <div className="p-4">
        <h1 className="text-xl font-bold mb-2">{t("trialBalance")}</h1>
        <p className="mb-4 text-sm text-muted-foreground">
          يعرض هذا الميزان أثر القيود المرحلة على الحسابات.
        </p>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <Input
            aria-label="بحث عن حساب في الميزان"
            placeholder="اسم الحساب أو رمزه"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="w-full sm:w-64"
          />
          <Button
            type="button"
            variant={withMovement ? "default" : "outline"}
            aria-pressed={withMovement}
            onClick={() => setWithMovement((previous) => !previous)}
          >
            حسابات لها حركة فقط
          </Button>
          {!loading && !failed && (
            <span role="status" className="text-sm text-muted-foreground">
              {visible.length} من {rows.length} حساب
            </span>
          )}
        </div>
        {loading && <p role="status">جارٍ تحميل ميزان المراجعة…</p>}
        {failed && (
          <div role="alert" className="space-y-2">
            <p>تعذّر تحميل ميزان المراجعة كاملًا.</p>
            <Button variant="outline" onClick={() => setAttempt((previous) => previous + 1)}>
              إعادة المحاولة
            </Button>
          </div>
        )}
        {!loading && !failed && (
          <>
            <p className="mb-3 text-sm text-muted-foreground">
              الإجماليات تشمل كل الحسابات حتى عند استخدام البحث أو الفلتر.
            </p>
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
                  {visible.map((r) => (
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
                  {visible.length === 0 && (
                    <tr>
                      <td colSpan={5} className="p-4 text-center text-muted-foreground">
                        لا توجد حسابات مطابقة
                      </td>
                    </tr>
                  )}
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
          </>
        )}
      </div>
    </AppShell>
  );
}

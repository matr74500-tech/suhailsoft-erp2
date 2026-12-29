import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import { matchesSearch } from "@/lib/arabic";
import { catalogPages } from "@/lib/catalog-pages";
import { useState, useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpLeft } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { formatMoney } from "@/lib/money";
import { useTranslation } from "@/lib/i18n";
import { useAuth } from "@/lib/use-auth";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  readOfflineSnapshot,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";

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
  const { session } = useAuth();
  const userId = session?.user.id;
  useEffect(() => {
    let active = true;
    const load = async () => {
      const cached = await readOfflineSnapshot<
        Database["public"]["Views"]["v_trial_balance"]["Row"][]
      >(userId, "accounting-trial-balance");
      if (!active) return;
      if (cached) {
        setRows(cached);
        setFailed(false);
        setLoading(false);
      } else {
        setLoading(true);
        setFailed(false);
      }
      if (isBrowserOffline()) {
        if (!cached) setFailed(true);
        setLoading(false);
        return;
      }
      try {
        const { data } = await catalogPages(
          (first, last) =>
            supabase
              .from("v_trial_balance")
              .select("*", { count: "exact" })
              .order("code")
              .order("account_id")
              .range(first, last),
          (row) => row.account_id ?? "",
        );
        if (!active) return;
        setRows(data);
        setFailed(false);
        void writeOfflineSnapshot(userId, "accounting-trial-balance", data);
      } catch (err) {
        if (active && (!cached || !isOfflineNetworkError(err))) setFailed(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    const onOnline = () => void load();
    window.addEventListener("online", onOnline);
    return () => {
      active = false;
      window.removeEventListener("online", onOnline);
    };
  }, [attempt, userId]);
  const visible = rows.filter(
    (row) =>
      matchesSearch([row.code, row.name_ar], query) &&
      (!withMovement || Number(row.total_debit) !== 0 || Number(row.total_credit) !== 0),
  );
  const td = rows.reduce((s, r) => s + Number(r.total_debit ?? 0), 0);
  const tc = rows.reduce((s, r) => s + Number(r.total_credit ?? 0), 0);
  return (
    <AppShell title={t("trialBalance")}>
      <div className="space-y-4 p-4">
        <div>
          <h1 className="text-xl font-bold mb-1">{t("trialBalance")}</h1>
          <p className="text-sm text-muted-foreground">
            يعرض هذا الميزان أثر القيود المرحلة على الحسابات. اضغط على أي حساب لفتح حركاته في
            الأستاذ العام.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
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
            <span role="status" className="text-sm text-muted-foreground tabular-nums">
              {visible.length} من {rows.length} حساب
            </span>
          )}
        </div>
        {loading && (
          <div role="status" aria-label="جارٍ تحميل ميزان المراجعة">
            <TableSkeleton rows={8} cols={5} />
          </div>
        )}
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
            <p className="text-sm text-muted-foreground">
              الإجماليات تشمل كل الحسابات حتى عند استخدام البحث أو الفلتر.
            </p>
            <div className="max-w-full overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full min-w-0 text-sm max-sm:[&_:is(th,td)]:px-1.5 [&_th]:bg-muted/50 [&_th]:px-3 [&_th]:py-2.5 [&_th]:text-start [&_td]:px-3 [&_td]:py-2">
                <thead>
                  <tr className="border-b border-border">
                    <th>{t("code")}</th>
                    <th>{t("account")}</th>
                    <th className="text-end">{t("debit")}</th>
                    <th className="text-end">{t("credit")}</th>
                    <th className="text-end">{t("balance")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visible.map((r) => (
                    <tr key={r.account_id} className="transition-colors hover:bg-muted/35">
                      <td className="font-mono text-muted-foreground tabular-nums">{r.code}</td>
                      <td>
                        {r.code ? (
                          <Link
                            to="/accounting/general-ledger"
                            search={{
                              page: 1,
                              from: "",
                              to: "",
                              account: r.code,
                              account_type: "",
                            }}
                            className="group inline-flex items-center gap-1.5 font-medium text-foreground transition-colors hover:text-primary"
                            title="عرض حركات الحساب في دفتر الأستاذ"
                          >
                            <span>{r.name_ar}</span>
                            <ArrowUpLeft
                              className="size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-hover:text-primary"
                              aria-hidden="true"
                            />
                          </Link>
                        ) : (
                          r.name_ar
                        )}
                      </td>
                      <td className="text-end tabular-nums">
                        <bdi>{formatMoney(r.total_debit ?? 0)}</bdi>
                      </td>
                      <td className="text-end tabular-nums">
                        <bdi>{formatMoney(r.total_credit ?? 0)}</bdi>
                      </td>
                      <td className="text-end font-semibold tabular-nums">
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
                <tfoot className="border-t-2 border-border bg-muted/35 font-bold">
                  <tr>
                    <td colSpan={2}>{t("totalLabel")}</td>
                    <td className="text-end tabular-nums">
                      <bdi>{formatMoney(td)}</bdi>
                    </td>
                    <td className="text-end tabular-nums">
                      <bdi>{formatMoney(tc)}</bdi>
                    </td>
                    <td className="text-end tabular-nums">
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

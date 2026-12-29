import { useDefaultTodayDate } from "@/lib/dates";
import { useState, useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpLeft } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PointDatePresets } from "@/components/DateRangePresets";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/PageState";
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
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";

import type { BalanceSheetItem } from "@/lib/accounting-types";

export const Route = createFileRoute("/accounting/balance-sheet")({
  head: () => ({
    meta: [
      { title: "الميزانية العمومية | نظام المخزون الذكي" },
      { name: "description", content: "الميزانية العمومية وإدارة بياناتها في نظام المخزون الذكي." },
      { property: "og:title", content: "الميزانية العمومية | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "الميزانية العمومية وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BalanceSheetPage,
});

function BalanceSheetAccountRow({ a, to }: { a: BalanceSheetItem; to: string }) {
  return (
    <Link
      to="/accounting/general-ledger"
      search={{ page: 1, from: "", to, account: a.code, account_type: "" }}
      className="group flex justify-between rounded px-1.5 py-2 text-sm transition-colors hover:bg-muted/40"
    >
      <span className="inline-flex items-center gap-1.5 group-hover:text-primary">
        <span className="font-mono text-muted-foreground">{a.code}</span>
        <span>{a.name_ar}</span>
        <ArrowUpLeft
          className="size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-hover:text-primary"
          aria-hidden="true"
        />
      </span>
      <span className="tabular-nums font-medium">{formatMoney(a.balance)}</span>
    </Link>
  );
}

function BalanceSheetPage() {
  const { t } = useTranslation();
  const [to, setTo] = useDefaultTodayDate();
  const [items, setItems] = useState<BalanceSheetItem[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [retry, setRetry] = useState(0);

  const { session } = useAuth();
  const userId = session?.user.id;
  useEffect(() => {
    if (!to) return;
    let active = true;
    const cacheKey = `accounting-balance-sheet:${to}`;
    const load = async () => {
      const cached = await readOfflineSnapshot<BalanceSheetItem[]>(userId, cacheKey);
      if (!active) return;
      if (cached) {
        setItems(cached);
        setStatus("ready");
      } else {
        setStatus("loading");
      }
      if (isBrowserOffline()) {
        if (!cached) setStatus("error");
        return;
      }
      try {
        const { data, error } = await supabase.rpc("get_balances_at_date", { p_date: to });
        if (!active) return;
        if (error) {
          if (!cached || !isOfflineNetworkError(error)) setStatus("error");
          return;
        }
        const next: BalanceSheetItem[] = (data ?? []).flatMap((row) => {
          const type = row.account_type;
          return type === "asset" || type === "liability" || type === "equity"
            ? [
                {
                  ...row,
                  account_type: type as BalanceSheetItem["account_type"],
                  balance: Number(row.balance),
                },
              ]
            : [];
        });
        setItems(next);
        setStatus("ready");
        void writeOfflineSnapshot(userId, cacheKey, next);
      } catch (err) {
        if (active && (!cached || !isOfflineNetworkError(err))) setStatus("error");
      }
    };
    void load();
    const onOnline = () => void load();
    window.addEventListener("online", onOnline);
    return () => {
      active = false;
      window.removeEventListener("online", onOnline);
    };
  }, [to, retry, userId]);

  const sum = (arr: BalanceSheetItem[]) => arr.reduce((s, r) => s + r.balance, 0);
  const assets = items.filter((i) => i.account_type === "asset");
  const liabilities = items.filter((i) => i.account_type === "liability");
  const equity = items.filter((i) => i.account_type === "equity");
  const totalAssets = sum(assets);
  const totalLiabilities = sum(liabilities);
  const totalEquity = sum(equity);
  const isBalanced = Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 0.005;

  return (
    <AppShell title={t("balanceSheet")}>
      <div className="space-y-5 p-4">
        <PageHeader title={t("balanceSheet")} />
        <div className="space-y-3 rounded-xl border border-border bg-card p-3.5">
          <PointDatePresets value={to} onChange={setTo} />
          <div className="max-w-xs space-y-1.5">
            <Label htmlFor="balance-sheet-date">أرصدة الحسابات حتى تاريخ</Label>
            <Input
              id="balance-sheet-date"
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
          </div>
        </div>
        {!to && <EmptyState title="اختر تاريخًا لعرض الميزانية" />}
        {to && status === "loading" && <LoadingState label="جارٍ تحميل أرصدة الميزانية…" />}
        {to && status === "error" && (
          <ErrorState
            message="تعذّر تحميل الميزانية لهذا التاريخ."
            onRetry={() => setRetry((previous) => previous + 1)}
          />
        )}
        {to && status === "ready" && (
          <>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-border bg-card p-5">
                <h3 className="font-bold">{t("assets")}</h3>
                <div className="divide-y divide-border">
                  {assets.map((a) => (
                    <BalanceSheetAccountRow key={a.id} a={a} to={to} />
                  ))}
                </div>
                <div className="flex justify-between border-t border-border pt-2 font-bold">
                  <span>{t("totalAssets")}</span>
                  <span className="tabular-nums">{formatMoney(totalAssets)}</span>
                </div>
              </div>
              <div className="space-y-2 rounded-xl border border-border bg-card p-5">
                <h3 className="font-bold">{t("liabilities")}</h3>
                <div className="divide-y divide-border">
                  {liabilities.map((a) => (
                    <BalanceSheetAccountRow key={a.id} a={a} to={to} />
                  ))}
                </div>
                <div className="flex justify-between border-t border-border pt-2 font-bold">
                  <span>{t("totalLiabilities")}</span>
                  <span className="tabular-nums">{formatMoney(totalLiabilities)}</span>
                </div>
              </div>
              <div className="space-y-2 rounded-xl border border-border bg-card p-5 md:col-span-2">
                <h3 className="font-bold">{t("equity")}</h3>
                <div className="divide-y divide-border">
                  {equity.map((a) => (
                    <BalanceSheetAccountRow key={a.id} a={a} to={to} />
                  ))}
                </div>
                <div className="flex justify-between border-t border-border pt-2 font-bold">
                  <span>{t("totalEquity")}</span>
                  <span className="tabular-nums">{formatMoney(totalEquity)}</span>
                </div>
              </div>
            </div>
            <div
              className={`rounded-xl border px-4 py-3 text-sm font-bold ${
                items.length === 0
                  ? "border-border bg-muted text-muted-foreground"
                  : isBalanced
                    ? "border-success/40 bg-success-soft/60 text-success"
                    : "border-destructive/40 bg-danger-soft/60 text-destructive"
              }`}
            >
              {t("balanceCheck")}{" "}
              {items.length === 0
                ? "لا توجد حسابات متاحة"
                : isBalanced
                  ? t("balanced")
                  : t("unbalanced")}
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}

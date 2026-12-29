type FxRevaluationResult = {
  account_id: string;
  code: string | null;
  currency: string;
  old_rate: number;
  new_rate: number;
  diff: number;
};

import { useCallback, useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { todayISO, useSystemTimezone } from "@/lib/dates";
import { useAuth } from "@/lib/use-auth";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  offlineActionMessage,
  readOfflineSnapshot,
  useOnlineReload,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";

export const Route = createFileRoute("/accounting/fx-revaluation")({
  head: () => ({
    meta: [
      { title: "إعادة تقييم العملات | نظام المخزون الذكي" },
      {
        name: "description",
        content: "إعادة تقييم العملات وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:title", content: "إعادة تقييم العملات | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "إعادة تقييم العملات وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FxRevaluationPage,
});

function FxRevaluationPage() {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [currencies, setCurrencies] = useState<Tables<"currencies">[]>([]);
  const [rates, setRates] = useState<Record<string, string>>({});
  const [results, setResults] = useState<FxRevaluationResult[]>([]);
  const tz = useSystemTimezone();

  const loadCurrencies = useCallback(async () => {
    const cacheKey = "accounting-fx-currencies";
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<Tables<"currencies">[]>(userId, cacheKey);
      if (cached) setCurrencies(cached);
    };
    if (isBrowserOffline()) {
      await loadCached();
      return;
    }
    try {
      const { data, error } = await supabase.from("currencies").select("*");
      if (error) {
        if (isOfflineNetworkError(error)) await loadCached();
        return;
      }
      const next = data ?? [];
      setCurrencies(next);
      void writeOfflineSnapshot(userId, cacheKey, next);
    } catch (cause) {
      if (isOfflineNetworkError(cause)) await loadCached();
    }
  }, [userId]);

  useEffect(() => {
    void loadCurrencies();
  }, [loadCurrencies]);

  useOnlineReload(() => {
    void loadCurrencies();
  });

  async function revalue() {
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("احتساب فروقات العملات"));
      return;
    }
    const { data: balances } = await supabase.from("v_trial_balance").select("*");
    const { data: journalBalances } = await supabase
      .from("journal_lines")
      .select("account_id, debit_base, credit_base, debit_foreign, credit_foreign, currency_code");
    const out: FxRevaluationResult[] = [];
    for (const cur of currencies) {
      if (cur.code === "YER") continue;
      const rate = Number(rates[cur.code] || 1);
      for (const bal of balances ?? []) {
        const lines = (journalBalances ?? []).filter(
          (l) => l.currency_code === cur.code && l.account_id === bal.account_id,
        );
        const foreignBal = lines.reduce(
          (s, l) => s + (l.debit_foreign || 0) - (l.credit_foreign || 0),
          0,
        );
        const newBase = foreignBal * rate;
        const diff = newBase - (bal.net_balance ?? 0);
        if (Math.abs(diff) > 0.01)
          out.push({
            account_id: bal.account_id ?? "",
            code: bal.code ?? null,
            currency: cur.code,
            old_rate: 1,
            new_rate: rate,
            diff,
          });
      }
    }
    setResults(out);
  }

  async function post() {
    if (!results.length) return;
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("ترحيل قيود إعادة التقييم"));
      return;
    }
    const { data: fy } = await supabase
      .from("fiscal_years")
      .select("id")
      .eq("is_current", true)
      .single();
    const { data: fp } = await supabase
      .from("fiscal_periods")
      .select("id")
      .eq("fiscal_year_id", fy?.id ?? "")
      .eq("status", "open")
      .single();
    if (!fy || !fp) return;
    const entry = await supabase
      .from("journal_entries")
      .insert({
        fiscal_year_id: fy.id,
        fiscal_period_id: fp.id,
        entry_date: todayISO(tz),
        entry_type: "fx_revaluation",
        description: "إعادة تقييم العملات",
        status: "posted",
        currency_code: "YER",
        exchange_rate: 1,
        total_debit_base: results.filter((r) => r.diff > 0).reduce((s, r) => s + r.diff, 0),
        total_credit_base: results.filter((r) => r.diff < 0).reduce((s, r) => s - r.diff, 0),
        total_debit_foreign: 0,
        total_credit_foreign: 0,
      })
      .select()
      .single();
    if (entry.data) {
      for (const r of results) {
        await supabase.from("journal_lines").insert({
          journal_entry_id: entry.data.id,
          line_no: 1,
          account_id: r.account_id,
          debit_base: r.diff > 0 ? r.diff : 0,
          credit_base: r.diff < 0 ? -r.diff : 0,
          currency_code: r.currency,
        });
      }
    }
    setResults([]);
  }

  return (
    <AppShell>
      <div className="p-4 space-y-4">
        <h1 className="text-xl font-bold">إعادة تقييم العملات</h1>
        <div className="flex gap-2 flex-wrap">
          {currencies
            .filter((c) => c.code !== "YER")
            .map((c) => (
              <div key={c.code} className="w-48">
                <Label>{c.code}</Label>
                <Input
                  type="number"
                  step="0.0001"
                  value={rates[c.code] || ""}
                  onChange={(e) => setRates({ ...rates, [c.code]: e.target.value })}
                  placeholder="سعر جديد"
                />
              </div>
            ))}
          <Button onClick={revalue} className="mt-6">
            حساب الفروقات
          </Button>
          <Button onClick={post} variant="destructive" className="mt-6" disabled={!results.length}>
            ترحيل قيود إعادة التقييم
          </Button>
        </div>
        {results.length > 0 && (
          <table className="w-full border text-sm">
            <thead>
              <tr>
                <th>الحساب</th>
                <th>العملة</th>
                <th>السعر القديم</th>
                <th>السعر الجديد</th>
                <th>الفرق (قاعدة)</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r, i) => (
                <tr key={i}>
                  <td>{r.code}</td>
                  <td>{r.currency}</td>
                  <td>{r.old_rate}</td>
                  <td>{r.new_rate}</td>
                  <td>{r.diff}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </AppShell>
  );
}

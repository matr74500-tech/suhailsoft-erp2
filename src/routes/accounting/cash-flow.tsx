type CashFlowRow = { type: string; inflows: number; outflows: number; net: number };

import { useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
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
  readOfflineSnapshot,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";

export const Route = createFileRoute("/accounting/cash-flow")({
  head: () => ({
    meta: [
      { title: "التدفقات النقدية | نظام المخزون الذكي" },
      { name: "description", content: "التدفقات النقدية وإدارة بياناتها في نظام المخزون الذكي." },
      { property: "og:title", content: "التدفقات النقدية | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "التدفقات النقدية وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CashFlowPage,
});

function CashFlowPage() {
  const { t } = useTranslation();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [rows, setRows] = useState<CashFlowRow[]>([]);

  const { session } = useAuth();
  const userId = session?.user.id;
  useEffect(() => {
    if (!from || !to) return;
    let active = true;
    const cacheKey = `accounting-cash-flow:${from}:${to}`;
    const load = async () => {
      const cached = await readOfflineSnapshot<CashFlowRow[]>(userId, cacheKey);
      if (active && cached) setRows(cached);
      if (isBrowserOffline()) return;
      try {
        const { data, error } = await supabase
          .from("journal_lines")
          .select(
            "debit_base, credit_base, journal_entries(entry_date, entry_type), accounts!inner(code, name_ar)",
          )
          .gte("journal_entries.entry_date", from)
          .lte("journal_entries.entry_date", to)
          .eq("journal_entries.status", "posted")
          .in("accounts.code", ["1000", "1100"]);
        if (!active || error) return;
        const byType: Record<string, { in: number; out: number }> = {};
        (data ?? []).forEach((l) => {
          const amt = (l.debit_base || 0) - (l.credit_base || 0);
          const type = l.journal_entries.entry_type;
          if (!byType[type]) byType[type] = { in: 0, out: 0 };
          if (amt > 0) byType[type].in += amt;
          else byType[type].out += -amt;
        });
        const next = Object.entries(byType).map(([type, v]) => ({
          type,
          inflows: v.in,
          outflows: v.out,
          net: v.in - v.out,
        }));
        setRows(next);
        void writeOfflineSnapshot(userId, cacheKey, next);
      } catch {
        // Keep cached cash flow offline.
      }
    };
    void load();
    const onOnline = () => void load();
    window.addEventListener("online", onOnline);
    return () => {
      active = false;
      window.removeEventListener("online", onOnline);
    };
  }, [from, to, userId]);

  return (
    <AppShell title={t("cashFlow")}>
      <div className="p-4 space-y-4">
        <h1 className="text-xl font-bold">{t("cashFlow")}</h1>
        <div className="flex flex-wrap gap-2">
          <div>
            <Label>{t("fromDate")}</Label>
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <Label>{t("toDate")}</Label>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>
        <div className="max-w-full overflow-x-auto rounded-lg border border-border">
          <table className="w-full border">
            <thead>
              <tr>
                <th>{t("statementType")}</th>
                <th>{t("inflows")}</th>
                <th>{t("outflows")}</th>
                <th>{t("net")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>{r.type}</td>
                  <td>{formatMoney(r.inflows)}</td>
                  <td>{formatMoney(r.outflows)}</td>
                  <td>{formatMoney(r.net)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td className="font-bold">{t("totalLabel")}</td>
                <td className="font-bold">
                  {formatMoney(rows.reduce((s, r) => s + r.inflows, 0))}
                </td>
                <td className="font-bold">
                  {formatMoney(rows.reduce((s, r) => s + r.outflows, 0))}
                </td>
                <td className="font-bold">{formatMoney(rows.reduce((s, r) => s + r.net, 0))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </AppShell>
  );
}

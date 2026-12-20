import { useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney } from "@/lib/money";
import { useTranslation } from "@/lib/i18n";

export type InvoiceRow = {
  customer_id: string | null;
  total_yer: number;
  posted_at: string;
  customer_name: string;
};

export const Route = createFileRoute("/accounting/aging")({
  head: () => ({
    meta: [
      { title: "أعمار الديون | نظام المخزون الذكي" },
      { name: "description", content: "أعمار الديون وإدارة بياناتها في نظام المخزون الذكي." },
      { property: "og:title", content: "أعمار الديون | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "أعمار الديون وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AgingPage,
});

function AgingPage() {
  const { t } = useTranslation();
  const [aging, setAging] = useState<
    Map<string, { name: string; b0: number; b1: number; b2: number; b3: number; b4: number }>
  >(new Map());
  useEffect(() => {
    supabase
      .from("sales_invoices")
      .select("customer_id, total_yer, posted_at, customers(name)")
      .eq("status", "posted")
      .then(({ data }) => {
        const now = Date.now();
        const map = new Map<
          string,
          { name: string; b0: number; b1: number; b2: number; b3: number; b4: number }
        >();
        (data ?? []).forEach((inv) => {
          const key = inv.customer_id ?? "unknown";
          if (!map.has(key))
            map.set(key, { name: inv.customers?.name ?? key, b0: 0, b1: 0, b2: 0, b3: 0, b4: 0 });
          const posted = inv.posted_at ?? "";
          const days = Math.floor((now - new Date(posted).getTime()) / 86400000);
          const amt = inv.total_yer || 0;
          if (days <= 0) map.get(key)!.b0 += amt;
          else if (days <= 30) map.get(key)!.b1 += amt;
          else if (days <= 60) map.get(key)!.b2 += amt;
          else if (days <= 90) map.get(key)!.b3 += amt;
          else map.get(key)!.b4 += amt;
        });
        setAging(map);
      });
  }, []);
  return (
    <AppShell title={t("aging")}>
      <div className="p-4">
        <h1 className="text-xl font-bold mb-4">{t("aging")}</h1>
        <div className="max-w-full overflow-x-auto rounded-lg border border-border">
          <table className="w-full border">
            <thead>
              <tr>
                <th>{t("customer")}</th>
                <th>{t("agingNotDue")}</th>
                <th>{t("aging1To30")}</th>
                <th>{t("aging31To60")}</th>
                <th>{t("aging61To90")}</th>
                <th>{t("aging90Plus")}</th>
              </tr>
            </thead>
            <tbody>
              {Array.from(aging.entries()).map(([customer_id, data]) => (
                <tr key={customer_id}>
                  <td>{data.name}</td>
                  <td>{formatMoney(data.b0)}</td>
                  <td>{formatMoney(data.b1)}</td>
                  <td>{formatMoney(data.b2)}</td>
                  <td>{formatMoney(data.b3)}</td>
                  <td>{formatMoney(data.b4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}

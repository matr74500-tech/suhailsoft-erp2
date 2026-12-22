import { useState, useEffect, useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney } from "@/lib/money";
import { useAuth } from "@/lib/use-auth";
import { useTranslation } from "@/lib/i18n";

import { catalogPages } from "@/lib/catalog-pages";
import { errorMessage } from "@/lib/utils";
import { formatSystemDate, toDateOnly, useSystemTimezone } from "@/lib/dates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { matchesSearch } from "@/lib/arabic";
import {
  agingBuckets,
  invoiceReceivable,
  receivableAge,
  type AgingBucket,
} from "@/lib/receivable-report";

type AgingRow = { id: string; name: string; amounts: Record<AgingBucket, number> };
const empty = (): Record<AgingBucket, number> => ({
  notDue: 0,
  "1To30": 0,
  "31To60": 0,
  "61To90": 0,
  "90Plus": 0,
  undated: 0,
});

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
  const { session } = useAuth();
  return <AgingScreen key={session?.user.id ?? "anonymous"} />;
}

function AgingScreen() {
  const { t } = useTranslation();
  const tz = useSystemTimezone();
  const { canPage, canAction } = useAuth();
  const canReadSales = canPage("sales") || (canPage("reports") && canAction("reports.view"));
  const today = toDateOnly(new Date(), tz);
  const [aging, setAging] = useState<AgingRow[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!canReadSales) return;
    let active = true;
    setLoading(true);
    setError("");
    void catalogPages(
      (from, to) =>
        supabase
          .from("sales_invoices")
          .select(
            "id,customer_id,customer_name,due_date,total_yer,paid_amount,exchange_rate_to_yer,customers(name,balance_yer)",
            { count: "exact" },
          )
          .eq("status", "posted")
          .not("customer_id", "is", null)
          .order("id")
          .range(from, to),
      (invoice) => invoice.id,
    )
      .then(({ data }) => {
        if (!active) return;
        const customers = new Map<string, AgingRow>();
        for (const invoice of data) {
          if (!invoice.customer_id || (invoice.customers && invoice.customers.balance_yer <= 0))
            continue;
          const amount = invoiceReceivable(invoice);
          if (amount <= 0) continue;
          const row = customers.get(invoice.customer_id) ?? {
            id: invoice.customer_id,
            name: invoice.customers?.name ?? invoice.customer_name ?? invoice.customer_id,
            amounts: empty(),
          };
          row.amounts[receivableAge(invoice.due_date, today)] += amount;
          customers.set(invoice.customer_id, row);
        }
        setAging([...customers.values()].sort((a, b) => a.name.localeCompare(b.name, "ar")));
      })
      .catch((cause) => {
        if (active) {
          setAging([]);
          setError(errorMessage(cause));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reload, today, canReadSales]);

  const visible = useMemo(
    () => aging.filter((row) => !search.trim() || matchesSearch([row.name], search)),
    [aging, search],
  );
  const labels = {
    notDue: t("agingNotDue"),
    "1To30": t("aging1To30"),
    "31To60": t("aging31To60"),
    "61To90": t("aging61To90"),
    "90Plus": t("aging90Plus"),
    undated: "بلا تاريخ استحقاق",
  };
  const totals = visible.reduce((result, row) => {
    for (const bucket of agingBuckets) result[bucket] += row.amounts[bucket];
    return result;
  }, empty());
  return (
    <AppShell title={t("aging")}>
      <div className="space-y-4 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">{t("aging")}</h2>
            <p className="text-sm text-muted-foreground">
              حسب تاريخ الاستحقاق في {formatSystemDate(new Date(), tz, "date")} · ر.ي
            </p>
          </div>
          <div>
            <Label htmlFor="aging-customer">بحث باسم العميل</Label>
            <Input
              id="aging-customer"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          تقدير للمبالغ المتبقية بعد الدفعة المسجلة على الفاتورة. قد يختلف عن رصيد العميل لأن
          السندات والمرتجعات اللاحقة لا تُوزّع هنا على الفواتير.
        </p>
        {!canReadSales ? (
          <p role="alert">يتطلب عرض أعمار الديون صلاحية قراءة المبيعات أو التقارير.</p>
        ) : loading ? (
          <p role="status">جارٍ تحميل جميع الفواتير المرحلة…</p>
        ) : error ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
            <p>تعذر تحميل أعمار الديون: {error}</p>
            <Button size="sm" variant="outline" onClick={() => setReload((value) => value + 1)}>
              إعادة المحاولة
            </Button>
          </div>
        ) : visible.length ? (
          <div className="max-w-full overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[740px] text-start text-sm [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2 [&_th]:text-start">
              <thead className="bg-muted">
                <tr>
                  <th scope="col">{t("customer")}</th>
                  {agingBuckets.map((bucket) => (
                    <th scope="col" key={bucket}>
                      {labels[bucket]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr className="border-t" key={row.id}>
                    <td>{row.name}</td>
                    {agingBuckets.map((bucket) => (
                      <td className="tabular-nums" key={bucket}>
                        {formatMoney(row.amounts[bucket])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t bg-muted/60 font-semibold">
                <tr>
                  <th scope="row">إجمالي النتائج</th>
                  {agingBuckets.map((bucket) => (
                    <td className="tabular-nums" key={bucket}>
                      {formatMoney(totals[bucket])}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <p className="py-6 text-center text-muted-foreground">لا توجد فواتير غير مسددة مطابقة.</p>
        )}
      </div>
    </AppShell>
  );
}

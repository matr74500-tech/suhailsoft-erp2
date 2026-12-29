import { useState, useEffect, useMemo } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpLeft, Copy, Eye, MessageSquare, Receipt } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney } from "@/lib/money";
import { buildWhatsAppUrl } from "@/lib/share";
import { useAuth } from "@/lib/use-auth";
import { useTranslation } from "@/lib/i18n";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  readOfflineSnapshot,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";

import { catalogPages } from "@/lib/catalog-pages";
import { errorMessage } from "@/lib/utils";
import { formatSystemDate, toDateOnly, useSystemTimezone } from "@/lib/dates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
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
  const canReadCustomers = canPage("customers");
  const canReadAccounting = canPage("accounting");
  const today = toDateOnly(new Date(), tz);
  const [aging, setAging] = useState<AgingRow[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [inspectedRow, setInspectedRow] = useState<AgingRow | null>(null);

  const { session } = useAuth();
  const userId = session?.user.id ?? null;

  useEffect(() => {
    const onOnline = () => setReload((value) => value + 1);
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  useEffect(() => {
    if (!canReadSales) return;
    let active = true;
    const cacheKey = `accounting-aging:${today}`;
    setLoading(true);
    setError("");
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<AgingRow[]>(userId, cacheKey);
      if (!active || !cached) return false;
      setAging(cached);
      setLoading(false);
      return true;
    };
    if (isBrowserOffline()) {
      void loadCached().then((found) => {
        if (!active) return;
        if (!found) {
          setAging([]);
          setError("لا يوجد اتصال بالإنترنت ولا توجد نسخة محفوظة لهذا التقرير.");
        }
        setLoading(false);
      });
      return () => {
        active = false;
      };
    }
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
        const rows = [...customers.values()].sort((a, b) => a.name.localeCompare(b.name, "ar"));
        setAging(rows);
        void writeOfflineSnapshot(userId, cacheKey, rows);
      })
      .catch(async (cause) => {
        if (!active) return;
        if (isOfflineNetworkError(cause)) {
          const found = await loadCached();
          if (found) return;
        }
        setAging([]);
        setError(errorMessage(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reload, today, canReadSales, userId]);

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
            <table className="w-full min-w-[780px] text-start text-sm [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2 [&_th]:text-start">
              <thead className="bg-muted">
                <tr>
                  <th scope="col">{t("customer")}</th>
                  {agingBuckets.map((bucket) => (
                    <th scope="col" key={bucket}>
                      {labels[bucket]}
                    </th>
                  ))}
                  <th scope="col">الإجمالي</th>
                  <th scope="col" className="w-12" />
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => {
                  const rowTotal = agingBuckets.reduce((sum, b) => sum + row.amounts[b], 0);
                  return (
                    <tr
                      className="border-t cursor-pointer transition-colors hover:bg-muted/40"
                      key={row.id}
                      onClick={() => setInspectedRow(row)}
                    >
                      <td className="font-medium">{row.name}</td>
                      {agingBuckets.map((bucket) => (
                        <td className="tabular-nums" key={bucket}>
                          {formatMoney(row.amounts[bucket])}
                        </td>
                      ))}
                      <td className="font-bold text-primary tabular-nums">
                        {formatMoney(rowTotal)}
                      </td>
                      <td>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8"
                          aria-label={`معاينة وتحصل ${row.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setInspectedRow(row);
                          }}
                        >
                          <Eye className="size-4 text-muted-foreground" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t bg-muted/60 font-semibold">
                <tr>
                  <th scope="row">إجمالي النتائج</th>
                  {agingBuckets.map((bucket) => (
                    <td className="tabular-nums" key={bucket}>
                      {formatMoney(totals[bucket])}
                    </td>
                  ))}
                  <td className="font-bold text-primary tabular-nums">
                    {formatMoney(agingBuckets.reduce((sum, b) => sum + totals[b], 0))}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <p className="py-6 text-center text-muted-foreground">لا توجد فواتير غير مسددة مطابقة.</p>
        )}
      </div>

      {/* Slide-Over Customer Debt Collection Inspector */}
      <Sheet open={Boolean(inspectedRow)} onOpenChange={(open) => !open && setInspectedRow(null)}>
        <SheetContent side="left" className="w-full overflow-y-auto sm:max-w-md" dir="rtl">
          <SheetHeader>
            <SheetTitle>{inspectedRow?.name}</SheetTitle>
            <SheetDescription>تفصيل المبالغ غير المسددة وإجراءات التحصيل الفورية</SheetDescription>
          </SheetHeader>
          {inspectedRow &&
            (() => {
              const totalDue = agingBuckets.reduce((s, b) => s + inspectedRow.amounts[b], 0);
              const overdueDue =
                inspectedRow.amounts["1To30"] +
                inspectedRow.amounts["31To60"] +
                inspectedRow.amounts["61To90"] +
                inspectedRow.amounts["90Plus"];
              return (
                <div className="mt-4 space-y-4 text-sm">
                  <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border bg-muted/30 p-3">
                    <div>
                      <div className="text-xs text-muted-foreground">إجمالي المستحق</div>
                      <div className="mt-0.5 text-lg font-bold text-primary tabular-nums">
                        {formatMoney(totalDue)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">المتأخر عن السداد</div>
                      <div
                        className={`mt-0.5 text-lg font-bold tabular-nums ${
                          overdueDue > 0 ? "text-destructive" : "text-foreground"
                        }`}
                      >
                        {formatMoney(overdueDue)}
                      </div>
                    </div>
                  </div>

                  <div className="overflow-hidden rounded-lg border border-border">
                    <table className="w-full text-xs [&_th]:bg-muted/50 [&_th]:px-3 [&_th]:py-2 [&_th]:text-start [&_td]:px-3 [&_td]:py-2">
                      <thead>
                        <tr className="border-b border-border">
                          <th>الفترة العمرية</th>
                          <th className="text-end">المبلغ (ر.ي)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {agingBuckets.map((bucket) => (
                          <tr key={bucket}>
                            <td className="font-medium">{labels[bucket]}</td>
                            <td className="text-end font-semibold tabular-nums">
                              {formatMoney(inspectedRow.amounts[bucket])}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                    {canReadCustomers && totalDue > 0 && (
                      <Button asChild size="sm" className="flex-1">
                        <Link
                          to="/customers"
                          search={{
                            voucher: "receipt",
                            prefillCustomerId: inspectedRow.id,
                            amount: String(Math.round(totalDue * 100) / 100),
                          }}
                        >
                          <Receipt className="size-3.5 me-1.5" />
                          تحصيل سند قبض
                        </Link>
                      </Button>
                    )}
                    {(() => {
                      const summaryText = `مرحباً ${inspectedRow.name}، نود تذكيركم بإجمالي الرصيد المستحق: ${formatMoney(totalDue)}${overdueDue > 0 ? ` (منها متأخر السداد: ${formatMoney(overdueDue)})` : ""}. شاكرين تعاونكم.`;
                      return (
                        <>
                          <Button asChild size="sm" variant="outline">
                            <a
                              href={buildWhatsAppUrl(summaryText)}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <MessageSquare className="size-3.5 me-1.5 text-success" />
                              واتساب
                            </a>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              void navigator.clipboard?.writeText(summaryText).then(
                                () => toast.success("تم نسخ رسالة المطالبة"),
                                () => toast.error("تعذّر النسخ"),
                              );
                            }}
                          >
                            <Copy className="size-3.5 me-1.5" />
                            نسخ
                          </Button>
                        </>
                      );
                    })()}
                    {canReadAccounting && (
                      <Button asChild size="sm" variant="outline">
                        <Link
                          to="/accounting/customer-statement"
                          search={{ customerId: inspectedRow.id }}
                        >
                          كشف الحساب
                          <ArrowUpLeft className="size-3.5 ms-1" />
                        </Link>
                      </Button>
                    )}
                  </div>
                </div>
              );
            })()}
        </SheetContent>
      </Sheet>
    </AppShell>
  );
}

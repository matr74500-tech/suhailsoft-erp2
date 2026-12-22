import {
  addDaysISO,
  formatSystemDate,
  toDateOnly,
  useDefaultTodayDate,
  useSystemTimezone,
} from "@/lib/dates";
import { branchScoped } from "@/lib/branch-scope";
import { catalogPages } from "@/lib/catalog-pages";
import { Button } from "@/components/ui/button";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/use-auth";
import { useInventory } from "@/hooks/use-inventory";
import { writeSheet } from "@/lib/inventory-utils";
import { formatMoney } from "@/lib/money";
import type { Tables } from "@/integrations/supabase/types";

import { uniqueChannelName } from "@/lib/realtime";
export const Route = createFileRoute("/reports")({
  head: () => ({
    meta: [
      { title: "تقارير المبيعات والحركة اليومية | نظام المخزون الذكي" },
      {
        name: "description",
        content: "تقارير المبيعات والحركة اليومية وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:title", content: "تقارير المبيعات والحركة اليومية | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "تقارير المبيعات والحركة اليومية وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ReportsPage,
});

type Invoice = Tables<"sales_invoices">;
type Movement = Tables<"stock_movements">;
type CashTransaction = Tables<"cash_transactions">;

function ReportsPage() {
  const { canAction } = useAuth();
  const { products } = useInventory();
  const [businessDate, setBusinessDate] = useDefaultTodayDate();
  const tz = useSystemTimezone();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [cashTransactions, setCashTransactions] = useState<CashTransaction[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let requestNumber = 0;
    setInvoices([]);
    setMovements([]);
    setCashTransactions([]);
    setFailed(false);
    if (!businessDate) {
      setLoading(false);
      return;
    }
    const start = addDaysISO(businessDate, -1) + "T00:00:00Z";
    const end = addDaysISO(businessDate, 2) + "T00:00:00Z";
    const inDay = (row: { created_at: string }) => toDateOnly(row.created_at, tz) === businessDate;

    async function loadReport() {
      const request = ++requestNumber;
      try {
        const [invoiceResult, movementResult, cashResult] = await Promise.all([
          catalogPages(
            (first, last) =>
              branchScoped((apply) =>
                apply(
                  supabase
                    .from("sales_invoices")
                    .select("*", { count: "exact" })
                    .eq("status", "posted")
                    .eq("document_date", businessDate)
                    .order("id")
                    .range(first, last),
                ),
              ),
            (row) => row.id,
          ),
          catalogPages(
            (first, last) =>
              branchScoped((apply) =>
                apply(
                  supabase
                    .from("stock_movements")
                    .select("*", { count: "exact" })
                    .gte("created_at", start)
                    .lt("created_at", end)
                    .order("id")
                    .range(first, last),
                ),
              ),
            (row) => row.id,
          ),
          catalogPages(
            (first, last) =>
              supabase
                .from("cash_transactions")
                .select("*", { count: "exact" })
                .gte("created_at", start)
                .lt("created_at", end)
                .order("id")
                .range(first, last),
            (row) => row.id,
          ),
        ]);
        if (!active || request !== requestNumber) return;
        setInvoices(
          invoiceResult.data.sort((a, b) => String(b.posted_at).localeCompare(String(a.posted_at))),
        );
        setMovements(
          movementResult.data
            .filter(inDay)
            .sort((a, b) => b.created_at.localeCompare(a.created_at)),
        );
        setCashTransactions(
          cashResult.data.filter(inDay).sort((a, b) => b.created_at.localeCompare(a.created_at)),
        );
        setFailed(false);
      } catch {
        if (!active || request !== requestNumber) return;
        setInvoices([]);
        setMovements([]);
        setCashTransactions([]);
        setFailed(true);
      } finally {
        if (active && request === requestNumber) setLoading(false);
      }
    }

    setLoading(true);
    void loadReport();
    const channel = supabase
      .channel(uniqueChannelName(`reports-${businessDate}`))
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "sales_invoices" },
        () => void loadReport(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "stock_movements" },
        () => void loadReport(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "cash_transactions" },
        () => void loadReport(),
      )
      .subscribe();
    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [businessDate, retry, tz]);

  const totals = useMemo(
    () => ({
      salesYer: invoices.reduce((sum, invoice) => sum + Number(invoice.total_yer), 0),
      paidYer: invoices.reduce(
        (sum, invoice) => sum + Number(invoice.paid_amount) * Number(invoice.exchange_rate_to_yer),
        0,
      ),
      drawerYer: cashTransactions
        .filter((item) => item.affects_drawer)
        .reduce((sum, item) => sum + Number(item.amount) * Number(item.rate_to_yer), 0),
    }),
    [invoices, cashTransactions],
  );
  const productNames = useMemo(
    () => new Map(products.map((product) => [product.id, product.name])),
    [products],
  );

  const exportInvoices = () =>
    void writeSheet(
      invoices.map((invoice) => ({
        "#": invoice.number,
        العميل: invoice.customer_name ?? "",
        الحالة: invoice.status,
        "الإجمالي (ر.ي)": Number(invoice.total_yer),
        المدفوع: Number(invoice.paid_amount),
        العملة: invoice.currency_code,
        "سعر الصرف": Number(invoice.exchange_rate_to_yer),
        "تاريخ المستند": invoice.document_date,
        "طريقة الدفع": invoice.payment_method,
      })),
      `تقرير-فواتير-${businessDate}.xlsx`,
    );

  const exportMovements = () =>
    void writeSheet(
      movements.map((movement) => ({
        المنتج: productNames.get(movement.product_id) ?? movement.product_id,
        النوع: movement.kind,
        الكمية: Number(movement.quantity),
        التاريخ: movement.created_at,
        ملاحظات: movement.note ?? "",
      })),
      `تقرير-حركة-${businessDate}.xlsx`,
    );

  const exportCash = () =>
    void writeSheet(
      cashTransactions.map((transaction) => ({
        التاريخ: transaction.created_at,
        المبلغ: Number(transaction.amount),
        العملة: transaction.currency_code,
        "سعر الصرف": Number(transaction.rate_to_yer),
        "يؤثر على الصندوق": transaction.affects_drawer,
      })),
      `تقرير-نقدي-${businessDate}.xlsx`,
    );

  return (
    <AppShell title="تقارير المبيعات والحركة اليومية">
      <div className="space-y-5">
        <section className="rounded-xl bg-card p-5 shadow-card">
          <div className="max-w-xs space-y-1">
            <Label htmlFor="report-date">التاريخ</Label>
            <Input
              id="report-date"
              type="date"
              value={businessDate}
              onChange={(event) => setBusinessDate(event.target.value)}
            />
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            تُجمّع الفواتير حسب تاريخ المستند، والحركة حسب توقيت النظام.
          </p>
          {failed && (
            <div
              role="alert"
              className="mt-3 flex flex-wrap items-center gap-2 text-sm text-destructive"
            >
              تعذّر تحميل بيانات اليوم كاملة.{" "}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setRetry((previous) => previous + 1)}
              >
                إعادة المحاولة
              </Button>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-3 mt-4">
            <div className="rounded-lg bg-muted p-4">
              <div className="text-sm text-muted-foreground">إجمالي المبيعات (ر.ي)</div>
              <strong className="text-xl">
                {failed || loading || !businessDate ? "—" : totals.salesYer.toFixed(2)}
              </strong>
            </div>
            <div className="rounded-lg bg-muted p-4">
              <div className="text-sm text-muted-foreground">المبالغ المدفوعة (ر.ي)</div>
              <strong className="text-xl">
                {failed || loading || !businessDate ? "—" : totals.paidYer.toFixed(2)}
              </strong>
            </div>
            <div className="rounded-lg bg-muted p-4">
              <div className="text-sm text-muted-foreground">
                صافي حركة الصندوق بعد التحويل إلى ر.ي
              </div>
              <strong className="text-xl">
                {failed || loading || !businessDate ? "—" : totals.drawerYer.toFixed(2)}
              </strong>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2 no-print">
            <button
              type="button"
              className="rounded-lg bg-primary px-3 py-2 text-sm font-bold text-primary-foreground"
              onClick={exportCash}
              disabled={!canAction("reports.view") || loading || failed || !businessDate}
            >
              تصدير Excel
            </button>
            <button
              type="button"
              className="rounded-lg border px-3 py-2 text-sm font-bold"
              onClick={() => window.print()}
              disabled={!canAction("reports.view") || loading || failed || !businessDate}
            >
              طباعة PDF
            </button>
          </div>
        </section>

        <section className="rounded-xl bg-card shadow-card">
          <div className="flex items-center justify-between gap-3 border-b p-4 font-bold">
            <h2 className="font-bold">فواتير البيع المرحلة ({invoices.length})</h2>
            <div className="flex gap-2 no-print">
              <button
                type="button"
                className="rounded-lg bg-primary px-3 py-2 text-sm font-bold text-primary-foreground"
                onClick={exportInvoices}
                disabled={!canAction("reports.view") || loading || failed || !businessDate}
              >
                تصدير Excel
              </button>
              <button
                type="button"
                className="rounded-lg border px-3 py-2 text-sm font-bold"
                onClick={() => window.print()}
                disabled={!canAction("reports.view") || loading || failed || !businessDate}
              >
                طباعة PDF
              </button>
            </div>
          </div>
          {loading ? (
            <p className="p-8 text-center text-muted-foreground">جارٍ تحميل التقرير…</p>
          ) : (
            <div className="divide-y">
              {invoices.map((invoice) => (
                <div key={invoice.id} className="flex flex-wrap justify-between gap-2 p-4 text-sm">
                  <div>
                    <strong>فاتورة #{invoice.number}</strong> ·{" "}
                    {invoice.customer_name || "عميل نقدي"}
                    <div className="text-xs text-muted-foreground">
                      {invoice.posted_at ? formatSystemDate(invoice.posted_at, tz) : ""} ·{" "}
                      {invoice.payment_method}
                    </div>
                  </div>
                  <strong>
                    {formatMoney(Number(invoice.total_yer))} · مدفوع{" "}
                    {Number(invoice.paid_amount).toFixed(2)} {invoice.currency_code}
                  </strong>
                </div>
              ))}
              {!failed && invoices.length === 0 && (
                <p className="p-8 text-center text-muted-foreground">
                  لا توجد فواتير مرحلة في هذا اليوم.
                </p>
              )}
            </div>
          )}
        </section>

        <section className="rounded-xl bg-card shadow-card">
          <div className="flex items-center justify-between gap-3 border-b p-4 font-bold">
            <h2 className="font-bold">الحركة اليومية للمخزون ({movements.length})</h2>
            <div className="flex gap-2 no-print">
              <button
                type="button"
                className="rounded-lg bg-primary px-3 py-2 text-sm font-bold text-primary-foreground"
                onClick={exportMovements}
                disabled={!canAction("reports.view") || loading || failed || !businessDate}
              >
                تصدير Excel
              </button>
              <button
                type="button"
                className="rounded-lg border px-3 py-2 text-sm font-bold"
                onClick={() => window.print()}
                disabled={!canAction("reports.view") || loading || failed || !businessDate}
              >
                طباعة PDF
              </button>
            </div>
          </div>
          <div className="divide-y">
            {movements.map((movement) => (
              <div key={movement.id} className="flex flex-wrap justify-between gap-2 p-4 text-sm">
                <div>
                  <strong>{productNames.get(movement.product_id) ?? movement.product_id}</strong> ·{" "}
                  {movement.kind}
                  <div className="text-xs text-muted-foreground">
                    {movement.note ?? ""} · {formatSystemDate(movement.created_at, tz)}
                  </div>
                </div>
                <strong>{Number(movement.quantity).toFixed(2)}</strong>
              </div>
            ))}
            {!loading && !failed && movements.length === 0 && (
              <p className="p-8 text-center text-muted-foreground">
                لا توجد حركات مخزون في هذا اليوم.
              </p>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}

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
import { createFileRoute, Link } from "@tanstack/react-router";
import { ExternalLink, Eye, Receipt } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PointDatePresets } from "@/components/DateRangePresets";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ProfitComparisonPanel } from "@/components/reports/ProfitComparisonPanel";
import { ReconciliationHubPanel } from "@/components/reports/ReconciliationHubPanel";
import { CashierAuditPanel } from "@/components/reports/CashierAuditPanel";
import { BranchPnlPanel } from "@/components/reports/BranchPnlPanel";
import { useAdvancedOpsSettings } from "@/lib/advanced-ops-settings";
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
type SalesItem = Tables<"sales_items">;
type Movement = Tables<"stock_movements">;
type CashTransaction = Tables<"cash_transactions">;

function ReportsPage() {
  const { canAction, canPage, session } = useAuth();
  const { settings: advancedOps } = useAdvancedOpsSettings(session?.user.id);
  const { products } = useInventory();
  const [businessDate, setBusinessDate] = useDefaultTodayDate();
  const tz = useSystemTimezone();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [returns, setReturns] = useState<Tables<"sales_returns">[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [cashTransactions, setCashTransactions] = useState<CashTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [inspectedInvoice, setInspectedInvoice] = useState<Invoice | null>(null);
  const [inspectedItems, setInspectedItems] = useState<SalesItem[]>([]);
  const [inspectorLoading, setInspectorLoading] = useState(false);

  useEffect(() => {
    let active = true;
    let requestNumber = 0;
    setInvoices([]);
    setReturns([]);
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
        const [invoiceResult, returnResult, movementResult, cashResult] = await Promise.all([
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
              supabase
                .from("sales_returns")
                .select("*", { count: "exact" })
                .eq("status", "posted")
                .eq("document_date", businessDate)
                .order("id")
                .range(first, last),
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
        setReturns(returnResult.data);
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
        setReturns([]);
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
        { event: "*", schema: "public", table: "sales_returns" },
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

  useEffect(() => {
    if (!inspectedInvoice) {
      setInspectedItems([]);
      return;
    }
    let active = true;
    setInspectorLoading(true);
    setInspectedItems([]);
    void supabase
      .from("sales_items")
      .select("*")
      .eq("invoice_id", inspectedInvoice.id)
      .then(({ data }) => {
        if (!active) return;
        setInspectedItems(data ?? []);
        setInspectorLoading(false);
      });
    return () => {
      active = false;
    };
  }, [inspectedInvoice]);

  const totals = useMemo(() => {
    const grossSalesYer = invoices.reduce((sum, invoice) => sum + Number(invoice.total_yer), 0);
    const returnsYer = returns.reduce((sum, ret) => sum + Number(ret.total_yer), 0);
    return {
      grossSalesYer,
      returnsYer,
      salesYer: grossSalesYer - returnsYer,
      paidYer: invoices.reduce(
        (sum, invoice) => sum + Number(invoice.paid_amount) * Number(invoice.exchange_rate_to_yer),
        0,
      ),
      drawerYer: cashTransactions
        .filter((item) => item.affects_drawer)
        .reduce((sum, item) => sum + Number(item.amount) * Number(item.rate_to_yer), 0),
    };
  }, [invoices, returns, cashTransactions]);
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
      <Tabs defaultValue="daily" dir="rtl" className="space-y-4">
        <TabsList className="no-print flex h-auto w-full flex-wrap justify-start gap-1 bg-muted/60 p-1 sm:w-fit">
          <TabsTrigger value="daily">التقرير اليومي</TabsTrigger>
          <TabsTrigger value="profit">صافي الربح والمقارنة</TabsTrigger>
          <TabsTrigger value="reconciliation">المطابقة الدورية</TabsTrigger>
          <TabsTrigger value="cashiers">أداء الكاشيرين</TabsTrigger>
          {advancedOps.branchProfitabilityAnalysis && (
            <TabsTrigger value="branches">أرباح الفروع</TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="daily" className="mt-0 space-y-5">
          <div className="space-y-5">
            <section className="rounded-xl bg-card p-5 shadow-card">
              <div className="space-y-2.5">
                <div className="max-w-xs space-y-1">
                  <Label htmlFor="report-date">التاريخ</Label>
                  <Input
                    id="report-date"
                    type="date"
                    value={businessDate}
                    onChange={(event) => setBusinessDate(event.target.value)}
                  />
                </div>
                <PointDatePresets
                  value={businessDate}
                  onChange={setBusinessDate}
                  className="no-print"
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
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 mt-4">
                <div className="rounded-lg bg-muted p-4">
                  <div className="text-sm text-muted-foreground">إجمالي المبيعات (ر.ي)</div>
                  <strong className="text-xl">
                    {failed || loading || !businessDate ? "—" : totals.grossSalesYer.toFixed(2)}
                  </strong>
                </div>
                <div className="rounded-lg bg-muted p-4">
                  <div className="text-sm text-muted-foreground">المرتجعات المرحّلة (ر.ي)</div>
                  <strong className="text-xl text-destructive">
                    {failed || loading || !businessDate ? "—" : totals.returnsYer.toFixed(2)}
                  </strong>
                </div>
                <div className="rounded-lg bg-muted p-4">
                  <div className="text-sm text-muted-foreground">صافي المبيعات (ر.ي)</div>
                  <strong className="text-xl text-success">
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
                    <div
                      key={invoice.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setInspectedInvoice(invoice)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setInspectedInvoice(invoice);
                        }
                      }}
                      className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm transition-colors hover:bg-muted/40 cursor-pointer"
                    >
                      <div>
                        <strong>فاتورة #{invoice.number}</strong> ·{" "}
                        {invoice.customer_name || "عميل نقدي"}
                        <div className="text-xs text-muted-foreground">
                          {invoice.posted_at ? formatSystemDate(invoice.posted_at, tz) : ""} ·{" "}
                          {invoice.payment_method}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <strong className="tabular-nums">
                          {formatMoney(Number(invoice.total_yer))} · مدفوع{" "}
                          {Number(invoice.paid_amount).toFixed(2)} {invoice.currency_code}
                        </strong>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8 shrink-0 no-print"
                          aria-label={`معاينة فاتورة #${invoice.number}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setInspectedInvoice(invoice);
                          }}
                        >
                          <Eye className="size-4 text-muted-foreground" />
                        </Button>
                      </div>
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
                  <div
                    key={movement.id}
                    className="flex flex-wrap justify-between gap-2 p-4 text-sm"
                  >
                    <div>
                      <strong>
                        {productNames.get(movement.product_id) ?? movement.product_id}
                      </strong>{" "}
                      · {movement.kind}
                      <div className="text-xs text-muted-foreground">
                        {movement.note ?? ""} · {formatSystemDate(movement.created_at, tz)}
                      </div>
                    </div>
                    <strong className="tabular-nums">{Number(movement.quantity).toFixed(2)}</strong>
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
        </TabsContent>

        <TabsContent value="profit" className="mt-0">
          <ProfitComparisonPanel />
        </TabsContent>

        <TabsContent value="reconciliation" className="mt-0">
          <ReconciliationHubPanel />
        </TabsContent>

        <TabsContent value="cashiers" className="mt-0">
          <CashierAuditPanel />
        </TabsContent>

        {advancedOps.branchProfitabilityAnalysis && (
          <TabsContent value="branches" className="mt-0">
            <BranchPnlPanel />
          </TabsContent>
        )}
      </Tabs>

      {/* Slide-Over Daily Sales Invoice Inspector */}
      <Sheet
        open={Boolean(inspectedInvoice)}
        onOpenChange={(open) => !open && setInspectedInvoice(null)}
      >
        <SheetContent side="left" className="w-full overflow-y-auto sm:max-w-lg" dir="rtl">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <Receipt className="size-4 text-primary" />
              <span>تفاصيل فاتورة #{inspectedInvoice?.number}</span>
            </SheetTitle>
            <SheetDescription>
              {inspectedInvoice?.customer_name || "عميل نقدي"} ·{" "}
              {inspectedInvoice?.posted_at
                ? formatSystemDate(inspectedInvoice.posted_at, tz)
                : inspectedInvoice?.document_date}
            </SheetDescription>
          </SheetHeader>
          {inspectedInvoice && (
            <div className="mt-4 space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border bg-muted/30 p-3 text-xs">
                <div>
                  <div className="text-muted-foreground">الإجمالي بالريال</div>
                  <div className="mt-0.5 text-base font-bold text-primary tabular-nums">
                    {formatMoney(Number(inspectedInvoice.total_yer))}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">المدفوع</div>
                  <div className="mt-0.5 text-base font-bold text-success tabular-nums">
                    {Number(inspectedInvoice.paid_amount).toFixed(2)}{" "}
                    {inspectedInvoice.currency_code}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">طريقة الدفع</div>
                  <div className="mt-0.5 font-medium">{inspectedInvoice.payment_method}</div>
                </div>
                <div>
                  <div className="text-muted-foreground">الخصم</div>
                  <div className="mt-0.5 font-medium tabular-nums">
                    {formatMoney(Number(inspectedInvoice.discount_yer || 0))}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold">الأصناف</h4>
                {inspectorLoading ? (
                  <TableSkeleton rows={3} cols={3} />
                ) : inspectedItems.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                    لا توجد بنود مسجلة لهذه الفاتورة
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-lg border border-border">
                    <table className="w-full text-xs [&_th]:bg-muted/50 [&_th]:px-2.5 [&_th]:py-2 [&_th]:text-start [&_td]:px-2.5 [&_td]:py-2">
                      <thead>
                        <tr className="border-b border-border">
                          <th>الصنف</th>
                          <th className="text-center">الكمية</th>
                          <th className="text-end">الإجمالي</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border tabular-nums">
                        {inspectedItems.map((item) => (
                          <tr key={item.id}>
                            <td className="font-medium">
                              {productNames.get(item.product_id) || item.product_id}
                            </td>
                            <td className="text-center">{item.quantity}</td>
                            <td className="text-end font-semibold">
                              {formatMoney(Number(item.total_yer))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {canPage("sales") && (
                <div className="border-t border-border pt-3">
                  <Button asChild size="sm" variant="outline" className="w-full">
                    <Link
                      to="/documents_review"
                      search={{ tab: "sales", documentId: inspectedInvoice.id }}
                    >
                      فتح في شاشة مراجعة المستندات
                      <ExternalLink className="size-3.5 ms-1.5" />
                    </Link>
                  </Button>
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </AppShell>
  );
}

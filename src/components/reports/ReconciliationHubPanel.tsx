import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowUpLeft, Copy, Loader2, RefreshCw, Scale, Truck, Users, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useInventory } from "@/hooks/use-inventory";
import { todayISO, useSystemTimezone } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { QuickStatementActions } from "@/components/statements/QuickStatementActions";
import { summarizeRepReconciliation, summarizeSupplierReconciliation } from "@/lib/daily-ops";
import { cn } from "@/lib/utils";

type WalletBalanceRow = {
  id: string;
  name: string;
  current_balance: number | null;
  account_code: string | null;
  is_active: boolean | null;
};

type SectionTab = "suppliers" | "reps" | "wallets";

export function ReconciliationHubPanel() {
  const { settings } = useInventory();
  const tz = useSystemTimezone();
  const shopName = settings?.business_name || settings?.shop_name || "مخزوني ERP";
  const asOfDate = todayISO(tz);
  const [tab, setTab] = useState<SectionTab>("suppliers");
  const [loading, setLoading] = useState(false);

  const [suppliers, setSuppliers] = useState<Array<{ id: string; name: string; phone: string }>>(
    [],
  );
  const [purchaseInvoices, setPurchaseInvoices] = useState<
    Array<{ supplier: string | null; total: number }>
  >([]);
  const [supplierReturns, setSupplierReturns] = useState<
    Array<{ supplier_id: string | null; total_cost: number; status: string }>
  >([]);
  const [vouchers, setVouchers] = useState<
    Array<{
      supplier_id: string | null;
      kind: string;
      amount: number;
      exchange_rate_to_yer: number;
      status: string;
    }>
  >([]);
  const [reps, setReps] = useState<Array<{ id: string; name: string; phone: string | null }>>([]);
  const [invoices, setInvoices] = useState<
    Array<{
      sales_rep_id: string | null;
      total_yer: number;
      paid_amount: number;
      exchange_rate_to_yer: number;
      status: string;
    }>
  >([]);
  const [commissions, setCommissions] = useState<
    Array<{ rep_id: string; commission_amount: number; paid: boolean }>
  >([]);
  const [wallets, setWallets] = useState<WalletBalanceRow[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [supRes, poRes, srRes, vRes, repRes, invRes, commRes, walRes] = await Promise.all([
        supabase.from("suppliers").select("id,name,phone").order("name"),
        supabase.from("purchase_invoices").select("supplier,total").limit(500),
        supabase.from("supplier_returns").select("supplier_id,total_cost,status").limit(500),
        supabase
          .from("vouchers")
          .select("supplier_id,kind,amount,exchange_rate_to_yer,status")
          .not("supplier_id", "is", null)
          .limit(500),
        supabase.from("sales_representatives").select("id,name,phone").order("name"),
        supabase
          .from("sales_invoices")
          .select("sales_rep_id,total_yer,paid_amount,exchange_rate_to_yer,status")
          .eq("status", "posted")
          .not("sales_rep_id", "is", null)
          .limit(500),
        supabase.from("rep_commissions").select("rep_id,commission_amount,paid").limit(500),
        supabase
          .from("wallets_with_balance")
          .select("id,name,current_balance,account_code,is_active")
          .order("name"),
      ]);
      setSuppliers(supRes.data ?? []);
      setPurchaseInvoices(poRes.data ?? []);
      setSupplierReturns(srRes.data ?? []);
      setVouchers(vRes.data ?? []);
      setReps(repRes.data ?? []);
      setInvoices(invRes.data ?? []);
      setCommissions(commRes.data ?? []);
      setWallets(
        (walRes.data ?? []).filter((w): w is WalletBalanceRow => Boolean(w.id) && Boolean(w.name)),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const supplierRows = useMemo(
    () => summarizeSupplierReconciliation(suppliers, purchaseInvoices, supplierReturns, vouchers),
    [suppliers, purchaseInvoices, supplierReturns, vouchers],
  );
  const repRows = useMemo(
    () => summarizeRepReconciliation(reps, invoices, commissions),
    [reps, invoices, commissions],
  );

  const totalSupplierDue = supplierRows.reduce((s, r) => s + r.estimatedDue, 0);
  const totalUnpaidCommissions = repRows.reduce((s, r) => s + r.unpaidCommissions, 0);
  const totalWalletsBalance = wallets.reduce((s, w) => s + (Number(w.current_balance) || 0), 0);

  async function copySnapshot() {
    const lines = [
      "ملخص المطابقة الدورية السريعة",
      `• إجمالي مستحقات الموردين التقديرية: ${formatMoney(totalSupplierDue)} ر.ي (${supplierRows.length} مورد)`,
      `• عمولات المناديب غير المدفوعة: ${formatMoney(totalUnpaidCommissions)} ر.ي (${repRows.length} مندوب)`,
      `• إجمالي أرصدة المحافظ الإلكترونية: ${formatMoney(totalWalletsBalance)} ر.ي (${wallets.length} محفظة)`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast.success("تم نسخ ملخص المطابقة الدورية");
    } catch {
      toast.error("تعذر النسخ");
    }
  }

  return (
    <section
      className="rounded-xl border border-border bg-card p-5 shadow-card space-y-4"
      dir="rtl"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-info-soft text-info">
            <Scale className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-bold text-foreground">
              مطابقة سريعة لكشوفات الموردين والمناديب والمحافظ
            </h2>
            <p className="text-xs text-muted-foreground">
              ملخص موحّد لتصفية الحسابات الشهرية والتأكد من تطابق الأرصدة
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => void copySnapshot()}>
            <Copy className="size-4" />
            نسخ الملخص
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadAll()}
            disabled={loading}
          >
            {loading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
            تحديث
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => setTab("suppliers")}
          className={cn(
            "rounded-xl border p-4 text-start transition-colors",
            tab === "suppliers"
              ? "border-primary bg-secondary/45"
              : "border-border bg-muted/20 hover:border-primary/40",
          )}
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <Truck className="size-4 text-primary" /> مستحقات الموردين التقديرية
          </div>
          <div dir="ltr" className="mt-1 text-start text-xl font-bold tabular-nums text-foreground">
            {formatMoney(totalSupplierDue)} ر.ي
          </div>
          <div className="text-[11px] text-muted-foreground">{supplierRows.length} مورد نشط</div>
        </button>

        <button
          type="button"
          onClick={() => setTab("reps")}
          className={cn(
            "rounded-xl border p-4 text-start transition-colors",
            tab === "reps"
              ? "border-primary bg-secondary/45"
              : "border-border bg-muted/20 hover:border-primary/40",
          )}
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <Users className="size-4 text-warning-foreground" /> عمولات المناديب المستحقة
          </div>
          <div dir="ltr" className="mt-1 text-start text-xl font-bold tabular-nums text-foreground">
            {formatMoney(totalUnpaidCommissions)} ر.ي
          </div>
          <div className="text-[11px] text-muted-foreground">{repRows.length} مندوب</div>
        </button>

        <button
          type="button"
          onClick={() => setTab("wallets")}
          className={cn(
            "rounded-xl border p-4 text-start transition-colors",
            tab === "wallets"
              ? "border-primary bg-secondary/45"
              : "border-border bg-muted/20 hover:border-primary/40",
          )}
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <Wallet className="size-4 text-success" /> أرصدة المحافظ الإلكترونية
          </div>
          <div dir="ltr" className="mt-1 text-start text-xl font-bold tabular-nums text-success">
            {formatMoney(totalWalletsBalance)} ر.ي
          </div>
          <div className="text-[11px] text-muted-foreground">{wallets.length} محفظة</div>
        </button>
      </div>

      {tab === "suppliers" && (
        <div className="space-y-2">
          <div className="flex justify-end">
            <Button asChild variant="outline" size="sm" className="h-8 text-xs">
              <Link to="/suppliers">
                إدارة الموردين <ArrowUpLeft className="size-3.5 ms-1" />
              </Link>
            </Button>
          </div>
          {supplierRows.length === 0 ? (
            <p className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
              لا توجد حركات مشتريات أو دفعات موردين حالياً.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="p-3 text-start">المورد</th>
                    <th className="p-3 text-end">المشتريات</th>
                    <th className="p-3 text-end">المردودات</th>
                    <th className="p-3 text-end">المدفوع</th>
                    <th className="p-3 text-end">الصافي التقديري</th>
                    <th className="p-3 text-center">كشف الحساب</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border tabular-nums">
                  {supplierRows.map((row) => (
                    <tr key={row.id}>
                      <td className="p-3 font-semibold">{row.name}</td>
                      <td className="p-3 text-end">{formatMoney(row.purchasesTotal)}</td>
                      <td className="p-3 text-end text-muted-foreground">
                        {formatMoney(row.returnsTotal)}
                      </td>
                      <td className="p-3 text-end text-success">
                        {formatMoney(row.paymentsTotal)}
                      </td>
                      <td
                        className={cn(
                          "p-3 text-end font-bold",
                          row.estimatedDue > 0 ? "text-destructive" : "text-success",
                        )}
                      >
                        {formatMoney(row.estimatedDue)} ر.ي
                      </td>
                      <td className="p-3 text-center">
                        <QuickStatementActions
                          phone={suppliers.find((s) => s.id === row.id)?.phone}
                          statement={{
                            partyType: "supplier",
                            partyName: row.name,
                            shopName,
                            asOfDate,
                            currency: "YER",
                            metrics: [
                              {
                                label: "إجمالي المشتريات",
                                value: `${formatMoney(row.purchasesTotal)} ر.ي`,
                              },
                              { label: "المردودات", value: `${formatMoney(row.returnsTotal)} ر.ي` },
                              {
                                label: "المدفوعات",
                                value: `${formatMoney(row.paymentsTotal)} ر.ي`,
                              },
                            ],
                            closingBalanceLabel: "الصافي التقديري للمورد",
                            closingBalanceValue: `${formatMoney(row.estimatedDue)} ر.ي`,
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "reps" && (
        <div className="space-y-2">
          <div className="flex justify-end">
            <Button asChild variant="outline" size="sm" className="h-8 text-xs">
              <Link to="/sales_reps">
                إدارة المناديب والعمولات <ArrowUpLeft className="size-3.5 ms-1" />
              </Link>
            </Button>
          </div>
          {repRows.length === 0 ? (
            <p className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
              لا يوجد مندوبون مسجلون.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="p-3 text-start">المندوب</th>
                    <th className="p-3 text-center">الفواتير</th>
                    <th className="p-3 text-end">المبيعات</th>
                    <th className="p-3 text-end">التحصيل</th>
                    <th className="p-3 text-end">عمولة مدفوعة</th>
                    <th className="p-3 text-end">عمولة مستحقة</th>
                    <th className="p-3 text-center">كشف الحساب</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border tabular-nums">
                  {repRows.map((row) => (
                    <tr key={row.id}>
                      <td className="p-3 font-semibold">{row.name}</td>
                      <td className="p-3 text-center">{row.invoiceCount}</td>
                      <td className="p-3 text-end">{formatMoney(row.salesTotal)}</td>
                      <td className="p-3 text-end text-success">
                        {formatMoney(row.collectedTotal)}
                      </td>
                      <td className="p-3 text-end text-muted-foreground">
                        {formatMoney(row.paidCommissions)}
                      </td>
                      <td className="p-3 text-end font-bold text-destructive">
                        {formatMoney(row.unpaidCommissions)} ر.ي
                      </td>
                      <td className="p-3 text-center">
                        <QuickStatementActions
                          phone={reps.find((r) => r.id === row.id)?.phone}
                          statement={{
                            partyType: "rep",
                            partyName: row.name,
                            shopName,
                            asOfDate,
                            currency: "YER",
                            metrics: [
                              { label: "عدد الفواتير", value: String(row.invoiceCount) },
                              {
                                label: "إجمالي المبيعات",
                                value: `${formatMoney(row.salesTotal)} ر.ي`,
                              },
                              { label: "التحصيل", value: `${formatMoney(row.collectedTotal)} ر.ي` },
                              {
                                label: "عمولة مدفوعة",
                                value: `${formatMoney(row.paidCommissions)} ر.ي`,
                              },
                            ],
                            closingBalanceLabel: "عمولة مستحقة",
                            closingBalanceValue: `${formatMoney(row.unpaidCommissions)} ر.ي`,
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "wallets" && (
        <div className="space-y-2">
          <div className="flex justify-end">
            <Button asChild variant="outline" size="sm" className="h-8 text-xs">
              <Link to="/wallets">
                إقفال ومطابقة المحافظ <ArrowUpLeft className="size-3.5 ms-1" />
              </Link>
            </Button>
          </div>
          {wallets.length === 0 ? (
            <p className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
              لا توجد محافظ إلكترونية مسجلة.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="p-3 text-start">المحفظة</th>
                    <th className="p-3 text-center">رقم الحساب</th>
                    <th className="p-3 text-center">الحالة</th>
                    <th className="p-3 text-end">الرصيد الدفتري</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border tabular-nums">
                  {wallets.map((w) => (
                    <tr key={w.id}>
                      <td className="p-3 font-semibold">{w.name}</td>
                      <td className="p-3 text-center font-mono text-xs text-muted-foreground">
                        {w.account_code ?? "—"}
                      </td>
                      <td className="p-3 text-center">
                        <span
                          className={cn(
                            "rounded-md px-2 py-0.5 text-xs font-semibold",
                            w.is_active
                              ? "bg-success-soft text-success"
                              : "bg-muted text-muted-foreground",
                          )}
                        >
                          {w.is_active ? "نشط" : "متوقف"}
                        </span>
                      </td>
                      <td className="p-3 text-end font-bold text-primary">
                        {formatMoney(Number(w.current_balance) || 0)} ر.ي
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

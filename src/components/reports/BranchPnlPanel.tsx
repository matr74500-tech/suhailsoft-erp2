import { useCallback, useEffect, useMemo, useState } from "react";
import { Building2, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useInventory } from "@/hooks/use-inventory";
import { formatMoney } from "@/lib/money";
import { addDaysISO, todayISO, useSystemTimezone } from "@/lib/dates";
import {
  computeBranchPnl,
  type BranchExpenseInput,
  type BranchInput,
  type BranchInvoiceInput,
  type BranchReturnInput,
  type BranchSalesItemInput,
} from "@/lib/phase4-ops";
import { cn } from "@/lib/utils";

type RangePreset = "month" | "quarter" | "prev_month";

export function BranchPnlPanel() {
  const { products, warehouses } = useInventory();
  const tz = useSystemTimezone();
  const [preset, setPreset] = useState<RangePreset>("month");
  const [loading, setLoading] = useState(false);

  const [branches, setBranches] = useState<BranchInput[]>([]);
  const [invoices, setInvoices] = useState<BranchInvoiceInput[]>([]);
  const [salesItems, setSalesItems] = useState<BranchSalesItemInput[]>([]);
  const [lineCosts, setLineCosts] = useState<Map<string, number>>(new Map());
  const [returns, setReturns] = useState<BranchReturnInput[]>([]);
  const [expenses, setExpenses] = useState<BranchExpenseInput[]>([]);

  const range = useMemo(() => {
    const today = todayISO(tz);
    const monthStart = `${today.slice(0, 7)}-01`;
    if (preset === "month") return { from: monthStart, to: today };
    if (preset === "quarter") return { from: addDaysISO(today, -89), to: today };
    const prevEnd = addDaysISO(monthStart, -1);
    const prevStart = `${prevEnd.slice(0, 7)}-01`;
    return { from: prevStart, to: prevEnd };
  }, [preset, tz]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [brRes, invRes, retRes, expRes] = await Promise.all([
        supabase.from("branches").select("id,name,code").order("name"),
        supabase
          .from("sales_invoices")
          .select("id,branch_id,warehouse_id,total_yer,status")
          .eq("status", "posted")
          .gte("document_date", range.from)
          .lte("document_date", range.to)
          .limit(2000),
        supabase
          .from("sales_returns")
          .select("warehouse_id,total_yer,status")
          .eq("status", "posted")
          .gte("document_date", range.from)
          .lte("document_date", range.to)
          .limit(1000),
        supabase
          .from("general_expenses")
          .select("amount,rate_to_yer")
          .gte("expense_date", range.from)
          .lte("expense_date", range.to)
          .limit(1000),
      ]);

      setBranches(brRes.data ?? []);
      const invRows = invRes.data ?? [];
      setInvoices(invRows);
      setReturns(retRes.data ?? []);
      setExpenses(
        (expRes.data ?? []).map((e) => ({
          amount: Number(e.amount) || 0,
          exchange_rate_to_yer: Number(e.rate_to_yer) || 1,
        })),
      );

      if (invRows.length === 0) {
        setSalesItems([]);
        setLineCosts(new Map());
        return;
      }

      const items: BranchSalesItemInput[] = [];
      for (let i = 0; i < invRows.length; i += 200) {
        const ids = invRows.slice(i, i + 200).map((r) => r.id);
        const { data } = await supabase
          .from("sales_items")
          .select("id,invoice_id,product_id,quantity")
          .in("invoice_id", ids)
          .limit(2000);
        if (data) items.push(...data);
      }
      setSalesItems(items);

      const costs = new Map<string, number>();
      for (let i = 0; i < items.length; i += 200) {
        const lineIds = items.slice(i, i + 200).map((it) => it.id);
        const { data } = await supabase
          .from("sale_line_snapshots")
          .select("line_id,unit_cost")
          .in("line_id", lineIds)
          .limit(2000);
        if (data) {
          for (const snap of data) {
            costs.set(snap.line_id, Number(snap.unit_cost) || 0);
          }
        }
      }
      setLineCosts(costs);
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    void load();
  }, [load]);

  const productCostById = useMemo(
    () => new Map(products.map((p) => [p.id, Number(p.cost || 0)])),
    [products],
  );

  const { rows, totals } = useMemo(
    () =>
      computeBranchPnl(
        branches,
        warehouses,
        invoices,
        salesItems,
        lineCosts,
        productCostById,
        returns,
        expenses,
      ),
    [branches, warehouses, invoices, salesItems, lineCosts, productCostById, returns, expenses],
  );

  return (
    <section
      className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-card"
      dir="rtl"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
            <Building2 className="size-4 text-primary" />
            أرباح وخسائر الفروع الموحّدة
          </h2>
          <p className="text-xs text-muted-foreground">
            مقارنة المبيعات وتكلفة البضاعة وهامش الربح لكل فرع مع الإجمالي الموحّد ({range.from} →{" "}
            {range.to})
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs">
            {(
              [
                ["month", "هذا الشهر"],
                ["prev_month", "الشهر السابق"],
                ["quarter", "آخر 90 يوم"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPreset(id)}
                className={cn(
                  "rounded-md px-3 py-1 font-semibold transition-colors",
                  preset === id
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            onClick={() => void load()}
            disabled={loading}
            aria-label="تحديث أرباح الفروع"
          >
            {loading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
          </Button>
        </div>
      </div>

      {/* Consolidated Summary Strip */}
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-border bg-muted/30 p-3">
          <div className="text-xs text-muted-foreground">صافي المبيعات الموحّد</div>
          <div className="mt-1 text-lg font-bold text-foreground tabular-nums">
            {formatMoney(totals.netSales)}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-muted/30 p-3">
          <div className="text-xs text-muted-foreground">مجمل الربح ({totals.grossMarginPct}%)</div>
          <div className="mt-1 text-lg font-bold text-primary tabular-nums">
            {formatMoney(totals.grossProfit)}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-muted/30 p-3">
          <div className="text-xs text-muted-foreground">المصروفات العامة</div>
          <div className="mt-1 text-lg font-bold text-warning-foreground tabular-nums">
            {formatMoney(totals.expenses)}
          </div>
        </div>
        <div className="rounded-lg border border-primary/35 bg-primary/8 p-3">
          <div className="text-xs text-muted-foreground">
            صافي الربح الموحّد ({totals.netMarginPct}%)
          </div>
          <div
            className={cn(
              "mt-1 text-lg font-black tabular-nums",
              totals.netProfit >= 0 ? "text-success" : "text-destructive",
            )}
          >
            {formatMoney(totals.netProfit)}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="p-8 text-center text-sm text-muted-foreground">
          جارٍ تجميع بيانات الفروع…
        </div>
      ) : rows.length === 0 ? (
        <div className="p-8 text-center text-sm text-muted-foreground">
          لا توجد فواتير أو مصروفات مسجّلة خلال هذه الفترة.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[740px] text-xs [&_th]:bg-muted/45 [&_th]:px-3 [&_th]:py-2.5 [&_th]:text-start [&_td]:px-3 [&_td]:py-2.5">
            <thead>
              <tr className="border-b border-border">
                <th>الفرع</th>
                <th className="text-center">الفواتير</th>
                <th className="text-end">صافي المبيعات</th>
                <th className="text-end">تكلفة البضاعة</th>
                <th className="text-end">مجمل الربح</th>
                <th className="text-center">الهامش%</th>
                <th className="text-end">المصروفات</th>
                <th className="text-end">صافي الربح</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border tabular-nums">
              {rows.map((r) => (
                <tr key={r.branchId} className="hover:bg-muted/25">
                  <td className="font-semibold text-foreground">{r.branchName}</td>
                  <td className="text-center">{r.invoiceCount}</td>
                  <td className="text-end">{formatMoney(r.netSales)}</td>
                  <td className="text-end text-muted-foreground">{formatMoney(r.cogs)}</td>
                  <td className="text-end font-semibold text-primary">
                    {formatMoney(r.grossProfit)}
                  </td>
                  <td className="text-center">{r.grossMarginPct}%</td>
                  <td className="text-end text-muted-foreground">{formatMoney(r.expenses)}</td>
                  <td
                    className={cn(
                      "text-end font-bold",
                      r.netProfit >= 0 ? "text-success" : "text-destructive",
                    )}
                  >
                    {formatMoney(r.netProfit)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-border bg-muted/45 font-bold tabular-nums">
                <td>{totals.branchName}</td>
                <td className="text-center">{totals.invoiceCount}</td>
                <td className="text-end">{formatMoney(totals.netSales)}</td>
                <td className="text-end">{formatMoney(totals.cogs)}</td>
                <td className="text-end text-primary">{formatMoney(totals.grossProfit)}</td>
                <td className="text-center">{totals.grossMarginPct}%</td>
                <td className="text-end">{formatMoney(totals.expenses)}</td>
                <td
                  className={cn(
                    "text-end",
                    totals.netProfit >= 0 ? "text-success" : "text-destructive",
                  )}
                >
                  {formatMoney(totals.netProfit)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}

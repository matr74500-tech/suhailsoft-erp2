import { useCallback, useEffect, useMemo, useState } from "react";
import { Copy, FileSpreadsheet, Loader2, MessageSquare, Printer, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useInventory } from "@/hooks/use-inventory";
import { formatMoney } from "@/lib/money";
import { buildWhatsAppUrl } from "@/lib/share";
import { branchScoped } from "@/lib/branch-scope";
import {
  buildEndOfDayPrintHtml,
  buildEndOfDayWhatsAppText,
  computeEndOfDaySummary,
  type DailyCashTxInput,
  type DailyExpenseInput,
  type DailyInvoiceInput,
  type DailyReturnInput,
  type DailyVoucherInput,
} from "@/lib/daily-ops";

interface EndOfDaySummaryCardProps {
  businessDate: string;
  cashTransactions?: DailyCashTxInput[];
}

function printHtmlViaIframe(html: string) {
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.visibility = "hidden";
  document.body.appendChild(iframe);
  const cleanup = () => {
    setTimeout(() => {
      iframe.remove();
    }, 800);
  };
  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      cleanup();
    }
  };
  iframe.srcdoc = html;
}

export function EndOfDaySummaryCard({ businessDate, cashTransactions }: EndOfDaySummaryCardProps) {
  const { settings } = useInventory();
  const shopName = settings?.business_name || settings?.shop_name || "مخزوني ERP";

  const [loading, setLoading] = useState(false);
  const [invoices, setInvoices] = useState<DailyInvoiceInput[]>([]);
  const [returns, setReturns] = useState<DailyReturnInput[]>([]);
  const [expenses, setExpenses] = useState<DailyExpenseInput[]>([]);
  const [vouchers, setVouchers] = useState<DailyVoucherInput[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);

  const loadData = useCallback(async () => {
    if (!businessDate) return;
    setLoading(true);
    setLoadFailed(false);
    try {
      const [invRes, retRes, expRes, vouRes] = await Promise.all([
        branchScoped((apply) =>
          apply(
            supabase
              .from("sales_invoices")
              .select("total_yer,paid_amount,exchange_rate_to_yer,payment_method,status")
              .eq("document_date", businessDate)
              .eq("status", "posted"),
          ),
        ),
        supabase
          .from("sales_returns")
          .select("total_yer,status")
          .eq("document_date", businessDate)
          .eq("status", "posted"),
        supabase
          .from("general_expenses")
          .select("amount,rate_to_yer")
          .eq("expense_date", businessDate),
        supabase
          .from("vouchers")
          .select("kind,amount,exchange_rate_to_yer,status")
          .eq("document_date", businessDate)
          .eq("status", "posted"),
      ]);
      if (invRes.error && retRes.error && expRes.error && vouRes.error) {
        setLoadFailed(true);
        return;
      }
      setInvoices((invRes.data ?? []) as DailyInvoiceInput[]);
      setReturns((retRes.data ?? []) as DailyReturnInput[]);
      setExpenses((expRes.data ?? []) as DailyExpenseInput[]);
      setVouchers((vouRes.data ?? []) as DailyVoucherInput[]);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [businessDate]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const summary = useMemo(
    () =>
      computeEndOfDaySummary({
        invoices,
        returns,
        expenses,
        vouchers,
        ...(cashTransactions && cashTransactions.length > 0 ? { cashTransactions } : {}),
      }),
    [invoices, returns, expenses, vouchers, cashTransactions],
  );

  const shareText = useMemo(
    () => buildEndOfDayWhatsAppText(summary, { date: businessDate, shopName }),
    [summary, businessDate, shopName],
  );

  async function copySummary() {
    try {
      await navigator.clipboard.writeText(shareText);
      toast.success("تم نسخ ملخص إقفال اليوم إلى الحافظة");
    } catch {
      toast.error("تعذر نسخ الملخص");
    }
  }

  function printSummary() {
    const html = buildEndOfDayPrintHtml(summary, { date: businessDate, shopName });
    printHtmlViaIframe(html);
  }

  const whatsAppHref = buildWhatsAppUrl(shareText);

  const statTiles = [
    {
      label: "إجمالي المبيعات",
      sub: `${summary.invoiceCount} فاتورة`,
      value: summary.grossSalesYer,
      tone: "bg-secondary text-primary border-primary/20",
    },
    {
      label: "نقدي",
      sub: "دخول الصندوق",
      value: summary.cashSalesYer,
      tone: "bg-success-soft text-success border-success/25",
    },
    {
      label: "آجل",
      sub: "ذمم عملاء",
      value: summary.creditSalesYer,
      tone: "bg-warning-soft text-warning-foreground border-warning/35",
    },
    {
      label: "تحويل بنكي",
      sub: "حسابات بنكية",
      value: summary.transferSalesYer,
      tone: "bg-info-soft text-info border-info/25",
    },
    {
      label: "بطاقة / شبكة",
      sub: "نقاط بيع",
      value: summary.cardSalesYer,
      tone: "bg-muted text-foreground border-border",
    },
    {
      label: "محافظ إلكترونية",
      sub: "دفع إلكتروني",
      value: summary.walletSalesYer,
      tone: "bg-accent text-accent-foreground border-accent-foreground/20",
    },
  ];

  return (
    <section
      aria-label="ملخص إقفال اليوم"
      className="rounded-xl border border-primary/20 bg-card p-5 shadow-card space-y-4"
      dir="rtl"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
            <FileSpreadsheet className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-bold text-foreground">ملخص إقفال اليوم السريع</h2>
            <p className="text-xs text-muted-foreground">
              تاريخ {businessDate || "اليوم"} · مبيعات ومرتجعات ومصروفات وسندات في بطاقة واحدة
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadData()}
            disabled={loading}
          >
            {loading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
            تحديث
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => void copySummary()}>
            <Copy className="size-4" />
            نسخ الملخص
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={printSummary}>
            <Printer className="size-4" />
            طباعة
          </Button>
          <Button
            asChild
            size="sm"
            className="bg-success text-success-foreground hover:bg-success/90"
          >
            <a href={whatsAppHref} target="_blank" rel="noopener noreferrer">
              <MessageSquare className="size-4" />
              إرسال واتساب للإدارة
            </a>
          </Button>
        </div>
      </div>

      {loadFailed ? (
        <div role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-destructive">
          تعذّر تحميل بعض بيانات الملخص اليومي. جرّب التحديث مجدداً.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {statTiles.map((tile) => (
              <div key={tile.label} className={`rounded-xl border px-3 py-2.5 ${tile.tone}`}>
                <div className="text-[11px] font-semibold opacity-85">{tile.label}</div>
                <div dir="ltr" className="mt-1 text-start text-base font-bold tabular-nums">
                  {formatMoney(tile.value)}
                </div>
                <div className="text-[10px] opacity-75">{tile.sub}</div>
              </div>
            ))}
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-lg border border-border bg-muted/25 px-3 py-2 text-xs">
              <div className="text-muted-foreground">المرتجعات ({summary.returnCount})</div>
              <div
                dir="ltr"
                className="mt-0.5 text-start text-sm font-bold text-destructive tabular-nums"
              >
                -{formatMoney(summary.returnsYer)} ر.ي
              </div>
            </div>
            <div className="rounded-lg border border-border bg-muted/25 px-3 py-2 text-xs">
              <div className="text-muted-foreground">سندات القبض</div>
              <div
                dir="ltr"
                className="mt-0.5 text-start text-sm font-bold text-success tabular-nums"
              >
                +{formatMoney(summary.receiptVouchersYer)} ر.ي
              </div>
            </div>
            <div className="rounded-lg border border-border bg-muted/25 px-3 py-2 text-xs">
              <div className="text-muted-foreground">سندات الصرف</div>
              <div
                dir="ltr"
                className="mt-0.5 text-start text-sm font-bold text-destructive tabular-nums"
              >
                -{formatMoney(summary.paymentVouchersYer)} ر.ي
              </div>
            </div>
            <div className="rounded-lg border border-border bg-muted/25 px-3 py-2 text-xs">
              <div className="text-muted-foreground">المصروفات ({summary.expenseCount})</div>
              <div
                dir="ltr"
                className="mt-0.5 text-start text-sm font-bold text-destructive tabular-nums"
              >
                -{formatMoney(summary.expensesYer)} ر.ي
              </div>
            </div>
            <div className="rounded-lg border border-primary/30 bg-secondary/40 px-3 py-2 text-xs">
              <div className="font-semibold text-primary">صافي حركة الصندوق</div>
              <div
                dir="ltr"
                className="mt-0.5 text-start text-base font-extrabold text-primary tabular-nums"
              >
                {formatMoney(summary.netDrawerYer)} ر.ي
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

import { useCallback, useEffect, useMemo, useState } from "react";
import { Award, Clock, Loader2, MessageSquare, RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney } from "@/lib/money";
import { todayISO, useSystemTimezone } from "@/lib/dates";
import { branchScoped } from "@/lib/branch-scope";
import {
  buildWinBackWhatsAppText,
  computeCustomerLoyaltyAndDormancy,
  type LoyaltyInvoiceInput,
} from "@/lib/phase4-ops";
import type { Customer } from "@/lib/customers-mappers";
import { cn } from "@/lib/utils";

interface LoyaltyDormancyPanelProps {
  customers: Customer[];
  shopName: string;
  onSendWhatsApp: (customer: Customer, message: string) => void;
}

const TIER_STYLES: Record<string, string> = {
  بلاتيني: "bg-primary/15 text-primary border-primary/30",
  ذهبي: "bg-warning-soft text-warning-foreground border-warning/40",
  فضي: "bg-muted text-foreground border-border",
  برونزي: "bg-muted/50 text-muted-foreground border-border",
};

export function LoyaltyDormancyPanel({
  customers = [],
  shopName,
  onSendWhatsApp,
}: LoyaltyDormancyPanelProps) {
  const tz = useSystemTimezone();
  const [view, setView] = useState<"dormant" | "vip">("dormant");
  const [dormancyDays, setDormancyDays] = useState<30 | 45 | 60 | 90>(45);
  const [loading, setLoading] = useState(false);
  const [invoices, setInvoices] = useState<LoyaltyInvoiceInput[]>([]);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await branchScoped((apply) =>
        apply(
          supabase
            .from("sales_invoices")
            .select("customer_id,total_yer,document_date,created_at,status")
            .eq("status", "posted")
            .not("customer_id", "is", null)
            .limit(2000),
        ),
      );
      setInvoices(data ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const customerById = useMemo(
    () => new Map(customers.map((c) => [c.id, c])),
    [customers],
  );

  const { dormant, vip } = useMemo(
    () =>
      computeCustomerLoyaltyAndDormancy(
        customers.map((c) => ({ id: c.id, name: c.name, phone: c.phone })),
        invoices,
        { todayIso: todayISO(tz), dormancyDays },
      ),
    [customers, invoices, tz, dormancyDays],
  );

  const displayed = view === "dormant" ? dormant : vip;

  return (
    <section
      aria-label="الولاء والعملاء المنقطعين"
      className="overflow-hidden rounded-xl border border-border bg-card shadow-card"
      dir="rtl"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/25 p-3.5">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
            <Sparkles className="size-4 text-primary" />
            ولاء العملاء والتنبيه بالمنقطعين
          </h3>
          <p className="text-xs text-muted-foreground tabular-nums">
            {vip.length} عميل نشط · {dormant.length} عميل منقطع منذ {dormancyDays} يوماً فأكثر
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex rounded-lg border border-border bg-background p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setView("dormant")}
              className={cn(
                "flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition-colors",
                view === "dormant"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Clock className="size-3.5" />
              المنقطعون ({dormant.length})
            </button>
            <button
              type="button"
              onClick={() => setView("vip")}
              className={cn(
                "flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition-colors",
                view === "vip"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Award className="size-3.5" />
              الأكثر ولاءً ({vip.length})
            </button>
          </div>
          {view === "dormant" && (
            <select
              aria-label="فترة الانقطاع بالأيام"
              value={dormancyDays}
              onChange={(e) => setDormancyDays(Number(e.target.value) as 30 | 45 | 60 | 90)}
              className="h-8 rounded-lg border border-border bg-background px-2 text-xs font-medium"
            >
              <option value={30}>30 يوم</option>
              <option value={45}>45 يوم</option>
              <option value={60}>60 يوم</option>
              <option value={90}>90 يوم</option>
            </select>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            onClick={() => void loadHistory()}
            disabled={loading}
            aria-label="تحديث بيانات الولاء"
          >
            {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="p-6 text-center text-xs text-muted-foreground">جارٍ تحليل سجل المشتريات…</div>
      ) : displayed.length === 0 ? (
        <div className="p-6 text-center text-xs text-muted-foreground">
          {view === "dormant"
            ? "ممتاز! لا يوجد عملاء منقطعون عن الشراء حالياً."
            : "لا توجد مبيعات مسجلة لعملاء محددين بعد."}
        </div>
      ) : (
        <div className="max-h-80 divide-y divide-border overflow-y-auto">
          {displayed.slice(0, 20).map((item) => {
            const customer = customerById.get(item.customerId);
            return (
              <div
                key={item.customerId}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs hover:bg-muted/20"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-foreground">{item.name}</span>
                    <span
                      className={cn(
                        "rounded border px-1.5 py-0.5 text-[10px] font-bold",
                        TIER_STYLES[item.tier],
                      )}
                    >
                      {item.tier}
                    </span>
                  </div>
                  <div className="text-muted-foreground tabular-nums">
                    المشتريات: {formatMoney(item.totalSpent)} ({item.invoiceCount} فاتورة) · النقاط:{" "}
                    <strong className="text-foreground">{item.points}</strong> (≈{" "}
                    {formatMoney(item.estimatedRewardYer)})
                    {item.daysSinceLastPurchase !== null && (
                      <>
                        {" "}
                        · آخر شراء قبل{" "}
                        <strong
                          className={
                            item.isDormant ? "text-destructive" : "text-foreground"
                          }
                        >
                          {item.daysSinceLastPurchase} يوم
                        </strong>
                      </>
                    )}
                  </div>
                </div>
                {customer && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 border-success/40 px-2.5 text-xs text-success hover:bg-success/10"
                    onClick={() =>
                      onSendWhatsApp(
                        customer,
                        buildWinBackWhatsAppText(
                          customer.name,
                          shopName,
                          item.daysSinceLastPurchase,
                          item.points,
                        ),
                      )
                    }
                  >
                    <MessageSquare className="size-3.5" />
                    {view === "dormant" ? "عرض استعادة عبر واتساب" : "رسالة شكر ومكافأة"}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

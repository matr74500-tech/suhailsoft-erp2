import { useMemo, useState } from "react";
import { AlertTriangle, Clock, HandCoins, MessageSquare, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import { buildDebtReminderText, classifyDebtCustomers } from "@/lib/daily-ops";
import { QuickStatementActions } from "@/components/statements/QuickStatementActions";
import {
  QuickTemplateSelector,
  formatQuickWhatsAppMessage,
} from "@/components/whatsapp/QuickWhatsAppTemplatePicker";
import { useOptionalFeatures, useQuickWhatsAppTemplates } from "@/lib/optional-features";
import { cn } from "@/lib/utils";
import type { Customer, Voucher } from "@/lib/customers-mappers";

interface DebtFollowUpPanelProps {
  userId?: string | null | undefined;
  customers: Customer[];
  vouchers: Voucher[];
  shopName: string;
  canReceipt?: boolean;
  onQuickReceipt: (customer: Customer) => void;
  onSendWhatsApp: (customer: Customer, message: string) => void;
}

type FilterMode = "highest" | "over" | "overdue";

export function DebtFollowUpPanel({
  userId,
  customers = [],
  vouchers = [],
  shopName,
  canReceipt = true,
  onQuickReceipt,
  onSendWhatsApp,
}: DebtFollowUpPanelProps) {
  const [mode, setMode] = useState<FilterMode>("highest");
  const { features } = useOptionalFeatures(userId);
  const { templates } = useQuickWhatsAppTemplates(userId);
  const [selectedTemplateId, setSelectedTemplateId] = useState("debt_reminder");

  const lastReceiptByCustomer = useMemo(() => {
    const map = new Map<string, string>();
    for (const v of vouchers) {
      if (v.type !== "receipt" || v.status !== "posted" || !v.customerId) continue;
      const prev = map.get(v.customerId);
      if (!prev || v.at > prev) map.set(v.customerId, v.at);
    }
    return map;
  }, [vouchers]);

  const classified = useMemo(
    () => classifyDebtCustomers(customers, lastReceiptByCustomer, Date.now(), 30),
    [customers, lastReceiptByCustomer],
  );

  const overCount = classified.filter((e) => e.overLimit).length;
  const overdueCount = classified.filter((e) => e.overdue).length;
  const totalDue = classified.reduce((sum, e) => sum + Number(e.customer.balance), 0);

  const displayed = useMemo(() => {
    if (mode === "over") return classified.filter((e) => e.overLimit);
    if (mode === "overdue") {
      return classified
        .filter((e) => e.overdue)
        .sort((a, b) => (b.daysSinceLastPayment ?? 0) - (a.daysSinceLastPayment ?? 0));
    }
    return [...classified].sort((a, b) => b.customer.balance - a.customer.balance);
  }, [classified, mode]);

  return (
    <section
      aria-label="المتابعة وتحصيل الديون اليومية"
      className="rounded-xl border border-border bg-card p-4 shadow-card space-y-4"
      dir="rtl"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-foreground">المتابعة وتحصيل الديون اليومية</h3>
          <p className="text-xs text-muted-foreground tabular-nums">
            {classified.length} عميل بذمم مستحقة · الإجمالي:{" "}
            <strong className="text-foreground">{formatMoney(totalDue)} ر.ي</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            {
              id: "highest" as const,
              label: `الأعلى مديونية (${classified.length})`,
              icon: TrendingUp,
            },
            { id: "over" as const, label: `متجاوز الحد (${overCount})`, icon: AlertTriangle },
            { id: "overdue" as const, label: `متوقف +30 يوم (${overdueCount})`, icon: Clock },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors",
                mode === tab.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-muted/35 text-foreground hover:border-primary/40",
              )}
            >
              <tab.icon className="size-3.5" aria-hidden="true" />
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {features.whatsappQuickTemplates && (
        <QuickTemplateSelector
          userId={userId}
          selectedId={selectedTemplateId}
          onSelect={setSelectedTemplateId}
        />
      )}

      {displayed.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
          لا يوجد عملاء يطابقون هذا التصنيف حالياً.
        </div>
      ) : (
        <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
          {displayed.slice(0, 20).map((entry) => {
            const c = entry.customer;
            const defaultReminder = buildDebtReminderText(c, shopName, entry.daysSinceLastPayment);
            const reminder = features.whatsappQuickTemplates
              ? formatQuickWhatsAppMessage(
                  templates,
                  selectedTemplateId,
                  {
                    customerName: c.name,
                    balance: formatMoney(c.balance),
                    shopName,
                    date: new Date().toISOString().slice(0, 10),
                    invoiceNumber: "—",
                    offerText: "عروض خاصة لعملائنا الكرام",
                  },
                  defaultReminder,
                )
              : defaultReminder;
            return (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-muted/25 transition-colors"
              >
                <div className="min-w-44 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-foreground">{c.name}</span>
                    {entry.overLimit && (
                      <span className="rounded-md bg-danger-soft px-2 py-0.5 text-[11px] font-bold text-destructive">
                        متجاوز الحد
                      </span>
                    )}
                    {entry.overdue && (
                      <span className="rounded-md bg-warning-soft px-2 py-0.5 text-[11px] font-bold text-warning-foreground">
                        منذ {entry.daysSinceLastPayment} يوم
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground tabular-nums">
                    {c.phone || "بدون هاتف"} · السقف: {formatMoney(c.credit_limit)} ر.ي
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    dir="ltr"
                    className="text-base font-extrabold text-primary tabular-nums me-2"
                  >
                    {formatMoney(c.balance)} ر.ي
                  </div>
                  <QuickStatementActions
                    phone={c.phone}
                    statement={{
                      partyType: "customer",
                      partyName: c.name,
                      shopName,
                      asOfDate: new Date().toISOString().slice(0, 10),
                      currency: "YER",
                      metrics: [
                        { label: "السقف الائتماني", value: `${formatMoney(c.credit_limit)} ر.ي` },
                        {
                          label: "آخر سداد",
                          value:
                            entry.daysSinceLastPayment !== null
                              ? `منذ ${entry.daysSinceLastPayment} يوم`
                              : "غير مسجل",
                        },
                      ],
                      closingBalanceLabel: "الرصيد المستحق",
                      closingBalanceValue: `${formatMoney(c.balance)} ر.ي`,
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!canReceipt}
                    onClick={() => onQuickReceipt(c)}
                    className="h-7 text-xs"
                  >
                    <HandCoins className="size-3.5" />
                    سند قبض
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 bg-success text-success-foreground hover:bg-success/90 text-xs"
                    onClick={() => onSendWhatsApp(c, reminder)}
                  >
                    <MessageSquare className="size-3.5" />
                    تذكير واتساب
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

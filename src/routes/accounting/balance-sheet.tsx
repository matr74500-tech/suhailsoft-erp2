import { useDefaultTodayDate } from "@/lib/dates";
import { Button } from "@/components/ui/button";
import { useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney } from "@/lib/money";
import { useTranslation } from "@/lib/i18n";

export type BalanceSheetItem = {
  id: string;
  code: string;
  name_ar: string;
  account_type: "asset" | "liability" | "equity";
  balance: number;
};

export const Route = createFileRoute("/accounting/balance-sheet")({
  head: () => ({
    meta: [
      { title: "الميزانية العمومية | نظام المخزون الذكي" },
      { name: "description", content: "الميزانية العمومية وإدارة بياناتها في نظام المخزون الذكي." },
      { property: "og:title", content: "الميزانية العمومية | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "الميزانية العمومية وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BalanceSheetPage,
});

function BalanceSheetPage() {
  const { t } = useTranslation();
  const [to, setTo] = useDefaultTodayDate();
  const [items, setItems] = useState<BalanceSheetItem[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!to) return;
    let active = true;
    setStatus("loading");
    void supabase.rpc("get_balances_at_date", { p_date: to }).then(({ data, error }) => {
      if (!active) return;
      if (error) {
        setStatus("error");
        return;
      }
      setItems(
        (data ?? []).flatMap((row) => {
          const type = row.account_type;
          return type === "asset" || type === "liability" || type === "equity"
            ? [{ ...row, account_type: type, balance: Number(row.balance) }]
            : [];
        }),
      );
      setStatus("ready");
    });
    return () => {
      active = false;
    };
  }, [to, retry]);

  const sum = (arr: BalanceSheetItem[]) => arr.reduce((s, r) => s + r.balance, 0);

  return (
    <AppShell title={t("balanceSheet")}>
      <div className="p-4 space-y-4">
        <h1 className="text-xl font-bold">{t("balanceSheet")}</h1>
        <div className="max-w-xs space-y-1">
          <Label htmlFor="balance-sheet-date">أرصدة الحسابات حتى تاريخ</Label>
          <Input
            id="balance-sheet-date"
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </div>
        {!to && <p role="status">اختر تاريخًا لعرض الميزانية.</p>}
        {to && status === "loading" && <p role="status">جارٍ تحميل أرصدة الميزانية…</p>}
        {to && status === "error" && (
          <div role="alert" className="space-y-2">
            <p>تعذّر تحميل الميزانية لهذا التاريخ.</p>
            <Button variant="outline" onClick={() => setRetry((previous) => previous + 1)}>
              إعادة المحاولة
            </Button>
          </div>
        )}
        {to && status === "ready" && (
          <>
            <div className="grid md:grid-cols-2 gap-4">
              <div className="border p-4">
                <h3 className="font-bold mb-2">{t("assets")}</h3>
                {items
                  .filter((i) => i.account_type === "asset")
                  .map((a) => (
                    <div key={a.id} className="flex justify-between">
                      <span>
                        {a.code} {a.name_ar}
                      </span>
                      <span>{formatMoney(a.balance)}</span>
                    </div>
                  ))}
                <div className="border-t pt-2 font-bold flex justify-between">
                  <span>{t("totalAssets")}</span>
                  <span>{formatMoney(sum(items.filter((i) => i.account_type === "asset")))}</span>
                </div>
              </div>
              <div className="border p-4">
                <h3 className="font-bold mb-2">{t("liabilities")}</h3>
                {items
                  .filter((i) => i.account_type === "liability")
                  .map((a) => (
                    <div key={a.id} className="flex justify-between">
                      <span>
                        {a.code} {a.name_ar}
                      </span>
                      <span>{formatMoney(a.balance)}</span>
                    </div>
                  ))}
                <div className="border-t pt-2 font-bold flex justify-between">
                  <span>{t("totalLiabilities")}</span>
                  <span>
                    {formatMoney(sum(items.filter((i) => i.account_type === "liability")))}
                  </span>
                </div>
              </div>
              <div className="border p-4 md:col-span-2">
                <h3 className="font-bold mb-2">{t("equity")}</h3>
                {items
                  .filter((i) => i.account_type === "equity")
                  .map((a) => (
                    <div key={a.id} className="flex justify-between">
                      <span>
                        {a.code} {a.name_ar}
                      </span>
                      <span>{formatMoney(a.balance)}</span>
                    </div>
                  ))}
                <div className="border-t pt-2 font-bold flex justify-between">
                  <span>{t("totalEquity")}</span>
                  <span>{formatMoney(sum(items.filter((i) => i.account_type === "equity")))}</span>
                </div>
              </div>
            </div>
            <div className="font-bold">
              {t("balanceCheck")}{" "}
              {items.length === 0
                ? "لا توجد حسابات متاحة"
                : Math.abs(
                      sum(items.filter((i) => i.account_type === "asset")) -
                        sum(
                          items.filter(
                            (i) => i.account_type === "liability" || i.account_type === "equity",
                          ),
                        ),
                    ) < 0.005
                  ? t("balanced")
                  : t("unbalanced")}
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}

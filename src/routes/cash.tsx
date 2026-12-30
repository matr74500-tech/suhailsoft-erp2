import { summarizeShiftByCurrency } from "@/lib/cash-history";
import { CashAnalysisPanel } from "@/components/CashAnalysisPanel";
import { FinancePageHeader } from "@/components/FinanceWorkspace";
import { EndOfDaySummaryCard } from "@/components/daily/EndOfDaySummaryCard";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { format, addDays } from "date-fns";
import { ExternalLink, Eye, Share2, Copy, Printer } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { PointDatePresets } from "@/components/DateRangePresets";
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
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/use-auth";
import { errorMessage } from "@/lib/utils";
import { useInventory } from "@/hooks/use-inventory";
import type { Tables } from "@/integrations/supabase/types";
import { enqueueRpc } from "@/lib/offline/rpc-queue";
import { formatMoney } from "@/lib/money";

import { uniqueChannelName } from "@/lib/realtime";
type ElectronicWalletRow = { id: string; name: string; current_balance: number | null };

function ElectronicWalletClosure({ businessDate }: { businessDate: string }) {
  const [wallets, setWallets] = useState<ElectronicWalletRow[]>([]);
  const [actuals, setActuals] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);

  async function loadWallets() {
    const { data } = await supabase.from("wallets_with_balance").select("id,name,current_balance");
    setWallets(
      (data ?? []).filter((w): w is ElectronicWalletRow => Boolean(w.id) && Boolean(w.name)),
    );
  }
  useEffect(() => {
    void loadWallets();
  }, []);

  async function reconcile(walletId: string) {
    const wallet = wallets.find((w) => w.id === walletId);
    if (!wallet) return;
    const actual = actuals[walletId] ?? Number(wallet.current_balance ?? 0);
    setSaving(true);
    const { error } = await supabase.rpc("reconcile_wallet_daily", {
      p_wallet_id: walletId,
      p_actual: actual,
      p_business_date: businessDate,
    });
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("تم إقفال المحفظة؛ لن يتكرر الإقفال لنفس اليوم");
    await loadWallets();
  }

  return (
    <section className="rounded-xl bg-card p-5 shadow-card space-y-3">
      <h2 className="font-bold">المحافظ الإلكترونية اليومية</h2>
      {wallets.length === 0 ? (
        <p className="text-muted-foreground">لا توجد محافظ</p>
      ) : (
        wallets.map((w) => {
          const expected = Number(w.current_balance ?? 0);
          const actual = actuals[w.id] ?? expected;
          const diff = Math.round((actual - expected) * 100) / 100;
          return (
            <div key={w.id} className="grid items-center gap-2 md:grid-cols-5 border-b pb-2">
              <span className="font-medium">{w.name}</span>
              <span>متوقع {expected.toFixed(2)}</span>
              <Input
                type="number"
                step="0.01"
                value={actual}
                onChange={(e) => setActuals((a) => ({ ...a, [w.id]: Number(e.target.value) || 0 }))}
              />
              <span className={diff < 0 ? "text-destructive" : diff > 0 ? "text-success" : ""}>
                {diff < 0 ? "عجز" : diff > 0 ? "زيادة" : "مطابق"} {diff.toFixed(2)}
              </span>
              <Button variant="outline" size="sm" disabled={saving} onClick={() => reconcile(w.id)}>
                اعتماد الإقفال
              </Button>
            </div>
          );
        })
      )}
    </section>
  );
}

export const Route = createFileRoute("/cash")({
  head: () => ({
    meta: [
      { title: "الصندوق والإقفال اليومي | نظام المخزون الذكي" },
      {
        name: "description",
        content: "الصندوق والإقفال اليومي وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:title", content: "الصندوق والإقفال اليومي | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "الصندوق والإقفال اليومي وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CashPage,
});

type CashTransaction = Tables<"cash_transactions">;
type CashClosing = Tables<"daily_cash_closings">;
type CashShift = Tables<"cash_shifts">;

function generateHandoverReportText(shift: CashShift): string {
  const openTime = new Date(shift.opened_at).toLocaleString("ar");
  const closeTime = shift.closed_at
    ? new Date(shift.closed_at).toLocaleString("ar")
    : "قيد التشغيل";

  const opening = (shift.opening ?? {}) as Record<string, number>;
  const expected = (shift.expected ?? {}) as Record<string, number>;
  const counts = (shift.counted ?? {}) as Record<string, number>;
  const diff = (shift.difference ?? {}) as Record<string, number>;
  const codes = [
    ...new Set([
      ...Object.keys(opening),
      ...Object.keys(expected),
      ...Object.keys(counts),
      ...Object.keys(diff),
    ]),
  ];

  const lines = [
    `📋 *تقرير تسليم الوردية - سهيل سوفت*`,
    `⏰ *وقت الفتح:* ${openTime}`,
    `🏁 *وقت الإغلاق:* ${closeTime}`,
    `--------------------------------`,
    `💰 *تفاصيل مطابقة رصيد الدرج:*`,
  ];

  for (const code of codes) {
    const o = Number(opening[code] ?? 0);
    const exp = Number(expected[code] ?? 0);
    const c = Number(counts[code] ?? 0);
    const d = Number(diff[code] ?? 0);
    const diffStatus =
      d === 0 ? "متطابق ✅" : d > 0 ? `زيادة (+${d.toFixed(2)}) ⚠️` : `عجز (${d.toFixed(2)}) ❌`;

    lines.push(
      `🔹 *${code}*:\n   - رصيد الافتتاح: ${o.toFixed(2)}\n   - المتوقع بالدرج: ${exp.toFixed(2)}\n   - الفعلي المسلّم: ${c.toFixed(2)}\n   - الفرق: ${diffStatus}`,
    );
  }

  if (shift.notes?.trim()) {
    lines.push(`--------------------------------`);
    lines.push(`📝 *ملاحظات الإقفال:* ${shift.notes.trim()}`);
  }

  lines.push(`--------------------------------`);
  lines.push(`تم التوليد آلياً من نظام سهيل سوفت.`);
  return lines.join("\n");
}

function CashPage() {
  const { canAction, canPage } = useAuth();
  const { currencies } = useInventory();
  const [businessDate, setBusinessDate] = useState(() => format(new Date(), "yyyy-MM-dd"));
  const [transactions, setTransactions] = useState<CashTransaction[]>([]);
  const [closings, setClosings] = useState<CashClosing[]>([]);
  const [openingAmounts, setOpeningAmounts] = useState<Record<string, string>>({});
  const [countedAmounts, setCountedAmounts] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState("all");
  const [currencyFilter, setCurrencyFilter] = useState("all");
  const [historyError, setHistoryError] = useState(false);
  const [historyRequest, setHistoryRequest] = useState(0);
  const [busy, setBusy] = useState(false);

  // Shift (وردية) state.
  const [shifts, setShifts] = useState<CashShift[]>([]);
  const [inspectedShift, setInspectedShift] = useState<CashShift | null>(null);
  const [shiftOpening, setShiftOpening] = useState<Record<string, string>>({});
  const [shiftCounted, setShiftCounted] = useState<Record<string, string>>({});
  const [shiftNotes, setShiftNotes] = useState("");
  const [shiftBusy, setShiftBusy] = useState(false);
  const [shiftTx, setShiftTx] = useState<CashTransaction[]>([]);

  const activeCurrencies = useMemo(
    () => currencies.filter((currency) => currency.active),
    [currencies],
  );

  useEffect(() => {
    if (typeof window === "undefined" || window.location.hash !== "#shift-handover") return;
    const timer = requestAnimationFrame(() => {
      document
        .getElementById("shift-handover")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => cancelAnimationFrame(timer);
  }, []);

  useEffect(() => {
    let active = true;
    setOpeningAmounts({});
    setCountedAmounts({});
    setNotes("");
    setTransactions([]);
    setClosings([]);
    setHistoryError(false);
    if (!businessDate) {
      setLoading(false);
      return;
    }
    const start = new Date(`${businessDate}T00:00:00`);
    const end = addDays(start, 1);
    async function loadCashData() {
      const [transactionResult, closingResult] = await Promise.all([
        supabase
          .from("cash_transactions")
          .select("*")
          .gte("created_at", start.toISOString())
          .lt("created_at", end.toISOString())
          .eq("affects_drawer", true)
          .order("created_at", { ascending: false }),
        supabase.from("daily_cash_closings").select("*").eq("business_date", businessDate),
      ]);
      if (!active) return;
      setHistoryError(Boolean(transactionResult.error || closingResult.error));
      if (transactionResult.error)
        toast.error(`تعذر تحميل حركة الصندوق: ${transactionResult.error.message}`);
      else setTransactions(transactionResult.data ?? []);
      if (closingResult.error) toast.error(`تعذر تحميل الإقفال: ${closingResult.error.message}`);
      else {
        setClosings(closingResult.data ?? []);
        setOpeningAmounts((values) => {
          const next = { ...values };
          for (const closing of closingResult.data ?? [])
            next[closing.currency_code] ??= String(closing.opening_amount);
          return next;
        });
        setCountedAmounts((values) => {
          const next = { ...values };
          for (const closing of closingResult.data ?? [])
            next[closing.currency_code] ??= String(closing.counted_amount);
          return next;
        });
        const existingNotes = closingResult.data?.[0]?.notes;
        if (existingNotes) setNotes(existingNotes);
      }
      setLoading(false);
    }

    setLoading(true);
    void loadCashData();
    const channel = supabase
      .channel(uniqueChannelName(`cash-${businessDate}`))
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "cash_transactions" },
        () => void loadCashData(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "daily_cash_closings" },
        () => void loadCashData(),
      )
      .subscribe();
    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [businessDate, historyRequest]);

  // Load shifts and keep them live.
  useEffect(() => {
    let active = true;
    const load = async () => {
      const { data, error } = await supabase
        .from("cash_shifts")
        .select("*")
        .order("opened_at", { ascending: false });
      if (!active) return;
      if (error) toast.error(`تعذر تحميل الورديات: ${error.message}`);
      else setShifts(data ?? []);
    };
    void load();
    const channel = supabase
      .channel(uniqueChannelName("cash-shifts"))
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "cash_shifts" },
        () => void load(),
      )
      .subscribe();
    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, []);

  const openShift = useMemo(() => shifts.find((shift) => shift.status === "open"), [shifts]);
  const closedShifts = useMemo(() => shifts.filter((shift) => shift.status === "closed"), [shifts]);

  // Live cash movements inside the open shift window (sales + vouchers).
  useEffect(() => {
    let active = true;
    if (!openShift) {
      setShiftTx([]);
      return;
    }
    const load = async () => {
      const { data, error } = await supabase
        .from("cash_transactions")
        .select("*")
        .gte("created_at", openShift.opened_at)
        .eq("affects_drawer", true)
        .order("created_at", { ascending: false });
      if (!active) return;
      if (error) toast.error(`تعذر تحميل حركة الوردية: ${error.message}`);
      else setShiftTx(data ?? []);
    };
    void load();
    const channel = supabase
      .channel(uniqueChannelName(`cash-shift-tx-${openShift.id}`))
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "cash_transactions" },
        () => void load(),
      )
      .subscribe();
    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [openShift]);

  const closingsByCurrency = useMemo(
    () => new Map(closings.map((closing) => [closing.currency_code, closing])),
    [closings],
  );
  const movementTotals = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const transaction of transactions) {
      totals[transaction.currency_code] =
        (totals[transaction.currency_code] ?? 0) + Number(transaction.amount);
    }
    return totals;
  }, [transactions]);

  const shiftMovementTotals = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const transaction of shiftTx) {
      totals[transaction.currency_code] =
        (totals[transaction.currency_code] ?? 0) + Number(transaction.amount);
    }
    return totals;
  }, [shiftTx]);

  const shiftBreakdown = useMemo(() => summarizeShiftByCurrency(shiftTx), [shiftTx]);

  const shiftOpeningMap = useMemo(() => {
    const raw = (openShift?.opening ?? {}) as Record<string, unknown>;
    const out: Record<string, number> = {};
    for (const [code, value] of Object.entries(raw)) out[code] = Number(value) || 0;
    return out;
  }, [openShift]);

  const historyCurrencies = [
    ...new Set(transactions.map(({ currency_code }) => currency_code)),
  ].sort();
  const filteredTransactions = transactions.filter((t) => {
    if (currencyFilter !== "all" && t.currency_code !== currencyFilter) return false;
    if (typeFilter === "all") return true;
    if (typeFilter === "in") return Number(t.amount) > 0;
    if (typeFilter === "out") return Number(t.amount) < 0;
    if (typeFilter === "voucher") return t.source_type === "voucher";
    return t.source_type === typeFilter;
  });

  function getOpening(code: string) {
    return Number(openingAmounts[code] ?? closingsByCurrency.get(code)?.opening_amount ?? 0);
  }

  function getExpected(code: string) {
    return getOpening(code) + (movementTotals[code] ?? 0);
  }

  async function openShiftFn() {
    if (!canAction("cash.manage")) {
      toast.error("ليس لديك صلاحية إدارة الصندوق");
      return;
    }
    const opening = Object.fromEntries(
      activeCurrencies.map((currency) => [currency.code, Number(shiftOpening[currency.code] || 0)]),
    );
    if (
      activeCurrencies.some(
        (currency) =>
          !shiftOpening[currency.code]?.trim() ||
          !Number.isFinite(Number(shiftOpening[currency.code])) ||
          Number(shiftOpening[currency.code]) < 0,
      )
    ) {
      toast.error("أدخل رصيدًا افتتاحيًا صحيحًا لكل عملة");
      return;
    }
    setShiftBusy(true);
    try {
      const { error } = await supabase.rpc("open_cash_shift", { _opening: opening });
      if (error) {
        toast.error(`تعذر فتح الوردية: ${error.message}`);
        return;
      }
      toast.success("تم فتح الوردية");
      setShiftOpening({});
    } catch (error) {
      toast.error(`تعذر الاتصال لفتح الوردية: ${errorMessage(error)}`);
    } finally {
      setShiftBusy(false);
    }
  }

  async function closeShiftFn() {
    if (!openShift) return;
    if (!canAction("cash.close")) {
      toast.error("ليس لديك صلاحية إقفال الوردية");
      return;
    }
    const counts = Object.fromEntries(
      activeCurrencies.map((currency) => [
        currency.code,
        Number(shiftCounted[currency.code] ?? ""),
      ]),
    );
    if (
      activeCurrencies.some(
        (currency) =>
          !shiftCounted[currency.code]?.trim() ||
          !Number.isFinite(Number(shiftCounted[currency.code])) ||
          Number(shiftCounted[currency.code]) < 0,
      )
    ) {
      toast.error("أدخل النقد الفعلي لكل عملة");
      return;
    }
    setShiftBusy(true);
    try {
      // Re-verify the shift is still open before closing: it may have been
      // closed by another user while this screen held a stale `openShift`.
      const { data: fresh, error: verifyError } = await supabase
        .from("cash_shifts")
        .select("id")
        .eq("id", openShift.id)
        .eq("status", "open")
        .maybeSingle();
      if (verifyError) {
        toast.error(`تعذر إقفال الوردية: ${verifyError.message}`);
        return;
      }
      if (!fresh) {
        toast.error("الوردية أُغلقت بالفعل بواسطة مستخدم آخر.");
        return;
      }
      const { error } = await supabase.rpc("close_cash_shift", {
        _id: fresh.id,
        _counts: counts,
        _notes: shiftNotes.trim() || "",
      });
      if (error) {
        toast.error(`تعذر إقفال الوردية: ${error.message}`);
        return;
      }
      toast.success("تم إقفال الوردية");
      setShiftCounted({});
      setShiftNotes("");
    } catch (error) {
      toast.error(`تعذر الاتصال لإقفال الوردية: ${errorMessage(error)}`);
    } finally {
      setShiftBusy(false);
    }
  }

  async function closeDay() {
    if (!canAction("cash.close")) {
      toast.error("ليس لديك صلاحية إقفال الصندوق");
      return;
    }
    if (!businessDate) {
      toast.error("اختر تاريخ الإقفال");
      return;
    }
    const activeCurrencyList = activeCurrencies;
    const counts = activeCurrencyList.map((currency) => ({
      currency_code: currency.code,
      opening_amount: Number(
        openingAmounts[currency.code] ?? closingsByCurrency.get(currency.code)?.opening_amount,
      ),
      counted_amount: Number(countedAmounts[currency.code]),
    }));
    if (
      !counts.length ||
      counts.some((count, index) => {
        const code = activeCurrencyList[index]?.code;
        const openingInput = code
          ? (openingAmounts[code] ?? closingsByCurrency.get(code)?.opening_amount)
          : undefined;
        const countedInput = code ? countedAmounts[code] : undefined;
        return (
          openingInput === undefined ||
          String(openingInput).trim() === "" ||
          countedInput === undefined ||
          countedInput.trim() === "" ||
          !Number.isFinite(count.opening_amount) ||
          count.opening_amount < 0 ||
          !Number.isFinite(count.counted_amount) ||
          count.counted_amount < 0
        );
      })
    ) {
      toast.error("أدخل رصيد الافتتاح والعد الفعلي لكل عملة");
      return;
    }
    setBusy(true);
    try {
      const operationId = crypto.randomUUID();
      const args = {
        _operation_id: operationId,
        _business_date: businessDate,
        _counts: counts,
        _notes: notes.trim() || "",
      };
      if (!navigator.onLine) {
        await enqueueRpc({ id: operationId, name: "close_daily_cash_offline", args });
        toast.success("تم حفظ الإقفال محليًا للمزامنة عند عودة الاتصال");
        return;
      }
      const { error } = await supabase.rpc("close_daily_cash_offline", args);
      if (error) {
        if (/network|fetch|offline|failed/i.test(error.message)) {
          await enqueueRpc({ id: operationId, name: "close_daily_cash_offline", args });
          toast.success("تعذر الاتصال؛ حُفظ الإقفال محليًا للمزامنة");
          return;
        }
        toast.error(`تعذر إقفال الصندوق: ${error.message}`);
        return;
      }
      toast.success("تم حفظ الإقفال اليومي ومزامنته");
    } catch (error) {
      toast.error(`تعذر الاتصال لإقفال الصندوق: ${errorMessage(error)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell title="الصندوق والإقفال اليومي">
      <div className="space-y-5">
        <FinancePageHeader
          page="cash"
          title="الصندوق والإقفال اليومي"
          description="فتح وإغلاق الورديات ومتابعة الحركة النقدية لليوم."
        />
        <EndOfDaySummaryCard businessDate={businessDate} cashTransactions={transactions} />
        <ElectronicWalletClosure businessDate={businessDate} />
        {/* Shifts (ورديات الكاشير والمستلم) */}
        <section
          id="shift-handover"
          className="scroll-mt-16 rounded-xl border border-primary/20 bg-card p-5 shadow-card space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold">بداية الوردية / تبديل المستلم ومطابقة الصندوق</h2>
              <p className="text-xs text-muted-foreground">
                تحديد السيولة الافتتاحية في الدرج عند الاستلام ومطابقة النقد الفعلي عند التسليم
              </p>
            </div>
            {openShift && (
              <span className="rounded-full bg-success/15 px-3 py-1 text-xs font-semibold text-success">
                وردية مفتوحة
              </span>
            )}
          </div>

          {!openShift ? (
            canAction("cash.manage") ? (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  أدخل الرصيد النقدي الافتتاحي (العهدة) لكل عملة ثم افتح الوردية. ستُربط حركة
                  المبيعات والسندات تلقائيًا بهذه الوردية.
                </p>
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {activeCurrencies.map((currency) => (
                    <div key={currency.code} className="space-y-1 rounded-lg border p-3">
                      <Label className="text-xs">
                        رصيد افتتاح {currency.name} ({currency.code})
                      </Label>
                      <Input
                        type="number"
                        min="0"
                        step="any"
                        value={shiftOpening[currency.code] ?? ""}
                        onChange={(event) =>
                          setShiftOpening((values) => ({
                            ...values,
                            [currency.code]: event.target.value,
                          }))
                        }
                      />
                    </div>
                  ))}
                </div>
                <Button onClick={openShiftFn} disabled={shiftBusy}>
                  {shiftBusy ? "جارٍ الفتح…" : "فتح وردية جديدة"}
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                لا توجد وردية مفتوحة. فتح الورديات يحتاج صلاحية إدارة الصندوق.
              </p>
            )
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                بدأت الوردية {new Date(openShift.opened_at).toLocaleString("ar")}
              </p>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {activeCurrencies.map((currency) => {
                  const opening = shiftOpeningMap[currency.code] ?? 0;
                  const movement = shiftMovementTotals[currency.code] ?? 0;
                  const expected = opening + movement;
                  const countedRaw = shiftCounted[currency.code];
                  const difference =
                    countedRaw !== undefined &&
                    countedRaw.trim() !== "" &&
                    Number.isFinite(Number(countedRaw))
                      ? Number(countedRaw) - expected
                      : null;
                  return (
                    <div key={currency.code} className="space-y-2 rounded-lg border p-3">
                      <h3 className="text-sm font-semibold">
                        {currency.name} ({currency.code})
                      </h3>
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground">الرصيد الافتتاحي</span>
                        <strong>{opening.toFixed(2)}</strong>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground">صافي الحركة</span>
                        <strong className={movement >= 0 ? "text-success" : "text-destructive"}>
                          {movement.toFixed(2)}
                        </strong>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground">الرصيد المتوقع</span>
                        <strong>{expected.toFixed(2)}</strong>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">النقد الفعلي في الدرج</Label>
                        <Input
                          type="number"
                          min="0"
                          step="any"
                          value={shiftCounted[currency.code] ?? ""}
                          onChange={(event) =>
                            setShiftCounted((values) => ({
                              ...values,
                              [currency.code]: event.target.value,
                            }))
                          }
                        />
                      </div>
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground">الفرق</span>
                        <strong
                          className={
                            difference === null
                              ? ""
                              : difference === 0
                                ? "text-success"
                                : "text-destructive"
                          }
                        >
                          {difference === null ? "—" : `${formatMoney(difference, currency.code)}`}
                        </strong>
                      </div>
                    </div>
                  );
                })}
              </div>
              {shiftBreakdown.map(([currency, values]) => (
                <div
                  key={currency}
                  className="flex flex-wrap items-baseline gap-x-4 gap-y-2 rounded-lg bg-muted/50 p-3 text-xs"
                >
                  <span className="font-bold">{currency}</span>
                  <span>
                    مبيعات: <bdi>{formatMoney(values.sales, currency)}</bdi>
                  </span>
                  <span>
                    صافي الأعمال: <bdi>{formatMoney(values.services, currency)}</bdi>
                  </span>
                  <span>
                    مقبوضات:{" "}
                    <bdi className="text-success">{formatMoney(values.receipts, currency)}</bdi>
                  </span>
                  <span>
                    مصروفات/صرف:{" "}
                    <bdi className="text-destructive">{formatMoney(values.payments, currency)}</bdi>
                  </span>
                  <span>
                    مرتجعات/ردود:{" "}
                    <bdi className="text-destructive">{formatMoney(values.refunds, currency)}</bdi>
                  </span>
                </div>
              ))}
              <div className="space-y-1">
                <Label>ملاحظات الإقفال</Label>
                <Input
                  value={shiftNotes}
                  onChange={(event) => setShiftNotes(event.target.value)}
                  placeholder="ملاحظات أو فروقات الوردية"
                />
              </div>
              <Button onClick={closeShiftFn} disabled={shiftBusy || !canAction("cash.close")}>
                {shiftBusy ? "جارٍ الإقفال…" : "إقفال الوردية"}
              </Button>
            </div>
          )}

          {closedShifts.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">الورديات المغلقة</h3>
              <div className="divide-y">
                {closedShifts.slice(0, 10).map((shift) => (
                  <div
                    key={shift.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setInspectedShift(shift)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setInspectedShift(shift);
                      }
                    }}
                    className="flex flex-wrap items-center justify-between gap-2 py-2 px-1.5 rounded-md text-sm transition-colors hover:bg-muted/40 cursor-pointer"
                  >
                    <div>
                      <div className="font-medium">
                        {new Date(shift.opened_at).toLocaleString("ar")}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {shift.closed_at
                          ? `أُقفلت ${new Date(shift.closed_at).toLocaleString("ar")}`
                          : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-xs tabular-nums">
                      <div>
                        {Object.entries((shift.difference ?? {}) as Record<string, number>).map(
                          ([code, diff]) => (
                            <span
                              key={code}
                              className={Number(diff) === 0 ? "text-success" : "text-destructive"}
                            >
                              {code}: {Number(diff).toFixed(2)}{" "}
                            </span>
                          ),
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 shrink-0"
                        aria-label="معاينة تفاصيل الوردية"
                        onClick={(e) => {
                          e.stopPropagation();
                          setInspectedShift(shift);
                        }}
                      >
                        <Eye className="size-3.5 text-muted-foreground" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="rounded-xl bg-card p-5 shadow-card space-y-4">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="space-y-1">
                <Label htmlFor="cash-business-date">تاريخ العمل</Label>
                <Input
                  id="cash-business-date"
                  type="date"
                  value={businessDate}
                  onChange={(event) => setBusinessDate(event.target.value)}
                />
              </div>
              <Button onClick={closeDay} disabled={loading || busy || !canAction("cash.close")}>
                {busy ? "جارٍ حفظ الإقفال…" : "حفظ الإقفال اليومي"}
              </Button>
            </div>
            <PointDatePresets value={businessDate} onChange={setBusinessDate} />
          </div>
          {!canAction("cash.close") && (
            <p className="text-sm text-muted-foreground">
              يمكنك عرض حركة الصندوق، لكن صلاحية الإقفال للمدير أو الموظف المخوّل.
            </p>
          )}
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {activeCurrencies.map((currency) => {
              const closing = closingsByCurrency.get(currency.code);
              const expected = getExpected(currency.code);
              const counted = Number(countedAmounts[currency.code]);
              const difference = Number.isFinite(counted) ? counted - expected : null;
              return (
                <div key={currency.code} className="rounded-lg border p-4 space-y-3">
                  <h2 className="font-bold">
                    {currency.name} ({currency.code})
                  </h2>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor={`opening-${currency.code}`}>رصيد بداية اليوم</Label>
                      <Input
                        id={`opening-${currency.code}`}
                        type="number"
                        min="0"
                        step="any"
                        value={openingAmounts[currency.code] ?? closing?.opening_amount ?? ""}
                        onChange={(event) =>
                          setOpeningAmounts((values) => ({
                            ...values,
                            [currency.code]: event.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor={`counted-${currency.code}`}>النقد الفعلي في الدرج</Label>
                      <Input
                        id={`counted-${currency.code}`}
                        type="number"
                        min="0"
                        step="any"
                        value={countedAmounts[currency.code] ?? ""}
                        onChange={(event) =>
                          setCountedAmounts((values) => ({
                            ...values,
                            [currency.code]: event.target.value,
                          }))
                        }
                      />
                    </div>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span>الرصيد المتوقع</span>
                    <strong>{formatMoney(expected, currency.code)}</strong>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span>الفرق</span>
                    <strong
                      className={
                        difference === null
                          ? ""
                          : difference === 0
                            ? "text-success"
                            : "text-destructive"
                      }
                    >
                      {difference === null ? "—" : `${formatMoney(difference, currency.code)}`}
                    </strong>
                  </div>
                  {closing && (
                    <p className="text-xs text-muted-foreground">
                      آخر إقفال: {new Date(closing.closed_at).toLocaleString("ar")}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          <div className="space-y-1">
            <Label htmlFor="cash-closing-notes">ملاحظات الإقفال</Label>
            <Input
              id="cash-closing-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="ملاحظات أو فروقات الجرد"
            />
          </div>
        </section>

        {canAction("cash.close") && <CashAnalysisPanel />}
        <section className="rounded-xl bg-card shadow-card" aria-labelledby="cash-history-title">
          <div className="space-y-4 border-b p-4">
            <div>
              <h2 id="cash-history-title" className="text-lg font-bold">
                سجل حركة الصندوق
              </h2>
              <p className="text-sm text-muted-foreground">
                المبالغ تشمل المبيعات والمرتجعات والسندات والأعمال النقدية المعتمدة.
              </p>
            </div>
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2 lg:max-w-xl">
                <div className="space-y-1">
                  <Label htmlFor="cash-history-date">التاريخ</Label>
                  <Input
                    id="cash-history-date"
                    type="date"
                    value={businessDate}
                    onChange={(event) => setBusinessDate(event.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="cash-history-type">نوع الحركة</Label>
                  <select
                    id="cash-history-type"
                    value={typeFilter}
                    onChange={(event) => setTypeFilter(event.target.value)}
                    className="h-11 w-full rounded-md border bg-card px-3 text-sm font-medium"
                  >
                    <option value="all">كل الحركات</option>
                    <option value="sale">فواتير البيع</option>
                    <option value="return">مرتجعات البيع</option>
                    <option value="voucher">السندات النقدية</option>
                    <option value="service_order">الأعمال والخدمات</option>
                    <option value="in">المقبوضات فقط</option>
                    <option value="out">المدفوعات فقط</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="cash-history-currency">عملة الحركة</Label>
                  <select
                    id="cash-history-currency"
                    className="h-11 w-full rounded-md border bg-card px-3 text-sm"
                    value={currencyFilter}
                    onChange={(event) => setCurrencyFilter(event.target.value)}
                  >
                    <option value="all">كل العملات</option>
                    {[
                      ...new Set([
                        ...historyCurrencies,
                        ...(currencyFilter === "all" ? [] : [currencyFilter]),
                      ]),
                    ].map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <PointDatePresets value={businessDate} onChange={setBusinessDate} />
            </div>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {activeCurrencies.map((currency) => {
                const rows = transactions.filter((t) => t.currency_code === currency.code);
                const incoming = rows
                  .filter((t) => Number(t.amount) > 0)
                  .reduce((sum, t) => sum + Number(t.amount), 0);
                const outgoing = rows
                  .filter((t) => Number(t.amount) < 0)
                  .reduce((sum, t) => sum + Number(t.amount), 0);
                return (
                  <div
                    key={currency.code}
                    className="rounded-lg border p-4"
                    data-testid={`cash-balance-${currency.code}`}
                  >
                    <div className="mb-3 font-bold">
                      {currency.name} ({currency.code})
                    </div>
                    <dl className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <dt className="text-muted-foreground">رصيد الافتتاح</dt>
                        <dd dir="ltr" className="text-start text-lg font-bold tabular-nums">
                          {getOpening(currency.code).toFixed(2)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">رصيد الإقفال</dt>
                        <dd
                          dir="ltr"
                          className="text-start text-lg font-bold tabular-nums text-primary"
                        >
                          {getExpected(currency.code).toFixed(2)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">المقبوضات</dt>
                        <dd dir="ltr" className="text-start font-bold tabular-nums text-success">
                          +{incoming.toFixed(2)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">المدفوعات</dt>
                        <dd
                          dir="ltr"
                          className="text-start font-bold tabular-nums text-destructive"
                        >
                          {outgoing.toFixed(2)}
                        </dd>
                      </div>
                    </dl>
                  </div>
                );
              })}
            </div>
          </div>
          {loading ? (
            <p className="p-8 text-center text-muted-foreground">جارٍ تحميل الحركة…</p>
          ) : historyError ? (
            <div role="alert" className="space-y-2 p-6 text-center text-muted-foreground">
              <p>تعذّر تحميل شاشة الحركة كاملة.</p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setHistoryRequest((previous) => previous + 1)}
              >
                إعادة المحاولة
              </Button>
            </div>
          ) : !businessDate ? (
            <p className="p-6 text-center text-muted-foreground">حدد تاريخًا لعرض الحركة.</p>
          ) : filteredTransactions.length === 0 ? (
            <p className="p-8 text-center text-muted-foreground">
              لا توجد حركات مطابقة لهذا التاريخ والنوع.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[42rem] text-sm">
                <thead className="bg-muted text-muted-foreground">
                  <tr>
                    <th className="p-3 text-start">الوقت</th>
                    <th className="p-3 text-start">نوع الحركة</th>
                    <th className="p-3 text-start">طريقة الدفع</th>
                    <th className="p-3 text-start">المرجع</th>
                    <th className="p-3 text-end">المبلغ</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredTransactions.map((transaction) => (
                    <tr key={transaction.id}>
                      <td className="p-3 tabular-nums">
                        {new Date(transaction.created_at).toLocaleTimeString("ar", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="p-3">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-bold ${Number(transaction.amount) > 0 ? "bg-success/15 text-success" : "bg-destructive/15 text-destructive"}`}
                        >
                          {transaction.source_type === "sale"
                            ? "فاتورة بيع"
                            : transaction.source_type === "return"
                              ? "مرتجع بيع"
                              : transaction.source_type === "service_order"
                                ? "عمل أو خدمة"
                                : "سند نقدي"}
                        </span>
                      </td>
                      <td className="p-3">{transaction.payment_method}</td>
                      <td
                        className="max-w-44 truncate p-3 font-mono text-xs text-muted-foreground"
                        title={transaction.source_id}
                      >
                        {transaction.source_type === "sale" && canPage("sales") ? (
                          <Link
                            to="/documents_review"
                            search={{ tab: "sales", documentId: transaction.source_id }}
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                          >
                            <span className="truncate max-w-32">{transaction.source_id}</span>
                            <ExternalLink className="size-3 shrink-0" />
                          </Link>
                        ) : transaction.source_type === "return" && canPage("sales") ? (
                          <Link
                            to="/documents_review"
                            search={{ tab: "returns", documentId: transaction.source_id }}
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                          >
                            <span className="truncate max-w-32">{transaction.source_id}</span>
                            <ExternalLink className="size-3 shrink-0" />
                          </Link>
                        ) : transaction.source_type === "voucher" && canPage("customers") ? (
                          <Link
                            to="/customers"
                            search={{ voucherId: transaction.source_id }}
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                          >
                            <span className="truncate max-w-32">{transaction.source_id}</span>
                            <ExternalLink className="size-3 shrink-0" />
                          </Link>
                        ) : (
                          transaction.source_id
                        )}
                      </td>
                      <td
                        dir="ltr"
                        className={`p-3 text-start font-bold tabular-nums ${Number(transaction.amount) > 0 ? "text-success" : "text-destructive"}`}
                      >
                        {formatMoney(Number(transaction.amount), transaction.currency_code)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Slide-Over Closed Shift Quick Inspector */}
      <Sheet
        open={Boolean(inspectedShift)}
        onOpenChange={(open) => !open && setInspectedShift(null)}
      >
        <SheetContent side="left" className="w-full overflow-y-auto sm:max-w-lg" dir="rtl">
          <SheetHeader>
            <SheetTitle>تفاصيل الوردية المغلقة</SheetTitle>
            <SheetDescription>
              {inspectedShift
                ? `فُتحت ${new Date(inspectedShift.opened_at).toLocaleString("ar")}`
                : ""}
            </SheetDescription>
          </SheetHeader>
          {inspectedShift && (
            <div className="mt-4 space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border bg-muted/30 p-3 text-xs">
                <div>
                  <div className="text-muted-foreground">وقت الفتح</div>
                  <div className="mt-0.5 font-medium tabular-nums">
                    {new Date(inspectedShift.opened_at).toLocaleString("ar")}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">وقت الإغلاق</div>
                  <div className="mt-0.5 font-medium tabular-nums">
                    {inspectedShift.closed_at
                      ? new Date(inspectedShift.closed_at).toLocaleString("ar")
                      : "—"}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold">ملخص العملات</h4>
                <div className="overflow-hidden rounded-lg border border-border">
                  <table className="w-full text-xs [&_th]:bg-muted/50 [&_th]:px-2.5 [&_th]:py-2 [&_th]:text-start [&_td]:px-2.5 [&_td]:py-2">
                    <thead>
                      <tr className="border-b border-border">
                        <th>العملة</th>
                        <th className="text-end">الافتتاح</th>
                        <th className="text-end">المتوقع</th>
                        <th className="text-end">الفعلي</th>
                        <th className="text-end">الفرق</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border tabular-nums">
                      {(() => {
                        const opening = (inspectedShift.opening ?? {}) as Record<string, number>;
                        const expected = (inspectedShift.expected ?? {}) as Record<string, number>;
                        const counts = (inspectedShift.counted ?? {}) as Record<string, number>;
                        const diff = (inspectedShift.difference ?? {}) as Record<string, number>;
                        const codes = [
                          ...new Set([
                            ...Object.keys(opening),
                            ...Object.keys(expected),
                            ...Object.keys(counts),
                            ...Object.keys(diff),
                          ]),
                        ];
                        return codes.map((code) => {
                          const d = Number(diff[code] ?? 0);
                          return (
                            <tr key={code}>
                              <td className="font-bold">{code}</td>
                              <td className="text-end">{Number(opening[code] ?? 0).toFixed(2)}</td>
                              <td className="text-end">{Number(expected[code] ?? 0).toFixed(2)}</td>
                              <td className="text-end">{Number(counts[code] ?? 0).toFixed(2)}</td>
                              <td
                                className={`text-end font-bold ${
                                  d === 0
                                    ? "text-success"
                                    : d > 0
                                      ? "text-info"
                                      : "text-destructive"
                                }`}
                              >
                                {d.toFixed(2)}
                              </td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>

              {inspectedShift.notes && (
                <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs text-muted-foreground">
                  <strong className="text-foreground">ملاحظات الإقفال: </strong>
                  {inspectedShift.notes}
                </div>
              )}

              {/* Shift Handover Card & Export Actions */}
              <div className="rounded-xl border border-primary/20 bg-primary/5 p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Share2 className="size-4 text-primary" />
                    <span className="font-bold text-xs text-primary">
                      بطاقة تسليم الوردية (Handover)
                    </span>
                  </div>
                  <span className="text-[10px] text-muted-foreground">جاهزة للمشاركة والطباعة</span>
                </div>

                <p className="text-xs text-muted-foreground leading-relaxed">
                  يمكنك مشاركة تقرير تسليم الوردية وإرساله مباشرة عبر واتساب للمدير أو الكاشير
                  التالي، أو نسخه للحافظة.
                </p>

                <div className="flex flex-wrap gap-2 pt-1">
                  {(() => {
                    const reportText = generateHandoverReportText(inspectedShift);
                    const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(reportText)}`;
                    return (
                      <>
                        <Button
                          asChild
                          size="sm"
                          className="bg-[#25D366] hover:bg-[#20ba59] text-white text-xs gap-1.5 h-8 flex-1"
                        >
                          <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                            <Share2 className="size-3.5" />
                            مشاركة عبر واتساب
                          </a>
                        </Button>

                        <Button
                          size="sm"
                          variant="outline"
                          className="text-xs gap-1.5 h-8"
                          onClick={() => {
                            void navigator.clipboard.writeText(reportText);
                            toast.success("تم نسخ تقرير تسليم الوردية بنجاح");
                          }}
                        >
                          <Copy className="size-3.5" />
                          نسخ التقرير
                        </Button>

                        <Button
                          size="sm"
                          variant="outline"
                          className="text-xs gap-1.5 h-8"
                          onClick={() => window.print()}
                        >
                          <Printer className="size-3.5" />
                          طباعة
                        </Button>
                      </>
                    );
                  })()}
                </div>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </AppShell>
  );
}

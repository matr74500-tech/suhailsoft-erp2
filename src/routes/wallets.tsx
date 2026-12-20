import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Wallet, Plus, Scale, List, ArrowUpCircle, ArrowDownCircle } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { todayISO, useSystemTimezone } from "@/lib/dates";

export const Route = createFileRoute("/wallets")({
  head: () => ({
    meta: [
      { title: "المحافظ الإلكترونية | نظام المخزون الذكي" },
      { name: "description", content: "إدارة المحافظ الإلكترونية وربطها بالقيود المحاسبية" },
    ],
  }),
  component: WalletsPage,
});

type WalletRow = {
  id: string;
  name: string;
  account_id: string;
  account_code: string;
  account_name: string;
  current_balance: number | string;
  is_active: boolean;
  created_at: string;
};

type Movement = {
  id: string;
  entry_date: string;
  description: string | null;
  source_number: string | null;
  debit_base: number | string;
  credit_base: number | string;
};

function num(v: number | string | null | undefined) {
  return Number(v ?? 0) || 0;
}

function WalletsPage() {
  const [wallets, setWallets] = useState<WalletRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [settlementWallet, setSettlementWallet] = useState("");
  const [direction, setDirection] = useState<"deposit" | "withdrawal">("deposit");
  const [amount, setAmount] = useState(0);
  const [settlementNote, setSettlementNote] = useState("");
  const [movementsWallet, setMovementsWallet] = useState("");
  const [movements, setMovements] = useState<Movement[]>([]);
  const [movementsLoading, setMovementsLoading] = useState(false);
  const [actuals, setActuals] = useState<Record<string, number>>({});
  const tz = useSystemTimezone();

  async function loadWallets() {
    setLoading(true);
    const { data, error } = await supabase
      .from("wallets_with_balance" as never)
      .select("*")
      .order("name");
    if (error) toast.error(error.message);
    setWallets((data ?? []) as unknown[] as WalletRow[]);
    setLoading(false);
  }

  useEffect(() => {
    void loadWallets();
  }, []);

  async function addWallet() {
    const walletName = name.trim();
    if (!walletName) {
      toast.error("أدخل اسم المحفظة");
      return;
    }
    setSaving(true);
    const { error } = await supabase
      .from("wallets_" as never)
      .insert({ name: walletName } as never);
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setName("");
    toast.success("تمت إضافة المحفظة وحسابها المحاسبي");
    await loadWallets();
  }

  async function settle() {
    if (!settlementWallet) {
      toast.error("اختر محفظة");
      return;
    }
    if (amount <= 0) {
      toast.error("أدخل مبلغاً أكبر من صفر");
      return;
    }
    setSaving(true);
    const { error } = await supabase.rpc(
      "create_wallet_settlement" as never,
      {
        p_wallet_id: settlementWallet,
        p_direction: direction,
        p_amount: amount,
        p_description: settlementNote,
      } as never,
    );
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setAmount(0);
    setSettlementNote("");
    toast.success(direction === "deposit" ? "تم تسجيل الإيداع" : "تم تسجيل السحب");
    await loadWallets();
  }

  async function showMovements(walletId: string) {
    setMovementsWallet(walletId);
    setMovementsLoading(true);
    const wallet = wallets.find((w) => w.id === walletId);
    if (!wallet) return setMovementsLoading(false);
    const { data, error } = await supabase
      .from("journal_lines")
      .select(
        "id, debit_base, credit_base, journal_entries!inner(entry_date,description,source_number,status)",
      )
      .eq("account_id", wallet.account_id)
      .eq("journal_entries.status", "posted")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) toast.error(error.message);
    const rows = ((data ?? []) as unknown[]).map((raw) => {
      const r = raw as Record<string, unknown>;
      const je = (r["journal_entries"] ?? {}) as Record<string, unknown>;
      return {
        id: String(r["id"]),
        entry_date: String(je["entry_date"] ?? ""),
        description: (je["description"] as string | null) ?? null,
        source_number: (je["source_number"] as string | null) ?? null,
        debit_base: (r["debit_base"] as number | string) ?? 0,
        credit_base: (r["credit_base"] as number | string) ?? 0,
      } satisfies Movement;
    });
    setMovements(rows);
    setMovementsLoading(false);
  }

  async function reconcile(walletId: string) {
    const wallet = wallets.find((w) => w.id === walletId);
    if (!wallet) return;
    const actual = actuals[walletId] ?? num(wallet.current_balance);
    setSaving(true);
    const { error } = await supabase.rpc(
      "reconcile_wallet_daily" as never,
      {
        p_wallet_id: walletId,
        p_actual: actual,
        p_business_date: todayISO(tz),
      } as never,
    );
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("تم إنشاء قيد التسوية / أو لا يوجد فرق");
    await loadWallets();
  }

  return (
    <AppShell title="المحافظ الإلكترونية" requiredRoles={["admin"]}>
      <div className="space-y-6" dir="rtl">
        <section className="rounded-lg border bg-card p-4 space-y-3">
          <div className="flex items-center gap-2 font-bold">
            <Plus /> إضافة محفظة جديدة
          </div>
          <div className="flex flex-wrap gap-2">
            <Input
              className="max-w-sm"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثلاً: جيب، كاش"
            />
            <Button onClick={addWallet} disabled={saving || !name.trim()}>
              <Wallet /> إضافة محفظة
            </Button>
          </div>
        </section>

        <section className="rounded-lg border bg-card p-4 space-y-3">
          <div className="flex items-center gap-2 font-bold">
            <Scale /> تسوية رصيد يدوية
          </div>
          <div className="grid gap-3 md:grid-cols-4">
            <Select value={settlementWallet} onValueChange={setSettlementWallet}>
              <SelectTrigger>
                <SelectValue placeholder="اختر المحفظة" />
              </SelectTrigger>
              <SelectContent>
                {wallets.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={direction}
              onValueChange={(v) => setDirection(v as "deposit" | "withdrawal")}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="deposit">إيداع</SelectItem>
                <SelectItem value="withdrawal">سحب</SelectItem>
              </SelectContent>
            </Select>
            <Input
              type="number"
              min="0"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value) || 0)}
              placeholder="المبلغ"
            />
            <Input
              value={settlementNote}
              onChange={(e) => setSettlementNote(e.target.value)}
              placeholder="البيان (اختياري)"
            />
          </div>
          <Button onClick={settle} disabled={saving || !settlementWallet || amount <= 0}>
            {direction === "deposit" ? <ArrowUpCircle /> : <ArrowDownCircle />} تسجيل التسوية
          </Button>
          <p className="text-xs text-muted-foreground">
            إيداع: مدين المحفظة / دائن الصندوق. سحب: مدين الصندوق / دائن المحفظة.
          </p>
        </section>

        <section className="rounded-lg border bg-card p-4 space-y-3">
          <h2 className="font-bold">المحافظ</h2>
          {loading ? (
            <p>جارٍ التحميل…</p>
          ) : wallets.length === 0 ? (
            <p className="text-muted-foreground">لا توجد محافظ</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="p-2 text-right">الاسم</th>
                    <th className="p-2">الرصيد الحالي</th>
                    <th className="p-2 text-right">الحساب المرتبط</th>
                    <th className="p-2">الحالة</th>
                    <th className="p-2">الحركات</th>
                  </tr>
                </thead>
                <tbody>
                  {wallets.map((w) => (
                    <tr key={w.id} className="border-b">
                      <td className="p-2 font-medium">{w.name}</td>
                      <td className="p-2 text-center font-bold tabular-nums">
                        {num(w.current_balance).toFixed(2)}
                      </td>
                      <td className="p-2">
                        {w.account_code} — {w.account_name}
                      </td>
                      <td className="p-2 text-center">
                        <Badge variant={w.is_active ? "default" : "secondary"}>
                          {w.is_active ? "نشط" : "متوقف"}
                        </Badge>
                      </td>
                      <td className="p-2 text-center">
                        <Button variant="outline" size="sm" onClick={() => showMovements(w.id)}>
                          <List /> عرض الحركات
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-lg border bg-card p-4 space-y-3">
          <h2 className="font-bold">إقفال المحافظ الإلكترونية اليومي</h2>
          {wallets.length === 0 ? (
            <p className="text-muted-foreground">لا توجد محافظ</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="p-2 text-right">المحفظة</th>
                    <th className="p-2">الرصيد المتوقع</th>
                    <th className="p-2">الرصيد الفعلي</th>
                    <th className="p-2">الفرق (عجز/زيادة)</th>
                    <th className="p-2">تسوية</th>
                  </tr>
                </thead>
                <tbody>
                  {wallets.map((w) => {
                    const expected = num(w.current_balance);
                    const actual = actuals[w.id] ?? expected;
                    const difference = Math.round((actual - expected) * 100) / 100;
                    return (
                      <tr key={w.id} className="border-b">
                        <td className="p-2">{w.name}</td>
                        <td className="p-2 text-center">{expected.toFixed(2)}</td>
                        <td className="p-2 text-center">
                          <Input
                            className="w-28 mx-auto"
                            type="number"
                            step="0.01"
                            value={actual}
                            onChange={(e) =>
                              setActuals((a) => ({ ...a, [w.id]: Number(e.target.value) || 0 }))
                            }
                          />
                        </td>
                        <td
                          className={
                            difference < 0
                              ? "p-2 text-center text-destructive"
                              : difference > 0
                                ? "p-2 text-center text-success"
                                : "p-2 text-center"
                          }
                        >
                          {difference.toFixed(2)}
                        </td>
                        <td className="p-2 text-center">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => reconcile(w.id)}
                            disabled={saving}
                          >
                            اعتماد الإقفال
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            فرق موجب = زيادة (مدين المحفظة / دائن فروقات)؛ فرق سالب = عجز (مدين فروقات / دائن
            المحفظة).
          </p>
        </section>

        {movementsWallet && (
          <section className="rounded-lg border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold">حركات المحفظة</h2>
              <Button variant="ghost" size="sm" onClick={() => setMovementsWallet("")}>
                إغلاق
              </Button>
            </div>
            {movementsLoading ? (
              <p>جارٍ التحميل…</p>
            ) : movements.length === 0 ? (
              <p className="text-muted-foreground">لا توجد حركات</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="p-2 text-right">التاريخ</th>
                      <th className="p-2 text-right">البيان</th>
                      <th className="p-2">المرجع</th>
                      <th className="p-2">مدين</th>
                      <th className="p-2">دائن</th>
                    </tr>
                  </thead>
                  <tbody>
                    {movements.map((m) => (
                      <tr key={m.id} className="border-b">
                        <td className="p-2">{m.entry_date}</td>
                        <td className="p-2">{m.description ?? ""}</td>
                        <td className="p-2 text-center">{m.source_number ?? ""}</td>
                        <td className="p-2 text-center">{num(m.debit_base).toFixed(2)}</td>
                        <td className="p-2 text-center">{num(m.credit_base).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>
    </AppShell>
  );
}

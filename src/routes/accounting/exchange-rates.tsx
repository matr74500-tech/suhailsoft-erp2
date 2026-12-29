import { useState, useEffect, useMemo, useCallback } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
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
import type { Tables } from "@/integrations/supabase/types";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  ArrowRightLeft,
  Plus,
  RefreshCw,
  Coins,
  Calendar,
  Building2,
  Trash2,
  Edit3,
} from "lucide-react";
import { toast } from "sonner";
import { formatMoney } from "@/lib/money";
import { useAuth } from "@/lib/use-auth";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  offlineActionMessage,
  readOfflineSnapshot,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";

export const Route = createFileRoute("/accounting/exchange-rates")({
  head: () => ({
    meta: [
      { title: "أسعار الصرف والعملات | نظام المخزون الذكي" },
      {
        name: "description",
        content: "إدارة أسعار الصرف والتحويل بين العملات وتقييم العملات الأجنبية.",
      },
      { property: "og:title", content: "أسعار الصرف والعملات | نظام المخزون الذكي" },
      { property: "og:description", content: "إدارة أسعار الصرف وتحويل العملات بمرونة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ExchangeRatesPage,
});

export function ExchangeRatesPage() {
  const [rates, setRates] = useState<Tables<"exchange_rates">[]>([]);
  const [currencies, setCurrencies] = useState<{ code: string; name_ar: string }[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Tables<"exchange_rates"> | null>(null);
  const [loading, setLoading] = useState(true);
  const tz = useSystemTimezone();
  const today = todayISO(tz);

  // Converter widget state
  const [convertAmount, setConvertAmount] = useState("1000");
  const [convertFrom, setConvertFrom] = useState("USD");
  const [convertTo, setConvertTo] = useState("YER");

  const [form, setForm] = useState({
    from_currency: "USD",
    to_currency: "YER",
    rate: 250,
    rate_date: today,
    source: "البنك المركزي",
  });

  const { session } = useAuth();
  const userId = session?.user.id;
  const loadData = useCallback(async () => {
    const cached = await readOfflineSnapshot<{
      rates: Tables<"exchange_rates">[];
      currencies: { code: string; name_ar: string }[];
    }>(userId, "accounting-exchange-rates");
    if (cached) {
      setRates(cached.rates);
      setCurrencies(cached.currencies);
      setLoading(false);
    } else {
      setLoading(true);
    }
    if (isBrowserOffline()) {
      setLoading(false);
      return;
    }
    try {
      const [ratesRes, curRes] = await Promise.all([
        supabase.from("exchange_rates").select("*").order("rate_date", { ascending: false }),
        supabase.from("currencies").select("code,name_ar:name"),
      ]);
      const nextRates = !ratesRes.error ? (ratesRes.data ?? []) : (cached?.rates ?? []);
      const nextCurrencies = !curRes.error ? (curRes.data ?? []) : (cached?.currencies ?? []);
      setRates(nextRates);
      setCurrencies(nextCurrencies);
      void writeOfflineSnapshot(userId, "accounting-exchange-rates", {
        rates: nextRates,
        currencies: nextCurrencies,
      });
    } catch {
      // Keep cached exchange rates offline.
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void loadData();
    const onOnline = () => void loadData();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [loadData]);

  async function save() {
    if (!form.from_currency || !form.to_currency || form.rate <= 0) {
      toast.error("يرجى إدخال بيانات صحيحة لعملة الصرف");
      return;
    }
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("حفظ سعر الصرف"));
      return;
    }
    const payload = {
      from_currency: form.from_currency,
      to_currency: form.to_currency,
      rate: form.rate,
      rate_date: form.rate_date,
      source: form.source,
      currency_code: form.from_currency,
      rate_to_yer: form.rate,
      effective_at: new Date(form.rate_date).toISOString(),
    };
    if (editing) {
      const { error } = await supabase.from("exchange_rates").update(payload).eq("id", editing.id);
      if (error) {
        toast.error(`تعذر التحديث: ${error.message}`);
        return;
      }
      toast.success("تم تحديث سعر الصرف بنجاح");
    } else {
      const { error } = await supabase.from("exchange_rates").insert(payload);
      if (error) {
        toast.error(`تعذر الإضافة: ${error.message}`);
        return;
      }
      toast.success("تمت إضافة سعر الصرف بنجاح");
    }
    setOpen(false);
    void loadData();
  }

  function edit(r: Tables<"exchange_rates">) {
    setEditing(r);
    setForm({
      from_currency: r.from_currency ?? "USD",
      to_currency: r.to_currency ?? "YER",
      rate: r.rate ?? 1,
      rate_date: r.rate_date ?? today,
      source: r.source ?? "",
    });
    setOpen(true);
  }

  async function del(id: string) {
    const { error } = await supabase.from("exchange_rates").delete().eq("id", id);
    if (error) {
      toast.error(`تعذر الحذف: ${error.message}`);
      return;
    }
    setRates(rates.filter((r) => r.id !== id));
    toast.success("تم حذف سعر الصرف");
  }

  // Active rate lookup for converter
  const activeRate = useMemo(() => {
    if (convertFrom === convertTo) return 1;
    const found = rates.find((r) => r.from_currency === convertFrom && r.to_currency === convertTo);
    if (found?.rate) return Number(found.rate);

    // inverse
    const inv = rates.find((r) => r.from_currency === convertTo && r.to_currency === convertFrom);
    if (inv?.rate && Number(inv.rate) > 0) return 1 / Number(inv.rate);

    return 1;
  }, [rates, convertFrom, convertTo]);

  const convertedResult = useMemo(() => {
    const amt = Number(convertAmount) || 0;
    return amt * activeRate;
  }, [convertAmount, activeRate]);

  return (
    <AppShell title="أسعار الصرف والعملات">
      <div className="space-y-6 p-4 md:p-6" dir="rtl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight">أسعار الصرف والعملات الأجنبية</h1>
            <p className="text-xs text-muted-foreground">
              إدارة أسعار الصرف اليومية والتحويل السريع بين العملات وتقييم الأرصدة.
            </p>
          </div>
          <Button
            onClick={() => {
              setEditing(null);
              setForm({
                from_currency: currencies[0]?.code ?? "USD",
                to_currency: "YER",
                rate: 1,
                rate_date: today,
                source: "السوق المحلي",
              });
              setOpen(true);
            }}
            className="gap-2"
          >
            <Plus className="size-4" /> إضافة سعر صرف جديد
          </Button>
        </div>

        {/* Live Currency Converter Widget */}
        <Card className="border shadow-sm bg-gradient-to-br from-primary/5 via-card to-card">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <ArrowRightLeft className="size-4 text-primary" />
              حاسبة ومحول العملات الفوري
            </CardTitle>
            <CardDescription className="text-xs">
              تحويل لحظي بين العملات المسجلة بناءً على أحدث أسعار الصرف المعتمدة.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div>
              <Label className="text-xs mb-1 block">المبلغ المراد تحويله</Label>
              <Input
                type="number"
                step="any"
                value={convertAmount}
                onChange={(e) => setConvertAmount(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div>
              <Label className="text-xs mb-1 block">من عملة</Label>
              <Select value={convertFrom} onValueChange={setConvertFrom}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {currencies.map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.code} — {c.name_ar}
                    </SelectItem>
                  ))}
                  <SelectItem value="YER">YER — الريال اليمني</SelectItem>
                  <SelectItem value="SAR">SAR — الريال السعودي</SelectItem>
                  <SelectItem value="USD">USD — الدولار الأمريكي</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs mb-1 block">إلى عملة</Label>
              <Select value={convertTo} onValueChange={setConvertTo}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {currencies.map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.code} — {c.name_ar}
                    </SelectItem>
                  ))}
                  <SelectItem value="YER">YER — الريال اليمني</SelectItem>
                  <SelectItem value="SAR">SAR — الريال السعودي</SelectItem>
                  <SelectItem value="USD">USD — الدولار الأمريكي</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="rounded-lg border bg-card p-2 flex flex-col justify-center h-9">
              <div className="text-[10px] text-muted-foreground">الناتج المحول:</div>
              <div className="text-sm font-bold text-primary tabular-nums" dir="ltr">
                {convertedResult.toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}{" "}
                {convertTo}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Rates Table */}
        <Card className="border shadow-sm overflow-hidden">
          <CardHeader className="bg-muted/30 px-5 py-3 flex flex-row items-center justify-between">
            <CardTitle className="text-sm font-medium">سجل أسعار الصرف المعتمدة</CardTitle>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void loadData()}
              className="h-7 text-xs gap-1"
            >
              <RefreshCw className={`size-3 ${loading ? "animate-spin" : ""}`} />
              تحديث
            </Button>
          </CardHeader>
          <CardContent className="p-0 overflow-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted border-b text-muted-foreground sticky top-0">
                <tr>
                  <th className="p-3 text-start">من العملة</th>
                  <th className="p-3 text-start">إلى العملة</th>
                  <th className="p-3 text-start">سعر الصرف</th>
                  <th className="p-3 text-start">تاريخ السريان</th>
                  <th className="p-3 text-start">المصدر / الاعتماد</th>
                  <th className="p-3 text-start w-24">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rates.map((r) => (
                  <tr key={r.id} className="hover:bg-muted/30 transition-colors">
                    <td className="p-3 font-bold flex items-center gap-1.5">
                      <Coins className="size-3.5 text-primary" />
                      {r.from_currency}
                    </td>
                    <td className="p-3 font-semibold">{r.to_currency}</td>
                    <td className="p-3 font-bold text-success tabular-nums" dir="ltr">
                      {Number(r.rate).toLocaleString("en-US", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 4,
                      })}
                    </td>
                    <td className="p-3 tabular-nums text-muted-foreground">{r.rate_date || "—"}</td>
                    <td className="p-3 text-muted-foreground">
                      <Badge variant="outline" className="text-[10px]">
                        {r.source || "محلي"}
                      </Badge>
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => edit(r)}
                          className="size-7 text-muted-foreground hover:text-foreground"
                          title="تعديل السعر"
                        >
                          <Edit3 className="size-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => void del(r.id)}
                          className="size-7 text-muted-foreground hover:text-destructive"
                          title="حذف"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!rates.length && !loading && (
                  <tr>
                    <td colSpan={6} className="p-12 text-center text-muted-foreground">
                      لا توجد أسعار صرف مسجلة حالياً. اضغط "إضافة سعر صرف جديد" للبدء.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>

      {/* Add / Edit Dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle>{editing ? "تعديل سعر الصرف" : "إضافة سعر صرف جديد"}</DialogTitle>
            <DialogDescription>
              حدد العملات وسعر الصرف وتاريخ السريان لاعتماده في القيود والتحويلات.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <Label className="text-xs mb-1 block">من العملة (العملة الأجنبية / الفرعية)</Label>
              <Input
                value={form.from_currency}
                onChange={(e) => setForm({ ...form, from_currency: e.target.value.toUpperCase() })}
                placeholder="مثال: USD, SAR"
                className="h-8 text-xs font-mono"
              />
            </div>

            <div>
              <Label className="text-xs mb-1 block">إلى العملة (العملة الأساسية للمنشأة)</Label>
              <Input
                value={form.to_currency}
                onChange={(e) => setForm({ ...form, to_currency: e.target.value.toUpperCase() })}
                placeholder="مثال: YER"
                className="h-8 text-xs font-mono"
              />
            </div>

            <div>
              <Label className="text-xs mb-1 block">سعر الصرف</Label>
              <Input
                type="number"
                step="any"
                value={form.rate}
                onChange={(e) => setForm({ ...form, rate: Number(e.target.value) || 0 })}
                className="h-8 text-xs font-mono"
              />
            </div>

            <div>
              <Label className="text-xs mb-1 block">تاريخ السريان</Label>
              <Input
                type="date"
                value={form.rate_date}
                onChange={(e) => setForm({ ...form, rate_date: e.target.value })}
                className="h-8 text-xs"
              />
            </div>

            <div>
              <Label className="text-xs mb-1 block">مصدر السعر / الاعتماد</Label>
              <Input
                value={form.source}
                onChange={(e) => setForm({ ...form, source: e.target.value })}
                placeholder="مثال: البنك المركزي، السوق الموازي"
                className="h-8 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
              إلغاء
            </Button>
            <Button size="sm" onClick={() => void save()}>
              حفظ سعر الصرف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

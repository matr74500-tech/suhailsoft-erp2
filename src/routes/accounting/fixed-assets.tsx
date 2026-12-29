type AccountOption = { id: string; code: string; name_ar: string };

import { useCallback, useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { toast } from "sonner";
import { todayISO, useSystemTimezone } from "@/lib/dates";
import { useAuth } from "@/lib/use-auth";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  offlineActionMessage,
  readOfflineSnapshot,
  useOnlineReload,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/accounting/fixed-assets")({
  head: () => ({
    meta: [
      { title: "الأصول الثابتة | نظام المخزون الذكي" },
      { name: "description", content: "الأصول الثابتة وإدارة بياناتها في نظام المخزون الذكي." },
      { property: "og:title", content: "الأصول الثابتة | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "الأصول الثابتة وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FixedAssetsPage,
});

function FixedAssetsPage() {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [assets, setAssets] = useState<Tables<"fixed_assets">[]>([]);
  const [open, setOpen] = useState(false);
  const tz = useSystemTimezone();
  const today = todayISO(tz);
  const [form, setForm] = useState({
    code: "",
    name: "",
    account_id: "",
    cost: 0,
    useful_life_months: 60,
    purchased_at: today,
  });
  const [accounts, setAccounts] = useState<AccountOption[]>([]);

  const loadData = useCallback(async () => {
    const assetsKey = "accounting-fixed-assets";
    const accountsKey = "accounting-fixed-asset-accounts";
    const loadCached = async () => {
      const [cachedAssets, cachedAccounts] = await Promise.all([
        readOfflineSnapshot<Tables<"fixed_assets">[]>(userId, assetsKey),
        readOfflineSnapshot<AccountOption[]>(userId, accountsKey),
      ]);
      if (cachedAssets) setAssets(cachedAssets);
      if (cachedAccounts) setAccounts(cachedAccounts);
    };
    if (isBrowserOffline()) {
      await loadCached();
      return;
    }
    try {
      const [assetsRes, accountsRes] = await Promise.all([
        supabase.from("fixed_assets").select("*").order("code"),
        supabase
          .from("accounts")
          .select("id,code,name_ar")
          .eq("account_type", "asset")
          .ilike("sub_type", "%fixed%"),
      ]);
      if (assetsRes.error || accountsRes.error) {
        if (isOfflineNetworkError(assetsRes.error) || isOfflineNetworkError(accountsRes.error)) {
          await loadCached();
        }
        return;
      }
      const nextAssets = assetsRes.data ?? [];
      const nextAccounts = accountsRes.data ?? [];
      setAssets(nextAssets);
      setAccounts(nextAccounts);
      void writeOfflineSnapshot(userId, assetsKey, nextAssets);
      void writeOfflineSnapshot(userId, accountsKey, nextAccounts);
    } catch (cause) {
      if (isOfflineNetworkError(cause)) await loadCached();
    }
  }, [userId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useOnlineReload(() => {
    void loadData();
  });

  async function save() {
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("إضافة أصل ثابت"));
      return;
    }
    const { error } = await supabase.from("fixed_assets").insert(form);
    if (!error) {
      toast.success("تم حفظ الأصل الثابت");
      setOpen(false);
      void loadData();
    } else {
      toast.error(`تعذر حفظ الأصل: ${error.message}`);
    }
  }

  return (
    <AppShell>
      <div className="p-4 space-y-4">
        <div className="flex justify-between">
          <h1 className="text-xl font-bold">الأصول الثابتة</h1>
          <Button onClick={() => setOpen(true)}>إضافة أصل</Button>
        </div>
        <div className="max-w-full overflow-x-auto rounded-lg border border-border">
          <table className="w-full border">
            <thead>
              <tr>
                <th>الكود</th>
                <th>الاسم</th>
                <th>التكلفة</th>
                <th>الإهلاك المتراكم</th>
                <th>العمر (شهر)</th>
                <th>تاريخ الشراء</th>
              </tr>
            </thead>
            <tbody>
              {assets.map((a) => (
                <tr key={a.id}>
                  <td>{a.code}</td>
                  <td>{a.name}</td>
                  <td>{a.cost}</td>
                  <td>{a.accumulated_depreciation}</td>
                  <td>{a.useful_life_months}</td>
                  <td>{a.purchased_at}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>أصل ثابت جديد</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label>الكود</Label>
            <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
            <Label>الاسم</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Label>الحساب</Label>
            <Select
              value={form.account_id}
              onValueChange={(v) => setForm({ ...form, account_id: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {accounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.code} {a.name_ar}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Label>التكلفة</Label>
            <Input
              type="number"
              step="0.01"
              value={form.cost}
              onChange={(e) => setForm({ ...form, cost: +e.target.value })}
            />
            <Label>العمر المفيد (شهر)</Label>
            <Input
              type="number"
              value={form.useful_life_months}
              onChange={(e) => setForm({ ...form, useful_life_months: +e.target.value })}
            />
            <Label>تاريخ الشراء</Label>
            <Input
              type="date"
              value={form.purchased_at}
              onChange={(e) => setForm({ ...form, purchased_at: e.target.value })}
            />
          </div>
          <DialogFooter>
            <Button onClick={save}>حفظ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

import { useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useTranslation } from "@/lib/i18n";
import { useAuth } from "@/lib/use-auth";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  offlineActionMessage,
  readOfflineSnapshot,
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

export const Route = createFileRoute("/accounting/accounts")({
  head: () => ({
    meta: [
      { title: "دليل الحسابات | نظام المخزون الذكي" },
      { name: "description", content: "دليل الحسابات وإدارة بياناتها في نظام المخزون الذكي." },
      { property: "og:title", content: "دليل الحسابات | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "دليل الحسابات وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AccountsPage,
});

type Account = {
  id: string;
  code: string;
  name_ar: string;
  name_en: string;
  parent_id: string | null;
  account_type: string;
  normal_balance: string;
  is_group: boolean;
};

function AccountsPage() {
  const { t } = useTranslation();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<{
    code: string;
    name_ar: string;
    name_en: string;
    parent_id: string | null;
    account_type: string;
    normal_balance: string;
    is_group: boolean;
  }>({
    code: "",
    name_ar: "",
    name_en: "",
    parent_id: null,
    account_type: "asset",
    normal_balance: "debit",
    is_group: false,
  });

  const { session } = useAuth();
  const userId = session?.user.id;
  async function load() {
    const cached = await readOfflineSnapshot<Account[]>(userId, "accounting-accounts");
    if (cached) setAccounts(cached);
    if (isBrowserOffline()) return;
    try {
      const { data, error } = await supabase.from("accounts").select("*").order("code");
      if (!error) {
        const next = (data as Account[] | null) ?? [];
        setAccounts(next);
        void writeOfflineSnapshot(userId, "accounting-accounts", next);
      }
    } catch {
      // Keep cached accounts offline.
    }
  }
  useEffect(() => {
    void load();
    const onOnline = () => void load();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  async function save() {
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("إضافة حساب"));
      return;
    }
    try {
      const { error } = await supabase.from("accounts").insert(form);
      if (error) {
        toast.error(
          isOfflineNetworkError(error) ? offlineActionMessage("إضافة حساب") : error.message,
        );
        return;
      }
      toast.success(t("saved"));
      setOpen(false);
      void load();
    } catch (error) {
      toast.error(
        isOfflineNetworkError(error)
          ? offlineActionMessage("إضافة حساب")
          : error instanceof Error
            ? error.message
            : "تعذر حفظ الحساب",
      );
    }
  }

  const roots = accounts.filter((a) => !a.parent_id);
  function children(id: string) {
    return accounts.filter((a) => a.parent_id === id);
  }

  function Node({ acc, depth }: { acc: Account; depth: number }) {
    const kids = children(acc.id);
    return (
      <div style={{ paddingInlineStart: depth * 16 }}>
        <div className="flex items-center gap-2 py-1">
          <span className="font-mono text-sm">{acc.code}</span>
          <span>{acc.name_ar}</span>
          <span className="text-xs text-muted-foreground">{acc.account_type}</span>
          <span className="text-xs">{acc.normal_balance}</span>
        </div>
        {kids.map((k) => (
          <Node key={k.id} acc={k} depth={depth + 1} />
        ))}
      </div>
    );
  }

  return (
    <AppShell title={t("chartOfAccounts")}>
      <div className="p-4 space-y-4">
        <div className="flex justify-between">
          <h1 className="text-xl font-bold">{t("chartOfAccounts")}</h1>
          <Button onClick={() => setOpen(true)}>{t("addAccount")}</Button>
        </div>
        <div className="border rounded p-2">
          {roots.map((r) => (
            <Node key={r.id} acc={r} depth={0} />
          ))}
        </div>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("newAccount")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label>{t("accountCode")}</Label>
            <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
            <Label>{t("accountNameAr")}</Label>
            <Input
              value={form.name_ar}
              onChange={(e) => setForm({ ...form, name_ar: e.target.value })}
            />
            <Label>{t("accountNameEn")}</Label>
            <Input
              value={form.name_en}
              onChange={(e) => setForm({ ...form, name_en: e.target.value })}
            />
            <Label>{t("accountType")}</Label>
            <Select
              value={form.account_type}
              onValueChange={(v) => setForm({ ...form, account_type: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["asset", "liability", "equity", "revenue", "expense"].map((val) => (
                  <SelectItem key={val} value={val}>
                    {val}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Label>{t("normalBalance")}</Label>
            <Select
              value={form.normal_balance}
              onValueChange={(v) => setForm({ ...form, normal_balance: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="debit">{t("debit")}</SelectItem>
                <SelectItem value="credit">{t("credit")}</SelectItem>
              </SelectContent>
            </Select>
            <Label>{t("parentAccount")}</Label>
            <Select
              value={form.parent_id ?? "none"}
              onValueChange={(v) => setForm({ ...form, parent_id: v === "none" ? null : v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">—</SelectItem>
                {accounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.code} {a.name_ar}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button onClick={save}>{t("save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

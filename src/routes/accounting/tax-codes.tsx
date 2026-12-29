type AccountOption = { id: string; code: string; name_ar: string };

import { useCallback, useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { useTranslation } from "@/lib/i18n";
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

export const Route = createFileRoute("/accounting/tax-codes")({
  head: () => ({
    meta: [
      { title: "رموز الضرائب | نظام المخزون الذكي" },
      { name: "description", content: "رموز الضرائب وإدارة بياناتها في نظام المخزون الذكي." },
      { property: "og:title", content: "رموز الضرائب | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "رموز الضرائب وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TaxCodesPage,
});

function TaxCodesPage() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [codes, setCodes] = useState<Tables<"tax_codes">[]>([]);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Tables<"tax_codes"> | null>(null);
  const [form, setForm] = useState({
    code: "",
    name_ar: "",
    name_en: "",
    rate: 0,
    type: "vat",
    account_id: "",
    is_active: true,
  });

  const loadData = useCallback(async () => {
    const codesKey = "accounting-tax-codes";
    const accountsKey = "accounting-tax-accounts";
    const loadCached = async () => {
      const [cachedCodes, cachedAccounts] = await Promise.all([
        readOfflineSnapshot<Tables<"tax_codes">[]>(userId, codesKey),
        readOfflineSnapshot<AccountOption[]>(userId, accountsKey),
      ]);
      if (cachedCodes) setCodes(cachedCodes);
      if (cachedAccounts) setAccounts(cachedAccounts);
    };
    if (isBrowserOffline()) {
      await loadCached();
      return;
    }
    try {
      const [codesRes, accountsRes] = await Promise.all([
        supabase.from("tax_codes").select("*").order("code"),
        supabase.from("accounts").select("id,code,name_ar").eq("is_group", false).order("code"),
      ]);
      if (codesRes.error || accountsRes.error) {
        if (isOfflineNetworkError(codesRes.error) || isOfflineNetworkError(accountsRes.error)) {
          await loadCached();
        }
        return;
      }
      const nextCodes = codesRes.data ?? [];
      const nextAccounts = accountsRes.data ?? [];
      setCodes(nextCodes);
      setAccounts(nextAccounts);
      void writeOfflineSnapshot(userId, codesKey, nextCodes);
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
      toast.error(offlineActionMessage("حفظ رمز الضريبة"));
      return;
    }
    const { error } = editing
      ? await supabase.from("tax_codes").update(form).eq("id", editing.id)
      : await supabase.from("tax_codes").insert(form);
    if (error) {
      toast.error(`تعذر حفظ رمز الضريبة: ${error.message}`);
      return;
    }
    setOpen(false);
    void loadData();
  }

  function edit(t: Tables<"tax_codes">) {
    setEditing(t);
    setForm({
      code: t.code,
      name_ar: t.name_ar,
      name_en: t.name_en,
      rate: t.rate,
      type: t.type,
      account_id: t.account_id || "",
      is_active: t.is_active,
    });
    setOpen(true);
  }

  async function del(id: string) {
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("حذف رمز الضريبة"));
      return;
    }
    const { error } = await supabase.from("tax_codes").delete().eq("id", id);
    if (error) {
      toast.error(`تعذر حذف رمز الضريبة: ${error.message}`);
      return;
    }
    const next = codes.filter((t) => t.id !== id);
    setCodes(next);
    void writeOfflineSnapshot(userId, "accounting-tax-codes", next);
  }

  return (
    <AppShell title={t("taxCodes")}>
      <div className="p-4 space-y-4">
        <div className="flex justify-between">
          <h1 className="text-xl font-bold">{t("taxCodes")}</h1>
          <Button
            onClick={() => {
              setEditing(null);
              setForm({
                code: "",
                name_ar: "",
                name_en: "",
                rate: 0,
                type: "vat",
                account_id: "",
                is_active: true,
              });
              setOpen(true);
            }}
          >
            {t("add")}
          </Button>
        </div>
        <div className="max-w-full overflow-x-auto rounded-lg border border-border">
          <table className="w-full border">
            <thead>
              <tr>
                <th>{t("code")}</th>
                <th>{t("accountNameAr")}</th>
                <th>{t("type")}</th>
                <th>{t("taxRate")}</th>
                <th>{t("account")}</th>
                <th>{t("active")}</th>
                <th>{t("actions")}</th>
              </tr>
            </thead>
            <tbody>
              {codes.map((ctr) => (
                <tr key={ctr.id}>
                  <td>{ctr.code}</td>
                  <td>{ctr.name_ar}</td>
                  <td>{ctr.type}</td>
                  <td>{ctr.rate}</td>
                  <td>{accounts.find((a) => a.id === ctr.account_id)?.code || "—"}</td>
                  <td>{ctr.is_active ? t("yes") : t("no")}</td>
                  <td className="flex gap-1">
                    <Button size="sm" variant="outline" onClick={() => edit(ctr)}>
                      {t("edit")}
                    </Button>
                    <Button size="sm" variant="destructive" onClick={() => del(ctr.id)}>
                      {t("delete")}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editing ? t("edit") : t("add")} {t("taxCode")}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2 p-4">
            <Label>{t("code")}</Label>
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
            <Label>{t("taxRate")}</Label>
            <Input
              type="number"
              step="0.01"
              value={form.rate}
              onChange={(e) => setForm({ ...form, rate: +e.target.value })}
            />
            <Label>{t("type")}</Label>
            <Select value={form.type} onValueChange={(v) => setForm({ ...form, type: v })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["vat", "withholding", "custom"].map((val) => (
                  <SelectItem key={val} value={val}>
                    {val}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Label>{t("account")}</Label>
            <Select
              value={form.account_id}
              onValueChange={(v) => setForm({ ...form, account_id: v })}
            >
              <SelectTrigger>
                <SelectValue placeholder={t("choose")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">—</SelectItem>
                {accounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.code} {a.name_ar}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
              />{" "}
              {t("active")}
            </label>
          </div>
          <DialogFooter>
            <Button onClick={save}>{t("save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

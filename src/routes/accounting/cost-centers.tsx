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

export const Route = createFileRoute("/accounting/cost-centers")({
  head: () => ({
    meta: [
      { title: "مراكز التكلفة | نظام المخزون الذكي" },
      { name: "description", content: "مراكز التكلفة وإدارة بياناتها في نظام المخزون الذكي." },
      { property: "og:title", content: "مراكز التكلفة | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "مراكز التكلفة وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CostCentersPage,
});

function CostCentersPage() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [centers, setCenters] = useState<Tables<"cost_centers">[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    code: "",
    name_ar: "",
    name_en: "",
    parent_id: null as string | null,
  });
  const [editing, setEditing] = useState<Tables<"cost_centers"> | null>(null);

  const loadCenters = useCallback(async () => {
    const cacheKey = "accounting-cost-centers";
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<Tables<"cost_centers">[]>(userId, cacheKey);
      if (cached) setCenters(cached);
    };
    if (isBrowserOffline()) {
      await loadCached();
      return;
    }
    try {
      const { data, error } = await supabase.from("cost_centers").select("*").order("code");
      if (error) {
        if (isOfflineNetworkError(error)) await loadCached();
        return;
      }
      const next = data ?? [];
      setCenters(next);
      void writeOfflineSnapshot(userId, cacheKey, next);
    } catch (cause) {
      if (isOfflineNetworkError(cause)) await loadCached();
    }
  }, [userId]);

  useEffect(() => {
    void loadCenters();
  }, [loadCenters]);

  useOnlineReload(() => {
    void loadCenters();
  });

  async function save() {
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("حفظ مركز التكلفة"));
      return;
    }
    const { error } = editing
      ? await supabase.from("cost_centers").update(form).eq("id", editing.id)
      : await supabase.from("cost_centers").insert(form);
    if (error) {
      toast.error(`تعذر حفظ مركز التكلفة: ${error.message}`);
      return;
    }
    setOpen(false);
    void loadCenters();
  }

  function edit(c: Tables<"cost_centers">) {
    setEditing(c);
    setForm({ code: c.code, name_ar: c.name_ar, name_en: c.name_en, parent_id: c.parent_id });
    setOpen(true);
  }

  async function del(id: string) {
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("حذف مركز التكلفة"));
      return;
    }
    const { error } = await supabase.from("cost_centers").delete().eq("id", id);
    if (error) {
      toast.error(`تعذر حذف مركز التكلفة: ${error.message}`);
      return;
    }
    const next = centers.filter((c) => c.id !== id);
    setCenters(next);
    void writeOfflineSnapshot(userId, "accounting-cost-centers", next);
  }

  return (
    <AppShell title={t("costCenters")}>
      <div className="p-4 space-y-4">
        <div className="flex justify-between">
          <h1 className="text-xl font-bold">{t("costCenters")}</h1>
          <Button
            onClick={() => {
              setEditing(null);
              setForm({ code: "", name_ar: "", name_en: "", parent_id: null });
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
                <th>{t("accountNameEn")}</th>
                <th>{t("parent")}</th>
                <th>{t("active")}</th>
                <th>{t("actions")}</th>
              </tr>
            </thead>
            <tbody>
              {centers.map((c) => (
                <tr key={c.id}>
                  <td>{c.code}</td>
                  <td>{c.name_ar}</td>
                  <td>{c.name_en}</td>
                  <td>{centers.find((p) => p.id === c.parent_id)?.name_ar || "—"}</td>
                  <td>{c.is_active ? t("yes") : t("no")}</td>
                  <td className="flex gap-1">
                    <Button size="sm" variant="outline" onClick={() => edit(c)}>
                      {t("edit")}
                    </Button>
                    <Button size="sm" variant="destructive" onClick={() => del(c.id)}>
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
              {editing ? t("edit") : t("add")} {t("costCenter")}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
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
            <Label>{t("parent")}</Label>
            <select
              value={form.parent_id || ""}
              onChange={(e) => setForm({ ...form, parent_id: e.target.value || null })}
              className="border rounded p-2 w-full"
            >
              <option value="">—</option>
              {centers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name_ar}
                </option>
              ))}
            </select>
          </div>
          <DialogFooter>
            <Button onClick={save}>{t("save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

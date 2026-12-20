import { useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { formatSystemDate } from "@/lib/dates";
import { useTranslation } from "@/lib/i18n";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/accounting/projects")({
  head: () => ({
    meta: [
      { title: "المشاريع | نظام المخزون الذكي" },
      { name: "description", content: "المشاريع وإدارة بياناتها في نظام المخزون الذكي." },
      { property: "og:title", content: "المشاريع | نظام المخزون الذكي" },
      { property: "og:description", content: "المشاريع وإدارة بياناتها في نظام المخزون الذكي." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProjectsPage,
});

function ProjectsPage() {
  const { t } = useTranslation();
  const [projects, setProjects] = useState<Tables<"projects">[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    code: "",
    name_ar: "",
    name_en: "",
    start_date: "",
    end_date: "",
  });
  const [editing, setEditing] = useState<Tables<"projects"> | null>(null);

  useEffect(() => {
    supabase
      .from("projects")
      .select("*")
      .order("code")
      .then(({ data }) => setProjects(data ?? []));
  }, []);

  async function save() {
    if (editing) await supabase.from("projects").update(form).eq("id", editing.id);
    else await supabase.from("projects").insert(form);
    setOpen(false);
    supabase
      .from("projects")
      .select("*")
      .order("code")
      .then(({ data }) => setProjects(data ?? []));
  }

  function edit(p: Tables<"projects">) {
    setEditing(p);
    setForm({
      code: p.code,
      name_ar: p.name_ar,
      name_en: p.name_en,
      start_date: p.start_date || "",
      end_date: p.end_date || "",
    });
    setOpen(true);
  }

  async function del(id: string) {
    await supabase.from("projects").delete().eq("id", id);
    setProjects(projects.filter((p) => p.id !== id));
  }

  return (
    <AppShell title={t("projects")}>
      <div className="p-4 space-y-4">
        <div className="flex justify-between">
          <h1 className="text-xl font-bold">{t("projects")}</h1>
          <Button
            onClick={() => {
              setEditing(null);
              setForm({ code: "", name_ar: "", name_en: "", start_date: "", end_date: "" });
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
                <th>{t("startDate")}</th>
                <th>{t("endDate")}</th>
                <th>{t("active")}</th>
                <th>{t("actions")}</th>
              </tr>
            </thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p.id}>
                  <td>{p.code}</td>
                  <td>{p.name_ar}</td>
                  <td>{p.name_en}</td>
                  <td>{formatSystemDate(p.start_date, null, "date")}</td>
                  <td>{formatSystemDate(p.end_date, null, "date")}</td>
                  <td>{p.is_active ? t("yes") : t("no")}</td>
                  <td className="flex gap-1">
                    <Button size="sm" variant="outline" onClick={() => edit(p)}>
                      {t("edit")}
                    </Button>
                    <Button size="sm" variant="destructive" onClick={() => del(p.id)}>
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
              {editing ? t("edit") : t("add")} {t("project")}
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
            <Label>{t("startDate")}</Label>
            <Input
              type="date"
              value={form.start_date}
              onChange={(e) => setForm({ ...form, start_date: e.target.value })}
            />
            <Label>{t("endDate")}</Label>
            <Input
              type="date"
              value={form.end_date}
              onChange={(e) => setForm({ ...form, end_date: e.target.value })}
            />
          </div>
          <DialogFooter>
            <Button onClick={save}>{t("save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

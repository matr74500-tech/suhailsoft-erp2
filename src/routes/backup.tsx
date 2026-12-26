import { useConfirmDialog } from "@/components/ConfirmDialog";
import {
  type BackupData,
  readBackupFile,
  previewRows,
  executeRestore,
  collect,
} from "@/lib/backup";
import { SettingsNav } from "@/components/SettingsNav";
import { type ChangeEvent, useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { CloudUpload, Download, Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTranslation } from "@/lib/i18n";

export const Route = createFileRoute("/backup")({
  head: () => ({
    meta: [
      { title: "النسخ الاحتياطي | نظام المخزون الذكي" },
      { name: "description", content: "نسخ احتياطي لبيانات المخزون إلى السحابة أو إلى جهازك." },
      { property: "og:title", content: "النسخ الاحتياطي | نظام المخزون الذكي" },
      { property: "og:description", content: "حفظ نسخة من الجداول المدعومة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BackupPage,
});

async function fetchAllowedTables(): Promise<Set<string>> {
  const { data, error } = await supabase
    .from("backup_allowed_tables")
    .select("table_name")
    .eq("allowed", true);
  if (error) throw new Error("تعذر تحميل قائمة الجداول المسموح بها");
  return new Set((data ?? []).map((row) => row.table_name));
}
type Row = { id: string; created_at: string; size_bytes: number };

function download(obj: unknown, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj)], { type: "application/json" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
const fname = (d: string) => `suhailsoft-backup-${d.slice(0, 16).replace(/[:T]/g, "-")}.json`;

function BackupPage() {
  const { t } = useTranslation();
  const { confirmAction, confirmDialog } = useConfirmDialog();
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState("");
  const [file, setFile] = useState<BackupData | null>(null);
  const [preview, setPreview] = useState<Array<{ name: string; count: number }> | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreConfirm, setRestoreConfirm] = useState("");
  const [allowedTables, setAllowedTables] = useState<Set<string>>(new Set());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const load = () =>
    supabase
      .from("backups")
      .select("id,created_at,size_bytes")
      .order("created_at", { ascending: false })
      .then(({ data }) => setRows(data ?? []));
  useEffect(() => {
    void load();
    void fetchAllowedTables()
      .then(setAllowedTables)
      .catch((e) => toast.error(e.message));
  }, []);

  async function run(target: "device" | "cloud") {
    setBusy(target);
    try {
      const data = await collect();
      if (target === "device") download(data, fname(data.created_at));
      else {
        const { data: u } = await supabase.auth.getUser();
        const sizeBytes = new Blob([JSON.stringify(data)]).size;
        const names = Object.keys(data.tables);
        if (names.some((name) => !allowedTables.has(name)))
          throw new Error("تعذر حفظ النسخة السحابية كاملة؛ راجع قائمة الجداول المسموح بها");
        if (!u.user?.id) throw new Error("يجب تسجيل الدخول لإنشاء نسخة سحابية");
        const { error } = await supabase.rpc("backup_create_if_allowed", {
          _allowed_tables: names,
          _data: data as unknown as Json,
          _user_id: u.user.id,
          _size_bytes: sizeBytes,
        });
        if (error) throw error;
        void load();
      }
      toast.success("تم إنشاء النسخة الاحتياطية");
    } catch (e) {
      toast.error((e as Error).message);
    }
    setBusy("");
  }
  async function get(r: Row) {
    const { data } = await supabase.from("backups").select("data").eq("id", r.id).single();
    if (data) download(data.data, fname(r.created_at));
  }
  async function del(id: string) {
    if (
      !(await confirmAction({
        title: "حذف هذه النسخة الاحتياطية؟",
        description: "لن يمكن استرجاع النسخة بعد حذفها.",
        confirmLabel: "حذف النسخة",
        variant: "destructive",
      }))
    )
      return;
    await supabase.from("backups").delete().eq("id", id);
    load();
  }

  async function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = ""; // allow selecting the same file again
    if (!f) return;
    const result = await readBackupFile(f);
    if (typeof result === "string") {
      toast.error(result);
      setFile(null);
      setPreview(null);
      return;
    }
    setFile(result);
    setPreview(previewRows(result));
    setRestoreConfirm("");
  }

  async function runRestore() {
    if (!file) return;
    if (restoreConfirm !== "استعادة") {
      toast.error("اكتب «استعادة» في الحقل المخصّص قبل بدء الاستعادة");
      return;
    }
    setRestoring(true);
    try {
      const msg = await executeRestore(file, await fetchAllowedTables());
      if (msg.ok) {
        toast.success(msg.message);
        setFile(null);
        setPreview(null);
      } else {
        toast.error(msg.message);
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setRestoring(false);
    }
  }

  return (
    <AppShell title={t("backup")} roles={["admin"]}>
      <SettingsNav current="/backup" />
      <div className="mb-6 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
        {t("backupWarning")}
      </div>
      {!rows.length && (
        <div className="mb-6 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm font-medium text-warning-foreground">
          تنبيه قبل التشغيل التجاري: لا توجد أي نسخة احتياطية سحابية محفوظة بعد. يُنصح بإنشاء نسخة
          سحابية وتنزيل نسخة على جهازك الآن.
        </div>
      )}
      <div className="grid sm:grid-cols-2 gap-4 mb-6">
        <div className="rounded-xl bg-card shadow-card p-5 space-y-3">
          <div className="font-bold">{t("cloudBackup")}</div>
          <p className="text-sm text-muted-foreground">
            {t("cloudBackupDesc")} {allowedTables.size}.
          </p>
          <Button onClick={() => run("cloud")} disabled={!!busy || !allowedTables.size}>
            {busy === "cloud" ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <CloudUpload className="size-4" />
            )}{" "}
            {t("backupToCloud")}
          </Button>
        </div>
        <div className="rounded-xl bg-card shadow-card p-5 space-y-3">
          <div className="font-bold">{t("downloadToDevice")}</div>
          <p className="text-sm text-muted-foreground">{t("downloadToDeviceDesc")}</p>
          <Button variant="outline" onClick={() => run("device")} disabled={!!busy}>
            {busy === "device" ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Download className="size-4" />
            )}{" "}
            {t("downloadBackup")}
          </Button>
        </div>
      </div>
      <div className="rounded-xl bg-card shadow-card p-5 space-y-4 mb-6">
        <div className="font-bold">{t("restoreFromFile")}</div>
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm font-semibold text-destructive">
          {t("restoreWarning")}
        </div>
        <p className="text-sm text-muted-foreground">{t("restoreDesc")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={handleFile}
          />
          <Button onClick={() => fileInputRef.current?.click()} disabled={!!restoring}>
            {t("selectBackupFile")}
          </Button>
          <span className="text-sm text-muted-foreground">
            {file
              ? file.created_at
                ? `الملف: ${new Date(file.created_at).toLocaleString("ar")}`
                : t("noFileSelected")
              : t("noFileSelected")}
          </span>
        </div>
        {file && preview && (
          <div className="space-y-2">
            <div className="text-sm font-semibold">{t("restorePreviewTitle")}</div>
            <div className="max-h-56 overflow-y-auto text-sm space-y-1">
              {preview.map((p) => (
                <div key={p.name} className="flex justify-between">
                  <span dir="ltr">{p.name}</span>
                  <span>
                    {p.count} {t("recordLabel")}
                    {p.count === 1 ? "" : t("recordsLabel")}
                  </span>
                </div>
              ))}
            </div>
            <div className="text-sm text-muted-foreground">
              {t("totalLabel")} {preview.reduce((a, p) => a + p.count, 0)} {t("recordLabel")}
            </div>
          </div>
        )}
        {file && (
          <div className="space-y-2">
            <Label htmlFor="restore-confirm" className="text-sm font-medium text-destructive">
              {t("writeRestoreToConfirm")}
            </Label>
            <Input
              id="restore-confirm"
              value={restoreConfirm}
              onChange={(e) => setRestoreConfirm(e.target.value)}
              placeholder={t("restoreConfirmPlaceholder")}
              autoComplete="off"
            />
          </div>
        )}
        <Button
          onClick={runRestore}
          disabled={!file || !!restoring || restoreConfirm !== "استعادة"}
        >
          {restoring ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}{" "}
          {t("startRestore")}
        </Button>
      </div>
      <div className="rounded-xl bg-card shadow-card divide-y">
        <div className="p-4 font-bold">{t("cloudBackups")}</div>
        {rows.map((r) => (
          <div key={r.id} className="flex items-center gap-3 p-3 text-sm">
            <span className="flex-1" dir="ltr">
              {new Date(r.created_at).toLocaleString("ar")}
            </span>
            <span className="text-muted-foreground">{(r.size_bytes / 1024).toFixed(0)} KB</span>
            <Button size="icon" variant="ghost" aria-label="تنزيل" onClick={() => get(r)}>
              <Download className="size-4" />
            </Button>
            <Button size="icon" variant="ghost" aria-label="حذف" onClick={() => del(r.id)}>
              <Trash2 className="size-4 text-destructive" />
            </Button>
          </div>
        ))}
        {!rows.length && (
          <div className="p-6 text-center text-muted-foreground">{t("noBackups")}</div>
        )}
      </div>
      {confirmDialog}
    </AppShell>
  );
}

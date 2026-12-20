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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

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
    .from("backup_allowed_tables" as never)
    .select("table_name")
    .eq("allowed", true);
  if (error) throw new Error("تعذر تحميل قائمة الجداول المسموح بها");
  return new Set((data ?? []).map((row) => String((row as Record<string, unknown>)["table_name"])));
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
        const { error } = await supabase.rpc(
          "backup_create_if_allowed" as never,
          {
            _allowed_tables: names,
            _data: data as never,
            _user_id: u.user?.id ?? null,
            _size_bytes: sizeBytes,
          } as never,
        );
        if (error) throw error;
        load();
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
    if (!confirm("حذف هذه النسخة؟")) return;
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
    <AppShell title="النسخ الاحتياطي" roles={["admin"]}>
      <SettingsNav current="/backup" />
      <div className="mb-6 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
        النسخة تشمل جداول محددة فقط؛ لا تشمل القيود والحسابات المحاسبية أو مرتجعات البيع أو حسابات
        الدخول أو ملفات الصور. لا تعتمد عليها وحدها لاستعادة النظام بالكامل.
      </div>
      <div className="grid sm:grid-cols-2 gap-4 mb-6">
        <div className="rounded-xl bg-card shadow-card p-5 space-y-3">
          <div className="font-bold">حفظ في السحابة (المنصة)</div>
          <p className="text-sm text-muted-foreground">
            نسخة محفوظة على الخادم يمكن تنزيلها من أي جهاز. عدد الجداول المسموحة:{" "}
            {allowedTables.size}.
          </p>
          <Button onClick={() => run("cloud")} disabled={!!busy || !allowedTables.size}>
            {busy === "cloud" ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <CloudUpload className="size-4" />
            )}{" "}
            نسخ إلى السحابة
          </Button>
        </div>
        <div className="rounded-xl bg-card shadow-card p-5 space-y-3">
          <div className="font-bold">تنزيل إلى الجهاز</div>
          <p className="text-sm text-muted-foreground">
            ملف يُحفظ على جوالك أو حاسوبك، ويمكنك رفعه إلى Google Drive أو أي موقع.
          </p>
          <Button variant="outline" onClick={() => run("device")} disabled={!!busy}>
            {busy === "device" ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Download className="size-4" />
            )}{" "}
            تنزيل نسخة
          </Button>
        </div>
      </div>
      <div className="rounded-xl bg-card shadow-card p-5 space-y-4 mb-6">
        <div className="font-bold">استعادة من ملف (استيراد)</div>
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm font-semibold text-destructive">
          الاستعادة تضيف السجلات غير الموجودة فقط وقد تتوقف بعد استعادة جزء من البيانات.
        </div>
        <p className="text-sm text-muted-foreground">
          رفع ملف نسخ احتياطي (JSON) لاستعادة بيانات الجداول من هذا الجهاز.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={handleFile}
          />
          <Button onClick={() => fileInputRef.current?.click()} disabled={!!restoring}>
            اختيار ملف النسخ الاحتياطي
          </Button>
          <span className="text-sm text-muted-foreground">
            {file
              ? file.created_at
                ? `الملف: ${new Date(file.created_at).toLocaleString("ar")}`
                : "لم يتم اختيار ملف"
              : "لم يتم اختيار ملف"}
          </span>
        </div>
        {file && preview && (
          <div className="space-y-2">
            <div className="text-sm font-semibold">معاينة الاستعادة (عدد السجلات لكل جدول):</div>
            <div className="max-h-56 overflow-y-auto text-sm space-y-1">
              {preview.map((p) => (
                <div key={p.name} className="flex justify-between">
                  <span dir="ltr">{p.name}</span>
                  <span>
                    {p.count} سجل{p.count === 1 ? "" : "ات"}
                  </span>
                </div>
              ))}
            </div>
            <div className="text-sm text-muted-foreground">
              المجموع: {preview.reduce((a, p) => a + p.count, 0)} سجل
            </div>
          </div>
        )}
        {file && (
          <div className="space-y-2">
            <Label htmlFor="restore-confirm" className="text-sm font-medium text-destructive">
              اكتب «استعادة» لتأكيد استعادة البيانات
            </Label>
            <Input
              id="restore-confirm"
              value={restoreConfirm}
              onChange={(e) => setRestoreConfirm(e.target.value)}
              placeholder="استعادة"
              autoComplete="off"
            />
          </div>
        )}
        <Button
          onClick={runRestore}
          disabled={!file || !!restoring || restoreConfirm !== "استعادة"}
        >
          {restoring ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}{" "}
          ابدأ الاستعادة
        </Button>
      </div>
      <div className="rounded-xl bg-card shadow-card divide-y">
        <div className="p-4 font-bold">النسخ المحفوظة في السحابة</div>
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
          <div className="p-6 text-center text-muted-foreground">لا توجد نسخ بعد</div>
        )}
      </div>
    </AppShell>
  );
}

import { SettingsNav } from "@/components/SettingsNav";
import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Save, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/lib/use-auth";
import { errorMessage } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";

import { uniqueChannelName } from "@/lib/realtime";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  offlineActionMessage,
  readOfflineSnapshot,
  useOnlineReload,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";
export const Route = createFileRoute("/share_settings")({
  head: () => ({
    meta: [
      { title: "إعدادات المشاركة | نظام المخزون الذكي" },
      {
        name: "description",
        content: "تخصيص مشاركة المستندات (الفواتير، الإيصالات، التقارير) تلقائياً أو يدوياً.",
      },

      { property: "og:title", content: "إعدادات المشاركة | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "تخصيص مشاركة المستندات (الفواتير، الإيصالات، التقارير) تلقائياً أو يدوياً.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ShareSettingsPage,
});

type ShareSetting = Tables<"share_settings">;

const DOCUMENT_TYPES: { value: string; label: string }[] = [
  { value: "invoice", label: "فاتورة مبيعات" },
  { value: "receipt", label: "إيصال استلام" },
  { value: "voucher", label: "سند نقدي" },
  { value: "quote", label: "عرض سعر" },
  { value: "report", label: "تقرير" },
];

const SHARE_METHODS: { value: string; label: string }[] = [
  { value: "whatsapp", label: "واتساب" },
  { value: "sms", label: "رسالة نصية" },
  { value: "email", label: "بريد إلكتروني" },
  { value: "print", label: "طباعة" },
];

function ShareSettingsPage() {
  const { canPage, canAction, session } = useAuth();
  const userId = session?.user.id ?? null;
  const canManage = canPage("settings") && canAction("settings.manage");
  const [settings, setSettings] = useState<ShareSetting[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const loadData = useCallback(async () => {
    const cacheKey = "share-settings";
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<ShareSetting[]>(userId, cacheKey);
      if (!cached) return false;
      setSettings(cached);
      setLoadError("");
      return true;
    };
    if (isBrowserOffline()) {
      const found = await loadCached();
      if (!found) setLoadError("لا يوجد اتصال بالإنترنت ولا توجد نسخة محفوظة لإعدادات المشاركة.");
      setLoading(false);
      return;
    }
    try {
      const { data, error } = await supabase
        .from("share_settings")
        .select("*")
        .in(
          "document_type",
          DOCUMENT_TYPES.map(({ value }) => value),
        )
        .order("document_type");
      if (error) {
        if (isOfflineNetworkError(error) && (await loadCached())) {
          setLoading(false);
          return;
        }
        setLoadError(error.message);
        setLoading(false);
        return;
      }
      const next = data ?? [];
      setLoadError("");
      setSettings(next);
      void writeOfflineSnapshot(userId, cacheKey, next);
    } catch (cause) {
      if (isOfflineNetworkError(cause) && (await loadCached())) {
        setLoading(false);
        return;
      }
      setLoadError("تعذر تحميل إعدادات المشاركة.");
    }
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    void loadData();
    const channel = supabase
      .channel(uniqueChannelName("share-settings"))
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "share_settings" },
        () => void loadData(),
      )
      .subscribe();
    return () => void supabase.removeChannel(channel);
  }, [loadData]);

  useOnlineReload(() => {
    void loadData();
  });

  return (
    <AppShell title="إعدادات المشاركة" roles={["storekeeper"]}>
      <SettingsNav current="/share_settings" />
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-bold">مشاركة المستندات</h2>
          <p className="text-sm text-muted-foreground">
            راجع خيارات كل مستند واحفظ تعديلات البطاقة مرة واحدة. قوالب إشعارات العملاء لها صفحات
            منفصلة في مركز الإعدادات.
          </p>
        </div>
        {loading ? (
          <p role="status" className="flex items-center gap-2">
            <Loader2 className="size-4 animate-spin" /> جارٍ التحميل…
          </p>
        ) : loadError ? (
          <div className="space-y-2">
            <p role="alert">تعذر تحميل إعدادات المشاركة: {loadError}</p>
            <Button variant="outline" onClick={() => void loadData()}>
              إعادة المحاولة
            </Button>
          </div>
        ) : settings.length ? (
          <div className="grid gap-3 lg:grid-cols-2">
            {settings.map((setting) => (
              <ShareSettingsForm
                key={setting.document_type}
                setting={setting}
                canManage={canManage}
                refresh={loadData}
              />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">لا توجد إعدادات مشاركة متاحة لهذا الحساب.</p>
        )}
      </div>
    </AppShell>
  );
}

function ShareSettingsForm({
  setting,
  canManage,
  refresh,
}: {
  setting: ShareSetting;
  canManage: boolean;
  refresh: () => Promise<void>;
}) {
  const id = useId();
  const [draft, setDraft] = useState<
    Partial<
      Pick<
        ShareSetting,
        "auto_share" | "require_confirmation" | "default_message" | "share_methods"
      >
    >
  >({});
  const [busy, setBusy] = useState(false);
  const value = { ...setting, ...draft };
  const methods = Array.isArray(value.share_methods)
    ? value.share_methods.filter((item) => typeof item === "string")
    : [];

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || busy) return;
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("حفظ إعدادات المشاركة"));
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.rpc("save_share_settings", {
        _document_type: setting.document_type,
        _auto_share: value.auto_share,
        _share_methods: methods,
        _default_message: value.default_message ?? "",
        _require_confirmation: value.require_confirmation,
      });
      if (error) throw error;
      await refresh();
      setDraft({});
      toast.success("تم حفظ إعدادات مشاركة المستند");
    } catch (error) {
      toast.error(`تعذر الحفظ: ${errorMessage(error)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-3 rounded-xl border bg-card p-4 shadow-card">
      <h3 className="font-bold">
        {DOCUMENT_TYPES.find(({ value }) => value === setting.document_type)?.label}
      </h3>
      <div className="flex flex-wrap gap-3">
        <label className="flex min-h-8 items-center gap-2 text-sm">
          <Checkbox
            checked={value.auto_share}
            disabled={!canManage || busy}
            onCheckedChange={(checked) =>
              setDraft((prev) => ({ ...prev, auto_share: checked === true }))
            }
          />
          مشاركة تلقائية
        </label>
        <label className="flex min-h-8 items-center gap-2 text-sm">
          <Checkbox
            checked={value.require_confirmation}
            disabled={!canManage || busy}
            onCheckedChange={(checked) =>
              setDraft((prev) => ({ ...prev, require_confirmation: checked === true }))
            }
          />
          تأكيد قبل الإرسال
        </label>
      </div>
      <fieldset className="flex flex-wrap gap-3" disabled={!canManage || busy}>
        <legend className="mb-1 text-sm font-medium">طرق المشاركة</legend>
        {SHARE_METHODS.map(({ value: method, label }) => (
          <label key={method} className="flex min-h-8 items-center gap-2 text-sm">
            <Checkbox
              checked={methods.includes(method)}
              disabled={!canManage || busy}
              onCheckedChange={(checked) =>
                setDraft((prev) => ({
                  ...prev,
                  share_methods:
                    checked === true
                      ? [...new Set([...methods, method])]
                      : methods.filter((item) => item !== method),
                }))
              }
            />
            {label}
          </label>
        ))}
      </fieldset>
      <div className="space-y-1">
        <Label htmlFor={id}>رسالة افتراضية</Label>
        <Input
          id={id}
          value={value.default_message ?? ""}
          disabled={!canManage || busy}
          onChange={(event) =>
            setDraft((prev) => ({ ...prev, default_message: event.target.value }))
          }
        />
      </div>
      <Button type="submit" size="sm" disabled={!canManage || busy || !Object.keys(draft).length}>
        <Save aria-hidden="true" /> {busy ? "جارٍ الحفظ…" : "حفظ"}
      </Button>
    </form>
  );
}

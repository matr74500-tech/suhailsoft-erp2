import { SettingsNav } from "@/components/SettingsNav";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Save, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/lib/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { formatSystemDate, setSystemTimezone, type SystemTimezone } from "@/lib/dates";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
export const Route = createFileRoute("/system_timezone")({
  head: () => ({
    meta: [
      { title: "التوقيت الزمني للنظام | نظام المخزون الذكي" },
      {
        name: "description",
        content: "تحديد التوقيت الزمني والنظام (24/12 ساعة) وتنسيق التاريخ والوقت للنظام.",
      },

      { property: "og:title", content: "التوقيت الزمني للنظام | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "تحديد التوقيت الزمني والنظام (24/12 ساعة) وتنسيق التاريخ والوقت للنظام.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SystemTimezonePage,
});

type TimezoneDraft = Pick<
  SystemTimezone,
  "timezone" | "auto_detect" | "use_24h_format" | "date_format"
>;
const defaults: TimezoneDraft = {
  timezone: "Asia/Aden",
  auto_detect: true,
  use_24h_format: true,
  date_format: "DD/MM/YYYY",
};
const rowDefaults = { ...defaults, id: 1, time_format: "HH:mm", created_at: "", updated_at: "" };

const TIMEZONES: { value: string; label: string }[] = [
  { value: "Asia/Aden", label: "عدن (توقيت اليمن UTC+3)" },
  { value: "Asia/Riyadh", label: "الرياض (UTC+3)" },
  { value: "UTC", label: "UTC (التوقيت العالمي)" },
  { value: "Asia/Dubai", label: "دبي (UTC+4)" },
  { value: "Europe/London", label: "لندن (UTC+0/1)" },
];

const DATE_FORMATS: { value: string; label: string }[] = [
  { value: "DD/MM/YYYY", label: "يوم/شهر/سنة" },
  { value: "MM/DD/YYYY", label: "شهر/يوم/سنة" },
  { value: "YYYY-MM-DD", label: "سنة-شهر-يوم" },
];

const TIME_FORMATS: { value: string; label: string }[] = [
  { value: "HH:mm", label: "24 ساعة" },
  { value: "hh:mm A", label: "12 ساعة" },
];

function SystemTimezonePage() {
  const { canPage, canAction, session } = useAuth();
  const userId = session?.user.id ?? null;
  const canManage = canPage("settings") && canAction("settings.manage");
  const [saved, setSaved] = useState<SystemTimezone | null>(null);
  const [draft, setDraft] = useState<Partial<TimezoneDraft>>({});
  const [loadError, setLoadError] = useState("");
  const merged = { ...rowDefaults, ...saved, ...draft };
  const setting = { ...merged, time_format: merged.use_24h_format ? "HH:mm" : "hh:mm A" };
  function edit(field: Partial<TimezoneDraft>) {
    setDraft((current) => ({ ...current, ...field }));
  }
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    const cacheKey = "system-timezone";
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<SystemTimezone>(userId, cacheKey);
      if (!cached) return false;
      setSaved(cached);
      setLoadError("");
      return true;
    };
    if (isBrowserOffline()) {
      const found = await loadCached();
      if (!found) setLoadError("لا يوجد اتصال بالإنترنت ولا توجد نسخة محفوظة لإعدادات التوقيت.");
      setLoading(false);
      return;
    }
    try {
      const { data, error } = await supabase
        .from("system_timezone")
        .select("*")
        .eq("id", 1)
        .maybeSingle();
      if (error) {
        if (isOfflineNetworkError(error) && (await loadCached())) {
          setLoading(false);
          return;
        }
        setLoadError(error.message);
      } else {
        setLoadError("");
        setSaved(data);
        if (data) void writeOfflineSnapshot(userId, cacheKey, data);
      }
    } catch (cause) {
      if (isOfflineNetworkError(cause) && (await loadCached())) {
        setLoading(false);
        return;
      }
      setLoadError("تعذر تحميل إعدادات التوقيت.");
    }
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    void loadData();
    const channel = supabase
      .channel(uniqueChannelName("system-timezone"))
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "system_timezone" },
        () => void loadData(),
      )
      .subscribe();
    return () => void supabase.removeChannel(channel);
  }, [loadData]);

  useOnlineReload(() => {
    void loadData();
  });

  async function saveSetting() {
    if (busy) return;
    if (!canManage || loadError) {
      toast.error("ليس لديك صلاحية إدارة الإعدادات");
      return;
    }
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("حفظ إعدادات التوقيت"));
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.rpc("save_system_timezone", {
        _timezone: setting.timezone,
        _auto_detect: setting.auto_detect,
        _use_24h_format: setting.use_24h_format,
        _date_format: setting.date_format,
        _time_format: setting.time_format,
      });
      if (error) throw error;
      const next = { ...setting, updated_at: new Date().toISOString() };
      setSaved(next);
      setSystemTimezone(next);
      setDraft({});
      toast.success("تم حفظ إعدادات التوقيت الزمني");
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : typeof error === "string"
            ? error
            : error && typeof error === "object" && "message" in error
              ? String((error as { message: unknown }).message)
              : String(error);
      toast.error(`تعذر الحفظ: ${msg}`);
    } finally {
      setBusy(false);
    }
  }

  if (loading || loadError) {
    return (
      <AppShell title="التوقيت الزمني للنظام" roles={["storekeeper"]}>
        <SettingsNav current="/system_timezone" />
        {loading ? (
          <p role="status" className="p-4">
            جارٍ تحميل إعدادات التوقيت…
          </p>
        ) : (
          <div className="space-y-2">
            <p role="alert">تعذر تحميل إعدادات التوقيت: {loadError}</p>
            <Button variant="outline" onClick={() => void loadData()}>
              إعادة المحاولة
            </Button>
          </div>
        )}
      </AppShell>
    );
  }

  return (
    <AppShell title="التوقيت الزمني للنظام" roles={["storekeeper"]}>
      <SettingsNav current="/system_timezone" />
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-lg">التوقيت الزمني للنظام</h2>
            <p className="text-sm text-muted-foreground">
              تحديد التوقيت الزمني ونظام الساعات (24/12) وتنسيق التاريخ والوقت المستخدم في النظام.
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void saveSetting();
          }}
          className="rounded-xl bg-card p-6 shadow-card space-y-4 max-w-xl"
        >
          <div className="space-y-2">
            <Label htmlFor="system-timezone">التوقيت الزمني</Label>
            <Select
              value={setting.timezone}
              disabled={busy || !canManage || setting.auto_detect}
              onValueChange={(timezone) => edit({ timezone })}
            >
              <SelectTrigger id="system-timezone">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {!TIMEZONES.some(({ value }) => value === setting.timezone) && (
                  <SelectItem value={setting.timezone}>{setting.timezone}</SelectItem>
                )}
                {TIMEZONES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <Checkbox
              id="timezone-auto"
              checked={setting.auto_detect}
              disabled={busy || !canManage}
              onCheckedChange={(value) => edit({ auto_detect: value === true })}
            />
            <Label htmlFor="timezone-auto">استخدام المنطقة الزمنية للجهاز</Label>
          </div>

          <div className="flex items-center gap-2">
            <Checkbox
              id="timezone-24h"
              checked={setting.use_24h_format}
              disabled={busy || !canManage}
              onCheckedChange={(value) => edit({ use_24h_format: value === true })}
            />
            <Label htmlFor="timezone-24h">استخدام نظام 24 ساعة</Label>
          </div>

          <div className="space-y-2">
            <Label htmlFor="system-date-format">تنسيق التاريخ</Label>
            <Select
              value={setting.date_format}
              disabled={busy || !canManage}
              onValueChange={(date_format) => edit({ date_format })}
            >
              <SelectTrigger id="system-date-format">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DATE_FORMATS.map((f) => (
                  <SelectItem key={f.value} value={f.value}>
                    {f.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="system-time-format">تنسيق الوقت</Label>
            <Select
              value={setting.time_format}
              disabled={busy || !canManage}
              onValueChange={(value) => edit({ use_24h_format: value === "HH:mm" })}
            >
              <SelectTrigger id="system-time-format">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TIME_FORMATS.map((f) => (
                  <SelectItem key={f.value} value={f.value}>
                    {f.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="rounded-lg border bg-muted/30 p-3 text-sm">
            <span className="text-muted-foreground">معاينة التاريخ والوقت: </span>
            <strong dir="ltr">{formatSystemDate(new Date(), setting)}</strong>
          </div>
          {!canManage && (
            <p className="text-sm text-muted-foreground">
              يمكنك عرض التوقيت. التعديل يحتاج إلى صلاحية إدارة الإعدادات.
            </p>
          )}
          <div className="pt-4 flex justify-end">
            <Button
              type="submit"
              disabled={busy || !canManage || (!Object.keys(draft).length && saved !== null)}
            >
              {busy ? (
                <Loader2 className="size-4 animate-spin mr-2" />
              ) : (
                <Save className="size-4 mr-2" />
              )}
              حفظ الإعدادات
            </Button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}

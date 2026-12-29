import { SettingsNav } from "@/components/SettingsNav";
import { useCallback, useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Save, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/lib/use-auth";
import { errorMessage } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";

import { scannerPages, isScannerPage } from "@/hooks/use-scanner-settings";
import { uniqueChannelName } from "@/lib/realtime";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  offlineActionMessage,
  readOfflineSnapshot,
  useOnlineReload,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";
export const Route = createFileRoute("/scanner_settings")({
  head: () => ({
    meta: [
      { title: "إعدادات ماسح الباركود | نظام المخزون الذكي" },
      {
        name: "description",
        content: "تكوين سلوك ماسح الباركود لكل صفحة (المنتج، الإضافة للسلة، البحث، فتح صفحة، إلخ).",
      },

      { property: "og:title", content: "إعدادات ماسح الباركود | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "تكوين سلوك ماسح الباركود لكل صفحة (المنتج، الإضافة للسلة، البحث، فتح صفحة، إلخ).",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ScannerSettingsPage,
});

type ScannerSetting = Tables<"scanner_settings">;

const SCANNER_ACTIONS: { value: string; label: string }[] = [
  { value: "find_product", label: "البحث عن منتج" },
  { value: "add_to_cart", label: "إضافة إلى سلة المشتريات" },
  { value: "search_invoice", label: "البحث في فاتورة" },
  { value: "add_expense", label: "إضافة مصروف" },
  { value: "add_stock_adjustment", label: "إضافة تعديل مخزون" },
  { value: "open_page", label: "فتح صفحة" },
  { value: "none", label: "تعطيل المسح" },
];

function ScannerSettingsPage() {
  const { canAction, session } = useAuth();
  const userId = session?.user.id ?? null;
  const [settings, setSettings] = useState<ScannerSetting[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const saving = useRef(false);
  const [drafts, setDrafts] = useState<Record<string, ScannerSetting>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const canEdit = canAction("settings.manage");

  const loadData = useCallback(async () => {
    const cacheKey = "scanner-settings";
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<ScannerSetting[]>(userId, cacheKey);
      if (!cached) return false;
      setSettings(cached);
      setLoadError(null);
      return true;
    };
    if (isBrowserOffline()) {
      const found = await loadCached();
      if (!found) setLoadError("لا يوجد اتصال بالإنترنت ولا توجد نسخة محفوظة لإعدادات الماسح.");
      setLoading(false);
      return;
    }
    try {
      const { data, error } = await supabase
        .from("scanner_settings")
        .select("*")
        .order("page_path");
      if (error) {
        if (isOfflineNetworkError(error) && (await loadCached())) {
          setLoading(false);
          return;
        }
        setLoadError(error.message);
      } else {
        const next = data ?? [];
        setSettings(next);
        setLoadError(null);
        void writeOfflineSnapshot(userId, cacheKey, next);
      }
    } catch (cause) {
      if (isOfflineNetworkError(cause) && (await loadCached())) {
        setLoading(false);
        return;
      }
      setLoadError("تعذر تحميل إعدادات الماسح.");
    }
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    void loadData();
    const channel = supabase
      .channel(uniqueChannelName("scanner-settings"))
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "scanner_settings" },
        () => void loadData(),
      )
      .subscribe();
    return () => void supabase.removeChannel(channel);
  }, [loadData]);

  useOnlineReload(() => {
    void loadData();
  });

  async function saveSetting(s: ScannerSetting) {
    if (!canAction("settings.manage")) {
      toast.error("ليس لديك صلاحية إدارة الإعدادات");
      return;
    }
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("حفظ إعدادات الماسح"));
      return;
    }
    if (saving.current) return;
    if (s.scanner_action === "open_page" && (!s.target_page || !isScannerPage(s.target_page))) {
      toast.error("اختر صفحة داخل النظام لفتحها بعد المسح");
      return;
    }
    saving.current = true;
    setBusy(s.page_path);
    try {
      const { error } = await supabase.rpc("save_scanner_settings", {
        _page_path: s.page_path,
        _scanner_action: s.scanner_action,
        _target_page: s.scanner_action === "open_page" ? (s.target_page ?? "") : "",
        _auto_execute: s.auto_execute,
        _beep_on_scan: s.beep_on_scan,
        _vibrate_on_scan: s.vibrate_on_scan,
      });
      if (error) throw error;
      toast.success(`تم حفظ إعدادات الماسح لصفحة ${s.page_path}`);
      await loadData();
      setDrafts((current) => {
        const next = { ...current };
        delete next[s.page_path];
        return next;
      });
    } catch (error) {
      toast.error(`تعذر الحفظ: ${errorMessage(error)}`);
    } finally {
      saving.current = false;
      setBusy(null);
    }
  }

  return (
    <AppShell title="إعدادات ماسح الباركود" roles={["storekeeper"]}>
      <SettingsNav current="/scanner_settings" />
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-lg">إعدادات ماسح الباركود</h2>
            <p className="text-sm text-muted-foreground">
              حدد إجراء الماسح الافتراضي لكل صفحة، وما إذا كان يُنفَّذ تلقائياً بعد المسح، مع تفعيل
              التنبيه الصوتي والاهتزاز.
            </p>
          </div>
        </div>

        {loading && (
          <div className="flex justify-center py-10">
            <Loader2 className="size-6 animate-spin" aria-label="جارٍ تحميل الإعدادات" />
          </div>
        )}
        {loadError && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/30 p-3 text-sm"
          >
            <p>تعذر تحميل إعدادات الماسح: {loadError}</p>
            <Button variant="outline" size="sm" onClick={() => void loadData()}>
              إعادة المحاولة
            </Button>
          </div>
        )}
        {!loading && !loadError && settings.length === 0 && (
          <p className="rounded-lg border p-4">لا توجد إعدادات ماسح مسجلة.</p>
        )}
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {settings.map((setting) => {
            const path = setting.page_path;
            const draft = drafts[path] ?? setting;
            const activePage = path !== "/expenses";
            const supported =
              path === "/sales" || path === "/purchases"
                ? ["add_to_cart", "find_product", "open_page", "none"]
                : ["find_product", "open_page", "none"];
            const change = (patch: Partial<ScannerSetting>) =>
              setDrafts((current) => ({
                ...current,
                [path]: { ...(current[path] ?? setting), ...patch },
              }));
            return (
              <section key={path} className="space-y-4 rounded-xl border bg-card p-4 shadow-card">
                <header>
                  <h3 className="font-bold">{isScannerPage(path) ? scannerPages[path] : path}</h3>
                  <p dir="ltr" className="w-fit text-xs text-muted-foreground">
                    {path}
                  </p>
                </header>
                {!activePage && (
                  <p className="text-xs text-muted-foreground">
                    لا تتضمن هذه الشاشة أداة مسح مباشرة حاليًا؛ تُحفظ إعداداتها للاستخدام عند تفعيلها.
                  </p>
                )}
                <div className="space-y-1">
                  <Label htmlFor={`scanner-action-${setting.id}`}>إجراء الماسح</Label>
                  <Select
                    value={draft.scanner_action}
                    onValueChange={(value) => change({ scanner_action: value })}
                    disabled={!canEdit || busy === path}
                  >
                    <SelectTrigger id={`scanner-action-${setting.id}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SCANNER_ACTIONS.filter(
                        (action) =>
                          supported.includes(action.value) || action.value === draft.scanner_action,
                      ).map((action) => (
                        <SelectItem key={action.value} value={action.value}>
                          {action.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {draft.scanner_action === "open_page" && (
                  <div className="space-y-1">
                    <Label htmlFor={`scanner-target-${setting.id}`}>الصفحة المستهدفة</Label>
                    <Select
                      value={
                        draft.target_page && isScannerPage(draft.target_page)
                          ? draft.target_page
                          : ""
                      }
                      onValueChange={(target_page) => change({ target_page })}
                      disabled={!canEdit || busy === path}
                    >
                      <SelectTrigger id={`scanner-target-${setting.id}`}>
                        <SelectValue placeholder="اختر صفحة" />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(scannerPages).map(([value, label]) => (
                          <SelectItem key={value} value={value}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <div className="flex flex-wrap gap-3 text-sm">
                  {(
                    [
                      ["auto_execute", "تنفيذ تلقائي"],
                      ["beep_on_scan", "تنبيه صوتي"],
                      ["vibrate_on_scan", "اهتزاز"],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-center gap-1.5">
                      <Checkbox
                        checked={Boolean(draft[key])}
                        disabled={!canEdit || busy === path}
                        onCheckedChange={(value) => change({ [key]: value === true })}
                      />
                      {label}
                    </label>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    onClick={() => void saveSetting(draft)}
                    disabled={!!busy || !canEdit}
                  >
                    <Save className="size-4" /> {busy === path ? "جارٍ الحفظ…" : "حفظ"}
                  </Button>
                  {drafts[path] && (
                    <span role="status" className="text-xs text-muted-foreground">
                      تغييرات غير محفوظة
                    </span>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}

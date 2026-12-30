import { SettingsNav } from "@/components/SettingsNav";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Check, Loader2, Save, Sparkles, Type, Users } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/lib/use-auth";
import { cn, errorMessage } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import {
  mergeFeatureFlagsRaw,
  parseFeatureFlags,
  parseThemeTypographyFlags,
  parseVisibleColumns,
} from "@/lib/uiTheme";
import {
  DEFAULT_CUSTOM_FONT_COLOR,
  FONT_COLOR_PRESETS,
  UI_FONT_PRESETS,
  UI_FONT_SIZE_PRESETS,
  normalizeFontColorKey,
  normalizeFontSizeKey,
  normalizeHexColor,
  normalizeUiFontKey,
  resolveCustomFontInk,
  resolveFontColorPreset,
  resolveUiFontStacks,
  toDbFontSize,
  type FontColorKey,
  type UiFontSizeKey,
} from "@/lib/typography";
import {
  APPEARANCE_MODELS,
  applyAppearanceModel,
  detectMatchingAppearanceModel,
  loadUiPreferences,
  normalizeThemeColor,
  normalizeThemeMode,
  resolveIsDark,
  saveAndApplyUiPreferences,
  systemPrefersDark,
  type ThemeColor,
  type UiPreferences,
} from "@/lib/appearance-prefs";

import { uniqueChannelName } from "@/lib/realtime";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  offlineActionMessage,
  readOfflineSnapshot,
  useOnlineReload,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";
export const Route = createFileRoute("/ui_theme")({
  head: () => ({
    meta: [
      { title: "التخصيص والشكل | نظام المخزون الذكي" },
      {
        name: "description",
        content: "تخصيص سمة الواجهة، الألوان، الخطوط، أحجام وألوان الخط، وأفضل النماذج الجاهزة.",
      },

      { property: "og:title", content: "التخصيص والشكل | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "تخصيص سمة الواجهة، الألوان، الخطوط، أحجام وألوان الخط، وأفضل النماذج الجاهزة.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: UiThemePage,
});

type UiThemeSetting = Tables<"ui_theme_settings">;
type ProfileRow = { id: string; username: string; full_name: string | null };

const THEME_MODES: { value: string; label: string }[] = [
  { value: "light", label: "فاتح" },
  { value: "dark", label: "داكن" },
  { value: "system", label: "نظام الجهاز" },
];

const THEME_COLOR_SWATCHES: { id: ThemeColor; label: string; swatch: string }[] = [
  { id: "blue", label: "أزرق ملكي", swatch: "#0057a8" },
  { id: "emerald", label: "أخضر زمردي", swatch: "#087f5b" },
  { id: "violet", label: "بنفسجي إداري", swatch: "#6845b8" },
  { id: "teal", label: "تركواز فاخر", swatch: "#087e8b" },
];

const LANGUAGES: { value: string; label: string }[] = [
  { value: "ar", label: "العربية" },
  { value: "en", label: "الإنجليزية" },
];

const NOTIFICATION_IMPORTANCE: { value: string; label: string }[] = [
  { value: "low", label: "منخفضة" },
  { value: "normal", label: "عادية" },
  { value: "high", label: "عالية" },
  { value: "critical", label: "حرجة" },
];

const START_SCREENS: { value: string; label: string }[] = [
  { value: "/", label: "الرئيسية" },
  { value: "/inventory", label: "الأصناف والمخزون" },
  { value: "/sales", label: "المبيعات" },
  { value: "/cash", label: "الصندوق" },
  { value: "/reports", label: "التقارير" },
];

const VISIBLE_COLUMN_KEYS: { key: string; label: string }[] = [
  { key: "inventory_barcode", label: "عمود الباركود (المخزون)" },
  { key: "inventory_cost", label: "عمود التكلفة (المخزون)" },
  { key: "sales_notes", label: "عمود الملاحظات (المبيعات)" },
];

function createFallbackSetting(uid: string | null): UiThemeSetting {
  const local = loadUiPreferences();
  const swatch = THEME_COLOR_SWATCHES.find((t) => t.id === local.themeColor)?.swatch ?? "#0057a8";
  return {
    id: uid ?? "local",
    user_id: uid,
    theme_mode: local.themeMode,
    primary_color: swatch,
    secondary_color: "#64748b",
    accent_color: swatch,
    font_family: local.fontFamily,
    font_size: toDbFontSize(local.fontSize),
    language: "ar",
    rtl_layout: true,
    compact_mode: local.density === "compact",
    show_avatars: true,
    show_animations: true,
    notification_enabled: true,
    notification_importance: "normal",
    notification_sound: true,
    notification_vibrate: false,
    start_screen_path: "/",
    visible_columns: {},
    max_discount_percent: 100,
    feature_flags: {
      ui_font_size_scale: local.fontSize,
      ui_font_color: local.fontColor,
      ui_custom_font_color: local.customFontColor,
      ui_theme_color: local.themeColor,
      ui_preset_id: local.presetId,
    },
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  } as UiThemeSetting;
}

function UiThemePage() {
  const { canAction, roles, session } = useAuth();
  const userId = session?.user.id ?? null;
  const isAdmin = roles.includes("admin");
  const [setting, setSetting] = useState<UiThemeSetting | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [copyBusy, setCopyBusy] = useState(false);
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [copyToUserId, setCopyToUserId] = useState("");
  const [localPrefs, setLocalPrefs] = useState<UiPreferences>(loadUiPreferences);

  const loadData = useCallback(async () => {
    const cacheKey = "ui-theme-settings";
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<UiThemeSetting>(userId, cacheKey);
      if (cached) setSetting(cached);
      else setSetting((prev) => prev ?? createFallbackSetting(userId));
    };
    if (!userId) {
      setSetting(createFallbackSetting(null));
      setLoading(false);
      return;
    }
    if (isBrowserOffline()) {
      await loadCached();
      setLoading(false);
      return;
    }
    try {
      const { data, error } = await supabase
        .from("ui_theme_settings")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) {
        if (isOfflineNetworkError(error)) await loadCached();
      } else {
        const resolved = data ?? createFallbackSetting(userId);
        setSetting(resolved);
        if (data) void writeOfflineSnapshot(userId, cacheKey, data);
      }
    } catch (cause) {
      if (isOfflineNetworkError(cause)) await loadCached();
    }
    setLoading(false);
  }, [userId]);

  const loadProfiles = useCallback(async () => {
    if (!isAdmin) return;
    const cacheKey = "ui-theme-profiles";
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<ProfileRow[]>(userId, cacheKey);
      if (cached) setProfiles(cached);
    };
    if (isBrowserOffline()) {
      await loadCached();
      return;
    }
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, username, full_name")
        .order("username");
      if (error) {
        if (isOfflineNetworkError(error)) await loadCached();
        return;
      }
      const next = (data as ProfileRow[]) ?? [];
      setProfiles(next);
      void writeOfflineSnapshot(userId, cacheKey, next);
    } catch (cause) {
      if (isOfflineNetworkError(cause)) await loadCached();
    }
  }, [isAdmin, userId]);

  useEffect(() => {
    void loadData();
    const channel = supabase
      .channel(uniqueChannelName("ui-theme-settings"))
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "ui_theme_settings" },
        () => void loadData(),
      )
      .subscribe();
    return () => void supabase.removeChannel(channel);
  }, [loadData]);

  useEffect(() => {
    void loadProfiles();
  }, [loadProfiles]);

  useOnlineReload(() => {
    void loadData();
    void loadProfiles();
  });

  const ff = parseFeatureFlags(setting?.feature_flags);
  const metaFlags = parseThemeTypographyFlags(setting?.feature_flags);
  const vc = parseVisibleColumns(setting?.visible_columns);

  const effectiveFontFamily = normalizeUiFontKey(setting?.font_family ?? localPrefs.fontFamily);
  const effectiveFontSize: UiFontSizeKey =
    metaFlags.ui_font_size_scale ?? localPrefs.fontSize ?? normalizeFontSizeKey(setting?.font_size);
  const effectiveFontColor: FontColorKey = metaFlags.ui_font_color ?? localPrefs.fontColor;
  const effectiveCustomFontColor = normalizeHexColor(
    metaFlags.ui_custom_font_color ?? localPrefs.customFontColor,
    DEFAULT_CUSTOM_FONT_COLOR,
  );
  const effectiveThemeColor: ThemeColor = metaFlags.ui_theme_color ?? localPrefs.themeColor;
  const effectivePresetId = detectMatchingAppearanceModel({
    themeColor: effectiveThemeColor,
    density: setting?.compact_mode ? "compact" : localPrefs.density,
    themeMode: normalizeThemeMode(setting?.theme_mode ?? localPrefs.themeMode),
    fontFamily: effectiveFontFamily,
    fontSize: effectiveFontSize,
    fontColor: effectiveFontColor,
    customFontColor: effectiveCustomFontColor,
    presetId: null,
  });

  const syncTypographyToLocalAndState = useCallback(
    (patch: Partial<UiPreferences> & { primaryColorHex?: string }) => {
      setLocalPrefs((prev) => {
        const next: UiPreferences = {
          ...prev,
          ...(patch.themeColor ? { themeColor: patch.themeColor } : {}),
          ...(patch.density ? { density: patch.density } : {}),
          ...(patch.themeMode ? { themeMode: patch.themeMode } : {}),
          ...(patch.fontFamily ? { fontFamily: patch.fontFamily } : {}),
          ...(patch.fontSize ? { fontSize: patch.fontSize } : {}),
          ...(patch.fontColor ? { fontColor: patch.fontColor } : {}),
          ...(patch.customFontColor ? { customFontColor: patch.customFontColor } : {}),
          presetId: null,
        };
        next.presetId = detectMatchingAppearanceModel(next);
        saveAndApplyUiPreferences(next);
        return next;
      });

      setSetting((prev) => {
        if (!prev) return prev;
        const nextFlags = mergeFeatureFlagsRaw(prev.feature_flags, {
          ...(patch.fontSize ? { ui_font_size_scale: patch.fontSize } : {}),
          ...(patch.fontColor ? { ui_font_color: patch.fontColor } : {}),
          ...(patch.customFontColor ? { ui_custom_font_color: patch.customFontColor } : {}),
          ...(patch.themeColor ? { ui_theme_color: patch.themeColor } : {}),
          ...(patch.presetId !== undefined ? { ui_preset_id: patch.presetId } : {}),
        });
        return {
          ...prev,
          ...(patch.themeMode ? { theme_mode: patch.themeMode } : {}),
          ...(patch.fontFamily ? { font_family: patch.fontFamily } : {}),
          ...(patch.fontSize ? { font_size: toDbFontSize(patch.fontSize) } : {}),
          ...(patch.density ? { compact_mode: patch.density === "compact" } : {}),
          ...(patch.primaryColorHex ? { primary_color: patch.primaryColorHex } : {}),
          feature_flags: nextFlags as unknown as UiThemeSetting["feature_flags"],
        };
      });
    },
    [],
  );

  function setFeatureFlag(key: string, on: boolean) {
    if (!setting) return;
    const next = mergeFeatureFlagsRaw(setting.feature_flags, { [key]: on });
    setSetting({ ...setting, feature_flags: next as unknown as UiThemeSetting["feature_flags"] });
  }

  function setVisibleCol(key: string, on: boolean) {
    if (!setting) return;
    const next = { ...vc, [key]: on };
    setSetting({
      ...setting,
      visible_columns: next as unknown as UiThemeSetting["visible_columns"],
    });
  }

  async function saveSetting() {
    if (!setting) return;
    // Always save local preferences first so typography & models persist offline immediately
    saveAndApplyUiPreferences({
      themeColor: effectiveThemeColor,
      density: setting.compact_mode ? "compact" : "comfortable",
      themeMode: normalizeThemeMode(setting.theme_mode),
      fontFamily: effectiveFontFamily,
      fontSize: effectiveFontSize,
      fontColor: effectiveFontColor,
      customFontColor: effectiveCustomFontColor,
      presetId: effectivePresetId,
    });

    if (!canAction("settings.manage")) {
      toast.success("تم حفظ تفضيلات الخط والمظهر على هذا الجهاز");
      return;
    }
    if (isBrowserOffline()) {
      toast.success("تم حفظ التخصيص محلياً وسيتم مزامنته عند توفر الاتصال");
      return;
    }
    setBusy(true);
    try {
      const nextFlags = mergeFeatureFlagsRaw(setting.feature_flags, {
        ui_font_size_scale: effectiveFontSize,
        ui_font_color: effectiveFontColor,
        ui_custom_font_color: effectiveCustomFontColor,
        ui_theme_color: effectiveThemeColor,
        ui_preset_id: effectivePresetId,
      });
      const { error } = await supabase.rpc("save_ui_theme_settings", {
        _theme_mode: normalizeThemeMode(setting.theme_mode),
        _primary_color: setting.primary_color,
        _secondary_color: setting.secondary_color,
        _accent_color: setting.accent_color,
        _font_family: effectiveFontFamily,
        _font_size: toDbFontSize(effectiveFontSize),
        _language: setting.language,
        _rtl_layout: setting.rtl_layout,
        _compact_mode: setting.compact_mode,
        _show_avatars: setting.show_avatars,
        _show_animations: setting.show_animations,
        _notification_enabled: setting.notification_enabled,
        _notification_importance: setting.notification_importance,
        _notification_sound: setting.notification_sound,
        _notification_vibrate: setting.notification_vibrate,
        _start_screen_path: setting.start_screen_path || "/",
        _visible_columns: (setting.visible_columns ?? {}) as unknown as never,
        _max_discount_percent: Number(setting.max_discount_percent ?? 100),
        _feature_flags: nextFlags as unknown as never,
      });
      if (error) throw error;
      toast.success("تم حفظ إعدادات التخصيص والخطوط");
      void loadData();
    } catch (error) {
      toast.error(`تعذر الحفظ: ${errorMessage(error)}`);
    } finally {
      setBusy(false);
    }
  }

  async function copyToUser() {
    if (!isAdmin || !copyToUserId) {
      toast.error("اختر مستخدماً للنسخ إليه");
      return;
    }
    if (!canAction("settings.manage")) {
      toast.error("ليس لديك صلاحية");
      return;
    }
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("نسخ إعدادات الواجهة"));
      return;
    }
    setCopyBusy(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const fromUid = sessionData.session?.user?.id;
      if (!fromUid) throw new Error("لا جلسة");
      const { error } = await supabase.rpc("copy_user_ui_settings", {
        _from_user: fromUid,
        _to_user: copyToUserId,
      });
      if (error) throw error;
      toast.success("تم نسخ إعدادات الواجهة للمستخدم المحدد");
    } catch (error) {
      toast.error(`تعذر النسخ: ${errorMessage(error)}`);
    } finally {
      setCopyBusy(false);
    }
  }

  const isDarkPreview = resolveIsDark(
    normalizeThemeMode(setting?.theme_mode ?? localPrefs.themeMode),
    systemPrefersDark(),
  );
  const liveInk = useMemo(() => {
    if (effectiveFontColor === "custom") {
      return resolveCustomFontInk(effectiveCustomFontColor, isDarkPreview);
    }
    const preset = resolveFontColorPreset(effectiveFontColor);
    return {
      foreground: isDarkPreview ? preset.darkForeground : preset.lightForeground,
      muted: isDarkPreview ? preset.darkMuted : preset.lightMuted,
    };
  }, [effectiveFontColor, effectiveCustomFontColor, isDarkPreview]);

  if (loading || !setting) {
    return (
      <AppShell title="التخصيص والشكل" roles={["storekeeper"]}>
        <SettingsNav current="/ui_theme" />
        <div className="flex items-center justify-center py-10">
          <Loader2 className="size-8 animate-spin text-muted-foreground" />
        </div>
      </AppShell>
    );
  }

  const activeFontPreset = resolveUiFontStacks(effectiveFontFamily);
  const activeSizePreset =
    UI_FONT_SIZE_PRESETS.find((s) => s.value === effectiveFontSize) ?? UI_FONT_SIZE_PRESETS[2]!;

  return (
    <AppShell title="التخصيص والشكل" roles={["storekeeper"]}>
      <SettingsNav current="/ui_theme" />
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="font-bold text-lg">التخصيص والشكل والخطوط</h2>
            <p className="text-sm text-muted-foreground">
              اختر من أفضل النماذج الجاهزة أو خصص نوع الخط وحجمه ولونه وهوية الواجهة بمرونة كاملة.
            </p>
          </div>
        </div>

        {/* Best Curated Appearance Models */}
        <section className="rounded-xl border border-border bg-card p-5 shadow-card space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Sparkles className="size-4 text-primary" aria-hidden="true" />
              <h3 className="font-bold text-base">أفضل النماذج الجاهزة</h3>
            </div>
            <span className="text-xs text-muted-foreground">
              تطبيق فوري للخط والحجم ولون الحبر والهوية بضغطة واحدة
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {APPEARANCE_MODELS.map((model) => {
              const active = effectivePresetId === model.id;
              const font = resolveUiFontStacks(model.prefs.fontFamily);
              const swatchHex =
                THEME_COLOR_SWATCHES.find((t) => t.id === model.prefs.themeColor)?.swatch ??
                "#0057a8";
              const inkPreset = resolveFontColorPreset(model.prefs.fontColor);
              const sizeLabel =
                UI_FONT_SIZE_PRESETS.find((s) => s.value === model.prefs.fontSize)?.shortLabel ??
                "قياسي";
              return (
                <button
                  key={model.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    const nextPrefs = applyAppearanceModel(model.id, localPrefs);
                    syncTypographyToLocalAndState({
                      ...nextPrefs,
                      primaryColorHex: swatchHex,
                    });
                    toast.success(`تم تطبيق نموذج: ${model.name}`);
                  }}
                  className={cn(
                    "flex flex-col justify-between gap-2.5 rounded-xl border p-3.5 text-start transition-colors",
                    active
                      ? "border-primary bg-primary/8 ring-1 ring-primary/30"
                      : "border-border bg-background/50 hover:bg-muted/40",
                  )}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="size-3.5 shrink-0 rounded-full border border-black/15"
                          style={{ backgroundColor: swatchHex }}
                          aria-hidden="true"
                        />
                        <span
                          className="size-3.5 shrink-0 rounded-full border border-black/15"
                          style={{ backgroundColor: inkPreset.swatch }}
                          aria-hidden="true"
                        />
                        <span className="truncate font-bold text-sm text-foreground">
                          {model.name}
                        </span>
                      </div>
                      {active ? (
                        <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
                      ) : model.badge ? (
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                          {model.badge}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {model.description}
                    </p>
                  </div>
                  <div
                    className="flex items-center justify-between rounded-lg border border-border/70 bg-card px-2.5 py-1.5 text-xs"
                    style={{ fontFamily: font.sans }}
                  >
                    <span className="font-medium text-foreground">نموذج نص عربي — 1,250</span>
                    <span className="text-[11px] text-muted-foreground">
                      {font.shortLabel} • {sizeLabel}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {isAdmin && (
          <div className="rounded-xl bg-card p-4 shadow-card border space-y-3">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <Users className="size-4" /> نسخ إعدادات الواجهة لمستخدم آخر (مدير)
            </div>
            <div className="flex flex-wrap gap-2 items-end">
              <div className="space-y-1 min-w-[220px]">
                <Label>المستخدم المستهدف</Label>
                <Select value={copyToUserId} onValueChange={setCopyToUserId}>
                  <SelectTrigger>
                    <SelectValue placeholder="اختر..." />
                  </SelectTrigger>
                  <SelectContent>
                    {profiles.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.full_name || p.username}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button
                type="button"
                variant="secondary"
                onClick={() => void copyToUser()}
                disabled={copyBusy}
              >
                {copyBusy ? <Loader2 className="size-4 animate-spin" /> : null}
                نسخ إعداداتي إليه
              </Button>
            </div>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void saveSetting();
          }}
          className="rounded-xl bg-card p-6 shadow-card space-y-6"
        >
          {/* Dedicated Typography & Font Color Studio */}
          <div className="space-y-4 border-b border-border pb-6">
            <div className="flex items-center gap-2">
              <Type className="size-4 text-primary" aria-hidden="true" />
              <h3 className="font-bold text-base">تخصيص نوع الخط وحجمه ولونه</h3>
            </div>

            {/* Live Typography Preview Card */}
            <div
              className="rounded-xl border border-border bg-background/70 p-4 space-y-1.5"
              style={{ fontFamily: activeFontPreset.sans }}
            >
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>معاينة حية للخط والحجم واللون</span>
                <span className="font-mono">
                  {activeFontPreset.shortLabel} • {activeSizePreset.px}
                </span>
              </div>
              <p
                className="font-bold leading-snug"
                style={{
                  color: liveInk.foreground,
                  fontSize: `${activeSizePreset.numericPx * 1.15}px`,
                }}
              >
                نظام المخزون الذكي — تقرير المبيعات والأرصدة اليومي
              </p>
              <p
                style={{
                  color: liveInk.muted,
                  fontSize: activeSizePreset.px,
                }}
              >
                العميل: شركة النخبة للتجارة • رقم الفاتورة{" "}
                <span className="font-mono font-semibold" style={{ color: liveInk.foreground }}>
                  #INV-2026-1042
                </span>{" "}
                • الصافي:{" "}
                <span className="font-mono font-bold" style={{ color: liveInk.foreground }}>
                  48,750.00
                </span>
              </p>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              {/* Font Family Selector */}
              <div className="space-y-2">
                <Label>نوع الخط (متاح بدون إنترنت)</Label>
                <Select
                  value={effectiveFontFamily}
                  onValueChange={(v) =>
                    syncTypographyToLocalAndState({ fontFamily: normalizeUiFontKey(v) })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {UI_FONT_PRESETS.map((font) => (
                      <SelectItem key={font.value} value={font.value}>
                        {font.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">{activeFontPreset.description}</p>
              </div>

              {/* 5-step Font Size Scale */}
              <div className="space-y-2">
                <Label>حجم الخط العام</Label>
                <div className="grid grid-cols-5 gap-1.5">
                  {UI_FONT_SIZE_PRESETS.map((sz) => {
                    const active = effectiveFontSize === sz.value;
                    return (
                      <button
                        key={sz.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => syncTypographyToLocalAndState({ fontSize: sz.value })}
                        className={cn(
                          "flex min-h-11 flex-col items-center justify-center rounded-lg border px-1.5 py-1.5 text-center transition-colors",
                          active
                            ? "border-primary bg-primary/10 font-bold text-primary"
                            : "border-border bg-background/60 text-foreground hover:bg-muted/50",
                        )}
                      >
                        <span className="text-xs">{sz.shortLabel}</span>
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {sz.numericPx}px
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Font Color Swatches + Custom Color Picker */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <Label>لون الخط (الحبر)</Label>
                <span className="text-xs text-muted-foreground">
                  يحافظ تلقائياً على وضوح التباين في الوضعين الفاتح والداكن
                </span>
              </div>
              <div className="grid gap-2 sm:grid-cols-4">
                {FONT_COLOR_PRESETS.map((fc) => {
                  const active = effectiveFontColor === fc.value;
                  return (
                    <button
                      key={fc.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => syncTypographyToLocalAndState({ fontColor: fc.value })}
                      className={cn(
                        "flex min-h-10 items-center gap-2 rounded-lg border px-2.5 py-2 text-start text-xs transition-colors",
                        active
                          ? "border-primary bg-primary/10 font-bold text-primary"
                          : "border-border bg-background/60 text-foreground hover:bg-muted/50",
                      )}
                    >
                      <span
                        className="size-4 shrink-0 rounded-full border border-black/20"
                        style={{ backgroundColor: fc.swatch }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{fc.label}</span>
                      {active && (
                        <Check
                          className="ms-auto size-3.5 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
                <label
                  className={cn(
                    "flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors",
                    effectiveFontColor === "custom"
                      ? "border-primary bg-primary/10 font-bold text-primary"
                      : "border-border bg-background/60 text-foreground hover:bg-muted/50",
                  )}
                >
                  <input
                    type="color"
                    aria-label="اختيار لون خط مخصص"
                    value={effectiveCustomFontColor}
                    onChange={(e) =>
                      syncTypographyToLocalAndState({
                        fontColor: "custom",
                        customFontColor: e.target.value,
                      })
                    }
                    className="size-5 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                  <span className="truncate">لون خط مخصص</span>
                  <span className="ms-auto font-mono text-[11px] text-muted-foreground">
                    {effectiveCustomFontColor}
                  </span>
                </label>
              </div>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label>وضع السمة</Label>
              <Select
                value={setting.theme_mode}
                onValueChange={(v) =>
                  syncTypographyToLocalAndState({ themeMode: normalizeThemeMode(v) })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {THEME_MODES.map((m) => (
                    <SelectItem key={m.value} value={m.value}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>لون الهوية البصرية</Label>
              <div className="grid grid-cols-2 gap-2">
                {THEME_COLOR_SWATCHES.map((t) => {
                  const active = effectiveThemeColor === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        syncTypographyToLocalAndState({
                          themeColor: normalizeThemeColor(t.id),
                          primaryColorHex: t.swatch,
                        })
                      }
                      className={cn(
                        "flex min-h-9 items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs text-start transition-colors",
                        active
                          ? "border-primary bg-primary/10 font-bold text-primary"
                          : "border-border bg-background/60 text-foreground hover:bg-muted/50",
                      )}
                    >
                      <span
                        className="size-3.5 shrink-0 rounded-full border border-black/15"
                        style={{ backgroundColor: t.swatch }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="space-y-2">
              <Label>اللون الأساسي</Label>
              <Input
                type="color"
                value={setting.primary_color}
                onChange={(e) => setSetting({ ...setting, primary_color: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>اللون الثانوي</Label>
              <Input
                type="color"
                value={setting.secondary_color}
                onChange={(e) => setSetting({ ...setting, secondary_color: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>لون التمييز</Label>
              <Input
                type="color"
                value={setting.accent_color}
                onChange={(e) => setSetting({ ...setting, accent_color: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>اللغة</Label>
              <Select
                value={setting.language}
                onValueChange={(v) => setSetting({ ...setting, language: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LANGUAGES.map((l) => (
                    <SelectItem key={l.value} value={l.value}>
                      {l.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>شاشة البداية بعد الدخول</Label>
              <Select
                value={setting.start_screen_path || "/"}
                onValueChange={(v) => setSetting({ ...setting, start_screen_path: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {START_SCREENS.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>الحد الأقصى للخصم % (تطبيق في منطق البيع لاحقاً)</Label>
              <Input
                type="number"
                min={0}
                max={100}
                value={String(setting.max_discount_percent ?? 100)}
                onChange={(e) =>
                  setSetting({
                    ...setting,
                    max_discount_percent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                  })
                }
              />
            </div>
            <div className="space-y-2">
              <Label>تخطيط من اليمين لليسار (RTL)</Label>
              <Checkbox
                checked={Boolean(setting.rtl_layout)}
                onCheckedChange={(v: boolean) => setSetting({ ...setting, rtl_layout: v })}
              />
            </div>
            <div className="space-y-2">
              <Label>وضع مضغوط</Label>
              <Checkbox
                checked={Boolean(setting.compact_mode)}
                onCheckedChange={(v: boolean) =>
                  syncTypographyToLocalAndState({ density: v ? "compact" : "comfortable" })
                }
              />
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="font-semibold">الصورة الرمزية والحركة والإشعارات</h4>
            <div className="grid gap-2 md:grid-cols-3">
              <div className="flex items-center gap-2">
                <Checkbox
                  checked={Boolean(setting.show_avatars)}
                  onCheckedChange={(v: boolean) => setSetting({ ...setting, show_avatars: v })}
                />
                <span className="text-sm">إظهار الصور الرمزية</span>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  checked={Boolean(setting.show_animations)}
                  onCheckedChange={(v: boolean) => setSetting({ ...setting, show_animations: v })}
                />
                <span className="text-sm">إظهار الحركات</span>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  checked={Boolean(setting.notification_enabled)}
                  onCheckedChange={(v: boolean) =>
                    setSetting({ ...setting, notification_enabled: v })
                  }
                />
                <span className="text-sm">تفعيل الإشعارات</span>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  checked={Boolean(setting.notification_sound)}
                  onCheckedChange={(v: boolean) =>
                    setSetting({ ...setting, notification_sound: v })
                  }
                />
                <span className="text-sm">صوت الإشعار</span>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  checked={Boolean(setting.notification_vibrate)}
                  onCheckedChange={(v: boolean) =>
                    setSetting({ ...setting, notification_vibrate: v })
                  }
                />
                <span className="text-sm">اهتزاز الإشعار</span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <Label>أهمية الإشعارات</Label>
            <Select
              value={setting.notification_importance}
              onValueChange={(v) => setSetting({ ...setting, notification_importance: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {NOTIFICATION_IMPORTANCE.map((n) => (
                  <SelectItem key={n.value} value={n.value}>
                    {n.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-3 border-t pt-4">
            <h4 className="font-semibold">أعلام الميزات (إظهار/إخفاء أقسام اختيارية)</h4>
            <div className="grid gap-2 md:grid-cols-2">
              <div className="flex items-center gap-2">
                <Checkbox
                  checked={ff.show_reports !== false}
                  onCheckedChange={(v: boolean) => setFeatureFlag("show_reports", v)}
                />
                <span className="text-sm">إظهار روابط التقارير في الواجهة (اقتراح)</span>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  checked={ff.show_sales !== false}
                  onCheckedChange={(v: boolean) => setFeatureFlag("show_sales", v)}
                />
                <span className="text-sm">إظهار قسم المبيعات (اقتراح)</span>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  checked={ff.show_purchases !== false}
                  onCheckedChange={(v: boolean) => setFeatureFlag("show_purchases", v)}
                />
                <span className="text-sm">إظهار قسم المشتريات (اقتراح)</span>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  checked={ff.show_inventory !== false}
                  onCheckedChange={(v: boolean) => setFeatureFlag("show_inventory", v)}
                />
                <span className="text-sm">إظهار المخزون (اقتراح)</span>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              هذه الأعلام محفوظة لكل مستخدم؛ تفعيل الإخفاء الكامل يتطلب ربط إضافي في التنقل (قابل
              للتوسع).
            </p>
          </div>

          <div className="space-y-3 border-t pt-4">
            <h4 className="font-semibold">الأعمدة الظاهرة (اختيارية)</h4>
            <div className="grid gap-2 md:grid-cols-2">
              {VISIBLE_COLUMN_KEYS.map((c) => (
                <div key={c.key} className="flex items-center gap-2">
                  <Checkbox
                    checked={vc[c.key] !== false}
                    onCheckedChange={(v: boolean) => setVisibleCol(c.key, v)}
                  />
                  <span className="text-sm">{c.label}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-4 flex justify-end">
            <Button type="submit" disabled={busy}>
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

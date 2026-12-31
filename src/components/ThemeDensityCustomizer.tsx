import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Palette,
  Check,
  Sparkles,
  Sun,
  Moon,
  Monitor,
  CloudDownload,
  Type,
  Layers,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useTranslation } from "@/lib/i18n";
import { requestOfflinePreload } from "@/lib/offline/full-preload";
import {
  FONT_COLOR_PRESETS,
  UI_FONT_PRESETS,
  UI_FONT_SIZE_PRESETS,
  resolveCustomFontInk,
  resolveFontColorPreset,
  resolveUiFontStacks,
  type FontColorKey,
  type UiFontSizeKey,
} from "@/lib/typography";
import {
  APPEARANCE_MODELS,
  DEFAULT_UI_PREFS,
  UI_PREFS_EVENT,
  applyAppearanceModel,
  applyUiPreferencesToDom,
  detectMatchingAppearanceModel,
  loadUiPreferences,
  resolveIsDark,
  saveAndApplyUiPreferences,
  systemPrefersDark,
  type TableDensity,
  type ThemeColor,
  type ThemeMode,
  type UiPreferences,
} from "@/lib/appearance-prefs";

export type { TableDensity, ThemeColor, ThemeMode };

type CustomizerTab = "models" | "typography" | "appearance";

export function ThemeDensityCustomizer() {
  const { dir } = useTranslation();
  const [prefs, setPrefs] = useState<UiPreferences>(loadUiPreferences);
  const prefsRef = useRef<UiPreferences>(prefs);
  prefsRef.current = prefs;
  const selfBroadcastingRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<CustomizerTab>("models");

  const commitPrefs = useCallback(
    (updater: UiPreferences | ((prev: UiPreferences) => UiPreferences)) => {
      const prev = prefsRef.current;
      const nextRaw = typeof updater === "function" ? updater(prev) : updater;
      const next: UiPreferences = {
        ...nextRaw,
        presetId: detectMatchingAppearanceModel(nextRaw),
      };
      prefsRef.current = next;
      setPrefs(next);
      selfBroadcastingRef.current = true;
      try {
        saveAndApplyUiPreferences(next);
      } finally {
        selfBroadcastingRef.current = false;
      }
    },
    [],
  );

  // Apply initial persisted preferences once on mount (in case SSR rendered defaults)
  useEffect(() => {
    applyUiPreferencesToDom(prefsRef.current);
  }, []);

  // Sync if /ui_theme or DB theme loader updates preferences elsewhere in the app
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onExternal = (event: Event) => {
      if (selfBroadcastingRef.current) return;
      const detail = (event as CustomEvent<UiPreferences>).detail;
      const next = detail ?? loadUiPreferences();
      prefsRef.current = next;
      setPrefs(next);
    };
    window.addEventListener(UI_PREFS_EVENT, onExternal);
    return () => window.removeEventListener(UI_PREFS_EVENT, onExternal);
  }, []);

  useEffect(() => {
    if (
      prefs.themeMode !== "system" ||
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyUiPreferencesToDom(prefs);
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, [prefs]);

  const isDarkPreview = resolveIsDark(prefs.themeMode, systemPrefersDark());

  const resolvedPreviewColors = useMemo(() => {
    if (prefs.fontColor === "custom") {
      const ink = resolveCustomFontInk(prefs.customFontColor, isDarkPreview);
      return { fg: ink.foreground, muted: ink.muted };
    }
    const preset = resolveFontColorPreset(prefs.fontColor);
    return {
      fg: isDarkPreview ? preset.darkForeground : preset.lightForeground,
      muted: isDarkPreview ? preset.darkMuted : preset.lightMuted,
    };
  }, [prefs.fontColor, prefs.customFontColor, isDarkPreview]);

  const modes: Array<{ id: ThemeMode; label: string; icon: typeof Sun }> = [
    { id: "light", label: "فاتح", icon: Sun },
    { id: "dark", label: "داكن", icon: Moon },
    { id: "system", label: "تلقائي", icon: Monitor },
  ];

  const themes: Array<{ id: ThemeColor; label: string; swatch: string }> = [
    { id: "blue", label: "أزرق ملكي", swatch: "#0057a8" },
    { id: "emerald", label: "أخضر زمردي", swatch: "#087f5b" },
    { id: "violet", label: "بنفسجي إداري", swatch: "#6845b8" },
    { id: "teal", label: "تركواز فاخر", swatch: "#087e8b" },
  ];

  const activeFontStack = resolveUiFontStacks(prefs.fontFamily);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-9 shrink-0 rounded-lg text-foreground/80 transition-colors hover:bg-muted hover:text-primary"
          aria-label="تخصيص المظهر وتفضيلات العرض"
          title="تخصيص المظهر والخطوط والنماذج"
        >
          <Palette className="size-[18px]" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="flex max-h-[82dvh] w-[min(24.5rem,calc(100vw-1.25rem))] flex-col overflow-hidden p-0 text-xs"
        dir={dir}
        align="end"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5">
          <div className="flex items-center gap-1.5 font-bold text-foreground">
            <Sparkles className="size-4 text-primary" aria-hidden="true" />
            <span>الخطوط والمظهر والنماذج</span>
          </div>
          <button
            type="button"
            onClick={() => {
              commitPrefs({ ...DEFAULT_UI_PREFS });
              toast.success("تمت استعادة الإعدادات الافتراضية");
            }}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            title="استعادة الافتراضي"
          >
            <RotateCcw className="size-3" aria-hidden="true" />
            <span>افتراضي</span>
          </button>
        </div>

        {/* Quick Mode Switcher — always 1-click accessible regardless of active tab */}
        <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/25 px-3.5 py-2">
          <span className="shrink-0 text-[11px] font-semibold text-muted-foreground">
            وضع العرض
          </span>
          <div className="grid grid-cols-3 gap-1">
            {modes.map((m) => {
              const Icon = m.icon;
              const active = prefs.themeMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    commitPrefs((p) => ({ ...p, themeMode: m.id }));
                    toast.success(`تم تفعيل الوضع: ${m.label}`);
                  }}
                  className={cn(
                    "inline-flex min-h-7 items-center justify-center gap-1 rounded-md border px-2 text-[11px] font-semibold transition-colors",
                    active
                      ? "border-primary bg-primary text-primary-foreground shadow-xs"
                      : "border-border bg-card text-foreground hover:bg-muted/60",
                  )}
                >
                  <Icon className="size-3 shrink-0" aria-hidden="true" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div
          role="tablist"
          aria-label="أقسام تخصيص الواجهة"
          className="grid grid-cols-3 gap-1 border-b border-border bg-muted/40 p-1.5"
        >
          {[
            { id: "models" as const, label: "النماذج", icon: Layers },
            { id: "typography" as const, label: "الخط واللون", icon: Type },
            { id: "appearance" as const, label: "المظهر", icon: Palette },
          ].map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "flex min-h-8 items-center justify-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-semibold transition-colors",
                  selected
                    ? "bg-card text-primary shadow-sm ring-1 ring-border"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="min-h-0 flex-1 overflow-y-auto p-3.5 space-y-3.5">
          {activeTab === "models" && (
            <div className="space-y-2.5">
              <p className="text-[11px] text-muted-foreground">
                نماذج منسقة جاهزة تجمع بين نوع الخط، الحجم، لون الحبر، ووضع العرض بلمسة واحدة:
              </p>
              <div className="grid gap-2">
                {APPEARANCE_MODELS.map((model) => {
                  const active = prefs.presetId === model.id;
                  const modelFont = resolveUiFontStacks(model.prefs.fontFamily);
                  const modelThemeSwatch =
                    themes.find((t) => t.id === model.prefs.themeColor)?.swatch ?? "#0057a8";
                  const modelInk = resolveFontColorPreset(model.prefs.fontColor);
                  return (
                    <button
                      key={model.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        commitPrefs((prev) => applyAppearanceModel(model.id, prev));
                        toast.success(`تم تطبيق نموذج: ${model.name}`);
                      }}
                      className={cn(
                        "flex flex-col gap-1.5 rounded-lg border p-2.5 text-start transition-colors",
                        active
                          ? "border-primary bg-primary/10 ring-1 ring-primary/30"
                          : "border-border bg-card hover:bg-muted/50",
                      )}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="size-3 shrink-0 rounded-full border border-black/15"
                            style={{ backgroundColor: modelThemeSwatch }}
                            aria-hidden="true"
                          />
                          <span
                            className="size-3 shrink-0 rounded-full border border-black/15"
                            style={{ backgroundColor: modelInk.swatch }}
                            aria-hidden="true"
                          />
                          <span className="truncate font-bold text-foreground">{model.name}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {model.badge && (
                            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                              {model.badge}
                            </span>
                          )}
                          {active && <Check className="size-3.5 text-primary" aria-hidden="true" />}
                        </div>
                      </div>
                      <p className="text-[11px] leading-relaxed text-muted-foreground">
                        {model.description}
                      </p>
                      <div
                        className="flex items-center justify-between rounded border border-border/70 bg-muted/35 px-2 py-1 text-[11px]"
                        style={{ fontFamily: modelFont.sans }}
                      >
                        <span className="text-foreground">نظام المخزون — نموذج عرض</span>
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {model.prefs.fontFamily}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === "typography" && (
            <div className="space-y-4">
              {/* Live Preview Box */}
              <div
                className="rounded-lg border border-border bg-muted/30 p-2.5 space-y-1"
                style={{ fontFamily: activeFontStack.sans }}
              >
                <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                  <span>معاينة فورية</span>
                  <span>
                    {activeFontStack.shortLabel} •{" "}
                    {UI_FONT_SIZE_PRESETS.find((s) => s.value === prefs.fontSize)?.shortLabel}
                  </span>
                </div>
                <p
                  className="text-sm font-bold leading-snug"
                  style={{ color: resolvedPreviewColors.fg }}
                >
                  مؤسسة الأفق التجارية — فاتورة #1042
                </p>
                <p className="text-[11px]" style={{ color: resolvedPreviewColors.muted }}>
                  الإجمالي المستحق:{" "}
                  <span
                    className="font-mono font-semibold"
                    style={{ color: resolvedPreviewColors.fg }}
                  >
                    1,250.00
                  </span>
                </p>
              </div>

              {/* Font Family */}
              <div className="space-y-1.5">
                <span className="block text-[11px] font-semibold text-muted-foreground">
                  نوع الخط (يعمل بدون إنترنت)
                </span>
                <div className="grid grid-cols-1 gap-1.5">
                  {UI_FONT_PRESETS.map((font) => {
                    const active = prefs.fontFamily === font.value;
                    return (
                      <button
                        key={font.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          commitPrefs((p) => ({ ...p, fontFamily: font.value }));
                          toast.success(`تم تغيير الخط إلى: ${font.shortLabel}`);
                        }}
                        className={cn(
                          "flex min-h-9 items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-start transition-colors",
                          active
                            ? "border-primary bg-primary/10 font-bold text-primary"
                            : "border-border bg-card text-foreground hover:bg-muted/50",
                        )}
                        style={{ fontFamily: font.sans }}
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs">{font.shortLabel}</div>
                          <div className="truncate text-[10px] font-normal text-muted-foreground">
                            {font.description}
                          </div>
                        </div>
                        {active && (
                          <Check className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Font Size */}
              <div className="space-y-1.5 border-t border-border pt-3">
                <span className="block text-[11px] font-semibold text-muted-foreground">
                  حجم الخط العام
                </span>
                <div className="grid grid-cols-5 gap-1">
                  {UI_FONT_SIZE_PRESETS.map((sz) => {
                    const active = prefs.fontSize === sz.value;
                    return (
                      <button
                        key={sz.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          commitPrefs((p) => ({ ...p, fontSize: sz.value as UiFontSizeKey }));
                          toast.success(`حجم الخط: ${sz.label}`);
                        }}
                        className={cn(
                          "flex min-h-10 flex-col items-center justify-center rounded-md border px-1 py-1 text-center transition-colors",
                          active
                            ? "border-primary bg-primary/10 font-bold text-primary"
                            : "border-border bg-card text-foreground hover:bg-muted/50",
                        )}
                      >
                        <span className="text-[11px] leading-tight">{sz.shortLabel}</span>
                        <span className="font-mono text-[9px] text-muted-foreground">
                          {sz.numericPx}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Font Color */}
              <div className="space-y-2 border-t border-border pt-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-muted-foreground">
                    لون الخط (الحبر)
                  </span>
                  <span className="text-[10px] text-muted-foreground">تباين آمن تلقائياً</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {FONT_COLOR_PRESETS.map((fc) => {
                    const active = prefs.fontColor === fc.value;
                    return (
                      <button
                        key={fc.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          commitPrefs((p) => ({ ...p, fontColor: fc.value }));
                          toast.success(`تم تطبيق لون الخط: ${fc.label}`);
                        }}
                        className={cn(
                          "flex min-h-9 items-center gap-2 rounded-lg border px-2 py-1.5 text-start transition-colors",
                          active
                            ? "border-primary bg-primary/10 font-bold text-primary"
                            : "border-border bg-card text-foreground hover:bg-muted/50",
                        )}
                      >
                        <span
                          className="size-3.5 shrink-0 rounded-full border border-black/20"
                          style={{ backgroundColor: fc.swatch }}
                          aria-hidden="true"
                        />
                        <span className="truncate text-[11px]">{fc.label}</span>
                        {active && (
                          <Check
                            className="ms-auto size-3 shrink-0 text-primary"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                  <label
                    className={cn(
                      "flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 text-start transition-colors",
                      prefs.fontColor === "custom"
                        ? "border-primary bg-primary/10 font-bold text-primary"
                        : "border-border bg-card text-foreground hover:bg-muted/50",
                    )}
                  >
                    <input
                      type="color"
                      aria-label="اختيار لون خط مخصص"
                      value={prefs.customFontColor}
                      onChange={(e) => {
                        const hex = e.target.value;
                        commitPrefs((p) => ({
                          ...p,
                          fontColor: "custom" as FontColorKey,
                          customFontColor: hex,
                        }));
                      }}
                      className="size-4 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                    <span className="truncate text-[11px]">لون مخصص</span>
                    <span className="ms-auto font-mono text-[10px] text-muted-foreground">
                      {prefs.customFontColor}
                    </span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {activeTab === "appearance" && (
            <div className="space-y-4">
              <div className="space-y-2">
                <span className="block text-[11px] font-semibold text-muted-foreground">
                  لون الهوية البصرية
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {themes.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={prefs.themeColor === t.id}
                      onClick={() => {
                        commitPrefs((p) => ({ ...p, themeColor: t.id }));
                        toast.success(`تم تطبيق الهوية: ${t.label}`);
                      }}
                      className={cn(
                        "flex min-h-9 items-center gap-2 rounded-lg border p-2 text-start transition-colors",
                        prefs.themeColor === t.id
                          ? "border-primary bg-primary/10 font-bold text-primary"
                          : "border-border bg-card text-foreground hover:bg-muted/50",
                      )}
                    >
                      <span
                        className="size-3.5 shrink-0 rounded-full border border-black/10"
                        style={{ backgroundColor: t.swatch }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{t.label}</span>
                      {prefs.themeColor === t.id && (
                        <Check
                          className="ms-auto size-3 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 border-t border-border pt-3">
                <span className="block text-[11px] font-semibold text-muted-foreground">
                  كثافة عرض الجداول
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: "comfortable", label: "مريح (واسع)" },
                    { id: "compact", label: "مضغوط (مكثف)" },
                  ].map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      aria-pressed={prefs.density === d.id}
                      onClick={() => {
                        commitPrefs((p) => ({ ...p, density: d.id as TableDensity }));
                        toast.success(`تم تغيير الكثافة إلى: ${d.label}`);
                      }}
                      className={cn(
                        "flex min-h-9 items-center justify-center rounded-lg border p-2 text-center transition-colors",
                        prefs.density === d.id
                          ? "border-primary bg-primary/10 font-bold text-primary"
                          : "border-border bg-card text-foreground hover:bg-muted/50",
                      )}
                    >
                      <span>{d.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-border bg-card px-3.5 py-2.5">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              requestOfflinePreload();
            }}
            className="flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-secondary px-3 py-1.5 text-center font-semibold text-secondary-foreground transition-colors hover:border-primary/40 hover:bg-secondary/80"
          >
            <CloudDownload className="size-3.5 shrink-0" aria-hidden="true" />
            <span>تحميل جميع الصفحات للعمل دون اتصال</span>
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

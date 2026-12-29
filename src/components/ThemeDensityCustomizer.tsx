import { useEffect, useState } from "react";
import { Palette, Check, Sparkles, Sun, Moon, Monitor, CloudDownload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useTranslation } from "@/lib/i18n";
import { requestOfflinePreload } from "@/lib/offline/full-preload";
import {
  applyUiPreferencesToDom,
  loadUiPreferences,
  saveUiPreferences,
  type TableDensity,
  type ThemeColor,
  type ThemeMode,
  type UiPreferences,
} from "@/lib/appearance-prefs";

export type { TableDensity, ThemeColor, ThemeMode };

export function ThemeDensityCustomizer() {
  const { dir } = useTranslation();
  const [prefs, setPrefs] = useState<UiPreferences>(loadUiPreferences);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    saveUiPreferences(prefs);
    applyUiPreferencesToDom(prefs);
  }, [prefs]);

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

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-9 shrink-0 rounded-lg text-foreground/80 transition-colors hover:bg-muted hover:text-primary"
          aria-label="تخصيص المظهر وتفضيلات العرض"
          title="تخصيص المظهر وتفضيلات العرض"
        >
          <Palette className="size-[18px]" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-4 text-xs" dir={dir} align="end">
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-border pb-2">
            <div className="flex items-center gap-1.5 font-bold text-foreground">
              <Sparkles className="size-4 text-primary" />
              <span>تخصيص المظهر وتفضيلات العرض</span>
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-[11px] font-semibold text-muted-foreground">وضع العرض</span>
            <div className="grid grid-cols-3 gap-1.5">
              {modes.map((m) => {
                const Icon = m.icon;
                const active = prefs.themeMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setPrefs((p) => ({ ...p, themeMode: m.id }));
                      toast.success(`تم تفعيل الوضع: ${m.label}`);
                    }}
                    className={cn(
                      "flex min-h-9 items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-center transition-colors",
                      active
                        ? "border-primary bg-primary/10 font-bold text-primary"
                        : "border-border bg-card text-foreground hover:bg-muted/50",
                    )}
                  >
                    <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 border-t border-border pt-3">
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
                    setPrefs((p) => ({ ...p, themeColor: t.id }));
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
                    <Check className="ms-auto size-3 shrink-0 text-primary" aria-hidden="true" />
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
                    setPrefs((p) => ({ ...p, density: d.id as TableDensity }));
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

          <div className="border-t border-border pt-3">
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
        </div>
      </PopoverContent>
    </Popover>
  );
}

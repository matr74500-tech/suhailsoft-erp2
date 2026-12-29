import { useEffect, useState } from "react";
import { Palette, Check, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export type ThemeColor = "blue" | "emerald" | "violet" | "teal";
export type TableDensity = "comfortable" | "compact";

interface UiPreferences {
  themeColor: ThemeColor;
  density: TableDensity;
}

const PREF_KEY = "erp_ui_prefs_v1";

function loadUiPreferences(): UiPreferences {
  try {
    const raw = localStorage.getItem(PREF_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as {
        themeColor?: ThemeColor | "slate";
        density?: TableDensity;
      };
      const themeColor =
        saved.themeColor === "slate"
          ? "teal"
          : saved.themeColor === "emerald" ||
              saved.themeColor === "violet" ||
              saved.themeColor === "teal"
            ? saved.themeColor
            : "blue";
      return {
        themeColor,
        density: saved.density === "compact" ? "compact" : "comfortable",
      };
    }
  } catch {
    // Keep the default appearance if saved preferences are unavailable or invalid.
  }
  return { themeColor: "blue", density: "comfortable" };
}

function saveUiPreferences(prefs: UiPreferences) {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export function ThemeDensityCustomizer() {
  const [prefs, setPrefs] = useState<UiPreferences>(loadUiPreferences);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    saveUiPreferences(prefs);
    document.documentElement.setAttribute("data-theme-color", prefs.themeColor);
    document.documentElement.setAttribute("data-table-density", prefs.density);
  }, [prefs]);

  const themes: Array<{ id: ThemeColor; label: string; colorClass: string }> = [
    { id: "blue", label: "أزرق ملكي", colorClass: "bg-blue-600" },
    { id: "emerald", label: "أخضر زمردي", colorClass: "bg-emerald-600" },
    { id: "violet", label: "بنفسجي إداري", colorClass: "bg-violet-600" },
    { id: "teal", label: "تركواز فاخر", colorClass: "bg-teal-700" },
  ];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-9 rounded-lg text-foreground/80 transition-colors hover:bg-muted hover:text-primary"
          aria-label="تخصيص المظهر وتفضيلات العرض"
          title="تخصيص المظهر وتفضيلات العرض"
        >
          <Palette className="size-[18px]" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-4 text-xs" dir="rtl" align="end">
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b pb-2">
            <div className="flex items-center gap-1.5 font-bold text-foreground">
              <Sparkles className="size-4 text-primary" />
              <span>تخصيص المظهر وتفضيلات العرض</span>
            </div>
          </div>

          {/* Theme Color Palette */}
          <div className="space-y-2">
            <label className="text-[11px] font-semibold text-muted-foreground block">
              لون الهوية البصرية
            </label>
            <div className="grid grid-cols-2 gap-2">
              {themes.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setPrefs((p) => ({ ...p, themeColor: t.id }));
                    toast.success(`تم تطبيق الهوية: ${t.label}`);
                  }}
                  className={cn(
                    "flex items-center gap-2 rounded-lg border p-2 text-start transition-colors",
                    prefs.themeColor === t.id
                      ? "border-primary bg-primary/10 font-bold text-primary"
                      : "border-border bg-card hover:bg-muted/50",
                  )}
                >
                  <span className={cn("size-3.5 rounded-full shrink-0", t.colorClass)} />
                  <span className="truncate">{t.label}</span>
                  {prefs.themeColor === t.id && <Check className="size-3 ms-auto text-primary" />}
                </button>
              ))}
            </div>
          </div>

          {/* Table Density */}
          <div className="space-y-2 pt-1 border-t">
            <label className="text-[11px] font-semibold text-muted-foreground block">
              كثافة عرض الجداول
            </label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: "comfortable", label: "مريح (واسع)" },
                { id: "compact", label: "مضغوط (مكثف)" },
              ].map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    setPrefs((p) => ({ ...p, density: d.id as TableDensity }));
                    toast.success(`تم تغيير الكثافة إلى: ${d.label}`);
                  }}
                  className={cn(
                    "flex items-center justify-center rounded-lg border p-2 text-center transition-colors",
                    prefs.density === d.id
                      ? "border-primary bg-primary/10 font-bold text-primary"
                      : "border-border bg-card hover:bg-muted/50",
                  )}
                >
                  <span>{d.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

import { useState, useEffect, useMemo, type FormEvent } from "react";
import { Bookmark, Plus, Trash2, Check } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type SavedView<T> = {
  id: string;
  name: string;
  filters: T;
  createdAt: string;
};

export function SavedFilterViews<T extends Record<string, unknown>>({
  storageKey,
  userId,
  currentFilters,
  onApply,
  className,
}: {
  storageKey: string;
  userId?: string | null | undefined;
  currentFilters: T;
  onApply: (filters: T) => void;
  className?: string;
}) {
  const fullKey = `erp_saved_views_v1:${storageKey}:${userId || "anonymous"}`;
  const [views, setViews] = useState<SavedView<T>[]>([]);
  const [open, setOpen] = useState(false);
  const [viewName, setViewName] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(fullKey);
      if (raw) {
        setViews(JSON.parse(raw));
      } else {
        setViews([]);
      }
    } catch {
      setViews([]);
    }
  }, [fullKey]);

  const saveCurrentView = (e: FormEvent) => {
    e.preventDefault();
    if (!viewName.trim()) {
      toast.error("يرجى إدخال اسم المشهد");
      return;
    }
    const newView: SavedView<T> = {
      id: crypto.randomUUID(),
      name: viewName.trim(),
      filters: currentFilters,
      createdAt: new Date().toISOString(),
    };
    const updated = [newView, ...views.filter((v) => v.name !== newView.name)];
    setViews(updated);
    try {
      window.localStorage.setItem(fullKey, JSON.stringify(updated));
      toast.success(`تم حفظ المشهد «${newView.name}»`);
      setViewName("");
      setOpen(false);
    } catch {
      toast.error("تعذر حفظ المشهد في الذاكرة المحلية");
    }
  };

  const removeView = (id: string, name: string) => {
    const updated = views.filter((v) => v.id !== id);
    setViews(updated);
    try {
      window.localStorage.setItem(fullKey, JSON.stringify(updated));
      toast.success(`تم حذف المشهد «${name}»`);
    } catch {
      // ignore
    }
  };

  const isActive = (filters: T) => {
    try {
      return Object.entries(filters).every(([k, v]) => currentFilters[k] === v);
    } catch {
      return false;
    }
  };

  return (
    <div className={cn("flex flex-wrap items-center gap-1.5 text-xs", className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 border-dashed px-2 text-xs text-muted-foreground hover:text-foreground"
          >
            <Bookmark className="size-3 text-primary" />
            <span>حفظ المشهد</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-64 p-3 text-xs" dir="rtl" align="start">
          <form onSubmit={saveCurrentView} className="space-y-2">
            <div className="font-semibold text-foreground">حفظ الفلترة الحالية كمشهد مفضل</div>
            <p className="text-[11px] text-muted-foreground">
              يمكنك استدعاء هذه الفلاتر بضغطة زر لاحقًا.
            </p>
            <Input
              value={viewName}
              onChange={(e) => setViewName(e.target.value)}
              placeholder="مثال: مبيعات هذا الشهر المعلقة"
              className="h-8 text-xs"
              autoFocus
            />
            <div className="flex justify-end gap-1.5 pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => setOpen(false)}
              >
                إلغاء
              </Button>
              <Button type="submit" size="sm" className="h-7 text-xs">
                <Plus className="size-3 me-1" /> حفظ
              </Button>
            </div>
          </form>
        </PopoverContent>
      </Popover>

      {views.map((v) => {
        const active = isActive(v.filters);
        return (
          <div
            key={v.id}
            className={cn(
              "inline-flex h-7 items-center rounded-md border text-xs font-medium transition-colors",
              active
                ? "border-primary/50 bg-primary/10 text-primary font-bold"
                : "border-border bg-background text-muted-foreground hover:border-primary/30 hover:text-foreground",
            )}
          >
            <button
              type="button"
              onClick={() => {
                onApply(v.filters);
                toast.success(`تم تطبيق مشهد «${v.name}»`);
              }}
              className="flex items-center gap-1 px-2 py-0.5"
            >
              {active && <Check className="size-3 text-primary" />}
              <span>{v.name}</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                removeView(v.id, v.name);
              }}
              className="px-1 text-muted-foreground hover:text-destructive"
              title="حذف هذا المشهد"
              aria-label={`حذف مشهد ${v.name}`}
            >
              <Trash2 className="size-2.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

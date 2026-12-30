import { useRef, useState } from "react";
import { Download, Merge, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  buildStocktakeSessionJson,
  mergeStocktakeDrafts,
  parseStocktakeSessionJson,
  type StocktakeMergeMode,
  type StocktakeProductLike,
  type StocktakeSessionItem,
} from "@/lib/stocktake-helpers";

interface StocktakeMergeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  warehouseId?: string | undefined;
  warehouseName: string;
  kind: "initial" | "count";
  currentUserLabel?: string | undefined;
  drafts: Record<string, string>;
  products: readonly StocktakeProductLike[];
  onApplyMerge: (mergedDrafts: Record<string, string>) => void;
}

type LoadedFile = {
  fileName: string;
  exportedBy?: string | undefined;
  warehouseName?: string | undefined;
  items: StocktakeSessionItem[];
};

export function StocktakeMergeDialog({
  open,
  onOpenChange,
  warehouseId,
  warehouseName,
  kind,
  currentUserLabel,
  drafts,
  products,
  onApplyMerge,
}: StocktakeMergeDialogProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [label, setLabel] = useState(currentUserLabel ?? "");
  const [mergeMode, setMergeMode] = useState<StocktakeMergeMode>("sum");
  const [loadedFiles, setLoadedFiles] = useState<LoadedFile[]>([]);

  const pendingCount = Object.values(drafts).filter((v) => v.trim() !== "").length;

  function exportCurrentDraft() {
    if (!pendingCount) {
      toast.error("لا توجد كميات في المسودة الحالية لتصديرها");
      return;
    }
    const json = buildStocktakeSessionJson({
      warehouseId,
      warehouseName,
      kind,
      exportedBy: label.trim() || currentUserLabel || undefined,
      drafts,
      products,
    });
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
    link.href = url;
    link.download = `stocktake-${warehouseName || "wh"}-${stamp}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    toast.success(`تم تصدير ${pendingCount} صنف إلى ملف جلسة الجرد`);
  }

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    const next: LoadedFile[] = [];
    for (const file of Array.from(files)) {
      try {
        const text = await file.text();
        const parsed = parseStocktakeSessionJson(text);
        next.push({
          fileName: file.name,
          exportedBy: parsed.exported_by,
          warehouseName: parsed.warehouse_name,
          items: parsed.items,
        });
      } catch (err) {
        toast.error(
          `تعذر قراءة ${file.name}: ${err instanceof Error ? err.message : "صيغة غير صالحة"}`,
        );
      }
    }
    if (next.length > 0) setLoadedFiles((prev) => [...prev, ...next]);
  }

  const combinedItems = loadedFiles.flatMap((f) => f.items);
  const preview = combinedItems.length
    ? mergeStocktakeDrafts(drafts, combinedItems, products, mergeMode)
    : null;

  function applyMerge() {
    if (!preview || preview.matchedCount === 0) {
      toast.error("لا توجد أصناف مطابقة للدمج");
      return;
    }
    onApplyMerge(preview.merged);
    toast.success(
      `تم دمج ${preview.matchedCount} صنف بنجاح${preview.skippedCount ? ` (تُجاهِل ${preview.skippedCount} غير مطابق)` : ""}`,
    );
    setLoadedFiles([]);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir="rtl"
        className="flex max-w-xl max-h-[min(88dvh,calc(100dvh-1.5rem))] flex-col gap-0 overflow-hidden p-0"
      >
        <DialogHeader className="shrink-0 border-b px-5 py-4">
          <DialogTitle className="flex items-center gap-2">
            <Merge className="size-4 text-primary" />
            <span>دمج جرد عدة أجهزة / موظفين</span>
          </DialogTitle>
          <DialogDescription>
            قسّم المستودع على أكثر من هاتف أو موظف ثم صدّر مسودة كل جهاز وادمجها هنا قبل الاعتماد
            النهائي.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Export section */}
          <div className="rounded-lg border bg-muted/30 p-3.5 space-y-3">
            <div className="text-sm font-semibold">1. تصدير مسودة هذا الجهاز</div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1 space-y-1">
                <Label htmlFor="merge-counter-name" className="text-xs">
                  اسم الموظف / القسم (اختياري)
                </Label>
                <Input
                  id="merge-counter-name"
                  placeholder="مثال: أحمد — الرفوف A1-A5"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                />
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={exportCurrentDraft}
                disabled={pendingCount === 0}
              >
                <Download className="size-4" />
                تصدير ({pendingCount})
              </Button>
            </div>
          </div>

          {/* Import & merge section */}
          <div className="rounded-lg border p-3.5 space-y-3">
            <div className="text-sm font-semibold">2. استيراد ودمج ملفات الأجهزة الأخرى</div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-44 flex-1 space-y-1">
                <Label className="text-xs">طريقة دمج الأصناف المكررة</Label>
                <Select
                  value={mergeMode}
                  onValueChange={(v) => setMergeMode(v as StocktakeMergeMode)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sum">جمع الكميات (لمناطق مختلفة من المستودع)</SelectItem>
                    <SelectItem value="max">اعتماد الكمية الأكبر</SelectItem>
                    <SelectItem value="replace">استبدال بالملف المستورد</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                multiple
                className="hidden"
                onChange={(e) => {
                  void handleFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}>
                <Upload className="size-4" />
                اختيار ملفات جلسة
              </Button>
            </div>

            {loadedFiles.length > 0 && (
              <div className="space-y-1.5">
                {loadedFiles.map((file, idx) => (
                  <div
                    key={`${file.fileName}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-1.5 text-xs"
                  >
                    <span className="truncate font-medium">
                      {file.fileName}
                      {file.exportedBy ? ` · ${file.exportedBy}` : ""}
                    </span>
                    <span className="shrink-0 text-muted-foreground">{file.items.length} صنف</span>
                  </div>
                ))}
                {preview && (
                  <p className="pt-1 text-xs font-medium text-primary">
                    جاهز للدمج: {preview.matchedCount} سطر مطابق
                    {preview.skippedCount > 0 ? ` · ${preview.skippedCount} غير مطابق` : ""}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="shrink-0 flex-row justify-end gap-2 border-t px-5 py-3">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            إلغاء
          </Button>
          <Button
            type="button"
            disabled={!preview || preview.matchedCount === 0}
            onClick={applyMerge}
          >
            <Merge className="size-4" />
            تطبيق الدمج في المسودة
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

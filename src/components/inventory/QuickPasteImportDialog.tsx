import { useMemo, useState } from "react";
import { Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import type { Category, Unit, Warehouse } from "@/hooks/use-inventory";
import { supabase } from "@/integrations/supabase/client";
import { enqueueRpc, sendOrQueueRpc } from "@/lib/offline/rpc-queue";
import { FIXED_UNITS, calculateAllUnitBalances, mergeSystemUnits } from "@/lib/product-units";
import {
  buildInitialInventoryTemplateCsv,
  parsePastedInventoryTable,
  type ExistingProductLookup,
} from "@/lib/quick-import";
import { useAuth } from "@/lib/use-auth";
import { errorMessage, isMissingFunction } from "@/lib/utils";

interface QuickPasteImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: Category[];
  warehouses: Warehouse[];
  units: Unit[];
  products: readonly ExistingProductLookup[];
  onImported: () => void;
}

export function QuickPasteImportDialog({
  open,
  onOpenChange,
  categories = [],
  warehouses = [],
  units = [],
  products = [],
  onImported,
}: QuickPasteImportDialogProps) {
  const { canAction, canField } = useAuth();
  const [rawText, setRawText] = useState("");
  const [defaultCategoryId, setDefaultCategoryId] = useState(categories[0]?.id ?? "");
  const [defaultWarehouseId, setDefaultWarehouseId] = useState(warehouses[0]?.id ?? "");
  const systemUnits = useMemo(() => mergeSystemUnits(units), [units]);
  const [defaultUnit, setDefaultUnit] = useState(units[0]?.name ?? FIXED_UNITS[0].name);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const effectiveCategory = defaultCategoryId || categories[0]?.id || "";
  const effectiveWarehouse = defaultWarehouseId || warehouses[0]?.id || "";

  const previewRows = useMemo(
    () =>
      parsePastedInventoryTable(rawText, {
        categories,
        warehouses,
        products,
        defaultCategoryId: effectiveCategory,
        defaultWarehouseId: effectiveWarehouse,
        defaultUnit: defaultUnit || "حبة",
      }),
    [rawText, categories, warehouses, products, effectiveCategory, effectiveWarehouse, defaultUnit],
  );

  const validRows = useMemo(() => previewRows.filter((r) => !r.error), [previewRows]);
  const errorCount = previewRows.length - validRows.length;

  function downloadTemplate() {
    const csv = buildInitialInventoryTemplateCsv({
      categoryName: categories.find((c) => c.id === effectiveCategory)?.name,
      warehouseName: warehouses.find((w) => w.id === effectiveWarehouse)?.name,
      unitName: defaultUnit || "حبة",
    });
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `قالب-الادخال-الاولي-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    toast.success("تم تحميل قالب الإدخال الأولي (متوافق مع Excel)");
  }

  async function runImport() {
    if (importing || validRows.length === 0) return;
    if (!canAction("inventory.create") && !canAction("inventory.edit")) {
      toast.error("ليس لديك صلاحية استيراد الأصناف");
      return;
    }
    const canAdjustBalance = canField("quantity") && canAction("stocktake.adjust");
    setImporting(true);
    setProgress({ done: 0, total: validRows.length });

    let created = 0;
    let updated = 0;
    let queued = 0;
    let failed = 0;

    for (let i = 0; i < validRows.length; i++) {
      const row = validRows[i]!;
      const isUpdate = Boolean(row.existingProductId);
      if (isUpdate && !canAction("inventory.edit")) {
        failed++;
        setProgress({ done: i + 1, total: validRows.length });
        continue;
      }
      if (!isUpdate && !canAction("inventory.create")) {
        failed++;
        setProgress({ done: i + 1, total: validRows.length });
        continue;
      }

      const entryQty = row.openingQty !== null && row.openingQty > 0 ? row.openingQty : 0;
      const calc = calculateAllUnitBalances(
        entryQty,
        row.unit || FIXED_UNITS[0].name,
        systemUnits,
      );
      const savedUnit = !isUpdate && calc.entry_factor > 1 ? FIXED_UNITS[0].name : calc.entry_unit;

      const payload: Record<string, unknown> = {
        name: row.name,
        ...(isUpdate ? {} : { unit: savedUnit }),
        ...(canField("barcode") && row.barcode ? { barcode: row.barcode } : {}),
        ...(canField("code") && row.code ? { code: row.code } : {}),
        ...(canField("category_id") && row.categoryId ? { category_id: row.categoryId } : {}),
        ...(canField("warehouse_id") && row.warehouseId ? { warehouse_id: row.warehouseId } : {}),
        ...(canField("shelf") && row.shelf ? { shelf: row.shelf } : {}),
        ...(canField("price") && row.price !== null && canAction("prices.update")
          ? { price: row.price }
          : !isUpdate && canField("price") && row.price !== null
            ? { price: row.price }
            : {}),
        ...(canField("cost") && row.cost !== null && (canAction("prices.update") || !isUpdate)
          ? { cost: row.cost }
          : {}),
        ...(canField("price_wholesale") &&
        row.priceWholesale !== null &&
        (canAction("prices.update") || !isUpdate)
          ? { price_wholesale: row.priceWholesale }
          : {}),
        ...(canField("price_half") &&
        row.priceHalf !== null &&
        (canAction("prices.update") || !isUpdate)
          ? { price_half: row.priceHalf }
          : {}),
        ...(canField("price_bulk") &&
        row.priceBulk !== null &&
        (canAction("prices.update") || !isUpdate)
          ? { price_bulk: row.priceBulk }
          : {}),
      };

      const openingBalances =
        canAdjustBalance && row.warehouseId && calc.base_quantity > 0
          ? [
              {
                warehouse_id: row.warehouseId,
                quantity: calc.base_quantity,
                shelf: canField("shelf") ? row.shelf : "",
                entry_unit: calc.entry_unit,
                entry_quantity: calc.entry_quantity,
                entry_factor: calc.entry_factor,
                unit_balances: calc.units.map((u) => ({
                  unit_name: u.unit_name,
                  factor: u.factor,
                  balance: u.balance,
                })),
              },
            ]
          : [];

      const operationId = crypto.randomUUID();
      const productId = row.existingProductId ?? crypto.randomUUID();
      try {
        const result = await sendOrQueueRpc(
          {
            id: operationId,
            name: "save_product_offline",
            args: {
              _operation_id: operationId,
              _id: productId,
              _product: payload,
              _attributes: {},
              _balances: [],
            } as never,
          },
          () =>
            supabase.rpc("save_product_offline", {
              _operation_id: operationId,
              _id: productId,
              _product: payload,
              _attributes: {},
              _balances: [],
            } as never),
        );
        if (openingBalances.length > 0) {
          const balOpId = crypto.randomUUID();
          if (result === "queued") {
            await enqueueRpc({
              id: balOpId,
              name: "save_product_opening_balances_offline",
              args: {
                _operation_id: balOpId,
                _product: productId,
                _balances: openingBalances,
              } as never,
            });
          } else {
            const { error: balError } = await supabase.rpc("save_product_opening_balances", {
              _product: productId,
              _balances: openingBalances,
            } as never);
            if (isMissingFunction(balError)) {
              const legacy = await supabase.rpc("set_initial_stocks", {
                _product: productId,
                _balances: openingBalances.map((b) => ({
                  warehouse_id: b.warehouse_id,
                  quantity: b.quantity,
                })),
              } as never);
              if (legacy.error) throw new Error(legacy.error.message);
            } else if (balError) {
              throw new Error(errorMessage(balError));
            }
          }
        }
        if (result === "queued") queued++;
        else if (isUpdate) updated++;
        else created++;
      } catch (err) {
        failed++;
        if (failed === 1) toast.error(`خطأ في صف ${row.rowNumber}: ${errorMessage(err)}`);
      }
      setProgress({ done: i + 1, total: validRows.length });
    }

    setImporting(false);
    setProgress(null);
    if (created || updated || queued) {
      toast.success(
        `تم الاستيراد: جديد ${created} · محدّث ${updated}${queued ? ` · للمزامنة ${queued}` : ""}${failed ? ` · فشل ${failed}` : ""}`,
      );
      setRawText("");
      onImported();
      if (!failed) onOpenChange(false);
    } else if (failed) {
      toast.error(`تعذر استيراد ${failed} صف`);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir="rtl"
        className="flex max-w-4xl max-h-[min(88dvh,calc(100dvh-1.5rem))] flex-col gap-0 overflow-hidden p-0"
      >
        <DialogHeader className="shrink-0 border-b px-5 py-4">
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="size-4 text-primary" />
            <span>استيراد سريع بالنسخ واللصق من Excel + قالب جاهز</span>
          </DialogTitle>
          <DialogDescription>
            حمّل القالب العربي الجاهز أو انسخ الصفوف مباشرة من Excel والصقها أدناه لإضافة الأصناف
            وأرصدتها الافتتاحية دفعة واحدة.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-muted/30 p-3">
            <div className="min-w-36 flex-1 space-y-1">
              <Label className="text-xs">الفئة الافتراضية</Label>
              <Select value={effectiveCategory} onValueChange={setDefaultCategoryId}>
                <SelectTrigger className="h-9 bg-card">
                  <SelectValue placeholder="اختر" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-36 flex-1 space-y-1">
              <Label className="text-xs">المستودع الافتراضي</Label>
              <Select value={effectiveWarehouse} onValueChange={setDefaultWarehouseId}>
                <SelectTrigger className="h-9 bg-card">
                  <SelectValue placeholder="اختر" />
                </SelectTrigger>
                <SelectContent>
                  {warehouses.map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-28 flex-1 space-y-1">
              <Label className="text-xs">الوحدة الافتراضية</Label>
              <Select value={defaultUnit} onValueChange={setDefaultUnit}>
                <SelectTrigger className="h-9 bg-card">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {systemUnits.map((u) => (
                    <SelectItem key={u.name} value={u.name}>
                      {u.name}
                      {Number(u.factor) > 1 ? ` (${Number(u.factor)})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button type="button" variant="outline" onClick={downloadTemplate}>
              <Download className="size-4" />
              تحميل قالب Excel/CSV
            </Button>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="quick-paste-textarea">
              الصق جدول Excel هنا (الأعمدة التلقائية بدون عناوين: الاسم · الباركود · السعر · التكلفة
              · الكمية · الرف)
            </Label>
            <Textarea
              id="quick-paste-textarea"
              rows={5}
              dir="rtl"
              placeholder={
                "مثال:\nسكر أبيض 5 كجم\t628100001\t2200\t1800\t25\tA1\nشاي أحمر\t628100002\t950\t750\t40\tB2"
              }
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              className="font-mono text-xs"
            />
          </div>

          {previewRows.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="secondary">الإجمالي: {previewRows.length}</Badge>
                <Badge className="bg-success-soft text-success hover:bg-success-soft">
                  صالح للاستيراد: {validRows.length}
                </Badge>
                {errorCount > 0 && <Badge variant="destructive">أخطاء: {errorCount}</Badge>}
              </div>
              <div className="max-h-60 overflow-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10">#</TableHead>
                      <TableHead>الحالة</TableHead>
                      <TableHead>الاسم</TableHead>
                      <TableHead>الباركود</TableHead>
                      <TableHead>السعر</TableHead>
                      <TableHead>التكلفة</TableHead>
                      <TableHead>الكمية</TableHead>
                      <TableHead>الرف</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {previewRows.slice(0, 100).map((row) => (
                      <TableRow
                        key={row.rowNumber}
                        className={row.error ? "bg-danger-soft/40" : ""}
                      >
                        <TableCell className="text-xs text-muted-foreground">
                          {row.rowNumber}
                        </TableCell>
                        <TableCell className="text-xs">
                          {row.error ? (
                            <span className="font-semibold text-destructive">{row.error}</span>
                          ) : row.existingProductId ? (
                            <Badge variant="outline">تحديث</Badge>
                          ) : (
                            <Badge variant="secondary">جديد</Badge>
                          )}
                        </TableCell>
                        <TableCell className="font-medium">{row.name || "—"}</TableCell>
                        <TableCell dir="ltr" className="text-xs">
                          {row.barcode || "—"}
                        </TableCell>
                        <TableCell className="tabular-nums">{row.price ?? "—"}</TableCell>
                        <TableCell className="tabular-nums">{row.cost ?? "—"}</TableCell>
                        <TableCell className="tabular-nums">{row.openingQty ?? "—"}</TableCell>
                        <TableCell>{row.shelf || "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="shrink-0 flex-row items-center justify-between gap-2 border-t px-5 py-3">
          <div className="text-xs text-muted-foreground">
            {progress ? `جاري الاستيراد: ${progress.done} من ${progress.total}...` : ""}
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={importing}
              onClick={() => onOpenChange(false)}
            >
              إلغاء
            </Button>
            <Button
              type="button"
              disabled={importing || validRows.length === 0}
              onClick={() => void runImport()}
            >
              {importing ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Upload className="size-4" />
              )}
              استيراد {validRows.length} صنف
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

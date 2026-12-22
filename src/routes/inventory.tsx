import { useScannerSettings } from "@/hooks/use-scanner-settings";
import { warehouseStockScope } from "@/lib/stock-status";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { catalogMatcher } from "@/lib/catalog-search";
import { useCallback, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Search,
  Plus,
  Loader2,
  Pencil,
  Upload,
  Download,
  FileText,
  Tags,
  Package,
  AlertTriangle,
  Clock,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { ExpiryBadge } from "@/components/ExpiryBadge";
import { AppShell } from "@/components/AppShell";
import { BarcodeScanner } from "@/components/BarcodeScanner";
import { ProductDialog } from "@/components/ProductDialog";
import { useInventory, type Product } from "@/hooks/use-inventory";
import { useAuth } from "@/lib/use-auth";

import { PRICE_TIERS, findByCode, num, str, writeSheet } from "@/lib/inventory-utils";
import {
  matchesImportValue,
  writeInventoryImport,
  type ImportProgress,
} from "@/lib/inventory-import";
import { readInventorySheet } from "@/lib/inventory-sheet";
import type { TablesInsert } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const Route = createFileRoute("/inventory")({
  validateSearch: (s: Record<string, unknown>) => ({
    q: typeof s["q"] === "string" ? (s["q"] as string) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "الأصناف والمخزون | نظام المخزون الذكي" },
      {
        name: "description",
        content: "إدارة الأصناف: الأكواد، الباركود، الفئات، المستودعات، الأسعار والصور.",
      },
      { property: "og:title", content: "الأصناف والمخزون | نظام المخزون الذكي" },
      { property: "og:description", content: "بحث ذكي وماسح باركود واستيراد وتصدير Excel." },

      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: InventoryPage,
});

const ALL = "__all";
const PAGE_SIZE = 50;

function InventoryPage() {
  const inv = useInventory();
  const { products, warehouses, categories, qty, stock, minimums, loading, categoryName } = inv;
  const { canAction, canField, canPage } = useAuth();
  const search = Route.useSearch();
  const [q, setQ] = useState(search.q ?? "");
  const [page, setPage] = useState(1);
  const [cat, setCat] = useState(ALL);
  const [wh, setWh] = useState(ALL);
  const [missingOnly, setMissingOnly] = useState(false);
  const [availability, setAvailability] = useState("all");
  const canQuantity = canField("quantity");
  const canMinimum = canQuantity && canField("reorder_level");
  const activeWarehouse = wh === ALL ? undefined : wh;
  const stockScope = useMemo(
    () => warehouseStockScope(activeWarehouse, stock, minimums),
    [activeWarehouse, stock, minimums],
  );
  const [dialog, setDialog] = useState<{
    open: boolean;
    product?: Product | null;
    barcode?: string;
  }>({ open: false });
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<ImportProgress | null>(null);
  const [importError, setImportError] = useState("");
  const [unchangedCount, setUnchangedCount] = useState(0);
  const [preview, setPreview] = useState<{
    catalog: Product[];
    entries: {
      rowNumber: number;
      productId: string | undefined;
      values: TablesInsert<"products">;
      quantity: string;
      unchanged: boolean;
    }[];
    warnings: string[];
  } | null>(null);
  const importBusy = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const missingFields = useMemo(
    () => (["barcode", "cost", "price", "category_id", "supplier"] as const).filter(canField),
    [canField],
  );
  const missingCount = products.filter((p) => missingFields.some((field) => !p[field])).length;
  const activeAvailability =
    (availability === "low" && !canMinimum) || !canQuantity ? "all" : availability;
  const filtered = useMemo(() => {
    const match = catalogMatcher(products, q, true);
    return products.filter((p) => {
      if (
        (!missingOnly || missingFields.some((field) => !p[field])) &&
        (cat === ALL || p.category_id === cat) &&
        stockScope.includes(p) &&
        match(p)
      ) {
        if (activeAvailability === "all") return true;
        const available = qty(p.id, activeWarehouse);
        if (activeAvailability === "out") return available <= 0;
        if (activeAvailability === "in") return available > 0;
        const limit = stockScope.threshold(p);
        return limit > 0 && available <= limit;
      }
      return false;
    });
  }, [
    products,
    q,
    cat,
    missingOnly,
    missingFields,
    qty,
    stockScope,
    activeAvailability,
    activeWarehouse,
  ]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibleProducts = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const lowCount = canMinimum
    ? filtered.filter((p) => {
        const threshold = stockScope.threshold(p);
        return threshold > 0 && qty(p.id, activeWarehouse) <= threshold;
      }).length
    : 0;
  function resetFilters() {
    setQ("");
    setCat(ALL);
    setWh(ALL);
    setMissingOnly(false);
    setAvailability("all");
    setPage(1);
  }

  const scanMode = useScannerSettings("/inventory");

  const onScan = useCallback(
    (code: string) => {
      const mode = scanMode();
      if (mode === "handled") return;
      if (mode === "search") {
        setQ(code);
        setPage(1);
        return;
      }
      setQ(code);
      setPage(1);
      const found = findByCode(products, code);
      if (!found) {
        if (canAction("inventory.create")) setDialog({ open: true, barcode: code });
        else toast.info("الصنف غير مسجل");
      }
    },
    [products, canAction, scanMode],
  );

  async function exportExcel() {
    await writeSheet(
      filtered.map((p) =>
        Object.fromEntries(
          Object.entries({
            الكود: p.code,
            الاسم: p.name,
            الوصف: p.description ?? "",
            الموديل: p.model_no ?? "",
            الباركود: p.barcode ?? "",
            "الباركود الخاص": p.custom_barcode ?? "",
            الفئة: categoryName(p.category_id),
            المورد: p.supplier ?? "",
            الرف: p.shelf ?? "",
            الوحدة: p.unit,
            "الوحدة الكبرى": p.major_unit ?? "",
            "سعة العبوة": p.pack_capacity,
            التكلفة: p.cost,
            ...Object.fromEntries(PRICE_TIERS.map((t) => [t.label, p[t.key]])),
            ...Object.fromEntries(warehouses.map((w) => [w.name, qty(p.id, w.id)])),
            الإجمالي: qty(p.id),
          }).filter(([label]) => {
            const keys: Record<string, string> = {
              الكود: "code",
              الاسم: "name",
              الوصف: "description",
              الموديل: "model_no",
              الباركود: "barcode",
              "الباركود الخاص": "custom_barcode",
              الفئة: "category_id",
              المورد: "supplier",
              الرف: "shelf",
              الوحدة: "unit",
              "الوحدة الكبرى": "major_unit",
              "سعة العبوة": "pack_capacity",
              التكلفة: "cost",
            };
            return canField(
              keys[label] ?? PRICE_TIERS.find((t) => t.label === label)?.key ?? "quantity",
            );
          }),
        ),
      ),
      `الأصناف-${new Date().toISOString().slice(0, 10)}.xlsx`,
    );
  }

  /** Maximum number of rows we’ll process in one import. */
  const MAX_IMPORT_ROWS = 1_000;

  async function importExcel(file?: File) {
    if (!file || importBusy.current) return;
    importBusy.current = true;
    setImporting(true);
    setImportProgress(null);
    setImportError("");
    setUnchangedCount(0);

    try {
      const rows = await readInventorySheet(file);
      if (rows.length > MAX_IMPORT_ROWS)
        throw new Error(
          `الملف يحتوي على ${rows.length} صف. الحد الأقصى ${MAX_IMPORT_ROWS} صف لكل ملف.`,
        );
      const categoryIds = new Map(categories.map((category) => [category.name, category.id]));
      const barcodeIndex = new Map(products.filter((p) => p.barcode).map((p) => [p.barcode, p]));
      const codeIndex = new Map(products.map((p) => [p.code, p]));
      const seenCodes = new Set<string>();
      const targets = new Set<string>();
      const warnings: string[] = [];
      const seenBarcodes = new Set<string>();
      let unchanged = 0;
      const prepared = rows.flatMap((r, index) => {
        const name = str(r["الاسم"]);
        if (!name) {
          warnings.push(`الصف ${index + 2}: تم تجاهله لغياب الاسم`);
          return [];
        }
        const numeric = (label: string) => {
          const value = str(r[label]).replace(/,/g, "");
          if (value && (!Number.isFinite(Number(value)) || Number(value) < 0))
            throw new Error(`الصف ${index + 2}: قيمة ${label} غير صالحة`);
          return num(value);
        };
        const catName = str(r["الفئة"]);
        const row = {
          name,
          description: str(r["الوصف"]) || null,
          model_no: str(r["الموديل"]) || null,
          barcode: str(r["الباركود"]) || null,
          category_id: categoryIds.get(catName) ?? null,
          shelf: str(r["الرف"]) || null,
          unit: str(r["الوحدة"]) || "حبة",
          major_unit: str(r["الوحدة الكبرى"]) || null,
          pack_capacity: numeric("سعة العبوة") || 1,
          cost: numeric("التكلفة"),
          supplier: str(r["المورد"]) || null,
          ...Object.fromEntries(PRICE_TIERS.map((t) => [t.key, numeric(t.label)])),
        };
        if (row.barcode) {
          if (seenBarcodes.has(row.barcode))
            throw new Error(
              `الباركود ${row.barcode} مكرر في الملف. صحح الصف ${index + 2} قبل الاستيراد.`,
            );
          seenBarcodes.add(row.barcode);
        }
        const byBarcode = row.barcode ? barcodeIndex.get(row.barcode) : undefined;
        const code = str(r["الكود"]);
        const byCode = code ? codeIndex.get(code) : undefined;
        if (code && seenCodes.has(code)) throw new Error(`الكود ${code} مكرر في الصف ${index + 2}`);
        if (code) seenCodes.add(code);
        if (byCode && byBarcode && byCode.id !== byBarcode.id)
          throw new Error(`الصف ${index + 2}: الكود والباركود يشيران لصنفين مختلفين`);
        const existing = byBarcode ?? byCode;
        if (existing && targets.has(existing.id))
          throw new Error(`الصف ${index + 2}: الصنف نفسه مستهدف مرتين`);
        if (existing) targets.add(existing.id);
        if (catName && !row.category_id)
          warnings.push(`الصف ${index + 2}: فئة غير معروفة (${catName}) لن تُحفظ`);
        const labels: Record<string, string> = {
          pack_capacity: "سعة العبوة",
          unit: "الوحدة",
          cost: "التكلفة",
          ...Object.fromEntries(PRICE_TIERS.map((t) => [t.key, t.label])),
        };
        const allowedRow = Object.fromEntries(
          Object.entries(row).filter(
            ([k]) =>
              (!existing ||
                (row[k as keyof typeof row] != null && (!labels[k] || !!str(r[labels[k]])))) &&
              canField(k) &&
              (!["cost", ...PRICE_TIERS.map((t) => t.key)].includes(k) ||
                canAction("prices.update")),
          ),
        );
        if (!existing && !allowedRow["name"])
          throw new Error("لا تملك صلاحية استيراد أسماء الأصناف.");
        const same =
          !!existing &&
          Object.entries(allowedRow).every(([key, value]) =>
            matchesImportValue(existing[key as keyof Product], value),
          );
        if (same) unchanged++;
        const quantity = canField("quantity")
          ? [...new Set(["الكمية", "الإجمالي", ...warehouses.map((w) => w.name)])]
              .filter((k) => str(r[k]))
              .map((k) => `${k}: ${str(r[k])}`)
              .join("، ")
          : "";
        return [
          {
            rowNumber: index + 2,
            quantity,
            unchanged: same,
            productId: existing?.id,
            values: allowedRow as TablesInsert<"products">,
          },
        ];
      });
      setUnchangedCount(unchanged);
      if (!prepared.length && !unchanged)
        throw new Error("لم يُعثر على أصناف. تحقق من وجود عمود الاسم في الورقة الأولى.");
      setPreview({ entries: prepared, catalog: products, warnings });
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "تعذرت قراءة الملف");
    } finally {
      importBusy.current = false;
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }
  async function confirmImport() {
    if (!preview || importBusy.current || !canAction("inventory.import")) return;
    if (products !== preview.catalog) {
      setPreview(null);
      setImportError("تغيرت بيانات المخزون. اختر الملف مجددًا لمراجعة التغييرات.");
      return;
    }
    const prepared = preview.entries.filter((row) => !row.unchanged);
    const unchanged = unchangedCount;
    setPreview(null);
    importBusy.current = true;
    setImporting(true);
    let finishProductImport: (() => void) | undefined;
    try {
      if (prepared.length) finishProductImport = inv.beginProductImport();
      const { added, updated } = await writeInventoryImport(prepared, {
        insert: (batch, signal) => supabase.from("products").insert(batch).abortSignal(signal),
        update: (id, values, signal) =>
          supabase
            .from("products")
            .update(values, { count: "exact" })
            .eq("id", id)
            .abortSignal(signal),
        onProgress: setImportProgress,
      });
      toast.success(`تمت إضافة ${added} وتحديث ${updated} صنف، و${unchanged} دون تغيير`);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "تعذّر استيراد الملف.");
    } finally {
      finishProductImport?.();
      importBusy.current = false;
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <AppShell title="الأصناف والمخزون">
      <div className="space-y-5">
        {preview && (
          <Dialog
            open
            onOpenChange={(open) => {
              if (!open) setPreview(null);
            }}
          >
            <DialogContent className="sm:max-w-4xl" dir="rtl">
              <DialogTitle>مراجعة استيراد الأصناف</DialogTitle>
              <DialogDescription>
                جديد: {preview.entries.filter((e) => !e.productId).length} · تحديث:{" "}
                {preview.entries.filter((e) => e.productId && !e.unchanged).length} · دون تغيير:{" "}
                {unchangedCount}. الكميات للمعاينة فقط ولا تعدّل أرصدة المستودعات. الخلايا الفارغة لا
                تمسح البيانات الحالية.
              </DialogDescription>
              {!!preview.warnings.length && (
                <details className="max-h-24 overflow-auto">
                  <summary>تنبيهات ({preview.warnings.length})</summary>
                  {preview.warnings.map((w) => (
                    <p key={w}>{w}</p>
                  ))}
                </details>
              )}
              <div className="max-h-[45vh] overflow-auto">
                <table className="w-full text-start text-sm">
                  <thead className="sticky top-0 bg-card">
                    <tr>
                      {["الصف", "الصنف", "الإجراء", "الأسعار في الملف", "الكميات"].map((h) => (
                        <th key={h} className="p-2 text-start">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.entries.map((e) => (
                      <tr className="border-t" key={e.rowNumber}>
                        <td>{e.rowNumber}</td>
                        <td>
                          {e.values.name} <bdi>{e.values.barcode}</bdi>
                        </td>
                        <td>{e.unchanged ? "دون تغيير" : e.productId ? "تحديث" : "إضافة"}</td>
                        <td>
                          {[{ key: "cost" as const, label: "التكلفة" }, ...PRICE_TIERS]
                            .filter((t) => e.values[t.key] != null)
                            .map((t) => `${t.label}: ${e.values[t.key]}`)
                            .join("، ") || "—"}
                        </td>
                        <td>{e.quantity || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setPreview(null)}>
                  إلغاء
                </Button>
                <Button
                  onClick={confirmImport}
                  disabled={loading || importing || !canAction("inventory.import")}
                >
                  تأكيد الاستيراد
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
        {importError && (
          <p role="alert" className="text-sm text-destructive">
            {importError}
          </p>
        )}
        {importing && !importProgress && (
          <p role="status" className="text-sm text-muted-foreground">
            جارٍ قراءة الملف والتحقق من الأصناف قبل الحفظ…
          </p>
        )}
        {importProgress && !importError && (
          <p role="status" className="text-sm text-muted-foreground">
            الاستيراد: إضافة {importProgress.added} وتحديث {importProgress.updated} من{" "}
            {importProgress.total} صنف للحفظ · دون تغيير: {unchangedCount}
          </p>
        )}

        {/* Header with search and actions */}
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
          <div className="flex flex-col lg:flex-row gap-3 w-full lg:w-auto">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <Input
                className="pr-10 h-11 bg-card"
                placeholder="ابحث بالاسم أو الكود أو الباركود…"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <BarcodeScanner onDetected={onScan} />
          </div>
          <div className="flex flex-wrap gap-2 w-full lg:w-auto lg:justify-end">
            {canAction("inventory.create") && (
              <Button onClick={() => setDialog({ open: true })}>
                <Plus className="mr-2 size-4" /> صنف جديد
              </Button>
            )}
            {canAction("inventory.import") && (
              <div className="relative">
                <input
                  ref={fileRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  disabled={importing || loading}
                  onChange={(e) => importExcel(e.target.files?.[0])}
                />
                <Button
                  variant="outline"
                  onClick={() => fileRef.current?.click()}
                  disabled={importing || loading}
                >
                  {importing ? (
                    <>
                      <Loader2 className="mr-2 size-4 animate-spin" />
                      {importProgress
                        ? `${importProgress.added + importProgress.updated} / ${importProgress.total}`
                        : "جاري قراءة الملف…"}
                    </>
                  ) : (
                    <>
                      <Upload className="mr-2 size-4" />
                      استيراد
                    </>
                  )}
                </Button>
              </div>
            )}
            {canAction("inventory.export") && (
              <Button variant="outline" onClick={exportExcel}>
                <Download className="mr-2 size-4" /> تصدير
              </Button>
            )}
            {canPage("catalog") && (
              <Button variant="outline" asChild>
                <Link to="/catalog">
                  <FileText className="mr-2 size-4" /> كتالوج PDF
                </Link>
              </Button>
            )}
            {canPage("labels") && (
              <Button variant="outline" asChild>
                <Link to="/labels">
                  <Tags className="mr-2 size-4" /> ملصقات
                </Link>
              </Button>
            )}
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3 border-b border-border pb-3">
          <Select
            value={cat}
            onValueChange={(value) => {
              setCat(value);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full sm:w-48 bg-card border-input">
              <SelectValue placeholder="كل الفئات" />
            </SelectTrigger>
            <SelectContent side="bottom">
              <SelectItem value={ALL}>كل الفئات</SelectItem>
              {categories.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={wh}
            onValueChange={(value) => {
              setWh(value);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full sm:w-48 bg-card border-input">
              <SelectValue placeholder="كل المستودعات" />
            </SelectTrigger>
            <SelectContent side="bottom">
              <SelectItem value={ALL}>كل المستودعات</SelectItem>
              {warehouses.map((w) => (
                <SelectItem key={w.id} value={w.id}>
                  {w.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {canQuantity && (
            <Select
              value={activeAvailability}
              onValueChange={(value) => {
                setAvailability(value);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="حالة توفر الأصناف" className="w-full sm:w-44 bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">كل حالات التوفر</SelectItem>
                <SelectItem value="in">متوفر</SelectItem>
                <SelectItem value="out">نفد من المخزون</SelectItem>
                {canMinimum && <SelectItem value="low">عند حد الطلب أو أقل</SelectItem>}
              </SelectContent>
            </Select>
          )}
          {(q || cat !== ALL || wh !== ALL || missingOnly || activeAvailability !== "all") && (
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              مسح التصفية
            </Button>
          )}
          <span className="text-sm text-muted-foreground" role="status">
            {filtered.length} صنف مطابق
          </span>
          <div className="flex-1" />
          {lowCount > 0 && (
            <Badge variant="destructive" className="flex items-center gap-1 px-3 py-2 text-sm">
              <AlertTriangle className="size-4" />
              {lowCount} صنف تحت حد الطلب
            </Badge>
          )}
          {missingCount > 0 && (
            <Button
              variant={missingOnly ? "default" : "outline"}
              size="sm"
              onClick={() => {
                setMissingOnly(!missingOnly);
                setPage(1);
              }}
              className="flex items-center gap-1 px-3 py-2 text-sm border-amber-200 bg-amber-50/50 text-amber-800 hover:bg-amber-100"
            >
              <AlertTriangle className="size-4" />
              {missingCount} صنف ناقص البيانات
            </Button>
          )}
        </div>

        {/* Inventory table */}
        {loading ? (
          <div className="flex min-h-[300px] items-center justify-center">
            <Loader2 className="size-8 animate-spin text-primary" />
          </div>
        ) : (
          <div
            className="rounded-xl border shadow-sm overflow-x-auto"
            tabIndex={0}
            role="region"
            aria-label="جدول الأصناف"
          >
            <table className="w-full text-sm">
              <thead className="bg-muted/50 border-b">
                <tr>
                  <th className="p-4 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    الصنف
                  </th>
                  {(canField("code") || canField("barcode") || canField("custom_barcode")) && (
                    <th className="p-4 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      الكود / الباركود
                    </th>
                  )}
                  {(canField("category_id") || canField("shelf")) && (
                    <th className="p-4 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      الفئة / الرف
                    </th>
                  )}
                  {canField("price") && (
                    <th className="p-4 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      سعر التجزئة
                    </th>
                  )}
                  {canField("quantity") &&
                    warehouses.map((w) => (
                      <th
                        key={w.id}
                        className="p-4 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider whitespace-nowrap"
                      >
                        {w.name}
                      </th>
                    ))}
                  {canField("quantity") && (
                    <th className="p-4 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      الإجمالي
                    </th>
                  )}
                  {canAction("inventory.edit") && <th className="p-4 text-right w-12"></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {visibleProducts.map((p) => {
                  const total = qty(p.id);
                  const low = Number(p.reorder_level) > 0 && total <= Number(p.reorder_level);
                  return (
                    <tr
                      key={p.id}
                      className={cn(
                        "border-b hover:bg-muted/30 transition-colors",
                        low && "bg-amber-50/50",
                      )}
                    >
                      <td className="p-4">
                        <div className="flex items-start gap-3 min-w-48 max-w-sm">
                          {canField("image_url") &&
                            (p.image_url ? (
                              <img
                                src={p.image_url}
                                alt=""
                                loading="lazy"
                                className="size-10 shrink-0 rounded-md object-cover border border-border"
                              />
                            ) : (
                              <div className="size-10 shrink-0 rounded-md bg-muted grid place-items-center border border-border">
                                <Package className="size-4.5 text-muted-foreground" />
                              </div>
                            ))}
                          <div className="min-w-0">
                            {canField("name") && (
                              <div className="whitespace-normal [overflow-wrap:anywhere] font-medium leading-relaxed text-foreground">
                                <bdi>{p.name}</bdi>
                              </div>
                            )}
                            {canField("expiry_date") && <ExpiryBadge date={p.expiry_date} />}
                            {missingFields.some((field) => !p[field]) && (
                              <Badge
                                variant="outline"
                                className="ml-1 text-xs border-amber-400 text-amber-600 bg-amber-50/50"
                                title="بيانات ناقصة"
                              >
                                ناقص
                              </Badge>
                            )}
                            <div className="text-xs text-muted-foreground mt-0.5">
                              {p.unit}
                              {p.major_unit
                                ? ` · ${p.major_unit} (${Number(p.pack_capacity)})`
                                : ""}
                              {p.model_no ? ` · ${p.model_no}` : ""}
                            </div>
                          </div>
                        </div>
                      </td>
                      {(canField("code") || canField("barcode") || canField("custom_barcode")) && (
                        <td className="p-4 font-mono text-xs text-muted-foreground dir-ltr">
                          <div className="text-foreground font-medium">{p.code}</div>
                          <div>{p.barcode ?? p.custom_barcode ?? "—"}</div>
                        </td>
                      )}
                      {(canField("category_id") || canField("shelf")) && (
                        <td className="p-4 text-xs text-muted-foreground">
                          {canField("category_id") && (
                            <div className="text-foreground">
                              {categoryName(p.category_id) || "—"}
                            </div>
                          )}
                          <div>{p.shelf ?? "—"}</div>
                        </td>
                      )}
                      {canField("price") && (
                        <td className="p-4 text-right font-mono text-xs">
                          {Number(p.price).toLocaleString()}
                        </td>
                      )}
                      {canField("quantity") &&
                        warehouses.map((w) => (
                          <td key={w.id} className="p-4 text-right font-mono text-xs">
                            {qty(p.id, w.id)}
                          </td>
                        ))}
                      {canField("quantity") && (
                        <td
                          className={cn(
                            "p-4 font-bold text-right",
                            low ? "text-destructive" : "text-foreground",
                          )}
                        >
                          {total}
                          {low && (
                            <Badge
                              variant="outline"
                              className="ml-2 text-xs border-destructive text-destructive"
                            >
                              ناقص
                            </Badge>
                          )}
                        </td>
                      )}
                      {canAction("inventory.edit") && (
                        <td className="p-4">
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => setDialog({ open: true, product: p })}
                            aria-label="تعديل الصنف"
                            className="hover:bg-destructive/10 text-destructive hover:text-destructive"
                          >
                            <Pencil className="size-4" />
                          </Button>
                        </td>
                      )}
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td
                      colSpan={7 + warehouses.length}
                      className="p-12 text-center text-muted-foreground"
                    >
                      <div className="flex flex-col items-center gap-2">
                        <Package className="size-12 opacity-30" />
                        <p className="text-sm">لا توجد أصناف مطابقة</p>
                        {q && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setQ("");
                              setPage(1);
                            }}
                          >
                            مسح البحث
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        {!loading && filtered.length > PAGE_SIZE && (
          <div
            className="flex flex-wrap items-center justify-center gap-3"
            aria-label="صفحات الأصناف"
          >
            <Button
              variant="outline"
              disabled={currentPage === 1}
              onClick={() => setPage(currentPage - 1)}
            >
              السابق
            </Button>
            <span>
              صفحة {currentPage} من {pageCount} · {filtered.length} صنف
            </span>
            <Button
              variant="outline"
              disabled={currentPage === pageCount}
              onClick={() => setPage(currentPage + 1)}
            >
              التالي
            </Button>
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          أعمدة ملف الاستيراد: الاسم، الكود، الباركود، الوصف، الموديل، الفئة، الرف، الوحدة، الوحدة
          الكبرى، سعة العبوة، التكلفة، المورد، {PRICE_TIERS.map((t) => t.label).join("، ")}.
        </p>
        <ProductDialog
          open={dialog.open}
          onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))}
          product={dialog.product}
          barcode={dialog.barcode}
          categories={categories}
          warehouses={warehouses}
          units={inv.units}
          fields={inv.fields}
        />
      </div>
    </AppShell>
  );
}

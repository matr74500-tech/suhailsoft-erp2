import { useConfirmDialog } from "@/components/ConfirmDialog";
import { findVisibleProduct, loadVisibleProducts } from "@/lib/visible-products";
import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Search,
  Plus,
  Trash2,
  Edit,
  Eye,
  UserPlus,
  Phone,
  Mail,
  MapPin,
  CreditCard,
  DollarSign,
  TrendingUp,
  TrendingDown,
  Activity,
  MoreHorizontal,
  Filter,
  Download,
  Upload,
  ChevronLeft,
  ChevronRight,
  Loader2,
  X,
  Check,
  AlertTriangle,
  Clock,
  History,
  Package,
  Box,
  Tag,
  Barcode,
  RotateCcw,
  Save,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/lib/use-auth";
import { useInventory } from "@/hooks/use-inventory";
import { BarcodeLabelModal } from "@/components/BarcodeLabelModal";
import { QuickPasteImportDialog } from "@/components/inventory/QuickPasteImportDialog";
import { FileSpreadsheet } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { branchScoped } from "@/lib/branch-scope";
import type { Tables, TablesUpdate } from "@/integrations/supabase/types";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  TableFooter,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn, errorMessage } from "@/lib/utils";
import { withImportTimeout } from "@/lib/inventory-import";
import { formatNumber } from "@/lib/arabic";
import { formatMoney } from "@/lib/money";
import { useTranslation } from "@/lib/i18n";
import { FIELDS } from "@/lib/permissions";
import { catalogMatcher } from "@/lib/catalog-search";
import {
  assertCsvPreviewCurrent,
  formatInventoryCsv,
  prepareInventoryCsv,
  type CsvEntry,
} from "@/lib/admin-inventory-csv";

export const Route = createFileRoute("/admin/inventory")({
  head: () => ({
    meta: [
      { title: "إدارة المخزون | نظام المخزون الذكي" },
      { name: "description", content: "تعديل وإكمال بيانات الأصناف والمخزون" },

      { property: "og:title", content: "إدارة المخزون | نظام المخزون الذكي" },
      { property: "og:description", content: "تعديل وإكمال بيانات الأصناف والمخزون" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminInventoryPage,
});

type Product = Tables<"products">;
type Category = Tables<"categories">;
type Warehouse = Tables<"warehouses">;
type Stock = Tables<"stock">;
const CSV_FIELD_LABELS: Record<string, string> = Object.fromEntries(FIELDS);

const REQUIRED_FIELDS = [
  { key: "name", label: "الاسم", required: true },
  { key: "code", label: "الكود", required: true },
  { key: "unit", label: "الوحدة", required: true },
  { key: "price", label: "سعر التجزئة", required: true },
  { key: "cost", label: "التكلفة", required: false },
  { key: "price_wholesale", label: "سعر الجملة", required: false },
  { key: "price_half", label: "نصف الجملة", required: false },
  { key: "price_bulk", label: "سعر الكمية", required: false },
  { key: "category_id", label: "الفئة", required: true },
  { key: "warehouse_id", label: "المستودع الافتراضي", required: true },
  { key: "barcode", label: "الباركود", required: false },
  { key: "custom_barcode", label: "باركود مخصص", required: false },
  { key: "reorder_level", label: "حد إعادة الطلب", required: false },
  { key: "reorder_qty", label: "كمية إعادة الطلب", required: false },
  { key: "pack_capacity", label: "سعة العبوة", required: false },
  { key: "major_unit", label: "الوحدة الكبرى", required: false },
  { key: "shelf", label: "الرف", required: false },
  { key: "supplier", label: "المورد", required: false },
  { key: "description", label: "الوصف", required: false },
] as const;

function AdminInventoryPage() {
  const { t } = useTranslation();
  const csvInput = useRef<HTMLInputElement>(null);
  const csvBusy = useRef(false);
  const { confirmAction, confirmDialog } = useConfirmDialog();
  const [csvStatus, setCsvStatus] = useState("");
  const [csvError, setCsvError] = useState("");
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvPreview, setCsvPreview] = useState<{
    entries: CsvEntry[];
    quantitiesIgnored: boolean;
    text: string;
    ownerId: string;
  } | null>(null);
  const { canAction, canField, session } = useAuth();
  const {
    qty,
    loading: inventoryLoading,
    beginProductImport,
    units = [],
    settings,
    reload,
  } = useInventory();
  const canSeeQuantity = canField("quantity");
  const user = session?.user;
  const csvAuth = useRef({ userId: user?.id, canAction, canField });
  csvAuth.current = { userId: user?.id, canAction, canField };
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState<string>("all");
  const [filterWarehouse, setFilterWarehouse] = useState<string>("all");
  const [showMissingOnly, setShowMissingOnly] = useState(false);
  const [missingKind, setMissingKind] = useState<
    "all" | "barcode" | "price" | "cost" | "zero_stock"
  >("all");
  const [pasteImportOpen, setPasteImportOpen] = useState(false);
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(50);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [bulkAction, setBulkAction] = useState<
    "none" | "update_warehouse" | "update_category" | "delete"
  >("none");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkWarehouseId, setBulkWarehouseId] = useState<string>("");
  const [bulkCategoryId, setBulkCategoryId] = useState<string>("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [cats, whs, catalog] = await Promise.all([
        supabase.from("categories").select("*").order("name"),
        branchScoped((apply) => apply(supabase.from("warehouses").select("*").order("name"))),
        loadVisibleProducts(),
      ]);
      if (cats.error || whs.error) throw cats.error ?? whs.error;
      setCategories(cats.data ?? []);
      setWarehouses(whs.data ?? []);
      setProducts(catalog.data);
    } catch (error) {
      toast.error(t("toastLoadError") + ": " + errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const matchingProducts = useMemo(() => {
    return products
      .filter(catalogMatcher(products, searchQuery))
      .filter((p) => filterCategory === "all" || p.category_id === filterCategory)
      .filter((p) => filterWarehouse === "all" || p.warehouse_id === filterWarehouse)
      .filter(
        (p) =>
          !showMissingOnly ||
          !p.code ||
          !p.barcode ||
          !p.custom_barcode ||
          !p.category_id ||
          !p.warehouse_id ||
          (p.price || 0) <= 0 ||
          (p.cost || 0) <= 0,
      )
      .filter((p) => {
        if (missingKind === "barcode") return !p.barcode && !p.custom_barcode;
        if (missingKind === "price") return !p.price || p.price <= 0;
        if (missingKind === "cost") return !p.cost || p.cost <= 0;
        if (missingKind === "zero_stock") return qty(p.id) <= 0;
        return true;
      })
      .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));
  }, [products, searchQuery, filterCategory, filterWarehouse, showMissingOnly, missingKind, qty]);

  const totalCount = matchingProducts.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const currentPage = Math.min(page, totalPages);
  const filteredProducts = matchingProducts.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );

  const labelItems = useMemo(() => {
    const picked =
      selectedIds.size > 0 ? products.filter((p) => selectedIds.has(p.id)) : matchingProducts;
    return picked.slice(0, 100).map((p) => ({
      id: p.id,
      name: p.name,
      barcode: p.barcode || p.custom_barcode || p.code,
      code: p.code,
      price: p.price,
      qty: 1,
    }));
  }, [products, selectedIds, matchingProducts]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, filterCategory, filterWarehouse, showMissingOnly, missingKind]);

  const stats = useMemo(() => {
    const withMissing = products.filter(
      (p) =>
        !p.code ||
        !p.barcode ||
        !p.custom_barcode ||
        !p.category_id ||
        !p.warehouse_id ||
        (p.price || 0) <= 0 ||
        (p.cost || 0) <= 0,
    ).length;
    const zeroStock = products.filter((p) => qty(p.id) <= 0).length;
    const lowStock = products.filter(
      (p) => qty(p.id) > 0 && qty(p.id) <= (p.reorder_level || 10),
    ).length;
    return { total: products.length, missing: withMissing, zeroStock, lowStock };
  }, [products, qty]);

  function checkMissing(product: Product) {
    const missing: string[] = [];
    if (!product.code) missing.push(t("missingCode"));
    if (!product.barcode && !product.custom_barcode) missing.push(t("missingBarcode"));
    if (!product.category_id) missing.push(t("missingCategory"));
    if (!product.warehouse_id) missing.push(t("missingWarehouse"));
    if (!product.price || product.price <= 0) missing.push(t("missingPrice"));
    if (!product.cost || product.cost <= 0) missing.push(t("missingCost"));
    if (!product.reorder_level) missing.push(t("missingReorderLevel"));
    return missing;
  }

  function openEdit(p: Product) {
    setEditingProduct({ ...p });
  }
  function closeEdit() {
    setEditingProduct(null);
  }

  async function saveProduct() {
    if (!editingProduct) return;
    if (!editingProduct.name?.trim()) {
      toast.error(t("toastNameRequired"));
      return;
    }
    if (!editingProduct.code?.trim()) {
      toast.error(t("toastCodeRequired"));
      return;
    }
    if (!editingProduct.unit?.trim()) {
      toast.error(t("toastUnitRequired"));
      return;
    }
    if (!editingProduct.price || editingProduct.price <= 0) {
      toast.error(t("toastPriceRequired"));
      return;
    }
    if (!editingProduct.category_id) {
      toast.error(t("toastCategoryRequired"));
      return;
    }
    if (!editingProduct.warehouse_id) {
      toast.error(t("toastWarehouseRequired"));
      return;
    }

    // السماح بالحفظ حتى لو كانت بعض الحقول الاختيارية فارغة (سيتم تحديثها لاحقاً)
    // الحقول التالية اختيارية: barcode, custom_barcode, price_wholesale, price_half, price_bulk, price_special,
    // reorder_level, reorder_qty, pack_capacity, major_unit, shelf, supplier, description

    setIsSaving(true);
    try {
      const payload = {
        name: editingProduct.name,
        code: editingProduct.code,
        barcode: editingProduct.barcode,
        custom_barcode: editingProduct.custom_barcode,
        unit: editingProduct.unit,
        price: editingProduct.price,
        cost: editingProduct.cost || 0,
        price_wholesale: editingProduct.price_wholesale || 0,
        price_half: editingProduct.price_half || 0,
        price_bulk: editingProduct.price_bulk || 0,
        price_special: editingProduct.price_special || 0,
        category_id: editingProduct.category_id,
        warehouse_id: editingProduct.warehouse_id,
        reorder_level: editingProduct.reorder_level || 0,
        reorder_qty: editingProduct.reorder_qty || 0,
        pack_capacity: editingProduct.pack_capacity || 0,
        major_unit: editingProduct.major_unit,
        shelf: editingProduct.shelf,
        supplier: editingProduct.supplier,
        description: editingProduct.description,
        attributes: editingProduct.attributes,
      };

      const { count, error } = await supabase
        .from("products")
        .update(payload, { count: "exact" })
        .eq("id", editingProduct.id);
      if (error) throw new Error(error.message);
      if (count !== 1) throw new Error(t("toastProductNotUpdated"));
      toast.success(t("toastProductUpdated"));
      closeEdit();
      loadData();
    } catch (e: unknown) {
      toast.error(errorMessage(e));
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteProduct(id: string) {
    if (
      !(await confirmAction({
        title: t("toastDeleteConfirm"),
        description: "سيتم حذف هذا الصنف من المخزون.",
        confirmLabel: "تأكيد الحذف",
        variant: "destructive",
      }))
    )
      return;
    try {
      const { count, error } = await supabase
        .from("products")
        .delete({ count: "exact" })
        .eq("id", id);
      if (error) throw new Error(error.message);
      if (count !== 1) throw new Error(t("toastDeleteFailed"));
      toast.success(t("toastDeleted"));
      loadData();
    } catch (e: unknown) {
      toast.error(errorMessage(e));
    }
  }

  async function bulkUpdate() {
    if (selectedIds.size === 0) {
      toast.error(t("toastSelectProductsFirst"));
      return;
    }
    try {
      const changes =
        bulkAction === "update_warehouse" && bulkWarehouseId
          ? { warehouse_id: bulkWarehouseId }
          : bulkAction === "update_category" && bulkCategoryId
            ? { category_id: bulkCategoryId }
            : null;
      if (!changes) return;
      const { count, error } = await supabase
        .from("products")
        .update(changes, { count: "exact" })
        .in("id", Array.from(selectedIds));
      if (error) throw new Error(error.message);
      if (count === selectedIds.size) toast.success(t("toastBulkUpdated"));
      else toast.error(t("toastBulkPartial"));
      setSelectedIds(new Set());
      setBulkAction("none");
      loadData();
    } catch (e: unknown) {
      toast.error(errorMessage(e));
    }
  }

  async function exportCSV() {
    if (!canAction("inventory.export") || (canSeeQuantity && inventoryLoading)) return;
    const { data } = await loadVisibleProducts().catch(() => {
      toast.error(t("toastExportFailed"));
      return { data: null };
    });
    if (!data) return;
    data.sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "", "ar"));
    const headers = [
      "id",
      "name",
      "code",
      "barcode",
      "custom_barcode",
      "unit",
      "price",
      "cost",
      "price_wholesale",
      "price_half",
      "price_bulk",
      "category_id",
      "warehouse_id",
      "reorder_level",
      "reorder_qty",
      "stock",
    ];
    const rows = data.map((p) => [
      p.id,
      canField("name") ? p.name : "",
      canField("code") ? p.code : "",
      canField("barcode") ? p.barcode : "",
      canField("custom_barcode") ? p.custom_barcode : "",
      canField("unit") ? p.unit : "",
      canField("price") ? p.price : "",
      canField("cost") ? p.cost : "",
      canField("price_wholesale") ? p.price_wholesale : "",
      canField("price_half") ? p.price_half : "",
      canField("price_bulk") ? p.price_bulk : "",
      canField("category_id") ? p.category_id : "",
      canField("warehouse_id") ? p.warehouse_id : "",
      canField("reorder_level") ? p.reorder_level : "",
      canField("reorder_qty") ? p.reorder_qty : "",
      canSeeQuantity ? qty(p.id) : "",
    ]);
    const csv = formatInventoryCsv([headers, ...rows]);
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = `products_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    toast.success(t("toastExported"));
  }

  async function importCSV(file: File) {
    if (csvBusy.current || !canAction("inventory.import") || !user) return;
    csvBusy.current = true;
    setCsvImporting(true);
    setCsvStatus("");
    setCsvError("");
    setCsvPreview(null);
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error(t("importFileTooLarge"));
      const text = await withImportTimeout(() => file.text(), t("importReadTimeout"));
      const { data: visible } = await withImportTimeout(
        (signal) => loadVisibleProducts(supabase, signal),
        t("importLoadTimeout"),
      );
      const plan = prepareInventoryCsv(
        text,
        visible,
        new Set(categories.map((category) => category.id)),
        new Set(warehouses.map((warehouse) => warehouse.id)),
        canField,
        canAction,
      );
      if (csvAuth.current.userId !== user.id || !csvAuth.current.canAction("inventory.import"))
        throw new Error(t("importAccountChanged"));
      setCsvPreview({ ...plan, text, ownerId: user.id });
    } catch (error) {
      setCsvError(error instanceof Error ? error.message : t("importReadFailed"));
    } finally {
      csvBusy.current = false;
      setCsvImporting(false);
    }
  }

  async function confirmCsvImport() {
    if (!csvPreview || csvBusy.current || !canAction("inventory.import") || !user) return;
    const preview = csvPreview;
    setCsvPreview(null);
    csvBusy.current = true;
    setCsvImporting(true);
    setCsvError("");
    let added = 0;
    let updated = 0;
    let finishImport: (() => void) | undefined;
    try {
      const checkAccount = () => {
        if (
          csvAuth.current.userId !== preview.ownerId ||
          !csvAuth.current.canAction("inventory.import")
        )
          throw new Error(t("importAccountChanged"));
      };
      checkAccount();
      const { data: current } = await withImportTimeout(
        (signal) => loadVisibleProducts(supabase, signal),
        t("importVerifyTimeout"),
      );
      checkAccount();
      assertCsvPreviewCurrent(preview.entries, current);
      const { entries } = prepareInventoryCsv(
        preview.text,
        current,
        new Set(categories.map((category) => category.id)),
        new Set(warehouses.map((warehouse) => warehouse.id)),
        csvAuth.current.canField,
        csvAuth.current.canAction,
      );
      const changes = entries.filter((entry) => entry.changedFields.length > 0);
      if (changes.length) finishImport = beginProductImport();
      for (const entry of changes) {
        checkAccount();
        if (entry.productId) {
          const latest = await withImportTimeout(
            (signal) => findVisibleProduct(entry.productId!, signal),
            `تعذّر التحقق من الصنف في الصف ${entry.rowNumber}.`,
          );
          checkAccount();
          assertCsvPreviewCurrent([entry], latest ? [latest] : []);
        }
        const { error, status, count } = await withImportTimeout((signal) => {
          if (!entry.productId)
            return supabase.from("products").insert(entry.values).abortSignal(signal);
          const updates = Object.fromEntries(
            entry.changedFields.map((key) => [key, entry.values[key as keyof typeof entry.values]]),
          );
          return supabase
            .from("products")
            .update(updates as TablesUpdate<"products">, { count: "exact" })
            .eq("id", entry.productId)
            .abortSignal(signal);
        }, `لم يصل تأكيد الحفظ للصف ${entry.rowNumber}. تحقق من الأصناف المحفوظة قبل إعادة المحاولة.`);
        if (error) {
          if (status === 0 || status >= 500)
            throw new Error(
              `تعذّر تأكيد حفظ الصف ${entry.rowNumber}. تحقق من الأصناف قبل إعادة المحاولة.`,
            );
          throw new Error(`الصف ${entry.rowNumber}: ${error.message}`);
        }
        if (entry.productId && count !== 1)
          throw new Error(`الصف ${entry.rowNumber}: تغير الصنف أو تعذّر تعديله. اختر الملف مجددًا.`);
        if (entry.productId) updated++;
        else added++;
        setCsvStatus(`تم تأكيد إضافة ${added} وتحديث ${updated} صنف.`);
      }
      toast.success(
        `تمت إضافة ${added} وتحديث ${updated} صنف، و${entries.length - changes.length} دون تغيير`,
      );
    } catch (error) {
      const detail = error instanceof Error ? error.message : "تعذّر استيراد ملف CSV.";
      setCsvError(`${detail} تم تأكيد إضافة ${added} وتحديث ${updated} صنف.`);
    } finally {
      finishImport?.();
      csvBusy.current = false;
      setCsvImporting(false);
      void loadData();
    }
  }

  function handleFileImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) importCSV(file);
    e.target.value = "";
  }

  return (
    <AppShell title={t("inventoryManagement")}>
      <div className="h-full flex flex-col">
        {csvPreview && (
          <Dialog
            open
            onOpenChange={(open) => {
              if (!open && !csvImporting) setCsvPreview(null);
            }}
          >
            <DialogContent className="sm:max-w-4xl" dir="rtl">
              <DialogHeader>
                <DialogTitle>{t("csvImportReview")}</DialogTitle>
                <DialogDescription>
                  {t("csvNew")}: {csvPreview.entries.filter((entry) => !entry.productId).length}
                  {" · "}
                  {t("csvUpdate")}:{" "}
                  {
                    csvPreview.entries.filter(
                      (entry) => entry.productId && entry.changedFields.length,
                    ).length
                  }
                  {" · "}
                  {t("csvUnchanged")}:{" "}
                  {
                    csvPreview.entries.filter(
                      (entry) => entry.productId && !entry.changedFields.length,
                    ).length
                  }
                  {". "}
                  {t("csvEmptyNote")}
                  {csvPreview.quantitiesIgnored && " "}
                  {t("csvQuantitiesNote")}
                </DialogDescription>
              </DialogHeader>
              <div className="max-h-[45vh] overflow-auto">
                <table className="w-full text-start text-sm">
                  <thead>
                    <tr>
                      <th>{t("csvRow")}</th>
                      <th>{t("csvCode")}</th>
                      <th>{t("csvProduct")}</th>
                      <th>{t("csvAction")}</th>
                      <th>{t("csvFields")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {csvPreview.entries.map((entry) => (
                      <tr className="border-t" key={entry.rowNumber}>
                        <td>{entry.rowNumber}</td>
                        <td>
                          <bdi>{entry.values.code}</bdi>
                        </td>
                        <td>{entry.values.name}</td>
                        <td>
                          {!entry.productId
                            ? t("csvAdd")
                            : entry.changedFields.length
                              ? t("csvUpdate")
                              : t("csvNoChange")}
                        </td>
                        <td>
                          {entry.changedFields
                            .map(
                              (key) =>
                                `${CSV_FIELD_LABELS[key] ?? key}: ${entry.values[key as keyof typeof entry.values]}`,
                            )
                            .join("، ") || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setCsvPreview(null)}>
                  {t("cancel")}
                </Button>
                <Button
                  onClick={confirmCsvImport}
                  disabled={csvImporting || !canAction("inventory.import")}
                >
                  {t("confirmImport")}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
        <header className="sticky top-0 z-10 bg-card border-b p-4 flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-4">
            <h1 className="font-bold text-2xl">{t("inventoryManagement")}</h1>
            <Badge variant="secondary">
              {t("allLabel")}: {stats.total}
            </Badge>
            <Badge
              className={
                stats.missing > 0
                  ? "bg-danger-soft text-destructive"
                  : "bg-success-soft text-success"
              }
            >
              {t("missingLabel")}: {stats.missing}
            </Badge>
            {canSeeQuantity && !inventoryLoading && (
              <>
                <Badge
                  className={
                    stats.zeroStock > 0
                      ? "bg-danger-soft text-destructive"
                      : "bg-success-soft text-success"
                  }
                >
                  {t("zeroStockLabel")}: {stats.zeroStock}
                </Badge>
                <Badge
                  className={
                    stats.lowStock > 0
                      ? "bg-warning-soft text-warning-foreground"
                      : "bg-success-soft text-success"
                  }
                >
                  {t("lowStockLabel")}: {stats.lowStock}
                </Badge>
              </>
            )}
          </div>
          <div className="flex-1" />
          {csvStatus && (
            <span role="status" className="text-sm">
              {csvStatus}
            </span>
          )}
          {csvError && (
            <span role="alert" className="text-sm text-destructive">
              {csvError}
            </span>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              onClick={() => setLabelsOpen(true)}
              disabled={labelItems.length === 0}
            >
              <Tag className="h-4 w-4 me-1" />{" "}
              {selectedIds.size > 0 ? `ملصقات المحدد (${selectedIds.size})` : "ملصقات باركود"}
            </Button>
            {canAction("inventory.export") && (
              <Button
                variant="outline"
                onClick={exportCSV}
                disabled={canSeeQuantity && inventoryLoading}
              >
                <Download className="h-4 w-4 me-1" /> {t("exportCSV")}
              </Button>
            )}
            {canAction("inventory.import") && (
              <>
                <Button variant="secondary" onClick={() => setPasteImportOpen(true)}>
                  <FileSpreadsheet className="h-4 w-4 me-1" /> لصق من Excel / قالب
                </Button>
                <input
                  ref={csvInput}
                  type="file"
                  accept=".csv"
                  onChange={handleFileImport}
                  className="hidden"
                />
                <Button
                  variant="outline"
                  disabled={csvImporting || loading}
                  onClick={() => csvInput.current?.click()}
                >
                  <Upload className="h-4 w-4 me-1" />{" "}
                  {csvImporting ? t("importingCSV") : t("importCSV")}
                </Button>
                <Button variant="outline" asChild>
                  <Link to="/inventory" search={{ q: undefined }}>
                    {t("importExcel")}
                  </Link>
                </Button>
              </>
            )}
            {canAction("inventory.create") && (
              <Button asChild>
                <Link to="/inventory" search={{ q: undefined }}>
                  <Plus className="h-4 w-4 me-1" /> {t("addProductFromInventory")}
                </Link>
              </Button>
            )}
          </div>
        </header>

        <main className="flex-1 overflow-auto p-4">
          {/* Filters */}
          <Card className="mb-4">
            <CardContent className="p-4">
              <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-end">
                <div className="relative flex-1 min-w-[250px] md:col-span-2">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder={t("searchPlaceholder")}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pe-10"
                  />
                </div>
                <div>
                  <Label>{t("category")}</Label>
                  <Select value={filterCategory} onValueChange={setFilterCategory}>
                    <SelectTrigger>
                      <SelectValue placeholder={t("allLabel")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{t("allLabel")}</SelectItem>
                      {categories.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>{t("warehouse")}</Label>
                  <Select value={filterWarehouse} onValueChange={setFilterWarehouse}>
                    <SelectTrigger>
                      <SelectValue placeholder={t("allLabel")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{t("allLabel")}</SelectItem>
                      {warehouses.map((w) => (
                        <SelectItem key={w.id} value={w.id}>
                          {w.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant={showMissingOnly ? "default" : "outline"}
                    onClick={() => setShowMissingOnly(!showMissingOnly)}
                    className="flex items-center gap-1"
                  >
                    <AlertCircle className="h-4 w-4" /> {t("missingOnly")}
                  </Button>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
                <span className="text-xs font-medium text-muted-foreground">
                  تصفية سريعة للنواقص:
                </span>
                {(
                  [
                    ["all", "الكل"],
                    ["barcode", "بدون باركود"],
                    ["price", "بدون سعر"],
                    ["cost", "بدون تكلفة"],
                    ...(canSeeQuantity ? [["zero_stock", "رصيد صفر"]] : []),
                  ] as const
                ).map(([key, label]) => (
                  <Button
                    key={key}
                    type="button"
                    size="sm"
                    variant={missingKind === key ? "default" : "outline"}
                    className="h-7 px-2.5 text-xs"
                    onClick={() =>
                      setMissingKind(key as "all" | "barcode" | "price" | "cost" | "zero_stock")
                    }
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Bulk Actions */}
          {selectedIds.size > 0 && (
            <Card className="mb-4 border-warning/50 bg-warning-soft">
              <CardContent className="p-3">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="font-medium">
                    {t("selectedItems")} {selectedIds.size}
                  </span>
                  <Select
                    value={bulkAction}
                    onValueChange={(value) => setBulkAction(value as typeof bulkAction)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={t("action")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="update_warehouse">{t("changeWarehouse")}</SelectItem>
                      <SelectItem value="update_category">{t("changeCategory")}</SelectItem>
                    </SelectContent>
                  </Select>
                  {bulkAction === "update_warehouse" && (
                    <Select value={bulkWarehouseId} onValueChange={setBulkWarehouseId}>
                      <SelectTrigger>
                        <SelectValue placeholder={t("warehouse")} />
                      </SelectTrigger>
                      <SelectContent>
                        {warehouses.map((w) => (
                          <SelectItem key={w.id} value={w.id}>
                            {w.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  {bulkAction === "update_category" && (
                    <Select value={bulkCategoryId} onValueChange={setBulkCategoryId}>
                      <SelectTrigger>
                        <SelectValue placeholder={t("category")} />
                      </SelectTrigger>
                      <SelectContent>
                        {categories.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  <Button
                    onClick={bulkAction !== "none" ? bulkUpdate : undefined}
                    disabled={
                      bulkAction === "none" ||
                      (bulkAction === "update_warehouse" && !bulkWarehouseId) ||
                      (bulkAction === "update_category" && !bulkCategoryId)
                    }
                  >
                    <Save className="h-4 w-4 me-1" /> {t("apply")}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSelectedIds(new Set());
                      setBulkAction("none");
                    }}
                  >
                    <X className="h-4 w-4" /> {t("cancel")}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Table */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                قائمة الأصناف ({totalCount})
                <div className="flex gap-2">
                  {canAction("inventory.export") && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={exportCSV}
                      disabled={canSeeQuantity && inventoryLoading}
                    >
                      <Download className="h-4 w-4 me-1" /> تصدير
                    </Button>
                  )}
                </div>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10">
                        <input
                          type="checkbox"
                          checked={
                            selectedIds.size === filteredProducts.length &&
                            filteredProducts.length > 0
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedIds(new Set(filteredProducts.map((p) => p.id)));
                            } else {
                              setSelectedIds(new Set());
                            }
                          }}
                        />
                      </TableHead>
                      <TableHead className="w-10">#</TableHead>
                      <TableHead>{t("product")}</TableHead>
                      <TableHead className="w-32">{t("code")}</TableHead>
                      <TableHead className="w-32">{t("barcode")}</TableHead>
                      <TableHead className="w-24">{t("price")}</TableHead>
                      <TableHead className="w-24">{t("cost")}</TableHead>
                      <TableHead className="w-24">{t("stock")}</TableHead>
                      <TableHead className="w-28">{t("category")}</TableHead>
                      <TableHead className="w-28">{t("warehouse")}</TableHead>
                      <TableHead className="w-36">{t("missing")}</TableHead>
                      <TableHead className="w-48">{t("actions")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loading || (canSeeQuantity && inventoryLoading) ? (
                      <TableRow>
                        <TableCell colSpan={12} className="text-center py-8">
                          <Loader2 className="h-8 w-8 animate-spin mx-auto" />
                        </TableCell>
                      </TableRow>
                    ) : filteredProducts.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={12} className="text-center py-8 text-muted-foreground">
                          {t("noProducts")}
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredProducts.map((p, idx) => {
                        const stock = canSeeQuantity ? qty(p.id) : null;
                        const missing = checkMissing(p);
                        const isLow =
                          stock !== null && stock > 0 && stock <= (p.reorder_level || 10);
                        const isSelected = selectedIds.has(p.id);
                        return (
                          <TableRow
                            key={p.id}
                            className={cn(
                              isSelected && "bg-primary/5",
                              stock !== null && stock <= 0 && "bg-danger-soft/60",
                              isLow && "bg-warning-soft/60",
                            )}
                          >
                            <TableCell>
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={(e) => {
                                  const ns = new Set(selectedIds);
                                  if (e.target.checked) {
                                    ns.add(p.id);
                                  } else {
                                    ns.delete(p.id);
                                  }
                                  setSelectedIds(ns);
                                }}
                              />
                            </TableCell>
                            <TableCell className="font-medium">
                              {(currentPage - 1) * pageSize + idx + 1}
                            </TableCell>
                            <TableCell className="font-medium">{p.name}</TableCell>
                            <TableCell className="font-mono text-sm">
                              {p.code || <span className="text-destructive">—</span>}
                            </TableCell>
                            <TableCell className="font-mono text-sm">
                              {p.barcode || p.custom_barcode || (
                                <span className="text-destructive">—</span>
                              )}
                            </TableCell>
                            <TableCell className="font-medium tabular-nums">
                              {formatNumber(p.price || 0)}
                            </TableCell>
                            <TableCell className="text-muted-foreground tabular-nums">
                              {formatNumber(p.cost || 0)}
                            </TableCell>
                            <TableCell
                              className={cn(
                                "font-bold tabular-nums",
                                stock !== null && stock <= 0
                                  ? "text-destructive"
                                  : isLow
                                    ? "text-warning-foreground"
                                    : "text-success",
                              )}
                            >
                              {stock ?? "—"}
                            </TableCell>
                            <TableCell className="text-sm">
                              {categories.find((c) => c.id === p.category_id)?.name || (
                                <span className="text-destructive">—</span>
                              )}
                            </TableCell>
                            <TableCell className="text-sm">
                              {warehouses.find((w) => w.id === p.warehouse_id)?.name || (
                                <span className="text-destructive">—</span>
                              )}
                            </TableCell>
                            <TableCell>
                              <div className="flex flex-wrap gap-1">
                                {missing.map((m) => (
                                  <Badge key={m} variant="destructive" className="text-xs">
                                    {m}
                                  </Badge>
                                ))}
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="flex items-center gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => openEdit(p)}
                                  title={t("edit")}
                                >
                                  <Edit className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => deleteProduct(p.id)}
                                  title={t("delete")}
                                  className="text-destructive"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell colSpan={12} className="flex items-center justify-between">
                        <div className="text-sm text-muted-foreground">
                          {t("totalItemsLabel")} {totalCount}
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setPage(currentPage - 1)}
                            disabled={currentPage === 1}
                          >
                            <ChevronLeft className="h-4 w-4" />
                          </Button>
                          <span className="px-2">
                            {t("pageLabel")} {currentPage} {t("ofLabel")} {totalPages}
                          </span>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setPage(currentPage + 1)}
                            disabled={currentPage === totalPages}
                          >
                            <ChevronRight className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            </CardContent>
          </Card>
        </main>
      </div>

      {/* Edit Dialog */}
      <Dialog open={!!editingProduct} onOpenChange={(v) => !v && closeEdit()}>
        <DialogContent className="flex max-w-4xl max-h-[min(88dvh,calc(100dvh-1.5rem))] flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="shrink-0 border-b px-5 py-4">
            <DialogTitle>{t("editProductTitle")}</DialogTitle>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {REQUIRED_FIELDS.map((field) => (
                <div key={field.key} className="space-y-1">
                  <Label>
                    {field.label}
                    {field.required && <span className="text-destructive ms-1">*</span>}
                  </Label>
                  {field.key === "category_id" && (
                    <Select
                      value={editingProduct?.category_id || ""}
                      onValueChange={(v) =>
                        setEditingProduct((current) =>
                          current ? { ...current, category_id: v } : current,
                        )
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder={t("choose")} />
                      </SelectTrigger>
                      <SelectContent>
                        {categories.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.name} {c.prefix ? `[${c.prefix}]` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  {field.key === "warehouse_id" && (
                    <Select
                      value={editingProduct?.warehouse_id || ""}
                      onValueChange={(v) =>
                        setEditingProduct((current) =>
                          current ? { ...current, warehouse_id: v } : current,
                        )
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder={t("choose")} />
                      </SelectTrigger>
                      <SelectContent>
                        {warehouses.map((w) => (
                          <SelectItem key={w.id} value={w.id}>
                            {w.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  {field.key === "description" && (
                    <textarea
                      value={editingProduct?.description || ""}
                      onChange={(e) =>
                        setEditingProduct((current) =>
                          current ? { ...current, description: e.target.value } : current,
                        )
                      }
                      rows={3}
                      className="w-full border rounded p-2"
                      placeholder={t("descriptionPlaceholder")}
                    />
                  )}
                  {!(["category_id", "warehouse_id", "description"] as string[]).includes(
                    field.key,
                  ) && (
                    <Input
                      type={
                        [
                          "price",
                          "cost",
                          "price_wholesale",
                          "price_half",
                          "price_bulk",
                          "reorder_level",
                          "reorder_qty",
                          "pack_capacity",
                        ].includes(field.key)
                          ? "number"
                          : "text"
                      }
                      step={
                        ["price", "cost", "price_wholesale", "price_half", "price_bulk"].includes(
                          field.key,
                        )
                          ? "0.01"
                          : "1"
                      }
                      value={String(editingProduct?.[field.key] || "").valueOf()}
                      onChange={(e) =>
                        setEditingProduct((current) =>
                          current ? { ...current, [field.key]: e.target.value } : current,
                        )
                      }
                      placeholder={t(`field.${field.key}`) || field.label}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeEdit}>
              {t("cancel")}
            </Button>
            <Button onClick={saveProduct} disabled={isSaving}>
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin me-1" />
                  {t("saving")}
                </>
              ) : (
                <>
                  <Save className="h-4 w-4 me-1" />
                  {t("save")}
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <QuickPasteImportDialog
        open={pasteImportOpen}
        onOpenChange={setPasteImportOpen}
        categories={categories}
        warehouses={warehouses}
        units={units}
        products={products}
        onImported={() => {
          void loadData();
          void reload();
        }}
      />

      <BarcodeLabelModal
        open={labelsOpen}
        onOpenChange={setLabelsOpen}
        items={labelItems}
        defaultStoreName={settings?.business_name || settings?.shop_name || "مخزوني ERP"}
      />
      {confirmDialog}
    </AppShell>
  );
}

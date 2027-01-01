import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Barcode,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Loader2,
  Minus,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { errorMessage } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { BarcodeScanner } from "@/components/BarcodeScanner";
import { ContactPickerButton } from "@/components/ContactPickerButton";
import { dedupeDoubleBarcode, normalizeBarcodeScan } from "@/lib/barcode-dedupe";
import { isCapturableSearchKey, isEditableElement } from "@/lib/keyboard-capture";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Category, CustomField, Product, Unit, Warehouse } from "@/hooks/use-inventory";
import type { Tables } from "@/integrations/supabase/types";
import { useAuth } from "@/lib/use-auth";
import { PRICE_TIERS, fileToDataUrl } from "@/lib/inventory-utils";
import { enqueueRpc, isTransientNetworkError } from "@/lib/offline/rpc-queue";
import { uploadProductImage } from "@/lib/offline/product-image";
import {
  BARCODE_PRINT_LAYOUTS,
  MAX_LABEL_COUNT,
  MIN_LABEL_COUNT,
  buildDirectBarcodeLabelsHtml,
  clampLabelCount,
  getBarcodeSheetCount,
  renderBarcodeSvgMarkup,
  resolvePrintableProductCode,
  type BarcodePrintLayout,
} from "@/lib/barcode-print";
import {
  normalizeBarcodeLabelSetting,
  resolveBarcodeLabelPrice,
  type BarcodeLabelSetting,
} from "@/lib/barcode-label-settings";
import { silentPrintHtmlInIframe } from "@/lib/direct-print";
import {
  FIXED_UNITS,
  calculateAllUnitBalances,
  isSystemUnitName,
  unitsForProduct,
} from "@/lib/product-units";

type Supplier = Tables<"suppliers">;
type ProductUnit = Tables<"product_units">;
type ProductSupplier = Tables<"product_suppliers">;

const NONE = "__none";
const ALL_WAREHOUSES = "__all";

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  product?: Product | null | undefined;
  barcode?: string | undefined;
  categories: Category[];
  warehouses: Warehouse[];
  units: Unit[];
  fields: CustomField[];
};

type ExtraUnit = { unit_name: string; factor: string };
type SupplierLink = { supplier_id: string; supplier_sku: string; last_cost: string };
type StockDraft = { qty: string; shelf: string };

const isMissingFunction = (error: { code?: string } | null) =>
  !!error && (error.code === "42883" || error.code === "PGRST202");

export function ProductDialog(props: Props) {
  const [autoLoadedProduct, setAutoLoadedProduct] = useState<Product | null>(null);

  useEffect(() => {
    if (!props.open) setAutoLoadedProduct(null);
  }, [props.open]);

  useEffect(() => {
    setAutoLoadedProduct(null);
  }, [props.product?.id]);

  const effectiveProduct = props.product ?? autoLoadedProduct;
  const isAutoLoaded = !props.product && Boolean(autoLoadedProduct);

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent
        dir="rtl"
        className="flex max-w-2xl max-h-[min(88dvh,calc(100dvh-1.5rem))] flex-col gap-0 overflow-hidden p-0"
      >
        <DialogHeader className="shrink-0 px-4 pt-4 pb-3 sm:px-5">
          <DialogTitle>{effectiveProduct ? "تعديل صنف" : "صنف جديد"}</DialogTitle>
        </DialogHeader>
        {props.open && (
          <ProductForm
            key={effectiveProduct?.id ?? props.barcode ?? "new"}
            {...props}
            product={effectiveProduct}
            isAutoLoaded={isAutoLoaded}
            onExistingProductFound={setAutoLoadedProduct}
            onResetToNew={() => setAutoLoadedProduct(null)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

type ProductFormProps = Props & {
  isAutoLoaded?: boolean;
  onExistingProductFound?: (found: Product) => void;
  onResetToNew?: () => void;
};

function ProductForm({
  onOpenChange,
  product,
  barcode,
  categories,
  warehouses,
  units,
  fields,
  isAutoLoaded = false,
  onExistingProductFound,
  onResetToNew,
}: ProductFormProps) {
  const p = product;
  const { canField, canAction, canPage, session, can } = useAuth();
  const isAdmin = Boolean(can?.("admin"));
  const canManageSettings = Boolean(
    isAdmin ||
    (canAction("settings.manage") && (typeof canPage === "function" ? canPage("settings") : true)),
  );
  const isManager = Boolean(isAdmin || canManageSettings);
  const visibleFields = fields.filter((fd) => canField(`attribute:${fd.name}`));
  const [busy, setBusy] = useState(false);
  const initialBarcode = normalizeBarcodeScan(p?.barcode ?? barcode ?? "");
  const [code, setCode] = useState(initialBarcode);
  const [productCode, setProductCode] = useState(p?.code ?? "");
  const [shelf, setShelf] = useState(p?.shelf ?? "");
  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const lastScannedRef = useRef<string | null>(initialBarcode || null);
  const lookupSeqRef = useRef(0);

  const lookupExistingProductByBarcode = useCallback(
    async (rawCode: string) => {
      if (p || !onExistingProductFound) return false;
      const trimmed = rawCode.trim();
      if (!trimmed) return false;
      const safe = trimmed.replace(/[(),'"\\]/g, "");
      if (!safe) return false;
      const seq = ++lookupSeqRef.current;
      try {
        type LookupRes = { data?: unknown[] | null; error?: unknown };
        const query = (
          supabase.from as unknown as (table: string) => {
            select: (cols: string) => {
              or?: (filter: string) => PromiseLike<LookupRes> & {
                limit?: (n: number) => PromiseLike<LookupRes>;
              };
            };
          }
        )("visible_products").select("*");
        if (typeof query.or !== "function") return false;
        const orResult = query.or(`barcode.eq.${safe},custom_barcode.eq.${safe},code.eq.${safe}`);
        const res =
          typeof orResult.limit === "function"
            ? await Promise.resolve(orResult.limit(1))
            : await Promise.resolve(orResult);
        if (seq !== lookupSeqRef.current) return false;
        if (res?.error || !Array.isArray(res?.data) || res.data.length === 0) return false;
        const found = res.data[0] as Product | undefined;
        if (!found || !found.id) return false;
        onExistingProductFound(found);
        toast.info(`تم العثور على «${found.name}» — تم تحميل بياناته تلقائياً للتعديل`);
        return true;
      } catch {
        return false;
      }
    },
    [p, onExistingProductFound],
  );

  useEffect(() => {
    if (!p && initialBarcode) {
      void lookupExistingProductByBarcode(initialBarcode);
    }
  }, [p, initialBarcode, lookupExistingProductByBarcode]);

  const applyScannedBarcode = useCallback(
    (raw: string) => {
      const clean = dedupeDoubleBarcode(raw, lastScannedRef.current);
      if (!clean) return false;
      const isRepeat = lastScannedRef.current === clean;
      lastScannedRef.current = clean;
      setCode(clean);
      if (!p) {
        void lookupExistingProductByBarcode(clean);
      }
      if (isRepeat) {
        toast.info("تم مسح هذا الباركود مسبقاً؛ بقي الكود مسجلاً مرة واحدة");
      }
      requestAnimationFrame(() => {
        barcodeInputRef.current?.focus();
        barcodeInputRef.current?.select();
      });
      return true;
    },
    [p, lookupExistingProductByBarcode],
  );
  const [productName, setProductName] = useState(p?.name ?? "");
  const [retailPrice, setRetailPrice] = useState(p?.price ? String(p.price) : "");
  const [printCount, setPrintCount] = useState("1");
  const [printLayout, setPrintLayout] = useState<BarcodePrintLayout>("a4-40");
  const [labelSettings, setLabelSettings] = useState<BarcodeLabelSetting | null>(null);
  const printAfterSaveRef = useRef(false);
  const [showExtraUnits, setShowExtraUnits] = useState(false);

  const [category, setCategory] = useState(p?.category_id ?? NONE);
  const [warehouse, setWarehouse] = useState(() => p?.warehouse_id ?? warehouses[0]?.id ?? NONE);
  const hadWarehouses = useRef(warehouses.length > 0);
  useEffect(() => {
    if (!hadWarehouses.current && warehouses.length > 0) {
      hadWarehouses.current = true;
      if (!p && warehouse === NONE && warehouses[0]) {
        setWarehouse(warehouses[0].id);
      }
    }
  }, [p, warehouse, warehouses]);
  const [unit, setUnit] = useState(p?.unit ?? FIXED_UNITS[0].name);
  const [packCapacity, setPackCapacity] = useState(
    p?.pack_capacity && Number(p.pack_capacity) > 1 ? String(p.pack_capacity) : "",
  );
  const [image, setImage] = useState<string | null>(p?.image_url ?? null);
  const [attrs, setAttrs] = useState<Record<string, string>>(
    (p?.attributes as Record<string, string>) ?? {},
  );

  // Editable catalog lists (include items created inline during this session).
  const [localCategories, setLocalCategories] = useState<Category[]>(categories);
  const [localUnits, setLocalUnits] = useState<Unit[]>(units);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);

  // Multi-unit, multi-supplier, multi-warehouse state.
  const [extraUnits, setExtraUnits] = useState<ExtraUnit[]>([]);
  const [supplierLinks, setSupplierLinks] = useState<SupplierLink[]>([]);
  const [stocks, setStocks] = useState<Record<string, StockDraft>>({});
  const [loadedProductUnits, setLoadedProductUnits] = useState<ProductUnit[]>([]);
  const [loadedSuppliers, setLoadedSuppliers] = useState<ProductSupplier[]>([]);

  // Inline "create new" drafts.
  const [newCategory, setNewCategory] = useState("");
  const [newCategoryPrefix, setNewCategoryPrefix] = useState("ITM");
  const [editingCategory, setEditingCategory] = useState(false);
  const [editCategoryName, setEditCategoryName] = useState("");
  const [editCategoryPrefix, setEditCategoryPrefix] = useState("");
  const [newUnit, setNewUnit] = useState("");
  const [newSupplier, setNewSupplier] = useState("");
  const [newSupplierPhone, setNewSupplierPhone] = useState("");
  const [addingCategory, setAddingCategory] = useState(false);
  const [addingUnit, setAddingUnit] = useState(false);
  const [addingSupplier, setAddingSupplier] = useState(false);
  const [creating, setCreating] = useState<string | null>(null);

  const canCreateCatalog = canManageSettings;
  const canManageSuppliers = canAction("suppliers.manage");
  const balanceAllowed = canField("quantity") && canAction("stocktake.adjust");

  const selectedCategoryObj = useMemo(
    () => localCategories.find((c) => c.id === category) ?? null,
    [localCategories, category],
  );

  const effectivePackCapacity = useMemo(() => {
    const rawPack = packCapacity.trim();
    const parsedPack = rawPack === "" ? 0 : Number(rawPack);
    return Number.isFinite(parsedPack) && parsedPack > 1 ? parsedPack : 0;
  }, [packCapacity]);

  useEffect(() => {
    if (effectivePackCapacity <= 1 && (unit === "كرتون" || unit === "نص كرتون")) {
      setUnit(FIXED_UNITS[0].name);
    }
  }, [effectivePackCapacity, unit]);

  const entryUnitOptions = useMemo(() => {
    const seen = new Set<string>();
    const merged: { name: string; factor: number }[] = [];
    for (const u of unitsForProduct({ pack_capacity: effectivePackCapacity })) {
      if (!seen.has(u.name)) {
        seen.add(u.name);
        merged.push({ name: u.name, factor: u.factor });
      }
    }
    for (const u of localUnits) {
      if (!seen.has(u.name)) {
        seen.add(u.name);
        merged.push({ name: u.name, factor: Number(u.factor) > 0 ? Number(u.factor) : 1 });
      }
    }
    for (const u of extraUnits) {
      const name = u.unit_name.trim();
      if (!name) continue;
      const factor = Number(u.factor) > 0 ? Number(u.factor) : 1;
      const idx = merged.findIndex((m) => m.name === name);
      if (idx >= 0 && !FIXED_UNITS.some((f) => f.name === name)) {
        merged[idx] = { name, factor };
      } else if (idx === -1) {
        seen.add(name);
        merged.push({ name, factor });
      }
    }
    return merged;
  }, [effectivePackCapacity, localUnits, extraUnits]);

  const mergedUnitOptions = entryUnitOptions;

  const entryUnitFactor = useMemo(
    () => entryUnitOptions.find((u) => u.name === unit)?.factor ?? 1,
    [entryUnitOptions, unit],
  );

  const visibleOpeningWarehouses = useMemo(() => {
    if (p || !balanceAllowed || warehouses.length === 0) return [];
    if (warehouse === ALL_WAREHOUSES) return warehouses;
    if (warehouse === NONE) return [];
    return warehouses.filter((w) => w.id === warehouse);
  }, [p, balanceAllowed, warehouses, warehouse]);

  const selectedWarehouseName = useMemo(
    () => warehouses.find((w) => w.id === warehouse)?.name ?? "",
    [warehouses, warehouse],
  );

  const livePrintableCode = useMemo(
    () =>
      resolvePrintableProductCode({
        custom_barcode: p?.custom_barcode,
        barcode: code,
        code: productCode || p?.code,
      }),
    [p?.custom_barcode, p?.code, code, productCode],
  );

  const printBarcodeLabels = useCallback(
    (target: {
      name: string;
      custom_barcode?: string | null | undefined;
      barcode?: string | null | undefined;
      code?: string | null | undefined;
      price?: number | string | null | undefined;
    }) => {
      const printable = resolvePrintableProductCode(target);
      if (!printable) {
        toast.error("لا يوجد كود قابل للطباعة — احفظ الصنف أولاً لتوليد الباركود تلقائياً");
        return false;
      }
      const copies = clampLabelCount(printCount);
      const svgOptions =
        printLayout === "a4-65"
          ? { height: 24, width: 1.15, fontSize: 9, showText: true }
          : printLayout === "a4-40"
            ? { height: 28, width: 1.35, fontSize: 10, showText: true }
            : { height: 36, width: 1.5, fontSize: 11, showText: true };
      const svgMarkup = renderBarcodeSvgMarkup(printable, svgOptions);
      const resolvedPrice = resolveBarcodeLabelPrice(labelSettings, {
        price: target.price ?? (retailPrice || p?.price),
        price_special: p?.price_special,
        price_half: p?.price_half,
        price_wholesale: p?.price_wholesale,
        price_bulk: p?.price_bulk,
        fallbackPrice: target.price ?? (retailPrice || p?.price),
      });
      const html = buildDirectBarcodeLabelsHtml({
        name: target.name || productName || p?.name || "صنف",
        code: printable,
        price: resolvedPrice,
        shopName: labelSettings?.shop_name?.trim() || undefined,
        phone: labelSettings?.phone?.trim() || undefined,
        widthMm: labelSettings?.label_width_mm ?? undefined,
        heightMm: labelSettings?.label_height_mm ?? undefined,
        count: copies,
        svgMarkup,
        layout: printLayout,
      });
      silentPrintHtmlInIframe(html);
      const layoutLabel =
        BARCODE_PRINT_LAYOUTS.find((l) => l.id === printLayout)?.label ?? printLayout;
      toast.success(`تم إرسال ${copies} ملصق باركود (${layoutLabel}) للطباعة المباشرة`);
      return true;
    },
    [
      printCount,
      printLayout,
      productName,
      retailPrice,
      p?.name,
      p?.price,
      p?.price_special,
      p?.price_half,
      p?.price_wholesale,
      p?.price_bulk,
      labelSettings,
    ],
  );

  useEffect(() => {
    if (selectedCategoryObj) {
      setEditCategoryName(selectedCategoryObj.name);
      setEditCategoryPrefix(selectedCategoryObj.prefix || "ITM");
    } else {
      setEditCategoryName("");
      setEditCategoryPrefix("ITM");
      setEditingCategory(false);
    }
  }, [selectedCategoryObj]);

  useEffect(() => {
    setLocalCategories(categories);
  }, [categories]);
  useEffect(() => {
    setLocalUnits(units);
  }, [units]);

  // Load suppliers + per-product units/links when the dialog opens.
  useEffect(() => {
    let active = true;
    const load = async () => {
      const userId = session?.user.id;
      const supplierQuery = supabase.from("suppliers").select("*").eq("active", true).order("name");
      if (p) {
        const [supplierResult, unitsResult, linksResult] = await Promise.all([
          supplierQuery,
          supabase.from("product_units").select("*").eq("product_id", p.id),
          supabase.from("product_suppliers").select("*").eq("product_id", p.id),
        ]);
        if (!active) return;
        if (supplierResult.data) setSuppliers(supplierResult.data);
        if (unitsResult.data) setLoadedProductUnits(unitsResult.data);
        if (linksResult.data) setLoadedSuppliers(linksResult.data);
        if (!supplierResult.error && !unitsResult.error && !linksResult.error && userId) {
          // no-op: per-product meta is refetched on open; no snapshot needed
        }
      } else {
        const supplierResult = await supplierQuery;
        if (!active) return;
        if (supplierResult.data) setSuppliers(supplierResult.data);
      }
      try {
        const labelResult = await supabase.from("barcode_label_settings").select("*").limit(1);
        if (!active) return;
        const row = Array.isArray(labelResult.data) ? labelResult.data[0] : null;
        if (row) setLabelSettings(normalizeBarcodeLabelSetting(row));
      } catch {
        // Ignore if barcode label settings unavailable offline or in tests.
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [p, session?.user.id]);

  // Route hardware barcode scans (F8-prefixed anywhere, or unfocused scan bursts) to manufacturer barcode field.
  const canBarcode = canField("barcode");
  useEffect(() => {
    if (!canBarcode) return;
    let f8Buffer: string | null = null;
    let f8Timer: ReturnType<typeof setTimeout> | undefined;
    let burstBuffer = "";
    let burstTimer: ReturnType<typeof setTimeout> | undefined;

    const resetF8 = () => {
      f8Buffer = null;
      if (f8Timer) clearTimeout(f8Timer);
      f8Timer = undefined;
    };
    const resetBurst = () => {
      burstBuffer = "";
      if (burstTimer) clearTimeout(burstTimer);
      burstTimer = undefined;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey) {
        resetF8();
        resetBurst();
        return;
      }

      if (event.key === "F8") {
        event.preventDefault();
        event.stopPropagation();
        resetBurst();
        f8Buffer = "";
        if (f8Timer) clearTimeout(f8Timer);
        f8Timer = setTimeout(resetF8, 3000);
        return;
      }

      if (f8Buffer !== null) {
        if (event.key === "Shift") return;
        if (event.key === "Enter") {
          event.preventDefault();
          event.stopPropagation();
          const scanned = f8Buffer;
          resetF8();
          if (scanned.trim()) applyScannedBarcode(scanned);
          return;
        }
        if (event.key.length === 1 && f8Buffer.length < 128) {
          event.preventDefault();
          event.stopPropagation();
          f8Buffer += event.key;
          return;
        }
        resetF8();
      }

      // Skip when focus is already inside a text input/select/textarea or inside a sub-dialog (e.g. camera/contacts)
      if (isEditableElement(event.target)) return;
      if (
        event.target instanceof Element &&
        event.target.closest('[role="listbox"], [role="menu"]')
      ) {
        return;
      }

      if (event.key === "Enter" && burstBuffer) {
        event.preventDefault();
        event.stopPropagation();
        const scanned = burstBuffer;
        resetBurst();
        applyScannedBarcode(scanned);
        return;
      }

      if (isCapturableSearchKey(event) && burstBuffer.length < 128) {
        event.preventDefault();
        event.stopPropagation();
        burstBuffer += event.key;
        if (burstTimer) clearTimeout(burstTimer);
        burstTimer = setTimeout(() => {
          const captured = burstBuffer;
          resetBurst();
          if (captured) applyScannedBarcode(captured);
        }, 120);
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      resetF8();
      resetBurst();
    };
  }, [canBarcode, applyScannedBarcode]);

  // Seed editable state from the loaded product meta (edit mode only).
  useEffect(() => {
    if (!p) return;
    const mapped: ExtraUnit[] = loadedProductUnits
      .filter((u) => !u.is_base && !isSystemUnitName(u.unit_name))
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((u) => ({ unit_name: u.unit_name, factor: String(u.factor) }));
    setExtraUnits(mapped);
    const links: SupplierLink[] = [...loadedSuppliers]
      .sort((a, b) => a.priority - b.priority)
      .map((s) => ({
        supplier_id: s.supplier_id,
        supplier_sku: s.supplier_sku ?? "",
        last_cost: String(s.last_cost),
      }));
    setSupplierLinks(links);
  }, [p, loadedProductUnits, loadedSuppliers]);

  async function pickImage(file?: File) {
    if (!file) return;
    try {
      setImage(await fileToDataUrl(file));
    } catch {
      toast.error("تعذر قراءة الصورة");
    }
  }

  function applyCategoryPrefixToCode() {
    const prefix = (selectedCategoryObj?.prefix || "ITM").trim().toUpperCase();
    if (!productCode.trim()) {
      setProductCode(`${prefix}-0001`);
    } else {
      const trimmed = productCode.trim();
      const match = trimmed.match(/^([A-Za-z0-9]+)[-_](.*)$/);
      if (match) {
        setProductCode(`${prefix}-${match[2]}`);
      } else {
        setProductCode(`${prefix}-${trimmed}`);
      }
    }
    toast.success(`تم تطبيق بداية كود الفئة (${prefix}) على كود الصنف`);
  }

  async function createCategory() {
    if (!canCreateCatalog) {
      toast.error("ليس لديك صلاحية إضافة أو إدارة الفئات");
      return;
    }
    const name = newCategory.trim();
    if (!name) return;
    const prefix = (newCategoryPrefix.trim() || "ITM").toUpperCase();
    setCreating("category");
    const id = crypto.randomUUID();
    const operationId = crypto.randomUUID();
    const record = { name, prefix };
    let { error } = await supabase.rpc("save_catalog_setting_offline", {
      _operation_id: operationId,
      _table: "categories",
      _id: id,
      _record: record,
    });
    if (isMissingFunction(error)) {
      const legacy = await supabase.from("categories").insert(record as never);
      error = legacy.error;
    }
    if (error && isTransientNetworkError(error)) {
      try {
        await enqueueRpc({
          id: operationId,
          name: "save_catalog_setting_offline",
          args: {
            _operation_id: operationId,
            _table: "categories",
            _id: id,
            _record: record as never,
          },
        });
        setLocalCategories((items) => [
          ...items,
          { id, name, prefix, next_seq: 1, created_at: new Date().toISOString() },
        ]);
        setCategory(id);
        setNewCategory("");
        setNewCategoryPrefix("ITM");
        setAddingCategory(false);
        toast.info("حُفظت الفئة على الجهاز وستُزامن عند عودة الاتصال");
        setCreating(null);
        return;
      } catch (queueError) {
        setCreating(null);
        toast.error(queueError instanceof Error ? queueError.message : "تعذر حفظ الفئة محليًا");
        return;
      }
    }
    if (error) {
      setCreating(null);
      toast.error(
        error.code === "23505"
          ? "الفئة موجودة مسبقاً"
          : error.code === "42501"
            ? "ليس لديك صلاحية إضافة الفئات"
            : error.message,
      );
      return;
    }
    setLocalCategories((items) => [
      ...items,
      { id, name, prefix, next_seq: 1, created_at: new Date().toISOString() },
    ]);
    setCategory(id);
    setNewCategory("");
    setNewCategoryPrefix("ITM");
    setAddingCategory(false);
    setCreating(null);
    toast.success("تمت إضافة الفئة بنجاح");
  }

  async function updateCategory() {
    if (!canCreateCatalog) {
      toast.error("ليس لديك صلاحية تعديل الفئات");
      return;
    }
    if (!selectedCategoryObj) return;
    const name = editCategoryName.trim();
    if (!name) {
      toast.error("يرجى إدخال اسم الفئة");
      return;
    }
    const prefix = (editCategoryPrefix.trim() || "ITM").toUpperCase();
    setCreating("edit_category");
    const id = selectedCategoryObj.id;
    const operationId = crypto.randomUUID();
    const record = { name, prefix };
    let { error } = await supabase.rpc("save_catalog_setting_offline", {
      _operation_id: operationId,
      _table: "categories",
      _id: id,
      _record: record,
    });
    if (isMissingFunction(error)) {
      const legacy = await supabase
        .from("categories")
        .update(record as never)
        .eq("id", id);
      error = legacy.error;
    }
    if (error && isTransientNetworkError(error)) {
      try {
        await enqueueRpc({
          id: operationId,
          name: "save_catalog_setting_offline",
          args: {
            _operation_id: operationId,
            _table: "categories",
            _id: id,
            _record: record as never,
          },
        });
        setLocalCategories((items) => items.map((c) => (c.id === id ? { ...c, name, prefix } : c)));
        setEditingCategory(false);
        setCreating(null);
        toast.info("حُفظ تعديل الفئة محلياً وسيُزامن عند عودة الاتصال");
        return;
      } catch (queueError) {
        setCreating(null);
        toast.error(queueError instanceof Error ? queueError.message : "تعذر حفظ الفئة محليًا");
        return;
      }
    }
    if (error) {
      setCreating(null);
      toast.error(
        error.code === "23505"
          ? "اسم الفئة أو البادئة مستخدم مسبقاً"
          : error.code === "42501"
            ? "ليس لديك صلاحية تعديل الفئات"
            : error.message,
      );
      return;
    }
    setLocalCategories((items) => items.map((c) => (c.id === id ? { ...c, name, prefix } : c)));
    setEditingCategory(false);
    setCreating(null);
    toast.success("تم تعديل الفئة وبداية الكود بنجاح");
  }

  async function createUnit() {
    if (!canCreateCatalog) {
      toast.error("ليس لديك صلاحية إدارة الوحدات");
      return;
    }
    const name = newUnit.trim();
    if (!name) return;
    setCreating("unit");
    const id = crypto.randomUUID();
    const operationId = crypto.randomUUID();
    const record = { name, factor: 1 };
    let { error } = await supabase.rpc("save_catalog_setting_offline", {
      _operation_id: operationId,
      _table: "units",
      _id: id,
      _record: record,
    });
    if (isMissingFunction(error)) {
      const legacy = await supabase.from("units").insert(record as never);
      error = legacy.error;
    }
    if (error && isTransientNetworkError(error)) {
      try {
        await enqueueRpc({
          id: operationId,
          name: "save_catalog_setting_offline",
          args: {
            _operation_id: operationId,
            _table: "units",
            _id: id,
            _record: record as never,
          },
        });
        setLocalUnits((items) => [
          ...items,
          { id, name, factor: 1, created_at: new Date().toISOString() },
        ]);
        setUnit(name);
        setNewUnit("");
        setAddingUnit(false);
        toast.info("حُفظت الوحدة على الجهاز وستُزامن عند عودة الاتصال");
        setCreating(null);
        return;
      } catch (queueError) {
        setCreating(null);
        toast.error(queueError instanceof Error ? queueError.message : "تعذر حفظ الوحدة محليًا");
        return;
      }
    }
    if (error) {
      setCreating(null);
      toast.error(
        error.code === "23505"
          ? "الوحدة موجودة مسبقاً"
          : error.code === "42501"
            ? "ليس لديك صلاحية إدارة الوحدات"
            : error.message,
      );
      return;
    }
    setLocalUnits((items) => [
      ...items,
      { id, name, factor: 1, created_at: new Date().toISOString() },
    ]);
    setUnit(name);
    setNewUnit("");
    setAddingUnit(false);
    setCreating(null);
    toast.success("تمت إضافة الوحدة");
  }

  async function createSupplier(): Promise<string | null> {
    const name = newSupplier.trim();
    if (!name) return null;
    setCreating("supplier");
    const id = crypto.randomUUID();
    const operationId = crypto.randomUUID();
    const args = {
      _operation_id: operationId,
      _id: id,
      _name: name,
      _phone: newSupplierPhone.trim(),
      _address: "",
      _notes: "",
    };
    let { error } = await supabase.rpc("save_supplier_offline", args);
    if (isMissingFunction(error)) {
      const legacy = await supabase.rpc("save_supplier", {
        _id: id,
        _name: name,
        _phone: newSupplierPhone.trim(),
        _address: "",
        _notes: "",
      });
      error = legacy.error;
    }
    if (error && isTransientNetworkError(error)) {
      try {
        await enqueueRpc({ id: operationId, name: "save_supplier_offline", args });
      } catch (queueError) {
        setCreating(null);
        toast.error(queueError instanceof Error ? queueError.message : "تعذر حفظ المورد محليًا");
        return null;
      }
      setSuppliers((items) => [
        ...items,
        {
          id,
          name,
          phone: newSupplierPhone.trim(),
          address: "",
          notes: null,
          code: null,
          active: true,
          po_method: "manual",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ]);
      setSupplierLinks((links) => [
        ...links,
        { supplier_id: id, supplier_sku: "", last_cost: "0" },
      ]);
      setNewSupplier("");
      setNewSupplierPhone("");
      setAddingSupplier(false);
      setCreating(null);
      toast.info("حُفظ المورد على الجهاز وستُزامن عند عودة الاتصال");
      return id;
    }
    if (error) {
      setCreating(null);
      toast.error(error.code === "23505" ? "المورد موجود مسبقاً" : error.message);
      return null;
    }
    setSuppliers((items) => [
      ...items,
      {
        id,
        name,
        phone: newSupplierPhone.trim(),
        address: "",
        notes: null,
        code: null,
        active: true,
        po_method: "manual",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ]);
    setSupplierLinks((links) => [...links, { supplier_id: id, supplier_sku: "", last_cost: "0" }]);
    setNewSupplier("");
    setNewSupplierPhone("");
    setAddingSupplier(false);
    setCreating(null);
    toast.success("تمت إضافة المورد وربطه بالصنف");
    return id;
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const n = (k: string) => Number(f.get(k) || 0);
    const primarySupplierName =
      supplierLinks
        .map((l) => suppliers.find((s) => s.id === l.supplier_id)?.name)
        .find((name): name is string => !!name) ?? null;
    // Store base unit "حبة" when a multi-piece entry unit is used for a new product
    // so downstream screens never double-multiply the already-converted opening stock.
    const savedProductUnit = !p && entryUnitFactor > 1 ? FIXED_UNITS[0].name : unit;

    const row = {
      name: String(f.get("name") || "").trim(),
      category_id: category === NONE ? null : category,
      warehouse_id: warehouse === NONE || warehouse === ALL_WAREHOUSES ? null : warehouse,
      shelf: shelf.trim() || null,
      unit: savedProductUnit,
      pack_capacity: effectivePackCapacity,
      cost: n("cost"),
      price: f.has("price") ? n("price") : (p?.price ?? 0),
      price_special: n("price_special"),
      price_half: n("price_half"),
      price_wholesale: n("price_wholesale"),
      price_bulk: n("price_bulk"),
      supplier: supplierLinks.length ? primarySupplierName : (p?.supplier ?? null),
      image_url: image?.startsWith("data:image/") ? (p?.image_url ?? null) : image,
      attributes: attrs,
      ...(productCode.trim() ? { code: productCode.trim() } : {}),
      ...(p ? { barcode: code.trim() || null } : code.trim() ? { barcode: code.trim() } : {}),
    };
    const allowedRow = Object.fromEntries(
      Object.entries(row).filter(([key]) => {
        if (key === "code") return isManager || canField("code");
        if (key === "barcode") return isManager || canField("barcode");
        if (key === "shelf") return isManager || canField("shelf");
        if (key === "category_id") return isManager || canField("category_id");
        if (key === "attributes") return visibleFields.length > 0;
        return (
          canField(key) &&
          (!["cost", ...PRICE_TIERS.map((t) => t.key)].includes(key) || canAction("prices.update"))
        );
      }),
    ) as Partial<typeof row>;
    if (!p && !allowedRow.name) {
      toast.error("إضافة صنف تحتاج صلاحية الاسم");
      return;
    }
    const isSingleWarehouse = warehouse !== NONE && warehouse !== ALL_WAREHOUSES;
    const openingBalances =
      !p && balanceAllowed
        ? visibleOpeningWarehouses
            .map((item) => {
              const entered = Number(stocks[item.id]?.qty || 0);
              const calc = calculateAllUnitBalances(
                entered,
                unit,
                entryUnitOptions,
                effectivePackCapacity,
              );
              const resolvedShelf =
                stocks[item.id]?.shelf?.trim() || (isSingleWarehouse ? shelf.trim() : "");
              return {
                warehouse_id: item.id,
                quantity: calc.base_quantity,
                shelf: resolvedShelf,
                entry_unit: calc.entry_unit,
                entry_quantity: calc.entry_quantity,
                entry_factor: calc.entry_factor,
                unit_balances: calc.units.map((u) => ({
                  unit_name: u.unit_name,
                  factor: u.factor,
                  balance: u.balance,
                })),
              };
            })
            .filter((item) => Number.isFinite(item.quantity) && item.quantity > 0)
        : [];
    const unitsPayload =
      canField("unit") && extraUnits.length
        ? extraUnits
            .filter((u) => u.unit_name.trim())
            .map((u, i) => ({
              unit_name: u.unit_name.trim(),
              factor: Number(u.factor) || 1,
              is_base: false,
              sort_order: i,
            }))
        : [];
    const supplierPayload =
      canField("supplier") && supplierLinks.length
        ? supplierLinks
            .filter((l) => l.supplier_id)
            .map((l) => ({
              supplier_id: l.supplier_id,
              supplier_sku: l.supplier_sku.trim() || null,
              last_cost: Number(l.last_cost) || 0,
            }))
        : [];
    const shouldSaveUnits =
      canField("unit") && (unitsPayload.length > 0 || loadedProductUnits.length > 0);
    const shouldSaveSuppliers =
      canField("supplier") && (supplierPayload.length > 0 || loadedSuppliers.length > 0);

    setBusy(true);
    const productId = p?.id ?? crypto.randomUUID();
    const operationId = crypto.randomUUID();
    const offlineRow = {
      ...allowedRow,
      updated_at: (p as { updated_at?: string | null } | undefined)?.updated_at ?? null,
      image_url: p?.image_url ?? null,
    };
    const offlineArgs = {
      _operation_id: operationId,
      _id: productId,
      _product: offlineRow,
      _attributes: visibleFields.length
        ? Object.fromEntries(Object.entries(attrs).filter(([k]) => canField(`attribute:${k}`)))
        : {},
      _balances: openingBalances.map((b) => ({
        warehouse_id: b.warehouse_id,
        quantity: b.quantity,
      })),
    };
    const pendingImage = image?.startsWith("data:image/") ? image : null;
    const enqueueExtras = async () => {
      if (shouldSaveUnits) {
        await enqueueRpc({
          id: crypto.randomUUID(),
          name: "save_product_units_offline",
          args: {
            _operation_id: crypto.randomUUID(),
            _product: productId,
            _units: unitsPayload,
          },
        });
      }
      if (openingBalances.length > 0) {
        await enqueueRpc({
          id: crypto.randomUUID(),
          name: "save_product_opening_balances_offline",
          args: {
            _operation_id: crypto.randomUUID(),
            _product: productId,
            _balances: openingBalances,
          },
        });
      }
      if (shouldSaveSuppliers) {
        await enqueueRpc({
          id: crypto.randomUUID(),
          name: "save_product_suppliers_offline",
          args: {
            _operation_id: crypto.randomUUID(),
            _product: productId,
            _items: supplierPayload,
          },
        });
      }
    };
    const saveOffline = async () => {
      await enqueueRpc({
        id: operationId,
        name: "save_product_offline",
        args: offlineArgs as never,
      });
      await enqueueExtras();
      if (pendingImage) {
        const imageOperationId = crypto.randomUUID();
        await enqueueRpc({
          id: imageOperationId,
          name: "upload_product_image_offline",
          args: {
            _operation_id: imageOperationId,
            _product_id: productId,
            _data_url: pendingImage,
          },
        });
      }
    };
    // Persist custom units first so opening balance server calculation includes them.
    const saveRelations = async () => {
      if (shouldSaveUnits) {
        const { error } = await supabase.rpc("save_product_units", {
          _product: productId,
          _units: unitsPayload,
        });
        if (error && !isMissingFunction(error)) {
          const msg = errorMessage(error);
          if (/isnot unique|already exists|23505|duplicate/i.test(msg)) {
            console.warn("Product units already exist, skipping:", msg);
          } else {
            return `تعذر حفظ الوحدات: ${msg}`;
          }
        }
      }
      if (openingBalances.length > 0) {
        const { error } = await supabase.rpc("save_product_opening_balances", {
          _product: productId,
          _balances: openingBalances,
        });
        if (isMissingFunction(error)) {
          const legacy = await supabase.rpc("set_initial_stocks", {
            _product: productId,
            _balances: openingBalances.map((b) => ({
              warehouse_id: b.warehouse_id,
              quantity: b.quantity,
            })),
          });
          if (legacy.error) return `تعذر حفظ الأرصدة الافتتاحية: ${legacy.error.message}`;
        } else if (error) {
          const msg = errorMessage(error);
          // الرصيد الافتتاحي قد يكون مسجلاً مسبقاً — لا نعتبره خطأً فاتحاً
          if (/isnot unique|already exists|23505|duplicate/i.test(msg)) {
            console.warn("Opening stock already exists, skipping:", msg);
          } else {
            return `تعذر حفظ الأرصدة الافتتاحية: ${msg}`;
          }
        }
      }
      if (shouldSaveSuppliers) {
        const { error } = await supabase.rpc("save_product_suppliers", {
          _product: productId,
          _items: supplierPayload,
        });
        if (error && !isMissingFunction(error)) {
          const msg = errorMessage(error);
          if (/isnot unique|already exists|23505|duplicate/i.test(msg)) {
            console.warn("Product suppliers already exist, skipping:", msg);
          } else {
            return `تعذر ربط الموردين: ${msg}`;
          }
        }
      }
      return null;
    };

    const shouldPrintAfterSave = printAfterSaveRef.current;
    printAfterSaveRef.current = false;

    if (p) {
      delete allowedRow.attributes;
      const { error } = await supabase.from("products").update(allowedRow).eq("id", p.id);
      if (error && isTransientNetworkError(error)) {
        try {
          await saveOffline();
        } catch (queueError) {
          setBusy(false);
          toast.error(queueError instanceof Error ? queueError.message : "تعذر حفظ العملية محليًا");
          return;
        }
        setBusy(false);
        toast.info("حُفظ تعديل الصنف وصورته على هذا الجهاز وسيُزامنان عند عودة الاتصال");
        if (shouldPrintAfterSave) {
          printBarcodeLabels({
            name: String(row.name ?? p.name),
            custom_barcode: p.custom_barcode,
            barcode: code.trim() || null,
            code: productCode.trim() || p.code,
            price: Number(row.price ?? p.price ?? 0),
          });
        }
        onOpenChange(false);
        return;
      }
      if (error) {
        setBusy(false);
        toast.error(error.code === "23505" ? "الباركود أو الكود مستخدم لصنف آخر" : error.message);
        return;
      }
      if (visibleFields.length) {
        const { error: attrError } = await supabase.rpc("save_product_attributes", {
          _product: p.id,
          _attributes: Object.fromEntries(
            Object.entries(attrs).filter(([k]) => canField(`attribute:${k}`)),
          ),
        });
        if (attrError) {
          setBusy(false);
          toast.error(attrError.message);
          return;
        }
      }
      const relationError = await saveRelations();
      if (relationError) {
        setBusy(false);
        toast.error(relationError);
        return;
      }
      setBusy(false);
      toast.success("تم حفظ التعديلات");
      if (shouldPrintAfterSave) {
        printBarcodeLabels({
          name: String(row.name ?? p.name),
          custom_barcode: p.custom_barcode,
          barcode: code.trim() || null,
          code: productCode.trim() || p.code,
          price: Number(row.price ?? p.price ?? 0),
        });
      }
    } else {
      const { data, error } = await supabase
        .from("products")
        .insert({ ...allowedRow, id: productId } as typeof row)
        .select("id")
        .single();
      if (error && isTransientNetworkError(error)) {
        try {
          await saveOffline();
        } catch (queueError) {
          setBusy(false);
          toast.error(queueError instanceof Error ? queueError.message : "تعذر حفظ العملية محليًا");
          return;
        }
        setBusy(false);
        toast.info("حُفظ الصنف وصورته على هذا الجهاز وسيُزامنان عند عودة الاتصال");
        if (shouldPrintAfterSave) {
          printBarcodeLabels({
            name: String(row.name ?? ""),
            barcode: code.trim() || null,
            code: productCode.trim() || null,
            price: Number(row.price ?? 0),
          });
        }
        onOpenChange(false);
        return;
      }
      if (error) {
        setBusy(false);
        toast.error(error.code === "23505" ? "الباركود أو الكود مستخدم لصنف آخر" : error.message);
        return;
      }
      if (data) {
        const relationError = await saveRelations();
        if (relationError) {
          setBusy(false);
          toast.error(`أُضيف الصنف لكن ${relationError}`);
          return;
        }
      }
      setBusy(false);
      if (openingBalances.length > 0) {
        const totalBase = openingBalances.reduce((acc, b) => acc + b.quantity, 0);
        const whNames = openingBalances
          .map((b) => warehouses.find((w) => w.id === b.warehouse_id)?.name)
          .filter((name): name is string => Boolean(name))
          .join("، ");
        toast.success(
          `تمت إضافة الصنف وحفظ الرصيد الافتتاحي (${totalBase.toLocaleString("en-US", { maximumFractionDigits: 4 })} حبة)${whNames ? ` في ${whNames}` : ""}`,
        );
      } else {
        toast.success("تمت إضافة الصنف");
      }
      if (shouldPrintAfterSave && data) {
        let saved = data as {
          name?: string | null;
          code?: string | null;
          custom_barcode?: string | null;
          barcode?: string | null;
          price?: number | null;
        };
        try {
          const lookup = await (
            supabase.from as unknown as (table: string) => {
              select: (cols: string) => {
                eq: (col: string, val: string) => PromiseLike<{ data?: unknown[] | null }>;
              };
            }
          )("visible_products")
            .select("name, code, custom_barcode, barcode, price")
            .eq("id", productId);
          const fetched = Array.isArray(lookup.data) ? lookup.data[0] : null;
          if (fetched) {
            saved = fetched as typeof saved;
          }
        } catch {
          // Fallback to insert response data if visible_products lookup is unavailable.
        }
        printBarcodeLabels({
          name: saved.name ?? String(row.name ?? ""),
          custom_barcode: saved.custom_barcode,
          barcode: saved.barcode ?? (code.trim() || null),
          code: saved.code ?? (productCode.trim() || null),
          price: saved.price ?? Number(row.price ?? 0),
        });
      }
    }
    if (pendingImage && session?.user.id) {
      try {
        const imageUrl = await uploadProductImage(
          session.user.id,
          productId,
          operationId,
          pendingImage,
        );
        const { error: imageError } = await supabase
          .from("products")
          .update({ image_url: imageUrl })
          .eq("id", productId);
        if (imageError) throw imageError;
      } catch (imageError) {
        if (isTransientNetworkError(imageError)) {
          const imageOperationId = crypto.randomUUID();
          try {
            await enqueueRpc({
              id: imageOperationId,
              name: "upload_product_image_offline",
              args: {
                _operation_id: imageOperationId,
                _product_id: productId,
                _data_url: pendingImage,
              },
            });
            toast.info("تم حفظ الصنف، وحُفظت صورته لمزامنتها عند عودة الاتصال");
          } catch (queueError) {
            toast.error(
              queueError instanceof Error
                ? queueError.message
                : "حُفظ الصنف لكن تعذر حفظ الصورة محليًا",
            );
          }
        } else {
          toast.error(`تم حفظ الصنف لكن تعذر رفع الصورة: ${errorMessage(imageError)}`);
        }
      }
    }
    onOpenChange(false);
  }

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
        <div className="grid grid-cols-2 gap-3.5 sm:gap-4">
          {isAutoLoaded && p && (
            <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
              <span className="font-medium text-foreground">
                تم تحميل بيانات صنف مسجّل مسبقاً ({p.name}) للتعديل.
              </span>
              {onResetToNew && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2.5 text-xs"
                  onClick={onResetToNew}
                >
                  <RotateCcw className="size-3" />
                  صنف جديد
                </Button>
              )}
            </div>
          )}
          <div className="col-span-2 flex gap-3 items-start">
            {canField("image_url") && (
              <div className="flex flex-col gap-2 shrink-0">
                <div
                  className="relative size-24 rounded-lg border-2 border-dashed grid place-items-center cursor-pointer overflow-hidden bg-muted hover:border-primary/60 transition-colors"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const dropped = e.dataTransfer.files?.[0];
                    if (dropped) pickImage(dropped);
                  }}
                >
                  {image ? (
                    <img
                      src={image}
                      alt="صورة الصنف"
                      referrerPolicy="no-referrer"
                      className="size-full object-cover"
                    />
                  ) : (
                    <ImagePlus className="size-7 text-muted-foreground" />
                  )}
                  {image && (
                    <Button
                      size="icon"
                      variant="ghost"
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        setImage(null);
                      }}
                      className="absolute top-1 left-1 rounded-full bg-card p-0.5"
                      aria-label="حذف الصورة"
                    >
                      <X className="size-3" />
                    </Button>
                  )}
                </div>
                <label className="inline-flex cursor-pointer items-center justify-center rounded border bg-background px-1.5 py-0.5 text-[11px] font-medium hover:bg-muted">
                  <span>رفع صورة</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      pickImage(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
            )}
            <div className="flex-1 space-y-2">
              {canField("name") && (
                <div className="space-y-1">
                  <Label htmlFor="product-name-input">اسم الصنف *</Label>
                  <Input
                    id="product-name-input"
                    name="name"
                    required
                    placeholder="أدخل اسم الصنف"
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                  />
                </div>
              )}
              {p && (isManager || canField("code")) ? (
                <div className="space-y-1.5 p-3 rounded-lg border bg-muted/20">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <Label htmlFor="product-code-input" className="text-xs font-semibold">
                        كود الصنف (الداخلي)
                      </Label>
                      <Badge variant="secondary" className="text-[10px] h-4 px-1.5">
                        صلاحية المدير: تعديل متاح
                      </Badge>
                    </div>
                    {selectedCategoryObj?.prefix && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-6 px-2 text-[11px] gap-1 text-primary border-primary/20 hover:bg-primary/10"
                        onClick={applyCategoryPrefixToCode}
                        title="تطبيق بادئة الفئة المحددة على كود الصنف"
                      >
                        <Tag className="size-3" />
                        تطبيق بداية كود الفئة ({selectedCategoryObj.prefix})
                      </Button>
                    )}
                  </div>
                  <div className="flex gap-1.5">
                    <Input
                      id="product-code-input"
                      dir="ltr"
                      className="font-mono text-xs h-8 tracking-wider uppercase"
                      value={productCode}
                      onChange={(e) => setProductCode(e.target.value.toUpperCase())}
                      placeholder="مثال: ELEC-0045 أو ITM-1002"
                    />
                    {productCode && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 px-2 text-xs text-muted-foreground hover:text-destructive"
                        onClick={() => setProductCode("")}
                        title="تفريغ الكود"
                      >
                        <X className="size-3.5" />
                      </Button>
                    )}
                  </div>
                  <div className="text-[11px] text-muted-foreground flex justify-between items-center">
                    <span>
                      الباركود الخاص للمحل (تلقائي):{" "}
                      <b dir="ltr" className="font-mono text-foreground">
                        {p.custom_barcode || "غير متوفر"}
                      </b>
                    </span>
                  </div>
                </div>
              ) : p ? (
                <div className="text-xs text-muted-foreground">
                  الكود: <b dir="ltr">{p.code}</b> · الباركود الخاص:{" "}
                  <b dir="ltr">{p.custom_barcode}</b>
                </div>
              ) : (
                <div className="text-xs text-muted-foreground">
                  كود الصنف والباركود الخاص (628…) يتولدان تلقائياً عند الحفظ بناءً على بداية كود
                  الفئة ({selectedCategoryObj?.prefix || "ITM"}).
                </div>
              )}
            </div>
          </div>
          {canField("barcode") && (
            <div className="col-span-2 space-y-1">
              <div className="flex items-center justify-between">
                <Label htmlFor="product-manufacturer-barcode">الباركود الأساسي (المصنع)</Label>
                {isManager && (
                  <Badge
                    variant="outline"
                    className="text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-200 text-[10px] h-4"
                  >
                    صلاحية المدير: تعديل وحفظ متاح
                  </Badge>
                )}
              </div>
              <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                <div className="relative min-w-0 flex-1">
                  <Barcode className="absolute right-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                  <Input
                    id="product-manufacturer-barcode"
                    ref={barcodeInputRef}
                    className="pr-10 pl-8 font-mono text-xs sm:text-sm"
                    dir="ltr"
                    value={code}
                    onChange={(e) => {
                      const next = dedupeDoubleBarcode(e.target.value, lastScannedRef.current);
                      setCode(next);
                      if (!next) lastScannedRef.current = null;
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        e.stopPropagation();
                        const clean = dedupeDoubleBarcode(code, lastScannedRef.current);
                        if (clean) {
                          lastScannedRef.current = clean;
                          setCode(clean);
                          if (!p) void lookupExistingProductByBarcode(clean);
                          e.currentTarget.select();
                        }
                      }
                    }}
                    placeholder="مسح باركود المصنع أو إدخاله يدوياً"
                  />
                  {code && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="absolute left-1 top-1/2 -translate-y-1/2 h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                      onClick={() => {
                        setCode("");
                        lastScannedRef.current = null;
                        toast.info("تم تفريغ الباركود المصنعي");
                      }}
                      title="تفريغ الباركود"
                    >
                      <X className="size-3.5" />
                    </Button>
                  )}
                </div>
                <BarcodeScanner
                  onDetected={(scanned) => {
                    applyScannedBarcode(scanned);
                    return false;
                  }}
                />
              </div>
            </div>
          )}
          {canField("category_id") && (
            <div className="col-span-2 space-y-2 rounded-lg border bg-card/60 p-3 shadow-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Label className="font-medium text-sm">القسم / الفئة</Label>
                  {selectedCategoryObj?.prefix && (
                    <Badge variant="outline" className="text-xs font-mono font-medium">
                      بداية الكود: {selectedCategoryObj.prefix}
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  {(canCreateCatalog || isManager) && selectedCategoryObj && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                      onClick={() => {
                        setEditingCategory((v) => !v);
                        setAddingCategory(false);
                      }}
                      title="تعديل اسم وبداية كود الفئة المحددة"
                    >
                      <Pencil className="size-3.5 ml-1" />
                      تعديل الفئة
                    </Button>
                  )}
                  {(canCreateCatalog || isManager) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs text-primary hover:text-primary"
                      onClick={() => {
                        setAddingCategory((v) => !v);
                        setEditingCategory(false);
                      }}
                      title="إضافة فئة جديدة مع بداية كود مخصصة"
                    >
                      <Plus className="size-3.5 ml-1" />
                      فئة جديدة
                    </Button>
                  )}
                </div>
              </div>

              {/* Category Select Dropdown */}
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="اختر الفئة" />
                </SelectTrigger>
                <SelectContent side="bottom">
                  <SelectItem value={NONE}>بدون فئة</SelectItem>
                  {localCategories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name} — بداية الكود: [{c.prefix || "ITM"}]
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {/* Inline Add Category Form */}
              {addingCategory && (canCreateCatalog || isManager) && (
                <div className="space-y-2 rounded-md border border-primary/20 bg-primary/5 p-2.5 text-xs">
                  <div className="font-semibold text-primary">إضافة فئة جديدة مع بداية الكود</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs">اسم الفئة *</Label>
                      <Input
                        autoFocus
                        value={newCategory}
                        placeholder="مثال: إلكترونيات، عطور، حلويات"
                        onChange={(e) => setNewCategory(e.target.value)}
                        className="h-8 text-xs bg-background"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">بداية الكود (البادئة) *</Label>
                      <Input
                        dir="ltr"
                        value={newCategoryPrefix}
                        placeholder="مثال: ELEC أو PRF أو ITM"
                        onChange={(e) => setNewCategoryPrefix(e.target.value.toUpperCase())}
                        className="h-8 text-xs font-mono uppercase bg-background"
                        maxLength={10}
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-3 text-xs"
                      onClick={() => setAddingCategory(false)}
                      disabled={creating === "category"}
                    >
                      إلغاء
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 px-3 text-xs gap-1"
                      onClick={createCategory}
                      disabled={creating === "category" || !newCategory.trim()}
                    >
                      {creating === "category" ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : (
                        <Plus className="size-3" />
                      )}
                      حفظ الفئة
                    </Button>
                  </div>
                </div>
              )}

              {/* Inline Edit Category Form */}
              {editingCategory && selectedCategoryObj && (canCreateCatalog || isManager) && (
                <div className="space-y-2 rounded-md border border-amber-500/20 bg-amber-500/5 p-2.5 text-xs">
                  <div className="font-semibold text-amber-700 dark:text-amber-400">
                    تعديل بيانات الفئة وبداية الكود ({selectedCategoryObj.name})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs">اسم الفئة *</Label>
                      <Input
                        autoFocus
                        value={editCategoryName}
                        placeholder="اسم الفئة"
                        onChange={(e) => setEditCategoryName(e.target.value)}
                        className="h-8 text-xs bg-background"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">بداية الكود (البادئة) *</Label>
                      <Input
                        dir="ltr"
                        value={editCategoryPrefix}
                        placeholder="مثال: ELEC أو ITM"
                        onChange={(e) => setEditCategoryPrefix(e.target.value.toUpperCase())}
                        className="h-8 text-xs font-mono uppercase bg-background"
                        maxLength={10}
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-3 text-xs"
                      onClick={() => setEditingCategory(false)}
                      disabled={creating === "edit_category"}
                    >
                      إلغاء
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 px-3 text-xs gap-1 bg-amber-600 hover:bg-amber-700 text-white"
                      onClick={updateCategory}
                      disabled={creating === "edit_category" || !editCategoryName.trim()}
                    >
                      {creating === "edit_category" ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : (
                        <Pencil className="size-3" />
                      )}
                      حفظ تعديل الفئة
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
          {canField("warehouse_id") && (
            <div
              className={canField("shelf") || isManager ? "col-span-2 sm:col-span-1" : "col-span-2"}
            >
              <Pick
                label="المستودع الافتراضي"
                value={warehouse}
                onChange={setWarehouse}
                items={
                  !p && balanceAllowed && warehouses.length > 0
                    ? [
                        [ALL_WAREHOUSES, "كل المستودعات"],
                        ...warehouses.map((w) => [w.id, w.name] as [string, string]),
                      ]
                    : warehouses.map((w) => [w.id, w.name] as [string, string])
                }
              />
            </div>
          )}
          {(canField("shelf") || isManager) && (
            <div
              className={
                canField("warehouse_id")
                  ? "col-span-2 sm:col-span-1 space-y-1.5"
                  : "col-span-2 space-y-1.5"
              }
            >
              <div className="flex items-center justify-between gap-1">
                <Label htmlFor="product-shelf">موقع الرف / الخزنة</Label>
                {p && isManager && (
                  <Badge
                    variant="outline"
                    className="text-blue-700 bg-blue-50 dark:bg-blue-950/40 dark:text-blue-300 border-blue-200 text-[10px] h-4"
                  >
                    تعديل الرف متاح للمدير
                  </Badge>
                )}
              </div>
              <div className="relative">
                <Input
                  id="product-shelf"
                  name="shelf"
                  placeholder="مثال: رف A3"
                  value={shelf}
                  onChange={(e) => setShelf(e.target.value)}
                  className={shelf ? "pl-8" : ""}
                />
                {shelf && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="absolute left-1 top-1/2 -translate-y-1/2 h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                    onClick={() => setShelf("")}
                    title="تفريغ موقع الرف"
                  >
                    <X className="size-3.5" />
                  </Button>
                )}
              </div>
              {p && (
                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                  {["رف A1", "رف A2", "رف B1", "واجهة العرض", "المستودع الرئيسي", "خزنة 1"].map(
                    (sugg) => (
                      <button
                        key={sugg}
                        type="button"
                        onClick={() => setShelf(sugg)}
                        className="text-[11px] px-2 py-0.5 rounded border border-dashed border-border bg-muted/40 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                      >
                        {sugg}
                      </button>
                    ),
                  )}
                </div>
              )}
            </div>
          )}
          {canField("unit") && (
            <div
              className={
                canField("pack_capacity")
                  ? "col-span-2 sm:col-span-1 space-y-1"
                  : "col-span-2 space-y-1"
              }
            >
              <CreatablePick
                label="وحدة الإدخال"
                value={unit}
                onChange={setUnit}
                items={entryUnitOptions.map(
                  (u) =>
                    [u.name, u.factor === 1 ? u.name : `${u.name} (×${u.factor})`] as [
                      string,
                      string,
                    ],
                )}
                allowNone={false}
                canCreate={canCreateCatalog}
                adding={addingUnit}
                onToggleAdd={() => setAddingUnit((v) => !v)}
                draft={newUnit}
                onDraft={setNewUnit}
                onConfirm={createUnit}
                busy={creating === "unit"}
                placeholder="اسم الوحدة الجديدة"
              />
              {!p && entryUnitFactor > 1 && (
                <p className="text-[11px] text-muted-foreground">
                  سيُحوّل الرصيد الافتتاحي تلقائياً إلى الحبة (×{entryUnitFactor}) ويُحفظ الصنف بالوحدة
                  الأساسية «حبة».
                </p>
              )}
            </div>
          )}
          {canField("pack_capacity") && (
            <div
              className={
                canField("unit") ? "col-span-2 sm:col-span-1 space-y-1" : "col-span-2 space-y-1"
              }
            >
              <Label htmlFor="product-pack-capacity">سعة الكرتون (اختياري)</Label>
              <div className="relative">
                <Input
                  id="product-pack-capacity"
                  name="pack_capacity"
                  type="number"
                  min="2"
                  step="any"
                  placeholder="بدون كرتون"
                  value={packCapacity}
                  onChange={(e) => setPackCapacity(e.target.value)}
                  className={packCapacity ? "pl-8" : ""}
                />
                {packCapacity && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="absolute left-1 top-1/2 -translate-y-1/2 h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                    onClick={() => setPackCapacity("")}
                    title="إزالة وحدة الكرتون"
                    aria-label="إزالة وحدة الكرتون"
                  >
                    <X className="size-3.5" />
                  </Button>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground">
                {(() => {
                  const trimmed = packCapacity.trim();
                  if (!trimmed) return "اتركه فارغاً ليبقى الصنف بدون وحدة كرتون.";
                  const val = Number(trimmed);
                  if (Number.isFinite(val) && val > 1) {
                    return `سيتم تفعيل: كرتون (${val}) · نص كرتون (${val / 2})`;
                  }
                  return "أدخل عدداً أكبر من 1 لتفعيل وحدة الكرتون أو اتركه فارغاً.";
                })()}
              </p>
            </div>
          )}

          {/* Optional product-specific custom units (collapsed by default to keep New Product clean). */}
          {canField("unit") && (
            <div className="col-span-2 space-y-2 rounded-lg border border-dashed bg-muted/25 p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowExtraUnits((v) => !v)}
                  className="flex items-center gap-1.5 text-xs font-medium text-foreground hover:text-primary"
                >
                  {showExtraUnits ? (
                    <ChevronUp className="size-3.5" />
                  ) : (
                    <ChevronDown className="size-3.5" />
                  )}
                  وحدة خاصة بالصنف (اختياري)
                  {extraUnits.length > 0 && (
                    <Badge variant="secondary" className="text-[10px] h-4 px-1.5">
                      {extraUnits.length}
                    </Badge>
                  )}
                </button>
                <span className="text-[10px] text-muted-foreground">
                  الوحدات الرسمية: {FIXED_UNITS.map((u) => `${u.name}=${u.factor}`).join(" · ")}
                </span>
              </div>
              {(showExtraUnits || extraUnits.length > 0) && (
                <div className="space-y-2 pt-1">
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() =>
                        setExtraUnits((list) => [...list, { unit_name: "", factor: "1" }])
                      }
                    >
                      <Plus className="size-3.5 ml-1" /> إضافة وحدة
                    </Button>
                  </div>
                  {extraUnits.map((row, index) => (
                    <div key={index} className="flex items-end gap-2">
                      <div className="flex-1 space-y-1">
                        <Label className="text-xs">الوحدة {index + 1}</Label>
                        <Select
                          value={row.unit_name || NONE}
                          onValueChange={(v) =>
                            setExtraUnits((list) =>
                              list.map((r, i) =>
                                i === index ? { ...r, unit_name: v === NONE ? "" : v } : r,
                              ),
                            )
                          }
                        >
                          <SelectTrigger className="bg-card h-8 text-xs">
                            <SelectValue placeholder="اختر وحدة" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={NONE}>—</SelectItem>
                            {mergedUnitOptions.map((u) => (
                              <SelectItem key={u.name} value={u.name}>
                                {u.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="w-28 space-y-1">
                        <Label className="text-xs">تساوي (حبة)</Label>
                        <Input
                          type="number"
                          min="0.01"
                          step="any"
                          className="bg-card h-8 text-xs"
                          value={row.factor}
                          onChange={(e) =>
                            setExtraUnits((list) =>
                              list.map((r, i) =>
                                i === index ? { ...r, factor: e.target.value } : r,
                              ),
                            )
                          }
                        />
                      </div>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        aria-label="حذف الوحدة"
                        onClick={() => setExtraUnits((list) => list.filter((_, i) => i !== index))}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {canField("cost") && (
            <div className="col-span-2 sm:col-span-1 space-y-1">
              <Label htmlFor="product-cost-input">تكلفة الشراء</Label>
              <Input
                id="product-cost-input"
                disabled={!canAction("prices.update")}
                name="cost"
                type="number"
                step="0.01"
                min="0"
                placeholder="0"
                defaultValue={p?.cost ?? ""}
              />
            </div>
          )}
          <div
            className={
              canField("cost") ? "col-span-2 sm:col-span-1 space-y-1" : "col-span-2 space-y-1"
            }
          >
            {canField("price") && (
              <>
                <Label htmlFor="product-retail-price">سعر البيع (تجزئة)</Label>
                <Input
                  id="product-retail-price"
                  name="price"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0"
                  disabled={!canAction("prices.update")}
                  value={retailPrice}
                  onChange={(e) => setRetailPrice(e.target.value)}
                />
              </>
            )}
          </div>
          <div className="col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-lg bg-muted/60 p-2.5">
            {PRICE_TIERS.filter((t) => t.key !== "price" && canField(t.key)).map((t) => (
              <div key={t.key} className="space-y-1">
                <Label className="text-xs">{t.label}</Label>
                <Input
                  name={t.key}
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0"
                  className="bg-card h-8 text-xs"
                  disabled={!canAction("prices.update")}
                  defaultValue={p?.[t.key] ?? ""}
                />
              </div>
            ))}
          </div>

          {!p && balanceAllowed && warehouses.length > 0 && (
            <div className="col-span-2 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label>
                  {warehouse === ALL_WAREHOUSES
                    ? "الرصيد الافتتاحي في كل مستودع"
                    : selectedWarehouseName
                      ? `الرصيد الافتتاحي — ${selectedWarehouseName}`
                      : "الرصيد الافتتاحي"}
                </Label>
                <span className="text-[11px] text-muted-foreground">
                  وحدة الإدخال: <b className="text-foreground">{unit}</b>
                  {entryUnitFactor > 1 ? ` (×${entryUnitFactor} حبة)` : ""}
                </span>
              </div>
              {visibleOpeningWarehouses.length === 0 ? (
                <p className="rounded-lg border border-dashed bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                  اختر مستودعاً لعرض خانة الرصيد الافتتاحي، أو اختر «كل المستودعات».
                </p>
              ) : (
                <div className="space-y-2">
                  <div
                    className={
                      visibleOpeningWarehouses.length > 1
                        ? "grid gap-2 sm:grid-cols-2"
                        : "grid gap-2"
                    }
                  >
                    {visibleOpeningWarehouses.map((item) => {
                      const entered = Number(stocks[item.id]?.qty || 0);
                      const calc = calculateAllUnitBalances(
                        entered,
                        unit,
                        entryUnitOptions,
                        effectivePackCapacity,
                      );
                      return (
                        <div key={item.id} className="space-y-2 rounded-lg border bg-card p-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <Label
                              htmlFor={`initial-stock-${item.id}`}
                              className="text-xs font-semibold"
                            >
                              {item.name}
                            </Label>
                            {calc.base_quantity > 0 && (
                              <span className="text-[11px] font-semibold text-primary">
                                {entryUnitFactor > 1 ? `${entered} ${unit} = ` : "= "}
                                {calc.base_quantity.toLocaleString("en-US", {
                                  maximumFractionDigits: 4,
                                })}{" "}
                                حبة
                              </span>
                            )}
                          </div>
                          <div className="flex gap-2">
                            <Input
                              id={`initial-stock-${item.id}`}
                              type="number"
                              min="0"
                              step="any"
                              placeholder={`الكمية (${unit})`}
                              className="h-8 text-xs"
                              value={stocks[item.id]?.qty ?? ""}
                              onChange={(event) =>
                                setStocks((values) => ({
                                  ...values,
                                  [item.id]: {
                                    qty: event.target.value,
                                    shelf: values[item.id]?.shelf ?? "",
                                  },
                                }))
                              }
                            />
                            <Input
                              type="text"
                              placeholder={
                                warehouse !== ALL_WAREHOUSES && shelf.trim()
                                  ? `الرف (افتراضي: ${shelf.trim()})`
                                  : "الرف (اختياري)"
                              }
                              className="flex-1 h-8 text-xs"
                              value={stocks[item.id]?.shelf ?? ""}
                              onChange={(event) =>
                                setStocks((values) => ({
                                  ...values,
                                  [item.id]: {
                                    qty: values[item.id]?.qty ?? "",
                                    shelf: event.target.value,
                                  },
                                }))
                              }
                            />
                          </div>
                          {calc.base_quantity > 0 && (
                            <div className="space-y-1.5 rounded-md border border-border/60 bg-muted/40 p-2">
                              <div className="text-[10px] font-medium text-muted-foreground">
                                الرصيد المحسوب تلقائياً بكل الوحدات (يُحفظ في «{item.name}»):
                              </div>
                              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                                {calc.units.map((u) => (
                                  <div
                                    key={u.unit_name}
                                    className={`rounded border px-2 py-1 text-[11px] leading-tight ${
                                      u.is_entry
                                        ? "border-primary/50 bg-primary/10 text-foreground"
                                        : "border-border/60 bg-background text-foreground"
                                    }`}
                                  >
                                    <div className="truncate text-[10px] text-muted-foreground">
                                      {u.unit_name}
                                      {u.factor !== 1 ? ` (×${u.factor})` : ""}
                                    </div>
                                    <div className="font-mono font-semibold">{u.formatted}</div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {warehouse === ALL_WAREHOUSES &&
                    (() => {
                      const activeCalcs = visibleOpeningWarehouses
                        .map((item) =>
                          calculateAllUnitBalances(
                            Number(stocks[item.id]?.qty || 0),
                            unit,
                            entryUnitOptions,
                            effectivePackCapacity,
                          ),
                        )
                        .filter((c) => c.base_quantity > 0);
                      if (activeCalcs.length < 2) return null;
                      const totalBase = activeCalcs.reduce((acc, c) => acc + c.base_quantity, 0);
                      const totalSummary = calculateAllUnitBalances(
                        totalBase,
                        FIXED_UNITS[0].name,
                        entryUnitOptions,
                        effectivePackCapacity,
                      );
                      return (
                        <div className="rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 text-[11px]">
                          <div className="font-semibold text-foreground">
                            إجمالي كل المستودعات:{" "}
                            {totalBase.toLocaleString("en-US", { maximumFractionDigits: 4 })} حبة
                          </div>
                          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-muted-foreground">
                            {totalSummary.units
                              .filter((u) => !u.is_base)
                              .map((u) => (
                                <span key={u.unit_name}>
                                  {u.unit_name}:{" "}
                                  <b className="font-mono text-foreground">{u.formatted}</b>
                                </span>
                              ))}
                          </div>
                        </div>
                      );
                    })()}
                </div>
              )}
            </div>
          )}

          {/* Compact optional supplier section */}
          {canField("supplier") && (
            <div className="col-span-2 space-y-2 rounded-lg border border-dashed bg-muted/25 p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="text-xs font-medium">المورد (اختياري)</Label>
                <div className="flex gap-1.5">
                  {canManageSuppliers && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs"
                      onClick={() => setAddingSupplier((v) => !v)}
                    >
                      <Plus className="size-3.5 ml-1" /> مورد جديد
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-xs"
                    onClick={() =>
                      setSupplierLinks((links) => [
                        ...links,
                        { supplier_id: "", supplier_sku: "", last_cost: "0" },
                      ])
                    }
                  >
                    <Plus className="size-3.5 ml-1" /> ربط مورد
                  </Button>
                </div>
              </div>
              {addingSupplier && canManageSuppliers && (
                <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border/70 bg-card p-2">
                  <div className="min-w-0 flex-1 basis-36 space-y-1">
                    <Label className="text-xs">اسم المورد</Label>
                    <Input
                      className="h-8 text-xs"
                      value={newSupplier}
                      onChange={(e) => setNewSupplier(e.target.value)}
                    />
                  </div>
                  <div className="min-w-0 flex-1 basis-44 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-xs">الهاتف (اختياري)</Label>
                      <ContactPickerButton
                        label="جهات الاتصال"
                        onPick={(picked) => {
                          setNewSupplierPhone(picked.phone);
                          if (picked.name && !newSupplier.trim()) setNewSupplier(picked.name);
                        }}
                      />
                    </div>
                    <Input
                      type="tel"
                      dir="ltr"
                      className="h-8 text-xs"
                      value={newSupplierPhone}
                      onChange={(e) => setNewSupplierPhone(e.target.value)}
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    className="shrink-0 h-8 text-xs"
                    disabled={creating === "supplier" || !newSupplier.trim()}
                    onClick={createSupplier}
                  >
                    {creating === "supplier" ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      "حفظ وربط"
                    )}
                  </Button>
                </div>
              )}
              {supplierLinks.length > 0 && (
                <div className="space-y-2">
                  {supplierLinks.map((link, index) => (
                    <div key={index} className="flex flex-wrap items-end gap-2">
                      <div className="flex-1 min-w-40 space-y-1">
                        <Label className="text-xs">
                          {index === 0 ? "المورد الأساسي" : `مورد ${index + 1}`}
                        </Label>
                        <Select
                          value={link.supplier_id || NONE}
                          onValueChange={(v) =>
                            setSupplierLinks((links) =>
                              links.map((r, i) =>
                                i === index ? { ...r, supplier_id: v === NONE ? "" : v } : r,
                              ),
                            )
                          }
                        >
                          <SelectTrigger className="bg-card h-8 text-xs">
                            <SelectValue placeholder="اختر مورد" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={NONE}>—</SelectItem>
                            {suppliers.map((s) => (
                              <SelectItem key={s.id} value={s.id}>
                                {s.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="w-28 space-y-1">
                        <Label className="text-xs">كود المورد</Label>
                        <Input
                          dir="ltr"
                          className="bg-card h-8 text-xs"
                          placeholder="SKU"
                          value={link.supplier_sku}
                          onChange={(e) =>
                            setSupplierLinks((links) =>
                              links.map((r, i) =>
                                i === index ? { ...r, supplier_sku: e.target.value } : r,
                              ),
                            )
                          }
                        />
                      </div>
                      <div className="w-24 space-y-1">
                        <Label className="text-xs">التكلفة</Label>
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          className="bg-card h-8 text-xs"
                          value={link.last_cost}
                          onChange={(e) =>
                            setSupplierLinks((links) =>
                              links.map((r, i) =>
                                i === index ? { ...r, last_cost: e.target.value } : r,
                              ),
                            )
                          }
                        />
                      </div>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        aria-label="إزالة المورد"
                        onClick={() =>
                          setSupplierLinks((links) => links.filter((_, i) => i !== index))
                        }
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {visibleFields.map((fd) => (
            <div key={fd.id} className="col-span-2 space-y-1">
              <Label>{fd.name}</Label>
              {fd.kind === "select" && fd.options.length ? (
                <Select
                  value={attrs[fd.name] || NONE}
                  onValueChange={(v) => setAttrs((a) => ({ ...a, [fd.name]: v === NONE ? "" : v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent side="bottom">
                    <SelectItem value={NONE}>—</SelectItem>
                    {fd.options.map((o) => (
                      <SelectItem key={o} value={o}>
                        {o}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  type={fd.kind === "number" ? "number" : "text"}
                  step="any"
                  value={attrs[fd.name] ?? ""}
                  onChange={(e) => setAttrs((a) => ({ ...a, [fd.name]: e.target.value }))}
                />
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Direct Barcode Label Print Strip */}
      <div className="shrink-0 flex flex-col gap-2 border-t border-border bg-muted/35 px-4 py-2 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Label
              htmlFor="direct-print-label-count"
              className="text-xs font-medium whitespace-nowrap"
            >
              طباعة ملصقات الكود:
            </Label>
            <div className="flex items-center rounded-md border bg-card">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-e-none"
                aria-label="إنقاص العدد"
                onClick={() =>
                  setPrintCount(String(Math.max(MIN_LABEL_COUNT, clampLabelCount(printCount) - 1)))
                }
              >
                <Minus className="size-3.5" />
              </Button>
              <Input
                id="direct-print-label-count"
                type="number"
                min={MIN_LABEL_COUNT}
                max={MAX_LABEL_COUNT}
                dir="ltr"
                value={printCount}
                onChange={(e) => setPrintCount(e.target.value)}
                onBlur={() => setPrintCount(String(clampLabelCount(printCount)))}
                className="h-8 w-14 border-0 text-center text-xs font-mono focus-visible:ring-0"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-s-none"
                aria-label="زيادة العدد"
                onClick={() =>
                  setPrintCount(String(Math.min(MAX_LABEL_COUNT, clampLabelCount(printCount) + 1)))
                }
              >
                <Plus className="size-3.5" />
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {[1, 6, 10, 12, 24, 40, 65].map((preset) => (
                <Button
                  key={preset}
                  type="button"
                  size="sm"
                  variant={clampLabelCount(printCount) === preset ? "default" : "outline"}
                  className="h-7 px-2 text-xs font-mono"
                  onClick={() => setPrintCount(String(preset))}
                >
                  {preset}
                </Button>
              ))}
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            disabled={!livePrintableCode}
            onClick={() =>
              printBarcodeLabels({
                name: productName || p?.name || "صنف",
                custom_barcode: p?.custom_barcode,
                barcode: code.trim() || null,
                code: productCode.trim() || p?.code,
                price: retailPrice || p?.price,
              })
            }
            title={
              livePrintableCode
                ? `طباعة مباشرة للكود ${livePrintableCode}`
                : "احفظ الصنف أولاً لتوليد الباركود أو أدخل باركود المصنع"
            }
          >
            <Printer className="size-3.5" />
            طباعة مباشرة
          </Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="حجم الورق">
            <span className="text-muted-foreground ml-1">تنسيق الورق:</span>
            {BARCODE_PRINT_LAYOUTS.map((layout) => (
              <Button
                key={layout.id}
                type="button"
                size="sm"
                variant={printLayout === layout.id ? "default" : "outline"}
                className="h-6 px-2 text-[11px]"
                aria-pressed={printLayout === layout.id}
                onClick={() => setPrintLayout(layout.id)}
              >
                {layout.label}
              </Button>
            ))}
          </div>
          {printLayout !== "thermal" && (
            <span className="text-muted-foreground">
              عدد الأوراق: {getBarcodeSheetCount(clampLabelCount(printCount), printLayout)} ورقة A4
            </span>
          )}
        </div>
      </div>

      <div className="shrink-0 flex flex-wrap justify-end gap-2 border-t border-border bg-card px-4 py-3 sm:px-5">
        <Button
          type="button"
          variant="outline"
          className="h-10 px-5"
          onClick={() => onOpenChange(false)}
          disabled={busy}
        >
          إلغاء
        </Button>
        <Button
          type="submit"
          variant="secondary"
          className="h-10 gap-1.5 px-5"
          disabled={busy}
          onClick={() => {
            printAfterSaveRef.current = true;
          }}
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Printer className="size-4" />}
          حفظ وطباعة الكود
        </Button>
        <Button
          type="submit"
          className="h-10 px-6"
          disabled={busy}
          onClick={() => {
            printAfterSaveRef.current = false;
          }}
        >
          {busy && <Loader2 className="size-4 animate-spin" />} حفظ
        </Button>
      </div>
    </form>
  );
}

function Pick({
  label,
  value,
  onChange,
  items,
  allowNone = true,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  items: [string, string][];
  allowNone?: boolean;
}) {
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={label}>
          <SelectValue placeholder="اختر" />
        </SelectTrigger>
        <SelectContent side="bottom">
          {allowNone && <SelectItem value={NONE}>بدون</SelectItem>}
          {items.map(([v, l]) => (
            <SelectItem key={v} value={v}>
              {l}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function CreatablePick({
  label,
  value,
  onChange,
  items,
  allowNone = true,
  canCreate,
  adding,
  onToggleAdd,
  draft,
  onDraft,
  onConfirm,
  busy,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  items: [string, string][];
  allowNone?: boolean;
  canCreate: boolean;
  adding: boolean;
  onToggleAdd: () => void;
  draft: string;
  onDraft: (v: string) => void;
  onConfirm: () => void;
  busy: boolean;
  placeholder: string;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <Label>{label}</Label>
        {canCreate && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 px-2 text-xs"
            onClick={onToggleAdd}
          >
            <Plus className="size-3 ml-1" /> جديد
          </Button>
        )}
      </div>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={label}>
          <SelectValue placeholder="اختر" />
        </SelectTrigger>
        <SelectContent side="bottom">
          {allowNone && <SelectItem value={NONE}>بدون</SelectItem>}
          {items.map(([v, l]) => (
            <SelectItem key={v} value={v}>
              {l}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {adding && canCreate && (
        <div className="flex gap-2 pt-1">
          <Input
            autoFocus
            value={draft}
            placeholder={placeholder}
            onChange={(e) => onDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onConfirm();
              }
              if (e.key === "Escape") onToggleAdd();
            }}
          />
          <Button type="button" size="sm" onClick={onConfirm} disabled={busy || !draft.trim()}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : "إضافة"}
          </Button>
        </div>
      )}
    </div>
  );
}

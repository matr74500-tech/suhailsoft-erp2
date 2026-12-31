import { useConfirmDialog } from "@/components/ConfirmDialog";
import { useScannerSettings } from "@/hooks/use-scanner-settings";
import { useAutoFocusSearch } from "@/hooks/use-auto-focus-search";
import type { SetStateAction } from "react";
import { useAuth } from "@/lib/use-auth";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Check,
  Eye,
  EyeOff,
  Layers,
  Loader2,
  Merge,
  Minus,
  Plus,
  Printer,
  Search,
  Tag,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { BarcodeLabelModal } from "@/components/BarcodeLabelModal";
import { BarcodeScanner } from "@/components/BarcodeScanner";
import { ProductDialog } from "@/components/ProductDialog";
import { QuickProductEntryDialog } from "@/components/stocktake/QuickProductEntryDialog";
import { StocktakeMergeDialog } from "@/components/stocktake/StocktakeMergeDialog";
import { useCatalogSettings } from "@/lib/catalog-settings";
import { useInventory, type Product } from "@/hooks/use-inventory";
import { countDiff, findByCode } from "@/lib/inventory-utils";
import { unitFactor, unitsForProduct } from "@/lib/product-units";
import { formatMoney } from "@/lib/money";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { sendOrQueueRpc } from "@/lib/offline/rpc-queue";
import { playScanBeep } from "@/lib/scan-sound";
import {
  buildStocktakeSheetHtml,
  collectUniqueShelves,
  combineMajorMinorQty,
  computeStocktakeStats,
  filterStocktakeProducts,
  getMajorPackFactor,
  readStocktakeDrafts,
  splitQtyToMajorMinor,
  writeStocktakeDrafts,
  type StocktakeDraftScopes,
  type StocktakeStatusFilter,
} from "@/lib/stocktake-helpers";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/stocktake")({
  head: () => ({
    meta: [
      { title: "الجرد والإدخال الأولي | نظام المخزون الذكي" },
      { name: "description", content: "أدخل الكميات الأولية أو نتائج الجرد الفعلي لكل مستودع." },
      { property: "og:title", content: "الجرد والإدخال الأولي | نظام المخزون الذكي" },
      { property: "og:description", content: "جرد المخزون وتحديث الكميات فوراً." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: StocktakePage,
});

const PREFS_KEY = "stocktake_prefs_v1";

function readBoolPref(key: string, fallback: boolean): boolean {
  if (typeof localStorage === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return fallback;
    const obj = JSON.parse(raw) as Record<string, unknown>;
    return typeof obj[key] === "boolean" ? obj[key] : fallback;
  } catch {
    return fallback;
  }
}

function writeBoolPref(key: string, value: boolean): void {
  if (typeof localStorage === "undefined") return;
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    const obj = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    obj[key] = value;
    localStorage.setItem(PREFS_KEY, JSON.stringify(obj));
  } catch {
    // ignore storage errors
  }
}

function StocktakePage() {
  const { canAction, canField, session, username } = useAuth();
  const { products, warehouses, qty, categories, units, fields, settings, reload } = useInventory();
  const { confirmAction, confirmDialog } = useConfirmDialog();
  const { settings: catalogSettings } = useCatalogSettings(session?.user.id);
  const draftStorageKey = `stocktake_drafts_v1:${session?.user.id ?? "anon"}`;

  const [wh, setWh] = useState<string>("");
  const [kind, setKind] = useState<"initial" | "count">("count");
  const [addOpen, setAddOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickBarcode, setQuickBarcode] = useState<string | undefined>(undefined);
  const [unknownBarcode, setUnknownBarcode] = useState<string | null>(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [labelsOpen, setLabelsOpen] = useState(false);

  const [q, setQ] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [shelfFilter, setShelfFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<StocktakeStatusFilter>("all");
  const [expandedPacks, setExpandedPacks] = useState<Record<string, boolean>>({});
  const [entryUnits, setEntryUnits] = useState<Record<string, string>>({});

  // Persistent count preferences
  const [fastCount, setFastCount] = useState(() => readBoolPref("fastCount", true));
  const [soundEnabled, setSoundEnabled] = useState(() => readBoolPref("soundEnabled", true));
  const [blindMode, setBlindMode] = useState(() => readBoolPref("blindMode", false));

  const [draftScopes, setDraftScopes] = useState<StocktakeDraftScopes>(() =>
    readStocktakeDrafts(draftStorageKey),
  );
  const [saving, setSaving] = useState<string | null>(null);
  const [scannedId, setScannedId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const scannedRef = useRef<string | null>(null);
  const quantityRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const savingRef = useRef(false);
  const hydratedKeyRef = useRef(draftStorageKey);

  // Re-hydrate drafts if user changes session after mount
  useEffect(() => {
    if (hydratedKeyRef.current !== draftStorageKey) {
      hydratedKeyRef.current = draftStorageKey;
      setDraftScopes(readStocktakeDrafts(draftStorageKey));
    }
  }, [draftStorageKey]);

  // Persist drafts automatically on every change so power/network drops never lose counts
  useEffect(() => {
    writeStocktakeDrafts(draftStorageKey, draftScopes);
  }, [draftStorageKey, draftScopes]);

  useEffect(() => {
    writeBoolPref("fastCount", fastCount);
  }, [fastCount]);
  useEffect(() => {
    writeBoolPref("soundEnabled", soundEnabled);
  }, [soundEnabled]);
  useEffect(() => {
    writeBoolPref("blindMode", blindMode);
  }, [blindMode]);

  const warehouse = warehouses.some((row) => row.id === wh) ? wh : warehouses[0]?.id;
  const warehouseName = warehouses.find((row) => row.id === warehouse)?.name ?? "";
  const scope = JSON.stringify([warehouse ?? "", kind]);
  const drafts = useMemo(() => draftScopes[scope] ?? {}, [draftScopes, scope]);

  function setDrafts(action: SetStateAction<Record<string, string>>) {
    setDraftScopes((previous) => {
      const current = previous[scope] ?? {};
      return { ...previous, [scope]: typeof action === "function" ? action(current) : action };
    });
  }

  function clearScan() {
    scannedRef.current = null;
    setScannedId(null);
    setUnknownBarcode(null);
  }

  const otherCount = Object.entries(draftScopes)
    .filter(([key]) => key !== scope)
    .reduce(
      (total, [, values]) =>
        total + Object.values(values).filter((value) => value.trim() !== "").length,
      0,
    );

  const shelves = useMemo(() => collectUniqueShelves(products), [products]);
  const hasUnassignedShelf = useMemo(() => products.some((p) => !p.shelf?.trim()), [products]);

  const list = useMemo(
    () =>
      filterStocktakeProducts(products, {
        query: q,
        categoryId: categoryFilter,
        shelf: shelfFilter,
        statusFilter,
        drafts,
        qtyFn: qty,
        warehouseId: warehouse,
      }),
    [products, q, categoryFilter, shelfFilter, statusFilter, drafts, qty, warehouse],
  );

  const stats = useMemo(
    () => computeStocktakeStats(products, drafts, qty, warehouse),
    [products, drafts, qty, warehouse],
  );

  const scannedProduct = scannedId ? products.find((p) => p.id === scannedId) : undefined;
  const canSeeCost = canField("cost");

  const labelItems = useMemo(() => {
    const missingBarcode = list.filter((p) => !p.barcode && !p.custom_barcode);
    const source = missingBarcode.length > 0 ? missingBarcode : list.slice(0, 50);
    return source.map((p) => ({
      id: p.id,
      name: p.name,
      barcode: p.barcode || p.custom_barcode || p.code,
      code: p.code,
      price: p.price,
      qty: 1,
    }));
  }, [list]);

  useAutoFocusSearch({
    enabled: !addOpen && !quickOpen && !mergeOpen && !labelsOpen && !saving,
    inputRef: searchInputRef,
    value: q,
    onChange: setQ,
    onF8Scan: (code) => {
      handleDetected(code);
    },
  });

  async function save(productId: string) {
    if (savingRef.current || !canAction("stocktake.adjust")) return;
    if (!warehouse) {
      toast.error("الرجاء اختيار المستودع");
      return;
    }
    const v = drafts[productId];
    if (v === undefined || v.trim() === "") return;
    if (!Number.isFinite(Number(v)) || Number(v) < 0) {
      toast.error("أدخل كمية صفرًا أو أكبر");
      return;
    }
    savingRef.current = true;
    setSaving(productId);
    const operationId = crypto.randomUUID();
    const args = {
      _operation_id: operationId,
      _product: productId,
      _warehouse: warehouse,
      _qty: Number(v),
      _kind: kind,
    };
    try {
      const result = await sendOrQueueRpc(
        { id: operationId, name: "set_stock_offline", args },
        () => supabase.rpc("set_stock_offline", args),
      );
      setDrafts((current) => {
        const next = { ...current };
        delete next[productId];
        return next;
      });
      toast.success(result === "queued" ? "تم حفظ تسوية الجرد محليًا للمزامنة" : "تم تحديث الكمية");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر حفظ الجرد");
    } finally {
      savingRef.current = false;
      setSaving(null);
    }
  }

  const pending = Object.entries(drafts).filter(([, v]) => v.trim() !== "");
  const invalidCount = pending.filter(
    ([, v]) => !Number.isFinite(Number(v)) || Number(v) < 0,
  ).length;

  async function approveAll() {
    if (savingRef.current || !canAction("stocktake.adjust")) return;
    if (!warehouse) {
      toast.error("الرجاء اختيار المستودع");
      return;
    }
    if (invalidCount) {
      toast.error("صحّح الكميات غير الصالحة أولًا");
      return;
    }
    const summaryText = blindMode
      ? "سيتم تحديث كميات المخزون في المستودع المحدد وفق القيم المدخلة."
      : `فائض: ${stats.surplusCount} صنف · عجز: ${stats.shortageCount} صنف · مطابق: ${stats.matched}${
          canSeeCost && (stats.surplusValue || stats.shortageValue)
            ? ` · صافي فرق التكلفة: ${formatMoney(stats.netValue)}`
            : ""
        }`;
    if (
      !pending.length ||
      !(await confirmAction({
        title: `اعتماد ${pending.length} صنف في ${warehouseName}؟`,
        description: summaryText,
        confirmLabel: "اعتماد الجرد",
        variant: "warning",
      }))
    )
      return;
    savingRef.current = true;
    setSaving("all");
    const operationId = crypto.randomUUID();
    const args = {
      _operation_id: operationId,
      _warehouse: warehouse,
      _kind: kind,
      _items: pending.map(([product_id, quantity]) => ({ product_id, quantity: Number(quantity) })),
    };
    try {
      const result = await sendOrQueueRpc(
        { id: operationId, name: "set_stock_batch_offline", args },
        () => supabase.rpc("set_stock_batch_offline", args),
      );
      setDrafts({});
      clearScan();
      toast.success(result === "queued" ? "تم حفظ الجرد محليًا للمزامنة" : "تم اعتماد الجرد");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر اعتماد الجرد");
    } finally {
      savingRef.current = false;
      setSaving(null);
    }
  }

  const scanMode = useScannerSettings("/stocktake");

  function handleDetected(rawCode: string) {
    if (savingRef.current || !warehouse || !canAction("stocktake.adjust")) return;
    const mode = scanMode();
    if (mode === "handled") return;
    if (mode === "search") {
      setQ(rawCode);
      return;
    }
    const code = rawCode.trim();
    if (!code) return;
    const found = findByCode(products, code);
    if (!found) {
      if (soundEnabled) playScanBeep("error");
      setUnknownBarcode(code);
      scannedRef.current = null;
      if (catalogSettings.autoOpenNewProductOnUnknownBarcode && canAction("inventory.create")) {
        setQuickBarcode(code);
        setQuickOpen(true);
        toast.info(`الباركود ${code} غير مسجّل — تم فتح نافذة الإضافة السريعة تلقائياً`);
      } else {
        toast.error("الباركود غير مسجّل — يمكنك إضافته سريعاً من الشريط العلوي");
      }
      return;
    }
    setUnknownBarcode(null);
    const isRepeat = scannedRef.current === code;
    setScannedId(found.id);
    scannedRef.current = code;
    setDrafts((d) => {
      const current = d[found.id];
      let next: string;
      const shouldAutoInc = catalogSettings.autoIncreaseScannedQty || fastCount || isRepeat;
      if (shouldAutoInc) {
        if (current !== undefined && current !== "") {
          next = String((Number(current) || 0) + 1);
        } else {
          next = "1";
        }
      } else if (current === undefined || current === "") {
        next = "1";
      } else {
        next = current;
      }
      return { ...d, [found.id]: next };
    });
    if (soundEnabled) playScanBeep(isRepeat ? "repeat" : "ok");
    if (!fastCount && !catalogSettings.autoIncreaseScannedQty) {
      requestAnimationFrame(() => quantityRefs.current[found.id]?.focus());
    }
  }

  function printStocktakeSheet(blindSheet: boolean) {
    const html = buildStocktakeSheetHtml({
      title: blindSheet
        ? `ورقة جرد أعمى — ${warehouseName || "المستودع"}`
        : `تقرير الجرد والفروقات — ${warehouseName || "المستودع"}`,
      warehouseName: warehouseName || "—",
      kindLabel: kind === "initial" ? "إدخال أولي" : "جرد فعلي",
      blind: blindSheet,
      showCost: !blindSheet && canSeeCost,
      rows: list.map((p) => {
        const book = qty(p.id, warehouse);
        const raw = drafts[p.id] ?? "";
        const hasVal = raw.trim() !== "" && Number.isFinite(Number(raw));
        const diffVal = hasVal ? countDiff(book, Number(raw)).diff : null;
        return {
          code: p.code ?? "",
          barcode: p.barcode ?? p.custom_barcode ?? "",
          name: p.name,
          shelf: p.shelf ?? "",
          unit: p.unit ?? "حبة",
          bookQty: book,
          countedQty: raw,
          diff: diffVal,
          costVariance: diffVal !== null ? diffVal * (Number(p.cost) || 0) : null,
        };
      }),
    });
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.srcdoc = html;
    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => iframe.remove(), 2000);
      }
    };
    document.body.appendChild(iframe);
  }

  function bump(productId: string, delta: number) {
    const product = products.find((item) => item.id === productId);
    const factor = product ? unitFactor(product, getSelectedUnit(product)) : 1;
    const step = delta * factor;
    setDrafts((d) => {
      const next = Math.max(0, Math.round(((Number(d[productId] || 0) || 0) + step) * 1000) / 1000);
      return { ...d, [productId]: String(next) };
    });
  }

  function clearDraft(productId: string) {
    setDrafts((d) => {
      const n = { ...d };
      delete n[productId];
      return n;
    });
  }

  function focusRow(index: number) {
    const target = list[index];
    if (target) quantityRefs.current[target.id]?.focus();
  }

  function onQtyKeyDown(e: KeyboardEvent<HTMLInputElement>, index: number, productId: string) {
    if (e.key === "Enter") {
      e.preventDefault();
      void save(productId);
      focusRow(index + 1);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      focusRow(index + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      focusRow(index - 1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      clearDraft(productId);
    }
  }

  function getSelectedUnit(product: Product): string {
    return entryUnits[product.id] ?? (product.unit || "حبة");
  }

  function getEntryDisplayValue(product: Product): string {
    const rawBase = drafts[product.id];
    if (rawBase === undefined || rawBase === "") return "";
    const selectedUnit = getSelectedUnit(product);
    const factor = unitFactor(product, selectedUnit);
    if (factor === 1) return rawBase;
    const baseNum = Number(rawBase);
    if (!Number.isFinite(baseNum)) return rawBase;
    const converted = Math.round((baseNum / factor) * 1000) / 1000;
    return String(converted);
  }

  function setEntryQuantity(product: Product, rawInput: string, unitOverride?: string) {
    const activeUnit = unitOverride ?? getSelectedUnit(product);
    const factor = unitFactor(product, activeUnit);
    setDrafts((d) => {
      if (rawInput.trim() === "") {
        const copy = { ...d };
        delete copy[product.id];
        return copy;
      }
      const num = Number(rawInput);
      if (!Number.isFinite(num) || num < 0) return { ...d, [product.id]: rawInput };
      const baseQty = Math.round(num * factor * 1000) / 1000;
      return { ...d, [product.id]: String(baseQty) };
    });
  }

  function renderUnitSelect(product: Product, className = "h-10 w-28 bg-card text-xs") {
    const standard = unitsForProduct(product);
    const baseName = (product.unit ?? "").trim();
    const options =
      baseName && !standard.some((u) => u.name === baseName)
        ? [{ name: baseName, factor: 1 }, ...standard]
        : standard;
    const selected = getSelectedUnit(product);
    return (
      <Select
        value={selected}
        onValueChange={(nextUnit) => {
          const prevRaw = getEntryDisplayValue(product);
          setEntryUnits((u) => ({ ...u, [product.id]: nextUnit }));
          if (prevRaw !== "") {
            setEntryQuantity(product, prevRaw, nextUnit);
          }
        }}
      >
        <SelectTrigger className={className} aria-label={`وحدة جرد ${product.name}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((u) => (
            <SelectItem key={u.name} value={u.name}>
              {u.name}
              {u.factor !== 1 ? ` (×${u.factor})` : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }

  function renderPackInputs(product: Product) {
    const factor = getMajorPackFactor(product);
    if (!factor) return null;
    const { major, minor } = splitQtyToMajorMinor(drafts[product.id], factor);
    const majorLabel = product.major_unit || "كرتون";
    const minorLabel = product.unit || "حبة";

    return (
      <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-primary/30 bg-primary/5 p-2 text-xs">
        <span className="font-medium text-primary">
          {majorLabel} = {factor} {minorLabel}
        </span>
        <div className="flex items-center gap-1">
          <Input
            type="number"
            min="0"
            inputMode="numeric"
            placeholder={majorLabel}
            aria-label={`عدد ${majorLabel}`}
            className="h-8 w-20 bg-card text-center text-xs"
            value={major}
            disabled={Boolean(saving) || !canAction("stocktake.adjust")}
            onChange={(e) => {
              const next = combineMajorMinorQty(e.target.value, minor, factor);
              setDrafts((d) => {
                if (!next) {
                  const copy = { ...d };
                  delete copy[product.id];
                  return copy;
                }
                return { ...d, [product.id]: next };
              });
            }}
          />
          <span className="text-muted-foreground">{majorLabel}</span>
        </div>
        <span className="text-muted-foreground">+</span>
        <div className="flex items-center gap-1">
          <Input
            type="number"
            min="0"
            inputMode="decimal"
            placeholder={minorLabel}
            aria-label={`عدد ${minorLabel}`}
            className="h-8 w-20 bg-card text-center text-xs"
            value={minor}
            disabled={Boolean(saving) || !canAction("stocktake.adjust")}
            onChange={(e) => {
              const next = combineMajorMinorQty(major, e.target.value, factor);
              setDrafts((d) => {
                if (!next) {
                  const copy = { ...d };
                  delete copy[product.id];
                  return copy;
                }
                return { ...d, [product.id]: next };
              });
            }}
          />
          <span className="text-muted-foreground">{minorLabel}</span>
        </div>
        {drafts[product.id] && (
          <span className="font-semibold text-foreground">
            = {drafts[product.id]} {minorLabel}
          </span>
        )}
      </div>
    );
  }

  if (!canField("quantity"))
    return (
      <AppShell title="الجرد">
        <p>عرض هذه الشاشة يحتاج صلاحية الكميات.</p>
      </AppShell>
    );

  return (
    <AppShell title="الجرد والإدخال الأولي" roles={["storekeeper"]}>
      {/* Progress & Variance Summary Strip */}
      <div className="mb-3 rounded-xl border bg-card p-3 shadow-xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <div className="flex flex-wrap items-center gap-2" role="status">
            <span className="font-semibold">
              التقدّم: {stats.counted} من {stats.total} صنف ({stats.progressPct}%)
            </span>
            {pending.length > 0 && (
              <Badge variant="secondary" className="text-xs">
                مسودة محفوظة تلقائياً ({pending.length})
              </Badge>
            )}
            {otherCount > 0 && (
              <span className="text-xs text-muted-foreground">
                · توجد {otherCount} كمية في مستودع/نوع آخر
              </span>
            )}
          </div>
          {!blindMode && stats.counted > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
              <Badge variant="outline" className="text-muted-foreground">
                مطابق: {stats.matched}
              </Badge>
              <Badge className="bg-success-soft text-success hover:bg-success-soft">
                فائض: {stats.surplusCount} (+{stats.surplusQty})
              </Badge>
              <Badge className="bg-danger-soft text-destructive hover:bg-danger-soft">
                عجز: {stats.shortageCount} (-{stats.shortageQty})
              </Badge>
              {canSeeCost && (stats.surplusValue > 0 || stats.shortageValue > 0) && (
                <span
                  className={`font-bold tabular-nums ${
                    stats.netValue > 0
                      ? "text-success"
                      : stats.netValue < 0
                        ? "text-destructive"
                        : "text-muted-foreground"
                  }`}
                >
                  صافي فرق التكلفة: {formatMoney(stats.netValue)}
                </span>
              )}
            </div>
          )}
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-all duration-300"
            style={{ width: `${Math.min(100, stats.progressPct)}%` }}
          />
        </div>
      </div>

      {/* Mode Toggles Row */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant={fastCount ? "default" : "outline"}
          onClick={() => setFastCount((v) => !v)}
          title="عند تفعيله: كل مسحة باركود تزيد الكمية +1 تلقائياً"
        >
          <Zap className="size-3.5" />
          العدّ السريع (+1 بكل مسحة)
        </Button>
        <Button
          type="button"
          size="sm"
          variant={soundEnabled ? "secondary" : "outline"}
          onClick={() => setSoundEnabled((v) => !v)}
        >
          {soundEnabled ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
          {soundEnabled ? "الصوت مفعّل" : "الصوت مكتوم"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant={blindMode ? "secondary" : "outline"}
          onClick={() => setBlindMode((v) => !v)}
          title="إخفاء الرصيد الدفتري والفروقات أثناء العد لمنع التأثر بها"
        >
          {blindMode ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          {blindMode ? "الجرد الأعمى مفعّل" : "إخفاء الدفتري (أعمى)"}
        </Button>
        <div className="flex-1" />
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => printStocktakeSheet(blindMode)}
        >
          <Printer className="size-3.5" />
          {blindMode ? "طباعة ورقة جرد أعمى" : "طباعة الفروقات"}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setMergeOpen(true)}>
          <Merge className="size-3.5" />
          دمج أجهزة
        </Button>
        {list.length > 0 && (
          <Button type="button" size="sm" variant="outline" onClick={() => setLabelsOpen(true)}>
            <Tag className="size-3.5" />
            ملصقات باركود
          </Button>
        )}
      </div>

      {unknownBarcode && canAction("inventory.create") && (
        <div
          role="alert"
          className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/50 bg-warning-soft px-3 py-2 text-sm"
        >
          <span>
            الباركود <b dir="ltr">{unknownBarcode}</b> غير مسجّل في المخزون.
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={() => {
                setQuickBarcode(unknownBarcode);
                setQuickOpen(true);
              }}
            >
              <Plus className="size-3.5" /> إضافة سريعة الآن
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setUnknownBarcode(null)}>
              <X className="size-3.5" />
            </Button>
          </div>
        </div>
      )}

      {invalidCount > 0 && (
        <p role="alert" className="mb-3 text-sm text-destructive">
          أدخل كميات صفرًا أو أكبر قبل الاعتماد.
        </p>
      )}

      {/* Main Filters & Primary Actions */}
      <div className="mb-4 flex flex-wrap gap-2">
        <Select
          value={warehouse ?? ""}
          disabled={Boolean(saving)}
          onValueChange={(value) => {
            setWh(value);
            clearScan();
          }}
        >
          <SelectTrigger className="w-44 bg-card" aria-label="اختر المستودع">
            <SelectValue placeholder="المستودع" />
          </SelectTrigger>
          <SelectContent>
            {warehouses.map((w) => (
              <SelectItem key={w.id} value={w.id}>
                {w.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={kind}
          disabled={Boolean(saving)}
          onValueChange={(value) => {
            if (value === "initial" || value === "count") {
              setKind(value);
              clearScan();
            }
          }}
        >
          <SelectTrigger className="w-36 bg-card">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="count">جرد فعلي</SelectItem>
            <SelectItem value="initial">إدخال أولي</SelectItem>
          </SelectContent>
        </Select>
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="w-36 bg-card" aria-label="تصفية بالفئة">
            <SelectValue placeholder="كل الفئات" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الفئات</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {(shelves.length > 0 || hasUnassignedShelf) && (
          <Select value={shelfFilter} onValueChange={setShelfFilter}>
            <SelectTrigger className="w-36 bg-card" aria-label="تصفية بالرف">
              <SelectValue placeholder="كل الرفوف" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل الرفوف</SelectItem>
              {hasUnassignedShelf && <SelectItem value="__none">بدون رف</SelectItem>}
              {shelves.map((shelf) => (
                <SelectItem key={shelf} value={shelf}>
                  رف: {shelf}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Select
          value={statusFilter}
          onValueChange={(v) => setStatusFilter(v as StocktakeStatusFilter)}
        >
          <SelectTrigger className="w-36 bg-card" aria-label="تصفية بحالة الجرد">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">الكل</SelectItem>
            <SelectItem value="uncounted">لم يُجرد بعد</SelectItem>
            <SelectItem value="counted">تم جرده</SelectItem>
            <SelectItem value="diff">به فرق</SelectItem>
            <SelectItem value="matched">مطابق</SelectItem>
          </SelectContent>
        </Select>
        <div className="relative flex-1 min-w-48">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            ref={searchInputRef}
            className="pr-10 bg-card"
            aria-label="بحث في أصناف الجرد"
            placeholder="ابحث بالاسم أو الكود أو الرف (أو ابدأ الكتابة مباشرة)…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <BarcodeScanner onDetected={handleDetected} />
        {canAction("inventory.create") && (
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setQuickBarcode(undefined);
                setQuickOpen(true);
              }}
            >
              <Zap className="size-4" /> إدخال سريع
            </Button>
            <Button variant="outline" onClick={() => setAddOpen(true)}>
              <Plus className="size-4" /> صنف تفصيلي
            </Button>
          </>
        )}
        <Button
          variant="outline"
          onClick={() => {
            setDrafts({});
            clearScan();
          }}
          disabled={!pending.length || Boolean(saving)}
        >
          <X className="size-4" /> مسح الكميات
        </Button>
        <Button
          onClick={approveAll}
          disabled={
            !canAction("stocktake.adjust") ||
            !canField("quantity") ||
            !pending.length ||
            saving === "all"
          }
        >
          {saving === "all" ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Check className="size-4" />
          )}{" "}
          اعتماد الجرد ({pending.length})
        </Button>
      </div>

      {scannedProduct && (
        <div className="mb-4 rounded-xl border-2 border-primary bg-card p-4 shadow-card">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate font-semibold">{scannedProduct.name}</div>
              <div className="text-xs text-muted-foreground" dir="ltr">
                {scannedProduct.barcode ?? scannedProduct.custom_barcode ?? scannedProduct.code}
              </div>
              <div className="text-xs text-muted-foreground">
                {!blindMode
                  ? `الرصيد الدفتري: ${qty(scannedProduct.id, warehouse)} ${scannedProduct.unit}`
                  : `الوحدة: ${scannedProduct.unit}`}
                {scannedProduct.shelf ? ` · رف: ${scannedProduct.shelf}` : ""}
              </div>
            </div>
            <Button size="icon" variant="ghost" aria-label="إغلاق" onClick={clearScan}>
              <X className="size-4" />
            </Button>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label="إنقاص"
              onClick={() => bump(scannedProduct.id, -1)}
            >
              <Minus className="size-4" />
            </Button>
            {renderUnitSelect(scannedProduct, "h-14 w-32 bg-card text-xs")}
            <Input
              ref={(el) => {
                quantityRefs.current[scannedProduct.id] = el;
              }}
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              className="h-14 flex-1 text-center text-2xl font-bold"
              aria-label="الكمية الفعلية"
              placeholder="الكمية"
              value={getEntryDisplayValue(scannedProduct)}
              disabled={Boolean(saving) || !canAction("stocktake.adjust")}
              onChange={(e) => setEntryQuantity(scannedProduct, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void save(scannedProduct.id);
                }
              }}
            />
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label="زيادة"
              onClick={() => bump(scannedProduct.id, 1)}
            >
              <Plus className="size-4" />
            </Button>
            <Button
              type="button"
              onClick={() => save(scannedProduct.id)}
              disabled={
                !canAction("stocktake.adjust") ||
                saving === scannedProduct.id ||
                !drafts[scannedProduct.id]
              }
            >
              {saving === scannedProduct.id ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Check className="size-4" />
              )}{" "}
              حفظ
            </Button>
          </div>
          {renderPackInputs(scannedProduct)}
          <p className="mt-2 text-xs text-muted-foreground">
            {fastCount
              ? "وضع العدّ السريع مفعّل: كل مسحة تزيد الكمية +1 تلقائياً."
              : "امسح نفس الباركود مرة أخرى لزيادة الكمية تلقائياً."}{" "}
            استخدم ↑ ↓ للتنقل و Enter للحفظ.
          </p>
        </div>
      )}

      <div className="rounded-xl bg-card shadow-card divide-y">
        {list.map((p, index) => {
          const packFactor = getMajorPackFactor(p);
          const isExpanded = Boolean(expandedPacks[p.id]);
          return (
            <div key={p.id} className={`p-3 ${p.id === scannedId ? "bg-primary/5" : ""}`}>
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-44 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium">{p.name}</span>
                    {p.shelf && (
                      <Badge variant="outline" className="text-[11px] font-normal">
                        رف: {p.shelf}
                      </Badge>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {!blindMode
                      ? `الرصيد الدفتري: ${qty(p.id, warehouse)} ${p.unit}`
                      : `الوحدة: ${p.unit}`}
                    {p.barcode || p.custom_barcode ? (
                      <span dir="ltr" className="ms-2 font-mono">
                        {p.barcode ?? p.custom_barcode}
                      </span>
                    ) : null}
                  </div>
                  {!blindMode &&
                    drafts[p.id] !== undefined &&
                    drafts[p.id] !== "" &&
                    (() => {
                      const d = countDiff(qty(p.id, warehouse), Number(drafts[p.id]));
                      return (
                        <div
                          className={`text-xs font-semibold ${
                            d.diff > 0
                              ? "text-success"
                              : d.diff < 0
                                ? "text-destructive"
                                : "text-muted-foreground"
                          }`}
                        >
                          {d.label}
                          {d.diff ? ` ${Math.abs(d.diff)}` : ""}
                        </div>
                      );
                    })()}
                </div>
                {packFactor && (
                  <Button
                    type="button"
                    size="sm"
                    variant={isExpanded ? "secondary" : "ghost"}
                    className="h-8 gap-1 text-xs"
                    title="إدخال بالكرتون والحبة"
                    onClick={() => setExpandedPacks((prev) => ({ ...prev, [p.id]: !prev[p.id] }))}
                  >
                    <Layers className="size-3.5" />
                    {p.major_unit || "كرتون"}+{p.unit || "حبة"}
                  </Button>
                )}
                {renderUnitSelect(p, "h-9 w-28 bg-card text-xs")}
                <div className="relative">
                  <Input
                    ref={(el) => {
                      quantityRefs.current[p.id] = el;
                    }}
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    className="w-28 pl-8"
                    placeholder="الكمية الفعلية"
                    value={getEntryDisplayValue(p)}
                    disabled={Boolean(saving) || !canAction("stocktake.adjust")}
                    onChange={(e) => setEntryQuantity(p, e.target.value)}
                    onKeyDown={(e) => onQtyKeyDown(e, index, p.id)}
                  />
                  {drafts[p.id] !== undefined && drafts[p.id] !== "" && (
                    <button
                      type="button"
                      aria-label="مسح الكمية"
                      className="absolute left-1 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      onClick={() => clearDraft(p.id)}
                    >
                      <X className="size-4" />
                    </button>
                  )}
                  {unitFactor(p, getSelectedUnit(p)) > 1 && drafts[p.id] && (
                    <div className="mt-0.5 text-center text-[10px] font-medium text-primary tabular-nums">
                      = {drafts[p.id]} {p.unit || "حبة"}
                    </div>
                  )}
                </div>
                <Button
                  size="icon"
                  onClick={() => save(p.id)}
                  disabled={
                    !canAction("stocktake.adjust") ||
                    !canField("quantity") ||
                    saving === p.id ||
                    !drafts[p.id]
                  }
                  aria-label="حفظ"
                >
                  {saving === p.id ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Check className="size-4" />
                  )}
                </Button>
              </div>
              {packFactor && isExpanded && renderPackInputs(p)}
            </div>
          );
        })}
        {list.length === 0 && (
          <p className="p-8 text-center text-muted-foreground">
            {products.length === 0
              ? "أضف أصنافاً عبر زر «إدخال سريع» أو من شاشة المخزون"
              : "لا توجد أصناف مطابقة لعوامل التصفية الحالية"}
          </p>
        )}
      </div>

      <QuickProductEntryDialog
        open={quickOpen}
        onOpenChange={(o) => {
          setQuickOpen(o);
          if (!o) {
            setQuickBarcode(undefined);
            void reload();
          }
        }}
        initialBarcode={quickBarcode}
        defaultWarehouseId={warehouse}
        categories={categories}
        warehouses={warehouses}
        units={units}
        onSaved={() => {
          setUnknownBarcode(null);
          void reload();
        }}
      />

      <StocktakeMergeDialog
        open={mergeOpen}
        onOpenChange={setMergeOpen}
        warehouseId={warehouse}
        warehouseName={warehouseName}
        kind={kind}
        currentUserLabel={username ?? session?.user.email?.split("@")[0]}
        drafts={drafts}
        products={products}
        onApplyMerge={(merged) => setDrafts(merged)}
      />

      <BarcodeLabelModal
        open={labelsOpen}
        onOpenChange={setLabelsOpen}
        items={labelItems}
        defaultStoreName={settings?.business_name || settings?.shop_name || "مخزوني ERP"}
      />

      <ProductDialog
        open={addOpen}
        onOpenChange={(o) => {
          setAddOpen(o);
          if (!o) void reload();
        }}
        categories={categories}
        warehouses={warehouses}
        units={units}
        fields={fields}
      />
      {confirmDialog}
    </AppShell>
  );
}

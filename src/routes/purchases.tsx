import { useScannerSettings } from "@/hooks/use-scanner-settings";
import { formatSystemDate, useSystemTimezone } from "@/lib/dates";
import { useAuth } from "@/lib/use-auth";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { searchRecordId } from "@/lib/dashboard-search";
import {
  Loader2,
  Trash2,
  Upload,
  Search,
  CheckCircle2,
  Plus,
  CreditCard,
  Truck,
  Receipt,
  Package,
  RotateCcw,
  Eye,
  BookOpen,
  ArrowUpLeft,
  Copy,
  ClipboardPaste,
  Printer,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { DocumentAttachmentsPanel } from "@/components/DocumentAttachmentsPanel";
import { UnifiedSearchInput } from "@/components/UnifiedSearchInput";
import { BatchLinesImporterDialog } from "@/components/purchases/BatchLinesImporterDialog";
import { PurchasePriceComparePanel } from "@/components/purchases/PurchasePriceComparePanel";
import { BarcodeLabelModal, type BarcodePrintableItem } from "@/components/BarcodeLabelModal";
import { savePendingAttachments, type PendingAttachment } from "@/lib/document-attachments";
import { useInventory, type Product } from "@/hooks/use-inventory";
import { useOptionalFeatures } from "@/lib/optional-features";
import { matchesSearch } from "@/lib/arabic";
import { findByCode, num, readSheet, str } from "@/lib/inventory-utils";
import { unitFactor, unitsForProduct } from "@/lib/product-units";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { sendOrQueueRpc } from "@/lib/offline/rpc-queue";
import { formatMoney } from "@/lib/money";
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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const Route = createFileRoute("/purchases")({
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    invoiceId?: string | undefined;
    productId?: string | undefined;
    supplierName?: string | undefined;
    poId?: string | undefined;
  } => ({
    invoiceId: searchRecordId(search["invoiceId"]),
    productId:
      typeof search["productId"] === "string" && search["productId"].trim()
        ? search["productId"].trim()
        : undefined,
    supplierName:
      typeof search["supplierName"] === "string" && search["supplierName"].trim()
        ? search["supplierName"].trim()
        : undefined,
    poId: searchRecordId(search["poId"]),
  }),
  head: () => ({
    meta: [
      { title: "فاتورة مشتريات | نظام المخزون الذكي" },
      {
        name: "description",
        content: "إدخال فاتورة مشتريات وتحديث الكميات والأسعار فوراً في كل المستودعات.",
      },
      { property: "og:title", content: "فاتورة مشتريات | نظام المخزون الذكي" },
      { property: "og:description", content: "إدخال المشتريات بالماسح أو يدوياً أو من ملف Excel." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PurchasesPage,
});

type Line = {
  product: Product;
  qty: number;
  unit: string;
  cost: number;
  price: string;
  wholesale: string;
};

function PurchasesPage() {
  const { invoiceId, productId, supplierName, poId } = Route.useSearch();
  const { canAction, canField, canPage, session } = useAuth();
  const userId = session?.user.id ?? null;
  const { features } = useOptionalFeatures(userId);
  const canReadAccounting = canPage("accounting");
  const canManageSupplierReturn = canAction("purchases.post");
  const { products, warehouses } = useInventory();
  const [wh, setWh] = useState("");
  const [supplier, setSupplier] = useState(supplierName ?? "");
  const [lines, setLines] = useState<Line[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<Tables<"purchase_invoices">[]>([]);
  const [historyMore, setHistoryMore] = useState(false);
  const [historyBusy, setHistoryBusy] = useState(true);
  const [historyWarehouse, setHistoryWarehouse] = useState("all");
  const [historyError, setHistoryError] = useState(false);
  const requestId = useRef(0);
  const tz = useSystemTimezone();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [inspectedPurchase, setInspectedPurchase] = useState<Tables<"purchase_invoices"> | null>(
    null,
  );
  const [inspectedItems, setInspectedItems] = useState<
    Array<{
      id: string;
      product: Product | null;
      productName: string;
      quantity: number;
      cost: number;
    }>
  >([]);
  const [inspectedJournal, setInspectedJournal] = useState<{
    entryNumber: string | null;
    description: string;
    lines: Array<{
      id: string;
      accountCode: string;
      accountName: string;
      debit: number;
      credit: number;
    }>;
  } | null>(null);
  const [inspectorLoading, setInspectorLoading] = useState(false);
  const [showImporter, setShowImporter] = useState(false);
  const [showBarcodeLabels, setShowBarcodeLabels] = useState(false);
  const [labelsToPrint, setLabelsToPrint] = useState<BarcodePrintableItem[]>([]);
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const postingRef = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const prefilledProductRef = useRef<string | null>(null);
  const prefilledSupplierRef = useRef<string | null>(supplierName ?? null);
  const prefilledPoRef = useRef<string | null>(null);
  const warehouse = warehouses.some((item) => item.id === wh) ? wh : (warehouses[0]?.id ?? "");

  const handleBatchImport = useCallback(
    (
      importedItems: Array<{
        product: Product;
        qty: number;
        unit: "base";
        cost: number;
        price: string;
        wholesale: string;
      }>,
    ) => {
      setLines((prev) => {
        const next = [...prev];
        for (const item of importedItems) {
          const idx = next.findIndex((l) => l.product.id === item.product.id);
          if (idx >= 0) {
            next[idx] = {
              ...next[idx]!,
              qty: next[idx]!.qty + item.qty,
              cost: item.cost || next[idx]!.cost,
              price: item.price || next[idx]!.price,
              wholesale: item.wholesale || next[idx]!.wholesale,
            };
          } else {
            next.push(item);
          }
        }
        return next;
      });
    },
    [],
  );

  const loadHistory = useCallback(
    async (signal?: AbortSignal, offset = 0) => {
      const requestNumber = ++requestId.current;
      setHistoryBusy(true);
      setHistoryError(false);
      if (!offset) {
        setHistory([]);
        setHistoryMore(false);
      }
      const request = supabase
        .from("purchase_invoices")
        .select("*")
        .order("created_at", { ascending: false })
        .order("id")
        .range(offset, offset + 9);
      if (invoiceId) request.eq("id", invoiceId);
      else if (historyWarehouse !== "all") request.eq("warehouse_id", historyWarehouse);
      const { data, error } = await (signal ? request.abortSignal(signal) : request);
      if (signal?.aborted || requestNumber !== requestId.current) return;
      setHistoryBusy(false);
      if (error) {
        setHistoryError(true);
        toast.error(`تعذر تحميل سجل المشتريات: ${error.message}`);
        return;
      }
      setHistory((prev) => (offset === 0 ? (data ?? []) : [...prev, ...(data ?? [])]));
      setHistoryMore((data?.length ?? 0) === 10);
    },
    [invoiceId, historyWarehouse],
  );
  useEffect(() => {
    const abort = new AbortController();
    void loadHistory(abort.signal, 0);
    return () => abort.abort();
  }, [loadHistory]);

  const suggestions = q.trim()
    ? products
        .filter((p) => matchesSearch([p.name, p.code, p.barcode, p.custom_barcode], q))
        .slice(0, 8)
    : [];

  function addProduct(p: Product, qty = 1, cost?: number, price = "", wholesale = "") {
    setLines((ls) => {
      const i = ls.findIndex((l) => l.product.id === p.id);
      if (i >= 0) return ls.map((l, j) => (j === i ? { ...l, qty: l.qty + qty } : l));
      return [
        ...ls,
        {
          product: p,
          qty,
          unit: p.unit || "حبة",
          cost: cost ?? Number(p.cost),
          price,
          wholesale,
        },
      ];
    });
    setQ("");
  }

  useEffect(() => {
    if (supplierName && prefilledSupplierRef.current !== supplierName) {
      prefilledSupplierRef.current = supplierName;
      setSupplier(supplierName);
    }
  }, [supplierName]);

  useEffect(() => {
    if (!productId || !products.length || prefilledProductRef.current === productId) return;
    const match = products.find((p) => p.id === productId);
    if (!match) return;
    prefilledProductRef.current = productId;
    setLines((ls) => {
      if (ls.some((l) => l.product.id === match.id)) return ls;
      return [
        ...ls,
        {
          product: match,
          qty: 1,
          unit: match.unit || "حبة",
          cost: Number(match.cost),
          price: "",
          wholesale: "",
        },
      ];
    });
    toast.success(`تمت إضافة "${match.name}" إلى فاتورة المشتريات`);
  }, [productId, products]);

  useEffect(() => {
    if (!poId || !products.length || prefilledPoRef.current === poId) return;
    prefilledPoRef.current = poId;
    let active = true;
    void Promise.all([
      supabase
        .from("purchase_orders")
        .select("id,number,warehouse_id,suppliers(name)")
        .eq("id", poId)
        .maybeSingle(),
      supabase
        .from("purchase_order_items")
        .select("id,product_id,quantity,unit_cost")
        .eq("order_id", poId)
        .order("id"),
    ]).then(([poRes, itemsRes]) => {
      if (!active || poRes.error || !poRes.data) return;
      const po = poRes.data;
      const supplierRel = po.suppliers as unknown as { name?: string } | null;
      if (po.warehouse_id && warehouses.some((w) => w.id === po.warehouse_id)) {
        setWh(po.warehouse_id);
      }
      if (supplierRel?.name) setSupplier(supplierRel.name);
      const byId = new Map(products.map((p) => [p.id, p]));
      const built: Line[] = [];
      for (const item of itemsRes.data ?? []) {
        const prod = byId.get(item.product_id);
        if (!prod) continue;
        built.push({
          product: prod,
          qty: Number(item.quantity || 1),
          unit: prod.unit || "حبة",
          cost: canField("cost") ? Number(item.unit_cost || prod.cost) : Number(prod.cost),
          price: "",
          wholesale: "",
        });
      }
      if (built.length) {
        setLines(built);
        toast.success(`تم استيراد ${built.length} صنف من أمر الشراء #${po.number}`);
      }
    });
    return () => {
      active = false;
    };
  }, [poId, products, warehouses, canField]);

  useEffect(() => {
    if (!inspectedPurchase) {
      setInspectedItems([]);
      setInspectedJournal(null);
      return;
    }
    let active = true;
    setInspectorLoading(true);
    setInspectedItems([]);
    setInspectedJournal(null);

    const loadPurchaseDetails = async () => {
      try {
        const { data: items } = await supabase
          .from("purchase_items")
          .select("id,product_id,quantity,cost")
          .eq("invoice_id", inspectedPurchase.id)
          .order("id");
        if (active) {
          const byId = new Map(products.map((p) => [p.id, p]));
          setInspectedItems(
            (items ?? []).map((item) => {
              const prod = byId.get(item.product_id) ?? null;
              return {
                id: item.id,
                product: prod,
                productName: prod?.name ?? item.product_id.slice(0, 8),
                quantity: Number(item.quantity || 0),
                cost: Number(item.cost || 0),
              };
            }),
          );
        }

        if (canReadAccounting) {
          const { data: entry } = await supabase
            .from("journal_entries")
            .select("id,entry_number,description")
            .eq("source_id", inspectedPurchase.id)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (active && entry) {
            const { data: jLines } = await supabase
              .from("journal_lines")
              .select("id,line_no,debit_base,credit_base,accounts(code,name_ar)")
              .eq("journal_entry_id", entry.id)
              .order("line_no");
            if (active) {
              setInspectedJournal({
                entryNumber: entry.entry_number,
                description: entry.description,
                lines: (jLines ?? []).map((line) => {
                  const account = line.accounts as unknown as {
                    code?: string;
                    name_ar?: string;
                  } | null;
                  return {
                    id: line.id,
                    accountCode: account?.code ?? "—",
                    accountName: account?.name_ar ?? "حساب",
                    debit: Number(line.debit_base || 0),
                    credit: Number(line.credit_base || 0),
                  };
                }),
              });
            }
          }
        }
      } finally {
        if (active) setInspectorLoading(false);
      }
    };
    void loadPurchaseDetails();
    return () => {
      active = false;
    };
  }, [inspectedPurchase, products, canReadAccounting]);

  function copyInspectedToInvoice() {
    if (!inspectedPurchase || !inspectedItems.length) return;
    let added = 0;
    setLines((prev) => {
      const next = [...prev];
      for (const item of inspectedItems) {
        if (!item.product) continue;
        added++;
        const idx = next.findIndex((l) => l.product.id === item.product!.id);
        if (idx >= 0) {
          next[idx] = { ...next[idx]!, qty: next[idx]!.qty + item.quantity };
        } else {
          next.push({
            product: item.product,
            qty: item.quantity,
            unit: "base",
            cost: canField("cost") ? item.cost : Number(item.product.cost),
            price: "",
            wholesale: "",
          });
        }
      }
      return next;
    });
    if (inspectedPurchase.supplier && !supplier.trim()) {
      setSupplier(inspectedPurchase.supplier);
    }
    setInspectedPurchase(null);
    if (added > 0) {
      toast.success(`تم استيراد ${added} صنف من الفاتورة #${inspectedPurchase.number}`);
    } else {
      toast.error("لم تتطابق أصناف الفاتورة مع المخزون الحالي");
    }
  }
  const scanMode = useScannerSettings("/purchases");

  function onCode(code: string) {
    const mode = scanMode();
    if (mode === "handled") return;
    if (mode === "search") {
      setQ(code);
      return;
    }
    const p = findByCode(products, code);
    if (p) addProduct(p);
    else {
      setQ(code);
      toast.error("الصنف غير مسجل — أضفه أولاً من شاشة الأصناف");
    }
  }
  function onEnter(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    const p = findByCode(products, q) ?? (suggestions.length === 1 ? suggestions[0] : undefined);
    if (p) addProduct(p);
  }
  const update = (i: number, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  async function importExcel(file?: File) {
    if (!file) return;
    try {
      const rows = await readSheet(file);
      let missing = 0;
      for (const r of rows) {
        const p =
          findByCode(products, str(r["الباركود"]) || str(r["الكود"])) ??
          products.find((x) => x.name === str(r["الاسم"]));
        if (!p) {
          missing++;
          continue;
        }
        addProduct(
          p,
          num(r["الكمية"]) || 1,
          r["التكلفة"] !== "" ? num(r["التكلفة"]) : undefined,
          str(r["سعر التجزئة"]),
          str(r["سعر الجملة"]),
        );
      }
      toast.success(`تم تحميل الفاتورة${missing ? ` — ${missing} صنف غير مسجل تم تجاهله` : ""}`);
    } catch {
      toast.error("تعذر قراءة الملف");
    }
    if (fileRef.current) fileRef.current.value = "";
  }

  const lineFactor = (l: Line) => unitFactor(l.product, l.unit);
  const baseCost = (l: Line) => l.cost / lineFactor(l);
  const total = lines.reduce((a, l) => a + l.qty * l.cost, 0);

  async function post() {
    if (postingRef.current || !canAction("purchases.post")) return;
    if (!warehouse || warehouse === "undefined" || warehouse === "null" || !lines.length) return;
    // Compare both costs per base unit, including purchases entered by pack.
    const priceChanges = lines.flatMap((line) => {
      if (!canField("cost") || line.product.cost == null) return [];
      const lastCost = Number(line.product.cost);
      const newCost = Math.round(baseCost(line) * 1000) / 1000;
      return Number.isFinite(lastCost) && newCost !== lastCost
        ? [`- ${line.product.name}: من ${lastCost} إلى ${newCost}`]
        : [];
    });
    if (priceChanges.length > 0) {
      toast.warning(`ملاحظات تغير تكلفة الوحدة الأساسية قبل الترحيل:
${priceChanges.join("\n")}`);
    }

    postingRef.current = true;
    setBusy(true);
    const items = lines.map((l) => ({
      product_id: l.product.id,
      qty: Math.round(l.qty * lineFactor(l) * 1000) / 1000,
      cost: Math.round(baseCost(l) * 1000) / 1000,
      price: canAction("prices.update") && canField("price") ? l.price : "",
      price_wholesale: canAction("prices.update") && canField("price_wholesale") ? l.wholesale : "",
    }));
    const operationId = crypto.randomUUID();
    const args = {
      _operation_id: operationId,
      _supplier: supplier?.trim() || "",
      _warehouse: warehouse,
      _items: items,
    };
    try {
      const result = await sendOrQueueRpc(
        { id: operationId, name: "post_purchase_offline", args },
        () => supabase.rpc("post_purchase_offline", args),
      );
      if (userId && pendingAttachments.length > 0) {
        let targetId: string = operationId;
        if (result !== "queued") {
          const { data: created } = await supabase
            .from("purchase_invoices")
            .select("id")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (created?.id) targetId = created.id;
        }
        await savePendingAttachments(userId, "purchase_invoice", targetId, pendingAttachments);
        setPendingAttachments([]);
      }
      setLines([]);
      setSupplier("");
      if (result === "queued") {
        toast.info("تم حفظ فاتورة الشراء محليًا للمزامنة");
      } else {
        toast.success("تم ترحيل الفاتورة وتحديث الكميات والأسعار");
        void loadHistory();
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر ترحيل المشتريات");
    } finally {
      postingRef.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    const onShortcut = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        if (
          canAction("purchases.post") &&
          canField("cost") &&
          canField("quantity") &&
          canField("supplier") &&
          !busy &&
          lines.length > 0 &&
          Boolean(warehouse)
        ) {
          e.preventDefault();
          void post();
        }
      }
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  });

  if (!canField("cost") || !canField("quantity"))
    return (
      <AppShell title="المشتريات">
        <Card className="text-center py-12">
          <CardContent>
            <Package className="mx-auto size-12 opacity-30 mb-3" />
            <h3 className="font-semibold mb-1">عرض الفاتورة يحتاج صلاحية التكلفة والكميات.</h3>
          </CardContent>
        </Card>
      </AppShell>
    );

  return (
    <AppShell title="فاتورة مشتريات جديدة" roles={["storekeeper"]}>
      <div className="space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight">فاتورة مشتريات جديدة</h1>
            <p className="text-xs text-muted-foreground">
              أضف الأصناف بالمسح أو البحث أو استيراد ملف Excel، ثم رحّل الفاتورة لتحديث المخزون.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 sm:flex-nowrap">
            <Button
              variant="outline"
              size="sm"
              className="flex items-center gap-2"
              onClick={() => setShowImporter(true)}
            >
              <ClipboardPaste className="size-4" /> استيراد بنود (لصق / Excel)
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="flex items-center gap-2"
              onClick={() => fileRef.current?.click()}
            >
              <Upload className="size-4" /> استيراد سريع
            </Button>
            {canAction("inventory.create") && (
              <Button onClick={() => setDialogOpen(true)}>
                <Plus className="size-4 me-2" /> صنف جديد
              </Button>
            )}
          </div>
        </div>
        <Separator />

        {/* Top info row: warehouse + supplier + import */}
        <div className="grid sm:grid-cols-3 gap-3">
          <Card className="p-3 shadow-sm border">
            <CardHeader className="px-0 py-1.5">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                المستودع المستلم
              </CardTitle>
            </CardHeader>
            <CardContent className="pb-0">
              <Select value={warehouse} onValueChange={setWh}>
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="اختر المستودع" />
                </SelectTrigger>
                <SelectContent>
                  {warehouses.map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CardContent>
          </Card>
          {canField("supplier") && (
            <Card className="p-3 shadow-sm border">
              <CardHeader className="px-0 py-1.5">
                <CardTitle className="text-xs font-medium text-muted-foreground">المورد</CardTitle>
              </CardHeader>
              <CardContent className="pb-0">
                <Input
                  value={supplier}
                  onChange={(e) => setSupplier(e.target.value)}
                  placeholder="اسم المورد"
                  className="h-9"
                />
              </CardContent>
            </Card>
          )}
          <Card className="p-3 shadow-sm border flex flex-col justify-between">
            <div className="flex items-center gap-2">
              <CreditCard className="size-4 text-muted-foreground" />
              <span className="text-xs font-medium text-muted-foreground">استيراد سريع</span>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => importExcel(e.target.files?.[0])}
            />
            <Button
              variant="outline"
              className="w-full h-9 text-xs"
              onClick={() => fileRef.current?.click()}
            >
              اختيار ملف
            </Button>
          </Card>
        </div>

        {features.purchasePriceAlerts && canField("cost") && (
          <div className="mb-4">
            <PurchasePriceComparePanel
              products={products}
              onSelectSupplier={(name) => {
                if (canField("supplier")) {
                  setSupplier(name);
                  toast.info(`تم اختيار المورد: ${name}`);
                }
              }}
            />
          </div>
        )}

        {/* Unified Search & Barcode Engine */}
        <div className="mb-4">
          <UnifiedSearchInput
            value={q}
            onChange={setQ}
            onScanDetected={onCode}
            onEnterOrSelect={(product, codeVal) => {
              if (product) {
                addProduct(product);
              } else if (codeVal) {
                onCode(codeVal);
              }
            }}
            products={products}
            onSelectProduct={(product) => {
              addProduct(product);
              setQ("");
            }}
            placeholder="امسح الباركود، الكود، أو اكتب اسم الصنف…"
          />
        </div>

        {/* Lines table */}
        <Card className="shadow-sm border overflow-hidden">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3">
            <div>
              <CardTitle className="text-sm font-medium">أصناف الفاتورة</CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                {lines.length} صنف · الإجمالي {formatMoney(total)}
              </CardDescription>
            </div>
            {lines.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={() => {
                  setLabelsToPrint(
                    lines.map((l) => ({
                      id: l.product.id,
                      name: l.product.name,
                      barcode: l.product.barcode || l.product.code,
                      code: l.product.code,
                      price: l.price ? Number(l.price) : Number(l.product.price),
                      qty: l.qty,
                    })),
                  );
                  setShowBarcodeLabels(true);
                }}
              >
                <Printer className="size-3.5" />
                طباعة ملصقات الباركود
              </Button>
            )}
          </CardHeader>
          <CardContent className="p-0 overflow-auto max-h-[60vh]">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-xs border-b text-muted-foreground">
                <tr>
                  <th className="p-3 text-start">الصنف</th>
                  <th className="p-3 text-start">الوحدة</th>
                  <th className="p-3 text-start">الكمية</th>
                  {canField("cost") && <th className="p-3 text-start">التكلفة</th>}
                  {canField("price") && <th className="p-3 text-start">سعر تجزئة جديد</th>}
                  {canField("price_wholesale") && <th className="p-3 text-start">سعر جملة جديد</th>}
                  {canField("cost") && canField("quantity") && (
                    <th className="p-3 text-start">الإجمالي</th>
                  )}
                  <th className="p-3 text-start w-12" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {lines.map((l, i) => (
                  <tr
                    key={l.product.id}
                    className="even:bg-muted/20 hover:bg-muted/40 transition-colors"
                  >
                    <td className="p-3 font-medium min-w-[120px]">
                      <div className="flex items-center gap-2">
                        <Package className="size-4 text-muted-foreground shrink-0" />
                        <span className="line-clamp-1">{l.product.name}</span>
                      </div>
                    </td>
                    <td className="p-1.5">
                      <Select
                        value={l.unit}
                        onValueChange={(nextUnit) => {
                          const prevFactor = unitFactor(l.product, l.unit);
                          const nextFactor = unitFactor(l.product, nextUnit);
                          const unitBaseCost = prevFactor > 0 ? l.cost / prevFactor : l.cost;
                          update(i, {
                            unit: nextUnit,
                            cost: Math.round(unitBaseCost * nextFactor * 100) / 100,
                          });
                        }}
                      >
                        <SelectTrigger
                          className="w-32 h-9"
                          aria-label={`وحدة شراء ${l.product.name}`}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {(() => {
                            const standard = unitsForProduct(l.product);
                            const baseName = (l.product.unit ?? "").trim();
                            const opts =
                              baseName && !standard.some((u) => u.name === baseName)
                                ? [{ name: baseName, factor: 1 }, ...standard]
                                : standard;
                            return opts.map((u) => (
                              <SelectItem key={u.name} value={u.name}>
                                {u.name}
                                {u.factor !== 1 ? ` (×${u.factor})` : ""}
                              </SelectItem>
                            ));
                          })()}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="p-1.5">
                      <Input
                        className="w-20 h-9 text-start"
                        type="number"
                        min="0"
                        step="any"
                        value={l.qty}
                        onChange={(e) => update(i, { qty: Number(e.target.value) })}
                      />
                    </td>
                    {canField("cost") && (
                      <td className="p-1.5">
                        <Input
                          className="w-24 h-9 text-start"
                          type="number"
                          min="0"
                          step="0.01"
                          value={l.cost}
                          onChange={(e) => update(i, { cost: Number(e.target.value) })}
                        />
                      </td>
                    )}
                    {canField("price") && (
                      <td className="p-1.5">
                        <Input
                          disabled={!canAction("prices.update")}
                          className="w-24 h-9 text-start"
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder={String(Number(l.product.price))}
                          value={l.price}
                          onChange={(e) => update(i, { price: e.target.value })}
                        />
                      </td>
                    )}
                    {canField("price_wholesale") && (
                      <td className="p-1.5">
                        <Input
                          disabled={!canAction("prices.update")}
                          className="w-24 h-9 text-start"
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder={String(Number(l.product.price_wholesale))}
                          value={l.wholesale}
                          onChange={(e) => update(i, { wholesale: e.target.value })}
                        />
                      </td>
                    )}
                    {canField("cost") && canField("quantity") && (
                      <td className="p-3 font-bold text-start">{(l.qty * l.cost).toFixed(2)}</td>
                    )}
                    <td className="p-1.5">
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}
                        aria-label="حذف الصنف"
                      >
                        <Trash2 className="size-4 text-destructive" />
                      </Button>
                    </td>
                  </tr>
                ))}
                {!lines.length && (
                  <tr>
                    <td
                      colSpan={9}
                      className="p-12 text-center text-muted-foreground flex flex-col items-center gap-2"
                    >
                      <Truck className="size-12 opacity-30" />
                      <p>أضف الأصناف بالمسح أو البحث أو استيراد ملف</p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </CardContent>
          {lines.length > 0 && (
            <CardFooter className="border-t px-5 py-4">
              <div className="flex justify-between items-center">
                <span className="text-lg font-bold">الإجمالي النهائي:</span>
                <span className="text-2xl font-bold text-primary">{formatMoney(total)}</span>
              </div>
            </CardFooter>
          )}
        </Card>

        <DocumentAttachmentsPanel
          entityType="purchase_invoice"
          pending={pendingAttachments}
          onPendingChange={setPendingAttachments}
          title="صور فاتورة المشتريات / إيصال المورد (اختياري)"
          compact
        />

        {/* Action bar */}
        <div className="flex flex-wrap items-center gap-4 sm:justify-end">
          <div className="flex-1">
            <Badge variant="secondary" className="px-3 py-1.5 text-sm">
              العدادات جاهزة للترحيل
            </Badge>
          </div>
          <Button
            className="h-11 px-8 bg-primary text-primary-foreground shadow-lg hover:bg-primary/90"
            disabled={
              !canAction("purchases.post") ||
              !canField("cost") ||
              !canField("quantity") ||
              !canField("supplier") ||
              busy ||
              !lines.length ||
              !warehouse
            }
            onClick={post}
          >
            {busy ? (
              <>
                <Loader2 className="me-2 size-4 animate-spin" />
                جاري الترحيل…
              </>
            ) : (
              <>
                <CheckCircle2 className="me-2 size-4" />
                ترحيل الفاتورة وتحديث المخزون
                <kbd className="ms-2 hidden rounded border border-primary-foreground/30 bg-primary-foreground/15 px-1.5 py-0.5 font-mono text-[10px] sm:inline">
                  Ctrl+Enter
                </kbd>
              </>
            )}
          </Button>
        </div>

        {/* History */}
        <div id="purchase-history" className="mt-6 scroll-mt-24">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-sm">
              {invoiceId ? "فاتورة المشتريات المحددة" : "آخر الفواتير"}
            </h2>
            {invoiceId && (
              <Button asChild variant="outline" size="sm">
                <Link to="/purchases" hash="purchase-history">
                  عرض آخر الفواتير
                </Link>
              </Button>
            )}
            {!invoiceId && (
              <Select value={historyWarehouse} onValueChange={setHistoryWarehouse}>
                <SelectTrigger aria-label="مستودع سجل المشتريات" className="w-full sm:w-52">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">كل المستودعات</SelectItem>
                  {warehouses.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => void loadHistory(undefined, history.length)}
                disabled={historyBusy || !historyMore || Boolean(invoiceId)}
              >
                {historyBusy ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <RotateCcw className="size-4 me-2" />
                )}
                {historyMore ? "عرض المزيد" : "لا مزيد"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                aria-label="تحديث سجل المشتريات"
                onClick={() => void loadHistory()}
                disabled={historyBusy}
              >
                <RotateCcw className="size-4 me-2" />
              </Button>
            </div>
          </div>
          <div className="rounded-xl bg-card shadow-card divide-y text-sm">
            {history.map((h) => (
              <div
                key={h.id}
                role="button"
                tabIndex={0}
                onClick={() => setInspectedPurchase(h)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setInspectedPurchase(h);
                  }
                }}
                className="flex flex-wrap items-center gap-3 p-3 hover:bg-muted/50 transition-colors cursor-pointer"
              >
                <Badge variant="outline" className="text-xs px-2 py-1 shrink-0">
                  #{h.number}
                </Badge>
                <div className="flex-1 min-w-0">
                  <div className="font-medium truncate">{h.supplier || "—"}</div>
                  <div className="text-xs text-muted-foreground">
                    {warehouses.find((w) => w.id === h.warehouse_id)?.name || "—"}
                  </div>
                </div>
                <div className="text-start font-mono text-sm font-semibold tabular-nums">
                  {formatMoney(Number(h.total))}
                </div>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {formatSystemDate(h.created_at, tz, "date")}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0"
                  aria-label={`معاينة فاتورة #${h.number}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setInspectedPurchase(h);
                  }}
                >
                  <Eye className="size-4 text-muted-foreground" />
                </Button>
              </div>
            ))}
            {historyBusy && !history.length && (
              <p className="p-6 text-center text-muted-foreground" role="status">
                جارٍ تحميل سجل المشتريات…
              </p>
            )}
            {historyError && (
              <p role="alert" className="p-4 text-destructive">
                تعذّر تحميل سجل المشتريات؛ أعد المحاولة من زر التحديث.
              </p>
            )}
            {!historyBusy && !historyError && !history.length && (
              <div className="p-6 text-center text-muted-foreground flex flex-col items-center gap-2">
                <Receipt className="size-12 opacity-30" />
                <p>
                  {invoiceId
                    ? "لم تظهر فاتورة المشتريات المحددة"
                    : "لا توجد فواتير مشتريات ضمن هذا العرض"}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Slide-Over Purchase Invoice Quick Inspector */}
      <Sheet
        open={Boolean(inspectedPurchase)}
        onOpenChange={(open) => !open && setInspectedPurchase(null)}
      >
        <SheetContent side="left" className="w-full overflow-y-auto sm:max-w-lg" dir="rtl">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <Receipt className="size-4 text-primary" />
              <span>فاتورة مشتريات #{inspectedPurchase?.number}</span>
            </SheetTitle>
            <SheetDescription>
              {inspectedPurchase?.supplier || "مورد غير محدد"} ·{" "}
              {inspectedPurchase
                ? warehouses.find((w) => w.id === inspectedPurchase.warehouse_id)?.name || "—"
                : "—"}{" "}
              ·{" "}
              {inspectedPurchase ? formatSystemDate(inspectedPurchase.created_at, tz, "date") : ""}
            </SheetDescription>
          </SheetHeader>
          {inspectedPurchase && (
            <div className="mt-4 space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border bg-muted/30 p-3">
                <div>
                  <div className="text-xs text-muted-foreground">إجمالي الفاتورة</div>
                  <div className="text-lg font-bold text-primary tabular-nums">
                    {formatMoney(Number(inspectedPurchase.total))}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">عدد الأصناف</div>
                  <div className="text-lg font-bold tabular-nums">{inspectedItems.length}</div>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold">بنود المشتريات</h4>
                {inspectorLoading ? (
                  <TableSkeleton rows={3} cols={3} />
                ) : inspectedItems.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                    لا توجد أصناف مسجلة لهذه الفاتورة
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-lg border border-border">
                    <table className="w-full text-xs [&_th]:bg-muted/50 [&_th]:px-2.5 [&_th]:py-2 [&_th]:text-start [&_td]:px-2.5 [&_td]:py-2">
                      <thead>
                        <tr className="border-b border-border">
                          <th>الصنف</th>
                          <th className="text-end">الكمية</th>
                          {canField("cost") && <th className="text-end">التكلفة</th>}
                          {canField("cost") && <th className="text-end">الإجمالي</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {inspectedItems.map((item) => (
                          <tr key={item.id}>
                            <td className="font-medium">{item.productName}</td>
                            <td className="text-end tabular-nums">{item.quantity}</td>
                            {canField("cost") && (
                              <td className="text-end tabular-nums">{formatMoney(item.cost)}</td>
                            )}
                            {canField("cost") && (
                              <td className="text-end font-semibold tabular-nums">
                                {formatMoney(item.quantity * item.cost)}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {canReadAccounting && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="flex items-center gap-1.5 font-bold">
                      <BookOpen className="size-4 text-primary" />
                      القيد المحاسبي المرتبط
                    </h4>
                    {inspectedJournal?.entryNumber && (
                      <span className="font-mono text-xs text-muted-foreground">
                        {inspectedJournal.entryNumber}
                      </span>
                    )}
                  </div>
                  {inspectorLoading ? (
                    <TableSkeleton rows={2} cols={3} />
                  ) : !inspectedJournal ? (
                    <div className="rounded-lg border border-dashed border-border p-3 text-center text-xs text-muted-foreground">
                      لا يوجد قيد محاسبي مسجل لهذه الفاتورة.
                    </div>
                  ) : (
                    <div className="overflow-hidden rounded-lg border border-border">
                      <div className="border-b border-border bg-muted/35 px-3 py-1.5 text-xs text-muted-foreground">
                        {inspectedJournal.description}
                      </div>
                      <table className="w-full text-xs [&_th]:bg-muted/30 [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-start [&_td]:px-2.5 [&_td]:py-1.5">
                        <thead>
                          <tr className="border-b border-border">
                            <th>الحساب</th>
                            <th className="text-end">مدين</th>
                            <th className="text-end">دائن</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {inspectedJournal.lines.map((line) => (
                            <tr key={line.id}>
                              <td>
                                <span className="font-mono text-muted-foreground me-1">
                                  {line.accountCode}
                                </span>
                                <span>{line.accountName}</span>
                              </td>
                              <td className="text-end tabular-nums text-success">
                                {line.debit > 0 ? formatMoney(line.debit) : "—"}
                              </td>
                              <td className="text-end tabular-nums text-destructive">
                                {line.credit > 0 ? formatMoney(line.credit) : "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              <DocumentAttachmentsPanel
                entityType="purchase_invoice"
                entityId={inspectedPurchase.id}
                compact
              />

              <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                <Button
                  size="sm"
                  className="flex-1"
                  disabled={!inspectedItems.length}
                  onClick={copyInspectedToInvoice}
                >
                  <Copy className="size-3.5 me-1.5" />
                  نسخ الأصناف لفاتورة جديدة
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!inspectedItems.length}
                  onClick={() => {
                    setLabelsToPrint(
                      inspectedItems.map((item) => ({
                        id: item.id,
                        name: item.productName,
                        barcode: item.product?.barcode || item.product?.code,
                        code: item.product?.code,
                        price: item.product?.price ? Number(item.product.price) : undefined,
                        qty: item.quantity,
                      })),
                    );
                    setShowBarcodeLabels(true);
                  }}
                >
                  <Printer className="size-3.5 me-1.5" />
                  طباعة الملصقات
                </Button>
                {canManageSupplierReturn && (
                  <Button asChild size="sm" variant="outline">
                    <Link to="/supplier-returns" search={{ invoiceId: inspectedPurchase.id }}>
                      <RotateCcw className="size-3.5 me-1.5" />
                      إرجاع للمورد
                    </Link>
                  </Button>
                )}
                {canReadAccounting && (
                  <Button asChild size="sm" variant="outline">
                    <Link
                      to="/accounting/general-ledger"
                      search={{ page: 1, from: "", to: "", account: "", account_type: "" }}
                    >
                      دفتر الأستاذ
                      <ArrowUpLeft className="size-3.5 ms-1" />
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* New Product Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>إضافة صنف جديد</DialogTitle>
            <DialogDescription>إضافة صنف إلى المخزون قبل إدراجه في الفاتورة.</DialogDescription>
          </DialogHeader>
          <div className="text-xs text-muted-foreground mb-4">
            استخدم شاشة "الأصناف والمخزون" لإضافة صنف كامل البيانات.
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              إغلاق
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Batch Lines Importer Dialog (Paste / Excel) */}
      <BatchLinesImporterDialog
        open={showImporter}
        onOpenChange={setShowImporter}
        products={products}
        canEditCost={canField("cost")}
        canEditPrice={canField("price") && canAction("prices.update")}
        onImportLines={handleBatchImport}
      />

      {/* Barcode Thermal Label Printing Modal */}
      <BarcodeLabelModal
        open={showBarcodeLabels}
        onOpenChange={setShowBarcodeLabels}
        items={labelsToPrint}
      />
    </AppShell>
  );
}

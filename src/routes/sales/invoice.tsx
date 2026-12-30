import { useConfirmDialog } from "@/components/ConfirmDialog";
import { useScannerSettings } from "@/hooks/use-scanner-settings";
import { useHeldCarts } from "@/hooks/use-held-carts";
import {
  canIncreaseSaleReservation,
  firstUnavailableSaleItem,
  reservedSaleQuantity,
} from "@/lib/sale-warehouse";
import { resolveSaleSettings, useSaleSettings } from "@/hooks/use-sale-settings";
import { useSaleWarehouse } from "@/hooks/use-sale-warehouse";
import { unitFactor as warehouseUnitFactor } from "@/lib/product-units";
import { cycleLineUnit, resolvePriceForUnit } from "@/lib/sale-unit-switch";
import { useLineUnitShortcut } from "@/hooks/use-line-unit-shortcut";
import { playScanBeep } from "@/lib/scan-sound";
import { SaleLineUnitPicker } from "@/components/sales/SaleLineUnitPicker";
import { useActiveSaleOwner } from "@/hooks/use-active-sale-owner";
import { useUnconfirmedSales } from "@/hooks/use-unconfirmed-sales";
import { UnconfirmedSalesNotice } from "@/components/UnconfirmedSalesNotice";
import { SaleLineWarehouse } from "@/components/SaleLineWarehouse";
import { PriceTierHint } from "@/components/PriceTierHint";
import { UnifiedSearchInput } from "@/components/UnifiedSearchInput";
import { resolveUnifiedProductQuery } from "@/lib/unified-search";
import { usePrefixedBarcode } from "@/hooks/use-prefixed-barcode";
import { useAutoFocusSearch } from "@/hooks/use-auto-focus-search";
import { NewSalesCustomerDialog } from "@/components/NewSalesCustomerDialog";
import { createInvoicePdf, shareInvoicePdf, type InvoicePdfData } from "@/lib/invoice-pdf";
import { shareInvoiceImage } from "@/lib/invoice-image";
import { extractDocumentBranding } from "@/lib/document-branding";
import {
  buildStyledSalesDocumentHtml,
  executeDirectPrint,
  useScreenDirectPrint,
} from "@/lib/direct-print";
import { DirectPrintBar } from "@/components/sales/DirectPrintBar";
import { invoiceLocation } from "@/lib/invoice-location";
import { shelfLocation } from "@/lib/shelf-location";
import { useSalesCustomers, type SalesCustomer as Customer } from "@/hooks/use-sales-customers";
import { useState, useEffect, useCallback, useMemo, useRef, useEffectEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Barcode,
  Search,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  Printer,
  CheckCircle2,
  AlertTriangle,
  UserPlus,
  Contact,
  CreditCard,
  Wallet,
  RotateCcw,
  Save,
  FileText,
  Mail,
  Copy,
  Eye,
  Download,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Calendar,
  Truck,
  User,
  DollarSign,
  Tag,
  Package,
} from "lucide-react";
import { toast } from "sonner";
import { SalesDocumentHeader, SalesTotals } from "@/components/SalesWorkspace";
import { AppShell } from "@/components/AppShell";
import { useInventory, type Product } from "@/hooks/use-inventory";
import { todayISO, useDefaultTodayDate, useSystemTimezone } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { useAuth } from "@/lib/use-auth";
import {
  findByCode,
  getMinimumSalePrice,
  PRICE_TIERS,
  getPriceByKey,
  type PriceKey,
} from "@/lib/inventory-utils";
import {
  cyclePriceTier,
  getPriceTierLabel,
  negotiateCartFromReceivedAmount,
  resolveProductTierPrice,
} from "@/lib/price-tier";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import {
  singleSalePayment,
  splitSalePayments,
  postSaleDocument,
  SalePostingOutcomeUnknownError,
  queueNewSale,
  saleLinePercentDiscount,
  saveSaleDraft,
} from "@/lib/sales-documents";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  DialogTrigger,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  TableFooter,
} from "@/components/ui/table";
import { cn, errorMessage } from "@/lib/utils";

export const Route = createFileRoute("/sales/invoice")({
  head: () => ({
    meta: [
      { title: "فاتورة مبيعات مفصلة | نظام المخزون الذكي" },
      { name: "description", content: "إنشاء فاتورة مبيعات احترافية مع تفاصيل كاملة" },

      { property: "og:title", content: "فاتورة مبيعات مفصلة | نظام المخزون الذكي" },
      { property: "og:description", content: "إنشاء فاتورة مبيعات احترافية مع تفاصيل كاملة" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SalesInvoicePage,
});

type CartItem = {
  id: string;
  product: Product;
  qty: number;
  price: number;
  tier: PriceKey;
  warehouseId: string;
  unitName: string;
  bonusQty: number;
  lineDiscountPct: number;
  lineDiscountYER: number;
  note: string;
};

type SplitPayment = { id: string; method: string; amount: number };

type HeldInvoice = {
  id: string;
  createdAt: string;
  cart: CartItem[];
  customer: Customer | null;
  selectedRep: string;
  selectedWarehouse: string;
  invoiceDate: string;
  dueDate: string;
  paymentTerms: string;
  splitMode: boolean;
  splitPayments: SplitPayment[];
  currency: string;
  exchangeRate: number;
  notes: string;
  referenceNo: string;
  invoiceId: string | null;
  invoiceNumber: string;
  taxRate: number;
  received?: number | null;
};

type SalesRep = Tables<"sales_representatives">;

const PRICE_TIER_LABELS: Record<PriceKey, string> = {
  price: "تجزئة",
  price_wholesale: "جملة",
  price_half: "نصف جملة",
  price_bulk: "كمية",
  price_special: "خاص",
};

function SalesInvoicePage() {
  const { session } = useAuth();
  return <SalesInvoiceScreen key={session?.user.id ?? "anonymous"} />;
}

function SalesInvoiceScreen() {
  const { canAction, canField, session } = useAuth();
  const directPrint = useScreenDirectPrint("invoice", session?.user.id);
  const unconfirmed = useUnconfirmedSales(session?.user.id);
  const isCurrentSaleOwner = useActiveSaleOwner(session?.user.id);
  const user = session?.user;
  const {
    products: inventoryProducts,
    qty,
    units,
    categories = [],
    warehouses,
    exchangeRates,
    shelfStock,
    settings,
    reload,
  } = useInventory();
  const [products, setProducts] = useState<Product[]>([]);
  const { customers, offline, missingOffline, upsertCustomer } = useSalesCustomers();
  const { confirmAction, confirmDialog } = useConfirmDialog();
  const [reps, setReps] = useState<SalesRep[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);

  useEffect(() => {
    if (cart.length === 0) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [cart.length]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState("all");
  const [customerChoice, setSelectedCustomer] = useState<Customer | null | undefined>();
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [sharingFile, setSharingFile] = useState(false);
  const [lastPostedInvoice, setLastPostedInvoice] = useState<{
    pdf: InvoicePdfData;
    locations: { full: string | null; basic: string | null }[];
  } | null>(null);
  const [selectedRep, setSelectedRep] = useState<string>("");
  const [warehouseChoice, setSelectedWarehouse] = useState("");
  const configuredSale = useSaleSettings(session?.user.id);
  const {
    customer: selectedCustomer,
    warehouse: selectedWarehouse,
    requiresCustomer,
    requiresWarehouse,
  } = resolveSaleSettings(
    configuredSale,
    "invoice",
    customers,
    warehouses,
    customerChoice,
    warehouseChoice,
  );
  const { automatic, pick: pickWarehouse } = useSaleWarehouse(
    session?.user.id,
    canField("quantity"),
    warehouses,
    qty,
    cart,
  );
  const autoWarehouse = automatic && !requiresWarehouse;
  const tz = useSystemTimezone();
  const [invoiceDate, setInvoiceDate] = useDefaultTodayDate();
  const [dueDate, setDueDate] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("cash");
  const [activeTier, setActiveTier] = useState<PriceKey>("price");
  const [walletOptions, setWalletOptions] = useState<{ id: string; name: string }[]>([]);
  const [splitMode, setSplitMode] = useState(false);
  const [splitPayments, setSplitPayments] = useState<SplitPayment[]>([]);
  const [receivedAmountYer, setReceivedAmountYer] = useState<number | null>(null);
  const [currency, setCurrency] = useState("YER");
  const [exchangeRate, setExchangeRate] = useState(1);
  const [notes, setNotes] = useState("");
  const [referenceNo, setReferenceNo] = useState("");
  const [editingLine, setEditingLine] = useState<string | null>(null);
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isPosting, setIsPosting] = useState(false);
  const postingRef = useRef(false);
  const barcodeRef = useRef<HTMLInputElement>(null);
  const receivedRef = useRef<HTMLInputElement>(null);

  usePrefixedBarcode(
    !showNewCustomer && !isPosting && !isSaving,
    [barcodeRef, receivedRef],
    scanProduct,
  );

  useAutoFocusSearch({
    enabled: !showNewCustomer && !isPosting && !isSaving,
    inputRef: barcodeRef,
    value: searchQuery,
    onChange: setSearchQuery,
    onF8Scan: scanProduct,
  });

  const scanMode = useScannerSettings("/sales");

  const selectedLineIndex = useMemo(
    () => cart.findIndex((item) => item.id === selectedLineId),
    [cart, selectedLineId],
  );

  function applyLineUnit(lineId: string, nextUnitName: string) {
    const target = cart.find((item) => item.id === lineId);
    if (!target) return;
    const resolved = resolvePriceForUnit(target.product, target.tier, nextUnitName, units);
    updateLine(lineId, {
      unitName: resolved.unitName,
      tier: resolved.tier,
      price: resolved.price,
    });
    setSelectedLineId(lineId);
    toast.info(
      `وحدة «${target.product.name}»: ${resolved.unitName}${resolved.factor !== 1 ? ` (×${resolved.factor})` : ""}`,
    );
  }

  function cycleLineUnitAt(index: number, direction: "next" | "prev" = "next") {
    const target = cart[index];
    if (!target) return;
    const cycled = cycleLineUnit(target.product, target.unitName, units, direction);
    applyLineUnit(target.id, cycled.unitName);
  }

  const { awaitingDigit: awaitingUnitDigit } = useLineUnitShortcut({
    enabled: !showNewCustomer && !isPosting && !isSaving,
    lineCount: cart.length,
    selectedIndex: selectedLineIndex,
    onCycleLine: cycleLineUnitAt,
  });

  function scanProduct(rawCode: string): boolean {
    if (postingRef.current || isSaving) return false;
    const code = rawCode.trim();
    if (!code) return false;
    const mode = scanMode();
    if (mode === "handled") return false;
    const product = findByCode(products, code);
    if (!product) {
      playScanBeep("error");
      toast.error(`الصنف غير موجود: ${code}`);
      return false;
    }
    const added = addToCart(product);
    if (added) {
      setSearchQuery("");
      requestAnimationFrame(() => barcodeRef.current?.focus());
    }
    return added;
  }
  const [status, setStatus] = useState<"draft" | "posted">("draft");
  const [heldInvoices, setHeldInvoices] = useHeldCarts<HeldInvoice>(session?.user.id, "invoice");
  const [invoiceId, setInvoiceId] = useState<string | null>(null);
  const [invoiceNumber, setInvoiceNumber] = useState<string>("");
  const [taxRate, setTaxRate] = useState(0);

  useEffect(() => {
    setProducts(inventoryProducts);
    setCart((items) =>
      items.map((item) => {
        const product = inventoryProducts.find((entry) => entry.id === item.product.id);
        if (!product) return item;
        const previousBasePrice = getPriceByKey(item.product, item.tier);
        const previousPrice =
          previousBasePrice === undefined
            ? undefined
            : previousBasePrice * warehouseUnitFactor(item.product, item.unitName);
        const updatedBasePrice = getPriceByKey(product, item.tier);
        const updatedPrice =
          updatedBasePrice === undefined
            ? undefined
            : updatedBasePrice * warehouseUnitFactor(product, item.unitName);
        const price =
          previousPrice !== undefined && item.price === previousPrice && updatedPrice !== undefined
            ? updatedPrice
            : item.price;
        return {
          ...item,
          product,
          price,
          lineDiscountYER: item.lineDiscountPct
            ? saleLinePercentDiscount(price, item.qty, item.lineDiscountPct)
            : item.lineDiscountYER,
        };
      }),
    );
  }, [inventoryProducts]);

  useEffect(() => {
    let active = true;
    void supabase
      .from("sales_representatives")
      .select("*")
      .eq("active", true)
      .order("name")
      .then(({ data }) => {
        if (active) setReps(data ?? []);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    void supabase
      .from("wallets_" as never)
      .select("id,name")
      .eq("is_active", true)
      .order("name")
      .then(({ data }) => {
        if (active) setWalletOptions((data ?? []) as unknown[] as { id: string; name: string }[]);
      });
    return () => {
      active = false;
    };
  }, []);

  function switchPriceTier(direction: "next" | "prev" = "next") {
    const nextTier = cyclePriceTier(activeTier, direction);
    setActiveTier(nextTier);
    setCart((items) =>
      items.map((item) => {
        const resolved = resolveProductTierPrice(item.product, nextTier, item.unitName);
        return {
          ...item,
          tier: resolved.tier,
          price: resolved.unitPrice,
          lineDiscountYER: item.lineDiscountPct
            ? saleLinePercentDiscount(resolved.unitPrice, item.qty, item.lineDiscountPct)
            : item.lineDiscountYER,
        };
      }),
    );
    toast.info(`شريحة السعر: ${getPriceTierLabel(nextTier)}`);
  }

  const switchPriceTierEvent = useEffectEvent(switchPriceTier);
  const postOnlyEvent = useEffectEvent(() => {
    if (!isPosting && !isSaving && cart.length > 0 && !(splitMode && !splitBalanced)) {
      void postInvoice(false);
    }
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest("[data-service-order-dialog]"))
        return;
      if (event.key === "F6") {
        if (showNewCustomer) return;
        event.preventDefault();
        switchPriceTierEvent(event.shiftKey ? "prev" : "next");
        return;
      }
      if (event.key === "F9" && !event.repeat && !event.isComposing) {
        if (showNewCustomer || document.querySelector('[role="dialog"], [role="alertdialog"]')) {
          return;
        }
        event.preventDefault();
        postOnlyEvent();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showNewCustomer, switchPriceTierEvent, postOnlyEvent]);

  const totals = useMemo(() => {
    const subtotal = cart.reduce((s, i) => s + i.qty * i.price, 0);
    const discount = cart.reduce((s, i) => s + i.lineDiscountYER, 0);
    const taxable = subtotal - discount;
    const tax = Math.round(taxable * (taxRate / 100) * 100) / 100;
    const total = taxable + tax;
    return { subtotal, discount, taxable, tax, total };
  }, [cart, taxRate]);

  const electronic = !splitMode && paymentTerms !== "cash" && paymentTerms !== "credit";
  const collected = splitMode || paymentTerms !== "credit";
  const drawer = splitMode
    ? splitPayments.some((p) => p.method === "cash" && p.amount > 0)
    : paymentTerms === "cash";
  const canOverridePrice = canAction("sales.override_price");
  const negotiation = useMemo(
    () =>
      negotiateCartFromReceivedAmount(cart, {
        receivedAmount: !splitMode && collected ? receivedAmountYer : null,
        onCredit: !collected || splitMode,
        canOverridePrice,
        taxMode: "header",
        taxRate,
      }),
    [cart, splitMode, collected, receivedAmountYer, canOverridePrice, taxRate],
  );
  const displayTotals = useMemo(
    () =>
      negotiation.status === "adjusted"
        ? {
            subtotal: negotiation.effectiveSubtotal,
            discount: negotiation.effectiveLineDiscount,
            taxable: Math.max(0, negotiation.effectiveSubtotal - negotiation.effectiveLineDiscount),
            tax: negotiation.effectiveTax,
            total: negotiation.effectiveTotal,
          }
        : totals,
    [negotiation, totals],
  );
  const effectiveCart = useMemo(
    () =>
      negotiation.status === "adjusted"
        ? cart.map((item, idx) => {
            const negotiatedLine = negotiation.lines[idx];
            if (!negotiatedLine) return item;
            return {
              ...item,
              price: negotiatedLine.unitPrice,
              tier: negotiatedLine.tier,
              lineDiscountYER: negotiatedLine.lineDiscountYER,
            };
          })
        : cart,
    [cart, negotiation],
  );
  const negotiatedTierSummary = useMemo(() => {
    if (negotiation.status !== "adjusted") return "";
    return Array.from(new Set(negotiation.lines.map((line) => line.tierLabel))).join(" / ");
  }, [negotiation]);
  const totalUnitsQty = useMemo(
    () => cart.reduce((sum, line) => sum + (Number(line.qty) || 0), 0),
    [cart],
  );
  const effectiveDiscountPct = useMemo(
    () =>
      displayTotals.subtotal > 0 ? (displayTotals.discount / displayTotals.subtotal) * 100 : 0,
    [displayTotals.discount, displayTotals.subtotal],
  );
  const splitTotal = splitPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const splitRemaining = Math.round((displayTotals.total - splitTotal) * 100) / 100;
  const splitBalanced =
    splitRemaining <= 0 && splitPayments.every((p) => Number.isFinite(p.amount) && p.amount >= 0);
  const canSubmitPayment =
    splitMode ||
    !collected ||
    (negotiation.status !== "below_min" &&
      (receivedAmountYer === null ||
        (Number.isFinite(receivedAmountYer) && receivedAmountYer + 0.0001 >= displayTotals.total)));

  function addToCart(product: Product): boolean {
    const unitName = product.unit;
    const resolvedTier = resolveProductTierPrice(product, activeTier, unitName);
    const price = resolvedTier.unitPrice;
    const tier = resolvedTier.tier;
    const warehouseId = autoWarehouse
      ? pickWarehouse(product.id, warehouseUnitFactor(product, product.unit))
      : selectedWarehouse;
    if (!warehouseId && autoWarehouse) {
      playScanBeep("error");
      toast.error("لا يوجد مستودع لديه رصيد يكفي الكمية المطلوبة");
      return false;
    }
    if (!warehouseId) {
      playScanBeep("error");
      toast.error("اختر مستودعًا");
      return false;
    }
    if (
      canField("quantity") &&
      reservedSaleQuantity(cart, product.id, warehouseId) +
        warehouseUnitFactor(product, product.unit) >
        qty(product.id, warehouseId)
    ) {
      playScanBeep("error");
      toast.error("الكمية تتجاوز مخزون هذا المستودع");
      return false;
    }
    const existing = cart.find(
      (i) =>
        i.product.id === product.id &&
        i.price === price &&
        i.warehouseId === warehouseId &&
        i.unitName === product.unit &&
        i.tier === tier,
    );
    if (existing) {
      setCart((c) =>
        c.map((i) =>
          i.id === existing.id
            ? {
                ...i,
                qty: i.qty + 1,
                lineDiscountYER: i.lineDiscountPct
                  ? saleLinePercentDiscount(i.price, i.qty + 1, i.lineDiscountPct)
                  : i.lineDiscountYER,
              }
            : i,
        ),
      );
      setSelectedLineId(existing.id);
      playScanBeep("repeat");
    } else {
      const newId = crypto.randomUUID();
      setCart((c) => [
        ...c,
        {
          id: newId,
          product,
          qty: 1,
          price,
          tier,
          warehouseId: warehouseId,
          unitName,
          bonusQty: 0,
          lineDiscountPct: 0,
          lineDiscountYER: 0,
          note: "",
        },
      ]);
      setSelectedLineId(newId);
      playScanBeep("ok");
    }
    toast.success(`أضيف ${product.name}`);
    return true;
  }

  function addProductBatch(batch: Product[]) {
    let additions = 0;
    let unavailable = 0;
    const nextCart = [...cart];
    for (const product of batch) {
      if (nextCart.some((item) => item.product.id === product.id)) continue;
      const unitName = product.unit;
      const resolvedTier = resolveProductTierPrice(product, activeTier, unitName);
      const price = resolvedTier.unitPrice;
      const requiredStock = warehouseUnitFactor(product, product.unit);
      const warehouseId = autoWarehouse
        ? pickWarehouse(product.id, requiredStock)
        : selectedWarehouse;
      if (!warehouseId || qty(product.id, warehouseId) < requiredStock) {
        unavailable++;
        continue;
      }
      nextCart.push({
        id: crypto.randomUUID(),
        product,
        qty: 1,
        price,
        tier: resolvedTier.tier,
        warehouseId,
        unitName,
        bonusQty: 0,
        lineDiscountPct: 0,
        lineDiscountYER: 0,
        note: "",
      });
      additions++;
    }
    if (additions) setCart(nextCart);
    if (additions) toast.success(`أُضيف ${additions} صنف إلى الفاتورة`);
    if (unavailable) toast.info(`تم تجاوز ${unavailable} صنف لعدم توفر رصيد كافٍ`);
    if (!additions && !unavailable) toast.info("الأصناف المحددة موجودة بالفعل في الفاتورة");
  }

  function updateLine(id: string, patch: Partial<CartItem>) {
    setCart((c) =>
      c.map((item) => {
        if (item.id !== id) return item;
        if (
          patch.price !== undefined &&
          patch.price < getMinimumSalePrice(item.product, patch.unitName ?? item.unitName)
        ) {
          toast.error(`لا يمكن أن يقل السعر عن أقل سعر مسجل للصنف ${item.product.name}`);
          return item;
        }
        const updated = { ...item, ...patch };
        if (
          canField("quantity") &&
          (patch.qty !== undefined ||
            patch.bonusQty !== undefined ||
            patch.warehouseId !== undefined ||
            patch.unitName !== undefined) &&
          !canIncreaseSaleReservation(item, updated, c, qty)
        ) {
          toast.error("رصيد المستودع لا يكفي للكمية والوحدة المختارتين");
          return item;
        }
        if (
          patch.qty !== undefined ||
          patch.price !== undefined ||
          patch.lineDiscountPct !== undefined
        ) {
          updated.lineDiscountYER = saleLinePercentDiscount(
            updated.price,
            updated.qty,
            updated.lineDiscountPct,
          );
        }
        return updated;
      }),
    );
  }

  function removeLine(id: string) {
    setCart((c) => c.filter((i) => i.id !== id));
  }

  function draftInput() {
    return {
      id: invoiceId,
      customerId: selectedCustomer?.id ?? null,
      customerName: selectedCustomer?.name ?? "نقدي",
      warehouseId: selectedWarehouse,
      currencyCode: currency,
      paymentMethod: splitMode ? "mixed" : paymentTerms,
      onCredit: !collected,
      affectsDrawer: drawer,
      walletId: walletOptions.find((w) => w.name === paymentTerms)?.id,
      receivedAmountYer:
        splitMode && splitBalanced
          ? splitTotal
          : !splitMode && collected
            ? (receivedAmountYer ?? displayTotals.total)
            : undefined,
      headerTaxYer: displayTotals.tax,
      notes: [
        notes,
        selectedRep
          ? `المندوب: ${reps.find((rep) => rep.id === selectedRep)?.name ?? selectedRep}`
          : "",
        referenceNo ? `مرجع: ${referenceNo}` : "",
        dueDate ? `الاستحقاق: ${dueDate}` : "",
      ]
        .filter(Boolean)
        .join(" · "),
      referenceNo: referenceNo.trim() || null,
      salesRepId: selectedRep || null,
      salesRepName: selectedRep ? (reps.find((rep) => rep.id === selectedRep)?.name ?? null) : null,
      dueDate: dueDate || null,
      documentDate: invoiceDate || null,
      lines: effectiveCart.map((item) => ({
        productId: item.product.id,
        quantity: item.qty,
        unitPriceYer: item.price,
        tier: item.tier,
        warehouseId: item.warehouseId,
        unitName: item.unitName,
        bonusQty: item.bonusQty,
        lineDiscountYer: item.lineDiscountYER,
        note: item.note,
      })),
    };
  }

  async function persistDraft() {
    const saved = await saveSaleDraft(draftInput());
    if (isCurrentSaleOwner()) {
      setInvoiceId(saved.id);
      setInvoiceNumber(saved.number);
    }
    return saved;
  }

  async function saveDraft() {
    if (!navigator.onLine) {
      toast.info("حفظ المسودة يتطلب اتصالًا. يمكنك إرسال فاتورة جديدة للمزامنة من زر الترحيل.");
      return;
    }
    if (cart.length === 0) {
      toast.error("أضف أصنافاً أولاً");
      return;
    }
    if (requiresCustomer && !selectedCustomer) {
      toast.error("اختر العميل وفق إعدادات البيع");
      return;
    }
    if (requiresWarehouse && !selectedWarehouse) {
      toast.error("اختر المستودع وفق إعدادات البيع");
      return;
    }
    setIsSaving(true);
    try {
      await persistDraft();
      if (isCurrentSaleOwner()) toast.success("حُفظ كمسودة");
    } catch (e: unknown) {
      if (isCurrentSaleOwner()) toast.error(errorMessage(e));
    } finally {
      setIsSaving(false);
    }
  }

  async function postOnly() {
    await postInvoice(false);
  }

  async function postAndPrint() {
    await postInvoice(directPrint.config.autoPrint);
  }

  function invoicePreviewData(number: string, documentStatus: string): InvoicePdfData {
    const showLocation = canField("shelf");
    const branding = extractDocumentBranding(settings, "فاتورة مبيعات");
    return {
      number,
      date: invoiceDate,
      documentTitle: documentStatus.includes("طلب") ? "طلب عميل / فاتورة" : "فاتورة مبيعات",
      documentStatus,
      customer: selectedCustomer?.name ?? "نقدي",
      businessName: branding.businessName,
      businessActivity: branding.businessActivity,
      address: branding.address,
      phone: branding.phone,
      logoUrl: branding.logoUrl,
      marketingSlogan: branding.marketingSlogan,
      currency,
      paymentMethod: paymentTerms === "cash" ? "نقدي" : paymentTerms === "credit" ? "آجل" : "شبكة",
      notes: notes || null,
      showLocation,
      items: effectiveCart.map((item) => ({
        name: item.product.name,
        unit: item.unitName,
        bonusQty: item.bonusQty,
        note: item.note,
        quantity: item.qty,
        unitPrice: item.price,
        total: item.price * item.qty - item.lineDiscountYER,
        location: showLocation
          ? invoiceLocation(
              item.product,
              item.warehouseId,
              warehouses,
              shelfStock,
              true,
              canField("quantity"),
            )
          : null,
      })),
      subtotal: displayTotals.subtotal,
      discount: displayTotals.discount,
      tax: displayTotals.tax,
      total: displayTotals.total,
    };
  }

  async function shareInvoice() {
    if (!cart.length || sharingFile) {
      if (!cart.length) toast.error("أضف أصنافاً أولاً");
      return;
    }
    if (!navigator.onLine) {
      toast.error("اتصل بالإنترنت لحفظ طلب العميل قبل مشاركته");
      return;
    }
    setSharingFile(true);
    try {
      const saved = await persistDraft();
      if (!isCurrentSaleOwner()) return;
      const result = await shareInvoicePdf(
        invoicePreviewData(saved.number || saved.id, "طلب عميل - غير مرحّل"),
      );
      if (result === "shared") toast.success("تمت مشاركة طلب العميل؛ بقيت المسودة قابلة للتعديل");
      else if (result === "downloaded") toast.info("تم تنزيل طلب العميل غير المرحّل");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذرت مشاركة طلب العميل");
    } finally {
      setSharingFile(false);
    }
  }

  async function printDraftOrder() {
    if (!cart.length || sharingFile) {
      if (!cart.length) toast.error("أضف أصنافاً أولاً");
      return;
    }
    if (!navigator.onLine) {
      toast.error("اتصل بالإنترنت لحفظ طلب العميل قبل طباعته");
      return;
    }
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      toast.error("تعذر فتح نافذة الطباعة؛ اسمح بالنوافذ المنبثقة لهذا الموقع");
      return;
    }
    setSharingFile(true);
    try {
      const saved = await persistDraft();
      if (!isCurrentSaleOwner()) {
        printWindow.close();
        return;
      }
      const pdf = await createInvoicePdf(
        invoicePreviewData(saved.number || saved.id, "طلب عميل - غير مرحّل"),
      );
      const url = URL.createObjectURL(pdf);
      printWindow.location.href = url;
      window.setTimeout(() => {
        if (!printWindow.closed) printWindow.print();
        URL.revokeObjectURL(url);
      }, 1200);
    } catch (error) {
      printWindow.close();
      toast.error(error instanceof Error ? error.message : "تعذرت طباعة طلب العميل");
    } finally {
      setSharingFile(false);
    }
  }

  async function sharePostedInvoice(kind: "pdf" | "image") {
    if (!lastPostedInvoice || sharingFile) return;
    setSharingFile(true);
    try {
      const showLocation = canField("shelf");
      const invoice: InvoicePdfData = {
        ...lastPostedInvoice.pdf,
        showLocation,
        items: lastPostedInvoice.pdf.items.map((item, index) => {
          return {
            ...item,
            location: showLocation
              ? (lastPostedInvoice.locations[index]?.[canField("quantity") ? "full" : "basic"] ??
                null)
              : null,
          };
        }),
      };
      const result = await (kind === "pdf" ? shareInvoicePdf(invoice) : shareInvoiceImage(invoice));
      if (result === "downloaded") toast.info("تم تنزيل الفاتورة؛ يمكنك إرفاقها في واتساب");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر تجهيز الفاتورة");
    } finally {
      setSharingFile(false);
    }
  }

  async function postInvoice(printAfterPosting: boolean) {
    if (unconfirmed.invoiceIds.length) {
      toast.error("تحقق من الفواتير التي لم تُؤكد قبل ترحيل بيع جديد");
      return;
    }
    if (postingRef.current || isSaving) return;
    if (!canAction("sales.post")) {
      toast.error("غير مصرح بالترحيل");
      return;
    }
    if ((splitMode || electronic) && !navigator.onLine) {
      toast.error("الدفع الإلكتروني أو المقسّم يحتاج اتصالًا بالإنترنت. بقيت السلة كما هي.");
      return;
    }
    if (cart.length === 0) {
      toast.error("السلة فارغة");
      return;
    }
    if (requiresCustomer && !selectedCustomer) {
      toast.error("اختر العميل وفق إعدادات البيع");
      return;
    }
    if (!selectedWarehouse) {
      toast.error("اختر مستودع");
      return;
    }
    if (splitMode && !splitBalanced) {
      toast.error(`أكمل المدفوعات؛ المتبقي ${splitRemaining.toFixed(2)}`);
      return;
    }
    if (!splitMode && collected && negotiation.status === "below_min") {
      toast.error("المبلغ المستلم أقل من أقل شريحة سعر");
      return;
    }
    if (
      !splitMode &&
      collected &&
      receivedAmountYer !== null &&
      (!Number.isFinite(receivedAmountYer) || receivedAmountYer + 0.0001 < displayTotals.total)
    ) {
      toast.error("المبلغ المستلم أقل من إجمالي الفاتورة");
      return;
    }
    if (!selectedCustomer && !collected) {
      toast.error("اختر عميلًا للبيع الآجل");
      return;
    }
    if (canField("quantity")) {
      const item = firstUnavailableSaleItem(cart, qty);
      if (item) {
        toast.error(
          `رصيد المستودع لا يكفي للصنف ${item.product.name}. راجع الكمية والوحدة قبل الترحيل.`,
        );
        return;
      }
    }
    if (!selectedCustomer) {
      const confirmed = await confirmAction({
        title: "تنبيه: لم يتم تحديد عميل",
        description: "لم يتم اختيار عميل لهذه الفاتورة. هل تريد الترحيل كعميل نقدي؟",
        confirmLabel: "تأكيد والترحيل كعميل نقدي",
        cancelLabel: "إلغاء وتحديد عميل",
        variant: "warning",
      });
      if (!confirmed) return;
    }
    postingRef.current = true;
    setIsPosting(true);
    try {
      if (!navigator.onLine) {
        const rate = Number(
          exchangeRates.find((row) => row.currency_code === currency)?.rate_to_yer,
        );
        await queueNewSale(draftInput(), rate, session?.user.id);
        if (!isCurrentSaleOwner()) return;
        setLastPostedInvoice(null);
        toast.info("حُفظ البيع على هذا الجهاز؛ سيُرحّل عند عودة الاتصال");
        resetForm();
        return;
      }
      const saved = await persistDraft();
      if (!isCurrentSaleOwner()) return;
      const invId = saved.id;
      const invNum = saved.number;

      const posted = await postSaleDocument(
        invId,
        splitMode
          ? splitSalePayments(splitPayments, walletOptions, saved.paidAmount, saved.rateToYer)
          : singleSalePayment(draftInput(), saved.paidAmount),
        session?.user.id,
      );
      if (!isCurrentSaleOwner()) return;
      if (posted === "queued") {
        setLastPostedInvoice(null);
        toast.info("لم يتأكد ترحيل الفاتورة؛ حُفظ طلب المزامنة");
      } else {
        toast.success(`تم الترحيل - فاتورة #${invNum}`);
        setLastPostedInvoice({
          locations: effectiveCart.map((item) => ({
            full: invoiceLocation(
              item.product,
              item.warehouseId,
              warehouses,
              shelfStock,
              canField("shelf"),
              canField("quantity"),
            ),
            basic: invoiceLocation(
              item.product,
              item.warehouseId,
              warehouses,
              [],
              canField("shelf"),
              false,
            ),
          })),
          pdf: (() => {
            const branding = extractDocumentBranding(settings, "فاتورة مبيعات");
            return {
              number: String(invNum),
              date: invoiceDate,
              documentTitle: "فاتورة مبيعات",
              customer: selectedCustomer?.name || "نقدي",
              businessName: branding.businessName,
              businessActivity: branding.businessActivity,
              address: branding.address,
              phone: branding.phone,
              logoUrl: branding.logoUrl,
              marketingSlogan: branding.marketingSlogan,
              currency,
              paymentMethod:
                paymentTerms === "cash" ? "نقدي" : paymentTerms === "credit" ? "آجل" : "شبكة",
              notes: notes || null,
              items: effectiveCart.map((item) => ({
                name: item.product.name,
                unit: item.unitName,
                bonusQty: item.bonusQty,
                note: item.note,
                quantity: item.qty,
                unitPrice: item.price,
                total: item.price * item.qty - item.lineDiscountYER,
              })),
              subtotal: displayTotals.subtotal,
              discount: displayTotals.discount,
              tax: displayTotals.tax,
              total: displayTotals.total,
            };
          })(),
        });
        if (printAfterPosting) printInvoice(invId, invNum);
        await reload();
      }
      resetForm();
    } catch (e: unknown) {
      if (e instanceof SalePostingOutcomeUnknownError) unconfirmed.mark(e.invoiceId);
      if (!isCurrentSaleOwner()) return;
      toast.error(errorMessage(e));
    } finally {
      postingRef.current = false;
      setIsPosting(false);
    }
  }

  function buildPayload(st: "draft" | "posted") {
    return {
      customer_id: selectedCustomer?.id ?? null,
      customer_name: selectedCustomer?.name ?? "نقدي",
      warehouse_id: selectedWarehouse,
      currency_code: currency,
      exchange_rate_to_yer: exchangeRate,
      subtotal_yer: totals.subtotal,
      discount_yer: totals.discount,
      tax_yer: totals.tax,
      total_yer: totals.total,
      paid_amount: splitMode ? splitTotal : collected ? totals.total : 0,
      payment_method: splitMode ? "mixed" : paymentTerms,
      affects_drawer: drawer,
      status: st,
      notes,
      reference_no: referenceNo,
      sales_rep_id: selectedRep || null,
      invoice_date: invoiceDate,
      due_date: dueDate || null,
    };
  }

  function escapePrint(value: string) {
    return value.replace(
      /[&<>"']/g,
      (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!,
    );
  }

  function printInvoice(_invId: string, num: string) {
    const branding = extractDocumentBranding(settings, "فاتورة مبيعات");
    const showShelf = canField("shelf") && directPrint.config.showLocation;
    const columns: Array<{ label: string; align?: "right" | "center" | "left" }> = [
      { label: "#", align: "center" },
      { label: "الصنف", align: "right" },
      { label: "المستودع", align: "right" },
      ...(showShelf ? [{ label: "الرف", align: "center" as const }] : []),
      { label: "الوحدة", align: "center" },
      { label: "الكمية", align: "center" },
      { label: "السعر", align: "left" },
      { label: "خصم%", align: "center" },
      { label: "خصم", align: "left" },
      { label: "الإجمالي", align: "left" },
    ];
    const rows = effectiveCart.map((item, idx) => [
      idx + 1,
      item.note ? `${item.product.name}\n${item.note}` : item.product.name,
      warehouses.find((w) => w.id === item.warehouseId)?.name ?? "—",
      ...(showShelf
        ? [
            shelfLocation(item.product, item.warehouseId, shelfStock, true, canField("quantity")) ??
              "—",
          ]
        : []),
      item.unitName,
      item.qty,
      item.price.toFixed(2),
      `${item.lineDiscountPct}%`,
      item.lineDiscountYER.toFixed(2),
      (item.price * item.qty - item.lineDiscountYER).toFixed(2),
    ]);
    const splitHtml =
      splitMode && splitRemaining >= 0
        ? `<div class="note-box"><strong>الدفع المتعدد:</strong> ${splitPayments
            .filter((p) => Number(p.amount) > 0)
            .map((p) => `${escapePrint(p.method)}: ${(Number(p.amount) || 0).toFixed(2)}`)
            .join(" | ")}</div>`
        : "";
    const html = buildStyledSalesDocumentHtml(
      {
        title: "فاتورة مبيعات",
        number: num,
        accent: "navy",
        branding,
        metaItems: [
          { label: "العميل", value: selectedCustomer?.name || "نقدي" },
          { label: "المندوب", value: reps.find((r) => r.id === selectedRep)?.name || "—" },
          {
            label: "المستودع",
            value: warehouses.find((w) => w.id === selectedWarehouse)?.name || "—",
          },
          { label: "تاريخ الفاتورة", value: invoiceDate },
          { label: "تاريخ الاستحقاق", value: dueDate || "—" },
          ...(referenceNo.trim() ? [{ label: "رقم المرجع", value: referenceNo.trim() }] : []),
          {
            label: "الشروط والعملة",
            value: `${paymentTerms === "cash" ? "نقدي" : paymentTerms === "credit" ? "آجل" : "شبكة"} · ${currency} (${exchangeRate})`,
          },
        ],
        columns,
        rows,
        totals: [
          { label: "المجموع", value: `${displayTotals.subtotal.toFixed(2)} ${currency}` },
          { label: "الخصم", value: `-${displayTotals.discount.toFixed(2)} ${currency}` },
          { label: `الضريبة (${taxRate}%)`, value: `${displayTotals.tax.toFixed(2)} ${currency}` },
          {
            label: "الإجمالي المستحق",
            value: `${displayTotals.total.toFixed(2)} ${currency}`,
            highlight: true,
          },
        ],
        extraSectionHtml: splitHtml,
        notes: notes || null,
        signatures: ["توقيع المحاسب / البائع", "توقيع المستلم / العميل"],
        thermalItems: effectiveCart.map((item) => ({
          name: item.product.name,
          quantity: item.qty,
          total: item.price * item.qty - item.lineDiscountYER,
          location: showShelf
            ? (shelfLocation(
                item.product,
                item.warehouseId,
                shelfStock,
                true,
                canField("quantity"),
              ) ?? "—")
            : null,
          note: item.note || null,
        })),
        customerName: selectedCustomer?.name || "نقدي",
        cashierName: session?.user.email?.split("@")[0] ?? null,
      },
      directPrint.config,
    );
    void executeDirectPrint({
      config: directPrint.config,
      html,
      escPos: {
        shopName: branding.businessName,
        title: "Sales Invoice",
        number: num,
        customer: selectedCustomer?.name || "Cash",
        lines: effectiveCart.map((item) => ({
          name: item.product.name,
          qty: item.qty,
          total: item.price * item.qty - item.lineDiscountYER,
        })),
        totalLabel: "Total",
        totalValue: `${displayTotals.total.toFixed(2)} ${currency}`,
        footer: directPrint.config.footerNote || branding.marketingSlogan || "Thank you",
      },
      onPopupBlocked: () =>
        toast.error("تعذر فتح نافذة الطباعة؛ السماح بالنوافذ المنبثقة لهذا الموقع"),
    });
  }

  function holdInvoice() {
    if (postingRef.current || isSaving) return;
    if (cart.length === 0) {
      toast.error("أضف أصنافاً أولاً");
      return;
    }
    const held: HeldInvoice = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      cart: cart.map((item) => ({ ...item })),
      customer: selectedCustomer,
      selectedRep,
      selectedWarehouse,
      invoiceDate,
      dueDate,
      paymentTerms,
      splitMode,
      splitPayments,
      currency,
      exchangeRate,
      notes,
      referenceNo,
      invoiceId,
      invoiceNumber,
      taxRate,
      received: receivedAmountYer,
    };
    if (!setHeldInvoices([held, ...heldInvoices])) return;
    resetForm();
    toast.success("تم تعليق الفاتورة");
  }

  function recallInvoice(held: HeldInvoice) {
    if (cart.length || postingRef.current || isSaving) {
      toast.error("علّق الفاتورة الحالية أو امسحها قبل الاسترجاع");
      return;
    }
    const catalog = new Map(inventoryProducts.map((p) => [p.id, p]));
    const customer = customers.find((row) => row.id === held.customer?.id) ?? null;
    if (
      (held.customer && !customer) ||
      !warehouses.some((warehouse) => warehouse.id === held.selectedWarehouse) ||
      held.cart.some(
        (line) =>
          !catalog.has(line.product.id) ||
          !warehouses.some((warehouse) => warehouse.id === line.warehouseId),
      )
    ) {
      toast.error("تعذّر استرجاع بيانات الفاتورة. بقيت الفاتورة معلقة.");
      return;
    }
    if (!setHeldInvoices(heldInvoices.filter((row) => row.id !== held.id))) return;
    setCart(held.cart.map((line) => ({ ...line, product: catalog.get(line.product.id)! })));
    setSelectedCustomer(customer);
    setReceivedAmountYer(held.received ?? null);
    setSelectedRep(held.selectedRep);
    setSelectedWarehouse(held.selectedWarehouse);
    setInvoiceDate(held.invoiceDate);
    setDueDate(held.dueDate);
    setPaymentTerms(held.paymentTerms);
    setSplitMode(held.splitMode);
    setSplitPayments(held.splitPayments);
    setCurrency(held.currency);
    setExchangeRate(held.exchangeRate);
    setNotes(held.notes);
    setReferenceNo(held.referenceNo);
    setInvoiceId(held.invoiceId);
    setInvoiceNumber(held.invoiceNumber);
    setTaxRate(held.taxRate);
    setStatus("draft");
    toast.success("تم استرجاع الفاتورة المعلقة");
  }

  function resetForm() {
    setCart([]);
    setSplitMode(false);
    setTaxRate(0);
    setSplitPayments([]);
    setReceivedAmountYer(null);
    setSelectedCustomer(undefined);
    setSelectedRep("");
    setInvoiceDate(todayISO(tz));
    setDueDate("");
    setPaymentTerms("cash");
    setCurrency("YER");
    setExchangeRate(1);
    setNotes("");
    setReferenceNo("");
    setInvoiceId(null);
    setInvoiceNumber("");
    setStatus("draft");
  }

  function duplicateInvoice() {
    if (!invoiceId) {
      toast.error("لا توجد فاتورة للنسخ");
      return;
    }
    // Keep cart, customer, etc. but reset invoiceId/number to create new
    setInvoiceId(null);
    setInvoiceNumber("");
    setStatus("draft");
    toast.success("جاهز لحفظ نسخة جديدة");
  }

  return (
    <AppShell title="فاتورة مبيعات مفصّلة">
      <UnconfirmedSalesNotice {...unconfirmed} />
      <div className="space-y-3" dir="rtl">
        {heldInvoices.length > 0 && (
          <div className="rounded-lg border bg-warning-soft p-3">
            <div className="mb-2 text-sm font-bold">الفواتير المعلقة ({heldInvoices.length})</div>
            <div className="grid gap-1 sm:grid-cols-2">
              {heldInvoices.map((held) => (
                <Button
                  key={held.id}
                  variant="outline"
                  size="sm"
                  className="justify-start"
                  onClick={() => recallInvoice(held)}
                >
                  {held.invoiceNumber ? `#${held.invoiceNumber}` : "مسودة"} ·{" "}
                  {held.customer
                    ? (customers.find((row) => row.id === held.customer?.id)?.name ??
                      "عميل غير متاح")
                    : "نقدي"}{" "}
                  · {held.cart.length} صنف
                </Button>
              ))}
            </div>
          </div>
        )}
        <SalesDocumentHeader
          mode="invoice"
          status={
            <span className="text-xs font-medium text-warning-foreground">
              {invoiceNumber ? `مسودة #${invoiceNumber}` : "مسودة جديدة"}
            </span>
          }
          actions={
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="whitespace-nowrap">
                  التاريخ:{" "}
                  <b className="font-semibold text-foreground tabular-nums">{invoiceDate}</b>
                </span>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap">
                  البنود:{" "}
                  <b className="font-semibold text-foreground tabular-nums">{cart.length}</b>
                </span>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap">
                  الكميات:{" "}
                  <b className="font-semibold text-foreground tabular-nums">{totalUnitsQty}</b>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <div
                  className="inline-flex items-center gap-1"
                  role="group"
                  aria-label="إجراءات المسودة"
                >
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 whitespace-nowrap rounded-md px-2.5 text-xs font-semibold"
                    onClick={saveDraft}
                    disabled={isSaving || !cart.length}
                  >
                    <Save className="size-3.5" />
                    {isSaving ? "جارٍ الحفظ…" : "حفظ مسودة"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 whitespace-nowrap rounded-md px-2.5 text-xs font-medium"
                    onClick={holdInvoice}
                    disabled={!cart.length}
                  >
                    تعليق
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    className="size-7 rounded-md"
                    title="نسخ الفاتورة"
                    aria-label="نسخ الفاتورة"
                    onClick={duplicateInvoice}
                    disabled={!invoiceId}
                  >
                    <Copy className="size-3.5" />
                  </Button>
                </div>

                <span className="hidden h-4 w-px bg-border sm:inline-block" aria-hidden="true" />

                <div
                  className="inline-flex items-center gap-1"
                  role="group"
                  aria-label="مشاركة وطباعة الطلب"
                >
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 whitespace-nowrap rounded-md px-2.5 text-xs font-medium"
                    onClick={shareInvoice}
                    disabled={sharingFile || isSaving || isPosting || !cart.length}
                  >
                    <Mail className="size-3.5" />
                    مشاركة طلب العميل
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 whitespace-nowrap rounded-md px-2.5 text-xs font-medium"
                    onClick={printDraftOrder}
                    disabled={sharingFile || isSaving || isPosting || !cart.length}
                  >
                    <Printer className="size-3.5" />
                    طباعة طلب قبل الترحيل
                  </Button>
                </div>

                <span className="hidden h-4 w-px bg-border sm:inline-block" aria-hidden="true" />

                <div
                  className="inline-flex items-center gap-1"
                  role="group"
                  aria-label="تصدير وطباعة الفاتورة"
                >
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 whitespace-nowrap rounded-md px-2.5 text-xs font-medium"
                    onClick={() => sharePostedInvoice("pdf")}
                    disabled={!lastPostedInvoice || sharingFile}
                  >
                    آخر فاتورة PDF
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 whitespace-nowrap rounded-md px-2.5 text-xs font-medium"
                    onClick={() => sharePostedInvoice("image")}
                    disabled={!lastPostedInvoice || sharingFile}
                  >
                    آخر فاتورة صورة
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    className="size-7 rounded-md"
                    title="طباعة الفاتورة"
                    aria-label="طباعة الفاتورة"
                    onClick={() => {
                      if (invoiceId) printInvoice(invoiceId, invoiceNumber);
                    }}
                    disabled={!invoiceId}
                  >
                    <Printer className="size-3.5" />
                  </Button>
                </div>

                <DirectPrintBar
                  screen="invoice"
                  userId={session?.user.id}
                  branding={extractDocumentBranding(settings, "فاتورة مبيعات")}
                />
              </div>
            </>
          }
        />

        <main className="min-w-0 space-y-2.5">
          {/* Section 1: All Invoice Metadata & Parties (always visible on screen) */}
          <section
            className="overflow-hidden rounded-lg border border-border bg-card"
            aria-label="بيانات الفاتورة"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted/25 px-3 py-1">
              <h2 className="text-xs font-semibold text-foreground">بيانات الفاتورة والأطراف</h2>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                {missingOffline && (
                  <span className="text-warning-foreground">
                    افتح شاشة المبيعات مع اتصال لحفظ قائمة العملاء.
                  </span>
                )}
                {!splitMode && paymentTerms !== "cash" && paymentTerms !== "credit" && (
                  <span role="status" className="text-info">
                    دفعة إلكترونية خارج درج النقد.
                  </span>
                )}
                {selectedCustomer && (
                  <span className="tabular-nums">
                    {offline ? "آخر رصيد محفوظ" : "رصيد العميل"}:{" "}
                    <b className="font-semibold text-foreground">
                      {selectedCustomer.balance_yer
                        ? formatMoney(selectedCustomer.balance_yer)
                        : "0.00"}
                    </b>
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-x-2.5 gap-y-2 p-2.5 sm:grid-cols-3 lg:grid-cols-6">
              {/* Customer + New Customer */}
              <div className="col-span-2 min-w-0 space-y-1">
                <Label
                  htmlFor="invoice-field-1"
                  className="text-[11px] font-medium text-muted-foreground"
                >
                  العميل
                </Label>
                <div className="flex min-w-0 items-center gap-1.5">
                  <Select
                    value={selectedCustomer?.id || "cash-customer"}
                    onValueChange={(v) =>
                      setSelectedCustomer(customers.find((c) => c.id === v) || null)
                    }
                  >
                    <SelectTrigger
                      id="invoice-field-1"
                      className={cn(
                        "h-8 min-w-0 flex-1 gap-1.5 rounded-md text-xs font-semibold",
                        selectedCustomer
                          ? "border-primary/45 bg-primary/5 text-foreground"
                          : "border-border bg-background text-foreground",
                      )}
                    >
                      <User className="size-3.5 shrink-0 text-primary" />
                      <SelectValue placeholder="عميل نقدي" />
                    </SelectTrigger>
                    <SelectContent side="bottom">
                      <SelectItem value="cash-customer">عميل نقدي</SelectItem>
                      {customers.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name} — {offline ? "آخر رصيد محفوظ" : "الرصيد"}:{" "}
                          {c.balance_yer ? formatMoney(c.balance_yer) : "0"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {canAction("customers.manage") && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 shrink-0 gap-1 whitespace-nowrap rounded-md px-2.5 text-xs font-semibold"
                      onClick={() => setShowNewCustomer(true)}
                    >
                      <UserPlus className="size-3.5" />
                      عميل جديد
                    </Button>
                  )}
                </div>
              </div>

              {/* Payment terms + Split toggle */}
              <div className="min-w-0 space-y-1">
                <Label
                  htmlFor="invoice-field-6"
                  className="text-[11px] font-medium text-muted-foreground"
                >
                  شروط الدفع
                </Label>
                <div className="flex min-w-0 items-center gap-1">
                  <Select value={paymentTerms} onValueChange={setPaymentTerms}>
                    <SelectTrigger
                      id="invoice-field-6"
                      className={cn(
                        "h-8 min-w-0 flex-1 gap-1 rounded-md px-2 text-xs font-semibold",
                        paymentTerms === "credit"
                          ? "border-warning/50 bg-warning-soft text-warning-foreground"
                          : paymentTerms === "cash"
                            ? "border-success/45 bg-success-soft text-success"
                            : "border-info/45 bg-info-soft text-info",
                      )}
                    >
                      <CreditCard className="size-3.5 shrink-0" />
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent side="bottom">
                      <SelectItem value="cash">نقدي</SelectItem>
                      <SelectItem value="credit">آجل</SelectItem>
                      <SelectItem value="card">بطاقة</SelectItem>
                      <SelectItem value="wallet">محفظة</SelectItem>
                      {walletOptions.map((w) => (
                        <SelectItem key={w.id} value={w.name}>
                          {w.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant={splitMode ? "default" : "outline"}
                    size="sm"
                    className="h-8 shrink-0 whitespace-nowrap rounded-md px-2 text-[11px] font-semibold"
                    onClick={() => {
                      setSplitMode((v) => !v);
                      if (splitPayments.length === 0) {
                        setSplitPayments([
                          { id: crypto.randomUUID(), method: "cash", amount: 0 },
                          { id: crypto.randomUUID(), method: "card", amount: 0 },
                        ]);
                      }
                    }}
                  >
                    الدفع المتعدد
                  </Button>
                </div>
              </div>

              {/* Warehouse */}
              <div className="min-w-0 space-y-1">
                <Label
                  htmlFor="invoice-field-3"
                  className="text-[11px] font-medium text-muted-foreground"
                >
                  المستودع
                </Label>
                <Select value={selectedWarehouse} onValueChange={setSelectedWarehouse}>
                  <SelectTrigger
                    id="invoice-field-3"
                    className="h-8 w-full min-w-0 gap-1 rounded-md border-border bg-background px-2 text-xs font-medium"
                  >
                    <Package className="size-3.5 shrink-0 text-muted-foreground" />
                    <SelectValue placeholder={autoWarehouse ? "تلقائي" : "المستودع"} />
                  </SelectTrigger>
                  <SelectContent side="bottom">
                    {warehouses.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Sales Rep */}
              <div className="min-w-0 space-y-1">
                <Label
                  htmlFor="invoice-field-2"
                  className="text-[11px] font-medium text-muted-foreground"
                >
                  المندوب
                </Label>
                <Select
                  value={selectedRep || "no-representative"}
                  onValueChange={(value) =>
                    setSelectedRep(value === "no-representative" ? "" : value)
                  }
                >
                  <SelectTrigger
                    id="invoice-field-2"
                    className={cn(
                      "h-8 w-full min-w-0 gap-1 rounded-md px-2 text-xs font-medium",
                      selectedRep
                        ? "border-primary/40 bg-primary/5 text-foreground"
                        : "border-border bg-background text-muted-foreground",
                    )}
                  >
                    <Truck className="size-3.5 shrink-0" />
                    <SelectValue placeholder="بدون مندوب" />
                  </SelectTrigger>
                  <SelectContent side="bottom">
                    <SelectItem value="no-representative">بدون مندوب</SelectItem>
                    {reps.map((r) => (
                      <SelectItem key={r.id} value={r.id}>
                        {r.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Currency */}
              <div className="min-w-0 space-y-1">
                <Label
                  htmlFor="invoice-field-7"
                  className="text-[11px] font-medium text-muted-foreground"
                >
                  العملة
                </Label>
                <Select value={currency} onValueChange={setCurrency}>
                  <SelectTrigger
                    id="invoice-field-7"
                    className="h-8 w-full min-w-0 gap-1 rounded-md border-border bg-background px-2 text-xs font-semibold"
                  >
                    <DollarSign className="size-3.5 shrink-0 text-muted-foreground" />
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent side="bottom">
                    <SelectItem value="YER">YER · يمني</SelectItem>
                    <SelectItem value="USD">USD · دولار</SelectItem>
                    <SelectItem value="SAR">SAR · سعودي</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Row 2: Dates, Exchange Rate, Reference, Notes (all visible!) */}
              <div className="min-w-0 space-y-1">
                <Label
                  htmlFor="invoice-field-4"
                  className="text-[11px] font-medium text-muted-foreground"
                >
                  تاريخ الفاتورة
                </Label>
                <Input
                  id="invoice-field-4"
                  type="date"
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  className="h-8 w-full min-w-0 rounded-md bg-background px-2 text-xs tabular-nums"
                />
              </div>

              <div className="min-w-0 space-y-1">
                <Label
                  htmlFor="invoice-field-5"
                  className="text-[11px] font-medium text-muted-foreground"
                >
                  تاريخ الاستحقاق
                </Label>
                <Input
                  id="invoice-field-5"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="h-8 w-full min-w-0 rounded-md bg-background px-2 text-xs tabular-nums"
                />
              </div>

              <div className="min-w-0 space-y-1">
                <Label
                  htmlFor="invoice-field-8"
                  className="text-[11px] font-medium text-muted-foreground"
                >
                  سعر الصرف
                </Label>
                <Input
                  id="invoice-field-8"
                  type="number"
                  step="0.0001"
                  value={exchangeRate}
                  onChange={(e) => setExchangeRate(Number(e.target.value) || 1)}
                  className="h-8 w-full min-w-0 rounded-md bg-background px-2 text-xs tabular-nums"
                />
              </div>

              <div className="min-w-0 space-y-1">
                <Label
                  htmlFor="invoice-field-9"
                  className="text-[11px] font-medium text-muted-foreground"
                >
                  رقم المرجع
                </Label>
                <Input
                  id="invoice-field-9"
                  value={referenceNo}
                  onChange={(e) => setReferenceNo(e.target.value)}
                  placeholder="مرجع / PO..."
                  className="h-8 w-full min-w-0 rounded-md bg-background px-2 text-xs"
                />
              </div>

              <div className="col-span-2 min-w-0 space-y-1">
                <Label
                  htmlFor="invoice-field-10"
                  className="text-[11px] font-medium text-muted-foreground"
                >
                  ملاحظات
                </Label>
                <Input
                  id="invoice-field-10"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="h-8 w-full min-w-0 rounded-md bg-background px-2 text-xs"
                  placeholder="ملاحظات داخلية أو تعليمات التسليم..."
                />
              </div>
            </div>

            {/* Split payment panel when active */}
            {splitMode && (
              <div className="space-y-2 border-t border-border bg-muted/20 p-2.5">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {splitPayments.map((p) => (
                    <div key={p.id} className="grid grid-cols-[1fr_1fr_auto] items-center gap-1.5">
                      <Select
                        value={p.method}
                        onValueChange={(value) =>
                          setSplitPayments((rows) =>
                            rows.map((r) => (r.id === p.id ? { ...r, method: value } : r)),
                          )
                        }
                      >
                        <SelectTrigger className="h-8 bg-card text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {[
                            { id: "cash", name: "نقدي" },
                            { id: "card", name: "بطاقة" },
                            { id: "wallet", name: "محفظة" },
                            ...walletOptions.map((w) => ({ id: w.name, name: w.name })),
                          ].map((m) => (
                            <SelectItem key={m.id} value={m.id}>
                              {m.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Input
                        type="number"
                        min="0"
                        step="0.1"
                        value={p.amount}
                        onChange={(e) =>
                          setSplitPayments((rows) =>
                            rows.map((r) =>
                              r.id === p.id ? { ...r, amount: Number(e.target.value) || 0 } : r,
                            ),
                          )
                        }
                        className="h-8 bg-card text-xs tabular-nums"
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 px-2 text-xs text-destructive"
                        onClick={() =>
                          setSplitPayments((rows) => rows.filter((r) => r.id !== p.id))
                        }
                        disabled={splitPayments.length <= 1}
                      >
                        حذف
                      </Button>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 bg-card text-xs"
                    onClick={() =>
                      setSplitPayments((rows) => [
                        ...rows,
                        { id: crypto.randomUUID(), method: "cash", amount: 0 },
                      ])
                    }
                  >
                    <Plus className="size-3.5" />
                    إضافة طريقة دفع
                  </Button>
                  <div
                    className={cn(
                      "text-xs font-medium tabular-nums",
                      splitBalanced ? "text-success" : "text-destructive",
                    )}
                  >
                    المدفوع {splitTotal.toFixed(2)} · الإجمالي {displayTotals.total.toFixed(2)} ·{" "}
                    {splitRemaining < 0 ? "الزيادة كدخل إضافي" : "المتبقي"}{" "}
                    {Math.abs(splitRemaining).toFixed(2)}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Section 2: Full-Width Invoice Lines Grid (all 11 columns visible on desktop) */}
          <section
            className="min-w-0 overflow-hidden rounded-lg border border-border bg-card"
            aria-label="بنود الفاتورة"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted/25 px-3 py-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <Package className="size-4 text-primary" />
                  أصناف الفاتورة
                </h2>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {cart.length} {cart.length === 1 ? "صنف" : "أصناف"}
                </span>
                <span className="text-xs text-muted-foreground" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  إجمالي الكمية: <b className="font-semibold text-foreground">{totalUnitsQty}</b>
                </span>
                {cart.length > 0 && (
                  <>
                    <span className="text-xs text-muted-foreground" aria-hidden="true">
                      ·
                    </span>
                    <span dir="ltr" className="text-xs font-bold text-primary tabular-nums">
                      {formatMoney(displayTotals.total)} {currency}
                    </span>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => switchPriceTier("next")}
                  className="h-7 gap-1.5 whitespace-nowrap rounded-md border-primary/35 bg-primary/5 px-2.5 text-xs font-semibold text-primary hover:bg-primary/15"
                  title="تبديل شريحة السعر (F6 / Shift+F6)"
                  aria-label={`تبديل شريحة السعر - الحالية ${getPriceTierLabel(activeTier)}`}
                >
                  <Tag className="size-3.5" />
                  <span>الشريحة: {getPriceTierLabel(activeTier)}</span>
                  <kbd className="rounded border border-primary/25 bg-background px-1 font-mono text-[10px]">
                    F6
                  </kbd>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={cart.length === 0}
                  onClick={() =>
                    cycleLineUnitAt(selectedLineIndex >= 0 ? selectedLineIndex : 0, "next")
                  }
                  className={cn(
                    "h-7 gap-1.5 whitespace-nowrap rounded-md px-2.5 text-xs font-semibold",
                    awaitingUnitDigit
                      ? "border-warning bg-warning-soft text-warning-foreground"
                      : "border-border bg-card text-foreground hover:border-primary/40",
                  )}
                  title="تغيير وحدة الصنف: اضغط F7 ثم رقم الصنف (1–9)، أو حدّد الصنف ثم F7"
                >
                  <span>{awaitingUnitDigit ? "اضغط رقم الصنف (1–9)" : "تحويل الوحدة"}</span>
                  <kbd className="rounded border border-border bg-background px-1 font-mono text-[10px]">
                    F7
                  </kbd>
                </Button>
                <span className="hidden text-[11px] text-muted-foreground sm:inline">
                  المبالغ بالريال اليمني
                </span>
              </div>
            </div>

            {/* Single-row compact barcode/search + batch add bar */}
            <div className="flex flex-wrap items-center gap-2 border-b border-border bg-primary/5 px-2.5 py-2 lg:flex-nowrap">
              <div className="min-w-[240px] flex-1">
                <UnifiedSearchInput
                  id="invoice-barcode"
                  inputRef={barcodeRef}
                  ariaLabel="البحث عن صنف أو مسح الباركود"
                  value={searchQuery}
                  onChange={setSearchQuery}
                  products={products}
                  onScanDetected={scanProduct}
                  onSelectProduct={(product) => addToCart(product)}
                  onEnterOrSelect={(product, code) => {
                    if (product) {
                      addToCart(product);
                    } else if (code) {
                      const resolution = resolveUnifiedProductQuery(products, code);
                      if (resolution.kind === "multiple") {
                        toast.error("اختر صنفاً من النتائج");
                      } else {
                        scanProduct(code);
                      }
                    }
                  }}
                  placeholder="ابحث باسم الصنف أو الكود أو امسح الباركود…"
                />
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:flex-nowrap">
                <Label
                  htmlFor="invoice-category"
                  className="sr-only sm:not-sr-only sm:shrink-0 sm:text-xs sm:font-medium sm:text-muted-foreground"
                >
                  فئة الأصناف
                </Label>
                <Select value={selectedCategoryId} onValueChange={setSelectedCategoryId}>
                  <SelectTrigger id="invoice-category" className="h-8 w-36 bg-card text-xs xl:w-44">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">كل الفئات</SelectItem>
                    {categories.map((category) => (
                      <SelectItem key={category.id} value={category.id}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 shrink-0 whitespace-nowrap rounded-md px-2.5 text-xs font-semibold"
                  disabled={selectedCategoryId === "all"}
                  onClick={() =>
                    addProductBatch(
                      products.filter((product) => product.category_id === selectedCategoryId),
                    )
                  }
                >
                  <Plus className="size-3.5" />
                  إضافة الفئة
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 shrink-0 whitespace-nowrap rounded-md px-2.5 text-xs font-semibold"
                  onClick={() => addProductBatch(products)}
                >
                  <Package className="size-3.5" />
                  إضافة الكل
                </Button>
              </div>
            </div>

            {/* Table wrapper strips nested Table border and caps height so totals dock stays visible */}
            <div className="[&>div]:max-h-[42vh] [&>div]:min-h-[168px] [&>div]:rounded-none [&>div]:border-0">
              <Table className="w-full min-w-[54rem] text-xs lg:min-w-0 lg:table-fixed">
                <TableHeader className="sticky top-0 z-10 bg-muted/95 shadow-2xs backdrop-blur">
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="h-9 w-8 px-1 text-center text-[11px] font-semibold">
                      #
                    </TableHead>
                    <TableHead className="h-9 px-2 text-[11px] font-semibold">الصنف</TableHead>
                    {canField("shelf") && (
                      <TableHead className="h-9 w-[68px] px-1.5 text-[11px] font-semibold">
                        الرف
                      </TableHead>
                    )}
                    <TableHead className="h-9 w-[112px] px-1.5 text-[11px] font-semibold">
                      المستودع
                    </TableHead>
                    <TableHead className="h-9 w-[112px] px-1.5 text-[11px] font-semibold">
                      الوحدة
                    </TableHead>
                    <TableHead className="h-9 w-[64px] px-1 text-center text-[11px] font-semibold">
                      الكمية
                    </TableHead>
                    <TableHead className="h-9 w-[156px] px-1.5 text-[11px] font-semibold">
                      الشريحة والسعر
                    </TableHead>
                    <TableHead className="h-9 w-[56px] px-1 text-center text-[11px] font-semibold">
                      خصم %
                    </TableHead>
                    <TableHead className="h-9 w-[68px] px-1.5 text-end text-[11px] font-semibold">
                      الخصم
                    </TableHead>
                    <TableHead className="h-9 w-[82px] px-2 text-end text-[11px] font-semibold">
                      الصافي
                    </TableHead>
                    <TableHead className="h-9 w-8 px-1"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {cart.length === 0 ? (
                    <TableRow className="hover:bg-transparent">
                      <TableCell
                        colSpan={canField("shelf") ? 11 : 10}
                        className="py-10 text-center"
                      >
                        <div className="space-y-1">
                          <p className="text-sm font-medium text-muted-foreground">
                            لا توجد أصناف في الفاتورة
                          </p>
                          <p className="text-xs text-muted-foreground/80">
                            امسح الباركود أو ابحث عن الصنف أعلاه لإضافته فوراً إلى الجدول
                          </p>
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : (
                    cart.map((item, idx) => {
                      const effectiveItem = effectiveCart[idx] ?? item;
                      const isSelected = item.id === selectedLineId;
                      const shelfText = canField("shelf")
                        ? shelfLocation(
                            item.product,
                            item.warehouseId,
                            shelfStock,
                            true,
                            canField("quantity"),
                          )
                        : null;
                      const factor = warehouseUnitFactor(item.product, item.unitName);
                      return (
                        <TableRow
                          key={item.id}
                          onClick={() => setSelectedLineId(item.id)}
                          aria-selected={isSelected}
                          className={cn(
                            "cursor-pointer align-middle transition-colors even:bg-muted/20 hover:bg-primary/5",
                            isSelected && "bg-primary/8 ring-1 ring-inset ring-primary/40",
                          )}
                        >
                          <TableCell className="px-1 py-1.5 text-center font-medium text-muted-foreground tabular-nums">
                            <span
                              className={cn(
                                "inline-flex size-6 items-center justify-center rounded text-[11px] font-bold",
                                isSelected
                                  ? "bg-primary text-primary-foreground"
                                  : awaitingUnitDigit && idx < 9
                                    ? "bg-warning-soft text-warning-foreground ring-1 ring-warning"
                                    : "text-muted-foreground",
                              )}
                            >
                              {idx + 1}
                            </span>
                          </TableCell>
                          <TableCell className="min-w-0 px-2 py-1.5">
                            <div
                              className="truncate font-semibold leading-snug text-foreground"
                              title={item.product.name}
                            >
                              {item.product.name}
                            </div>
                            <div className="truncate text-[10px] text-muted-foreground tabular-nums">
                              {item.product.code}
                              {item.note ? ` · ${item.note}` : ""}
                            </div>
                          </TableCell>
                          {canField("shelf") && (
                            <TableCell
                              className="truncate px-1.5 py-1.5 text-[11px] text-muted-foreground"
                              title={shelfText ?? undefined}
                            >
                              {shelfText ?? "—"}
                            </TableCell>
                          )}
                          <TableCell className="px-1.5 py-1.5">
                            <SaleLineWarehouse
                              compact
                              productName={item.product.name}
                              productId={item.product.id}
                              warehouseId={item.warehouseId}
                              warehouses={warehouses}
                              qty={qty}
                              canSeeQuantity={canField("quantity")}
                              onChange={(warehouseId) => updateLine(item.id, { warehouseId })}
                            />
                          </TableCell>
                          <TableCell className="px-1.5 py-1.5">
                            <SaleLineUnitPicker
                              compact
                              product={item.product}
                              unitName={item.unitName}
                              extraUnits={units}
                              onSelectUnit={(v) => applyLineUnit(item.id, v)}
                              onCycleUnit={() => cycleLineUnitAt(idx, "next")}
                            />
                          </TableCell>
                          <TableCell className="px-1 py-1.5">
                            <Input
                              type="number"
                              min="1"
                              step="1"
                              aria-label={`الكمية ${item.product.name}`}
                              value={item.qty}
                              onChange={(e) => {
                                const n = Number(e.target.value) || 1;
                                updateLine(item.id, { qty: n });
                              }}
                              className="h-7 w-full min-w-0 bg-background px-1 text-center text-xs font-bold tabular-nums"
                            />
                          </TableCell>
                          <TableCell className="px-1.5 py-1.5">
                            <div className="space-y-0.5">
                              <div className="flex min-w-0 items-center gap-1">
                                <Select
                                  value={effectiveItem.tier}
                                  onValueChange={(v) => {
                                    const newTier = v as PriceKey;
                                    const resolved = resolveProductTierPrice(
                                      item.product,
                                      newTier,
                                      item.unitName,
                                    );
                                    updateLine(item.id, {
                                      tier: resolved.tier,
                                      price: resolved.unitPrice,
                                    });
                                  }}
                                >
                                  <SelectTrigger
                                    aria-label={`شريحة سعر الصنف ${item.product.name}`}
                                    className="h-7 w-[68px] shrink-0 bg-background px-1.5 text-[10px]"
                                  >
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {PRICE_TIERS.map((t) => (
                                      <SelectItem key={t.key} value={t.key}>
                                        {t.label}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                                <Input
                                  type="number"
                                  step="0.01"
                                  aria-label={`سعر الوحدة ${item.product.name}`}
                                  value={effectiveItem.price}
                                  min={getMinimumSalePrice(item.product, item.unitName)}
                                  onChange={(e) => {
                                    const n = Number(e.target.value) || 0;
                                    updateLine(item.id, { price: n });
                                  }}
                                  className="h-7 min-w-0 flex-1 bg-background px-1 text-center text-xs font-bold tabular-nums"
                                  readOnly={!canAction("sales.override_price")}
                                />
                              </div>
                              {factor > 1 && (
                                <p className="truncate text-[10px] leading-tight text-muted-foreground tabular-nums">
                                  {item.product.unit}: {(effectiveItem.price / factor).toFixed(2)}
                                </p>
                              )}
                              <PriceTierHint
                                product={item.product}
                                currentPrice={effectiveItem.price}
                                activeTier={effectiveItem.tier}
                                factor={factor}
                                adjustedByAmount={negotiation.status === "adjusted"}
                              />
                            </div>
                          </TableCell>
                          <TableCell className="px-1 py-1.5">
                            <Input
                              type="number"
                              min="0"
                              max="100"
                              step="0.1"
                              aria-label={`نسبة الخصم ${item.product.name}`}
                              value={item.lineDiscountPct}
                              onChange={(e) => {
                                const n = Number(e.target.value) || 0;
                                updateLine(item.id, { lineDiscountPct: n });
                              }}
                              className="h-7 w-full min-w-0 bg-background px-1 text-center text-xs font-bold tabular-nums"
                            />
                          </TableCell>
                          <TableCell
                            dir="ltr"
                            className="px-1.5 py-1.5 text-end text-xs font-medium text-muted-foreground tabular-nums"
                          >
                            {effectiveItem.lineDiscountYER.toFixed(2)}
                          </TableCell>
                          <TableCell
                            dir="ltr"
                            className="px-2 py-1.5 text-end text-xs font-bold text-primary tabular-nums"
                          >
                            {(
                              effectiveItem.price * item.qty -
                              effectiveItem.lineDiscountYER
                            ).toFixed(2)}
                          </TableCell>
                          <TableCell className="px-1 py-1.5 text-center">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={(e) => {
                                e.stopPropagation();
                                removeLine(item.id);
                              }}
                              className="size-7 text-muted-foreground hover:bg-danger-soft hover:text-destructive"
                              aria-label={`حذف ${item.product.name}`}
                              title="حذف الصنف"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
                <TableFooter>
                  <TableRow className="bg-muted/35 hover:bg-muted/35">
                    <TableCell
                      colSpan={canField("shelf") ? 5 : 4}
                      className="px-2 py-2 text-start text-xs font-semibold text-foreground"
                    >
                      إجمالي الأصناف قبل الضريبة
                      <span className="ms-2 font-normal text-muted-foreground tabular-nums">
                        (المجموع: {displayTotals.subtotal.toFixed(2)})
                      </span>
                    </TableCell>
                    <TableCell className="px-1 py-2 text-center text-xs font-bold text-foreground tabular-nums">
                      {totalUnitsQty}
                    </TableCell>
                    <TableCell
                      colSpan={2}
                      className="px-1.5 py-2 text-end text-[11px] text-muted-foreground tabular-nums"
                    >
                      {effectiveDiscountPct > 0
                        ? `متوسط الخصم ${effectiveDiscountPct.toFixed(1)}%`
                        : ""}
                    </TableCell>
                    <TableCell
                      dir="ltr"
                      className="px-1.5 py-2 text-end text-xs font-semibold text-success tabular-nums"
                    >
                      {displayTotals.discount > 0
                        ? `-${displayTotals.discount.toFixed(2)}`
                        : "0.00"}
                    </TableCell>
                    <TableCell
                      dir="ltr"
                      className="px-2 py-2 text-end text-sm font-bold text-primary tabular-nums"
                    >
                      {displayTotals.taxable.toFixed(2)}
                    </TableCell>
                    <TableCell className="px-1 py-2"></TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
            </div>
          </section>

          {/* Section 3: Full-Width 3-Zone Dock — Tax, Payment & Totals/Actions */}
          <section
            aria-label="الملخص والضريبة والسداد"
            className="grid grid-cols-1 divide-y divide-border overflow-hidden rounded-lg border border-border bg-card lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.15fr)_minmax(0,1.15fr)] lg:divide-x lg:divide-x-reverse lg:divide-y-0"
          >
            {/* Zone A: Tax & Quick Stats */}
            <div className="flex flex-col justify-between gap-3 p-3.5" aria-label="ضريبة الفاتورة">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between border-b border-border/70 pb-1.5">
                  <h2 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <AlertTriangle className="size-3.5 text-warning" />
                    الضريبة وتفاصيل الاحتساب
                  </h2>
                  <span className="text-[11px] text-muted-foreground tabular-nums">{currency}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <Label
                    htmlFor="invoice-tax-rate"
                    className="text-xs font-medium text-muted-foreground"
                  >
                    نسبة الضريبة (%)
                  </Label>
                  <Input
                    id="invoice-tax-rate"
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    value={taxRate}
                    onChange={(e) => setTaxRate(Number(e.target.value) || 0)}
                    className="h-8 w-24 bg-background text-center text-xs font-bold tabular-nums"
                  />
                </div>
                <dl className="divide-y divide-border/50 text-xs">
                  <div className="flex items-center justify-between py-1">
                    <dt className="text-muted-foreground">الصافي الخاضع للضريبة</dt>
                    <dd dir="ltr" className="font-semibold text-foreground tabular-nums">
                      {formatMoney(displayTotals.taxable)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-1">
                    <dt className="text-muted-foreground">الضريبة المحسوبة</dt>
                    <dd dir="ltr" className="font-semibold text-foreground tabular-nums">
                      {formatMoney(displayTotals.tax)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-1">
                    <dt className="text-muted-foreground">إجمالي الكميات</dt>
                    <dd className="font-semibold text-foreground tabular-nums">{totalUnitsQty}</dd>
                  </div>
                </dl>
              </div>
              <p className="border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
                اختصارات:{" "}
                <kbd className="rounded border border-border bg-muted/50 px-1 font-mono text-[10px]">
                  F6
                </kbd>{" "}
                الشريحة ·{" "}
                <kbd className="rounded border border-border bg-muted/50 px-1 font-mono text-[10px]">
                  F7
                </kbd>{" "}
                الوحدة ·{" "}
                <kbd className="rounded border border-border bg-muted/50 px-1 font-mono text-[10px]">
                  F9
                </kbd>{" "}
                ترحيل سريع
              </p>
            </div>

            {/* Zone B: Payment Details & Received Amount */}
            <div className="space-y-2.5 p-3.5" aria-label="تفاصيل السداد">
              <div className="flex items-center justify-between border-b border-border/70 pb-1.5">
                <h2 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Wallet className="size-3.5 text-success" />
                  تفاصيل السداد والتحصيل
                </h2>
                <span className="text-xs font-semibold text-foreground">
                  {splitMode
                    ? "متعدد"
                    : paymentTerms === "cash"
                      ? "نقدي"
                      : paymentTerms === "credit"
                        ? "آجل"
                        : paymentTerms === "card"
                          ? "بطاقة"
                          : "محفظة"}
                </span>
              </div>

              <dl className="divide-y divide-border/50 text-xs">
                <div className="flex items-center justify-between py-1">
                  <dt className="text-muted-foreground">طريقة الدفع</dt>
                  <dd className="font-semibold text-foreground">
                    {splitMode
                      ? "متعدد"
                      : paymentTerms === "cash"
                        ? "نقدي"
                        : paymentTerms === "credit"
                          ? "آجل"
                          : paymentTerms === "card"
                            ? "بطاقة"
                            : "محفظة"}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-1">
                  <dt className="text-muted-foreground">المدفوع</dt>
                  <dd dir="ltr" className="font-semibold text-foreground tabular-nums">
                    {(splitMode
                      ? splitTotal
                      : collected
                        ? (receivedAmountYer ?? displayTotals.total)
                        : 0
                    ).toFixed(2)}
                  </dd>
                </div>
              </dl>

              {!splitMode && collected && (
                <div className="space-y-1.5 pt-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="invoice-received-amount" className="text-xs font-medium">
                      المبلغ المستلم / ر.ي
                    </Label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 whitespace-nowrap rounded px-2 text-[11px] font-semibold"
                      onClick={() => setReceivedAmountYer(totals.total)}
                      disabled={!cart.length}
                    >
                      المبلغ كاملًا
                    </Button>
                  </div>
                  <Input
                    id="invoice-received-amount"
                    type="number"
                    min={cart.length ? negotiation.minTotal : 0}
                    step="0.01"
                    ref={receivedRef}
                    value={receivedAmountYer ?? ""}
                    placeholder={displayTotals.total.toFixed(2)}
                    onChange={(event) =>
                      setReceivedAmountYer(
                        event.target.value === "" ? null : event.target.valueAsNumber,
                      )
                    }
                    onKeyDown={(event) => {
                      if (event.key !== "Enter" || event.repeat || event.nativeEvent.isComposing)
                        return;
                      event.preventDefault();
                      void postOnly();
                    }}
                    className="h-9 bg-background text-center text-base font-bold tabular-nums"
                  />
                  {cart.length > 0 && negotiation.minTotal < totals.total && (
                    <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <span>الحد الأدنى (أقل شريحة سعر):</span>
                      <span dir="ltr" className="font-semibold text-foreground tabular-nums">
                        {negotiation.minTotal.toFixed(2)}
                      </span>
                    </div>
                  )}
                  {negotiation.status === "adjusted" && (
                    <div className="flex items-center justify-between gap-2 rounded-md bg-info-soft px-2.5 py-1.5 text-xs font-semibold text-info">
                      <span>احتساب تلقائي حسب المبلغ المستلم</span>
                      <span>الشريحة: {negotiatedTierSummary}</span>
                    </div>
                  )}
                  {negotiation.status === "below_min" && (
                    <div className="flex items-center justify-between gap-2 rounded-md bg-danger-soft px-2.5 py-1.5 text-xs font-semibold text-destructive">
                      <span>المبلغ أقل من أقل شريحة سعر</span>
                      <span dir="ltr" className="tabular-nums">
                        {negotiation.shortfallToMin.toFixed(2)}
                      </span>
                    </div>
                  )}
                  {negotiation.status !== "below_min" &&
                    receivedAmountYer !== null &&
                    receivedAmountYer > displayTotals.total && (
                      <p className="text-[11px] text-success">
                        الزيادة تُسجل دخلًا إضافيًا ولا تظهر في مستند العميل.
                      </p>
                    )}
                </div>
              )}

              {(!collected || (splitMode && splitRemaining > 0.01)) && (
                <div className="flex items-center justify-between gap-2 rounded-md border border-warning/30 bg-warning-soft px-2.5 py-2 text-xs font-semibold text-warning-foreground">
                  <span>المتبقي المستحق</span>
                  <span dir="ltr" className="tabular-nums">
                    {(splitMode ? splitRemaining : displayTotals.total).toFixed(2)}
                  </span>
                </div>
              )}
            </div>

            {/* Zone C: Shared SalesTotals Summary & Primary Posting Actions */}
            <div className="flex flex-col justify-between gap-3 p-3.5">
              <SalesTotals
                subtotal={displayTotals.subtotal}
                discount={displayTotals.discount}
                tax={displayTotals.tax}
                total={displayTotals.total}
                count={cart.length}
              />

              <div className="space-y-1.5">
                <Button
                  className={cn(
                    "h-10 w-full rounded-md text-sm font-bold shadow-xs",
                    !collected
                      ? "bg-warning text-warning-foreground hover:bg-warning/90"
                      : "bg-success text-success-foreground hover:bg-success/90",
                  )}
                  onClick={postAndPrint}
                  disabled={
                    isPosting || !cart.length || !canSubmitPayment || (splitMode && !splitBalanced)
                  }
                >
                  <CheckCircle2 className="size-4" />
                  {isPosting
                    ? "جارٍ الترحيل…"
                    : directPrint.config.autoPrint
                      ? "ترحيل الفاتورة وطباعة"
                      : "ترحيل الفاتورة"}
                </Button>
                <div className="space-y-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 w-full whitespace-nowrap rounded-md text-xs font-semibold"
                    onClick={postOnly}
                    disabled={
                      isPosting ||
                      !cart.length ||
                      !canSubmitPayment ||
                      (splitMode && !splitBalanced)
                    }
                    title="ترحيل بدون طباعة (F9)"
                    aria-keyshortcuts="F9"
                  >
                    <CheckCircle2 className="size-3.5" />
                    <span>ترحيل بدون طباعة</span>
                    <kbd
                      aria-hidden="true"
                      className="ms-1 rounded border border-border bg-muted/50 px-1 py-0.5 font-mono text-[10px] leading-none"
                    >
                      F9
                    </kbd>
                  </Button>
                  <div className="grid grid-cols-2 gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 whitespace-nowrap rounded-md px-2 text-xs font-semibold"
                      onClick={saveDraft}
                      disabled={isSaving || !cart.length}
                    >
                      <Save className="size-3.5" />
                      {isSaving ? "جارٍ الحفظ…" : "حفظ كمسودة"}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 whitespace-nowrap rounded-md px-2 text-xs font-semibold text-destructive hover:bg-danger-soft hover:text-destructive"
                      disabled={!cart.length}
                      onClick={async () => {
                        if (
                          cart.length &&
                          (await confirmAction({
                            title: "مسح الفاتورة بالكامل؟",
                            description: "سيتم حذف جميع الأصناف والعميل المحدد من المسودة الحالية.",
                            confirmLabel: "مسح الفاتورة",
                            variant: "destructive",
                          }))
                        ) {
                          setCart([]);
                          setSelectedCustomer(null);
                        }
                      }}
                    >
                      <Trash2 className="size-3.5" />
                      مسح الفاتورة
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </main>
      </div>
      <NewSalesCustomerDialog
        key={session?.user.id}
        open={showNewCustomer}
        onOpenChange={setShowNewCustomer}
        onCreated={(customer) => {
          upsertCustomer(customer);
          setSelectedCustomer(customer);
        }}
      />
      {confirmDialog}
    </AppShell>
  );
}

import { useConfirmDialog } from "@/components/ConfirmDialog";
import { useScannerSettings } from "@/hooks/use-scanner-settings";
import {
  canIncreaseSaleReservation,
  firstUnavailableSaleItem,
  reservedSaleQuantity,
} from "@/lib/sale-warehouse";
import { supabase } from "@/integrations/supabase/client";
import { loadSaleRewards, rewardDiscount } from "@/lib/loyalty-api";
import { resolveSaleSettings, useSaleSettings } from "@/hooks/use-sale-settings";
import { useSaleWarehouse } from "@/hooks/use-sale-warehouse";
import { unitFactor as warehouseUnitFactor } from "@/lib/product-units";
import { cycleLineUnit, resolvePriceForUnit } from "@/lib/sale-unit-switch";
import { useLineUnitShortcut } from "@/hooks/use-line-unit-shortcut";
import { SaleLineUnitPicker } from "@/components/sales/SaleLineUnitPicker";
import { useActiveSaleOwner } from "@/hooks/use-active-sale-owner";
import { useUnconfirmedSales } from "@/hooks/use-unconfirmed-sales";
import { UnconfirmedSalesNotice } from "@/components/UnconfirmedSalesNotice";
import { SaleLineWarehouse } from "@/components/SaleLineWarehouse";
import { PriceTierHint } from "@/components/PriceTierHint";
import { BarcodeScanner } from "@/components/BarcodeScanner";
import { NewSalesCustomerDialog } from "@/components/NewSalesCustomerDialog";
import { usePrefixedBarcode } from "@/hooks/use-prefixed-barcode";
import { useAutoFocusSearch } from "@/hooks/use-auto-focus-search";
import { shareInvoiceImage } from "@/lib/invoice-image";
import { catalogMatcher } from "@/lib/catalog-search";
import { useHeldCarts } from "@/hooks/use-held-carts";
import { availableProductsFirst } from "@/lib/sales-product-order";
import { useSalesCustomers, type SalesCustomer as Customer } from "@/hooks/use-sales-customers";
import { UnifiedSearchInput } from "@/components/UnifiedSearchInput";
import { useState, useEffect, useRef, useCallback, useMemo, useEffectEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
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
  Barcode,
  X,
  Zap,
  Calculator,
  User,
  Tag,
  Package,
  ArrowLeftRight,
  Receipt,
  MoreHorizontal,
  Keyboard,
  Zap as ZapIcon,
  Smartphone,
  Moon,
  Sun,
} from "lucide-react";
import { toast } from "sonner";
import { SalesDocumentHeader, SalesTotals } from "@/components/SalesWorkspace";
import { DirectPrintBar } from "@/components/sales/DirectPrintBar";
import { AppShell } from "@/components/AppShell";
import { QuickServiceButton } from "@/components/services/ServiceOrderForm";
import { todayISO, formatSystemDate, useSystemTimezone } from "@/lib/dates";
import { formatMoney, formatNumber } from "@/lib/money";
import { useAuth } from "@/lib/use-auth";
import { useInventory, type Product } from "@/hooks/use-inventory";
import {
  findByCode,
  getMinimumSalePrice,
  getPriceByKey,
  PRICE_TIERS,
  type PriceKey,
} from "@/lib/inventory-utils";
import {
  cyclePriceTier,
  getPriceTierLabel,
  negotiateCartFromReceivedAmount,
  resolveProductTierPrice,
} from "@/lib/price-tier";
import {
  singleSalePayment,
  postSaleDocument,
  SalePostingOutcomeUnknownError,
  queueNewSale,
  saleLinePercentDiscount,
  saveSaleDraft,
} from "@/lib/sales-documents";
import { buildWhatsAppUrl } from "@/lib/share";
import { buildDocumentShareText, extractDocumentBranding } from "@/lib/document-branding";
import {
  buildStyledThermalReceiptHtml,
  executeDirectPrint,
  useScreenDirectPrint,
} from "@/lib/direct-print";
import { getWhatsAppSettings, notifySalePosted } from "@/lib/whatsapp-notifications";
import { getEmailSMSSettings, notifySalePostedEmailSMS } from "@/lib/email-sms-notifications";
import { shareInvoicePdf, type InvoicePdfData } from "@/lib/invoice-pdf";
import { invoiceLocation } from "@/lib/invoice-location";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn, errorMessage } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/sales/quick")({
  head: () => ({
    meta: [
      { title: "بيع سريع | نظام المخزون الذكي" },
      { name: "description", content: "شاشة واحدة للبيع السريع - كاشير، باركود، دفع، طباعة" },

      { property: "og:title", content: "بيع سريع | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "شاشة واحدة للبيع السريع - كاشير، باركود، دفع، طباعة",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: QuickSalePage,
});

type CartItem = {
  id: string;
  product: Product;
  qty: number;
  price: number;
  tier: PriceKey;
  warehouseId: string;
  unitName: string;
  lineDiscountPct: number;
  lineDiscountYER: number;
  note: string;
};

const PAYMENT_METHODS = [
  { id: "cash", name: "نقدي", icon: Wallet, color: "bg-success", text: "text-success" },
  { id: "card", name: "بطاقة", icon: CreditCard, color: "bg-primary", text: "text-primary" },
  { id: "wallet", name: "محفظة", icon: Smartphone, color: "bg-info", text: "text-info" },
  {
    id: "credit",
    name: "آجل",
    icon: RotateCcw,
    color: "bg-warning",
    text: "text-warning-foreground",
  },
] as const;

function escapeReceiptText(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!,
  );
}

function QuickSalePage() {
  const { session } = useAuth();
  return <QuickSaleScreen key={session?.user.id ?? "anonymous"} />;
}

function QuickSaleScreen() {
  const { canAction, canField, session } = useAuth();
  const directPrint = useScreenDirectPrint("quick", session?.user.id);
  const unconfirmed = useUnconfirmedSales(session?.user.id);
  const isCurrentSaleOwner = useActiveSaleOwner(session?.user.id);
  const {
    products,
    units = [],
    qty,
    settings,
    warehouses,
    exchangeRates,
    shelfStock,
    reload,
  } = useInventory();
  const tz = useSystemTimezone();
  const { confirmAction, confirmDialog } = useConfirmDialog();
  const { customers, offline, missingOffline, upsertCustomer } = useSalesCustomers();
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null);

  useEffect(() => {
    if (cart.length === 0) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [cart.length]);
  useEffect(() => {
    setCart((items) =>
      items.map((item) => {
        const product = products.find((entry) => entry.id === item.product.id);
        if (!product) return item;
        const previousBasePrice = getPriceByKey(item.product, item.tier);
        const updatedBasePrice = getPriceByKey(product, item.tier);
        const previousPrice =
          previousBasePrice === undefined
            ? undefined
            : previousBasePrice * warehouseUnitFactor(item.product, item.unitName);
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
  }, [products]);
  const [searchQuery, setSearchQuery] = useState("");
  const [customerQuery, setCustomerQuery] = useState("");
  const [customerChoice, setSelectedCustomer] = useState<Customer | null | undefined>();
  const [warehouseChoice, setSelectedWarehouse] = useState("");
  const configuredSale = useSaleSettings(session?.user.id);
  const {
    customer: selectedCustomer,
    warehouse: selectedWarehouse,
    requiresCustomer,
    requiresWarehouse,
  } = resolveSaleSettings(
    configuredSale,
    "quick",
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
  const [rewardData, setRewardData] = useState<{
    customerId: string;
    data: NonNullable<Awaited<ReturnType<typeof loadSaleRewards>>>;
  } | null>(null);
  const [rewardChoice, setRewardChoice] = useState<{ customerId: string; id: string } | null>(null);
  const activeCustomerId = selectedCustomer?.id;
  const loyalty = rewardData?.customerId === activeCustomerId ? rewardData?.data : undefined;
  const chosenReward =
    rewardChoice?.customerId === activeCustomerId
      ? loyalty?.rewards.find(({ id }) => id === rewardChoice?.id)
      : undefined;
  useEffect(() => {
    if (!activeCustomerId) return;
    let current = true;
    void loadSaleRewards(activeCustomerId)
      .then((data) => {
        if (current) setRewardData(data ? { customerId: activeCustomerId, data } : null);
      })
      .catch(() => {
        if (current) setRewardData(null);
      });
    return () => {
      current = false;
    };
  }, [activeCustomerId]);
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "card" | "wallet" | "credit">("cash");
  const [activeTier, setActiveTier] = useState<PriceKey>("price");
  const [manualReceived, setReceivedAmount] = useState<number | null>(null);
  const [isPosting, setIsPosting] = useState(false);
  const [showCustomerDialog, setShowCustomerDialog] = useState(false);
  const [showNewCustomerDialog, setShowNewCustomerDialog] = useState(false);
  const [showProductDialog, setShowProductDialog] = useState(false);
  const [showCalculator, setShowCalculator] = useState(false);
  const [calculatorValue, setCalculatorValue] = useState("");
  const [discountMode, setDiscountMode] = useState<"percent" | "amount">("percent");
  const [invoiceDiscountPct, setInvoiceDiscountPct] = useState(0);
  const [invoiceDiscountYER, setInvoiceDiscountYER] = useState(0);
  const [taxEnabled, setTaxEnabled] = useState(false);
  const [taxRate, setTaxRate] = useState(0);
  const [notes, setNotes] = useState("");
  const [referenceNo, setReferenceNo] = useState("");
  const [lastInvoice, setLastInvoice] = useState<{
    number: string;
    text: string;
    pdf: InvoicePdfData;
    locations: { full: string | null; basic: string | null }[];
  } | null>(null);
  const [sharingPdf, setSharingPdf] = useState(false);
  const [heldCarts, setHeldCarts] = useHeldCarts<{
    id: string;
    cart: CartItem[];
    customer: Customer | null;
    total: number;
    createdAt: string;
    taxEnabled: boolean;
    taxRate: number;
    discountMode: "percent" | "amount";
    invoiceDiscountPct: number;
    invoiceDiscountYER: number;
    notes: string;
    referenceNo: string;
    warehouseId?: string;
    paymentMethod?: "cash" | "card" | "wallet" | "credit";
    received?: number | null;
  }>(session?.user.id, "quick");
  const [showHoldDialog, setShowHoldDialog] = useState(false);
  const [highContrast, setHighContrast] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");

  const searchInputRef = useRef<HTMLInputElement>(null);
  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const receivedInputRef = useRef<HTMLInputElement>(null);
  const postingRef = useRef(false);

  const matchingProducts = useMemo(
    () => products.filter(catalogMatcher(products, searchQuery)),
    [products, searchQuery],
  );

  const orderedProducts = useMemo(
    () =>
      availableProductsFirst(matchingProducts, (product) =>
        autoWarehouse
          ? Boolean(pickWarehouse(product.id, warehouseUnitFactor(product, product.unit)))
          : Boolean(selectedWarehouse) && qty(product.id, selectedWarehouse) > 0,
      ),
    [matchingProducts, qty, selectedWarehouse, autoWarehouse, pickWarehouse],
  );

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
  const postSaleEvent = useEffectEvent(postSale);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest("[data-service-order-dialog]")) return;
      if (e.key === "F6") {
        if (
          showCustomerDialog ||
          showNewCustomerDialog ||
          showProductDialog ||
          showCalculator ||
          showHoldDialog
        ) {
          return;
        }
        e.preventDefault();
        switchPriceTierEvent(e.shiftKey ? "prev" : "next");
        return;
      }
      if (e.key === "F9" && !e.repeat && !e.isComposing) {
        if (
          showCustomerDialog ||
          showNewCustomerDialog ||
          showProductDialog ||
          showCalculator ||
          showHoldDialog ||
          document.querySelector('[role="dialog"], [role="alertdialog"]')
        ) {
          return;
        }
        e.preventDefault();
        if (cart.length > 0) void postSaleEvent(false);
        return;
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "Escape") {
        setShowCustomerDialog(false);
        setShowProductDialog(false);
        setShowCalculator(false);
        setShowHoldDialog(false);
      }
      if (e.key === "F1" || (e.ctrlKey && e.key === "k")) {
        e.preventDefault();
        setShowCustomerDialog(true);
      }
      if (e.key === "F2") {
        e.preventDefault();
        barcodeInputRef.current?.focus();
      }
      if (e.key === "F3") {
        e.preventDefault();
        receivedInputRef.current?.focus();
      }
      if (e.key === "F4") {
        e.preventDefault();
        setShowHoldDialog(true);
      }
      if (e.key === "F5" || (e.ctrlKey && e.key === "Enter")) {
        e.preventDefault();
        if (cart.length > 0) postSaleEvent();
      }
      if (e.key === "*") {
        e.preventDefault();
        barcodeInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    cart.length,
    postSaleEvent,
    switchPriceTierEvent,
    showCustomerDialog,
    showNewCustomerDialog,
    showProductDialog,
    showCalculator,
    showHoldDialog,
  ]);

  const totals = useMemo(() => {
    let subtotal = 0;
    let discount = 0;

    for (const item of cart) {
      const lineTotal = item.price * item.qty;
      const lineDiscount = item.lineDiscountYER;
      subtotal += lineTotal;
      discount += lineDiscount;
    }

    const beforeInvoiceDiscount = Math.max(0, subtotal - discount);
    const invoiceDiscount = Math.min(
      beforeInvoiceDiscount,
      chosenReward && loyalty
        ? rewardDiscount(chosenReward, loyalty.program, beforeInvoiceDiscount)
        : discountMode === "percent"
          ? Math.round(((beforeInvoiceDiscount * invoiceDiscountPct) / 100) * 100) / 100
          : invoiceDiscountYER,
    );
    const afterInvoiceDiscount = beforeInvoiceDiscount - invoiceDiscount;
    const tax = taxEnabled ? Math.round(afterInvoiceDiscount * (taxRate / 100) * 100) / 100 : 0;

    return {
      subtotal,
      discount,
      invoiceDiscount,
      afterInvoiceDiscount,
      tax,
      total: afterInvoiceDiscount + tax,
    };
  }, [
    cart,
    discountMode,
    invoiceDiscountPct,
    invoiceDiscountYER,
    taxEnabled,
    taxRate,
    chosenReward,
    loyalty,
  ]);

  const canOverridePrice = canAction("sales.override_price");
  const negotiation = useMemo(
    () =>
      negotiateCartFromReceivedAmount(cart, {
        receivedAmount: paymentMethod !== "credit" ? manualReceived : null,
        onCredit: paymentMethod === "credit",
        canOverridePrice,
        invoiceDiscountMode: discountMode,
        invoiceDiscountPct,
        invoiceDiscountYER,
        ...(chosenReward && loyalty
          ? {
              computeInvoiceDiscount: (before: number) =>
                rewardDiscount(chosenReward, loyalty.program, before),
            }
          : {}),
        taxMode: taxEnabled ? "header" : "none",
        taxRate,
      }),
    [
      cart,
      paymentMethod,
      manualReceived,
      canOverridePrice,
      discountMode,
      invoiceDiscountPct,
      invoiceDiscountYER,
      chosenReward,
      loyalty,
      taxEnabled,
      taxRate,
    ],
  );

  const displayTotals = useMemo(
    () =>
      negotiation.status === "adjusted"
        ? {
            subtotal: negotiation.effectiveSubtotal,
            discount: negotiation.effectiveLineDiscount,
            invoiceDiscount: negotiation.effectiveInvoiceDiscount,
            afterInvoiceDiscount: Math.max(
              0,
              negotiation.effectiveSubtotal -
                negotiation.effectiveLineDiscount -
                negotiation.effectiveInvoiceDiscount,
            ),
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

  const receivedAmount = manualReceived ?? displayTotals.total;
  const change = receivedAmount - displayTotals.total;
  const canSubmitPayment =
    paymentMethod === "credit" ||
    (negotiation.status !== "below_min" && receivedAmount + 0.0001 >= displayTotals.total);

  function addToCart(product: Product, quantity = 1, priceOverride?: number) {
    const warehouseId = autoWarehouse
      ? pickWarehouse(product.id, quantity * warehouseUnitFactor(product, product.unit))
      : selectedWarehouse;
    if (!warehouseId && autoWarehouse) {
      toast.error("لا يوجد مستودع لديه رصيد يكفي الكمية المطلوبة");
      return false;
    }
    if (!warehouseId) {
      toast.error("اختر مستودع أولاً");
      return false;
    }
    const stock = qty(product.id, warehouseId);
    const reserved = reservedSaleQuantity(cart, product.id, warehouseId);
    if (
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      (canField("quantity") &&
        reserved + quantity * warehouseUnitFactor(product, product.unit) > stock)
    ) {
      toast.error(
        stock <= 0
          ? `غير متوفر في المخزن المحدد: ${product.name}`
          : "الكمية تتجاوز مخزون هذا المستودع",
      );
      return false;
    }
    const resolvedTier = resolveProductTierPrice(product, activeTier, product.unit);
    const tier: PriceKey = resolvedTier.tier;
    const price =
      priceOverride !== undefined
        ? priceOverride * warehouseUnitFactor(product, product.unit)
        : resolvedTier.unitPrice;
    if (price < getMinimumSalePrice(product, product.unit)) {
      toast.error(`لا يمكن أن يقل السعر عن أقل سعر مسجل للصنف ${product.name}`);
      return false;
    }
    const existingIndex = cart.findIndex(
      (i) =>
        i.product.id === product.id &&
        i.price === price &&
        i.tier === tier &&
        i.warehouseId === warehouseId &&
        i.unitName === product.unit,
    );
    const existing = cart[existingIndex];
    if (existing) {
      const newQty = existing.qty + quantity;
      setCart((c) =>
        c.map((item, idx) =>
          idx === existingIndex
            ? {
                ...item,
                qty: newQty,
                lineDiscountYER: item.lineDiscountPct
                  ? saleLinePercentDiscount(item.price, newQty, item.lineDiscountPct)
                  : item.lineDiscountYER,
              }
            : item,
        ),
      );
    } else {
      setCart((c) => [
        ...c,
        {
          id: crypto.randomUUID(),
          product,
          qty: quantity,
          price,
          tier,
          warehouseId: warehouseId,
          unitName: product.unit,
          lineDiscountPct: 0,
          lineDiscountYER: 0,
          note: "",
        },
      ]);
    }
    toast.success(`${product.name} × ${quantity}`);
    return true;
  }

  function updateLine(id: string, patch: Partial<CartItem>) {
    setCart((c) =>
      c.map((item) => {
        if (item.id !== id) return item;
        if (
          patch.price !== undefined &&
          patch.price < getMinimumSalePrice(item.product, item.unitName)
        ) {
          toast.error(`لا يمكن أن يقل السعر عن أقل سعر مسجل للصنف ${item.product.name}`);
          return item;
        }
        const updated = { ...item, ...patch };
        if (
          canField("quantity") &&
          (patch.qty !== undefined ||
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
          const discountYER = saleLinePercentDiscount(
            updated.price,
            updated.qty,
            updated.lineDiscountPct,
          );
          return { ...updated, lineDiscountYER: discountYER };
        }
        return updated;
      }),
    );
  }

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

  function updateQty(id: string, delta: number) {
    setCart((c) =>
      c.map((item) => {
        if (item.id !== id) return item;
        const newQty = Math.max(1, item.qty + delta);
        if (
          canField("quantity") &&
          !canIncreaseSaleReservation(item, { ...item, qty: newQty }, c, qty)
        ) {
          toast.error("الكمية تتجاوز مخزون هذا المستودع");
          return item;
        }
        return {
          ...item,
          qty: newQty,
          lineDiscountYER: item.lineDiscountPct
            ? saleLinePercentDiscount(item.price, newQty, item.lineDiscountPct)
            : item.lineDiscountYER,
        };
      }),
    );
  }

  function removeItem(id: string) {
    setCart((c) => c.filter((i) => i.id !== id));
  }

  function clearAll(skipConfirm = false) {
    if (!cart.length) return;
    const reset = () => {
      setCart([]);
      setReceivedAmount(null);
      setSelectedCustomer(undefined);
      setRewardChoice(null);
      setInvoiceDiscountPct(0);
      setInvoiceDiscountYER(0);
      setTaxEnabled(false);
      setTaxRate(0);
      setNotes("");
      setReferenceNo("");
    };
    if (skipConfirm) {
      reset();
      return;
    }
    void confirmAction({
      title: "مسح السلة بالكامل؟",
      description: "سيتم حذف جميع الأصناف وإعادة ضبط بيانات الفاتورة الحالية.",
      confirmLabel: "مسح السلة",
      variant: "destructive",
    }).then((confirmed) => {
      if (confirmed) reset();
    });
  }

  async function postSale(printAfterPosting = directPrint.config.autoPrint) {
    if (unconfirmed.invoiceIds.length) {
      toast.error("تحقق من الفواتير التي لم تُؤكد قبل ترحيل بيع جديد");
      return;
    }
    if (postingRef.current) return;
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
    if (paymentMethod !== "credit" && negotiation.status === "below_min") {
      toast.error(`المبلغ المستلم أقل من أقل شريحة سعر متاحة (${negotiation.minTotal.toFixed(2)})`);
      return;
    }
    if (paymentMethod !== "credit" && receivedAmount + 0.0001 < displayTotals.total) {
      toast.error("المبلغ المستلم أقل من الإجمالي");
      return;
    }
    if (!canAction("sales.post")) {
      toast.error("غير مصرح بالترحيل");
      return;
    }

    if (chosenReward && (!navigator.onLine || displayTotals.invoiceDiscount <= 0)) {
      toast.error("استبدال النقاط يحتاج اتصالًا وخصمًا أكبر من صفر");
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
    postingRef.current = true;
    setIsPosting(true);
    try {
      const draft = {
        customerId: selectedCustomer?.id ?? null,
        customerName: selectedCustomer?.name ?? "نقدي",
        warehouseId: selectedWarehouse,
        paymentMethod,
        onCredit: paymentMethod === "credit",
        affectsDrawer: paymentMethod === "cash",
        receivedAmountYer: paymentMethod !== "credit" ? receivedAmount : undefined,
        headerDiscountYer: displayTotals.invoiceDiscount,
        headerTaxYer: displayTotals.tax,
        notes: [notes || `بيع سريع - ${paymentMethod}`, referenceNo ? `مرجع: ${referenceNo}` : ""]
          .filter(Boolean)
          .join(" · "),
        referenceNo: referenceNo.trim() || null,
        lines: effectiveCart.map((item) => ({
          productId: item.product.id,
          quantity: item.qty,
          unitPriceYer: item.price,
          tier: item.tier,
          warehouseId: item.warehouseId,
          unitName: item.unitName,
          lineDiscountYer: item.lineDiscountYER,
          note: item.note,
        })),
      };
      if (!navigator.onLine) {
        const rate = Number(exchangeRates.find((row) => row.currency_code === "YER")?.rate_to_yer);
        await queueNewSale(draft, rate, session?.user.id);
        if (!isCurrentSaleOwner()) return;
        setLastInvoice(null);
        toast.info("حُفظ البيع على هذا الجهاز؛ سيُرحّل عند عودة الاتصال");
        clearAll(true);
        return;
      }
      const invoice = await saveSaleDraft(draft);
      if (!isCurrentSaleOwner()) return;
      if (chosenReward) {
        const { error } = await supabase.rpc("set_loyalty_draft_reward", {
          _invoice_id: invoice.id,
          _reward_id: chosenReward.id,
        });
        if (error) throw error;
      }
      const invoiceNumber = invoice.number;
      const posted = await postSaleDocument(
        invoice.id,
        singleSalePayment(draft, invoice.paidAmount),
        session?.user.id,
      );
      if (!isCurrentSaleOwner()) return;
      if (posted === "queued") {
        setLastInvoice(null);
        toast.info("لم يتأكد ترحيل الفاتورة؛ حُفظ طلب المزامنة");
      }
      if (posted === "posted") {
        const branding = extractDocumentBranding(settings, "فاتورة مبيعات");
        const text = buildDocumentShareText(
          `فاتورة مبيعات #${invoiceNumber}`,
          [
            `العميل: ${selectedCustomer?.name || "نقدي"}`,
            ...effectiveCart.map(
              (item) =>
                `${item.product.name} × ${item.qty} = ${formatMoney(item.price * item.qty - item.lineDiscountYER)}`,
            ),
            displayTotals.invoiceDiscount > 0
              ? `الخصم: ${formatMoney(displayTotals.invoiceDiscount)}`
              : "",
            taxEnabled && displayTotals.tax > 0 ? `الضريبة: ${formatMoney(displayTotals.tax)}` : "",
            `الإجمالي: ${formatMoney(displayTotals.total)}`,
          ],
          branding,
        );
        setLastInvoice({
          number: String(invoiceNumber),
          text,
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
          pdf: {
            number: String(invoiceNumber),
            date: new Date().toLocaleString("en-GB"),
            documentTitle: "فاتورة بيع سريع",
            customer: selectedCustomer?.name || "نقدي",
            businessName: branding.businessName,
            businessActivity: branding.businessActivity,
            address: branding.address,
            phone: branding.phone,
            logoUrl: branding.logoUrl,
            marketingSlogan: branding.marketingSlogan,
            paymentMethod:
              paymentMethod === "cash"
                ? "نقدي"
                : paymentMethod === "card"
                  ? "بطاقة"
                  : paymentMethod === "wallet"
                    ? "محفظة"
                    : "آجل",
            notes: notes || null,
            items: effectiveCart.map((item) => ({
              name: item.product.name,
              unit: item.unitName,
              note: item.note,
              quantity: item.qty,
              unitPrice: item.price,
              total: item.price * item.qty - item.lineDiscountYER,
            })),
            subtotal: displayTotals.subtotal,
            discount: displayTotals.discount + displayTotals.invoiceDiscount,
            tax: displayTotals.tax,
            total: displayTotals.total,
          },
        });
        try {
          const waSettings = await getWhatsAppSettings();
          const shopName = settings?.business_name || settings?.shop_name || "متجري";
          await notifySalePosted({
            invoice: {
              id: invoice.id,
              number: invoice.number,
              display_number: invoice.number,
              total_yer: displayTotals.total,
              document_date: todayISO(tz),
              customer_name: draft.customerName,
              customer_id: draft.customerId,
            },
            customer: selectedCustomer
              ? {
                  id: selectedCustomer.id,
                  name: selectedCustomer.name,
                  phone: selectedCustomer.phone,
                }
              : null,
            shopName,
            settings: waSettings,
            onOpenUrl: (url) => {
              window.open(url, "_blank");
            },
          });
        } catch {
          // الإرسال عبر واتساب اختياري ولا يجب أن يفشل عملية البيع
        }
        // إرسال إشعارات البريد الإلكتروني و SMS للعميل بعد نجاح البيع
        try {
          if (selectedCustomer?.id) {
            const emailSMSSettings = await getEmailSMSSettings();
            const shopName = settings?.business_name || settings?.shop_name || "متجري";
            await notifySalePostedEmailSMS({
              invoice: {
                id: invoice.id,
                number: invoice.number,
                display_number: invoice.number,
                total_yer: displayTotals.total,
                document_date: todayISO(tz),
                customer_name: draft.customerName,
                customer_id: draft.customerId,
              },
              customer: {
                id: selectedCustomer.id,
                name: selectedCustomer.name,
                email: (selectedCustomer as { email?: string | null }).email ?? null,
                phone: selectedCustomer.phone,
              },
              shopName,
              settings: emailSMSSettings,
              onOpenEmailUrl: (url) => {
                window.open(url, "_blank");
              },
              onOpenSmsUrl: (url) => {
                window.open(url, "_blank");
              },
            });
          }
        } catch {
          // الإرسال عبر البريد الإلكتروني و SMS اختياري ولا يجب أن يفشل عملية البيع
        }
        await reload();
      }

      if (printAfterPosting && posted === "posted") printReceipt(invoice.id, invoiceNumber);
      if (posted === "posted") toast.success(`تم البيع السريع #${invoiceNumber}`);
      clearAll(true);
    } catch (e: unknown) {
      if (e instanceof SalePostingOutcomeUnknownError) unconfirmed.mark(e.invoiceId);
      if (!isCurrentSaleOwner()) return;
      toast.error(errorMessage(e));
    } finally {
      postingRef.current = false;
      setIsPosting(false);
    }
  }

  async function shareFile(kind: "pdf" | "image") {
    if (!lastInvoice || sharingPdf) return;
    setSharingPdf(true);
    try {
      const showLocation = canField("shelf");
      const pdf: InvoicePdfData = {
        ...lastInvoice.pdf,
        showLocation,
        items: lastInvoice.pdf.items.map((item, index) => {
          return {
            ...item,
            location: showLocation
              ? (lastInvoice.locations[index]?.[canField("quantity") ? "full" : "basic"] ?? null)
              : null,
          };
        }),
      };
      const result = await (kind === "pdf" ? shareInvoicePdf(pdf) : shareInvoiceImage(pdf));
      if (result === "downloaded") toast.info("تم تنزيل الفاتورة؛ يمكنك إرفاقها في واتساب");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر تجهيز الفاتورة");
    } finally {
      setSharingPdf(false);
    }
  }

  function printReceipt(_invId: string, num: string) {
    const branding = extractDocumentBranding(settings, "فاتورة مبيعات");
    const payLabel =
      paymentMethod === "cash"
        ? "نقدي"
        : paymentMethod === "card"
          ? "بطاقة"
          : paymentMethod === "wallet"
            ? "محفظة"
            : "آجل";
    const items = effectiveCart.map((i) => ({
      name: i.product.name,
      quantity: i.qty,
      total: i.price * i.qty,
      location:
        canField("shelf") && directPrint.config.showLocation
          ? (invoiceLocation(
              i.product,
              i.warehouseId,
              warehouses,
              shelfStock,
              true,
              canField("quantity"),
            ) ?? "—")
          : null,
      discountNote:
        i.lineDiscountYER > 0
          ? `خصم ${i.lineDiscountPct}%: -${i.lineDiscountYER.toFixed(2)}`
          : null,
      note: i.note || null,
    }));
    const receiptHtml = buildStyledThermalReceiptHtml(
      {
        title: "فاتورة بيع سريع",
        number: num,
        customer: selectedCustomer?.name || "نقدي",
        branding,
        items,
        totals: [
          { label: "المجموع", value: displayTotals.subtotal.toFixed(2) },
          ...(displayTotals.discount > 0
            ? [{ label: "خصم السطور", value: `-${displayTotals.discount.toFixed(2)}` }]
            : []),
          ...(displayTotals.invoiceDiscount > 0
            ? [{ label: "خصم الفاتورة", value: `-${displayTotals.invoiceDiscount.toFixed(2)}` }]
            : []),
          ...(taxEnabled
            ? [{ label: `الضريبة (${taxRate}%)`, value: displayTotals.tax.toFixed(2) }]
            : []),
          { label: "الإجمالي", value: displayTotals.total.toFixed(2), bold: true },
        ],
        paymentLines: [
          {
            label: payLabel,
            value: paymentMethod === "credit" ? "0.00" : displayTotals.total.toFixed(2),
          },
          ...(paymentMethod === "cash"
            ? [{ label: "المدفوع للفاتورة", value: displayTotals.total.toFixed(2) }]
            : []),
        ],
        notes: notes || null,
      },
      directPrint.config,
      session?.user.email?.split("@")[0] ?? null,
    );
    void executeDirectPrint({
      config: directPrint.config,
      html: receiptHtml,
      escPos: {
        shopName: branding.businessName,
        title: "Quick Sale",
        number: num,
        customer: selectedCustomer?.name || "Cash",
        lines: items.map((i) => ({ name: i.name, qty: i.quantity, total: i.total })),
        totalLabel: "Total",
        totalValue: displayTotals.total.toFixed(2),
        footer: directPrint.config.footerNote || branding.marketingSlogan || "Thank you",
      },
      onPopupBlocked: () =>
        toast.error("تعذر فتح نافذة الطباعة؛ فعّل الطباعة المباشرة أو اسمح بالنوافذ المنبثقة"),
    });
  }

  function handleProductSearch(e: React.KeyboardEvent<HTMLInputElement>, barcodeOnly = false) {
    if (e.key === "Enter") {
      const code = e.currentTarget.value.trim();
      if (!code) return;
      e.preventDefault();
      if (barcodeOnly) {
        e.currentTarget.value = "";
        addScannedProduct(code);
        return;
      }
      const product =
        findByCode(products, code) ??
        (matchingProducts.length === 1 ? matchingProducts[0] : undefined);
      if (!product) {
        toast.error(matchingProducts.length > 1 ? "اختر صنفاً من النتائج" : "الصنف غير موجود");
        return;
      }
      if (addToCart(product)) {
        if (paymentMethod !== "credit")
          requestAnimationFrame(() => receivedInputRef.current?.focus());
        setSearchQuery("");
        setShowProductDialog(false);
      }
    }
  }

  usePrefixedBarcode(
    !showCustomerDialog &&
      !showNewCustomerDialog &&
      !showProductDialog &&
      !showCalculator &&
      !showHoldDialog,
    [barcodeInputRef, receivedInputRef],
    addScannedProduct,
  );

  useAutoFocusSearch({
    enabled:
      !showCustomerDialog &&
      !showNewCustomerDialog &&
      !showProductDialog &&
      !showCalculator &&
      !showHoldDialog,
    inputRef: barcodeInputRef,
    value: searchQuery,
    onChange: setSearchQuery,
    ignoredKeys: ["*"],
    onF8Scan: (code) => {
      void addScannedProduct(code);
    },
  });

  const { awaitingDigit: awaitingUnitDigit } = useLineUnitShortcut({
    enabled:
      !showCustomerDialog &&
      !showNewCustomerDialog &&
      !showProductDialog &&
      !showCalculator &&
      !showHoldDialog,
    lineCount: cart.length,
    selectedIndex: selectedLineIndex,
    onCycleLine: cycleLineUnitAt,
  });

  const scanMode = useScannerSettings("/sales");

  function addScannedProduct(code: string) {
    if (postingRef.current) return false;
    const mode = scanMode();
    if (mode === "handled") return false;
    if (mode === "search") {
      setSearchQuery(code);
      return false;
    }
    const product = findByCode(products, code);
    if (!product) {
      toast.error("الصنف غير موجود");
      return false;
    }
    const added = addToCart(product);
    if (added && paymentMethod !== "credit")
      requestAnimationFrame(() => receivedInputRef.current?.focus());
    return added && paymentMethod !== "credit";
  }

  function holdCart() {
    if (postingRef.current || chosenReward) return;
    if (!cart.length) return;
    const id = crypto.randomUUID();
    if (
      !setHeldCarts([
        ...heldCarts,
        {
          id,
          cart: [...cart],
          customer: selectedCustomer,
          total: totals.total,
          createdAt: new Date().toISOString(),
          taxEnabled,
          taxRate,
          discountMode,
          invoiceDiscountPct,
          invoiceDiscountYER,
          notes,
          referenceNo,
          warehouseId: selectedWarehouse,
          paymentMethod,
          received: manualReceived,
        },
      ])
    )
      return;
    clearAll(true);
    toast.success("تم تعليق الفاتورة");
  }

  function restoreHeld(id: string) {
    if (cart.length) {
      toast.error("علّق الفاتورة الحالية أو امسحها قبل الاسترجاع");
      return false;
    }
    const held = heldCarts.find((h) => h.id === id);
    if (!held) return false;
    if (postingRef.current) {
      toast.error("علّق الفاتورة الحالية أو امسحها قبل الاسترجاع");
      return false;
    }
    const customer = customers.find((c) => c.id === held.customer?.id) ?? null;
    const catalog = new Map(products.map((p) => [p.id, p]));
    if (
      (held.customer && !customer) ||
      (held.warehouseId && !warehouses.some((warehouse) => warehouse.id === held.warehouseId)) ||
      held.cart.some(
        (line) =>
          !catalog.has(line.product.id) || !warehouses.some((w) => w.id === line.warehouseId),
      )
    ) {
      toast.error("تعذّر استرجاع بيانات الصنف أو المستودع أو العميل. بقيت الفاتورة معلقة.");
      return false;
    }
    if (!setHeldCarts(heldCarts.filter((h) => h.id !== held.id))) return false;
    setCart(held.cart.map((line) => ({ ...line, product: catalog.get(line.product.id)! })));
    setSelectedWarehouse(held.warehouseId || held.cart[0]!.warehouseId);
    setPaymentMethod(held.paymentMethod ?? "cash");
    setReceivedAmount(held.received ?? null);
    setSelectedCustomer(customer);
    setTaxEnabled(held.taxEnabled);
    setTaxRate(held.taxRate);
    setDiscountMode(held.discountMode);
    setInvoiceDiscountPct(held.invoiceDiscountPct);
    setInvoiceDiscountYER(held.invoiceDiscountYER);
    setNotes(held.notes);
    setReferenceNo(held.referenceNo);

    toast.success("تم استرجاع الفاتورة المعلقة");
    return true;
  }

  function deleteHeld(id: string) {
    setHeldCarts(heldCarts.filter((h) => h.id !== id));
  }

  function addCalculatorValue(val: string) {
    setCalculatorValue((prev) => prev + val);
  }

  function applyCalculator() {
    if (!calculatorValue) return;
    const val = Math.max(0, parseFloat(calculatorValue));
    if (!Number.isFinite(val)) return;
    const base = Math.max(0, totals.subtotal - totals.discount);
    if (paymentMethod === "cash") {
      setReceivedAmount(val);
    } else if (discountMode === "percent") {
      const percent = Math.min(100, val);
      setInvoiceDiscountPct(percent);
      const discount = Math.round(((base * percent) / 100) * 100) / 100;
      setInvoiceDiscountYER(discount);
    } else {
      const discount = Math.min(base, val);
      setInvoiceDiscountYER(discount);
      const pct = base > 0 ? Math.round((discount / base) * 100 * 100) / 100 : 0;
      setInvoiceDiscountPct(pct);
    }
    setCalculatorValue("");
    setShowCalculator(false);
  }

  return (
    <AppShell title="المبيعات السريعة">
      <UnconfirmedSalesNotice {...unconfirmed} />
      <div className="space-y-3" dir="rtl">
        <SalesDocumentHeader
          mode="quick"
          status={
            <Badge
              variant="secondary"
              className="rounded bg-success-soft px-2 py-0.5 text-[11px] font-medium text-success"
            >
              فاتورة جديدة
            </Badge>
          }
          actions={
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Label htmlFor="quick-warehouse" className="text-xs font-medium text-foreground">
                  {autoWarehouse ? "مستودع رأس الفاتورة" : "المستودع"}
                </Label>
                <Select value={selectedWarehouse} onValueChange={setSelectedWarehouse}>
                  <SelectTrigger
                    id="quick-warehouse"
                    className="h-8 w-44 max-w-full bg-card text-xs"
                  >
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
                {autoWarehouse && (
                  <span className="hidden text-[11px] text-muted-foreground xl:inline">
                    تلقائي للبنود الجديدة
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1.5 rounded-md border-primary/40 bg-secondary px-2.5 text-xs font-semibold text-primary shadow-2xs hover:bg-primary/15"
                  onClick={() => switchPriceTier("next")}
                  title="تبديل شريحة السعر من لوحة المفاتيح (F6)"
                  aria-label={`تبديل شريحة السعر: ${getPriceTierLabel(activeTier)} (F6)`}
                >
                  <Tag className="size-3.5" />
                  <span>الشريحة: {getPriceTierLabel(activeTier)}</span>
                  <kbd className="rounded border border-primary/30 bg-card px-1 py-0 text-[10px] font-bold text-foreground">
                    F6
                  </kbd>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={cart.length === 0}
                  className={cn(
                    "h-8 gap-1.5 rounded-md px-2.5 text-xs font-semibold shadow-2xs",
                    awaitingUnitDigit
                      ? "border-warning bg-warning-soft text-warning-foreground"
                      : "border-border bg-card text-foreground hover:border-primary/40",
                  )}
                  onClick={() =>
                    cycleLineUnitAt(selectedLineIndex >= 0 ? selectedLineIndex : 0, "next")
                  }
                  title="تحويل وحدة الصنف: اضغط F7 ثم رقم الصنف (1–9)، أو حدّد الصنف ثم F7"
                >
                  <span>{awaitingUnitDigit ? "اضغط رقم الصنف (1–9)" : "تحويل الوحدة"}</span>
                  <kbd className="rounded border border-border bg-background px-1 py-0 text-[10px] font-bold text-foreground">
                    F7
                  </kbd>
                </Button>
                <QuickServiceButton source="quick" disabled={isPosting} />
                <span className="h-4 w-px bg-border" aria-hidden="true" />
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 rounded-md border-info/40 bg-info-soft px-2.5 text-xs font-semibold text-info shadow-2xs hover:bg-info/20 hover:text-info"
                  onClick={() => setShowCalculator(true)}
                >
                  <Calculator className="size-3.5" />
                  حاسبة المبلغ
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 rounded-md border-warning/50 bg-warning-soft px-2.5 text-xs font-semibold text-warning-foreground shadow-2xs hover:bg-warning/25 hover:text-warning-foreground"
                  onClick={() => setShowHoldDialog(true)}
                  disabled={!heldCarts.length}
                >
                  <Receipt className="size-3.5" />
                  الفواتير المعلقة ({heldCarts.length})
                </Button>
              </div>
              <DirectPrintBar
                screen="quick"
                userId={session?.user.id}
                branding={extractDocumentBranding(settings, "فاتورة مبيعات")}
              />
            </>
          }
        />

        <main className="grid items-start gap-3 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:grid-cols-[20rem_minmax(0,1fr)] xl:grid-cols-[22rem_minmax(0,1fr)] lg:pb-0">
          {/* Side A (Start/Right in RTL): Dedicated Sticky Product Search & Results Pane */}
          <aside
            className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-primary/25 bg-card shadow-xs lg:sticky lg:top-16 lg:max-h-[calc(100dvh-10rem)]"
            aria-label="قائمة الأصناف"
          >
            <div className="space-y-2.5 border-b border-border bg-primary/5 p-3">
              <UnifiedSearchInput
                id="quick-barcode"
                inputRef={barcodeInputRef}
                ariaLabel="البحث عن صنف"
                value={searchQuery}
                onChange={setSearchQuery}
                onScanDetected={addScannedProduct}
                focusAfterScan={() => receivedInputRef.current?.focus()}
                showSuggestions={false}
                resultCount={matchingProducts.length}
                onEnterOrSelect={(product, q) => {
                  if (product) {
                    const ok = addToCart(product);
                    if (ok) {
                      setSearchQuery("");
                      if (paymentMethod !== "credit") {
                        requestAnimationFrame(() => receivedInputRef.current?.focus());
                      }
                    }
                  } else if (q) {
                    const matched = findByCode(products, q);
                    const matching = matchingProducts;
                    if (matched) {
                      const ok = addToCart(matched);
                      if (ok) {
                        setSearchQuery("");
                        if (paymentMethod !== "credit") {
                          requestAnimationFrame(() => receivedInputRef.current?.focus());
                        }
                      }
                    } else if (matching.length > 1) {
                      toast.error("اختر صنفاً من النتائج");
                    } else {
                      addScannedProduct(q);
                    }
                  }
                }}
                products={products}
                onSelectProduct={(product) => {
                  const ok = addToCart(product);
                  if (ok) {
                    setSearchQuery("");
                    if (paymentMethod !== "credit") {
                      requestAnimationFrame(() => receivedInputRef.current?.focus());
                    }
                  }
                  return ok;
                }}
                placeholder="ابحث بالاسم، الكود، أو امسح الباركود..."
              />
              <p className="text-[11px] text-muted-foreground">
                للمسح أثناء إدخال المبلغ اضبط الماسح لإرسال F8 قبل الرمز و Enter بعده.
              </p>

              <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-muted-foreground">
                <span>
                  <kbd className="rounded border border-border bg-card px-1 py-0.5 font-sans font-semibold text-foreground">
                    Enter
                  </kbd>{" "}
                  إضافة نتيجة
                </span>
                <span>
                  <kbd className="rounded border border-border bg-card px-1 py-0.5 font-sans font-semibold text-foreground">
                    F6
                  </kbd>{" "}
                  تبديل الشريحة
                </span>
                <span>
                  <kbd className="rounded border border-border bg-card px-1 py-0.5 font-sans font-semibold text-foreground">
                    F8
                  </kbd>{" "}
                  مسح سريع
                </span>
                <span>
                  <kbd className="rounded border border-border bg-card px-1 py-0.5 font-sans font-semibold text-foreground">
                    F9
                  </kbd>{" "}
                  ترحيل بدون طباعة
                </span>
              </div>
            </div>

            <div
              className="min-h-48 max-h-64 flex-1 divide-y divide-border/60 overflow-y-auto lg:max-h-none"
              aria-label="نتائج بحث الأصناف"
            >
              {orderedProducts.slice(0, 50).map((p) => {
                const stockVal =
                  canField("quantity") && !autoWarehouse ? qty(p.id, selectedWarehouse) : null;
                const tierPreviewPrice = resolveProductTierPrice(p, activeTier, p.unit).unitPrice;
                return (
                  <Button
                    key={p.id}
                    variant="ghost"
                    className="h-auto w-full justify-between gap-2 rounded-none px-3 py-2 text-start transition-colors hover:bg-primary/5"
                    onClick={() => {
                      if (addToCart(p)) setSearchQuery("");
                    }}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="truncate text-xs font-semibold text-foreground">{p.name}</div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        {p.code && <span className="tabular-nums">{p.code}</span>}
                        {stockVal !== null && (
                          <span
                            className={cn(
                              "rounded px-1.5 py-0 text-[10px] font-medium tabular-nums",
                              stockVal > 0
                                ? "bg-success-soft text-success"
                                : "bg-danger-soft text-destructive",
                            )}
                          >
                            المتوفر: {formatNumber(stockVal)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span dir="ltr" className="text-xs font-bold text-primary tabular-nums">
                        {formatMoney(tierPreviewPrice)}
                      </span>
                      <span className="flex size-5 items-center justify-center rounded bg-primary/10 text-primary">
                        <Plus className="size-3" />
                      </span>
                    </div>
                  </Button>
                );
              })}
              {matchingProducts.length === 0 && (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  لا توجد أصناف مطابقة
                </p>
              )}
            </div>
            {matchingProducts.length > 50 && (
              <p className="border-t border-border/60 bg-muted/20 px-3 py-1.5 text-[10px] text-muted-foreground">
                تظهر أول 50 نتيجة؛ ابحث لتضييق القائمة.
              </p>
            )}
          </aside>

          {/* Side B (End/Left in RTL): Customer + Cart + Compact 2-Column Checkout Card */}
          <div className="min-w-0 flex-1 space-y-3">
            {/* Compact Customer Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-secondary text-primary">
                  <Contact className="size-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-[10px] font-medium text-muted-foreground">العميل</div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                    <span className="truncate">{selectedCustomer?.name || "عميل نقدي"}</span>
                    {!selectedCustomer && (
                      <span className="shrink-0 text-[10px] font-medium text-muted-foreground">
                        (تلقائي)
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {selectedCustomer && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 text-muted-foreground hover:text-foreground"
                    onClick={() => setSelectedCustomer(null)}
                    aria-label="إزالة العميل"
                  >
                    <X className="size-3.5" />
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 shrink-0 rounded-md border-primary/35 bg-secondary px-2.5 text-xs font-semibold text-secondary-foreground shadow-2xs hover:bg-primary/15 hover:text-primary"
                  onClick={() => {
                    setCustomerQuery("");
                    setShowCustomerDialog(true);
                  }}
                >
                  <Contact className="size-3.5" />
                  تغيير العميل
                </Button>
              </div>
            </div>

            {/* Cart Section */}
            <section
              aria-label="أصناف البيع"
              className="overflow-hidden rounded-lg border border-border bg-card"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/25 px-3 py-2">
                <h2 className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-foreground">
                  <ShoppingCart className="size-4 text-primary" />
                  أصناف الفاتورة
                  <Badge variant="secondary" className="h-5 px-1.5 text-[11px] tabular-nums">
                    {cart.length}
                  </Badge>
                  {cart.length > 0 && (
                    <span
                      dir="ltr"
                      className="rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-bold text-primary tabular-nums"
                    >
                      {formatMoney(totals.total)}
                    </span>
                  )}
                </h2>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 rounded-md border-primary/35 bg-secondary px-2.5 text-xs font-semibold text-secondary-foreground shadow-2xs hover:bg-primary/15 hover:text-primary"
                    onClick={() => {
                      setSearchQuery("");
                      setShowProductDialog(true);
                    }}
                  >
                    <Plus className="size-3.5" />
                    اختيار صنف
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 rounded-md border-warning/50 bg-warning-soft px-2.5 text-xs font-semibold text-warning-foreground shadow-2xs hover:bg-warning/25 hover:text-warning-foreground"
                    onClick={holdCart}
                    disabled={!cart.length || Boolean(chosenReward)}
                  >
                    <ArrowLeftRight className="size-3.5" />
                    تعليق الفاتورة
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 rounded-md border-destructive/35 bg-danger-soft px-2.5 text-xs font-semibold text-destructive shadow-2xs hover:bg-destructive hover:text-destructive-foreground"
                    onClick={() => clearAll()}
                    disabled={!cart.length}
                  >
                    <Trash2 className="size-3.5" />
                    مسح الفاتورة
                  </Button>
                </div>
              </div>

              {!cart.length ? (
                <div className="flex min-h-40 flex-col items-center justify-center gap-2.5 px-4 py-8 text-center text-muted-foreground">
                  <ShoppingCart className="size-9 opacity-25" />
                  <p className="text-sm font-semibold text-foreground/80">
                    لا توجد أصناف في الفاتورة
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 rounded-md border-primary/35 bg-secondary px-3 text-xs font-semibold text-secondary-foreground hover:bg-primary/15 hover:text-primary"
                    onClick={() => {
                      setSearchQuery("");
                      setShowProductDialog(true);
                    }}
                  >
                    <Plus className="size-3.5" />
                    اختيار صنف
                  </Button>
                </div>
              ) : (
                <div className="divide-y divide-border/70">
                  {cart.map((item, index) => {
                    const effectiveItem = effectiveCart[index] ?? item;
                    const isNegotiatedLine =
                      negotiation.status === "adjusted" &&
                      (effectiveItem.price !== item.price || effectiveItem.tier !== item.tier);
                    const isSelected = item.id === selectedLineId;
                    return (
                      <article
                        key={item.id}
                        onClick={() => setSelectedLineId(item.id)}
                        aria-selected={isSelected}
                        className={cn(
                          "grid cursor-pointer items-center gap-3 px-3 py-2.5 transition-colors hover:bg-muted/15 sm:grid-cols-[minmax(0,1fr)_auto_auto]",
                          isSelected && "bg-primary/8 ring-1 ring-inset ring-primary/40",
                        )}
                      >
                        <div className="flex min-w-0 gap-2.5">
                          <span
                            className={cn(
                              "flex size-6 shrink-0 items-center justify-center rounded text-xs font-semibold tabular-nums",
                              isSelected
                                ? "bg-primary text-primary-foreground"
                                : awaitingUnitDigit && index < 9
                                  ? "bg-warning-soft text-warning-foreground ring-1 ring-warning"
                                  : "bg-muted text-muted-foreground",
                            )}
                          >
                            {index + 1}
                          </span>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                              <h3 className="text-sm font-semibold text-foreground">
                                {item.product.name}
                              </h3>
                              <span className="text-[11px] text-muted-foreground">
                                {item.product.code} · {item.unitName}
                              </span>
                              {effectiveItem.lineDiscountPct > 0 && (
                                <span className="text-[11px] font-medium text-success">
                                  خصم {effectiveItem.lineDiscountPct}%
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                              <SaleLineUnitPicker
                                product={item.product}
                                unitName={item.unitName}
                                extraUnits={units}
                                compact
                                onSelectUnit={(v) => applyLineUnit(item.id, v)}
                                onCycleUnit={() => cycleLineUnitAt(index, "next")}
                              />
                              <span className="inline-flex items-center gap-1">
                                <span>سعر الوحدة:</span>
                                {canAction("sales.override_price") ? (
                                  <Input
                                    type="number"
                                    step="0.01"
                                    min={getMinimumSalePrice(item.product, item.unitName)}
                                    value={effectiveItem.price}
                                    onChange={(e) => {
                                      const n = Number(e.target.value) || 0;
                                      updateLine(item.id, { price: n });
                                    }}
                                    className="h-7 w-20 px-1.5 text-center text-xs font-semibold tabular-nums"
                                    readOnly={!canAction("sales.override_price")}
                                  />
                                ) : (
                                  <b dir="ltr" className="text-foreground tabular-nums">
                                    {effectiveItem.price.toFixed(2)}
                                  </b>
                                )}
                                <span>ر.ي</span>
                              </span>
                              <SaleLineWarehouse
                                productName={item.product.name}
                                productId={item.product.id}
                                warehouseId={item.warehouseId}
                                warehouses={warehouses}
                                qty={qty}
                                canSeeQuantity={canField("quantity")}
                                onChange={(warehouseId) => updateLine(item.id, { warehouseId })}
                              />
                            </div>

                            <PriceTierHint
                              product={item.product}
                              currentPrice={effectiveItem.price}
                              activeTier={effectiveItem.tier}
                              factor={warehouseUnitFactor(item.product, item.unitName)}
                              adjustedByAmount={isNegotiatedLine}
                            />
                          </div>
                        </div>

                        <div className="flex h-8 w-fit items-center rounded-md border border-border bg-background">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-7 rounded-none hover:bg-danger-soft hover:text-destructive"
                            onClick={() => updateQty(item.id, -1)}
                            aria-label={`تقليل كمية ${item.product.name}`}
                            title="تقليل الكمية"
                          >
                            <Minus className="size-3.5" />
                          </Button>
                          <span className="w-8 text-center text-sm font-bold tabular-nums">
                            {item.qty}
                          </span>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-7 rounded-none hover:bg-success-soft hover:text-success"
                            onClick={() => updateQty(item.id, 1)}
                            aria-label={`زيادة كمية ${item.product.name}`}
                            title="زيادة الكمية"
                          >
                            <Plus className="size-3.5" />
                          </Button>
                        </div>

                        <div className="flex items-center justify-between gap-2 sm:justify-end">
                          <div className="text-end">
                            <div className="text-[10px] text-muted-foreground">إجمالي الصنف</div>
                            <div dir="ltr" className="text-sm font-bold text-primary tabular-nums">
                              {(
                                effectiveItem.price * effectiveItem.qty -
                                effectiveItem.lineDiscountYER
                              ).toFixed(2)}
                            </div>
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => removeItem(item.id)}
                            className="size-8 text-muted-foreground hover:bg-danger-soft hover:text-destructive"
                            aria-label={`حذف ${item.product.name}`}
                            title="حذف الصنف"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Loyalty Reward */}
            {loyalty && activeCustomerId && (
              <div className="space-y-2 rounded-lg border border-border bg-card p-3">
                <Label htmlFor="quick-reward" className="text-xs font-semibold">
                  مكافأة الولاء · الرصيد {Math.max(0, loyalty.balance)} نقطة
                </Label>
                <Select
                  value={chosenReward?.id ?? "none"}
                  onValueChange={(id) =>
                    setRewardChoice(id === "none" ? null : { id, customerId: activeCustomerId })
                  }
                >
                  <SelectTrigger id="quick-reward" className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">بدون مكافأة</SelectItem>
                    {loyalty.rewards.map((r) => (
                      <SelectItem key={r.id} value={r.id}>
                        {r.name} · {r.points_cost} نقطة
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {chosenReward && (
                  <p className="text-[11px] text-muted-foreground">
                    تحل المكافأة محل خصم الفاتورة اليدوي. تُخصم النقاط عند نجاح الترحيل.
                  </p>
                )}
              </div>
            )}

            {/* Collapsible Discount, Notes & Reference */}
            <details className="rounded-lg border border-border bg-card">
              <summary className="cursor-pointer select-none px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted/30">
                الخصم والملاحظات والمرجع
              </summary>
              <div className="grid grid-cols-1 gap-3 border-t border-border p-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label htmlFor="quick-discount" className="text-xs font-medium">
                    خصم على الفاتورة
                  </Label>
                  <div className="flex gap-1.5">
                    <Select
                      value={discountMode}
                      onValueChange={(value) => {
                        if (value === "percent" || value === "amount") setDiscountMode(value);
                      }}
                    >
                      <SelectTrigger className="h-9 w-20 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="percent">%</SelectItem>
                        <SelectItem value="amount">مبلغ</SelectItem>
                      </SelectContent>
                    </Select>
                    <Input
                      id="quick-discount"
                      type="number"
                      step={discountMode === "percent" ? "0.1" : "0.01"}
                      min="0"
                      max={discountMode === "percent" ? 100 : totals.subtotal - totals.discount}
                      value={discountMode === "percent" ? invoiceDiscountPct : invoiceDiscountYER}
                      onChange={(e) => {
                        const base = Math.max(0, totals.subtotal - totals.discount);
                        const val = Math.max(
                          0,
                          Math.min(
                            discountMode === "percent" ? 100 : base,
                            parseFloat(e.target.value) || 0,
                          ),
                        );
                        if (discountMode === "percent") {
                          setInvoiceDiscountPct(val);
                          setInvoiceDiscountYER(Math.round(((base * val) / 100) * 100) / 100);
                        } else {
                          setInvoiceDiscountYER(val);
                          setInvoiceDiscountPct(
                            base > 0 ? Math.round((val / base) * 100 * 100) / 100 : 0,
                          );
                        }
                      }}
                      className="h-9 flex-1 text-xs tabular-nums"
                    />
                    <Button
                      variant="outline"
                      size="icon"
                      className="size-9 shrink-0 border-destructive/35 bg-danger-soft text-destructive hover:bg-destructive hover:text-destructive-foreground"
                      onClick={() => {
                        setInvoiceDiscountPct(0);
                        setInvoiceDiscountYER(0);
                      }}
                      title="إزالة الخصم"
                    >
                      <X className="size-3.5" />
                    </Button>
                  </div>
                  {totals.invoiceDiscount > 0 && (
                    <p className="text-[11px] text-success tabular-nums">
                      خصم: {totals.invoiceDiscount.toFixed(2)} ({invoiceDiscountPct}%)
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="quick-reference" className="text-xs font-medium">
                    رقم المرجع
                  </Label>
                  <Input
                    id="quick-reference"
                    value={referenceNo}
                    onChange={(e) => setReferenceNo(e.target.value)}
                    placeholder="رقم مرجع (PO، عقد)..."
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="quick-notes" className="text-xs font-medium">
                    ملاحظات
                  </Label>
                  <Input
                    id="quick-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="ملاحظات..."
                    className="h-9 text-xs"
                  />
                </div>
              </div>
            </details>

            {/* Compact 2-Column Checkout Card directly below Cart */}
            <section
              className="grid gap-3.5 rounded-lg border border-border bg-card p-3.5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]"
              aria-label="إتمام البيع والدفع"
            >
              {/* Start Column: Totals & Optional Tax */}
              <div className="space-y-3">
                <SalesTotals
                  subtotal={displayTotals.subtotal}
                  discount={displayTotals.discount + displayTotals.invoiceDiscount}
                  tax={displayTotals.tax}
                  total={displayTotals.total}
                  count={cart.length}
                />

                <div className="space-y-2 border-t border-border/70 pt-2.5">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="quick-tax-enabled"
                      checked={taxEnabled}
                      onCheckedChange={(checked) => setTaxEnabled(checked === true)}
                    />
                    <Label htmlFor="quick-tax-enabled" className="text-xs font-medium">
                      إضافة ضريبة اختيارية
                    </Label>
                  </div>
                  {taxEnabled && (
                    <div className="flex items-center justify-between gap-2 rounded-md border border-border/70 bg-muted/20 px-2.5 py-1.5">
                      <Label htmlFor="quick-tax-rate" className="text-xs text-muted-foreground">
                        نسبة الضريبة (%)
                      </Label>
                      <div className="flex items-center gap-2">
                        <Input
                          id="quick-tax-rate"
                          type="number"
                          step="0.1"
                          min="0"
                          max="100"
                          value={taxRate}
                          onChange={(e) =>
                            setTaxRate(Math.max(0, Math.min(100, Number(e.target.value) || 0)))
                          }
                          className="h-7 w-16 bg-card px-1.5 text-center text-xs font-semibold tabular-nums"
                        />
                        <span
                          dir="ltr"
                          className="text-[11px] font-medium text-foreground tabular-nums"
                        >
                          {formatMoney(totals.tax)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* End Column: Colored Payment Tiles + Received + Action Buttons + Share Row */}
              <div className="space-y-2.5 md:border-s md:border-border/70 md:ps-3.5">
                <fieldset className="space-y-1.5">
                  <legend className="mb-1 text-xs font-semibold text-foreground">
                    طريقة الدفع
                  </legend>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PAYMENT_METHODS.map((m) => {
                      const active = paymentMethod === m.id;
                      const styleClass =
                        m.id === "cash"
                          ? active
                            ? "border-success bg-success-soft text-success ring-1 ring-success/40"
                            : "border-success/30 bg-card text-foreground hover:bg-success-soft/60"
                          : m.id === "card"
                            ? active
                              ? "border-primary bg-secondary text-primary ring-1 ring-primary/40"
                              : "border-primary/30 bg-card text-foreground hover:bg-secondary/70"
                            : m.id === "wallet"
                              ? active
                                ? "border-info bg-info-soft text-info ring-1 ring-info/40"
                                : "border-info/30 bg-card text-foreground hover:bg-info-soft/60"
                              : active
                                ? "border-warning bg-warning-soft text-warning-foreground ring-1 ring-warning/50"
                                : "border-warning/35 bg-card text-foreground hover:bg-warning-soft/60";
                      const iconClass =
                        m.id === "cash"
                          ? "text-success"
                          : m.id === "card"
                            ? "text-primary"
                            : m.id === "wallet"
                              ? "text-info"
                              : "text-warning-foreground";
                      return (
                        <Button
                          key={m.id}
                          variant="outline"
                          aria-pressed={active}
                          className={cn(
                            "h-8 justify-start gap-2 rounded-md px-2.5 text-xs font-semibold shadow-2xs transition-colors",
                            styleClass,
                          )}
                          onClick={() => setPaymentMethod(m.id)}
                        >
                          <m.icon className={cn("size-3.5 shrink-0", iconClass)} />
                          <span className="truncate">{m.name}</span>
                          {active && <CheckCircle2 className="ms-auto size-3.5 shrink-0" />}
                        </Button>
                      );
                    })}
                  </div>
                </fieldset>

                {paymentMethod !== "credit" ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="quick-received" className="text-xs font-medium">
                        المبلغ المستلم / ر.ي
                      </Label>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-6 rounded border-info/40 bg-info-soft px-2 text-[11px] font-semibold text-info hover:bg-info/20 hover:text-info"
                        onClick={() => setReceivedAmount(totals.total)}
                        disabled={!cart.length}
                      >
                        المبلغ كاملًا
                      </Button>
                    </div>
                    <div className="grid grid-cols-4 gap-1" aria-label="فئات نقدية سريعة">
                      {[500, 1000, 5000, 10000].map((amount) => (
                        <Button
                          key={amount}
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-6 rounded border-success/30 bg-success-soft/60 px-1 text-[10px] font-semibold text-success hover:bg-success-soft"
                          onClick={() =>
                            setReceivedAmount(
                              Math.round(((manualReceived ?? 0) + amount) * 100) / 100,
                            )
                          }
                        >
                          <span dir="ltr">+{amount.toLocaleString("en-US")}</span>
                        </Button>
                      ))}
                    </div>
                    <Input
                      id="quick-received"
                      ref={receivedInputRef}
                      type="number"
                      step="0.1"
                      min={cart.length ? negotiation.minTotal : 0}
                      value={manualReceived ?? ""}
                      onChange={(e) =>
                        setReceivedAmount(e.target.value === "" ? null : e.target.valueAsNumber)
                      }
                      onKeyDown={(e) => {
                        if (e.key !== "Enter" || e.repeat || e.nativeEvent.isComposing) return;
                        e.preventDefault();
                        void postSale(false);
                      }}
                      className="h-10 border-primary/35 text-center text-lg font-bold tabular-nums focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20"
                      placeholder={displayTotals.total.toFixed(2)}
                      autoComplete="off"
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
                    <div
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs font-semibold",
                        negotiation.status === "below_min" || change < 0
                          ? "bg-danger-soft text-destructive"
                          : "bg-success-soft text-success",
                      )}
                    >
                      <span>
                        {negotiation.status === "below_min"
                          ? "المبلغ أقل من أقل شريحة سعر"
                          : change < 0
                            ? "المبلغ الناقص"
                            : paymentMethod === "cash"
                              ? "الزيادة النقدية كدخل إضافي"
                              : "الزيادة كدخل إضافي"}
                      </span>
                      <span dir="ltr" className="tabular-nums">
                        {negotiation.status === "below_min"
                          ? negotiation.shortfallToMin.toFixed(2)
                          : Math.abs(change).toFixed(2)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1 rounded-md border border-warning/40 bg-warning-soft p-2.5 text-warning-foreground">
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <RotateCcw className="size-3.5" />
                      بيع آجل
                    </div>
                    <p className="text-xs">
                      {selectedCustomer ? selectedCustomer.name : "لم يتم اختيار عميل"}
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[1.4fr_1fr]">
                  <Button
                    className={cn(
                      "h-10 w-full rounded-md text-xs font-bold shadow-sm",
                      paymentMethod === "credit"
                        ? "bg-warning text-warning-foreground hover:bg-warning/90"
                        : "bg-success text-success-foreground hover:bg-success/90",
                    )}
                    onClick={() => postSale()}
                    disabled={isPosting || cart.length === 0 || !canSubmitPayment}
                  >
                    <CheckCircle2 className="size-4" />
                    {isPosting
                      ? "جارٍ إتمام البيع…"
                      : directPrint.config.autoPrint
                        ? paymentMethod === "credit"
                          ? "إتمام البيع الآجل وطباعة"
                          : "إتمام البيع وطباعة"
                        : paymentMethod === "credit"
                          ? "إتمام البيع الآجل"
                          : "إتمام البيع"}
                  </Button>
                  <Button
                    variant="outline"
                    className="h-10 w-full rounded-md border-primary/45 bg-secondary text-xs font-semibold text-primary shadow-2xs hover:bg-primary hover:text-primary-foreground"
                    onClick={() => postSale(false)}
                    disabled={isPosting || cart.length === 0 || !canSubmitPayment}
                    title="ترحيل الفاتورة بدون طباعة (F9)"
                    aria-keyshortcuts="F9"
                  >
                    <span>ترحيل الفاتورة بدون طباعة</span>
                    <kbd
                      aria-hidden="true"
                      className="ms-1 rounded border border-current/25 bg-background/60 px-1 py-0.5 font-mono text-[10px] leading-none"
                    >
                      F9
                    </kbd>
                  </Button>
                </div>

                {/* Compact Colored Post-Sale Share Row */}
                <div className="grid grid-cols-3 gap-1.5 border-t border-border/70 pt-2">
                  {lastInvoice ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 rounded-md border-success/40 bg-success-soft px-1 text-[11px] font-semibold text-success hover:bg-success/20 hover:text-success"
                      asChild
                    >
                      <a
                        href={buildWhatsAppUrl(lastInvoice.text)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`مشاركة الفاتورة #${lastInvoice.number} عبر واتساب`}
                      >
                        واتساب
                      </a>
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 rounded-md border-success/40 bg-success-soft px-1 text-[11px] font-semibold text-success"
                      disabled
                      aria-label="مشاركة الفاتورة عبر واتساب"
                    >
                      واتساب
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 rounded-md border-destructive/35 bg-danger-soft px-1 text-[11px] font-semibold text-destructive hover:bg-destructive/15 hover:text-destructive"
                    disabled={!lastInvoice || sharingPdf}
                    onClick={() => shareFile("pdf")}
                    aria-label="مشاركة أو تنزيل الفاتورة PDF"
                  >
                    {sharingPdf ? "جارٍ…" : "PDF"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 rounded-md border-accent-foreground/25 bg-accent px-1 text-[11px] font-semibold text-accent-foreground hover:bg-accent/80 hover:text-accent-foreground"
                    disabled={!lastInvoice || sharingPdf}
                    onClick={() => shareFile("image")}
                    aria-label="مشاركة أو تنزيل الفاتورة صورة"
                  >
                    صورة
                  </Button>
                </div>
              </div>
            </section>
          </div>
        </main>

        {cart.length > 0 && (
          <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t border-border bg-card/95 px-4 py-2.5 shadow-lg backdrop-blur lg:hidden">
            <div className="min-w-0">
              <div className="text-[11px] text-muted-foreground">الإجمالي ({cart.length} صنف)</div>
              <div dir="ltr" className="truncate text-start text-base font-bold tabular-nums">
                {formatMoney(displayTotals.total)}
              </div>
            </div>
            <Button
              size="default"
              className={cn(
                "shrink-0 px-5 font-semibold",
                paymentMethod === "credit"
                  ? "bg-warning text-warning-foreground hover:bg-warning/90"
                  : "bg-success text-success-foreground hover:bg-success/90",
              )}
              onClick={() => postSale()}
              disabled={isPosting || !canSubmitPayment}
            >
              <CheckCircle2 className="size-4" />
              {isPosting
                ? "جارٍ الحفظ…"
                : paymentMethod === "credit"
                  ? "إتمام الآجل"
                  : "إتمام البيع"}
            </Button>
          </div>
        )}
      </div>

      {/* Customer Dialog */}
      <Dialog open={showCustomerDialog} onOpenChange={setShowCustomerDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>اختر عميل</DialogTitle>
            <DialogDescription>العملاء</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 p-4">
            <Input
              aria-label="البحث عن عميل"
              placeholder="بحث عميل..."
              value={customerQuery}
              onChange={(e) => setCustomerQuery(e.target.value)}
            />
            <div className="max-h-64 overflow-y-auto space-y-1">
              <Button
                variant="outline"
                className="w-full justify-start"
                onClick={() => {
                  setSelectedCustomer(null);
                  setShowCustomerDialog(false);
                }}
              >
                <User className="me-2 size-4" /> نقدي (بدون عميل)
              </Button>
              {offline && (
                <p className="text-sm text-muted-foreground">
                  {missingOffline
                    ? "افتح شاشة المبيعات مع اتصال لحفظ قائمة العملاء."
                    : "الأرصدة من آخر تحديث على هذا الجهاز."}
                </p>
              )}
              {customers
                .filter((c) => c.name.toLowerCase().includes(customerQuery.toLowerCase()))
                .map((c) => (
                  <Button
                    key={c.id}
                    variant="outline"
                    className="w-full justify-start gap-3"
                    onClick={() => {
                      setSelectedCustomer(c);
                      setShowCustomerDialog(false);
                    }}
                  >
                    <div className="flex-1 text-right">
                      <div className="font-medium">{c.name}</div>
                      <div className="text-xs text-muted-foreground">
                        رصيد: {formatMoney(c.balance_yer || 0)}
                      </div>
                    </div>
                  </Button>
                ))}
            </div>
            <DialogFooter>
              {canAction("customers.manage") && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setShowCustomerDialog(false);
                    setShowNewCustomerDialog(true);
                  }}
                >
                  <UserPlus className="h-4 w-4" /> إضافة عميل جديد
                </Button>
              )}
              <Button variant="outline" onClick={() => setShowCustomerDialog(false)}>
                إلغاء
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      <NewSalesCustomerDialog
        key={session?.user.id}
        open={showNewCustomerDialog}
        onOpenChange={setShowNewCustomerDialog}
        onCreated={(customer) => {
          upsertCustomer(customer);
          setSelectedCustomer(customer);
        }}
      />

      {/* Product Dialog */}
      <Dialog open={showProductDialog} onOpenChange={setShowProductDialog}>
        <DialogContent className="max-w-3xl max-h-[80vh]">
          <DialogHeader>
            <DialogTitle>اختر صنف</DialogTitle>
            <DialogDescription>اكتب للبحث أو امسح باركود</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 p-4">
            <Input
              placeholder="بحث..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => handleProductSearch(e)}
              autoFocus
            />
            <BarcodeScanner
              onDetected={(code) => {
                const added = addScannedProduct(code);
                if (added) setShowProductDialog(false);
                return added;
              }}
              focusAfterScan={() => receivedInputRef.current?.focus()}
            />
            <div className="max-h-96 overflow-y-auto grid gap-2 sm:grid-cols-2">
              {orderedProducts.slice(0, 50).map((p) => (
                <Button
                  key={p.id}
                  variant="outline"
                  className="w-full min-h-20 justify-start gap-3 text-start"
                  onClick={() => {
                    if (addToCart(p)) {
                      setSearchQuery("");
                      setShowProductDialog(false);
                    }
                  }}
                >
                  <div className="flex-1 text-start">
                    <div className="font-medium">{p.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {p.code} • {p.price.toFixed(2)} ر.ي
                    </div>
                  </div>
                  {canField("quantity") && !autoWarehouse && (
                    <Badge variant="secondary">{formatNumber(qty(p.id, selectedWarehouse))}</Badge>
                  )}
                </Button>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Calculator Dialog */}
      <Dialog open={showCalculator} onOpenChange={setShowCalculator}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>آلة حاسبة</DialogTitle>
          </DialogHeader>
          <div className="p-4 space-y-2">
            <Input
              value={calculatorValue}
              onChange={(e) => setCalculatorValue(e.target.value)}
              readOnly
              className="text-2xl text-right font-bold"
            />
            <div className="grid grid-cols-4 gap-2">
              {[
                "7",
                "8",
                "9",
                "⌫",
                "4",
                "5",
                "6",
                "C",
                "1",
                "2",
                "3",
                "00",
                "0",
                ".",
                "=",
                "Enter",
              ].map((k, i) => (
                <Button
                  key={i}
                  className="h-12"
                  variant={["⌫", "C", "=", "Enter"].includes(k) ? "default" : "outline"}
                  onClick={() => {
                    if (k === "⌫") setCalculatorValue((prev) => prev.slice(0, -1));
                    else if (k === "C") setCalculatorValue("");
                    else if (k === "=" || k === "Enter") applyCalculator();
                    else addCalculatorValue(k);
                  }}
                >
                  {k}
                </Button>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Held Carts Dialog */}
      <Dialog open={showHoldDialog} onOpenChange={setShowHoldDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>الفواتير المعلقة ({heldCarts.length})</DialogTitle>
          </DialogHeader>
          <div className="p-4 space-y-2 max-h-96 overflow-y-auto">
            {heldCarts.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">لا توجد فواتير معلقة</p>
            ) : (
              heldCarts.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between p-3 bg-card border rounded"
                >
                  <div>
                    <div className="font-medium">#{h.id.slice(0, 8)}</div>
                    <div className="text-sm text-muted-foreground">
                      {customers.find((c) => c.id === h.customer?.id)?.name || "نقدي"} •{" "}
                      {formatMoney(h.total)}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {formatSystemDate(h.createdAt, tz, "datetime")}
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <Button
                      size="sm"
                      onClick={() => {
                        if (restoreHeld(h.id)) setShowHoldDialog(false);
                      }}
                    >
                      استرجاع
                    </Button>
                    <Button size="sm" variant="destructive" onClick={() => deleteHeld(h.id)}>
                      حذف
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </AppShell>
  );
}

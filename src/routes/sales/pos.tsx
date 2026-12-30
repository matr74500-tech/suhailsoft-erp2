import { useConfirmDialog } from "@/components/ConfirmDialog";
import { useScannerSettings } from "@/hooks/use-scanner-settings";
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
import { SaleLineUnitPicker } from "@/components/sales/SaleLineUnitPicker";
import { useActiveSaleOwner } from "@/hooks/use-active-sale-owner";
import { useUnconfirmedSales } from "@/hooks/use-unconfirmed-sales";
import { UnconfirmedSalesNotice } from "@/components/UnconfirmedSalesNotice";
import { SaleLineWarehouse } from "@/components/SaleLineWarehouse";
import { PriceTierHint } from "@/components/PriceTierHint";
import { CalculatorPad, CustomerSelector } from "@/components/sales/PosHelpers";
import { NewSalesCustomerDialog } from "@/components/NewSalesCustomerDialog";
import { usePrefixedBarcode } from "@/hooks/use-prefixed-barcode";
import { useAutoFocusSearch } from "@/hooks/use-auto-focus-search";
import { shareInvoicePdf, type InvoicePdfData } from "@/lib/invoice-pdf";
import { shareInvoiceImage } from "@/lib/invoice-image";
import { invoiceLocation } from "@/lib/invoice-location";
import { catalogMatcher } from "@/lib/catalog-search";
import { useHeldCarts } from "@/hooks/use-held-carts";
import { availableProductsFirst } from "@/lib/sales-product-order";
import { todayISO, useSystemTimezone } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { UnifiedSearchInput } from "@/components/UnifiedSearchInput";

import { useSalesCustomers, type SalesCustomer as Customer } from "@/hooks/use-sales-customers";
import {
  singleSalePayment,
  splitSalePayments,
  postSaleDocument,
  SalePostingOutcomeUnknownError,
  queueNewSale,
  saveSaleDraft,
} from "@/lib/sales-documents";
import { shareTextOrFile } from "@/lib/share";
import { buildDocumentShareText, extractDocumentBranding } from "@/lib/document-branding";
import {
  buildStyledThermalReceiptHtml,
  executeDirectPrint,
  useScreenDirectPrint,
} from "@/lib/direct-print";
import { DirectPrintBar } from "@/components/sales/DirectPrintBar";
import { useState, useEffect, useRef, useCallback, useMemo, useEffectEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  ShoppingCart,
  Search,
  X,
  Plus,
  Minus,
  Printer,
  CheckCircle2,
  AlertTriangle,
  UserPlus,
  Contact,
  CreditCard,
  Wallet,
  Smartphone,
  RotateCcw,
  Clock,
  Loader2,
  Wifi,
  WifiOff,
  Calculator,
  Receipt,
  Package,
  Tag,
  Barcode,
  ArrowLeftRight,
  LogOut,
  Menu,
  ChevronLeft,
  ChevronRight,
  Grid,
  List,
  Settings,
  User,
  Bell,
  Contrast,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { SalesDocumentHeader } from "@/components/SalesWorkspace";
import { QuickServiceButton } from "@/components/services/ServiceOrderForm";
import { useInventory, type Product } from "@/hooks/use-inventory";
import { useAuth } from "@/lib/use-auth";
import { useUiTheme } from "@/hooks/use-ui-theme";
import { findByCode, getMinimumSalePrice, PRICE_TIERS, type PriceKey } from "@/lib/inventory-utils";
import {
  cyclePriceTier,
  getPriceTierLabel,
  negotiateCartFromReceivedAmount,
  resolveProductTierPrice,
} from "@/lib/price-tier";
import { isContactPickerSupported, pickPhoneContact } from "@/lib/contacts";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { enqueueRpc, isTransientNetworkError } from "@/lib/offline/rpc-queue";
import { getPrivateSnapshot, savePrivateSnapshot } from "@/lib/offline/inventory-cache";
import { getWhatsAppSettings, notifySalePosted } from "@/lib/whatsapp-notifications";
import { getEmailSMSSettings, notifySalePostedEmailSMS } from "@/lib/email-sms-notifications";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
} from "@/components/ui/command";
import { cn, errorMessage } from "@/lib/utils";
import { uniqueChannelName } from "@/lib/realtime";

export const Route = createFileRoute("/sales/pos")({
  head: () => ({
    meta: [
      { title: "نقطة البيع السريعة | نظام المخزون الذكي" },
      {
        name: "description",
        content: "نقطة بيع محسنة للشاشات اللمسية - سريعة، باللمس، بدون لوحة مفاتيح",
      },

      { property: "og:title", content: "نقطة البيع السريعة | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "نقطة بيع محسنة للشاشات اللمسية - سريعة، باللمس، بدون لوحة مفاتيح",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: POSPage,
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
  lineDiscountYER: number;
  lineTaxYER: number;
  note: string;
};

type SplitPayment = { id: string; method: string; amount: number };

type SalesInvoice = Tables<"sales_invoices">;

const PAYMENT_METHODS = [
  { id: "cash", name: "نقدي", icon: Wallet, color: "bg-success", text: "text-success" },
  { id: "card", name: "بطاقة", icon: CreditCard, color: "bg-primary", text: "text-primary" },
  {
    id: "wallet",
    name: "محفظة",
    icon: Smartphone,
    color: "bg-info",
    text: "text-info",
  },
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

function calculateLineTax(price: number, quantity: number, discount: number, rate: number) {
  return Math.round(Math.max(0, price * quantity - discount) * (rate / 100) * 100) / 100;
}

function POSPage() {
  const { session } = useAuth();
  return <POSScreen key={session?.user.id ?? "anonymous"} />;
}

function POSScreen() {
  const { canPage, canAction, canField, session } = useAuth();
  const directPrint = useScreenDirectPrint("pos", session?.user.id);
  const unconfirmed = useUnconfirmedSales(session?.user.id);
  const isCurrentSaleOwner = useActiveSaleOwner(session?.user.id);
  const user = session?.user;
  const { setting: theme } = useUiTheme();
  const tz = useSystemTimezone();
  const { confirmAction, confirmDialog } = useConfirmDialog();
  const [productPage, setProductPage] = useState(1);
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
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [warehouseChoice, setWarehouseChoice] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const customerLookup = useSalesCustomers();
  const [customerChoice, setSelectedCustomer] = useState<Customer | null | undefined>();
  const [paymentMethod, setPaymentMethod] = useState<string>("cash");
  const [paymentReference, setPaymentReference] = useState("");
  const [walletOptions, setWalletOptions] = useState<{ id: string; name: string }[]>([]);
  const [splitMode, setSplitMode] = useState(false);
  const [splitPayments, setSplitPayments] = useState<SplitPayment[]>([]);
  const [lastInvoice, setLastInvoice] = useState<{
    pdf: InvoicePdfData;
    locations: { full: string | null; basic: string | null }[];
  } | null>(null);
  const [sharingInvoice, setSharingInvoice] = useState(false);
  const [taxRate, setTaxRate] = useState(0);
  const [activeTier, setActiveTier] = useState<PriceKey>("price");
  const [enteredAmount, setReceivedAmount] = useState<number | null>(null);
  const [showPayment, setShowPayment] = useState(false);
  const [isPosting, setIsPosting] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const [heldCarts, setHeldCarts] = useHeldCarts<{
    id: string;
    cart: CartItem[];
    customer: Customer | null;
    createdAt: string;
    taxRate: number;
    warehouseId?: string;
    paymentMethod?: string;
    splitMode?: boolean;
    splits?: SplitPayment[];
    received?: number | null;
  }>(session?.user.id, "pos");
  const [showHoldDialog, setShowHoldDialog] = useState(false);
  const [showCustomerDialog, setShowCustomerDialog] = useState(false);
  const [showNewCustomerDialog, setShowNewCustomerDialog] = useState(false);
  const [showCalculator, setShowCalculator] = useState(false);
  const [showMultiplierDialog, setShowMultiplierDialog] = useState(false);
  const [multiplierInput, setMultiplierInput] = useState("1");
  const [highContrast, setHighContrast] = useState(false);
  const [density, setDensity] = useState<"compact" | "comfortable" | "spacious">("comfortable");

  const searchInputRef = useRef<HTMLInputElement>(null);
  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const receivedInputRef = useRef<HTMLInputElement>(null);
  const postingRef = useRef(false);

  const {
    products,
    units = [],
    categories,
    settings,
    loading: isLoading,
    qty,
    warehouses,
    exchangeRates,
    shelfStock,
    reload,
  } = useInventory();
  useEffect(() => {
    setCart((items) =>
      items.map((item) => {
        const product = products.find((entry) => entry.id === item.product.id);
        if (!product) return item;
        const previousPrice =
          Number(item.product[item.tier]) * warehouseUnitFactor(item.product, item.unitName);
        const updatedPrice =
          Number(product[item.tier]) * warehouseUnitFactor(product, item.unitName);
        const price =
          Number.isFinite(previousPrice) &&
          item.price === previousPrice &&
          Number.isFinite(updatedPrice)
            ? updatedPrice
            : item.price;
        return {
          ...item,
          product,
          price,
          lineTaxYER: calculateLineTax(price, item.qty, item.lineDiscountYER || 0, taxRate),
        };
      }),
    );
  }, [products, taxRate]);
  const configuredSale = useSaleSettings(session?.user.id);
  const {
    customer: selectedCustomer,
    warehouse: selectedWarehouse,
    requiresCustomer,
    requiresWarehouse,
  } = resolveSaleSettings(
    configuredSale,
    "quick",
    customerLookup.customers,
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
  useEffect(() => {
    const update = () => setOfflineMode(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const filteredProducts = useMemo(() => {
    const match = catalogMatcher(products, searchQuery);
    const matches = products.filter(
      (p) => (selectedCategory === "all" || p.category_id === selectedCategory) && match(p),
    );
    return availableProductsFirst(matches, (product) =>
      autoWarehouse
        ? Boolean(pickWarehouse(product.id, warehouseUnitFactor(product, product.unit)))
        : Boolean(selectedWarehouse) && qty(product.id, selectedWarehouse) > 0,
    );
  }, [
    products,
    selectedCategory,
    searchQuery,
    qty,
    selectedWarehouse,
    autoWarehouse,
    pickWarehouse,
  ]);
  const pageSize = 48;
  const pageCount = Math.max(1, Math.ceil(filteredProducts.length / pageSize));
  const page = Math.min(productPage, pageCount);
  const visibleProducts = filteredProducts.slice((page - 1) * pageSize, page * pageSize);

  const totals = useMemo(() => {
    const subtotal = cart.reduce((s, i) => s + i.qty * i.price, 0);
    const discount = cart.reduce((s, i) => s + (i.lineDiscountYER || 0), 0);
    const taxable = subtotal - discount;
    const tax = cart.reduce((s, i) => s + (i.lineTaxYER || 0), 0);
    const total = taxable + tax;
    return { subtotal, discount, taxable, tax, total };
  }, [cart]);

  useEffect(() => {
    setCart((c) =>
      c.map((item) => ({
        ...item,
        lineTaxYER: calculateLineTax(item.price, item.qty, item.lineDiscountYER || 0, taxRate),
      })),
    );
  }, [taxRate]);

  const canOverridePrice = canAction("sales.override_price");
  const negotiation = useMemo(
    () =>
      negotiateCartFromReceivedAmount(cart, {
        receivedAmount: !splitMode && paymentMethod !== "credit" ? enteredAmount : null,
        onCredit: paymentMethod === "credit" || splitMode,
        canOverridePrice,
        taxMode: "line",
        taxRate,
      }),
    [cart, splitMode, paymentMethod, enteredAmount, canOverridePrice, taxRate],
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
              lineTaxYER: negotiatedLine.lineTaxYER,
            };
          })
        : cart,
    [cart, negotiation],
  );

  const negotiatedTierSummary = useMemo(() => {
    if (negotiation.status !== "adjusted") return "";
    return Array.from(new Set(negotiation.lines.map((line) => line.tierLabel))).join(" / ");
  }, [negotiation]);

  const receivedAmount = enteredAmount ?? displayTotals.total;
  const change = receivedAmount - displayTotals.total;
  const splitTotal = splitPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const splitRemaining = Math.round((displayTotals.total - splitTotal) * 100) / 100;
  const splitBalanced =
    splitRemaining <= 0 && splitPayments.every((p) => Number.isFinite(p.amount) && p.amount >= 0);
  const canSubmitPayment =
    paymentMethod === "credit" ||
    (splitMode
      ? splitBalanced
      : negotiation.status !== "below_min" && receivedAmount + 0.0001 >= displayTotals.total);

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

  function addToCart(product: Product, quantity = 1, priceOverride?: number) {
    const warehouseId = autoWarehouse
      ? pickWarehouse(product.id, quantity * warehouseUnitFactor(product, product.unit))
      : selectedWarehouse;
    if (!warehouseId && autoWarehouse) {
      toast.error("لا يوجد مستودع لديه رصيد يكفي الكمية المطلوبة");
      return false;
    }
    if (!warehouseId) {
      toast.error("اختر مستودعاً أولاً");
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
        i.warehouseId === warehouseId &&
        i.unitName === product.unit &&
        i.tier === tier,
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
                lineTaxYER: calculateLineTax(
                  item.price,
                  newQty,
                  item.lineDiscountYER || 0,
                  taxRate,
                ),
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
          warehouseId,
          unitName: product.unit,
          bonusQty: 0,
          lineDiscountYER: 0,
          lineTaxYER: calculateLineTax(price, quantity, 0, taxRate),
          note: "",
        },
      ]);
    }
    toast.success(`أضيف ${product.name} × ${quantity}`);
    return true;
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
          lineTaxYER: calculateLineTax(item.price, newQty, item.lineDiscountYER || 0, taxRate),
        };
      }),
    );
  }

  function removeFromCart(id: string) {
    setCart((c) => c.filter((item) => item.id !== id));
  }

  async function clearCart() {
    if (cart.length === 0) return;
    if (
      await confirmAction({
        title: "مسح السلة بالكامل؟",
        description: "سيتم حذف جميع الأصناف الحالية والعودة لسلة فارغة.",
        confirmLabel: "مسح السلة",
        variant: "destructive",
      })
    ) {
      setCart([]);
      setSelectedCustomer(null);
      setReceivedAmount(null);
      setPaymentReference("");
      setShowPayment(false);
    }
  }

  function holdCart() {
    if (postingRef.current) return;
    if (cart.length === 0) {
      toast.error("السلة فارغة");
      return;
    }
    const held = {
      id: crypto.randomUUID(),
      cart: [...cart],
      customer: selectedCustomer,
      createdAt: new Date().toISOString(),
    };
    if (
      !setHeldCarts([
        {
          ...held,
          taxRate,
          warehouseId: selectedWarehouse,
          paymentMethod,
          splitMode,
          splits: splitPayments,
          received: enteredAmount,
        },
        ...heldCarts,
      ])
    )
      return;
    setSplitMode(false);
    setSplitPayments([]);
    setPaymentMethod("cash");
    setPaymentReference("");
    setCart([]);
    setSelectedCustomer(null);
    setReceivedAmount(null);
    setShowPayment(false);
    toast.success("تم تعليق الفاتورة");
  }

  function recallCart(held: (typeof heldCarts)[0]) {
    if (cart.length || postingRef.current) {
      toast.error("علّق الفاتورة الحالية أو امسحها قبل الاسترجاع");
      return false;
    }
    const customer = customerLookup.customers.find((c) => c.id === held.customer?.id) ?? null;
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
    setTaxRate(held.taxRate);
    setWarehouseChoice(held.warehouseId || held.cart[0]?.warehouseId || "");
    setPaymentMethod(held.paymentMethod ?? "cash");
    setSplitMode(Boolean(held.splitMode));
    setSplitPayments(held.splits ?? []);
    setReceivedAmount(held.received ?? null);
    setSelectedCustomer(customer);

    toast.success("تم استرجاع الفاتورة المعلقة");
    return true;
  }

  async function shareLastInvoice(kind: "pdf" | "image" | "text") {
    if (!lastInvoice || sharingInvoice) return;
    setSharingInvoice(true);
    try {
      if (kind === "text") {
        const branding = extractDocumentBranding(settings, "فاتورة مبيعات");
        const result = await shareTextOrFile({
          title: `فاتورة ${lastInvoice.pdf.number}`,
          text: buildDocumentShareText(
            `فاتورة مبيعات #${lastInvoice.pdf.number}`,
            [
              `العميل: ${lastInvoice.pdf.customer}`,
              ...lastInvoice.pdf.items.map(
                (i) => `${i.name} × ${i.quantity} = ${i.total.toFixed(2)}`,
              ),
              `الإجمالي: ${lastInvoice.pdf.total.toFixed(2)}`,
            ],
            branding,
          ),
        });
        if (result === "shared") toast.success("تمت مشاركة الفاتورة");
        else if (result === "copied") toast.success("تم نسخ الفاتورة");
        else toast.info("تم تجهيز الفاتورة للمشاركة");
        return;
      }
      const showLocation = canField("shelf");
      const invoice: InvoicePdfData = {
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
      const result = await (kind === "pdf" ? shareInvoicePdf(invoice) : shareInvoiceImage(invoice));
      if (result === "downloaded") toast.info("تم تنزيل الفاتورة؛ يمكنك إرفاقها في واتساب");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر تجهيز الفاتورة");
    } finally {
      setSharingInvoice(false);
    }
  }

  async function postSale(printAfterPosting = directPrint.config.autoPrint) {
    if (unconfirmed.invoiceIds.length) {
      toast.error("تحقق من الفواتير التي لم تُؤكد قبل ترحيل بيع جديد");
      return;
    }
    if (postingRef.current) return;
    if (!canAction("sales.post")) {
      toast.error("غير مصرح بالترحيل");
      return;
    }
    if (splitMode && !navigator.onLine) {
      toast.error("الدفع المقسّم يحتاج اتصالًا بالإنترنت. بقيت السلة كما هي.");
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
    if (!splitMode && paymentMethod !== "credit" && negotiation.status === "below_min") {
      toast.error(`المبلغ المستلم أقل من أقل شريحة سعر متاحة (${negotiation.minTotal.toFixed(2)})`);
      return;
    }
    if (!splitMode && paymentMethod !== "credit" && receivedAmount + 0.0001 < displayTotals.total) {
      toast.error(
        `المبلغ المستلم أقل من الإجمالي؛ المتبقي ${(displayTotals.total - receivedAmount).toFixed(2)}`,
      );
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
        paymentMethod: splitMode ? "mixed" : paymentMethod,
        onCredit: splitMode ? false : paymentMethod === "credit",
        affectsDrawer: splitMode
          ? splitPayments.some((p) => p.method === "cash" && p.amount > 0)
          : paymentMethod === "cash",
        receivedAmountYer: splitMode
          ? splitTotal
          : paymentMethod !== "credit"
            ? receivedAmount
            : undefined,
        walletId: walletOptions.find((w) => w.name === paymentMethod)?.id,
        notes: [
          splitMode ? `POS - mixed split payment` : `POS - ${paymentMethod}`,
          paymentReference.trim() ? `مرجع: ${paymentReference.trim()}` : "",
        ]
          .filter(Boolean)
          .join(" · "),
        referenceNo: paymentReference.trim() || null,
        // The tax is already included in each line; do not charge it again on the header.
        headerTaxYer: 0,
        lines: effectiveCart.map((item) => ({
          productId: item.product.id,
          quantity: item.qty,
          unitPriceYer: item.price,
          tier: item.tier,
          warehouseId: item.warehouseId,
          unitName: item.unitName,
          bonusQty: item.bonusQty,
          lineDiscountYer: item.lineDiscountYER,
          lineTaxYer: item.lineTaxYER,
          note: item.note,
        })),
      };
      if (!navigator.onLine) {
        const rate = Number(exchangeRates.find((row) => row.currency_code === "YER")?.rate_to_yer);
        await queueNewSale(draft, rate, session?.user.id);
        if (!isCurrentSaleOwner()) return;
        setLastInvoice(null);
        toast.info("حُفظ البيع على هذا الجهاز؛ سيُرحّل عند عودة الاتصال");
      } else {
        const invoice = await saveSaleDraft(draft);
        if (!isCurrentSaleOwner()) return;
        const invoiceNumber = invoice.number;
        const posted = await postSaleDocument(
          invoice.id,
          splitMode
            ? splitSalePayments(splitPayments, walletOptions, invoice.paidAmount, invoice.rateToYer)
            : singleSalePayment(draft, invoice.paidAmount),
          session?.user.id,
        );
        if (!isCurrentSaleOwner()) return;
        if (posted === "queued") {
          setLastInvoice(null);
          toast.info("لم يتأكد ترحيل الفاتورة؛ حُفظ طلب المزامنة");
        } else {
          toast.success(`تم البيع - فاتورة #${invoiceNumber}`);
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
          setLastInvoice({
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
                number: String(invoiceNumber),
                date: new Date().toLocaleString("en-GB"),
                documentTitle: "فاتورة مبيعات",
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
                        : paymentMethod === "credit"
                          ? "آجل"
                          : paymentMethod,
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
          if (printAfterPosting) printReceipt(invoice.id, invoiceNumber);
          await reload();
        }
      }
      setCart([]);
      setSelectedCustomer(undefined);
      setReceivedAmount(null);
      setShowPayment(false);
      setPaymentMethod("cash");
      setPaymentReference("");
      setSplitMode(false);
      setSplitPayments([]);
    } catch (e: unknown) {
      if (e instanceof SalePostingOutcomeUnknownError) unconfirmed.mark(e.invoiceId);
      if (!isCurrentSaleOwner()) return;
      toast.error(errorMessage(e) || "فشل الترحيل");
    } finally {
      postingRef.current = false;
      setIsPosting(false);
    }
  }

  function printReceipt(_invoiceId: string, number: string) {
    const branding = extractDocumentBranding(settings, "فاتورة مبيعات");
    const payLabel =
      paymentMethod === "cash"
        ? "نقدي"
        : paymentMethod === "card"
          ? "بطاقة"
          : paymentMethod === "wallet"
            ? "محفظة"
            : paymentMethod === "credit"
              ? "آجل"
              : paymentMethod;
    const paymentLines =
      splitMode && splitRemaining >= 0
        ? splitPayments
            .filter((p) => Number(p.amount) > 0)
            .map((p) => ({ label: p.method, value: (Number(p.amount) || 0).toFixed(2) }))
        : [
            {
              label: payLabel,
              value: paymentMethod === "credit" ? "0.00" : displayTotals.total.toFixed(2),
            },
            ...(paymentMethod === "cash"
              ? [{ label: "المدفوع للفاتورة", value: displayTotals.total.toFixed(2) }]
              : []),
          ];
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
      note: i.note || null,
    }));
    const receiptHtml = buildStyledThermalReceiptHtml(
      {
        title: "فاتورة مبيعات",
        number,
        customer: selectedCustomer?.name || "نقدي",
        branding,
        items,
        totals: [
          { label: "المجموع", value: displayTotals.subtotal.toFixed(2) },
          ...(displayTotals.discount > 0
            ? [{ label: "الخصم", value: `-${displayTotals.discount.toFixed(2)}` }]
            : []),
          { label: `ضريبة (${taxRate}%)`, value: displayTotals.tax.toFixed(2) },
          { label: "الإجمالي", value: displayTotals.total.toFixed(2), bold: true },
        ],
        paymentLines,
      },
      directPrint.config,
      session?.user.email?.split("@")[0] ?? null,
    );
    void executeDirectPrint({
      config: directPrint.config,
      html: receiptHtml,
      escPos: {
        shopName: branding.businessName,
        title: "POS Sale",
        number,
        customer: selectedCustomer?.name || "Cash",
        lines: items.map((i) => ({ name: i.name, qty: i.quantity, total: i.total })),
        totalLabel: "Total",
        totalValue: displayTotals.total.toFixed(2),
        footer: directPrint.config.footerNote || branding.marketingSlogan || "Thank you",
      },
      onPopupBlocked: () =>
        toast.error("تعذر فتح نافذة الطباعة؛ السماح بالنوافذ المنبثقة لهذا الموقع"),
    });
  }

  const scanMode = useScannerSettings("/sales");

  function handleBarcodeScan(code: string) {
    const mode = scanMode();
    if (mode === "handled") return false;
    if (mode === "search") {
      setSearchQuery(code);
      return false;
    }
    const product = findByCode(products, code);
    let focusAmount = false;
    if (product) {
      focusAmount = addToCart(product) && paymentMethod !== "credit";
      if (focusAmount) requestAnimationFrame(() => receivedInputRef.current?.focus());
    } else toast.error("صنف غير موجود");
    if (barcodeInputRef.current) barcodeInputRef.current.value = "";
    return focusAmount;
  }

  usePrefixedBarcode(
    !showCustomerDialog && !showNewCustomerDialog && !showCalculator && !showHoldDialog,
    [barcodeInputRef, receivedInputRef],
    handleBarcodeScan,
  );

  useAutoFocusSearch({
    enabled:
      !showCustomerDialog &&
      !showNewCustomerDialog &&
      !showCalculator &&
      !showHoldDialog &&
      !showMultiplierDialog &&
      !showPayment,
    inputRef: barcodeInputRef,
    value: searchQuery,
    onChange: (val) => {
      setSearchQuery(val);
      setProductPage(1);
    },
    ignoredKeys: ["*"],
    onF8Scan: (code) => {
      void handleBarcodeScan(code);
    },
  });

  const selectedLineIndex = useMemo(
    () => cart.findIndex((item) => item.id === selectedLineId),
    [cart, selectedLineId],
  );

  function applyLineUnit(lineId: string, nextUnitName: string) {
    const target = cart.find((item) => item.id === lineId);
    if (!target) return;
    const resolved = resolvePriceForUnit(target.product, target.tier, nextUnitName, units);
    const updated = {
      ...target,
      unitName: resolved.unitName,
      tier: resolved.tier,
      price: resolved.price,
      lineTaxYER: calculateLineTax(
        resolved.price,
        target.qty,
        target.lineDiscountYER || 0,
        taxRate,
      ),
    };
    if (canField("quantity") && !canIncreaseSaleReservation(target, updated, cart, qty)) {
      toast.error("رصيد المستودع لا يكفي للكمية والوحدة المختارتين");
      return;
    }
    setCart((c) => c.map((i) => (i.id === lineId ? updated : i)));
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
    enabled:
      !showCustomerDialog &&
      !showNewCustomerDialog &&
      !showCalculator &&
      !showHoldDialog &&
      !showMultiplierDialog &&
      !showPayment,
    lineCount: cart.length,
    selectedIndex: selectedLineIndex,
    onCycleLine: cycleLineUnitAt,
  });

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
          lineTaxYER: calculateLineTax(
            resolved.unitPrice,
            item.qty,
            item.lineDiscountYER || 0,
            taxRate,
          ),
        };
      }),
    );
    toast.info(`شريحة السعر: ${getPriceTierLabel(nextTier)}`);
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (e.target instanceof Element && e.target.closest("[data-service-order-dialog]")) return;
    if (e.key === "F6") {
      if (showCustomerDialog || showNewCustomerDialog || showCalculator || showHoldDialog) return;
      e.preventDefault();
      switchPriceTier(e.shiftKey ? "prev" : "next");
      return;
    }
    if (e.key === "F9" && !e.repeat && !e.isComposing) {
      if (
        showCustomerDialog ||
        showNewCustomerDialog ||
        showCalculator ||
        showHoldDialog ||
        document.querySelector('[role="dialog"], [role="alertdialog"]')
      ) {
        return;
      }
      e.preventDefault();
      if (!isPosting && cart.length > 0) void postSale(false);
      return;
    }
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    switch (e.key) {
      case "F1":
        e.preventDefault();
        setShowCustomerDialog(true);
        break;
      case "F2":
        e.preventDefault();
        barcodeInputRef.current?.focus();
        break;
      case "F3":
        e.preventDefault();
        setShowPayment(true);
        break;
      case "F4":
        e.preventDefault();
        holdCart();
        break;
      case "F5":
        e.preventDefault();
        postSale();
        break;
      case "Escape":
        e.preventDefault();
        void clearCart();
        break;
      case "*":
        e.preventDefault();
        openQtyMultiplier();
        break;
    }
  }

  const handleKeyDownEvent = useEffectEvent(handleKeyDown);
  useEffect(() => {
    window.addEventListener("keydown", handleKeyDownEvent);
    return () => window.removeEventListener("keydown", handleKeyDownEvent);
  }, [handleKeyDownEvent]);

  function openQtyMultiplier() {
    setMultiplierInput("1");
    setShowMultiplierDialog(true);
  }

  function applyQtyMultiplier() {
    const n = Number(multiplierInput);
    if (!Number.isFinite(n) || n <= 0) {
      toast.error("أدخل مضرب كمية صالحاً أكبر من صفر");
      return;
    }
    (window as Window & { _pendingMultiplier?: number })._pendingMultiplier = n;
    setShowMultiplierDialog(false);
    toast.info(`المضرب: ×${n} - امسح الباركود`);
    setTimeout(() => {
      delete (window as Window & { _pendingMultiplier?: number })._pendingMultiplier;
    }, 10000);
  }

  const densityClasses = {
    compact: "text-xs",
    comfortable: "text-sm",
    spacious: "text-base",
  };

  const buttonSize = {
    compact: "min-h-[4.75rem] w-full text-xs",
    comfortable: "min-h-[5.5rem] w-full text-sm",
    spacious: "min-h-[6.5rem] w-full text-sm",
  };

  if (isLoading)
    return (
      <AppShell>
        <div className="flex h-[60vh] items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
        </div>
      </AppShell>
    );

  return (
    <AppShell>
      <UnconfirmedSalesNotice {...unconfirmed} />
      <div
        dir="rtl"
        className={cn(
          "flex flex-col gap-3",
          highContrast && "contrast-125",
          densityClasses[density],
        )}
      >
        <SalesDocumentHeader
          mode="pos"
          status={
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium",
                offlineMode ? "bg-danger-soft text-destructive" : "bg-success-soft text-success",
              )}
            >
              {offlineMode ? <WifiOff className="size-3" /> : <Wifi className="size-3" />}
              {offlineMode ? "غير متصل" : "متصل"}
            </span>
          }
          actions={
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Label htmlFor="pos-warehouse" className="text-xs font-medium text-foreground">
                  {autoWarehouse ? "مستودع رأس الفاتورة" : "المستودع"}
                </Label>
                <Select
                  value={selectedWarehouse}
                  onValueChange={(id) => {
                    setWarehouseChoice(id);
                    setProductPage(1);
                  }}
                >
                  <SelectTrigger id="pos-warehouse" className="h-8 w-44 max-w-full bg-card text-xs">
                    <SelectValue placeholder="اختر المستودع" />
                  </SelectTrigger>
                  <SelectContent>
                    {warehouses.map((warehouse) => (
                      <SelectItem key={warehouse.id} value={warehouse.id}>
                        {warehouse.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {autoWarehouse && (
                  <span className="hidden text-[11px] text-muted-foreground xl:inline">
                    تلقائي للبنود الجديدة
                  </span>
                )}
                <span className="hidden h-4 w-px bg-border sm:inline-block" aria-hidden="true" />
                <span className="hidden items-center gap-1 text-[11px] sm:inline-flex">
                  <User className="size-3" />
                  {user?.email?.split("@")[0] || "كاشير"}
                </span>
                <span className="hidden items-center gap-1 text-[11px] tabular-nums md:inline-flex">
                  <Clock className="size-3" />
                  {new Date().toLocaleTimeString("ar-SA")}
                </span>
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
                <QuickServiceButton source="pos" disabled={isPosting} />
                <span className="h-4 w-px bg-border" aria-hidden="true" />
                <Button
                  variant="outline"
                  size="icon"
                  className={cn(
                    "size-8 rounded-md shadow-2xs transition-colors",
                    highContrast
                      ? "border-gold bg-gold text-gold-foreground hover:bg-gold/90"
                      : "border-gold/45 bg-gold-soft text-gold-foreground hover:bg-gold/30",
                  )}
                  onClick={() => setHighContrast(!highContrast)}
                  title="تباين عالي"
                  aria-label="تباين عالي"
                  aria-pressed={highContrast}
                >
                  <Contrast className="size-3.5" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  className="size-8 rounded-md border-primary/35 bg-secondary text-secondary-foreground shadow-2xs hover:bg-primary/15 hover:text-primary"
                  onClick={() =>
                    setDensity((d) =>
                      d === "compact" ? "spacious" : d === "spacious" ? "comfortable" : "compact",
                    )
                  }
                  title="كثافة العرض"
                  aria-label="كثافة العرض"
                >
                  <Grid className="size-3.5" />
                </Button>
              </div>
              <DirectPrintBar
                screen="pos"
                userId={session?.user.id}
                branding={extractDocumentBranding(settings, "فاتورة مبيعات")}
              />
            </>
          }
        />

        {/* Main Content: 50/50 Vertical Split (Catalog | Cart) */}
        <main className="grid grid-cols-1 items-stretch gap-3 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:min-h-[calc(100dvh-11rem)] lg:grid-cols-2 lg:pb-0">
          {/* Catalog Half */}
          <aside className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-card lg:sticky lg:top-16 lg:h-[calc(100dvh-11rem)] lg:min-h-[34rem]">
            {/* Unified Search & Barcode Engine */}
            <div className="border-b border-border bg-primary/5 p-2.5">
              <UnifiedSearchInput
                inputRef={barcodeInputRef}
                value={searchQuery}
                onChange={(val) => {
                  setSearchQuery(val);
                  setProductPage(1);
                }}
                onScanDetected={handleBarcodeScan}
                focusAfterScan={() => receivedInputRef.current?.focus()}
                showSuggestions={false}
                resultCount={filteredProducts.length}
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
                    handleBarcodeScan(q);
                  }
                  setProductPage(1);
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
                  setProductPage(1);
                  return ok;
                }}
                placeholder="ابحث بالاسم، الكود، الباركود، أو امسح..."
              />
              <p className="mt-1.5 text-[11px] text-muted-foreground">
                للمسح أثناء إدخال المبلغ اضبط الماسح لإرسال F8 قبل الرمز و Enter بعده.
              </p>
            </div>

            {/* Categories strip */}
            <div className="border-b border-border bg-muted/20 px-2.5 py-2">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {[{ id: "all", name: "كل الأصناف" }, ...categories].map((category) => (
                  <Button
                    key={category.id}
                    size="sm"
                    variant={selectedCategory === category.id ? "default" : "outline"}
                    className={cn(
                      "h-7 shrink-0 rounded-md px-2.5 text-xs font-semibold transition-colors",
                      selectedCategory === category.id
                        ? "bg-primary text-primary-foreground shadow-2xs"
                        : "border-primary/25 bg-card text-foreground hover:border-primary/45 hover:bg-secondary",
                    )}
                    onClick={() => {
                      setSelectedCategory(category.id);
                      setProductPage(1);
                    }}
                  >
                    {category.name}
                  </Button>
                ))}
              </div>
            </div>

            {/* Product Grid */}
            <div className="min-h-40 max-h-[46vh] flex-1 overflow-y-auto p-2.5 lg:max-h-none">
              {filteredProducts.length === 0 ? (
                <div className="flex h-48 flex-col items-center justify-center text-muted-foreground">
                  <Package className="mb-2 size-9 opacity-40" />
                  <p className="text-sm font-medium">لا توجد أصناف مطابقة</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="list">
                  {visibleProducts.map((product) => {
                    const available = autoWarehouse
                      ? Boolean(
                          pickWarehouse(product.id, warehouseUnitFactor(product, product.unit)),
                        )
                      : Boolean(selectedWarehouse) && qty(product.id, selectedWarehouse) > 0;
                    const stockCount =
                      canField("quantity") && !autoWarehouse && selectedWarehouse
                        ? qty(product.id, selectedWarehouse)
                        : null;
                    return (
                      <Button
                        key={product.id}
                        variant="outline"
                        className={cn(
                          buttonSize[density],
                          "group h-auto flex-col items-stretch justify-between gap-1.5 rounded-md border-border/80 bg-card px-2.5 py-2 text-start transition-colors hover:border-primary/40 hover:bg-primary/5",
                          !available && "opacity-50",
                        )}
                        onClick={() => addToCart(product)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                        }}
                        disabled={!available}
                      >
                        <div className="space-y-0.5">
                          <div className="w-full whitespace-normal text-xs font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">
                            <bdi>{product.name}</bdi>
                          </div>
                          {product.code && (
                            <div className="text-[10px] text-muted-foreground">{product.code}</div>
                          )}
                        </div>
                        <div className="flex items-end justify-between gap-1 border-t border-border/50 pt-1.5">
                          <span dir="ltr" className="text-xs font-bold text-primary tabular-nums">
                            {formatMoney(
                              resolveProductTierPrice(product, activeTier, product.unit).unitPrice,
                            )}
                          </span>
                          <span
                            className={cn(
                              "rounded px-1.5 py-0 text-[10px] font-semibold tabular-nums",
                              !selectedWarehouse
                                ? "bg-warning-soft text-warning-foreground"
                                : available
                                  ? "bg-success-soft text-success"
                                  : "bg-danger-soft text-destructive",
                            )}
                          >
                            {!selectedWarehouse
                              ? "اختر المستودع"
                              : available
                                ? stockCount !== null
                                  ? `المتوفر: ${stockCount}`
                                  : "متوفر"
                                : "نافد"}
                          </span>
                        </div>
                      </Button>
                    );
                  })}
                </div>
              )}
              {pageCount > 1 && (
                <nav
                  aria-label="صفحات أصناف البيع"
                  className="mt-2.5 flex flex-wrap items-center justify-center gap-2 border-t border-border/70 pt-2.5"
                >
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 px-2.5 text-xs"
                    onClick={() => setProductPage(page - 1)}
                    disabled={page === 1}
                  >
                    السابق
                  </Button>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    صفحة {page} من {pageCount}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 px-2.5 text-xs"
                    onClick={() => setProductPage(page + 1)}
                    disabled={page === pageCount}
                  >
                    التالي
                  </Button>
                </nav>
              )}
            </div>
          </aside>

          {/* Cart Half: Cart + Totals + Payment */}
          <div className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-card lg:min-h-[calc(100dvh-11rem)]">
            {/* Cart Header */}
            <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/25 px-3 py-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <ShoppingCart className="size-4 shrink-0 text-primary" />
                <h3 className="truncate text-sm font-semibold text-foreground">
                  السلة ({cart.reduce((s, i) => s + i.qty, 0)} أصناف)
                </h3>
                {cart.length > 0 && (
                  <span
                    dir="ltr"
                    className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-bold text-primary tabular-nums"
                  >
                    {formatMoney(displayTotals.total)}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 rounded-md border-warning/50 bg-warning-soft px-2 text-xs font-semibold text-warning-foreground shadow-2xs hover:bg-warning/25 hover:text-warning-foreground"
                  onClick={holdCart}
                  disabled={!cart.length || isPosting}
                >
                  تعليق الفاتورة
                </Button>
                {cart.length > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void clearCart()}
                    className="h-7 rounded-md border-destructive/35 bg-danger-soft px-2 text-xs font-semibold text-destructive shadow-2xs hover:bg-destructive hover:text-destructive-foreground"
                  >
                    <X className="me-1 size-3.5" />
                    مسح الكل
                  </Button>
                )}
              </div>
            </div>

            {/* Customer Row */}
            <div className="flex items-center gap-1.5 border-b border-border px-3 py-2">
              {!selectedCustomer && (
                <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md border border-info/30 bg-info-soft/60 px-2.5 py-1.5 text-xs font-semibold text-foreground">
                  <User className="size-3.5 shrink-0 text-info" />
                  <span className="truncate">عميل نقدي</span>
                  <span className="shrink-0 text-[10px] font-medium text-muted-foreground">
                    (تلقائي)
                  </span>
                </div>
              )}
              <Button
                variant="outline"
                size="sm"
                className={cn(
                  "h-8 justify-start gap-1.5 rounded-md text-xs font-semibold shadow-2xs",
                  selectedCustomer
                    ? "flex-1 border-primary/40 bg-secondary text-secondary-foreground hover:bg-primary/15"
                    : "shrink-0 border-info/35 bg-info-soft text-info hover:bg-info/20",
                )}
                onClick={() => setShowCustomerDialog(true)}
              >
                {selectedCustomer ? (
                  <>
                    <User className="size-3.5 text-primary" />
                    <span className="truncate">{selectedCustomer.name}</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="size-3.5 text-info" />
                    اختر عميل (F1)
                  </>
                )}
              </Button>
              {selectedCustomer && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0 text-muted-foreground hover:text-foreground"
                  onClick={() => setSelectedCustomer(null)}
                  aria-label="إزالة العميل"
                >
                  <X className="size-3.5" />
                </Button>
              )}
            </div>

            {/* Cart Lines */}
            <div className="min-h-36 max-h-[36vh] flex-1 overflow-y-auto lg:max-h-[42vh]">
              {cart.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-3 py-8 text-center text-muted-foreground">
                  <ShoppingCart className="mb-2 size-8 opacity-25" />
                  <p className="text-sm font-medium text-foreground/80">السلة فارغة</p>
                  <p className="mt-0.5 text-xs">اختر صنفاً أو امسح باركود</p>
                  <div className="mt-3 flex flex-wrap justify-center gap-1.5 text-[10px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <kbd className="rounded border border-border bg-muted px-1.5 py-0.5">F1</kbd>
                      عميل
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <kbd className="rounded border border-border bg-muted px-1.5 py-0.5">F2</kbd>
                      بحث
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <kbd className="rounded border border-border bg-muted px-1.5 py-0.5">F3</kbd>
                      دفع
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <kbd className="rounded border border-border bg-muted px-1.5 py-0.5">F4</kbd>
                      تعليق
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <kbd className="rounded border border-border bg-muted px-1.5 py-0.5">F5</kbd>
                      ترحيل
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <kbd className="rounded border border-border bg-muted px-1.5 py-0.5">F6</kbd>
                      تبديل الشريحة
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <kbd className="rounded border border-border bg-muted px-1.5 py-0.5">F9</kbd>
                      ترحيل بدون طباعة
                    </span>
                  </div>
                </div>
              ) : (
                <div className="divide-y divide-border/70" role="list">
                  {cart.map((item, idx) => {
                    const effectiveItem = effectiveCart[idx] ?? item;
                    const isNegotiatedLine =
                      negotiation.status === "adjusted" &&
                      (effectiveItem.price !== item.price || effectiveItem.tier !== item.tier);
                    const isSelected = item.id === selectedLineId;
                    return (
                      <div
                        key={item.id}
                        onClick={() => setSelectedLineId(item.id)}
                        aria-selected={isSelected}
                        className={cn(
                          "flex cursor-pointer items-start gap-2 px-3 py-2 transition-colors hover:bg-muted/20",
                          isSelected && "bg-primary/8 ring-1 ring-inset ring-primary/40",
                        )}
                        role="listitem"
                      >
                        <span
                          className={cn(
                            "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded text-[11px] font-bold tabular-nums",
                            isSelected
                              ? "bg-primary text-primary-foreground"
                              : awaitingUnitDigit && idx < 9
                                ? "bg-warning-soft text-warning-foreground ring-1 ring-warning"
                                : "bg-muted text-muted-foreground",
                          )}
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="truncate text-xs font-semibold text-foreground">
                              {item.product.name}
                            </div>
                            <div
                              dir="ltr"
                              className="shrink-0 text-xs font-bold text-primary tabular-nums"
                            >
                              {(effectiveItem.price * effectiveItem.qty).toFixed(2)}
                            </div>
                          </div>
                          <SaleLineUnitPicker
                            product={item.product}
                            unitName={item.unitName}
                            extraUnits={units}
                            compact
                            onSelectUnit={(v) => applyLineUnit(item.id, v)}
                            onCycleUnit={() => cycleLineUnitAt(idx, "next")}
                          />

                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex items-center rounded-md border border-border bg-background">
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => updateQty(item.id, -1)}
                                className="size-6 rounded-none"
                                aria-label={`تقليل كمية ${item.product.name}`}
                              >
                                <Minus className="size-3" />
                              </Button>
                              <span className="w-7 text-center text-xs font-bold tabular-nums">
                                {item.qty}
                              </span>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => updateQty(item.id, 1)}
                                className="size-6 rounded-none"
                                aria-label={`زيادة كمية ${item.product.name}`}
                              >
                                <Plus className="size-3" />
                              </Button>
                            </div>

                            <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                              {canAction("sales.override_price") ? (
                                <Input
                                  type="number"
                                  step="0.01"
                                  min={getMinimumSalePrice(item.product, item.unitName)}
                                  value={effectiveItem.price}
                                  onChange={(e) => {
                                    const n = Number(e.target.value) || 0;
                                    if (n < getMinimumSalePrice(item.product, item.unitName)) {
                                      toast.error(
                                        `لا يمكن أن يقل السعر عن أقل سعر مسجل للصنف ${item.product.name}`,
                                      );
                                      return;
                                    }
                                    setCart((c) =>
                                      c.map((i) => {
                                        if (i.id !== item.id) return i;
                                        const updated = { ...i, price: n };
                                        updated.lineTaxYER = calculateLineTax(
                                          updated.price,
                                          updated.qty,
                                          updated.lineDiscountYER || 0,
                                          taxRate,
                                        );
                                        return updated;
                                      }),
                                    );
                                  }}
                                  className="h-6 w-20 px-1.5 text-center text-xs font-semibold tabular-nums"
                                  readOnly={!canAction("sales.override_price")}
                                />
                              ) : (
                                <span dir="ltr" className="font-semibold tabular-nums">
                                  {effectiveItem.price.toFixed(2)}
                                </span>
                              )}
                              <span>ر.ي</span>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-6 text-muted-foreground hover:bg-danger-soft hover:text-destructive"
                                onClick={() => removeFromCart(item.id)}
                                aria-label={`حذف ${item.product.name}`}
                              >
                                <X className="size-3" />
                              </Button>
                            </div>
                          </div>

                          <SaleLineWarehouse
                            productName={item.product.name}
                            productId={item.product.id}
                            warehouseId={item.warehouseId}
                            warehouses={warehouses}
                            qty={qty}
                            canSeeQuantity={canField("quantity")}
                            onChange={(warehouseId) =>
                              setCart((items) =>
                                items.map((line) =>
                                  line.id === item.id ? { ...line, warehouseId } : line,
                                ),
                              )
                            }
                          />
                          <PriceTierHint
                            product={item.product}
                            currentPrice={effectiveItem.price}
                            activeTier={effectiveItem.tier}
                            factor={warehouseUnitFactor(item.product, item.unitName)}
                            adjustedByAmount={isNegotiatedLine}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Held Carts */}
              {heldCarts.length > 0 && (
                <div className="border-t border-warning/30 bg-warning-soft/60 p-2.5">
                  <div className="mb-1.5 text-xs font-semibold text-foreground">
                    فواتير معلقة ({heldCarts.length})
                  </div>
                  <div className="max-h-24 space-y-1 overflow-y-auto">
                    {heldCarts.map((h) => (
                      <Button
                        key={h.id}
                        variant="outline"
                        size="sm"
                        className="h-auto w-full justify-start gap-2 bg-card px-2 py-1.5 text-xs"
                        onClick={() => recallCart(h)}
                      >
                        <RotateCcw className="size-3.5 shrink-0 text-warning" />
                        <div className="min-w-0 flex-1 text-start">
                          <div className="font-semibold tabular-nums">
                            {h.cart.length} أصناف ·{" "}
                            {formatMoney(h.cart.reduce((s, i) => s + i.price * i.qty, 0))}
                          </div>
                          <div className="truncate text-[10px] text-muted-foreground">
                            {customerLookup.customers.find((c) => c.id === h.customer?.id)?.name ||
                              "نقدي"}{" "}
                            • {new Date(h.createdAt).toLocaleTimeString("ar-SA")}
                          </div>
                        </div>
                      </Button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Totals + Payment */}
            <div className="space-y-2.5 border-t border-border bg-muted/15 p-3">
              {/* Compact Summary */}
              <div className="space-y-1 text-xs">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span>المجموع</span>
                  <span dir="ltr" className="font-medium text-foreground tabular-nums">
                    {displayTotals.subtotal.toFixed(2)}
                  </span>
                </div>
                {displayTotals.discount > 0 && (
                  <div className="flex items-center justify-between text-success">
                    <span>الخصم</span>
                    <span dir="ltr" className="font-medium tabular-nums">
                      -{displayTotals.discount.toFixed(2)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2 text-muted-foreground">
                  <div className="flex items-center gap-1.5">
                    <Label htmlFor="pos-tax-rate" className="text-xs font-normal">
                      ضريبة (%)
                    </Label>
                    <Input
                      id="pos-tax-rate"
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={taxRate}
                      onChange={(e) => setTaxRate(Number(e.target.value) || 0)}
                      className="h-6 w-14 bg-card px-1.5 text-center text-xs font-semibold tabular-nums"
                    />
                  </div>
                  <span dir="ltr" className="font-medium text-foreground tabular-nums">
                    {displayTotals.tax.toFixed(2)}
                  </span>
                </div>
                <div className="mt-1 flex items-baseline justify-between rounded-md border border-primary/20 bg-primary/5 px-2.5 py-2">
                  <span className="text-xs font-semibold text-foreground">الإجمالي</span>
                  <span
                    dir="ltr"
                    className="text-xl font-bold leading-none text-primary tabular-nums"
                  >
                    {formatMoney(displayTotals.total)}
                  </span>
                </div>
              </div>

              {/* Payment */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-foreground">طريقة الدفع</Label>
                  <Button
                    variant={splitMode ? "default" : "outline"}
                    size="sm"
                    className={cn(
                      "h-6 rounded px-2 text-[11px] font-semibold",
                      splitMode
                        ? "bg-accent-foreground text-accent hover:bg-accent-foreground/90"
                        : "border-accent-foreground/30 bg-accent text-accent-foreground hover:bg-accent/80",
                    )}
                    onClick={() => {
                      setSplitMode((v) => !v);
                      setPaymentMethod("cash");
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

                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    ...PAYMENT_METHODS,
                    ...walletOptions.map((w) => ({
                      id: w.name,
                      name: w.name,
                      icon: Smartphone,
                      color: "",
                      text: "",
                    })),
                  ].map((m) => {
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
                          : m.id === "credit"
                            ? active
                              ? "border-warning bg-warning-soft text-warning-foreground ring-1 ring-warning/50"
                              : "border-warning/35 bg-card text-foreground hover:bg-warning-soft/60"
                            : active
                              ? "border-info bg-info-soft text-info ring-1 ring-info/40"
                              : "border-info/30 bg-card text-foreground hover:bg-info-soft/60";
                    const iconClass =
                      m.id === "cash"
                        ? "text-success"
                        : m.id === "card"
                          ? "text-primary"
                          : m.id === "credit"
                            ? "text-warning-foreground"
                            : "text-info";
                    return (
                      <Button
                        key={m.id}
                        variant="outline"
                        aria-pressed={active}
                        className={cn(
                          "h-8 justify-start gap-2 rounded-md px-2.5 text-xs font-semibold shadow-2xs transition-colors",
                          styleClass,
                        )}
                        onClick={() => {
                          setPaymentMethod(m.id);
                          if (m.id === "credit") setSplitMode(false);
                          if (m.id !== "credit") setShowPayment(true);
                        }}
                      >
                        <m.icon className={cn("size-3.5 shrink-0", iconClass)} />
                        <span className="truncate">{m.name}</span>
                      </Button>
                    );
                  })}
                </div>

                {paymentMethod !== "credit" && splitMode && (
                  <div className="space-y-1.5 rounded-md border border-border bg-card p-2">
                    {splitPayments.map((p) => (
                      <div
                        key={p.id}
                        className="grid grid-cols-[1fr_1fr_auto] items-center gap-1.5"
                      >
                        <Select
                          value={p.method}
                          onValueChange={(value) =>
                            setSplitPayments((rows) =>
                              rows.map((r) => (r.id === p.id ? { ...r, method: value } : r)),
                            )
                          }
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {[
                              ...PAYMENT_METHODS.filter((m) => m.id !== "credit"),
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
                          className="h-8 text-xs tabular-nums"
                        />
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7 text-muted-foreground hover:text-destructive"
                          onClick={() =>
                            setSplitPayments((rows) => rows.filter((r) => r.id !== p.id))
                          }
                          disabled={splitPayments.length <= 1}
                        >
                          <X className="size-3.5" />
                        </Button>
                      </div>
                    ))}
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 w-full text-xs"
                      onClick={() =>
                        setSplitPayments((rows) => [
                          ...rows,
                          { id: crypto.randomUUID(), method: "cash", amount: 0 },
                        ])
                      }
                    >
                      <Plus className="size-3.5" /> إضافة طريقة دفع
                    </Button>
                    <div
                      className={cn(
                        "text-center text-[11px] font-medium tabular-nums",
                        splitBalanced ? "text-success" : "text-destructive",
                      )}
                    >
                      المدفوع: {splitTotal.toFixed(2)} / {totals.total.toFixed(2)} ·{" "}
                      {splitRemaining < 0 ? "الزيادة كدخل إضافي" : "المتبقي"}:{" "}
                      {Math.abs(splitRemaining).toFixed(2)}
                    </div>
                  </div>
                )}

                {paymentMethod !== "credit" && (
                  <div className="space-y-1.5">
                    {!splitMode && (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <Label htmlFor="pos-received-amount" className="text-xs font-medium">
                            المبلغ المستلم
                          </Label>
                          <Button
                            type="button"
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
                                  Math.round(((enteredAmount ?? 0) + amount) * 100) / 100,
                                )
                              }
                            >
                              <span dir="ltr">+{amount.toLocaleString("en-US")}</span>
                            </Button>
                          ))}
                        </div>
                        <div className="relative">
                          <Input
                            id="pos-received-amount"
                            ref={receivedInputRef}
                            type="number"
                            step="0.1"
                            min={cart.length ? negotiation.minTotal : 0}
                            value={enteredAmount ?? ""}
                            placeholder={displayTotals.total.toFixed(2)}
                            onKeyDown={(event) => {
                              if (
                                event.key !== "Enter" ||
                                event.repeat ||
                                event.nativeEvent.isComposing
                              )
                                return;
                              event.preventDefault();
                              void postSale(false);
                            }}
                            onChange={(e) =>
                              setReceivedAmount(
                                e.target.value === "" ? null : e.target.valueAsNumber,
                              )
                            }
                            className="h-11 bg-card pe-10 text-center text-xl font-bold tabular-nums"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="absolute end-1 top-1/2 size-8 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                            onClick={() => setShowCalculator(true)}
                            aria-label="آلة حاسبة"
                          >
                            <Calculator className="size-4" />
                          </Button>
                        </div>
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
                            "rounded-md px-2.5 py-1.5 text-center text-xs font-semibold tabular-nums",
                            negotiation.status === "below_min" || change < 0
                              ? "bg-danger-soft text-destructive"
                              : "bg-success-soft text-success",
                          )}
                        >
                          {negotiation.status === "below_min"
                            ? `المبلغ أقل من أقل شريحة سعر: ${formatMoney(negotiation.shortfallToMin)}`
                            : change >= 0
                              ? `${paymentMethod === "cash" ? "الزيادة النقدية كدخل إضافي" : "الزيادة كدخل إضافي"}: ${formatMoney(Math.abs(change))}`
                              : `المبلغ الناقص: ${formatMoney(Math.abs(change))}`}
                        </div>
                        {paymentMethod !== "cash" && (
                          <div className="space-y-1">
                            <Label htmlFor="pos-payment-reference" className="text-xs">
                              رقم المرجع (حوالة / محفظة)
                            </Label>
                            <Input
                              id="pos-payment-reference"
                              value={paymentReference}
                              onChange={(e) => setPaymentReference(e.target.value)}
                              placeholder="رقم العملية أو الإشعار..."
                              className="h-8 bg-card text-xs"
                            />
                          </div>
                        )}
                      </>
                    )}

                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[1.45fr_1fr]">
                      <Button
                        className="h-10 w-full rounded-md bg-success text-sm font-bold text-success-foreground shadow-sm hover:bg-success/90"
                        onClick={() => postSale()}
                        disabled={isPosting || !canSubmitPayment}
                      >
                        {isPosting ? (
                          <Loader2 className="me-1.5 size-4 animate-spin" />
                        ) : (
                          "إتمام البيع (F5)"
                        )}
                      </Button>
                      <Button
                        variant="outline"
                        className="h-10 w-full rounded-md border-primary/45 bg-secondary text-xs font-semibold text-primary shadow-2xs hover:bg-primary hover:text-primary-foreground"
                        onClick={() => postSale(false)}
                        disabled={isPosting || !canSubmitPayment}
                        title="ترحيل بدون طباعة (F9)"
                        aria-keyshortcuts="F9"
                      >
                        <span>ترحيل بدون طباعة</span>
                        <kbd
                          aria-hidden="true"
                          className="ms-1 rounded border border-current/25 bg-background/60 px-1 py-0.5 font-mono text-[10px] leading-none"
                        >
                          F9
                        </kbd>
                      </Button>
                    </div>
                  </div>
                )}

                {paymentMethod === "credit" && (
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[1.45fr_1fr]">
                    <Button
                      className="h-10 w-full rounded-md bg-warning text-sm font-bold text-warning-foreground shadow-sm hover:bg-warning/90"
                      onClick={() => postSale()}
                      disabled={isPosting}
                    >
                      {isPosting ? (
                        <Loader2 className="me-1.5 size-4 animate-spin" />
                      ) : (
                        "بيع آجل (F5)"
                      )}
                    </Button>
                    <Button
                      variant="outline"
                      className="h-10 w-full rounded-md border-primary/45 bg-secondary text-xs font-semibold text-primary shadow-2xs hover:bg-primary hover:text-primary-foreground"
                      onClick={() => postSale(false)}
                      disabled={isPosting}
                      title="ترحيل بدون طباعة (F9)"
                      aria-keyshortcuts="F9"
                    >
                      <span>ترحيل بدون طباعة</span>
                      <kbd
                        aria-hidden="true"
                        className="ms-1 rounded border border-current/25 bg-background/60 px-1 py-0.5 font-mono text-[10px] leading-none"
                      >
                        F9
                      </kbd>
                    </Button>
                  </div>
                )}

                {/* Compact Colored Post-Sale Share Row */}
                <div className="grid grid-cols-3 gap-1.5 border-t border-border/70 pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 rounded-md border-destructive/35 bg-danger-soft px-1 text-[11px] font-semibold text-destructive hover:bg-destructive/15 hover:text-destructive"
                    onClick={() => shareLastInvoice("pdf")}
                    disabled={!lastInvoice || sharingInvoice}
                    aria-label="مشاركة الفاتورة PDF"
                  >
                    PDF
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 rounded-md border-accent-foreground/25 bg-accent px-1 text-[11px] font-semibold text-accent-foreground hover:bg-accent/80 hover:text-accent-foreground"
                    onClick={() => shareLastInvoice("image")}
                    disabled={!lastInvoice || sharingInvoice}
                    aria-label="مشاركة الفاتورة صورة"
                  >
                    صورة
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 rounded-md border-gold/50 bg-gold-soft px-1 text-[11px] font-semibold text-gold-foreground hover:bg-gold/30 hover:text-gold-foreground"
                    onClick={() => shareLastInvoice("text")}
                    disabled={!lastInvoice || sharingInvoice}
                    aria-label="مشاركة الفاتورة نصًا"
                  >
                    نصًا
                  </Button>
                </div>
              </div>
            </div>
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
              {isPosting ? (
                <Loader2 className="size-4 animate-spin" />
              ) : paymentMethod === "credit" ? (
                "بيع آجل"
              ) : (
                "إتمام البيع"
              )}
            </Button>
          </div>
        )}
      </div>

      {/* Customer Dialog */}
      <Dialog open={showCustomerDialog} onOpenChange={setShowCustomerDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>اختر عميل</DialogTitle>
          </DialogHeader>
          <CustomerSelector
            lookup={customerLookup}
            onSelect={(c) => {
              setSelectedCustomer(c);
              setShowCustomerDialog(false);
            }}
            onCreate={
              canAction("customers.manage")
                ? () => {
                    setShowCustomerDialog(false);
                    setShowNewCustomerDialog(true);
                  }
                : undefined
            }
          />
        </DialogContent>
      </Dialog>

      <NewSalesCustomerDialog
        key={session?.user.id}
        open={showNewCustomerDialog}
        onOpenChange={setShowNewCustomerDialog}
        onCreated={(customer) => {
          customerLookup.upsertCustomer(customer);
          setSelectedCustomer(customer);
        }}
      />

      {/* Calculator Dialog */}
      <Dialog open={showCalculator} onOpenChange={setShowCalculator}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>آلة حاسبة</DialogTitle>
          </DialogHeader>
          <CalculatorPad
            value={receivedAmount}
            onChange={setReceivedAmount}
            onEnter={() => setShowCalculator(false)}
          />
        </DialogContent>
      </Dialog>

      {/* Quantity Multiplier Dialog (replaces native prompt) */}
      <Dialog open={showMultiplierDialog} onOpenChange={setShowMultiplierDialog}>
        <DialogContent className="max-w-xs">
          <DialogHeader>
            <DialogTitle>مضرب الكمية</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              applyQtyMultiplier();
            }}
            className="space-y-3"
          >
            <div className="space-y-1.5">
              <Label htmlFor="pos-qty-multiplier">الكمية عند مسح الباركود التالي</Label>
              <Input
                id="pos-qty-multiplier"
                type="number"
                min="1"
                step="1"
                autoFocus
                value={multiplierInput}
                onChange={(e) => setMultiplierInput(e.target.value)}
                className="text-center text-lg font-bold tabular-nums"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowMultiplierDialog(false)}
              >
                إلغاء
              </Button>
              <Button type="submit">تطبيق</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </AppShell>
  );
}

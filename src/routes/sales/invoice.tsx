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
import { useActiveSaleOwner } from "@/hooks/use-active-sale-owner";
import { useUnconfirmedSales } from "@/hooks/use-unconfirmed-sales";
import { UnconfirmedSalesNotice } from "@/components/UnconfirmedSalesNotice";
import { SaleLineWarehouse } from "@/components/SaleLineWarehouse";
import { BarcodeScanner } from "@/components/BarcodeScanner";
import { usePrefixedBarcode } from "@/hooks/use-prefixed-barcode";
import { NewSalesCustomerDialog } from "@/components/NewSalesCustomerDialog";
import { createInvoicePdf, shareInvoicePdf, type InvoicePdfData } from "@/lib/invoice-pdf";
import { shareInvoiceImage } from "@/lib/invoice-image";
import { invoiceLocation } from "@/lib/invoice-location";
import { shelfLocation } from "@/lib/shelf-location";
import { useSalesCustomers, type SalesCustomer as Customer } from "@/hooks/use-sales-customers";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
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
import { ProductSearch } from "@/components/ProductSearch";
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

export function SalesInvoicePage() {
  const { session } = useAuth();
  return <SalesInvoiceScreen key={session?.user.id ?? "anonymous"} />;
}

function SalesInvoiceScreen() {
  const { canAction, canField, session } = useAuth();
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
  const [reps, setReps] = useState<SalesRep[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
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
  const [walletOptions, setWalletOptions] = useState<{ id: string; name: string }[]>([]);
  const [splitMode, setSplitMode] = useState(false);
  const [splitPayments, setSplitPayments] = useState<SplitPayment[]>([]);
  const [receivedAmountYer, setReceivedAmountYer] = useState<number | null>(null);
  const [currency, setCurrency] = useState("YER");
  const [exchangeRate, setExchangeRate] = useState(1);
  const [notes, setNotes] = useState("");
  const [referenceNo, setReferenceNo] = useState("");
  const [editingLine, setEditingLine] = useState<string | null>(null);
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

  const scanMode = useScannerSettings("/sales");

  function scanProduct(code: string) {
    if (postingRef.current || isSaving) return;
    const mode = scanMode();
    if (mode === "handled") return;
    if (mode === "search") {
      setSearchQuery(code);
      return;
    }
    const product = findByCode(products, code);
    if (!product) {
      toast.error("الصنف غير موجود");
      return;
    }
    void addToCart(product);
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
    void supabase
      .from("sales_representatives")
      .select("*")
      .eq("active", true)
      .order("name")
      .then(({ data }) => setReps(data ?? []));
  }, []);

  useEffect(() => {
    void supabase
      .from("wallets_" as never)
      .select("id,name")
      .eq("is_active", true)
      .order("name")
      .then(({ data }) => {
        setWalletOptions((data ?? []) as unknown[] as { id: string; name: string }[]);
      });
  }, []);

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
  const splitTotal = splitPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const splitRemaining = Math.round((totals.total - splitTotal) * 100) / 100;
  const splitBalanced =
    splitRemaining <= 0 && splitPayments.every((p) => Number.isFinite(p.amount) && p.amount >= 0);

  async function addToCart(product: Product) {
    const unitName = product.unit;
    const price = product.price * warehouseUnitFactor(product, unitName);
    const warehouseId = autoWarehouse
      ? pickWarehouse(product.id, warehouseUnitFactor(product, product.unit))
      : selectedWarehouse;
    if (!warehouseId && autoWarehouse) {
      toast.error("لا يوجد مستودع لديه رصيد يكفي الكمية المطلوبة");
      return;
    }
    if (!warehouseId) {
      toast.error("اختر مستودعًا");
      return;
    }
    if (
      canField("quantity") &&
      reservedSaleQuantity(cart, product.id, warehouseId) +
        warehouseUnitFactor(product, product.unit) >
        qty(product.id, warehouseId)
    ) {
      toast.error("الكمية تتجاوز مخزون هذا المستودع");
      return;
    }
    const existing = cart.find(
      (i) =>
        i.product.id === product.id &&
        i.price === price &&
        i.warehouseId === warehouseId &&
        i.unitName === product.unit &&
        i.tier === "price",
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
    } else {
      setCart((c) => [
        ...c,
        {
          id: crypto.randomUUID(),
          product,
          qty: 1,
          price: product.price * warehouseUnitFactor(product, unitName),
          tier: "price",
          warehouseId: warehouseId,
          unitName,
          bonusQty: 0,
          lineDiscountPct: 0,
          lineDiscountYER: 0,
          note: "",
        },
      ]);
    }
    toast.success(`أضيف ${product.name}`);
  }

  function addProductBatch(batch: Product[]) {
    let additions = 0;
    let unavailable = 0;
    const nextCart = [...cart];
    for (const product of batch) {
      if (nextCart.some((item) => item.product.id === product.id)) continue;
      const unitName = product.unit;
      const price = product.price * warehouseUnitFactor(product, unitName);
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
        tier: "price",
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
            ? (receivedAmountYer ?? totals.total)
            : undefined,
      headerTaxYer: totals.tax,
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
      documentDate: invoiceDate || null,
      lines: cart.map((item) => ({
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
    await postInvoice(true);
  }

  function invoicePreviewData(number: string, documentStatus: string): InvoicePdfData {
    const showLocation = canField("shelf");
    return {
      number,
      date: invoiceDate,
      documentStatus,
      customer: selectedCustomer?.name ?? "نقدي",
      businessName: settings?.business_name || settings?.shop_name || "فاتورة مبيعات",
      address: settings?.address ?? null,
      phone: settings?.contact_numbers || settings?.phone || null,
      logoUrl: settings?.logo_url ?? null,
      showLocation,
      items: cart.map((item) => ({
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
      subtotal: totals.subtotal,
      discount: totals.discount,
      tax: totals.tax,
      total: totals.total,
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
    if (!splitMode && collected && (receivedAmountYer ?? totals.total) < totals.total) {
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
          locations: cart.map((item) => ({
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
            number: String(invNum),
            date: invoiceDate,
            customer: selectedCustomer?.name || "نقدي",
            businessName: settings?.business_name || settings?.shop_name || "فاتورة مبيعات",
            address: settings?.address ?? null,
            phone: settings?.contact_numbers || settings?.phone || null,
            logoUrl: settings?.logo_url ?? null,
            items: cart.map((item) => ({
              name: item.product.name,
              unit: item.unitName,
              bonusQty: item.bonusQty,
              note: item.note,
              quantity: item.qty,
              unitPrice: item.price,
              total: item.price * item.qty - item.lineDiscountYER,
            })),
            subtotal: totals.subtotal,
            discount: totals.discount,
            tax: totals.tax,
            total: totals.total,
          },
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

  function printInvoice(invId: string, num: string) {
    const win = window.open("", "_blank", "width=800,height=1000");
    if (!win) {
      toast.error("تعذر فتح نافذة الطباعة؛ السماح بالنوافذ المنبثقة لهذا الموقع");
      return;
    }
    win.document.write(`
      <html dir="rtl"><head><meta charset="UTF-8"><style>
        body{font-family:Arial,sans-serif;font-size:12px;padding:20px;margin:0}
        .header{display:flex;justify-content:space-between;margin-bottom:20px}
        .title{font-size:24px;font-weight:bold;color:#1a1a2e}
        .info{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-bottom:20px;font-size:11px}
        table{width:100%;border-collapse:collapse;margin-bottom:20px;font-size:11px}
        th,td{border:1px solid #ddd;padding:6px;text-align:right}
        th{background:#f3f4f6}
        .totals{width:300px;margin-left:auto;font-size:12px}
        .totals tr td{padding:4px 8px}
        .totals .total-row{font-weight:bold;font-size:14px;background:#f3f4f6}
        @media print{body{padding:0}button{display:none}}
      </style></head><body>
        <div class="header">
          <div><div class="title">فاتورة مبيعات</div><div>#${escapePrint(num)}</div></div>
          <div style="text-align:left">${new Date().toLocaleString("ar-SA")}</div>
        </div>
        <div class="info">
          <div><b>العميل:</b> ${escapePrint(selectedCustomer?.name || "نقدي")}</div>
          <div><b>المندوب:</b> ${escapePrint(reps.find((r) => r.id === selectedRep)?.name || "-")}</div>
          <div><b>المستودع:</b> ${escapePrint(warehouses.find((w) => w.id === selectedWarehouse)?.name || "-")}</div>
          <div><b>التاريخ:</b> ${escapePrint(invoiceDate)}</div>
          <div><b>الاستحقاق:</b> ${escapePrint(dueDate || "-")}</div>
          <div><b>الشروط:</b> ${paymentTerms === "cash" ? "نقدي" : paymentTerms === "credit" ? "آجل" : "شبكة"}</div>
          <div><b>العملة:</b> ${escapePrint(currency)} (${exchangeRate})</div>
        </div>
        <table>
          <thead><tr><th>#</th><th>الصنف</th><th>المستودع</th>${canField("shelf") ? "<th>الرف</th>" : ""}<th>الوحدة</th><th>الكمية</th><th>السعر</th><th>خصم%</th><th>خصم</th><th>الإجمالي</th></tr></thead>
          <tbody>
            ${cart
              .map(
                (item, idx) => `
              <tr>
                <td>${idx + 1}</td>
                <td>${escapePrint(item.product.name)}${item.note ? "<br><small>" + escapePrint(item.note) + "</small>" : ""}</td>
                <td>${escapePrint(warehouses.find((w) => w.id === item.warehouseId)?.name ?? "—")}</td>
                ${canField("shelf") ? `<td>${escapePrint(shelfLocation(item.product, item.warehouseId, shelfStock, true, canField("quantity")) ?? "—")}</td>` : ""}
                <td>${escapePrint(item.unitName)}</td>
                <td>${item.qty}</td>
                <td>${item.price.toFixed(2)}</td>
                <td>${item.lineDiscountPct}%</td>
                <td>${item.lineDiscountYER.toFixed(2)}</td>
                <td>${(item.price * item.qty - item.lineDiscountYER).toFixed(2)}</td>
              </tr>
            `,
              )
              .join("")}
          </tbody>
        </table>
        <table class="totals">
          <tr><td>المجموع</td><td>${totals.subtotal.toFixed(2)}</td></tr>
          <tr><td>الخصم</td><td>-${totals.discount.toFixed(2)}</td></tr>
          <tr><td>الضريبة (${taxRate}%)</td><td>${totals.tax.toFixed(2)}</td></tr>
          <tr class="total-row"><td>الإجمالي</td><td>${totals.total.toFixed(2)}</td></tr>
        </table>
        ${
          splitMode && splitRemaining >= 0
            ? `<table class="totals"><tr><td colspan="2" class="total-row">الدفع المتعدد</td></tr>${splitPayments
                .filter((p) => Number(p.amount) > 0)
                .map(
                  (p) =>
                    `<tr><td>${escapePrint(p.method)}</td><td>${(Number(p.amount) || 0).toFixed(2)}</td></tr>`,
                )
                .join("")}</table>`
            : ""
        }
        ${notes ? `<div><b>ملاحظات:</b> ${escapePrint(notes)}</div>` : ""}
        <script>window.onload=()=>{window.print()}</script>
      </body></html>
    `);
    win.document.close();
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
      <div className="space-y-6" dir="rtl">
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
            <Badge variant="secondary" className="bg-warning-soft text-warning-foreground">
              {invoiceNumber ? `مسودة #${invoiceNumber}` : "مسودة جديدة"}
            </Badge>
          }
          actions={
            <>
              <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
                <span>
                  التاريخ: <b className="text-foreground">{invoiceDate}</b>
                </span>
                <span>
                  الأصناف: <b className="text-foreground">{cart.length}</b>
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={saveDraft} disabled={isSaving || !cart.length}>
                  <Save />
                  {isSaving ? "جارٍ الحفظ…" : "حفظ مسودة"}
                </Button>
                <Button variant="outline" onClick={holdInvoice} disabled={!cart.length}>
                  تعليق
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  title="نسخ الفاتورة"
                  aria-label="نسخ الفاتورة"
                  onClick={duplicateInvoice}
                  disabled={!invoiceId}
                >
                  <Copy />
                </Button>
                <Button
                  variant="outline"
                  onClick={shareInvoice}
                  disabled={sharingFile || isSaving || isPosting || !cart.length}
                >
                  <Mail />
                  مشاركة طلب العميل
                </Button>
                <Button
                  variant="outline"
                  onClick={printDraftOrder}
                  disabled={sharingFile || isSaving || isPosting || !cart.length}
                >
                  <Printer />
                  طباعة طلب قبل الترحيل
                </Button>
                <Button
                  variant="outline"
                  onClick={() => sharePostedInvoice("pdf")}
                  disabled={!lastPostedInvoice || sharingFile}
                >
                  آخر فاتورة PDF
                </Button>
                <Button
                  variant="outline"
                  onClick={() => sharePostedInvoice("image")}
                  disabled={!lastPostedInvoice || sharingFile}
                >
                  آخر فاتورة صورة
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  title="طباعة الفاتورة"
                  aria-label="طباعة الفاتورة"
                  onClick={() => {
                    if (invoiceId) printInvoice(invoiceId, invoiceNumber);
                  }}
                  disabled={!invoiceId}
                >
                  <Printer />
                </Button>
              </div>
            </>
          }
        />
        <main className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0 space-y-6">
            <section className="space-y-5 border-b pb-6" aria-label="بيانات الفاتورة">
              <h2 className="flex items-center gap-2 text-lg font-bold">
                <FileText className="size-5 text-primary" />
                بيانات الفاتورة
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-x-4 gap-y-5">
                <div>
                  <Label htmlFor="invoice-field-1">العميل</Label>
                  <div className="flex gap-2">
                    <Select
                      value={selectedCustomer?.id || "cash-customer"}
                      onValueChange={(v) =>
                        setSelectedCustomer(customers.find((c) => c.id === v) || null)
                      }
                    >
                      <SelectTrigger id="invoice-field-1" className="w-full">
                        <SelectValue placeholder="عميل نقدي" />
                      </SelectTrigger>
                      <SelectContent side="bottom">
                        <SelectItem value="cash-customer">نقدي (بدون عميل)</SelectItem>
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
                        onClick={() => setShowNewCustomer(true)}
                      >
                        عميل جديد
                      </Button>
                    )}
                    {missingOffline && (
                      <p className="text-sm text-muted-foreground">
                        افتح شاشة المبيعات مع اتصال لحفظ قائمة العملاء.
                      </p>
                    )}
                  </div>
                </div>
                <div>
                  <Label htmlFor="invoice-field-2">المندوب</Label>
                  <Select
                    value={selectedRep || "no-representative"}
                    onValueChange={(value) =>
                      setSelectedRep(value === "no-representative" ? "" : value)
                    }
                  >
                    <SelectTrigger id="invoice-field-2">
                      <SelectValue placeholder="اختر" />
                    </SelectTrigger>
                    <SelectContent side="bottom">
                      <SelectItem value="no-representative">—</SelectItem>
                      {reps.map((r) => (
                        <SelectItem key={r.id} value={r.id}>
                          {r.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    يُحفظ اسم المندوب ضمن الملاحظات؛ لا يظهر في تقارير المندوبين حتى يُضاف ربطه على
                    الخادم.
                  </p>
                </div>
                <div>
                  <Label htmlFor="invoice-field-3">المستودع</Label>
                  {autoWarehouse && (
                    <p className="text-xs text-muted-foreground">اختيار تلقائي للبنود الجديدة</p>
                  )}
                  <Select value={selectedWarehouse} onValueChange={setSelectedWarehouse}>
                    <SelectTrigger id="invoice-field-3">
                      <SelectValue placeholder="اختر" />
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
                <div>
                  <Label htmlFor="invoice-field-4">تاريخ الفاتورة</Label>
                  <Input
                    id="invoice-field-4"
                    type="date"
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="invoice-field-5">تاريخ الاستحقاق</Label>
                  <Input
                    id="invoice-field-5"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="invoice-field-6">شروط الدفع</Label>
                  <Select value={paymentTerms} onValueChange={setPaymentTerms}>
                    <SelectTrigger id="invoice-field-6">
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
                  {!splitMode && paymentTerms !== "cash" && paymentTerms !== "credit" && (
                    <p className="text-xs text-muted-foreground" role="status">
                      يُسجّل المبلغ كدفعة إلكترونية عند الترحيل دون إضافته إلى درج النقد.
                    </p>
                  )}
                </div>
                <div>
                  <Button
                    variant={splitMode ? "default" : "outline"}
                    size="sm"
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
                {splitMode && (
                  <div className="space-y-2 rounded-lg border p-2 md:col-span-2">
                    {splitPayments.map((p) => (
                      <div key={p.id} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
                        <Select
                          value={p.method}
                          onValueChange={(value) =>
                            setSplitPayments((rows) =>
                              rows.map((r) => (r.id === p.id ? { ...r, method: value } : r)),
                            )
                          }
                        >
                          <SelectTrigger>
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
                        />
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setSplitPayments((rows) => rows.filter((r) => r.id !== p.id))
                          }
                          disabled={splitPayments.length <= 1}
                        >
                          حذف
                        </Button>
                      </div>
                    ))}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setSplitPayments((rows) => [
                          ...rows,
                          { id: crypto.randomUUID(), method: "cash", amount: 0 },
                        ])
                      }
                    >
                      إضافة طريقة دفع
                    </Button>
                    <div className={splitBalanced ? "text-success" : "text-destructive"}>
                      المدفوع {splitTotal.toFixed(2)} · الإجمالي {totals.total.toFixed(2)} ·{" "}
                      {splitRemaining < 0 ? "الزيادة كدخل إضافي" : "المتبقي"}{" "}
                      {Math.abs(splitRemaining).toFixed(2)}
                    </div>
                  </div>
                )}
                <div>
                  <Label htmlFor="invoice-field-7">العملة</Label>
                  <Select value={currency} onValueChange={setCurrency}>
                    <SelectTrigger id="invoice-field-7">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent side="bottom">
                      <SelectItem value="YER">ريال يمني · YER</SelectItem>
                      <SelectItem value="USD">دولار أمريكي · USD</SelectItem>
                      <SelectItem value="SAR">ريال سعودي · SAR</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="invoice-field-8">سعر الصرف</Label>
                  <Input
                    id="invoice-field-8"
                    type="number"
                    step="0.0001"
                    value={exchangeRate}
                    onChange={(e) => setExchangeRate(Number(e.target.value) || 1)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="invoice-field-9">رقم المرجع</Label>
                  <Input
                    id="invoice-field-9"
                    value={referenceNo}
                    onChange={(e) => setReferenceNo(e.target.value)}
                    placeholder="PO رقم، عقد..."
                  />
                </div>
                <div className="sm:col-span-2 2xl:col-span-4">
                  <Label htmlFor="invoice-field-10">ملاحظات</Label>
                  <textarea
                    id="invoice-field-10"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={2}
                    className="w-full border rounded p-2"
                    placeholder="ملاحظات داخلية..."
                  />
                </div>
              </div>
            </section>
            <section className="min-w-0 space-y-4" aria-label="بنود الفاتورة">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-lg font-bold">
                  <Package className="size-5 text-primary" />
                  أصناف الفاتورة <Badge variant="secondary">{cart.length}</Badge>
                </h2>
                <span className="text-sm text-muted-foreground">المبالغ بالريال اليمني</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3">
                <Label htmlFor="invoice-category" className="shrink-0">
                  فئة الأصناف
                </Label>
                <Select value={selectedCategoryId} onValueChange={setSelectedCategoryId}>
                  <SelectTrigger id="invoice-category" className="min-w-48 flex-1">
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
                  disabled={selectedCategoryId === "all"}
                  onClick={() =>
                    addProductBatch(
                      products.filter((product) => product.category_id === selectedCategoryId),
                    )
                  }
                >
                  <Plus />
                  إضافة أصناف الفئة
                </Button>
                <Button type="button" variant="secondary" onClick={() => addProductBatch(products)}>
                  <Package />
                  إضافة كل الأصناف المتاحة
                </Button>
              </div>
              <p className="font-medium">البحث عن صنف</p>
              <ProductSearch
                queryValue={searchQuery}
                onQueryChange={setSearchQuery}
                products={products
                  .filter(
                    (product) =>
                      selectedCategoryId === "all" || product.category_id === selectedCategoryId,
                  )
                  .map((product) => ({
                    ...product,
                    attributes: {
                      stock: autoWarehouse
                        ? Number(
                            Boolean(
                              pickWarehouse(product.id, warehouseUnitFactor(product, product.unit)),
                            ),
                          )
                        : qty(product.id, selectedWarehouse),
                    },
                  }))}
                onSelect={(product) => {
                  const selected = products.find((item) => item.id === product.id);
                  if (selected) void addToCart(selected);
                }}
                showStock={canField("quantity") && !autoWarehouse}
                minStock={0}
                placeholder="ابحث باسم الصنف أو الكود أو الباركود"
                maxResults={20}
              />
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-44 grow space-y-1">
                  <Label htmlFor="invoice-barcode">الباركود</Label>
                  <Input
                    id="invoice-barcode"
                    ref={barcodeRef}
                    placeholder="امسح الباركود أو أدخله ثم اضغط Enter"
                    onKeyDown={(event) => {
                      if (event.key !== "Enter" || event.repeat || event.nativeEvent.isComposing)
                        return;
                      event.preventDefault();
                      const code = event.currentTarget.value.trim();
                      if (!code) return;
                      event.currentTarget.value = "";
                      scanProduct(code);
                    }}
                  />
                </div>
                <BarcodeScanner onDetected={scanProduct} />
              </div>
              <div className="overflow-x-auto">
                <Table className="w-full min-w-max">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10">#</TableHead>
                      <TableHead className="min-w-48">الصنف</TableHead>
                      {canField("shelf") && <TableHead>الرف</TableHead>}
                      <TableHead>المستودع</TableHead>
                      <TableHead className="w-24">الوحدة</TableHead>
                      <TableHead className="w-20">الكمية</TableHead>
                      <TableHead className="w-24">السعر</TableHead>
                      <TableHead className="w-20">الخصم%</TableHead>
                      <TableHead className="w-24">الخصم</TableHead>
                      <TableHead className="w-28">الصافي</TableHead>
                      <TableHead className="w-12"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {cart.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={canField("shelf") ? 11 : 10}
                          className="text-center py-8 text-muted-foreground"
                        >
                          لا توجد أصناف في الفاتورة
                        </TableCell>
                      </TableRow>
                    ) : (
                      cart.map((item, idx) => (
                        <TableRow key={item.id}>
                          <TableCell className="font-medium">{idx + 1}</TableCell>
                          <TableCell>
                            <div className="font-bold">{item.product.name}</div>
                            <div className="text-xs text-muted-foreground">{item.product.code}</div>
                            {item.note && (
                              <div className="text-xs text-muted-foreground">{item.note}</div>
                            )}
                          </TableCell>
                          {canField("shelf") && (
                            <TableCell>
                              {shelfLocation(
                                item.product,
                                item.warehouseId,
                                shelfStock,
                                true,
                                canField("quantity"),
                              ) ?? "—"}
                            </TableCell>
                          )}
                          <TableCell>
                            <SaleLineWarehouse
                              productName={item.product.name}
                              productId={item.product.id}
                              warehouseId={item.warehouseId}
                              warehouses={warehouses}
                              qty={qty}
                              canSeeQuantity={canField("quantity")}
                              onChange={(warehouseId) => updateLine(item.id, { warehouseId })}
                            />
                          </TableCell>
                          <TableCell>
                            <Select
                              value={item.unitName}
                              onValueChange={(v) => {
                                const basePrice =
                                  getPriceByKey(item.product, item.tier) ?? item.product.price;
                                updateLine(item.id, {
                                  unitName: v,
                                  price: basePrice * warehouseUnitFactor(item.product, v),
                                });
                              }}
                            >
                              <SelectTrigger
                                aria-label={`وحدة الصنف ${item.product.name}`}
                                className="w-full h-8 text-xs"
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value={item.product.unit}>
                                  {item.product.unit}
                                </SelectItem>
                                {units.map((u) => (
                                  <SelectItem key={u.id} value={u.name}>
                                    {u.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </TableCell>
                          <TableCell>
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
                              className="w-full min-w-20 text-center font-bold tabular-nums"
                            />
                          </TableCell>
                          <TableCell>
                            <div className="space-y-1">
                              <Select
                                value={item.tier}
                                onValueChange={(v) => {
                                  const newTier = v as PriceKey;
                                  const basePrice = getPriceByKey(item.product, newTier);
                                  if (basePrice == null) return;
                                  updateLine(item.id, {
                                    tier: newTier,
                                    price:
                                      basePrice * warehouseUnitFactor(item.product, item.unitName),
                                  });
                                }}
                              >
                                <SelectTrigger
                                  aria-label={`شريحة سعر الصنف ${item.product.name}`}
                                  className="w-full h-8 text-xs"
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
                                value={item.price}
                                min={getMinimumSalePrice(item.product, item.unitName)}
                                onChange={(e) => {
                                  const n = Number(e.target.value) || 0;
                                  updateLine(item.id, { price: n });
                                }}
                                className="w-full min-w-20 text-center font-bold tabular-nums"
                                readOnly={!canAction("sales.override_price")}
                              />
                              {warehouseUnitFactor(item.product, item.unitName) > 1 && (
                                <p className="text-xs text-muted-foreground">
                                  {item.unitName}: {item.price.toFixed(2)} · {item.product.unit}:{" "}
                                  {(
                                    item.price / warehouseUnitFactor(item.product, item.unitName)
                                  ).toFixed(2)}
                                </p>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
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
                              className="w-full min-w-20 text-center font-bold tabular-nums"
                            />
                          </TableCell>
                          <TableCell className="font-medium">
                            {item.lineDiscountYER.toFixed(2)}
                          </TableCell>
                          <TableCell className="font-bold text-primary">
                            {(item.price * item.qty - item.lineDiscountYER).toFixed(2)}
                          </TableCell>
                          <TableCell>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => removeLine(item.id)}
                              className="text-destructive"
                              aria-label={`حذف ${item.product.name}`}
                              title="حذف الصنف"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell colSpan={4} className="font-bold text-right">
                        إجمالي الأصناف قبل الضريبة
                      </TableCell>
                      <TableCell className="font-bold">{totals.subtotal.toFixed(2)}</TableCell>
                      <TableCell></TableCell>
                      <TableCell className="font-bold text-success">
                        -{totals.discount.toFixed(2)}
                      </TableCell>
                      <TableCell className="font-bold text-xl text-primary">
                        {totals.taxable.toFixed(2)}
                      </TableCell>
                      <TableCell></TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            </section>
          </div>
          <aside className="min-w-0 space-y-5 border-t pt-5 xl:border-t-0 xl:border-s xl:ps-6 xl:pt-0">
            <SalesTotals
              subtotal={totals.subtotal}
              discount={totals.discount}
              tax={totals.tax}
              total={totals.total}
              count={cart.length}
            />
            <section className="space-y-3 border-b pb-5" aria-label="ضريبة الفاتورة">
              <h2 className="flex items-center gap-2 font-bold">
                <AlertTriangle className="size-5 text-warning" />
                تعديل الضريبة
              </h2>
              <div className="flex items-center gap-3">
                <Label htmlFor="invoice-tax-rate">نسبة الضريبة (%)</Label>
                <Input
                  id="invoice-tax-rate"
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={taxRate}
                  onChange={(e) => setTaxRate(Number(e.target.value) || 0)}
                  className="w-24 text-center font-bold tabular-nums"
                />
                <span className="text-muted-foreground text-sm">
                  الضريبة المحسوبة: {formatMoney(totals.tax)}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                تُحسب الضريبة على (المجموع الفرعي بعد الخصم) وتُحفظ في الفاتورة.
              </p>
            </section>
            <section className="space-y-3 border-b pb-5" aria-label="تفاصيل السداد">
              <h2 className="flex items-center gap-2 font-bold">
                <Wallet className="size-5 text-success" />
                تفاصيل السداد
              </h2>
              <div className="flex justify-between gap-3 text-sm">
                <span className="text-muted-foreground">طريقة الدفع</span>
                <span className="font-bold">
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
              <div className="flex justify-between gap-3 text-sm">
                <span className="text-muted-foreground">المدفوع</span>
                <span dir="ltr" className="font-bold tabular-nums">
                  {(splitMode
                    ? splitTotal
                    : collected
                      ? (receivedAmountYer ?? totals.total)
                      : 0
                  ).toFixed(2)}
                </span>
              </div>
              {!splitMode && collected && (
                <div className="space-y-2">
                  <Label htmlFor="invoice-received-amount">المبلغ المستلم / ر.ي</Label>
                  <Input
                    id="invoice-received-amount"
                    type="number"
                    min={totals.total}
                    step="0.01"
                    ref={receivedRef}
                    value={receivedAmountYer ?? ""}
                    placeholder={totals.total.toFixed(2)}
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
                  />
                  {receivedAmountYer !== null && receivedAmountYer > totals.total && (
                    <p className="text-xs text-success">
                      الزيادة تُسجل دخلًا إضافيًا ولا تظهر في مستند العميل.
                    </p>
                  )}
                </div>
              )}
              {(!collected || (splitMode && splitRemaining > 0.01)) && (
                <div className="flex justify-between gap-3 rounded-md bg-secondary px-3 py-3 font-bold">
                  <span>المتبقي المستحق</span>
                  <span dir="ltr" className="tabular-nums text-primary">
                    {(splitMode ? splitRemaining : totals.total).toFixed(2)}
                  </span>
                </div>
              )}
            </section>
            <div className="space-y-3">
              <Button
                className="w-full min-h-14 bg-success text-success-foreground hover:bg-success/90"
                onClick={postAndPrint}
                disabled={isPosting || !cart.length || (splitMode && !splitBalanced)}
              >
                <CheckCircle2 />
                {isPosting ? "جارٍ الترحيل…" : "ترحيل الفاتورة وطباعة"}
              </Button>
              <Button
                className="w-full min-h-14"
                variant="outline"
                onClick={postOnly}
                disabled={isPosting || !cart.length || (splitMode && !splitBalanced)}
              >
                <CheckCircle2 />
                ترحيل بدون طباعة
              </Button>
              <Button
                variant="outline"
                className="w-full"
                onClick={saveDraft}
                disabled={isSaving || !cart.length}
              >
                <Save />
                {isSaving ? "جارٍ الحفظ…" : "حفظ كمسودة"}
              </Button>
              <Button
                variant="ghost"
                className="w-full text-destructive"
                disabled={!cart.length}
                onClick={() => {
                  if (cart.length && confirm("مسح الكل؟")) {
                    setCart([]);
                    setSelectedCustomer(null);
                  }
                }}
              >
                <Trash2 />
                مسح الفاتورة
              </Button>
            </div>
          </aside>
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
    </AppShell>
  );
}

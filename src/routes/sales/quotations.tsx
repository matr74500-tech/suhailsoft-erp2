import { useConfirmDialog } from "@/components/ConfirmDialog";
import {
  escapeCompanionPrint,
  persistCompanionSalesDocument,
  restoreCompanionItems,
} from "@/lib/companion-sales";
import { matchesSearch } from "@/lib/arabic";
import { convertCompanionSalesDocument } from "@/lib/sales-documents";
import { useState, useEffect, useMemo, useCallback, useRef } from "react";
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
  Receipt,
  ArrowLeftRight,
  Clock,
  MoreHorizontal,
  Zap,
  Calculator,
  MessageSquare,
  RefreshCw,
  Send,
  X,
  Edit,
  Check,
  Flag,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { useInventory, type Product } from "@/hooks/use-inventory";
import { todayISO, useDefaultTodayDate, useSystemTimezone } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { useAuth } from "@/lib/use-auth";
import { useAutoFocusSearch } from "@/hooks/use-auto-focus-search";
import { findByCode, PRICE_TIERS, type PriceKey } from "@/lib/inventory-utils";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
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
import { NewSalesCustomerDialog } from "@/components/NewSalesCustomerDialog";
import { buildWhatsAppUrl } from "@/lib/share";
import { buildDocumentShareText, extractDocumentBranding } from "@/lib/document-branding";
import {
  buildStyledSalesDocumentHtml,
  executeDirectPrint,
  useScreenDirectPrint,
} from "@/lib/direct-print";
import { DirectPrintBar } from "@/components/sales/DirectPrintBar";
import { cn, errorMessage } from "@/lib/utils";
import { formatCurrency, formatNumber } from "@/lib/arabic";
import { useCatalogSettings } from "@/lib/catalog-settings";
import { useAdvancedOpsSettings } from "@/lib/advanced-ops-settings";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

export const Route = createFileRoute("/sales/quotations")({
  head: () => ({
    meta: [
      { title: "عروض الأسعار | نظام المخزون الذكي" },
      { name: "description", content: "إنشاء وإدارة عروض الأسعار الاحترافية" },

      { property: "og:title", content: "عروض الأسعار | نظام المخزون الذكي" },
      { property: "og:description", content: "إنشاء وإدارة عروض الأسعار الاحترافية" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SalesQuotationsPage,
});

type Customer = Tables<"customers">;
type SalesRep = Tables<"sales_representatives">;
type Warehouse = Tables<"warehouses">;
type Quotation = Tables<"quotations"> & { items?: Tables<"quotation_items">[] };

type QuoteItem = {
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

const PRICE_TIER_LABELS: Record<PriceKey, string> = {
  price: "تجزئة",
  price_wholesale: "جملة",
  price_half: "نصف جملة",
  price_bulk: "كمية",
  price_special: "خاص",
};

const QUOTE_STATUSES = [
  { value: "draft", label: "مسودة", color: "bg-warning-soft text-warning-foreground" },
  { value: "sent", label: "مرسل", color: "bg-secondary text-primary" },
  { value: "accepted", label: "مقبول", color: "bg-success-soft text-success" },
  { value: "rejected", label: "مرفوض", color: "bg-danger-soft text-destructive" },
  { value: "expired", label: "منتهي", color: "bg-muted text-muted-foreground" },
  { value: "converted", label: "محول لفاتورة", color: "bg-info-soft text-info" },
] as const;

function SalesQuotationsPage() {
  const { canAction, canField, session } = useAuth();
  const directPrint = useScreenDirectPrint("quotations", session?.user.id);
  const user = session?.user;
  const { products: inventoryProducts, qty, settings } = useInventory();
  const tz = useSystemTimezone();
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [reps, setReps] = useState<SalesRep[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const { confirmAction, confirmDialog } = useConfirmDialog();
  const { settings: catalogSettings } = useCatalogSettings(session?.user.id);
  const { settings: advancedOps } = useAdvancedOpsSettings(session?.user.id);
  const [cart, setCart] = useState<QuoteItem[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [selectedRep, setSelectedRep] = useState<string>("");
  const [selectedWarehouse, setSelectedWarehouse] = useState<string>("");
  const [quotationDate, setQuotationDate] = useDefaultTodayDate();
  const [validUntil, setValidUntil] = useState(() => {
    const days = catalogSettings.defaultValidityDays || 30;
    return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  });
  const [notes, setNotes] = useState("");
  const [terms, setTerms] = useState(() => catalogSettings.defaultTerms || "");
  const [recordsQuery, setRecordsQuery] = useState("");
  const [customerQuery, setCustomerQuery] = useState("");
  const [recordsError, setRecordsError] = useState("");
  const mutation = useRef(false);
  const pendingId = useRef<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [showProductSearch, setShowProductSearch] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isPosting, setIsPosting] = useState(false);
  const [status, setStatus] = useState<
    "draft" | "sent" | "accepted" | "rejected" | "expired" | "converted"
  >("draft");
  const [quoteId, setQuoteId] = useState<string | null>(null);
  const [quoteNumber, setQuoteNumber] = useState<string>("");
  const [showCustomerDialog, setShowCustomerDialog] = useState(false);
  const [showNewCustomerDialog, setShowNewCustomerDialog] = useState(false);
  const [inspectedQuote, setInspectedQuote] = useState<
    (Quotation & { quotation_items?: Tables<"quotation_items">[] }) | null
  >(null);
  const [showQuotesList, setShowQuotesList] = useState(false);
  const [filterStatus, setFilterStatus] = useState<string>("all");

  useAutoFocusSearch({
    enabled:
      !showProductSearch &&
      !showCustomerDialog &&
      !showNewCustomerDialog &&
      !inspectedQuote &&
      !showQuotesList,
    inputRef: searchInputRef,
    value: searchQuery,
    onChange: (val) => {
      setSearchQuery(val);
      setShowProductSearch(true);
    },
  });

  const loadQuotations = useCallback(async () => {
    let query = supabase
      .from("quotations")
      .select("*, quotation_items(*)")
      .order("created_at", { ascending: false })
      .limit(100);
    if (filterStatus !== "all") query = query.eq("status", filterStatus);
    const { data, error } = await query;
    setRecordsError(error ? errorMessage(error) : "");
    if (error) return;
    setQuotations(data ?? []);
  }, [filterStatus]);

  useEffect(() => {
    setProducts(inventoryProducts);
  }, [inventoryProducts]);
  useEffect(() => {
    Promise.all([
      supabase.from("customers").select("*").eq("active", true).order("name"),
      supabase.from("sales_representatives").select("*").eq("active", true).order("name"),
      supabase.from("warehouses").select("*").order("name"),
    ]).then(([c, r, w]) => {
      setCustomers(c.data ?? []);
      setReps(r.data ?? []);
      setWarehouses(w.data ?? []);
      if (w.data?.[0]) setSelectedWarehouse((current) => current || w.data?.[0]?.id || "");
    });
  }, []);
  useEffect(() => {
    void loadQuotations();
  }, [loadQuotations]);

  const filteredProducts = useMemo(() => {
    if (!searchQuery.trim()) return products;
    const q = searchQuery.trim().toLowerCase();
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.code?.toLowerCase().includes(q) ||
        p.barcode?.includes(q) ||
        p.custom_barcode?.includes(q),
    );
  }, [products, searchQuery]);

  const filteredQuotes = useMemo(
    () =>
      quotations.filter((row) =>
        matchesSearch([String(row.number), row.customer_name], recordsQuery),
      ),
    [quotations, recordsQuery],
  );
  const filteredQuotesTotal = useMemo(
    () => filteredQuotes.reduce((sum, q) => sum + Number(q.total_yer || 0), 0),
    [filteredQuotes],
  );

  const totals = useMemo(() => {
    let subtotal = 0,
      discount = 0;
    for (const item of cart) {
      const lineTotal = item.price * item.qty;
      subtotal += lineTotal;
      discount += item.lineDiscountYER;
    }
    const taxable = subtotal - discount;
    const tax = Math.round(((taxable * 15) / 100) * 100) / 100;
    const total = taxable + tax;
    return { subtotal, discount, taxable, tax, total };
  }, [cart]);

  async function addToCart(product: Product) {
    if (!selectedWarehouse) {
      toast.error("اختر مستودع أولاً");
      return;
    }
    const stock = qty(product.id, selectedWarehouse);
    if (stock <= 0) {
      toast.error("غير متوفر في المخزن المحدد");
      return;
    }
    const existing = cart.find(
      (i) => i.product.id === product.id && i.price === product.price && i.tier === "price",
    );
    if (existing) {
      if (existing.qty >= stock) {
        toast.error("الكمية تتجاوز المخزون");
        return;
      }
      setCart((c) => c.map((i) => (i.id === existing.id ? { ...i, qty: i.qty + 1 } : i)));
    } else {
      setCart((c) => [
        ...c,
        {
          id: crypto.randomUUID(),
          product,
          qty: 1,
          price: product.price,
          tier: "price",
          warehouseId: selectedWarehouse,
          unitName: product.unit,
          lineDiscountPct: 0,
          lineDiscountYER: 0,
          note: "",
        },
      ]);
    }
    setShowProductSearch(false);
    setSearchQuery("");
    toast.success(`أضيف ${product.name}`);
  }

  function updateLine(id: string, patch: Partial<QuoteItem>) {
    setCart((c) =>
      c.map((item) => {
        if (item.id !== id) return item;
        const updated = { ...item, ...patch };
        if (
          patch.qty !== undefined ||
          patch.price !== undefined ||
          patch.lineDiscountPct !== undefined
        ) {
          const lineTotal = updated.price * updated.qty;
          const discountPct = updated.lineDiscountPct ?? 0;
          const discountYER = Math.round(((lineTotal * discountPct) / 100) * 100) / 100;
          return { ...updated, lineDiscountYER: discountYER };
        }
        return updated;
      }),
    );
  }

  function removeLine(id: string) {
    setCart((c) => c.filter((i) => i.id !== id));
  }

  function buildPayload(st: "draft" | "sent" | "accepted" | "rejected" | "expired" | "converted") {
    return {
      customer_id: selectedCustomer?.id ?? null,
      customer_name: selectedCustomer?.name ?? "نقدي",
      warehouse_id: selectedWarehouse,
      currency_code: "YER",
      exchange_rate_to_yer: 1,
      subtotal_yer: totals.subtotal,
      discount_yer: totals.discount,
      tax_yer: totals.tax,
      total_yer: totals.total,
      status: st,
      notes,
      terms,
      quotation_date: quotationDate,
      valid_until: validUntil,
      sales_rep_id: selectedRep || null,
    };
  }

  async function persistDocument(target: typeof status = status) {
    if (mutation.current) return;
    if (!canAction("sales.draft")) {
      toast.error("غير مصرح بحفظ المستند");
      return;
    }
    if (!cart.length || !warehouses.some((row) => row.id === selectedWarehouse)) {
      toast.error("اختر المستودع وأضف أصنافًا أولًا");
      return;
    }
    if (quoteId && true && status === "converted") {
      toast.error("هذا المستند محوّل؛ أنشئ نسخة للتعديل");
      return;
    }
    mutation.current = true;
    setIsSaving(true);
    try {
      const stableId = quoteId ?? (pendingId.current ??= crypto.randomUUID());
      const saved = await persistCompanionSalesDocument(
        "quote",
        stableId,
        buildPayload(target),
        cart.map((item) => ({
          product_id: item.product.id,
          quantity: item.qty,
          unit_price_yer: item.price,
          price_tier: item.tier,
          unit_name: item.unitName,
          line_discount_yer: item.lineDiscountYER,
          note: item.note,
        })),
      );
      setQuoteId(saved.id);
      setQuoteNumber(String(saved.number));
      setStatus(target);
      toast.success(target === status ? "تم حفظ المستند وبنوده" : "تم حفظ المستند وتحديث حالته");
      if (directPrint.config.autoPrint) {
        printQuote(saved.id, String(saved.number));
      }
      void loadQuotations();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      mutation.current = false;
      setIsSaving(false);
    }
  }
  const saveDraft = () => void persistDocument();
  const changeStatus = (target: typeof status) => void persistDocument(target);
  const sendQuote = () => changeStatus("sent");

  useEffect(() => {
    const onShortcut = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key === "Enter" &&
        !isSaving &&
        canAction("sales.draft") &&
        status !== "converted" &&
        cart.length > 0 &&
        Boolean(selectedWarehouse)
      ) {
        e.preventDefault();
        void persistDocument();
      }
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  });

  function buildQuoteSummaryText(
    docNumber: string | number,
    customerName: string,
    totalAmount: number,
    dateStr: string,
    validStr: string,
    lineCount: number,
  ) {
    return buildDocumentShareText(
      `عرض سعر #${docNumber || "مسودة"}`,
      [
        `العميل: ${customerName || "نقدي"}`,
        `التاريخ: ${dateStr}${validStr ? ` · صالح حتى: ${validStr}` : ""}`,
        `عدد البنود: ${lineCount}`,
        `الإجمالي: ${formatMoney(totalAmount)}`,
      ],
      extractDocumentBranding(settings, "عرض أسعار"),
    );
  }

  async function convertToInvoice(targetId: string | null = quoteId) {
    if (!targetId || mutation.current || !canAction("sales.post")) return;
    mutation.current = true;
    setIsSaving(true);
    try {
      const invoice = await convertCompanionSalesDocument("quote", targetId);
      if (targetId === quoteId) setStatus("converted");
      setInspectedQuote(null);
      toast.success(`تم إنشاء مسودة الفاتورة #${invoice.number}`);
      void loadQuotations();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      mutation.current = false;
      setIsSaving(false);
    }
  }

  async function openDocument(row: Quotation & { quotation_items?: Tables<"quotation_items">[] }) {
    if (mutation.current) return;
    if (
      cart.length &&
      !(await confirmAction({
        title: "فتح مستند آخر؟",
        description: "احفظ تعديلات المستند الحالي أولًا إذا أردت الاحتفاظ بها.",
        confirmLabel: "فتح المستند",
        variant: "warning",
      }))
    )
      return;
    try {
      const restored = restoreCompanionItems(
        row.quotation_items ?? [],
        products,
        row.warehouse_id,
        Number(row.discount_yer),
      );
      if (row.customer_id && !customers.some((customer) => customer.id === row.customer_id))
        throw new Error("العميل المرتبط بالمستند غير متاح");
      pendingId.current = null;
      setQuoteId(row.id);
      setQuoteNumber(String(row.number));
      setSelectedCustomer(customers.find((item) => item.id === row.customer_id) ?? null);
      setSelectedWarehouse(row.warehouse_id);
      setSelectedRep(row.sales_rep_id ?? "");
      setNotes(row.notes);
      setStatus(
        (QUOTE_STATUSES.find((option) => option.value === row.status)?.value ??
          "draft") as typeof status,
      );
      setCart(restored);
      setQuotationDate(row.quotation_date ?? todayISO(tz));
      setValidUntil(row.valid_until ?? "");
      setTerms(row.terms);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  function printQuote(targetId: string | null = quoteId, targetNumber: string = quoteNumber) {
    if (!targetId) return;
    const branding = extractDocumentBranding(settings, "عرض أسعار");
    const statusLabel = QUOTE_STATUSES.find((s) => s.value === status)?.label || status;
    const docNumber = String(targetNumber || targetId);
    const html = buildStyledSalesDocumentHtml(
      {
        title: "عرض أسعار",
        number: docNumber,
        statusLabel,
        accent: "violet",
        branding,
        metaItems: [
          { label: "العميل", value: selectedCustomer?.name || "نقدي" },
          { label: "المندوب", value: reps.find((r) => r.id === selectedRep)?.name || "—" },
          {
            label: "المستودع",
            value: warehouses.find((w) => w.id === selectedWarehouse)?.name || "—",
          },
          { label: "تاريخ العرض", value: quotationDate },
          { label: "صالح حتى", value: validUntil || "—" },
          { label: "الحالة", value: statusLabel },
        ],
        columns: [
          { label: "#", align: "center" },
          { label: "الصنف", align: "right" },
          { label: "الوحدة", align: "center" },
          { label: "الكمية", align: "center" },
          { label: "السعر", align: "left" },
          { label: "خصم%", align: "center" },
          { label: "خصم", align: "left" },
          { label: "الإجمالي", align: "left" },
        ],
        rows: cart.map((item, idx) => [
          idx + 1,
          item.note ? `${item.product.name}\n${item.note}` : item.product.name,
          item.unitName,
          item.qty,
          item.price.toFixed(2),
          `${item.lineDiscountPct}%`,
          item.lineDiscountYER.toFixed(2),
          (item.price * item.qty - item.lineDiscountYER).toFixed(2),
        ]),
        totals: [
          { label: "المجموع", value: totals.subtotal.toFixed(2) },
          ...(totals.discount > 0
            ? [{ label: "الخصم", value: `-${totals.discount.toFixed(2)}` }]
            : []),
          { label: "الضريبة (15%)", value: totals.tax.toFixed(2) },
          { label: "إجمالي العرض", value: totals.total.toFixed(2), highlight: true },
        ],
        terms: terms || null,
        notes: notes || null,
        signatures: ["إعداد قسم المبيعات", "موافقة العميل"],
        thermalItems: cart.map((item) => ({
          name: item.product.name,
          quantity: item.qty,
          total: item.price * item.qty - item.lineDiscountYER,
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
        title: "Quotation",
        number: docNumber,
        customer: selectedCustomer?.name || "Cash",
        lines: cart.map((item) => ({
          name: item.product.name,
          qty: item.qty,
          total: item.price * item.qty - item.lineDiscountYER,
        })),
        totalLabel: "Total",
        totalValue: totals.total.toFixed(2),
        footer: directPrint.config.footerNote || branding.marketingSlogan || "Thank you",
      },
      onPopupBlocked: () =>
        toast.error("تعذر فتح نافذة الطباعة؛ فعّل الطباعة المباشرة أو اسمح بالنوافذ المنبثقة"),
    });
  }

  function duplicateQuote() {
    if (!quoteId) {
      toast.error("لا يوجد عرض للنسخ");
      return;
    }
    pendingId.current = null;
    setQuoteId(null);
    setQuoteNumber("");
    setStatus("draft");
    toast.success("جاهز لحفظ نسخة جديدة");
  }

  function resetForm() {
    setCart([]);
    setSelectedCustomer(null);
    setSelectedRep("");
    setQuotationDate(todayISO(tz));
    const days = catalogSettings.defaultValidityDays || 30;
    setValidUntil(new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
    setNotes("");
    setTerms(catalogSettings.defaultTerms || "");
    pendingId.current = null;
    setQuoteId(null);
    setQuoteNumber("");
    setStatus("draft");
  }

  const statusConfig = QUOTE_STATUSES.find((s) => s.value === status) || QUOTE_STATUSES[0];

  return (
    <AppShell>
      <div className="h-full flex flex-col">
        <header className="sticky top-0 z-10 flex flex-wrap items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2">
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg font-bold text-info">عروض الأسعار</h1>
            {quoteNumber && (
              <Badge variant="secondary" className="tabular-nums">
                #{quoteNumber}
              </Badge>
            )}
            <Badge className={statusConfig.color}>{statusConfig.label}</Badge>
          </div>
          <div className="flex-1" />
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="h-8 rounded-md border-primary/40 bg-secondary px-2.5 text-xs font-semibold text-secondary-foreground hover:bg-primary/15 hover:text-primary"
              onClick={saveDraft}
              disabled={isSaving || !canAction("sales.draft") || status === "converted"}
            >
              <Save className="size-3.5" /> حفظ مسودة
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 rounded-md border-primary/35 bg-primary/10 px-2.5 text-xs font-semibold text-primary hover:bg-primary/20"
              onClick={() => printQuote()}
              disabled={!quoteId}
            >
              <Printer className="size-3.5" /> طباعة
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 rounded-md border-info/40 bg-info-soft px-2.5 text-xs font-semibold text-info hover:bg-info/20"
              onClick={sendQuote}
              disabled={!quoteId || status !== "draft"}
            >
              <Send className="size-3.5" /> إرسال
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 rounded-md border-accent-foreground/25 bg-accent px-2.5 text-xs font-semibold text-accent-foreground hover:bg-accent/80"
              onClick={duplicateQuote}
              disabled={!quoteId}
            >
              <Copy className="size-3.5" /> نسخة
            </Button>
            <Button
              size="sm"
              className="h-8 rounded-md bg-info px-3 text-xs font-bold text-primary-foreground shadow-xs hover:bg-info/90"
              onClick={saveDraft}
              disabled={isSaving || !canAction("sales.draft") || status === "converted"}
            >
              <CheckCircle2 className="size-3.5" />{" "}
              {directPrint.config.autoPrint ? "حفظ وطباعة" : "حفظ"}
            </Button>
          </div>
          <DirectPrintBar
            screen="quotations"
            userId={session?.user.id}
            branding={extractDocumentBranding(settings, "عرض أسعار")}
          />
        </header>
        <main className="flex-1 overflow-auto p-3">
          <div className="grid gap-3 lg:grid-cols-3">
            <div className="space-y-3 lg:col-span-2">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">بيانات العرض</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                    <div>
                      <Label>العميل</Label>
                      <div className="flex gap-2">
                        <Select
                          value={selectedCustomer?.id || "cash-customer"}
                          onValueChange={(v) =>
                            setSelectedCustomer(customers.find((c) => c.id === v) || null)
                          }
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="اختر عميل" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="cash-customer">نقدي</SelectItem>
                            {customers.map((c) => (
                              <SelectItem key={c.id} value={c.id}>
                                {c.name} - ${formatNumber(c.balance_yer || 0)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button
                          variant="outline"
                          size="icon"
                          onClick={() => setShowCustomerDialog(true)}
                        >
                          <UserPlus className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                    <div>
                      <Label>المندوب</Label>
                      <Select value={selectedRep} onValueChange={setSelectedRep}>
                        <SelectTrigger>
                          <SelectValue placeholder="اختر" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="">—</SelectItem>
                          {reps.map((r) => (
                            <SelectItem key={r.id} value={r.id}>
                              {r.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label>المستودع</Label>
                      <Select value={selectedWarehouse} onValueChange={setSelectedWarehouse}>
                        <SelectTrigger>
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
                    <div>
                      <Label>تاريخ العرض</Label>
                      <Input
                        type="date"
                        value={quotationDate}
                        onChange={(e) => setQuotationDate(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label>صالح حتى</Label>
                      <Input
                        type="date"
                        value={validUntil}
                        onChange={(e) => setValidUntil(e.target.value)}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <Label>الشروط والأحكام</Label>
                      <textarea
                        value={terms}
                        onChange={(e) => setTerms(e.target.value)}
                        rows={2}
                        className="w-full border rounded p-2"
                        placeholder="شروط الدفع، التوصيل، الضمان..."
                      />
                    </div>
                    <div className="md:col-span-4">
                      <Label>ملاحظات</Label>
                      <textarea
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        rows={2}
                        className="w-full border rounded p-2"
                        placeholder="ملاحظات داخلية..."
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-col xl:flex-row gap-3 items-start xl:items-center justify-between pb-2">
                  <CardTitle className="text-lg">بنود العرض</CardTitle>
                  <div className="flex flex-wrap gap-2 w-full xl:w-auto">
                    <Input
                      ref={searchInputRef}
                      placeholder="بحث صنف..."
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setShowProductSearch(true);
                      }}
                      className="w-full sm:w-64"
                    />
                    <Button variant="outline" onClick={() => setShowProductSearch(true)}>
                      <Plus className="h-4 w-4 me-1" /> إضافة صنف
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-10">#</TableHead>
                          <TableHead>الصنف</TableHead>
                          <TableHead className="w-24">الوحدة</TableHead>
                          <TableHead className="w-20">الكمية</TableHead>
                          <TableHead className="w-24">السعر</TableHead>
                          <TableHead className="w-20">الخصم%</TableHead>
                          <TableHead className="w-24">الخصم</TableHead>
                          <TableHead className="w-28">الإجمالي</TableHead>
                          <TableHead className="w-12"></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {cart.length === 0 ? (
                          <TableRow>
                            <TableCell
                              colSpan={9}
                              className="text-center py-8 text-muted-foreground"
                            >
                              لا توجد بنود. اضغط "إضافة صنف" أو ابحث أعلاه.
                            </TableCell>
                          </TableRow>
                        ) : (
                          cart.map((item, idx) => (
                            <TableRow key={item.id}>
                              <TableCell className="font-medium">{idx + 1}</TableCell>
                              <TableCell>
                                <div className="font-medium">{item.product.name}</div>
                                {item.note && (
                                  <div className="text-xs text-muted-foreground">{item.note}</div>
                                )}
                              </TableCell>
                              <TableCell>{item.unitName}</TableCell>
                              <TableCell>
                                <Input
                                  type="number"
                                  min="1"
                                  step="1"
                                  value={item.qty}
                                  onChange={(e) => {
                                    const n = Number(e.target.value) || 1;
                                    updateLine(item.id, { qty: n });
                                  }}
                                  className="w-full text-center"
                                />
                              </TableCell>
                              <TableCell>
                                <Input
                                  type="number"
                                  step="0.01"
                                  value={item.price}
                                  onChange={(e) => {
                                    const n = Number(e.target.value) || 0;
                                    updateLine(item.id, { price: n });
                                  }}
                                  className="w-full text-center"
                                />
                              </TableCell>
                              <TableCell>
                                <Input
                                  type="number"
                                  min="0"
                                  max="100"
                                  step="0.1"
                                  value={item.lineDiscountPct}
                                  onChange={(e) => {
                                    const n = Number(e.target.value) || 0;
                                    updateLine(item.id, { lineDiscountPct: n });
                                  }}
                                  className="w-full text-center"
                                />
                              </TableCell>
                              <TableCell className="font-medium text-success">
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
                                  className="text-destructive hover:bg-danger-soft"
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
                          <TableCell colSpan={4} className="font-bold text-start">
                            المجاميع
                          </TableCell>
                          <TableCell className="font-bold">{totals.subtotal.toFixed(2)}</TableCell>
                          <TableCell></TableCell>
                          <TableCell className="font-bold text-success">
                            -{totals.discount.toFixed(2)}
                          </TableCell>
                          <TableCell className="font-bold">{totals.tax.toFixed(2)}</TableCell>
                          <TableCell className="font-bold text-xl text-primary">
                            {totals.total.toFixed(2)}
                          </TableCell>
                          <TableCell></TableCell>
                        </TableRow>
                      </TableFooter>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            </div>

            <div className="space-y-4">
              <Card className="sticky top-20">
                <CardHeader>
                  <CardTitle className="text-lg">الإجماليات</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex justify-between text-sm">
                    <span>المجموع</span>
                    <span>{totals.subtotal.toFixed(2)}</span>
                  </div>
                  {totals.discount > 0 && (
                    <div className="flex justify-between text-sm text-success">
                      <span>خصم</span>
                      <span>-{totals.discount.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm">
                    <span>ضريبة (15%)</span>
                    <span>{totals.tax.toFixed(2)}</span>
                  </div>
                  <Separator />
                  <div className="flex justify-between text-xl font-bold text-info">
                    <span>الإجمالي</span>
                    <span>{formatMoney(totals.total)}</span>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">إجراءات</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 grid grid-cols-2 gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={saveDraft}
                    disabled={isSaving || !canAction("sales.draft") || status === "converted"}
                    className="col-span-2 h-8 border-primary/40 bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-primary/15 hover:text-primary"
                  >
                    <Save className="size-3.5" /> حفظ مسودة
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => printQuote()}
                    disabled={!quoteId}
                    className="col-span-2 h-8 border-primary/35 bg-primary/10 text-xs font-semibold text-primary hover:bg-primary/20"
                  >
                    <Printer className="size-3.5" /> طباعة
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={sendQuote}
                    disabled={!quoteId || status !== "draft"}
                    className="col-span-2 h-8 border-info/40 bg-info-soft text-xs font-semibold text-info hover:bg-info/20"
                  >
                    <Send className="size-3.5" /> إرسال للعميل
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => changeStatus("accepted")}
                    disabled={!quoteId || status === "accepted"}
                    className="h-8 bg-success text-xs font-semibold text-success-foreground hover:bg-success/90"
                  >
                    <Check className="size-3.5" /> قبول
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => changeStatus("rejected")}
                    disabled={!quoteId || status === "rejected"}
                    className="h-8 bg-destructive text-xs font-semibold text-destructive-foreground hover:bg-destructive/90"
                  >
                    <X className="size-3.5" /> رفض
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => void convertToInvoice()}
                    disabled={!quoteId || !["sent", "accepted"].includes(status)}
                    className="col-span-2 h-9 bg-primary text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90"
                  >
                    <FileText className="size-3.5" /> تحويل لفاتورة
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="col-span-2 h-8 border-destructive/35 bg-danger-soft text-xs font-semibold text-destructive hover:bg-destructive hover:text-destructive-foreground"
                    onClick={async () => {
                      if (
                        cart.length &&
                        (await confirmAction({
                          title: "مسح العرض بالكامل؟",
                          description: "سيتم حذف جميع الأصناف وإعادة ضبط النموذج.",
                          confirmLabel: "مسح العرض",
                          variant: "destructive",
                        }))
                      )
                        resetForm();
                    }}
                  >
                    <Trash2 className="size-3.5" /> مسح العرض
                  </Button>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">العروض المحفوظة</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  <Input
                    aria-label="بحث في سجل المستندات"
                    placeholder="رقم المستند أو اسم العميل"
                    value={recordsQuery}
                    onChange={(event) => setRecordsQuery(event.target.value)}
                  />
                  {recordsError && (
                    <p role="alert" className="py-2 text-destructive">
                      تعذّر تحميل السجل: {recordsError}
                    </p>
                  )}

                  <div className="flex gap-2 mb-2">
                    <Select value={filterStatus} onValueChange={setFilterStatus}>
                      <SelectTrigger className="w-40">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">الكل</SelectItem>
                        {QUOTE_STATUSES.map((s) => (
                          <SelectItem key={s.value} value={s.value}>
                            {s.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button variant="outline" size="sm" onClick={loadQuotations}>
                      <RefreshCw className="h-4 w-4 me-1" /> تحديث
                    </Button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/30 px-2.5 py-1.5 text-xs text-muted-foreground tabular-nums">
                    <span>{filteredQuotes.length} عرض</span>
                    <strong className="text-foreground">{formatMoney(filteredQuotesTotal)}</strong>
                  </div>
                  <div className="max-h-64 overflow-y-auto space-y-1">
                    {filteredQuotes.length === 0 ? (
                      <p className="text-center text-muted-foreground py-4">لا توجد عروض</p>
                    ) : (
                      filteredQuotes.map((q) => (
                        <div key={q.id} className="flex items-center gap-1">
                          <Button
                            variant="outline"
                            className="flex-1 justify-start gap-3 text-start p-2 h-auto"
                            onClick={() => openDocument(q)}
                          >
                            <div className="flex-1 text-start min-w-0">
                              <div className="font-medium text-sm truncate">
                                #{q.number} · {q.customer_name}
                              </div>
                              <div className="text-xs text-muted-foreground tabular-nums">
                                {formatMoney(q.total_yer || 0)} ·{" "}
                                {new Date(q.created_at).toLocaleDateString("ar")}
                              </div>
                            </div>
                            <Badge
                              className={
                                QUOTE_STATUSES.find((s) => s.value === q.status)?.color ||
                                "bg-muted text-muted-foreground"
                              }
                            >
                              {QUOTE_STATUSES.find((s) => s.value === q.status)?.label || q.status}
                            </Badge>
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-8 shrink-0"
                            aria-label={`معاينة عرض سعر #${q.number}`}
                            onClick={() => setInspectedQuote(q)}
                          >
                            <Eye className="size-4 text-muted-foreground" />
                          </Button>
                        </div>
                      ))
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </main>
      </div>

      {/* Slide-Over Quotation Quick Inspector */}
      <Sheet
        open={Boolean(inspectedQuote)}
        onOpenChange={(open) => !open && setInspectedQuote(null)}
      >
        <SheetContent side="left" className="w-full overflow-y-auto sm:max-w-lg" dir="rtl">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <FileText className="size-4 text-info" />
              <span>عرض سعر #{inspectedQuote?.number}</span>
            </SheetTitle>
            <SheetDescription>
              {inspectedQuote?.customer_name || "نقدي"} · {inspectedQuote?.quotation_date || ""}
              {inspectedQuote?.valid_until ? ` · صالح حتى ${inspectedQuote.valid_until}` : ""}
            </SheetDescription>
          </SheetHeader>
          {inspectedQuote &&
            (() => {
              const items = inspectedQuote.quotation_items ?? [];
              const productMap = new Map(products.map((p) => [p.id, p]));
              const shareText = buildQuoteSummaryText(
                inspectedQuote.number,
                inspectedQuote.customer_name || "نقدي",
                Number(inspectedQuote.total_yer || 0),
                inspectedQuote.quotation_date || "",
                inspectedQuote.valid_until || "",
                items.length,
              );
              return (
                <div className="mt-4 space-y-4 text-sm">
                  <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border bg-muted/30 p-3">
                    <div>
                      <div className="text-xs text-muted-foreground">الإجمالي النهائي</div>
                      <div className="text-lg font-bold text-primary tabular-nums">
                        {formatMoney(Number(inspectedQuote.total_yer || 0))}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">الحالة</div>
                      <div className="font-bold">
                        {QUOTE_STATUSES.find((s) => s.value === inspectedQuote.status)?.label ??
                          inspectedQuote.status}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h4 className="font-bold">بنود العرض ({items.length})</h4>
                    <div className="overflow-hidden rounded-lg border border-border">
                      <table className="w-full text-xs [&_th]:bg-muted/50 [&_th]:px-2.5 [&_th]:py-2 [&_th]:text-start [&_td]:px-2.5 [&_td]:py-2">
                        <thead>
                          <tr className="border-b border-border">
                            <th>الصنف</th>
                            <th className="text-end">الكمية</th>
                            <th className="text-end">السعر</th>
                            <th className="text-end">الإجمالي</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {items.map((item) => (
                            <tr key={item.id}>
                              <td className="font-medium">
                                {productMap.get(item.product_id)?.name ??
                                  item.product_id.slice(0, 8)}
                              </td>
                              <td className="text-end tabular-nums">{item.quantity}</td>
                              <td className="text-end tabular-nums">
                                {formatMoney(Number(item.unit_price_yer || 0))}
                              </td>
                              <td className="text-end font-semibold tabular-nums">
                                {formatMoney(
                                  Number(item.quantity) * Number(item.unit_price_yer || 0) -
                                    Number(item.line_discount_yer || 0),
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                    <Button
                      size="sm"
                      className="flex-1"
                      onClick={() => {
                        const row = inspectedQuote;
                        setInspectedQuote(null);
                        void openDocument(row);
                      }}
                    >
                      <Edit className="size-3.5 me-1.5" />
                      فتح في المحرر
                    </Button>
                    {["sent", "accepted"].includes(inspectedQuote.status) &&
                      canAction("sales.post") && (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={isSaving}
                          onClick={() => void convertToInvoice(inspectedQuote.id)}
                        >
                          <FileText className="size-3.5 me-1.5" />
                          تحويل لفاتورة
                        </Button>
                      )}
                    {catalogSettings.allowWhatsAppShare && advancedOps.autoWhatsAppAlerts && (
                      <Button asChild size="sm" variant="outline">
                        <a
                          href={buildWhatsAppUrl(shareText)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <MessageSquare className="size-3.5 me-1.5 text-success" />
                          واتساب
                        </a>
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        void navigator.clipboard?.writeText(shareText).then(
                          () => toast.success("تم نسخ ملخص العرض"),
                          () => toast.error("تعذّر النسخ"),
                        );
                      }}
                    >
                      <Copy className="size-3.5 me-1.5" />
                      نسخ
                    </Button>
                  </div>
                </div>
              );
            })()}
        </SheetContent>
      </Sheet>

      <Dialog open={showCustomerDialog} onOpenChange={setShowCustomerDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>اختر عميل</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 p-4">
            <div className="flex gap-2">
              <Input
                placeholder="بحث..."
                value={customerQuery}
                onChange={(e) => setCustomerQuery(e.target.value)}
                autoFocus
              />
              {canAction("customers.manage") && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowNewCustomerDialog(true)}
                >
                  <UserPlus className="size-4 me-1" />
                  جديد
                </Button>
              )}
            </div>
            <div className="max-h-64 overflow-y-auto space-y-1">
              <Button
                variant="outline"
                className="w-full justify-start"
                onClick={() => {
                  setSelectedCustomer(null);
                  setShowCustomerDialog(false);
                }}
              >
                <User className="h-4 w-4 me-2" /> نقدي
              </Button>
              {(() => {
                const matched = customers.filter((c) =>
                  matchesSearch([c.name, c.phone, c.code], customerQuery),
                );
                if (!matched.length && customerQuery.trim()) {
                  return (
                    <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground space-y-2">
                      <p>لا يوجد عميل مطابق لـ «{customerQuery.trim()}»</p>
                      {canAction("customers.manage") && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => setShowNewCustomerDialog(true)}
                        >
                          <UserPlus className="size-3.5 me-1" />
                          إضافة عميل باسم «{customerQuery.trim()}»
                        </Button>
                      )}
                    </div>
                  );
                }
                return matched.map((c) => (
                  <Button
                    key={c.id}
                    variant="outline"
                    className="w-full justify-start gap-3"
                    onClick={() => {
                      setSelectedCustomer(c);
                      setShowCustomerDialog(false);
                    }}
                  >
                    <div className="flex-1 text-start">
                      <div className="font-medium">{c.name}</div>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        رصيد: {formatNumber(c.balance_yer || 0)}
                      </div>
                    </div>
                  </Button>
                ));
              })()}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <NewSalesCustomerDialog
        open={showNewCustomerDialog}
        onOpenChange={setShowNewCustomerDialog}
        initialName={customerQuery.trim()}
        onCreated={(created) => {
          const row = {
            id: created.id,
            name: created.name,
            phone: created.phone,
            code: created.code,
            balance_yer: created.balance_yer,
            active: true,
          } as Customer;
          setCustomers((prev) => [row, ...prev]);
          setSelectedCustomer(row);
          setShowCustomerDialog(false);
        }}
      />

      <Dialog open={showProductSearch} onOpenChange={setShowProductSearch}>
        <DialogContent className="max-w-3xl max-h-[80vh]">
          <DialogHeader>
            <DialogTitle>اختر صنف</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 p-4">
            <Input
              placeholder="بحث..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus
            />
            <div className="max-h-96 overflow-y-auto grid gap-2 sm:grid-cols-2">
              {filteredProducts.slice(0, 100).map((p) => (
                <Button
                  key={p.id}
                  variant="outline"
                  className="w-full justify-start gap-3 text-start"
                  onClick={() => {
                    addToCart(p);
                    setShowProductSearch(false);
                  }}
                >
                  <div className="flex-1 text-start">
                    <div className="font-medium">{p.name}</div>
                    <div className="text-xs text-muted-foreground tabular-nums">
                      {p.code} • {formatMoney(p.price)}
                    </div>
                  </div>
                  <Badge variant="secondary">{PRICE_TIER_LABELS.price}</Badge>
                </Button>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </AppShell>
  );
}

import { useConfirmDialog } from "@/components/ConfirmDialog";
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
  Undo2,
  Barcode,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { useInventory, type Product } from "@/hooks/use-inventory";
import { todayISO, useDefaultTodayDate, useSystemTimezone } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { useAuth } from "@/lib/use-auth";
import { useAutoFocusSearch } from "@/hooks/use-auto-focus-search";
import { findByCode, PRICE_TIERS, type PriceKey } from "@/lib/inventory-utils";
import { SaleLineUnitPicker } from "@/components/sales/SaleLineUnitPicker";
import { resolveLineUnitFactor, resolvePriceForUnit } from "@/lib/sale-unit-switch";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { enqueueRpc } from "@/lib/offline/rpc-queue";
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
import { extractDocumentBranding } from "@/lib/document-branding";
import {
  buildStyledSalesDocumentHtml,
  executeDirectPrint,
  useScreenDirectPrint,
} from "@/lib/direct-print";
import { DirectPrintBar } from "@/components/sales/DirectPrintBar";
import { formatCurrency, formatNumber } from "@/lib/arabic";

export const Route = createFileRoute("/sales/returns")({
  head: () => ({
    meta: [
      { title: "مرتجعات المبيعات | نظام المخزون الذكي" },
      { name: "description", content: "إدارة مرتجعات المبيعات بكل سهولة" },

      { property: "og:title", content: "مرتجعات المبيعات | نظام المخزون الذكي" },
      { property: "og:description", content: "إدارة مرتجعات المبيعات بكل سهولة" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SalesReturnsPage,
});

type Customer = Tables<"customers">;
type SalesRep = Tables<"sales_representatives">;
type Warehouse = Tables<"warehouses">;
type SalesInvoice = Tables<"sales_invoices"> & { items?: Tables<"sales_items">[] };

type ReturnItem = {
  id: string;
  product: Product;
  qty: number;
  price: number;
  tier: PriceKey;
  warehouseId: string;
  unitName: string;
  originalInvoiceId: string;
  originalInvoiceNumber: string;
  originalLineId: string;
  lineDiscountPct: number;
  lineDiscountYER: number;
  note: string;
};

const PRICE_TIER_LABELS: Record<PriceKey, string> = {
  price_wholesale: "جملة",
  price_half: "نصف جملة",
  price_bulk: "كمية",
  price_special: "سعر خاص",
  price: "تجزئة",
};

const RETURN_REASONS = [
  { value: "defective", label: "عيب مصنعي" },
  { value: "wrong_item", label: "صنف خاطئ" },
  { value: "damaged", label: "تالف" },
  { value: "expired", label: "منتهي الصلاحية" },
  { value: "customer_changed_mind", label: "تغيير رأي العميل" },
  { value: "other", label: "أخرى" },
] as const;

function SalesReturnsPage() {
  const { canAction, can, session } = useAuth();
  const directPrint = useScreenDirectPrint("returns", session?.user.id);
  const isAdmin = can("admin");
  const { products: inventoryProducts, settings } = useInventory();
  const tz = useSystemTimezone();
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [reps, setReps] = useState<SalesRep[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [invoices, setInvoices] = useState<SalesInvoice[]>([]);
  const { confirmAction, confirmDialog } = useConfirmDialog();
  const [cart, setCart] = useState<ReturnItem[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [selectedRep, setSelectedRep] = useState<string>("");
  const [selectedWarehouse, setSelectedWarehouse] = useState<string>("");
  const [selectedInvoice, setSelectedInvoice] = useState<SalesInvoice | null>(null);
  const [invoiceDate, setInvoiceDate] = useDefaultTodayDate();
  const [returnReason, setReturnReason] = useState<
    "defective" | "wrong_item" | "damaged" | "expired" | "customer_changed_mind" | "other"
  >("defective");
  const [notes, setNotes] = useState("");
  const [referenceNo, setReferenceNo] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [showInvoiceSearch, setShowInvoiceSearch] = useState(false);
  const [showProductSearch, setShowProductSearch] = useState(false);
  const [editingLine, setEditingLine] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isPosting, setIsPosting] = useState(false);
  const [status, setStatus] = useState<"draft" | "posted">("draft");
  const [returnId, setReturnId] = useState<string | null>(null);
  const [returnNumber, setReturnNumber] = useState<string>("");
  const [showCustomerDialog, setShowCustomerDialog] = useState(false);

  useAutoFocusSearch({
    enabled: !showProductSearch && !showInvoiceSearch && !showCustomerDialog,
    inputRef: searchInputRef,
    value: searchQuery,
    onChange: (val) => {
      setSearchQuery(val);
      setShowInvoiceSearch(Boolean(selectedCustomer));
      setShowProductSearch(!selectedCustomer && isAdmin);
    },
  });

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
      if (w.data?.[0]) setSelectedWarehouse(w.data[0].id);
    });
  }, []);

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

  const filteredInvoices = useMemo(() => {
    if (!searchQuery.trim()) return invoices;
    const q = searchQuery.trim().toLowerCase();
    return invoices.filter(
      (inv) => inv.number?.toString().includes(q) || inv.customer_name?.toLowerCase().includes(q),
    );
  }, [invoices, searchQuery]);

  const loadInvoicesForCustomer = useCallback(async (customerId: string) => {
    const { data } = await supabase
      .from("sales_invoices")
      .select("*, items:sales_items(*)")
      .eq("customer_id", customerId)
      .eq("status", "posted")
      .order("created_at", { ascending: false })
      .limit(100);
    setInvoices(data ?? []);
  }, []);

  useEffect(() => {
    if (selectedCustomer) loadInvoicesForCustomer(selectedCustomer.id);
    else setInvoices([]);
  }, [selectedCustomer, loadInvoicesForCustomer]);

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

  async function addFromInvoice(
    product: Product,
    invoice: SalesInvoice,
    line: Tables<"sales_items">,
  ) {
    if (!selectedWarehouse) {
      toast.error("اختر مستودع أولاً");
      return;
    }
    if (cart.some((i) => i.originalInvoiceId !== invoice.id)) {
      toast.error("أكمل المرتجع الحالي أولاً");
      return;
    }
    setSelectedInvoice(invoice);
    const existing = cart.find((i) => i.originalLineId === line.id);
    if (existing) {
      if (existing.qty >= line.quantity) {
        toast.error("الكمية تتجاوز الكمية الأصلية");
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
          price: line.unit_price_yer,
          tier: "price",
          warehouseId: selectedWarehouse,
          unitName: line.unit_name || "حبة",
          originalInvoiceId: invoice.id,
          originalInvoiceNumber: invoice.number?.toString() || "",
          originalLineId: line.id,
          lineDiscountPct: 0,
          lineDiscountYER: 0,
          note: "",
        },
      ]);
    }
    setShowInvoiceSearch(false);
    setSearchQuery("");
    toast.success(`أضيف ${product.name} من فاتورة #${invoice.number}`);
  }

  async function addToCart(product: Product) {
    if (!isAdmin) {
      toast.error("الإرجاع بدون فاتورة مقتصر على المدير فقط");
      return;
    }
    if (!selectedWarehouse) {
      toast.error("اختر مستودع أولاً");
      return;
    }
    if (cart.some((i) => i.originalLineId)) {
      toast.error("أكمل مرتجع الفاتورة أولاً");
      return;
    }
    setSelectedInvoice(null);
    const existing = cart.find(
      (i) => i.product.id === product.id && i.price === product.price && i.tier === "price",
    );
    if (existing) {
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
          unitName: "حبة",
          bonusQty: 0,
          lineDiscountPct: 0,
          lineDiscountYER: 0,
          originalInvoiceId: "",
          originalInvoiceNumber: "",
          originalLineId: "",
          note: "",
        },
      ]);
    }
    setShowProductSearch(false);
    setSearchQuery("");
    toast.success(`أضيف ${product.name}`);
  }

  function updateLine(id: string, patch: Partial<ReturnItem>) {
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

  function buildPayload(st: "draft" | "posted") {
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
      paid_amount: 0,
      payment_method: "credit",
      affects_drawer: false,
      status: st,
      notes: `مرتجع - ${RETURN_REASONS.find((r) => r.value === returnReason)?.label || returnReason}. ${notes}`,
      reference_no: referenceNo,
      sales_rep_id: selectedRep || null,
      invoice_date: invoiceDate,
      due_date: null,
      invoice_id: selectedInvoice?.id ?? null,
      operation_id: crypto.randomUUID(),
    };
  }

  async function saveDraft() {
    if (!cart.length) {
      toast.error("أضف أصنافاً أولاً");
      return;
    }
    if (!selectedWarehouse) {
      toast.error("اختر مستودع");
      return;
    }
    setIsSaving(true);
    try {
      // Returns are approved in one permission-checked step; there is no stored draft.
      toast.info("المرتجع يُعتمد مباشرة عند الضغط على الترحيل؛ بياناتك باقية في هذه الشاشة");
      return;
      toast.success("حُفظ كمسودة");
    } catch (e: unknown) {
      toast.error(errorMessage(e));
    } finally {
      setIsSaving(false);
    }
  }

  async function postAndPrint() {
    if (!cart.length) {
      toast.error("السلة فارغة");
      return;
    }
    if (!selectedWarehouse) {
      toast.error("اختر مستودع");
      return;
    }
    if (
      cart.some(
        (i) =>
          i.originalLineId &&
          (i.originalInvoiceId !== selectedInvoice?.id ||
            selectedInvoice.customer_id !== selectedCustomer?.id),
      )
    ) {
      toast.error("راجع العميل والفاتورة الأصلية");
      return;
    }
    if (!selectedCustomer) {
      if (
        !(await confirmAction({
          title: "المتابعة بدون عميل محدد؟",
          description: "سيتم تسجيل المرتجع كاسترجاع نقدي بدون ربطه بحساب عميل.",
          confirmLabel: "متابعة",
          variant: "warning",
        }))
      )
        return;
    }
    if ((!selectedInvoice || cart.some((i) => !i.originalLineId)) && !isAdmin) {
      toast.error("الإرجاع بدون فاتورة مقتصر على المدير فقط");
      return;
    }
    if (!canAction("returns.manage")) {
      toast.error("غير مصرح بالترحيل");
      return;
    }

    setIsPosting(true);
    try {
      const operationId = crypto.randomUUID();
      const reason = RETURN_REASONS.find((r) => r.value === returnReason)?.label || returnReason;
      const args = {
        _operation_id: operationId,
        _invoice_id: selectedInvoice?.id ?? null,
        _customer_id: selectedCustomer?.id ?? null,
        _customer_name: selectedCustomer?.name ?? "نقدي",
        _warehouse: selectedWarehouse,
        _currency_code: selectedInvoice?.currency_code ?? "YER",
        _rate_to_yer: selectedInvoice?.exchange_rate_to_yer ?? 1,
        // The value goes back to the customer's account when there is one, otherwise it is refunded in cash.
        _refund_kind: selectedCustomer ? "credit" : "cash",
        _payment_method: "نقدي",
        _notes: [`مرتجع - ${reason}`, notes, referenceNo ? `مرجع: ${referenceNo}` : ""]
          .filter(Boolean)
          .join(" · "),
        _items: cart.map((item) => {
          const unitName = item.unitName?.trim() || "حبة";
          const conversionFactor = resolveLineUnitFactor(item.product, unitName);
          return {
            original_line_id: item.originalLineId || null,
            product_id: item.product.id,
            quantity: item.qty,
            unit_name: unitName,
            conversion_factor: conversionFactor,
            unit_price_yer: Math.max(
              0,
              Math.round(((item.price * item.qty - (item.lineDiscountYER || 0)) / item.qty) * 100) /
                100,
            ),
            condition:
              returnReason === "defective" || returnReason === "damaged" ? "damaged" : "intact",
            disposition: "restock",
          };
        }),
      };
      if (!navigator.onLine) {
        await enqueueRpc({ id: operationId, name: "post_return_offline", args: args as never });
        toast.info("لا يوجد اتصال؛ سيُعتمد المرتجع عند عودة الاتصال");
        resetForm();
        return;
      }
      const { data: posted, error } = await supabase.rpc("post_return", args as never);
      if (error) throw new Error(error.message);
      const retId = posted as unknown as string;
      const { data: savedReturn } = await supabase
        .from("sales_returns")
        .select("number")
        .eq("id", retId)
        .maybeSingle();
      const retNum = String(savedReturn?.number ?? "");
      setReturnId(retId);
      setReturnNumber(retNum);
      toast.success(`تم ترحيل المرتجع - #${retNum}`);
      if (directPrint.config.autoPrint) printReturn(retId!, retNum!);
      resetForm();
    } catch (e: unknown) {
      toast.error(errorMessage(e));
    } finally {
      setIsPosting(false);
    }
  }

  function printReturn(_retId: string, num: string) {
    const branding = extractDocumentBranding(settings, "إشعار مرتجع مبيعات");
    const reasonLabel = RETURN_REASONS.find((r) => r.value === returnReason)?.label || returnReason;
    const html = buildStyledSalesDocumentHtml(
      {
        title: "إشعار مرتجع مبيعات",
        number: num,
        statusLabel: reasonLabel,
        accent: "crimson",
        branding,
        metaItems: [
          { label: "العميل", value: selectedCustomer?.name || "نقدي" },
          { label: "المندوب", value: reps.find((r) => r.id === selectedRep)?.name || "—" },
          {
            label: "المستودع",
            value: warehouses.find((w) => w.id === selectedWarehouse)?.name || "—",
          },
          { label: "تاريخ المرتجع", value: invoiceDate },
          { label: "سبب الإرجاع", value: reasonLabel },
          {
            label: "فاتورة أصلية",
            value:
              selectedInvoice?.number != null
                ? String(selectedInvoice.number)
                : "بدون فاتورة / متعددة",
          },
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
          { label: "إجمالي المرتجع", value: totals.total.toFixed(2), highlight: true },
        ],
        notes: notes || null,
        signatures: ["توقيع مسؤول المرتجعات", "توقيع العميل"],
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
        title: "Sales Return",
        number: num,
        customer: selectedCustomer?.name || "Cash",
        lines: cart.map((item) => ({
          name: item.product.name,
          qty: item.qty,
          total: item.price * item.qty - item.lineDiscountYER,
        })),
        totalLabel: "Return Total",
        totalValue: totals.total.toFixed(2),
        footer: directPrint.config.footerNote || branding.marketingSlogan || "Thank you",
      },
      onPopupBlocked: () =>
        toast.error("تعذر فتح نافذة الطباعة؛ فعّل الطباعة المباشرة أو اسمح بالنوافذ المنبثقة"),
    });
  }

  function resetForm() {
    setCart([]);
    setSelectedCustomer(null);
    setSelectedRep("");
    setSelectedInvoice(null);
    setInvoiceDate(todayISO(tz));
    setReturnReason("defective");
    setNotes("");
    setReferenceNo("");
    setReturnId(null);
    setReturnNumber("");
    setStatus("draft");
  }

  return (
    <AppShell title="مرتجعات المبيعات">
      <div className="h-full flex flex-col">
        <header className="sticky top-0 z-10 flex flex-wrap items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2">
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg font-bold text-destructive">مرتجعات المبيعات</h1>
            {returnNumber && (
              <Badge variant="secondary" className="bg-danger-soft text-destructive tabular-nums">
                #{returnNumber}
              </Badge>
            )}
            {status === "posted" ? (
              <Badge className="bg-success-soft text-success">مرحلة</Badge>
            ) : (
              <Badge className="bg-warning-soft text-warning-foreground">مسودة</Badge>
            )}
          </div>
          <div className="flex-1" />
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="h-8 rounded-md border-primary/40 bg-secondary px-2.5 text-xs font-semibold text-secondary-foreground hover:bg-primary/15 hover:text-primary"
              onClick={saveDraft}
              disabled={isSaving}
            >
              <Save className="size-3.5" /> حفظ مسودة
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 rounded-md border-primary/35 bg-primary/10 px-2.5 text-xs font-semibold text-primary hover:bg-primary/20"
              onClick={() => {
                if (returnId && returnNumber !== null) printReturn(returnId, returnNumber);
              }}
              disabled={!returnId}
            >
              <Printer className="size-3.5" /> طباعة
            </Button>
            <Button
              size="sm"
              className="h-8 rounded-md bg-destructive px-3 text-xs font-bold text-destructive-foreground shadow-xs hover:bg-destructive/90"
              onClick={postAndPrint}
              disabled={isPosting || cart.length === 0}
            >
              <CheckCircle2 className="size-3.5" />{" "}
              {directPrint.config.autoPrint ? "ترحيل وطباعة" : "ترحيل"}
            </Button>
          </div>
          <DirectPrintBar
            screen="returns"
            userId={session?.user.id}
            branding={extractDocumentBranding(settings, "إشعار مرتجع مبيعات")}
          />
        </header>
        <main className="flex-1 overflow-auto p-3">
          <div className="grid gap-3 lg:grid-cols-3">
            <div className="space-y-3 lg:col-span-2">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">بيانات المرتجع</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                    <div>
                      <Label>العميل *</Label>
                      <div className="flex gap-2">
                        <Select
                          value={selectedCustomer?.id || "__cash__"}
                          onValueChange={(v) =>
                            setSelectedCustomer(customers.find((c) => c.id === v) || null)
                          }
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="اختر عميل" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__cash__">نقدي (بدون عميل)</SelectItem>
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
                      <Select
                        value={selectedRep || "__none__"}
                        onValueChange={(v) => setSelectedRep(v === "__none__" ? "" : v)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="اختر" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">—</SelectItem>
                          {reps.map((r) => (
                            <SelectItem key={r.id} value={r.id}>
                              {r.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label>المستودع *</Label>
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
                      <Label>تاريخ المرتجع</Label>
                      <Input
                        type="date"
                        value={invoiceDate}
                        onChange={(e) => setInvoiceDate(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label>سبب المرتجع</Label>
                      <Select
                        value={returnReason}
                        onValueChange={(value) => {
                          const reason = RETURN_REASONS.find((item) => item.value === value);
                          if (reason) setReturnReason(reason.value);
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {RETURN_REASONS.map((r) => (
                            <SelectItem key={r.value} value={r.value}>
                              {r.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="md:col-span-2">
                      <Label>رقم المرجع</Label>
                      <Input
                        value={referenceNo}
                        onChange={(e) => setReferenceNo(e.target.value)}
                        placeholder="فاتورة أصلية، سبب..."
                      />
                    </div>
                    <div className="md:col-span-4">
                      <Label>ملاحظات</Label>
                      <textarea
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        rows={2}
                        className="w-full border rounded p-2"
                        placeholder="ملاحظات إضافية..."
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-col xl:flex-row gap-3 items-start xl:items-center justify-between pb-2">
                  <CardTitle className="text-lg">بنود المرتجع</CardTitle>
                  <div className="flex flex-wrap gap-2 w-full xl:w-auto">
                    <Input
                      ref={searchInputRef}
                      placeholder="بحث صنف أو فاتورة..."
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setShowInvoiceSearch(selectedCustomer ? true : false);
                        setShowProductSearch(!selectedCustomer && isAdmin);
                      }}
                      className="w-full sm:w-64"
                    />
                    {isAdmin && (
                      <Button variant="outline" onClick={() => setShowProductSearch(true)}>
                        <Plus className="h-4 w-4 me-1" /> إضافة صنف حر (مدير)
                      </Button>
                    )}
                    {selectedCustomer && (
                      <Button variant="outline" onClick={() => setShowInvoiceSearch(true)}>
                        <Barcode className="h-4 w-4 me-1" /> من فاتورة
                      </Button>
                    )}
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
                              {selectedCustomer
                                ? "اختر فاتورة أو ابحث صنف"
                                : isAdmin
                                  ? "اختر عميل أولاً لعرض فواتيره، أو أضف صنف حر"
                                  : "اختر عميل أولاً لعرض فواتيره وإرجاع أصناف منها"}
                            </TableCell>
                          </TableRow>
                        ) : (
                          cart.map((item, idx) => (
                            <TableRow key={item.id}>
                              <TableCell className="font-medium">{idx + 1}</TableCell>
                              <TableCell>
                                <div className="font-medium">{item.product.name}</div>
                                {item.originalInvoiceNumber && (
                                  <div className="text-xs text-muted-foreground">
                                    من فاتورة #${item.originalInvoiceNumber}
                                  </div>
                                )}
                                {item.note && (
                                  <div className="text-xs text-muted-foreground">{item.note}</div>
                                )}
                              </TableCell>
                              <TableCell className="min-w-28">
                                {item.originalLineId ? (
                                  <span>{item.unitName}</span>
                                ) : (
                                  <SaleLineUnitPicker
                                    compact
                                    product={item.product}
                                    unitName={item.unitName}
                                    onSelectUnit={(nextUnit) => {
                                      const resolved = resolvePriceForUnit(
                                        item.product,
                                        item.tier,
                                        nextUnit,
                                      );
                                      updateLine(item.id, {
                                        unitName: resolved.unitName,
                                        price: resolved.price,
                                      });
                                    }}
                                  />
                                )}
                              </TableCell>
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
                  <div className="flex justify-between text-xl font-bold text-destructive">
                    <span>إجمالي المرتجع</span>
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
                    disabled={isSaving}
                    className="col-span-2 h-8 border-primary/40 bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-primary/15 hover:text-primary"
                  >
                    <Save className="size-3.5" /> حفظ مسودة
                  </Button>
                  <Button
                    size="sm"
                    onClick={postAndPrint}
                    disabled={isPosting || cart.length === 0}
                    className="col-span-2 h-9 bg-destructive text-xs font-bold text-destructive-foreground shadow-xs hover:bg-destructive/90"
                  >
                    <CheckCircle2 className="size-3.5" /> ترحيل وطباعة
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 border-primary/35 bg-primary/10 text-xs font-semibold text-primary hover:bg-primary/20"
                    onClick={() => {
                      if (returnId && returnNumber !== null) printReturn(returnId, returnNumber);
                    }}
                    disabled={!returnId}
                  >
                    <Printer className="size-3.5" /> طباعة
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 border-destructive/35 bg-danger-soft text-xs font-semibold text-destructive hover:bg-destructive hover:text-destructive-foreground"
                    onClick={async () => {
                      if (
                        cart.length &&
                        (await confirmAction({
                          title: "مسح المرتجع بالكامل؟",
                          description: "سيتم حذف جميع الأصناف وإعادة ضبط النموذج.",
                          confirmLabel: "مسح المرتجع",
                          variant: "destructive",
                        }))
                      )
                        resetForm();
                    }}
                  >
                    <Trash2 className="size-3.5" /> مسح المرتجع
                  </Button>
                </CardContent>
              </Card>
            </div>
          </div>
        </main>
      </div>

      <Dialog open={showCustomerDialog} onOpenChange={setShowCustomerDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>اختر عميل</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 p-4">
            <Input
              placeholder="بحث..."
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus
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
                <User className="h-4 w-4 me-2" /> نقدي
              </Button>
              {customers
                .filter((c) => c.name.toLowerCase().includes(searchQuery.toLowerCase()))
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
                    <div className="flex-1 text-start">
                      <div className="font-medium">{c.name}</div>
                      <div className="text-xs text-muted-foreground">
                        رصيد: {formatNumber(c.balance_yer || 0)}
                      </div>
                    </div>
                  </Button>
                ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showInvoiceSearch} onOpenChange={setShowInvoiceSearch}>
        <DialogContent className="max-w-3xl max-h-[80vh]">
          <DialogHeader>
            <DialogTitle>اختر من فاتورة (${selectedCustomer?.name})</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 p-4">
            <Input
              placeholder="بحث في الفواتير..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus
            />
            <div className="max-h-96 overflow-y-auto space-y-2">
              {filteredInvoices
                .filter((inv) => inv.customer_id === selectedCustomer?.id)
                .map((inv) => (
                  <section key={inv.id}>
                    <h3 className="font-medium">
                      فاتورة #{inv.number} · {formatNumber(inv.total_yer || 0)}
                    </h3>
                    {inv.items?.map((line) => {
                      const product = products.find((p) => p.id === line.product_id);
                      return (
                        <Button
                          key={line.id}
                          variant="outline"
                          className="w-full justify-start"
                          disabled={!product}
                          onClick={() => product && addFromInvoice(product, inv, line)}
                        >
                          {product?.name ?? "صنف غير متاح"} · {line.quantity} {line.unit_name} ·{" "}
                          {formatNumber(line.unit_price_yer)}
                        </Button>
                      );
                    })}
                  </section>
                ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showProductSearch} onOpenChange={setShowProductSearch}>
        <DialogContent className="max-w-3xl max-h-[80vh]">
          <DialogHeader>
            <DialogTitle>إضافة صنف حر</DialogTitle>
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
                    <div className="text-xs text-muted-foreground">
                      {p.code} • ${p.price.toFixed(2)}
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

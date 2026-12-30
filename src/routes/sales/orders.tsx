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
  PackageCheck,
  Truck as TruckIcon,
  Box,
  CheckSquare,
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

export const Route = createFileRoute("/sales/orders")({
  head: () => ({
    meta: [
      { title: "أوامر البيع | نظام المخزون الذكي" },
      { name: "description", content: "إدارة أوامر البيع والتسليم" },

      { property: "og:title", content: "أوامر البيع | نظام المخزون الذكي" },
      { property: "og:description", content: "إدارة أوامر البيع والتسليم" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SalesOrdersPage,
});

type Customer = Tables<"customers">;
type SalesRep = Tables<"sales_representatives">;
type Warehouse = Tables<"warehouses">;
type SalesOrder = Tables<"sales_orders"> & { items?: Tables<"sales_order_items">[] };

type OrderItem = {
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

const ORDER_STATUSES = [
  {
    value: "draft",
    label: "مسودة",
    color: "bg-warning-soft text-warning-foreground",
    icon: "FileText",
  },
  { value: "confirmed", label: "مؤكد", color: "bg-secondary text-primary", icon: "CheckSquare" },
  {
    value: "processing",
    label: "قيد التجهيز",
    color: "bg-warning-soft text-warning-foreground",
    icon: "Box",
  },
  { value: "ready", label: "جاهز للتسليم", color: "bg-info-soft text-info", icon: "PackageCheck" },
  { value: "delivered", label: "مسلم", color: "bg-success-soft text-success", icon: "TruckIcon" },
  { value: "cancelled", label: "ملغي", color: "bg-danger-soft text-destructive", icon: "X" },
  {
    value: "invoiced",
    label: "محول لفاتورة",
    color: "bg-muted text-muted-foreground",
    icon: "Receipt",
  },
] as const;

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  FileText,
  CheckSquare,
  Box,
  PackageCheck,
  TruckIcon,
  X,
  Receipt,
};

function SalesOrdersPage() {
  const { canAction, session } = useAuth();
  const directPrint = useScreenDirectPrint("orders", session?.user.id);
  const user = session?.user;
  const { products: inventoryProducts, qty, settings } = useInventory();
  const tz = useSystemTimezone();
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [reps, setReps] = useState<SalesRep[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const { confirmAction, confirmDialog } = useConfirmDialog();
  const [cart, setCart] = useState<OrderItem[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [selectedRep, setSelectedRep] = useState<string>("");
  const [selectedWarehouse, setSelectedWarehouse] = useState<string>("");
  const [orderDate, setOrderDate] = useDefaultTodayDate();
  const [deliveryDate, setDeliveryDate] = useState("");
  const [notes, setNotes] = useState("");
  const [terms, setTerms] = useState("");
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
    "draft" | "confirmed" | "processing" | "ready" | "delivered" | "cancelled" | "invoiced"
  >("draft");
  const [orderId, setOrderId] = useState<string | null>(null);
  const [orderNumber, setOrderNumber] = useState<string>("");
  const [showCustomerDialog, setShowCustomerDialog] = useState(false);
  const [showNewCustomerDialog, setShowNewCustomerDialog] = useState(false);
  const [inspectedOrder, setInspectedOrder] = useState<
    (SalesOrder & { sales_order_items?: Tables<"sales_order_items">[] }) | null
  >(null);
  const [filterStatus, setFilterStatus] = useState<string>("all");

  useAutoFocusSearch({
    enabled: !showProductSearch && !showCustomerDialog && !showNewCustomerDialog && !inspectedOrder,
    inputRef: searchInputRef,
    value: searchQuery,
    onChange: (val) => {
      setSearchQuery(val);
      setShowProductSearch(true);
    },
  });

  const loadOrders = useCallback(async () => {
    let query = supabase
      .from("sales_orders")
      .select("*, sales_order_items(*)")
      .order("created_at", { ascending: false })
      .limit(100);
    if (filterStatus !== "all") query = query.eq("status", filterStatus);
    const { data, error } = await query;
    setRecordsError(error ? errorMessage(error) : "");
    if (error) return;
    setOrders(data ?? []);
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
    void loadOrders();
  }, [loadOrders]);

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

  const filteredOrders = useMemo(
    () =>
      orders.filter((row) => matchesSearch([String(row.number), row.customer_name], recordsQuery)),
    [orders, recordsQuery],
  );
  const filteredOrdersTotal = useMemo(
    () => filteredOrders.reduce((sum, o) => sum + Number(o.total_yer || 0), 0),
    [filteredOrders],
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

  function updateLine(id: string, patch: Partial<OrderItem>) {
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

  function buildPayload(
    st: "draft" | "confirmed" | "processing" | "ready" | "delivered" | "cancelled" | "invoiced",
  ) {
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
      order_date: orderDate,
      delivery_date: deliveryDate || null,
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
    if (orderId && true && status === "invoiced") {
      toast.error("هذا المستند محوّل؛ أنشئ نسخة للتعديل");
      return;
    }
    mutation.current = true;
    setIsSaving(true);
    try {
      const stableId = orderId ?? (pendingId.current ??= crypto.randomUUID());
      const saved = await persistCompanionSalesDocument(
        "order",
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
      setOrderId(saved.id);
      setOrderNumber(String(saved.number));
      setStatus(target);
      toast.success(target === status ? "تم حفظ المستند وبنوده" : "تم حفظ المستند وتحديث حالته");
      if (directPrint.config.autoPrint) {
        printOrder(saved.id, String(saved.number));
      }
      void loadOrders();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      mutation.current = false;
      setIsSaving(false);
    }
  }
  const saveDraft = () => void persistDocument();
  const changeStatus = (target: typeof status) => void persistDocument(target);

  useEffect(() => {
    const onShortcut = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key === "Enter" &&
        !isSaving &&
        canAction("sales.draft") &&
        status !== "invoiced" &&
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

  async function convertToInvoice(targetId: string | null = orderId) {
    if (!targetId || mutation.current || !canAction("sales.post")) return;
    mutation.current = true;
    setIsSaving(true);
    try {
      const invoice = await convertCompanionSalesDocument("order", targetId);
      if (targetId === orderId) setStatus("invoiced");
      setInspectedOrder(null);
      toast.success(`تم إنشاء مسودة الفاتورة #${invoice.number}`);
      void loadOrders();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      mutation.current = false;
      setIsSaving(false);
    }
  }

  async function openDocument(
    row: SalesOrder & { sales_order_items?: Tables<"sales_order_items">[] },
  ) {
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
        row.sales_order_items ?? [],
        products,
        row.warehouse_id,
        Number(row.discount_yer),
      );
      if (row.customer_id && !customers.some((customer) => customer.id === row.customer_id))
        throw new Error("العميل المرتبط بالمستند غير متاح");
      pendingId.current = null;
      setOrderId(row.id);
      setOrderNumber(String(row.number));
      setSelectedCustomer(customers.find((item) => item.id === row.customer_id) ?? null);
      setSelectedWarehouse(row.warehouse_id);
      setSelectedRep(row.sales_rep_id ?? "");
      setNotes(row.notes);
      setStatus(
        (ORDER_STATUSES.find((option) => option.value === row.status)?.value ??
          "draft") as typeof status,
      );
      setCart(restored);
      setOrderDate(row.order_date ?? todayISO(tz));
      setDeliveryDate(row.delivery_date ?? "");
      setTerms(row.terms);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  function printOrder(targetId: string | null = orderId, targetNumber: string = orderNumber) {
    if (!targetId) return;
    const statusConfig = ORDER_STATUSES.find((s) => s.value === status) || ORDER_STATUSES[0];
    const branding = extractDocumentBranding(settings, "أمر بيع");
    const docNumber = String(targetNumber || targetId);
    const html = buildStyledSalesDocumentHtml(
      {
        title: "أمر / طلب بيع",
        number: docNumber,
        statusLabel: statusConfig.label,
        accent: "blue",
        branding,
        metaItems: [
          { label: "العميل", value: selectedCustomer?.name || "نقدي" },
          { label: "المندوب", value: reps.find((r) => r.id === selectedRep)?.name || "—" },
          {
            label: "المستودع",
            value: warehouses.find((w) => w.id === selectedWarehouse)?.name || "—",
          },
          { label: "تاريخ الأمر", value: orderDate },
          { label: "تاريخ التسليم المتوقع", value: deliveryDate || "—" },
          { label: "الحالة", value: statusConfig.label },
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
          { label: "الإجمالي", value: totals.total.toFixed(2), highlight: true },
        ],
        terms: terms || null,
        notes: notes || null,
        signatures: ["توقيع المبيعات", "اعتماد العميل"],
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
        title: "Sales Order",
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

  function duplicateOrder() {
    if (!orderId) {
      toast.error("لا يوجد أمر للنسخ");
      return;
    }
    pendingId.current = null;
    setOrderId(null);
    setOrderNumber("");
    setStatus("draft");
    toast.success("جاهز لحفظ نسخة جديدة");
  }

  function resetForm() {
    setCart([]);
    setSelectedCustomer(null);
    setSelectedRep("");
    setOrderDate(todayISO(tz));
    setDeliveryDate("");
    setNotes("");
    setTerms("");
    pendingId.current = null;
    setOrderId(null);
    setOrderNumber("");
    setStatus("draft");
  }

  const statusConfig = ORDER_STATUSES.find((s) => s.value === status) || ORDER_STATUSES[0];
  const StatusIcon = ICON_MAP[statusConfig.icon] ?? FileText;

  return (
    <AppShell>
      <div className="h-full flex flex-col">
        <header className="sticky top-0 z-10 flex flex-wrap items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2">
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg font-bold text-primary">أوامر البيع</h1>
            {orderNumber && (
              <Badge variant="secondary" className="tabular-nums">
                #{orderNumber}
              </Badge>
            )}
            <Badge className={statusConfig.color}>
              <StatusIcon className="me-1 size-3" />
              {statusConfig.label}
            </Badge>
          </div>
          <div className="flex-1" />
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="h-8 rounded-md border-primary/40 bg-secondary px-2.5 text-xs font-semibold text-secondary-foreground hover:bg-primary/15 hover:text-primary"
              onClick={saveDraft}
              disabled={isSaving || !canAction("sales.draft") || status === "invoiced"}
            >
              <Save className="size-3.5" /> حفظ مسودة
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 rounded-md border-primary/35 bg-primary/10 px-2.5 text-xs font-semibold text-primary hover:bg-primary/20"
              onClick={() => printOrder()}
              disabled={!orderId}
            >
              <Printer className="size-3.5" /> طباعة
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 rounded-md border-accent-foreground/25 bg-accent px-2.5 text-xs font-semibold text-accent-foreground hover:bg-accent/80"
              onClick={duplicateOrder}
              disabled={!orderId}
            >
              <Copy className="size-3.5" /> نسخة
            </Button>
            <Button
              size="sm"
              className="h-8 rounded-md bg-primary px-3 text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90"
              onClick={saveDraft}
              disabled={isSaving || !canAction("sales.draft") || status === "invoiced"}
            >
              <CheckCircle2 className="size-3.5" />{" "}
              {directPrint.config.autoPrint ? "حفظ وطباعة" : "حفظ"}
            </Button>
          </div>
          <DirectPrintBar
            screen="orders"
            userId={session?.user.id}
            branding={extractDocumentBranding(settings, "أمر بيع")}
          />
        </header>
        <main className="flex-1 overflow-auto p-3">
          <div className="grid gap-3 lg:grid-cols-3">
            <div className="space-y-3 lg:col-span-2">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">بيانات الأمر</CardTitle>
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
                      <Label>تاريخ الأمر</Label>
                      <Input
                        type="date"
                        value={orderDate}
                        onChange={(e) => setOrderDate(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label>تاريخ التسليم المتوقع</Label>
                      <Input
                        type="date"
                        value={deliveryDate}
                        onChange={(e) => setDeliveryDate(e.target.value)}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <Label>الشروط</Label>
                      <textarea
                        value={terms}
                        onChange={(e) => setTerms(e.target.value)}
                        rows={2}
                        className="w-full border rounded p-2"
                        placeholder="شروط التوصيل، الدفع..."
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
                  <CardTitle className="text-lg">بنود الأمر</CardTitle>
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
                  <div className="flex justify-between text-xl font-bold text-primary">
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
                    disabled={isSaving || !canAction("sales.draft") || status === "invoiced"}
                    className="col-span-2 h-8 border-primary/40 bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-primary/15 hover:text-primary"
                  >
                    <Save className="size-3.5" /> حفظ مسودة
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => printOrder()}
                    disabled={!orderId}
                    className="col-span-2 h-8 border-primary/35 bg-primary/10 text-xs font-semibold text-primary hover:bg-primary/20"
                  >
                    <Printer className="size-3.5" /> طباعة
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => changeStatus("confirmed")}
                    disabled={!orderId || status === "confirmed"}
                    className="h-8 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                  >
                    <CheckSquare className="size-3.5" /> تأكيد
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => changeStatus("processing")}
                    disabled={!orderId || status === "processing"}
                    className="h-8 bg-warning text-xs font-semibold text-warning-foreground hover:bg-warning/90"
                  >
                    <Box className="size-3.5" /> قيد التجهيز
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => changeStatus("ready")}
                    disabled={!orderId || status === "ready"}
                    className="h-8 bg-info text-xs font-semibold text-primary-foreground hover:bg-info/90"
                  >
                    <PackageCheck className="size-3.5" /> جاهز للتسليم
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => changeStatus("delivered")}
                    disabled={!orderId || status === "delivered"}
                    className="h-8 bg-success text-xs font-semibold text-success-foreground hover:bg-success/90"
                  >
                    <TruckIcon className="size-3.5" /> تسليم
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => void convertToInvoice()}
                    disabled={!orderId || !["delivered", "ready"].includes(status)}
                    className="col-span-2 h-9 bg-primary text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90"
                  >
                    <Receipt className="size-3.5" /> تحويل لفاتورة
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => changeStatus("cancelled")}
                    disabled={!orderId || status === "cancelled"}
                    className="col-span-2 h-8 bg-destructive text-xs font-semibold text-destructive-foreground hover:bg-destructive/90"
                  >
                    <X className="size-3.5" /> إلغاء
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="col-span-2 h-8 border-destructive/35 bg-danger-soft text-xs font-semibold text-destructive hover:bg-destructive hover:text-destructive-foreground"
                    onClick={async () => {
                      if (
                        cart.length &&
                        (await confirmAction({
                          title: "مسح الأمر بالكامل؟",
                          description: "سيتم حذف جميع الأصناف وإعادة ضبط النموذج.",
                          confirmLabel: "مسح الأمر",
                          variant: "destructive",
                        }))
                      )
                        resetForm();
                    }}
                  >
                    <Trash2 className="size-3.5" /> مسح الأمر
                  </Button>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">الأوامر المحفوظة</CardTitle>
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
                        {ORDER_STATUSES.map((s) => (
                          <SelectItem key={s.value} value={s.value}>
                            {s.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button variant="outline" size="sm" onClick={loadOrders}>
                      <RefreshCw className="h-4 w-4 me-1" /> تحديث
                    </Button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/30 px-2.5 py-1.5 text-xs text-muted-foreground tabular-nums">
                    <span>{filteredOrders.length} أمر</span>
                    <strong className="text-foreground">{formatMoney(filteredOrdersTotal)}</strong>
                  </div>
                  <div className="max-h-64 overflow-y-auto space-y-1">
                    {filteredOrders.length === 0 ? (
                      <p className="text-center text-muted-foreground py-4">لا توجد أوامر</p>
                    ) : (
                      filteredOrders.map((o) => (
                        <div key={o.id} className="flex items-center gap-1">
                          <Button
                            variant="outline"
                            className="flex-1 justify-start gap-3 text-start p-2 h-auto"
                            onClick={() => openDocument(o)}
                          >
                            <div className="flex-1 text-start min-w-0">
                              <div className="font-medium text-sm truncate">
                                #{o.number} · {o.customer_name}
                              </div>
                              <div className="text-xs text-muted-foreground tabular-nums">
                                {formatMoney(o.total_yer || 0)} ·{" "}
                                {new Date(o.created_at).toLocaleDateString("ar")}
                              </div>
                            </div>
                            <Badge
                              className={
                                ORDER_STATUSES.find((s) => s.value === o.status)?.color ||
                                "bg-muted text-muted-foreground"
                              }
                            >
                              {ORDER_STATUSES.find((s) => s.value === o.status)?.label || o.status}
                            </Badge>
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-8 shrink-0"
                            aria-label={`معاينة أمر بيع #${o.number}`}
                            onClick={() => setInspectedOrder(o)}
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

      {/* Slide-Over Sales Order Quick Inspector */}
      <Sheet
        open={Boolean(inspectedOrder)}
        onOpenChange={(open) => !open && setInspectedOrder(null)}
      >
        <SheetContent side="left" className="w-full overflow-y-auto sm:max-w-lg" dir="rtl">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <FileText className="size-4 text-primary" />
              <span>أمر بيع #{inspectedOrder?.number}</span>
            </SheetTitle>
            <SheetDescription>
              {inspectedOrder?.customer_name || "نقدي"} · {inspectedOrder?.order_date || ""}
              {inspectedOrder?.delivery_date ? ` · تسليم: ${inspectedOrder.delivery_date}` : ""}
            </SheetDescription>
          </SheetHeader>
          {inspectedOrder &&
            (() => {
              const items = inspectedOrder.sales_order_items ?? [];
              const productMap = new Map(products.map((p) => [p.id, p]));
              const shareText = buildDocumentShareText(
                `أمر بيع #${inspectedOrder.number}`,
                [
                  `العميل: ${inspectedOrder.customer_name || "نقدي"}`,
                  `التاريخ: ${inspectedOrder.order_date || ""}`,
                  `عدد البنود: ${items.length}`,
                  `الإجمالي: ${formatMoney(Number(inspectedOrder.total_yer || 0))}`,
                ],
                extractDocumentBranding(settings, "أمر بيع"),
              );
              return (
                <div className="mt-4 space-y-4 text-sm">
                  <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border bg-muted/30 p-3">
                    <div>
                      <div className="text-xs text-muted-foreground">الإجمالي النهائي</div>
                      <div className="text-lg font-bold text-primary tabular-nums">
                        {formatMoney(Number(inspectedOrder.total_yer || 0))}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">الحالة</div>
                      <div className="font-bold">
                        {ORDER_STATUSES.find((s) => s.value === inspectedOrder.status)?.label ??
                          inspectedOrder.status}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h4 className="font-bold">بنود الأمر ({items.length})</h4>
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
                        const row = inspectedOrder;
                        setInspectedOrder(null);
                        void openDocument(row);
                      }}
                    >
                      <Edit className="size-3.5 me-1.5" />
                      فتح في المحرر
                    </Button>
                    {["delivered", "ready"].includes(inspectedOrder.status) &&
                      canAction("sales.post") && (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={isSaving}
                          onClick={() => void convertToInvoice(inspectedOrder.id)}
                        >
                          <Receipt className="size-3.5 me-1.5" />
                          تحويل لفاتورة
                        </Button>
                      )}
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
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        void navigator.clipboard?.writeText(shareText).then(
                          () => toast.success("تم نسخ ملخص الأمر"),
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

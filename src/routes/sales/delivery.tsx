import { useConfirmDialog } from "@/components/ConfirmDialog";
import {
  escapeCompanionPrint,
  persistCompanionSalesDocument,
  restoreCompanionItems,
} from "@/lib/companion-sales";
import { matchesSearch } from "@/lib/arabic";
import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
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
  MapPin,
  Navigation,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { NewSalesCustomerDialog } from "@/components/NewSalesCustomerDialog";
import { buildWhatsAppUrl } from "@/lib/share";
import { buildDocumentShareText, extractDocumentBranding } from "@/lib/document-branding";
import {
  buildStyledSalesDocumentHtml,
  executeDirectPrint,
  useScreenDirectPrint,
} from "@/lib/direct-print";
import { DirectPrintBar } from "@/components/sales/DirectPrintBar";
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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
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
import { formatCurrency, formatNumber } from "@/lib/arabic";

export const Route = createFileRoute("/sales/delivery")({
  head: () => ({
    meta: [
      { title: "أذون التسليم | نظام المخزون الذكي" },
      { name: "description", content: "إدارة أذون التسليم والاستلام" },

      { property: "og:title", content: "أذون التسليم | نظام المخزون الذكي" },
      { property: "og:description", content: "إدارة أذون التسليم والاستلام" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DeliveryNotesPage,
});

type Customer = Tables<"customers">;
type SalesRep = Tables<"sales_representatives">;
type Warehouse = Tables<"warehouses">;
type SalesInvoice = Tables<"sales_invoices"> & { items?: Tables<"sales_items">[] };
type DeliveryNote = Tables<"delivery_notes"> & { items?: Tables<"delivery_note_items">[] };

type DeliveryItem = {
  id: string;
  product: Product;
  qty: number;
  price: number;
  tier: PriceKey;
  warehouseId: string;
  unitName: string;
  note: string;
};

const PRICE_TIER_LABELS: Record<PriceKey, string> = {
  price: "تجزئة",
  price_wholesale: "جملة",
  price_half: "نصف جملة",
  price_bulk: "كمية",
  price_special: "خاص",
};

const DELIVERY_STATUSES = [
  {
    value: "draft",
    label: "مسودة",
    color: "bg-warning-soft text-warning-foreground",
    icon: "FileText",
  },
  {
    value: "pending",
    label: "قيد التجهيز",
    color: "bg-warning-soft text-warning-foreground",
    icon: "Box",
  },
  {
    value: "out_for_delivery",
    label: "قيد التوصيل",
    color: "bg-secondary text-primary",
    icon: "TruckIcon",
  },
  {
    value: "delivered",
    label: "تم التسليم",
    color: "bg-success-soft text-success",
    icon: "CheckCircle2",
  },
  { value: "partial", label: "تسليم جزئي", color: "bg-info-soft text-info", icon: "PackageCheck" },
  {
    value: "returned",
    label: "مرتجع",
    color: "bg-danger-soft text-destructive",
    icon: "RotateCcw",
  },
  { value: "cancelled", label: "ملغي", color: "bg-muted text-muted-foreground", icon: "X" },
] as const;

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  FileText,
  Box,
  TruckIcon,
  CheckCircle2,
  PackageCheck,
  RotateCcw,
  X,
};

type DeliveryNoteRow = DeliveryNote & {
  delivery_note_items?: Tables<"delivery_note_items">[];
};

function DeliveryNotesPage() {
  const { canAction, canPage, session } = useAuth();
  const directPrint = useScreenDirectPrint("delivery", session?.user.id);
  const user = session?.user;
  const { products: inventoryProducts, qty, settings } = useInventory();
  const tz = useSystemTimezone();
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [reps, setReps] = useState<SalesRep[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [invoices, setInvoices] = useState<SalesInvoice[]>([]);
  const [deliveryNotes, setDeliveryNotes] = useState<DeliveryNoteRow[]>([]);
  const { confirmAction, confirmDialog } = useConfirmDialog();
  const [cart, setCart] = useState<DeliveryItem[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [selectedRep, setSelectedRep] = useState<string>("");
  const [selectedWarehouse, setSelectedWarehouse] = useState<string>("");
  const [selectedInvoice, setSelectedInvoice] = useState<SalesInvoice | null>(null);
  const [savedSourceInvoiceId, setSavedSourceInvoiceId] = useState<string | null>(null);
  const [deliveryDate, setDeliveryDate] = useDefaultTodayDate();
  const [driverName, setDriverName] = useState("");
  const [vehicleNo, setVehicleNo] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [recordsQuery, setRecordsQuery] = useState("");
  const [customerQuery, setCustomerQuery] = useState("");
  const [recordsError, setRecordsError] = useState("");
  const mutation = useRef(false);
  const pendingId = useRef<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [showInvoiceSearch, setShowInvoiceSearch] = useState(false);
  const [showProductSearch, setShowProductSearch] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [status, setStatus] = useState<
    "draft" | "pending" | "out_for_delivery" | "delivered" | "partial" | "returned" | "cancelled"
  >("draft");
  const [deliveryId, setDeliveryId] = useState<string | null>(null);
  const [deliveryNumber, setDeliveryNumber] = useState<string>("");
  const [showCustomerDialog, setShowCustomerDialog] = useState(false);
  const [showNewCustomerDialog, setShowNewCustomerDialog] = useState(false);
  const [inspectedNote, setInspectedNote] = useState<DeliveryNoteRow | null>(null);

  useAutoFocusSearch({
    enabled:
      !showProductSearch &&
      !showInvoiceSearch &&
      !showCustomerDialog &&
      !showNewCustomerDialog &&
      !inspectedNote,
    inputRef: searchInputRef,
    value: searchQuery,
    onChange: (val) => {
      setSearchQuery(val);
      setShowInvoiceSearch(Boolean(selectedCustomer));
      setShowProductSearch(!selectedCustomer);
    },
  });
  const [filterStatus, setFilterStatus] = useState<string>("all");

  const loadDeliveryNotes = useCallback(async () => {
    let query = supabase
      .from("delivery_notes")
      .select("*, delivery_note_items(*)")
      .order("created_at", { ascending: false })
      .limit(100);
    if (filterStatus !== "all") query = query.eq("status", filterStatus);
    const { data, error } = await query;
    setRecordsError(error ? errorMessage(error) : "");
    if (error) return;
    setDeliveryNotes(data ?? []);
  }, [filterStatus]);

  const loadInvoicesForCustomer = useCallback(async (customerId: string) => {
    const { data } = await supabase
      .from("sales_invoices")
      .select("*, sales_items(*)")
      .eq("customer_id", customerId)
      .eq("status", "posted")
      .order("created_at", { ascending: false })
      .limit(50);
    setInvoices(data ?? []);
  }, []);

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
    void loadDeliveryNotes();
  }, [loadDeliveryNotes]);

  useEffect(() => {
    if (selectedCustomer) loadInvoicesForCustomer(selectedCustomer.id);
    else setInvoices([]);
  }, [selectedCustomer, loadInvoicesForCustomer]);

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

  const filteredNotes = useMemo(
    () =>
      deliveryNotes.filter((row) =>
        matchesSearch([String(row.number), row.customer_name, row.driver_name], recordsQuery),
      ),
    [deliveryNotes, recordsQuery],
  );

  const filteredNotesSummary = useMemo(
    () => ({
      count: filteredNotes.length,
      totalQty: filteredNotes.reduce((sum, note) => sum + Number(note.total_qty || 0), 0),
    }),
    [filteredNotes],
  );

  const productMap = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products],
  );

  const totals = useMemo(() => {
    let subtotal = 0;
    for (const item of cart) {
      subtotal += item.price * item.qty;
    }
    return { subtotal, totalQty: cart.reduce((s, i) => s + i.qty, 0) };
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
    const existing = cart.find(
      (i) => i.product.id === product.id && i.price === line.unit_price_yer,
    );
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
          unitName: product.unit,
          note: `من فاتورة #${invoice.number}`,
        },
      ]);
    }
    setShowInvoiceSearch(false);
    setSearchQuery("");
    toast.success(`أضيف ${product.name} من فاتورة #${invoice.number}`);
  }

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
          note: "",
        },
      ]);
    }
    setShowProductSearch(false);
    setSearchQuery("");
    toast.success(`أضيف ${product.name}`);
  }

  function updateLine(id: string, patch: Partial<DeliveryItem>) {
    setCart((c) => c.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  function removeLine(id: string) {
    setCart((c) => c.filter((i) => i.id !== id));
  }

  function buildPayload(
    st:
      "draft" | "pending" | "out_for_delivery" | "delivered" | "partial" | "returned" | "cancelled",
  ) {
    return {
      customer_id: selectedCustomer?.id ?? null,
      customer_name: selectedCustomer?.name ?? "نقدي",
      warehouse_id: selectedWarehouse,
      currency_code: "YER",
      exchange_rate_to_yer: 1,
      subtotal_yer: totals.subtotal,
      total_qty: totals.totalQty,
      status: st,
      notes,
      delivery_date: deliveryDate,
      driver_name: driverName,
      vehicle_no: vehicleNo,
      delivery_address: deliveryAddress,
      sales_rep_id: selectedRep || null,
      source_invoice_id: selectedInvoice?.id ?? savedSourceInvoiceId,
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
    mutation.current = true;
    setIsSaving(true);
    try {
      const stableId = deliveryId ?? (pendingId.current ??= crypto.randomUUID());
      const saved = await persistCompanionSalesDocument(
        "delivery",
        stableId,
        buildPayload(target),
        cart.map((item) => ({
          product_id: item.product.id,
          quantity: item.qty,
          unit_price_yer: item.price,
          price_tier: item.tier,
          unit_name: item.unitName,
          line_discount_yer: 0,
          note: item.note,
        })),
      );
      setDeliveryId(saved.id);
      setDeliveryNumber(String(saved.number));
      setStatus(target);
      toast.success(target === status ? "تم حفظ المستند وبنوده" : "تم حفظ المستند وتحديث حالته");
      if (directPrint.config.autoPrint) {
        printDelivery(saved.id, String(saved.number));
      }
      void loadDeliveryNotes();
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
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        if (
          showCustomerDialog ||
          showInvoiceSearch ||
          showProductSearch ||
          showNewCustomerDialog ||
          inspectedNote
        ) {
          return;
        }
        event.preventDefault();
        if (!isSaving && cart.length > 0 && canAction("sales.draft")) {
          saveDraft();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  async function openDocument(
    row: DeliveryNote & { delivery_note_items?: Tables<"delivery_note_items">[] },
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
        row.delivery_note_items ?? [],
        products,
        row.warehouse_id,
        0,
      );
      if (row.customer_id && !customers.some((customer) => customer.id === row.customer_id))
        throw new Error("العميل المرتبط بالمستند غير متاح");
      pendingId.current = null;
      setDeliveryId(row.id);
      setDeliveryNumber(String(row.number));
      setSelectedCustomer(customers.find((item) => item.id === row.customer_id) ?? null);
      setSelectedWarehouse(row.warehouse_id);
      setSelectedRep(row.sales_rep_id ?? "");
      setNotes(row.notes);
      setStatus(
        (DELIVERY_STATUSES.find((option) => option.value === row.status)?.value ??
          "draft") as typeof status,
      );
      setCart(restored);
      setDeliveryDate(row.delivery_date ?? todayISO(tz));
      setDriverName(row.driver_name);
      setVehicleNo(row.vehicle_no);
      setDeliveryAddress(row.delivery_address);
      setSelectedInvoice(invoices.find((invoice) => invoice.id === row.source_invoice_id) ?? null);
      setSavedSourceInvoiceId(row.source_invoice_id);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  function printDelivery(
    targetId: string | null = deliveryId,
    targetNumber: string = deliveryNumber,
  ) {
    if (!targetId) return;
    const statusConfig = DELIVERY_STATUSES.find((s) => s.value === status) || DELIVERY_STATUSES[0];
    const branding = extractDocumentBranding(settings, "إذن تسليم");
    const docNumber = String(targetNumber || targetId);
    const html = buildStyledSalesDocumentHtml(
      {
        title: "إذن تسليم بضاعة",
        number: docNumber,
        statusLabel: statusConfig.label,
        accent: "emerald",
        branding,
        metaItems: [
          { label: "العميل", value: selectedCustomer?.name || "نقدي" },
          { label: "المندوب", value: reps.find((r) => r.id === selectedRep)?.name || "—" },
          {
            label: "المستودع",
            value: warehouses.find((w) => w.id === selectedWarehouse)?.name || "—",
          },
          { label: "تاريخ التسليم", value: deliveryDate },
          {
            label: "السائق / المركبة",
            value: [driverName, vehicleNo].filter(Boolean).join(" — ") || "—",
          },
          {
            label: "فاتورة مصدر",
            value: selectedInvoice?.number != null ? String(selectedInvoice.number) : "متعددة",
          },
          { label: "عنوان التسليم", value: deliveryAddress || "—" },
        ],
        columns: [
          { label: "#", align: "center" },
          { label: "الصنف", align: "right" },
          { label: "الوحدة", align: "center" },
          { label: "الكمية", align: "center" },
          { label: "السعر", align: "left" },
          { label: "الإجمالي", align: "left" },
        ],
        rows: cart.map((item, idx) => [
          idx + 1,
          item.note ? `${item.product.name}\n${item.note}` : item.product.name,
          item.unitName,
          item.qty,
          item.price.toFixed(2),
          (item.price * item.qty).toFixed(2),
        ]),
        totals: [
          { label: "إجمالي عدد الأصناف", value: String(totals.totalQty) },
          { label: "إجمالي القيمة", value: totals.subtotal.toFixed(2), highlight: true },
        ],
        extraSectionHtml: `<div class="note-box"><strong>إقرار استلام:</strong> أقرّ بأنني استلمت الأصناف الموضحة أعلاه كاملةً وبحالة جيدة.</div>`,
        notes: notes || null,
        signatures: ["توقيع أمين المستودع", "توقيع السائق", "توقيع المستلم"],
        thermalItems: cart.map((item) => ({
          name: item.product.name,
          quantity: item.qty,
          total: item.price * item.qty,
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
        title: "Delivery Note",
        number: docNumber,
        customer: selectedCustomer?.name || "Cash",
        lines: cart.map((item) => ({
          name: item.product.name,
          qty: item.qty,
          total: item.price * item.qty,
        })),
        totalLabel: "Total",
        totalValue: totals.subtotal.toFixed(2),
        footer: directPrint.config.footerNote || branding.marketingSlogan || "Thank you",
      },
      onPopupBlocked: () =>
        toast.error("تعذر فتح نافذة الطباعة؛ فعّل الطباعة المباشرة أو اسمح بالنوافذ المنبثقة"),
    });
  }

  function duplicateDelivery() {
    if (!deliveryId) {
      toast.error("لا يوجد إذن للنسخ");
      return;
    }
    pendingId.current = null;
    setDeliveryId(null);
    setDeliveryNumber("");
    setStatus("draft");
    toast.success("جاهز لحفظ نسخة جديدة");
  }

  function resetForm() {
    setCart([]);
    setSelectedCustomer(null);
    setSelectedRep("");
    setSelectedInvoice(null);
    setSavedSourceInvoiceId(null);
    setDeliveryDate(todayISO(tz));
    setDriverName("");
    setVehicleNo("");
    setDeliveryAddress("");
    setNotes("");
    pendingId.current = null;
    setDeliveryId(null);
    setDeliveryNumber("");
    setStatus("draft");
  }

  const statusConfig = DELIVERY_STATUSES.find((s) => s.value === status) || DELIVERY_STATUSES[0];
  const StatusIcon = ICON_MAP[statusConfig.icon] ?? FileText;

  return (
    <AppShell>
      <div className="h-full flex flex-col">
        <header className="sticky top-0 z-10 flex flex-wrap items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2">
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg font-bold text-success">أذون التسليم</h1>
            {deliveryNumber && (
              <Badge variant="secondary" className="tabular-nums">
                #{deliveryNumber}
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
              disabled={isSaving}
            >
              <Save className="size-3.5" /> حفظ مسودة
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 rounded-md border-primary/35 bg-primary/10 px-2.5 text-xs font-semibold text-primary hover:bg-primary/20"
              onClick={() => printDelivery()}
              disabled={!deliveryId}
            >
              <Printer className="size-3.5" /> طباعة
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 rounded-md border-accent-foreground/25 bg-accent px-2.5 text-xs font-semibold text-accent-foreground hover:bg-accent/80"
              onClick={duplicateDelivery}
              disabled={!deliveryId}
            >
              <Copy className="size-3.5" /> نسخة
            </Button>
            <Button
              size="sm"
              className="h-8 rounded-md bg-success px-3 text-xs font-bold text-success-foreground shadow-xs hover:bg-success/90"
              onClick={saveDraft}
              disabled={isSaving}
            >
              <CheckCircle2 className="size-3.5" />{" "}
              {directPrint.config.autoPrint ? "حفظ وطباعة" : "حفظ"}
              <kbd className="ms-1.5 hidden rounded border border-success-foreground/30 px-1 text-[10px] font-mono sm:inline">
                Ctrl+Enter
              </kbd>
            </Button>
          </div>
          <DirectPrintBar
            screen="delivery"
            userId={session?.user.id}
            branding={extractDocumentBranding(settings, "إذن تسليم")}
          />
        </header>
        <main className="flex-1 overflow-auto p-3">
          <div className="grid gap-3 lg:grid-cols-3">
            <div className="space-y-3 lg:col-span-2">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">بيانات إذن التسليم</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                    <div>
                      <Label>العميل *</Label>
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
                                {c.name} - {formatNumber(c.balance_yer || 0)}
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
                      <Label>تاريخ التسليم</Label>
                      <Input
                        type="date"
                        value={deliveryDate}
                        onChange={(e) => setDeliveryDate(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label>السائق</Label>
                      <Input
                        value={driverName}
                        onChange={(e) => setDriverName(e.target.value)}
                        placeholder="اسم السائق"
                      />
                    </div>
                    <div>
                      <Label>رقم المركبة</Label>
                      <Input
                        value={vehicleNo}
                        onChange={(e) => setVehicleNo(e.target.value)}
                        placeholder="رقم اللوحة"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <Label>عنوان التسليم</Label>
                      <textarea
                        value={deliveryAddress}
                        onChange={(e) => setDeliveryAddress(e.target.value)}
                        rows={2}
                        className="w-full border rounded p-2"
                        placeholder="عنوان التسليم الكامل..."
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
                  <CardTitle className="text-lg">أصناف التسليم</CardTitle>
                  <div className="flex flex-wrap gap-2 w-full xl:w-auto">
                    <Input
                      ref={searchInputRef}
                      placeholder="بحث صنف أو فاتورة..."
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setShowInvoiceSearch(selectedCustomer ? true : false);
                        setShowProductSearch(!selectedCustomer);
                      }}
                      className="w-full sm:w-64"
                    />
                    <Button variant="outline" onClick={() => setShowProductSearch(true)}>
                      <Plus className="h-4 w-4 me-1" /> إضافة صنف
                    </Button>
                    {selectedCustomer && (
                      <Button variant="outline" onClick={() => setShowInvoiceSearch(true)}>
                        <FileText className="h-4 w-4 me-1" /> من فاتورة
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
                          <TableHead className="w-28">الإجمالي</TableHead>
                          <TableHead className="w-12"></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {cart.length === 0 ? (
                          <TableRow>
                            <TableCell
                              colSpan={7}
                              className="text-center py-8 text-muted-foreground"
                            >
                              {selectedCustomer
                                ? "اختر فاتورة أو ابحث صنف"
                                : "اختر عميل أولاً لعرض فواتيره، أو أضف صنف حر"}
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
                              <TableCell className="font-bold text-primary">
                                {(item.price * item.qty).toFixed(2)}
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
                          <TableCell colSpan={3} className="font-bold text-start">
                            المجاميع
                          </TableCell>
                          <TableCell className="font-bold text-center">{totals.totalQty}</TableCell>
                          <TableCell></TableCell>
                          <TableCell className="font-bold text-xl text-primary">
                            {totals.subtotal.toFixed(2)}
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
                  <CardTitle className="text-lg">ملخص التسليم</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex justify-between text-sm">
                    <span>إجمالي الأصناف</span>
                    <span>{totals.totalQty}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span>إجمالي القيمة</span>
                    <span>{totals.subtotal.toFixed(2)}</span>
                  </div>
                  <Separator />
                  <div className="flex justify-between text-xl font-bold text-success">
                    <span>للإيداع</span>
                    <span>{formatMoney(totals.subtotal)}</span>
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
                    variant="outline"
                    size="sm"
                    onClick={() => printDelivery()}
                    disabled={!deliveryId}
                    className="col-span-2 h-8 border-primary/35 bg-primary/10 text-xs font-semibold text-primary hover:bg-primary/20"
                  >
                    <Printer className="size-3.5" /> طباعة إذن التسليم
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => changeStatus("pending")}
                    disabled={!deliveryId || status === "pending"}
                    className="h-8 bg-warning text-xs font-semibold text-warning-foreground hover:bg-warning/90"
                  >
                    <Box className="size-3.5" /> قيد التجهيز
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => changeStatus("out_for_delivery")}
                    disabled={!deliveryId || status === "out_for_delivery"}
                    className="h-8 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                  >
                    <TruckIcon className="size-3.5" /> خروج للتوصيل
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => changeStatus("delivered")}
                    disabled={!deliveryId || status === "delivered"}
                    className="h-8 bg-success text-xs font-semibold text-success-foreground hover:bg-success/90"
                  >
                    <CheckCircle2 className="size-3.5" /> تم التسليم
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => changeStatus("partial")}
                    disabled={!deliveryId || status === "partial"}
                    className="h-8 bg-info text-xs font-semibold text-primary-foreground hover:bg-info/90"
                  >
                    <PackageCheck className="size-3.5" /> تسليم جزئي
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => changeStatus("returned")}
                    disabled={!deliveryId || status === "returned"}
                    className="h-8 bg-destructive text-xs font-semibold text-destructive-foreground hover:bg-destructive/90"
                  >
                    <RotateCcw className="size-3.5" /> مرتجع
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => changeStatus("cancelled")}
                    disabled={!deliveryId || status === "cancelled"}
                    className="h-8 bg-muted text-xs font-semibold text-muted-foreground hover:bg-muted/80"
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
                          title: "مسح الإذن بالكامل؟",
                          description: "سيتم حذف جميع الأصناف وإعادة ضبط النموذج.",
                          confirmLabel: "مسح الإذن",
                          variant: "destructive",
                        }))
                      )
                        resetForm();
                    }}
                  >
                    <Trash2 className="size-3.5" /> مسح الإذن
                  </Button>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">أذون محفوظة</CardTitle>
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
                        {DELIVERY_STATUSES.map((s) => (
                          <SelectItem key={s.value} value={s.value}>
                            {s.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button variant="outline" size="sm" onClick={loadDeliveryNotes}>
                      <RefreshCw className="h-4 w-4 me-1" /> تحديث
                    </Button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/30 px-2.5 py-1.5 text-xs text-muted-foreground tabular-nums">
                    <span>{filteredNotesSummary.count} إذن</span>
                    <span>
                      إجمالي الكميات:{" "}
                      <strong className="text-foreground">
                        {formatNumber(filteredNotesSummary.totalQty)}
                      </strong>
                    </span>
                  </div>
                  <div className="max-h-64 overflow-y-auto space-y-1">
                    {filteredNotes.length === 0 ? (
                      <p className="text-center text-muted-foreground py-4">لا توجد أذون</p>
                    ) : (
                      filteredNotes.map((dn) => (
                        <div key={dn.id} className="flex items-stretch gap-1">
                          <Button
                            variant="outline"
                            className="flex-1 justify-start gap-3 text-start p-2 h-auto"
                            onClick={() => openDocument(dn)}
                          >
                            <div className="flex-1 text-start min-w-0">
                              <div className="font-medium text-sm truncate">
                                #{dn.number} · {dn.customer_name}
                              </div>
                              <div className="text-xs text-muted-foreground tabular-nums">
                                {dn.total_qty} صنف •{" "}
                                {new Date(dn.created_at).toLocaleString("ar-SA")}
                              </div>
                            </div>
                            <Badge
                              className={
                                DELIVERY_STATUSES.find((s) => s.value === dn.status)?.color ||
                                "bg-muted text-muted-foreground"
                              }
                            >
                              {DELIVERY_STATUSES.find((s) => s.value === dn.status)?.label ||
                                dn.status}
                            </Badge>
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-auto w-9 shrink-0 border border-border"
                            aria-label={`معاينة إذن #${dn.number}`}
                            onClick={() => setInspectedNote(dn)}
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
                  className="shrink-0"
                  onClick={() => setShowNewCustomerDialog(true)}
                >
                  <UserPlus className="size-4 me-1" /> جديد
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
                if (matched.length === 0 && customerQuery.trim()) {
                  return (
                    <div className="space-y-2 rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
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

      <Dialog open={showInvoiceSearch} onOpenChange={setShowInvoiceSearch}>
        <DialogContent className="max-w-3xl max-h-[80vh]">
          <DialogHeader>
            <DialogTitle>اختر من فاتورة ({selectedCustomer?.name ?? ""})</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 p-4">
            <Input
              placeholder="بحث في الفواتير..."
              value={customerQuery}
              onChange={(e) => setCustomerQuery(e.target.value)}
              autoFocus
            />
            <div className="max-h-96 overflow-y-auto space-y-2">
              {filteredInvoices.map((inv) => (
                <Button
                  key={inv.id}
                  variant="outline"
                  className="w-full justify-start gap-3 text-start p-3"
                  onClick={() => {
                    setSelectedInvoice(inv);
                    setShowInvoiceSearch(false);
                  }}
                >
                  <div className="flex-1 text-start">
                    <div className="font-medium tabular-nums">
                      فاتورة #{inv.number} - {formatNumber(inv.total_yer || 0)}
                    </div>
                    <div className="text-xs text-muted-foreground tabular-nums">
                      {new Date(inv.created_at).toLocaleString("ar-SA")} • {inv.items?.length || 0}{" "}
                      صنف
                    </div>
                  </div>
                  <TruckIcon className="h-5 w-5 text-success" />
                </Button>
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
                    <div className="text-xs text-muted-foreground tabular-nums">
                      {p.code} • {p.price.toFixed(2)}
                    </div>
                  </div>
                  <Badge variant="secondary">{PRICE_TIER_LABELS.price}</Badge>
                </Button>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Sheet open={Boolean(inspectedNote)} onOpenChange={(open) => !open && setInspectedNote(null)}>
        <SheetContent side="left" className="w-full overflow-y-auto sm:max-w-lg" dir="rtl">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <TruckIcon className="size-4 text-primary" />
              <span>إذن تسليم #{inspectedNote?.number}</span>
            </SheetTitle>
            <SheetDescription>
              {inspectedNote?.customer_name || "نقدي"} ·{" "}
              {inspectedNote?.delivery_date ||
                (inspectedNote?.created_at
                  ? new Date(inspectedNote.created_at).toLocaleDateString("ar-SA")
                  : "")}
            </SheetDescription>
          </SheetHeader>
          {inspectedNote && (
            <div className="mt-4 space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border bg-muted/30 p-3 text-xs">
                <div>
                  <div className="text-muted-foreground">الحالة</div>
                  <div className="mt-1">
                    <Badge
                      className={
                        DELIVERY_STATUSES.find((s) => s.value === inspectedNote.status)?.color ||
                        "bg-muted text-muted-foreground"
                      }
                    >
                      {DELIVERY_STATUSES.find((s) => s.value === inspectedNote.status)?.label ||
                        inspectedNote.status}
                    </Badge>
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">إجمالي الكميات</div>
                  <div className="mt-1 text-base font-bold tabular-nums">
                    {formatNumber(inspectedNote.total_qty || 0)}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">السائق والمركبة</div>
                  <div className="mt-0.5 font-medium">
                    {inspectedNote.driver_name || "—"}{" "}
                    {inspectedNote.vehicle_no ? `(${inspectedNote.vehicle_no})` : ""}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">المستودع</div>
                  <div className="mt-0.5 font-medium">
                    {warehouses.find((w) => w.id === inspectedNote.warehouse_id)?.name || "—"}
                  </div>
                </div>
                {inspectedNote.delivery_address && (
                  <div className="col-span-2">
                    <div className="text-muted-foreground">عنوان التسليم</div>
                    <div className="mt-0.5 font-medium">{inspectedNote.delivery_address}</div>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h4 className="font-bold">
                  الأصناف ({inspectedNote.delivery_note_items?.length || 0})
                </h4>
                <div className="overflow-hidden rounded-lg border border-border">
                  <table className="w-full text-xs [&_th]:bg-muted/50 [&_th]:px-2.5 [&_th]:py-2 [&_th]:text-start [&_td]:px-2.5 [&_td]:py-2">
                    <thead>
                      <tr className="border-b border-border">
                        <th>الصنف</th>
                        <th className="text-center">الكمية</th>
                        <th className="text-end">الإجمالي</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {(inspectedNote.delivery_note_items ?? []).map((item) => {
                        const p = productMap.get(item.product_id);
                        return (
                          <tr key={item.id}>
                            <td className="font-medium">
                              {p?.name || item.product_id}
                              {item.note && (
                                <div className="text-[11px] text-muted-foreground">{item.note}</div>
                              )}
                            </td>
                            <td className="text-center tabular-nums">
                              {item.quantity} {item.unit_name}
                            </td>
                            <td className="text-end font-semibold tabular-nums">
                              {formatMoney(Number(item.quantity) * Number(item.unit_price_yer))}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {inspectedNote.notes && (
                <div className="rounded-lg border border-border bg-muted/20 p-2.5 text-xs text-muted-foreground">
                  <strong className="text-foreground">ملاحظات: </strong>
                  {inspectedNote.notes}
                </div>
              )}

              <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                <Button
                  size="sm"
                  className="flex-1"
                  onClick={() => {
                    const target = inspectedNote;
                    setInspectedNote(null);
                    void openDocument(target);
                  }}
                >
                  <Edit className="size-3.5 me-1.5" />
                  فتح في المحرر
                </Button>
                {(() => {
                  const shareText = buildDocumentShareText(
                    `إذن تسليم #${inspectedNote.number}`,
                    [
                      `العميل: ${inspectedNote.customer_name || "نقدي"}`,
                      `التاريخ: ${inspectedNote.delivery_date || ""}`,
                      inspectedNote.driver_name ? `السائق: ${inspectedNote.driver_name}` : "",
                      `عدد الأصناف: ${inspectedNote.total_qty || 0}`,
                      `إجمالي القيمة: ${formatMoney(inspectedNote.subtotal_yer || 0)}`,
                    ],
                    extractDocumentBranding(settings, "إذن تسليم"),
                  );
                  return (
                    <>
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
                          void navigator.clipboard.writeText(shareText);
                          toast.success("تم نسخ ملخص إذن التسليم");
                        }}
                      >
                        <Copy className="size-3.5 me-1.5" />
                        نسخ
                      </Button>
                    </>
                  );
                })()}
                {inspectedNote.source_invoice_id && canPage("sales") && (
                  <Button asChild size="sm" variant="outline" className="w-full">
                    <Link
                      to="/documents_review"
                      search={{ tab: "sales", documentId: inspectedNote.source_invoice_id }}
                    >
                      عرض الفاتورة المرتبطة
                      <ExternalLink className="size-3.5 ms-1.5" />
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
      {confirmDialog}
    </AppShell>
  );
}

import { useScannerSettings } from "@/hooks/use-scanner-settings";
import { matchesSearch } from "@/lib/arabic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { searchRecordId } from "@/lib/dashboard-search";
import {
  Search,
  RotateCcw,
  Loader2,
  CheckCircle2,
  PackageCheck,
  PackageX,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { BarcodeScanner } from "@/components/BarcodeScanner";
import { useInventory } from "@/hooks/use-inventory";
import { findByCode } from "@/lib/inventory-utils";
import { useAuth } from "@/lib/use-auth";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { enqueueRpc, isTransientNetworkError } from "@/lib/offline/rpc-queue";
import { errorMessage } from "@/lib/utils";
import { catalogPages } from "@/lib/catalog-pages";
import { quantitiesExceed } from "@/lib/compare-quantities";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/returns")({
  validateSearch: (search: Record<string, unknown>): { invoiceId?: string | undefined } => ({
    invoiceId: searchRecordId(search["invoiceId"]),
  }),
  head: () => ({
    meta: [
      { title: "المرتجعات والمردودات | نظام المخزون الذكي" },
      {
        name: "description",
        content:
          "إدارة مرتجعات المبيعات وتصنيف حالتها ومصيرها، وتحديث المخزون وحسابات العملاء وإنشاء مردودات الموردين.",
      },

      { property: "og:title", content: "المرتجعات والمردودات | نظام المخزون الذكي" },
      {
        property: "og:description",
        content:
          "إدارة مرتجعات المبيعات وتصنيف حالتها ومصيرها، وتحديث المخزون وحسابات العملاء وإنشاء مردودات الموردين.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ReturnsPage,
});

type Invoice = Tables<"sales_invoices">;
type SalesReturn = Tables<"sales_returns">;
type SupplierReturn = Tables<"supplier_returns">;

type Condition = "intact" | "damaged" | "other";
type Disposition = "restock" | "scrap" | "supplier_return";
type RefundKind = "cash" | "credit";

type ReturnLine = {
  salesItemId: string;
  productId: string;
  warehouseId: string;
  name: string;
  unitName: string | null;
  factor: number | null;
  soldQty: number;
  unitPrice: number;
  returnQty: string;
  condition: Condition;
  disposition: Disposition;
};

const CONDITION_LABELS: Record<Condition, string> = {
  intact: "سليم",
  damaged: "تالف",
  other: "غير ذلك",
};
const DISPOSITION_LABELS: Record<Disposition, string> = {
  restock: "إعادة للمخزون",
  scrap: "إتلاف",
  supplier_return: "إرجاع للمورد",
};

function fmtDate(value: string | null): string {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleString("ar", { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return value;
  }
}

function ReturnsPage() {
  const { canAction, canField, session } = useAuth();
  const showShelves = canField("shelf") && canField("quantity");
  const [shelves, setShelves] = useState(new Map<string, string>());
  const { products, warehouses } = useInventory();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [selected, setSelected] = useState<Invoice | null>(null);
  const [warehouseChoice, setWarehouseChoice] = useState("");
  const [lines, setLines] = useState<ReturnLine[]>([]);
  const [refundKind, setRefundKind] = useState<RefundKind>("cash");
  const [notes, setNotes] = useState("");
  const [q, setQ] = useState("");
  const [serverMatches, setServerMatches] = useState<Invoice[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadingInvoices, setLoadingInvoices] = useState(true);
  const [returns, setReturns] = useState<SalesReturn[]>([]);
  const [supplierReturns, setSupplierReturns] = useState<SupplierReturn[]>([]);
  const [supplierNames, setSupplierNames] = useState<Map<string, string>>(new Map());

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const scannedRef = useRef<string | null>(null);
  const submittingRef = useRef(false);
  const currentUserRef = useRef(session?.user.id);
  currentUserRef.current = session?.user.id;
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshInvoices = useCallback(async () => {
    setLoadingInvoices(true);
    const { data, error } = await supabase
      .from("sales_invoices")
      .select("*")
      .eq("status", "posted")
      .order("posted_at", { ascending: false })
      .limit(60);
    if (error) toast.error(`تعذر تحميل الفواتير: ${error.message}`);
    else setInvoices(data ?? []);
    setLoadingInvoices(false);
  }, []);

  const refreshReturns = useCallback(async () => {
    const { data, error } = await supabase
      .from("sales_returns")
      .select("*")
      .eq("status", "posted")
      .order("posted_at", { ascending: false })
      .limit(50);
    if (!error) setReturns(data ?? []);

    const { data: sr, error: srErr } = await supabase
      .from("supplier_returns")
      .select("*")
      .eq("status", "posted")
      .order("created_at", { ascending: false })
      .limit(50);
    if (!srErr) setSupplierReturns(sr ?? []);

    const { data: sup, error: supErr } = await supabase.from("suppliers").select("id, name");
    if (!supErr) setSupplierNames(new Map((sup ?? []).map((s) => [s.id, s.name])));
  }, []);

  useEffect(() => {
    void refreshInvoices();
    void refreshReturns();
  }, [refreshInvoices, refreshReturns]);

  const prefilledInvoiceRef = useRef<string | null>(null);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const targetId = searchRecordId(new URLSearchParams(window.location.search).get("invoiceId"));
    if (!targetId || prefilledInvoiceRef.current === targetId) return;
    const existing = invoices.find((inv) => inv.id === targetId);
    if (existing) {
      prefilledInvoiceRef.current = targetId;
      setSelected(existing);
      setWarehouseChoice("");
      setNotes("");
      setRefundKind("cash");
      return;
    }
    if (loadingInvoices) return;
    prefilledInvoiceRef.current = targetId;
    let active = true;
    void supabase
      .from("sales_invoices")
      .select("*")
      .eq("id", targetId)
      .eq("status", "posted")
      .maybeSingle()
      .then(({ data }) => {
        if (!active || !data) return;
        setInvoices((prev) => (prev.some((inv) => inv.id === data.id) ? prev : [data, ...prev]));
        setSelected(data);
        setWarehouseChoice("");
        setNotes("");
        setRefundKind("cash");
      });
    return () => {
      active = false;
    };
  }, [invoices, loadingInvoices]);

  useEffect(() => {
    if (!selected) {
      setLines([]);
      return;
    }
    let active = true;
    const loadItems = async () => {
      try {
        const { data } = await catalogPages(
          (from, to) =>
            supabase
              .from("sales_items")
              .select("*", { count: "exact" })
              .eq("invoice_id", selected.id)
              .order("id")
              .range(from, to),
          (line) => line.id,
        );
        if (!active) return;
        const built: ReturnLine[] = data.map((line) => ({
          salesItemId: line.id,
          productId: line.product_id,
          warehouseId: line.warehouse_id ?? selected.warehouse_id ?? "",
          name: productMap.get(line.product_id)?.name ?? line.product_id,
          unitName: line.unit_name,
          factor: line.conversion_factor,
          soldQty: Number(line.quantity),
          unitPrice: Number(line.unit_price_yer),
          returnQty: "",
          condition: "intact",
          disposition: "restock",
        }));
        setLines(built);
      } catch {
        if (active) {
          setLines([]);
          toast.error("تعذر تحميل أصناف الفاتورة كاملة؛ أعد المحاولة عند الاتصال");
        }
      }
    };
    void loadItems();
    return () => {
      active = false;
    };
  }, [selected, productMap]);

  useEffect(() => {
    setShelves(new Map());
    if (!selected || !showShelves) return;
    let active = true;
    void catalogPages(
      (from, to) =>
        supabase
          .from("sale_line_snapshots")
          .select("line_id,shelf,sales_items!inner(invoice_id)", { count: "exact" })
          .eq("sales_items.invoice_id", selected.id)
          .order("line_id")
          .range(from, to),
      (row) => row.line_id,
    )
      .then(({ data }) => {
        if (active) setShelves(new Map(data.map((row) => [row.line_id, row.shelf ?? ""])));
      })
      .catch(() => {
        /* Older invoices and servers may not have snapshots. */
      });
    return () => {
      active = false;
    };
  }, [selected, showShelves, session?.user.id]);

  useEffect(() => {
    const term = q.trim();
    setServerMatches([]);
    setSearchError(false);
    if (!term) {
      setSearching(false);
      return;
    }
    const abort = new AbortController();
    setSearching(true);
    const timeout = window.setTimeout(() => {
      const pattern = "%" + term.replace(/[\\%_*]/g, "\\$&") + "%";
      const query = () =>
        supabase
          .from("sales_invoices")
          .select("*")
          .eq("status", "posted")
          .order("posted_at", { ascending: false })
          .order("id")
          .limit(30)
          .abortSignal(abort.signal);
      const numeric = Number(term.replace(/^#/, ""));
      const requests = [
        query().ilike("customer_name", pattern),
        query().ilike("display_number", pattern),
        ...(Number.isSafeInteger(numeric) && numeric > 0 ? [query().eq("number", numeric)] : []),
      ];
      void Promise.all(requests)
        .then((responses) => {
          if (abort.signal.aborted) return;
          setServerMatches(responses.flatMap(({ data }) => data ?? []));
          setSearchError(responses.some(({ error }) => Boolean(error)));
        })
        .catch(() => {
          if (!abort.signal.aborted) setSearchError(true);
        })
        .finally(() => {
          if (!abort.signal.aborted) setSearching(false);
        });
    }, 250);
    return () => {
      window.clearTimeout(timeout);
      abort.abort();
    };
  }, [q]);

  const filteredInvoices = useMemo(() => {
    const term = q.trim();
    if (!term) return invoices;
    const local = invoices.filter((invoice) =>
      matchesSearch(
        [String(invoice.number), invoice.display_number, invoice.customer_name],
        term.replace(/^#/, ""),
      ),
    );
    return [
      ...new Map([...serverMatches, ...local].map((invoice) => [invoice.id, invoice])).values(),
    ].sort((a, b) => String(b.posted_at).localeCompare(String(a.posted_at)));
  }, [invoices, q, serverMatches]);

  const updateLine = (salesItemId: string, patch: Partial<ReturnLine>) => {
    setLines((prev) => prev.map((l) => (l.salesItemId === salesItemId ? { ...l, ...patch } : l)));
  };

  const scanMode = useScannerSettings("/returns");

  function handleDetected(rawCode: string) {
    if (submittingRef.current) return;
    const mode = scanMode();
    if (mode === "handled") return;
    if (mode === "search") {
      toast.info("اختر البند وأدخل الكمية يدويًا");
      return;
    }
    const code = rawCode.trim();
    if (!code) return;
    if (!selected) {
      toast.error("اختر فاتورة أولاً قبل مسح الباركود");
      return;
    }
    const found = findByCode(products, code);
    if (!found) {
      toast.error("الصنف غير موجود");
      return;
    }
    const matchingLines = lines.filter((l) => l.productId === found.id);
    if (!matchingLines.length) {
      toast.error("هذا الصنف غير موجود في الفاتورة المختارة");
      return;
    }
    if (matchingLines.length > 1) {
      toast.error("الصنف موجود في أكثر من بند؛ أدخل الكمية في البند المطلوب يدويًا");
      return;
    }
    const line = matchingLines[0]!;
    const isRepeat = scannedRef.current === code;
    scannedRef.current = code;
    if (isRepeat && Number(line.returnQty) > 0) {
      updateLine(line.salesItemId, { returnQty: String(Number(line.returnQty) + 1) });
    } else {
      updateLine(line.salesItemId, { returnQty: "1" });
    }
  }

  const includedLines = lines.filter((l) => Number(l.returnQty) > 0);
  const hasRepeatedProduct = new Set(lines.map((line) => line.productId)).size < lines.length;
  const sourceWarehouses = new Set(includedLines.map((line) => line.warehouseId).filter(Boolean));
  const returnWarehouse =
    warehouseChoice || (sourceWarehouses.size === 1 ? ([...sourceWarehouses][0] ?? "") : "");
  const total = includedLines.reduce((sum, l) => sum + Number(l.returnQty) * l.unitPrice, 0);
  const overReturn = includedLines.some((l) => Number(l.returnQty) > l.soldQty);
  const invalidQuantity = lines.some(
    (line) =>
      line.returnQty.trim() !== "" &&
      (!Number.isFinite(Number(line.returnQty)) || Number(line.returnQty) < 0),
  );

  // The current server function validates duplicate products line by line. Check the
  // combined request against all posted returns as an additional client-side guard.
  async function duplicateReturnExceedsSold(invoiceId: string) {
    const requested = new Map<string, number[]>();
    for (const line of includedLines) {
      const current = requested.get(line.productId) ?? [];
      current.push(Number(line.returnQty));
      requested.set(line.productId, current);
    }
    const duplicates = new Map([...requested].filter(([, value]) => value.length > 1));
    if (!duplicates.size) return false;
    const { data: previousReturns } = await catalogPages(
      (from, to) =>
        supabase
          .from("sales_returns")
          .select("id", { count: "exact" })
          .eq("invoice_id", invoiceId)
          .eq("status", "posted")
          .order("id")
          .range(from, to),
      (row) => row.id,
    );
    const returned = new Map<string, number[]>();
    for (let offset = 0; offset < previousReturns.length; offset += 100) {
      const ids = previousReturns.slice(offset, offset + 100).map((row) => row.id);
      const { data: items } = await catalogPages(
        (from, to) =>
          supabase
            .from("sales_return_items")
            .select("id,product_id,quantity", { count: "exact" })
            .in("return_id", ids)
            .order("id")
            .range(from, to),
        (row) => row.id,
      );
      for (const item of items) {
        const quantity = Number(item.quantity);
        if (!Number.isFinite(quantity) || quantity < 0) throw new Error("invalid return quantity");
        const current = returned.get(item.product_id) ?? [];
        current.push(quantity);
        returned.set(item.product_id, current);
      }
    }
    return [...duplicates].some(([productId, request]) => {
      const sold = lines.filter((line) => line.productId === productId).map((line) => line.soldQty);
      if (sold.some((quantity) => !Number.isFinite(quantity) || quantity < 0))
        throw new Error("invalid sold quantity");
      return quantitiesExceed([...(returned.get(productId) ?? []), ...request], sold);
    });
  }

  const selectInvoice = (inv: Invoice) => {
    if (submittingRef.current) return;
    setSelected(inv);
    setWarehouseChoice("");
    setNotes("");
    setRefundKind("cash");
    setLines([]);
  };

  const submit = async () => {
    if (submittingRef.current) return;
    if (!canAction("returns.manage")) {
      toast.error("ليس لديك صلاحية اعتماد المرتجعات");
      return;
    }
    if (!selected) {
      toast.error("اختر فاتورة أولاً");
      return;
    }
    if (invalidQuantity) {
      toast.error("أدخل كمية مرتجعة صالحة غير سالبة");
      return;
    }
    if (!includedLines.length) {
      toast.error("أدخل كمية مرتجعة لصنف واحد على الأقل");
      return;
    }
    if (overReturn) {
      toast.error("كمية المرتجع أكبر من الكمية المباعة");
      return;
    }
    if (!returnWarehouse || !warehouses.some((warehouse) => warehouse.id === returnWarehouse)) {
      toast.error("اختر مستودع المرتجع");
      return;
    }
    if (refundKind === "credit" && !selected.customer_id) {
      toast.error("هذه الفاتورة بلا عميل؛ اختر الرد النقدي");
      return;
    }

    const operationId = crypto.randomUUID();
    const args = {
      _operation_id: operationId,
      _invoice_id: selected.id?.trim(),
      _customer_id: selected.customer_id?.trim() || null,
      _customer_name: selected.customer_name ?? "",
      _warehouse: returnWarehouse,
      _currency_code: selected.currency_code,
      _rate_to_yer: Number(selected.exchange_rate_to_yer) || 1,
      _refund_kind: refundKind,
      _payment_method: "نقدي",
      _notes: notes.trim() ? notes.trim() : "",
      _items: includedLines.map((l) => ({
        original_line_id: l.salesItemId,
        product_id: l.productId,
        quantity: Number(l.returnQty),
        unit_price_yer: l.unitPrice,
        condition: l.condition,
        disposition: l.disposition,
      })),
    };

    submittingRef.current = true;
    setBusy(true);
    const requestingUser = session?.user.id;
    const isCurrentUser = () => mountedRef.current && currentUserRef.current === requestingUser;
    try {
      if (navigator.onLine) {
        try {
          const exceedsSold = await duplicateReturnExceedsSold(selected.id);
          if (!isCurrentUser()) return;
          if (exceedsSold) {
            toast.error("إجمالي المرتجع مع المرتجعات السابقة يتجاوز كمية الصنف المباعة");
            return;
          }
        } catch {
          if (isCurrentUser())
            toast.error("تعذر التحقق من المرتجعات السابقة؛ أعد المحاولة عند توفر الاتصال");
          return;
        }
      }
      if (!isCurrentUser()) return;
      if (!navigator.onLine) {
        await enqueueRpc({ id: operationId, name: "post_return_offline", args: args as never });
        toast.success("تم حفظ المرتجع محليًا وستتم مزامنته عند عودة الاتصال");
        resetBuilder();
        return;
      }
      const { error } = await supabase.rpc("post_return" as never, args as never);
      if (!isCurrentUser()) return;
      if (error) {
        if (/network|fetch|offline|failed/i.test(error.message)) {
          await enqueueRpc({ id: operationId, name: "post_return_offline", args: args as never });
          toast.success("تعذر الاتصال؛ حُفظ المرتجع للمزامنة");
          resetBuilder();
          return;
        }
        toast.error(`تعذر اعتماد المرتجع: ${error.message}`);
        return;
      }
      toast.success("تم اعتماد المرتجع وتحديث المخزون والحسابات");
      resetBuilder();
      void refreshReturns();
      void refreshInvoices();
    } catch (error) {
      if (!isCurrentUser()) return;
      if (isTransientNetworkError(error)) {
        await enqueueRpc({ id: operationId, name: "post_return_offline", args: args as never });
        toast.success("انقطع الاتصال؛ حُفظ المرتجع للمزامنة");
        resetBuilder();
        return;
      }
      toast.error(`تعذر الاتصال لاعتماد المرتجع: ${errorMessage(error)}`);
    } finally {
      submittingRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  };

  const resetBuilder = () => {
    setSelected(null);
    setWarehouseChoice("");
    setLines([]);
    setNotes("");
    setRefundKind("cash");
  };

  return (
    <AppShell title="المرتجعات والمردودات">
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-56">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              aria-label="بحث عن فاتورة للمرتجع"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="بحث برقم الفاتورة أو اسم العميل"
              className="ps-9"
            />
          </div>
          <span className="text-xs text-muted-foreground">
            {warehouses.length ? `المخازن: ${warehouses.length}` : ""}
          </span>
        </div>
        <BarcodeScanner onDetected={handleDetected} />

        <div className="grid lg:grid-cols-2 gap-4">
          <div className="rounded-xl bg-card shadow-card">
            <div className="flex items-center gap-2 p-4 border-b font-bold">
              <RotateCcw className="size-5 text-primary" /> فواتير البيع
              <span className="mr-auto rounded-full bg-muted px-2 text-sm">
                {filteredInvoices.length}
              </span>
            </div>
            <div className="divide-y max-h-[60vh] overflow-y-auto">
              {searchError && (
                <p role="alert" className="p-3 text-sm text-muted-foreground">
                  تعذّر البحث في السجل الكامل؛ النتائج المتاحة من آخر الفواتير فقط.
                </p>
              )}
              {(loadingInvoices || searching) && (
                <div className="p-6 text-center text-sm text-muted-foreground">جارٍ التحميل...</div>
              )}
              {filteredInvoices.map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  disabled={busy}
                  onClick={() => selectInvoice(inv)}
                  className={`flex w-full items-center justify-between gap-2 p-3 text-start text-sm hover:bg-accent ${
                    selected?.id === inv.id ? "bg-accent" : ""
                  }`}
                >
                  <span>
                    <span className="font-semibold">#{inv.display_number || inv.number}</span>{" "}
                    <span className="text-muted-foreground">
                      — {inv.customer_name ?? "عميل نقدي"}
                    </span>
                  </span>
                  <span className="text-muted-foreground">
                    {fmtDate(inv.posted_at)} · {Number(inv.total_yer).toLocaleString("ar")}{" "}
                    {inv.currency_code}
                  </span>
                </button>
              ))}
              {!loadingInvoices && !searching && !filteredInvoices.length && (
                <div className="p-6 text-center text-sm text-muted-foreground">
                  {q.trim() ? "لا توجد فاتورة تطابق البحث" : "لا توجد فواتير معتمدة"}
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-card shadow-card p-4">
            {selected ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-bold">مرتجع الفاتورة #{selected.number}</div>
                    <div className="text-xs text-muted-foreground">
                      {selected.customer_name ?? "عميل نقدي"} ·{" "}
                      {Number(selected.total_yer).toLocaleString("ar")} {selected.currency_code}
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" onClick={resetBuilder} disabled={busy}>
                    إلغاء
                  </Button>
                </div>

                <div className="overflow-x-auto">
                  {hasRepeatedProduct && (
                    <p
                      role="status"
                      className="text-sm rounded-md bg-warning-soft text-warning-foreground px-3 py-2 mb-2"
                    >
                      يظهر الصنف في أكثر من بند. راجع المرتجعات السابقة، وسجّل كل بند في مرتجع مستقل
                      بالتتابع حتى لا تتجاوز الكمية المباعة. التحقق عند الاتصال لا يشمل عمليات
                      متزامنة أو مرتجعات معلّقة للمزامنة.
                    </p>
                  )}
                  {lines.some(
                    (line) => !line.factor && line.unitName && line.unitName !== "حبة",
                  ) && (
                    <p className="text-sm rounded-md bg-warning-soft text-warning-foreground px-3 py-2 mb-2">
                      قد لا يحوّل الخادم وحدة البيع إلى الوحدة الأساسية عند الإرجاع؛ راجع رصيد
                      المخزون وتكلفة المرتجع للوحدات الأكبر.
                    </p>
                  )}
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-start text-muted-foreground border-b">
                        <th className="p-2">الصنف</th>
                        <th className="p-2">المباع</th>
                        <th className="p-2">المرتجع</th>
                        <th className="p-2">الحالة</th>
                        <th className="p-2">المصير</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map((l) => (
                        <tr key={l.salesItemId} className="border-b last:border-0">
                          <td className="p-2">
                            <div className="max-w-40 truncate">{l.name}</div>
                            <div className="text-xs text-muted-foreground">
                              {l.unitPrice.toLocaleString("ar")} / {l.unitName || "وحدة غير محددة"}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              مستودع البيع:{" "}
                              {warehouses.find((w) => w.id === l.warehouseId)?.name ?? "—"}
                            </div>
                            {showShelves && shelves.get(l.salesItemId) && (
                              <div className="text-xs text-muted-foreground">
                                الرف وقت البيع: {shelves.get(l.salesItemId)}
                              </div>
                            )}
                          </td>
                          <td className="p-2">{l.soldQty}</td>
                          <td className="p-2">
                            <Input
                              type="number"
                              min={0}
                              max={l.soldQty}
                              value={l.returnQty}
                              disabled={busy}
                              onChange={(e) =>
                                updateLine(l.salesItemId, { returnQty: e.target.value })
                              }
                              className="w-20"
                            />
                          </td>
                          <td className="p-2">
                            <Select
                              value={l.condition}
                              disabled={busy}
                              onValueChange={(v) =>
                                updateLine(l.salesItemId, { condition: v as Condition })
                              }
                            >
                              <SelectTrigger className="w-28">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {(Object.keys(CONDITION_LABELS) as Condition[]).map((c) => (
                                  <SelectItem key={c} value={c}>
                                    {CONDITION_LABELS[c]}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </td>
                          <td className="p-2">
                            <Select
                              value={l.disposition}
                              disabled={busy}
                              onValueChange={(v) =>
                                updateLine(l.salesItemId, { disposition: v as Disposition })
                              }
                            >
                              <SelectTrigger className="w-36">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {(Object.keys(DISPOSITION_LABELS) as Disposition[]).map((d) => (
                                  <SelectItem key={d} value={d}>
                                    {DISPOSITION_LABELS[d]}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </td>
                        </tr>
                      ))}
                      {!lines.length && (
                        <tr>
                          <td colSpan={5} className="p-4 text-center text-muted-foreground">
                            لا توجد أصناف في هذه الفاتورة
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <div className="text-xs text-muted-foreground mb-1">مستودع المرتجع</div>
                    <Select
                      value={returnWarehouse}
                      onValueChange={setWarehouseChoice}
                      disabled={busy}
                    >
                      <SelectTrigger aria-label="مستودع المرتجع" className="w-40">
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
                    <p className="text-xs text-muted-foreground mt-1">
                      تُضاف جميع أصناف المرتجع إلى المستودع المختار.
                    </p>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground mb-1">طريقة الرد</div>
                    <Select
                      value={refundKind}
                      disabled={busy}
                      onValueChange={(v) => setRefundKind(v as RefundKind)}
                    >
                      <SelectTrigger className="w-40">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="cash">نقدًا (من الصندوق)</SelectItem>
                        <SelectItem value="credit" disabled={!selected.customer_id}>
                          آجلًا (إلى حساب العميل)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex-1 min-w-40">
                    <div className="text-xs text-muted-foreground mb-1">ملاحظات</div>
                    <Input
                      value={notes}
                      disabled={busy}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="سبب الإرجاع / ملاحظات"
                    />
                  </div>
                  <div className="text-sm">
                    <span className="text-muted-foreground">الإجمالي: </span>
                    <span className="font-bold">
                      {total.toLocaleString("ar")} {selected.currency_code}
                    </span>
                  </div>
                </div>

                {overReturn && (
                  <p className="text-xs text-destructive">
                    كمية المرتجع أكبر من الكمية المباعة لأحد الأصناف
                  </p>
                )}

                <Button onClick={submit} disabled={busy} className="w-full">
                  {busy ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="size-4" />
                  )}{" "}
                  اعتماد المرتجع
                </Button>
              </div>
            ) : (
              <div className="p-8 text-center text-sm text-muted-foreground">
                اختر فاتورة معتمدة من القائمة لإرجاع أصناف منها
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl bg-card shadow-card">
          <div className="flex items-center gap-2 p-4 border-b font-bold">
            <PackageCheck className="size-5 text-primary" /> سجل المرتجعات
            <span className="mr-auto rounded-full bg-muted px-2 text-sm">{returns.length}</span>
          </div>
          <div className="divide-y max-h-[50vh] overflow-y-auto">
            {returns.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
              >
                <span>
                  <span className="font-semibold">#{r.number}</span>{" "}
                  <span className="text-muted-foreground">— {r.customer_name ?? "عميل نقدي"}</span>
                </span>
                <span className="text-muted-foreground">{fmtDate(r.posted_at)}</span>
                <span>
                  {r.refund_kind === "cash" ? (
                    <span className="inline-flex items-center gap-1 text-warning">
                      <RotateCcw className="size-3" /> رد نقدي
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-primary">
                      <Truck className="size-3" /> رد إلى الحساب
                    </span>
                  )}
                </span>
                <span className="font-semibold">
                  {Number(r.total_yer).toLocaleString("ar")} {r.currency_code}
                </span>
              </div>
            ))}
            {!returns.length && (
              <div className="p-6 text-center text-sm text-muted-foreground">لا توجد مرتجعات</div>
            )}
          </div>
        </div>

        <div className="rounded-xl bg-card shadow-card">
          <div className="flex items-center gap-2 p-4 border-b font-bold">
            <PackageX className="size-5 text-destructive" /> مردودات الموردين
            <span className="mr-auto rounded-full bg-muted px-2 text-sm">
              {supplierReturns.length}
            </span>
          </div>
          <div className="divide-y max-h-[40vh] overflow-y-auto">
            {supplierReturns.map((sr) => (
              <div
                key={sr.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
              >
                <span>
                  <span className="font-semibold">#{sr.number}</span>{" "}
                  <span className="text-muted-foreground">
                    — {supplierNames.get(sr.supplier_id) ?? "مورد"}
                  </span>
                </span>
                <span className="text-muted-foreground">{fmtDate(sr.created_at)}</span>
                <span className="font-semibold">
                  {Number(sr.total_cost).toLocaleString("ar")} (تكلفة)
                </span>
              </div>
            ))}
            {!supplierReturns.length && (
              <div className="p-6 text-center text-sm text-muted-foreground">
                لا توجد مردودات للموردين — تُنشأ عند اختيار مصير «إرجاع للمورد»
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}

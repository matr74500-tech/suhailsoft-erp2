import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import type { FileRouteTypes } from "@/routeTree.gen";
import { searchRecordId } from "@/lib/dashboard-search";
import { GOOGLE_FONTS_STYLESHEET_URL, resolveDocumentFontStacks } from "@/lib/typography";
import {
  FileSearch,
  Loader2,
  Printer,
  RefreshCw,
  Filter,
  X,
  ChevronLeft,
  ChevronRight,
  Download,
  Columns,
  Check,
  CheckCheck,
  Minus,
  Eye,
  Edit,
  Trash2,
  MoreHorizontal,
  Calendar,
  Search,
  Package,
  Truck,
  Receipt,
  CreditCard,
  Wallet,
  RotateCcw,
  ArrowUpDown,
  Copy,
  Mail,
  FileText,
  ArrowUpLeft,
  BookOpen,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { DateRangePresets } from "@/components/DateRangePresets";
import { DocumentAttachmentsPanel } from "@/components/DocumentAttachmentsPanel";
import { useGridPreferences, type GridPreferences } from "@/hooks/use-grid-preferences";
import { useAuth } from "@/lib/use-auth";
import { useInventory } from "@/hooks/use-inventory";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { getRpcQueue, sendOrQueueRpc } from "@/lib/offline/rpc-queue";
import { postSaleDocument } from "@/lib/sales-documents";
import { formatMoney } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  TableFooter,
} from "@/components/ui/table";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { cn, errorMessage } from "@/lib/utils";
import { createDocumentsReviewPdf } from "@/lib/documents-review-pdf";
import { extractDocumentBranding } from "@/lib/document-branding";

export const Route = createFileRoute("/documents_review")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { tab?: DocTab | undefined; documentId?: string | undefined } => {
    const { tab } = search;
    return {
      tab:
        tab === "sales" || tab === "returns" || tab === "receipts" || tab === "payments"
          ? tab
          : undefined,
      documentId: searchRecordId(search["documentId"]),
    };
  },
  head: () => ({
    meta: [
      { title: "مراجعة الفواتير والسندات | نظام المخزون الذكي" },
      { name: "description", content: "مراجعة الفواتير والمستندات المالية مع بحث وفلاتر وتصدير" },

      { property: "og:title", content: "مراجعة الفواتير والسندات | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "مراجعة الفواتير والمستندات المالية مع بحث وفلاتر وتصدير",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DocumentsReviewPage,
});

type SalesInvoice = Tables<"sales_invoices"> & {
  display_number?: string | null;
  document_date?: string | null;
  is_backdated?: boolean;
  customer_name?: string | null;
};
type SalesReturn = Tables<"sales_returns"> & {
  display_number?: string | null;
  document_date?: string | null;
  is_backdated?: boolean;
  customer_name?: string | null;
};
type Voucher = Tables<"vouchers"> & {
  display_number?: string | null;
  document_date?: string | null;
  is_backdated?: boolean;
  payee?: string | null;
};

type DocumentRow = Record<string, unknown> & { id: string; is_backdated?: boolean };

type DocTab = "sales" | "returns" | "receipts" | "payments";

const ALL_COLUMNS = {
  sales: [
    { key: "select", label: "", width: "w-10" },
    { key: "number", label: "الرقم", width: "w-24" },
    { key: "display_number", label: "الرقم المعروض", width: "w-28" },
    { key: "document_date", label: "تاريخ المستند", width: "w-28" },
    { key: "created_at", label: "تاريخ الإدخال", width: "w-28" },
    { key: "customer_name", label: "العميل", width: "w-36" },
    { key: "status", label: "الحالة", width: "w-24" },
    { key: "total_yer", label: "الإجمالي (ر.ي)", width: "w-28" },
    { key: "currency_code", label: "العملة", width: "w-20" },
    { key: "payment_method", label: "الدفع", width: "w-20" },
    { key: "notes", label: "ملاحظات", width: "w-40" },
  ],
  returns: [
    { key: "select", label: "", width: "w-10" },
    { key: "number", label: "الرقم", width: "w-24" },
    { key: "display_number", label: "الرقم المعروض", width: "w-28" },
    { key: "document_date", label: "تاريخ المستند", width: "w-28" },
    { key: "customer_name", label: "العميل", width: "w-36" },
    { key: "status", label: "الحالة", width: "w-24" },
    { key: "total_yer", label: "الإجمالي (ر.ي)", width: "w-28" },
    { key: "notes", label: "ملاحظات", width: "w-40" },
  ],
  vouchers: [
    { key: "select", label: "", width: "w-10" },
    { key: "number", label: "الرقم", width: "w-24" },
    { key: "display_number", label: "الرقم المعروض", width: "w-28" },
    { key: "document_date", label: "تاريخ المستند", width: "w-28" },
    { key: "kind", label: "النوع", width: "w-20" },
    { key: "payee", label: "الطرف", width: "w-36" },
    { key: "status", label: "الحالة", width: "w-24" },
    { key: "amount", label: "المبلغ", width: "w-24" },
    { key: "currency_code", label: "العملة", width: "w-20" },
    { key: "category", label: "الفئة", width: "w-24" },
    { key: "notes", label: "ملاحظات", width: "w-40" },
  ],
};

const DOC_TABS: readonly DocTab[] = ["sales", "returns", "receipts", "payments"];

const DEFAULT_GRID_PREFS: GridPreferences<DocTab> = {
  visibleColumns: {
    sales: ["number", "display_number", "document_date", "customer_name", "status", "total_yer"],
    returns: ["number", "display_number", "document_date", "customer_name", "status", "total_yer"],
    receipts: ["number", "display_number", "document_date", "kind", "payee", "status", "amount"],
    payments: ["number", "display_number", "document_date", "kind", "payee", "status", "amount"],
  },
  pageSize: 50,
  sortBy: "created_at",
  sortDesc: true,
};

const STATUS_BADGE: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  draft: "secondary",
  posted: "default",
  cancelled: "destructive",
  reversed: "outline",
  void: "destructive",
};

function DocumentsReviewPage() {
  const { documentId, tab } = Route.useSearch();
  return (
    <DocumentsReview
      key={`${tab ?? ""}:${documentId ?? ""}`}
      documentId={documentId}
      initialTab={tab}
    />
  );
}

function DocumentsReview({
  documentId,
  initialTab,
}: {
  documentId?: string | undefined;
  initialTab?: DocTab | undefined;
}) {
  const { canAction, canPage, session } = useAuth();
  const { products, settings } = useInventory();
  const user = session?.user;
  const canReadAccounting = canPage("accounting");
  const [tab, setTab] = useState<DocTab>(initialTab ?? "sales");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const postingRef = useRef(false);
  const queryRef = useRef(0);
  const voucherOperations = useRef(new Map<string, string>());
  const [exportingPdf, setExportingPdf] = useState(false);
  const [data, setData] = useState<Record<DocTab, DocumentRow[]>>({
    sales: [],
    returns: [],
    receipts: [],
    payments: [],
  });
  const [totalCount, setTotalCount] = useState<Record<DocTab, number>>({
    sales: 0,
    returns: 0,
    receipts: 0,
    payments: 0,
  });
  const [page, setPage] = useState(0);
  const {
    prefs: gridPrefs,
    updatePrefs: updateGridPrefs,
    resetPrefs: resetGridPrefs,
  } = useGridPreferences("documents_review", user?.id, DEFAULT_GRID_PREFS, DOC_TABS);
  const { pageSize, sortBy, sortDesc, visibleColumns } = gridPrefs;

  const setPageSize = (nextSize: number) =>
    updateGridPrefs((prev) => ({ ...prev, pageSize: nextSize }));
  const setVisibleColumns = (
    updater: (prev: Record<DocTab, string[]>) => Record<DocTab, string[]>,
  ) => updateGridPrefs((prev) => ({ ...prev, visibleColumns: updater(prev.visibleColumns) }));

  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [dateMode, setDateMode] = useState<"doc" | "created">("doc");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [onlyBackdated, setOnlyBackdated] = useState(false);

  const [selectedRows, setSelectedRows] = useState<Set<string>>(new Set());

  const [showColumnPicker, setShowColumnPicker] = useState(false);
  const [showExportDialog, setShowExportDialog] = useState(false);
  const [inspectedDoc, setInspectedDoc] = useState<DocumentRow | null>(null);
  const [inspectorLoading, setInspectorLoading] = useState(false);
  const [inspectorItems, setInspectorItems] = useState<
    Array<{
      id: string;
      productName: string;
      quantity: number;
      unitPrice: number;
      total: number;
      meta?: string | undefined;
    }>
  >([]);
  const [inspectorJournal, setInspectorJournal] = useState<{
    entryNumber: string | null;
    entryDate: string;
    description: string;
    status: string;
    lines: Array<{
      id: string;
      accountCode: string;
      accountName: string;
      debit: number;
      credit: number;
      description: string | null;
    }>;
  } | null>(null);

  const productNameById = useMemo(
    () => new Map(products.map((product) => [product.id, product.name])),
    [products],
  );

  useEffect(() => {
    if (!inspectedDoc) {
      setInspectorItems([]);
      setInspectorJournal(null);
      return;
    }
    let active = true;
    setInspectorLoading(true);
    setInspectorItems([]);
    setInspectorJournal(null);

    const loadDetails = async () => {
      try {
        if (tab === "sales") {
          const { data: items } = await supabase
            .from("sales_items")
            .select("id,product_id,quantity,bonus_qty,unit_price_yer,total_yer,unit_name")
            .eq("invoice_id", inspectedDoc.id)
            .order("id");
          if (active) {
            setInspectorItems(
              (items ?? []).map((item) => ({
                id: item.id,
                productName: productNameById.get(item.product_id) ?? item.product_id.slice(0, 8),
                quantity: Number(item.quantity || 0),
                unitPrice: Number(item.unit_price_yer || 0),
                total: Number(item.total_yer || 0),
                meta: item.unit_name || undefined,
              })),
            );
          }
        } else if (tab === "returns") {
          const { data: items } = await supabase
            .from("sales_return_items")
            .select("id,product_id,quantity,unit_price_yer,total_yer,condition,disposition")
            .eq("return_id", inspectedDoc.id)
            .order("id");
          if (active) {
            setInspectorItems(
              (items ?? []).map((item) => ({
                id: item.id,
                productName: productNameById.get(item.product_id) ?? item.product_id.slice(0, 8),
                quantity: Number(item.quantity || 0),
                unitPrice: Number(item.unit_price_yer || 0),
                total: Number(item.total_yer || 0),
                meta: item.condition || undefined,
              })),
            );
          }
        }

        if (canReadAccounting) {
          const { data: entry } = await supabase
            .from("journal_entries")
            .select("id,entry_number,entry_date,description,status")
            .eq("source_id", inspectedDoc.id)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (active && entry) {
            const { data: lines } = await supabase
              .from("journal_lines")
              .select("id,line_no,description,debit_base,credit_base,accounts(code,name_ar)")
              .eq("journal_entry_id", entry.id)
              .order("line_no");
            if (active) {
              setInspectorJournal({
                entryNumber: entry.entry_number,
                entryDate: entry.entry_date,
                description: entry.description,
                status: entry.status,
                lines: (lines ?? []).map((line) => {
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
                    description: line.description,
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

    void loadDetails();
    return () => {
      active = false;
    };
  }, [inspectedDoc, tab, canReadAccounting, productNameById]);

  // Fetch data from server with pagination, sorting, filtering
  const fetchData = useCallback(
    async (tabName: DocTab) => {
      const request = ++queryRef.current;
      setLoadError(null);
      setLoading(true);
      try {
        const from = page * pageSize;
        const to = from + pageSize - 1;

        const baseQuery =
          tabName === "sales"
            ? supabase.from("sales_invoices").select("*", { count: "exact" })
            : tabName === "returns"
              ? supabase.from("sales_returns").select("*", { count: "exact" })
              : supabase
                  .from("vouchers")
                  .select("*", { count: "exact" })
                  .eq("kind", tabName === "receipts" ? "receipt" : "payment");
        let query = baseQuery.order(sortBy, { ascending: !sortDesc }).range(from, to);

        if (documentId && tabName === initialTab) query = query.eq("id", documentId);
        if (onlyBackdated) query = query.eq("is_backdated", true);
        if (statusFilter !== "all") query = query.eq("status", statusFilter);
        if (dateFrom)
          query = query.gte(dateMode === "doc" ? "document_date" : "created_at", dateFrom);
        if (dateTo) {
          if (dateMode === "doc") query = query.lte("document_date", dateTo);
          else {
            const nextDay = new Date(`${dateTo}T00:00:00Z`);
            nextDay.setUTCDate(nextDay.getUTCDate() + 1);
            query = query.lt("created_at", nextDay.toISOString());
          }
        }
        if (search.trim()) {
          const q = search.trim();
          const pattern = JSON.stringify(`%${q.replaceAll("%", "\\%").replaceAll("_", "\\_")}%`);
          const party = tabName === "sales" || tabName === "returns" ? "customer_name" : "payee";
          const number =
            /^\d+$/.test(q) && Number.isSafeInteger(Number(q)) ? `,number.eq.${q}` : "";
          query = query.or(
            `${party}.ilike.${pattern},notes.ilike.${pattern},display_number.ilike.${pattern}${number}`,
          );
        }

        const { data: rows, error, count } = await query;
        if (request !== queryRef.current) return;
        if (error) throw error;

        // Transform data to match expected shape with computed fields
        const transformedRows = (rows ?? []).map((row) => ({
          ...row,
          display_number: row.display_number ?? row.number?.toString() ?? "",
          document_date: row.document_date ?? row.created_at?.slice(0, 10) ?? "",
          is_backdated: Boolean(row.is_backdated),
          customer_name:
            (row as unknown as { customer_name?: string | null }).customer_name ??
            (row as unknown as { payee?: string | null }).payee ??
            "",
        }));

        setData((prev) => ({ ...prev, [tabName]: transformedRows }));
        setTotalCount((prev) => ({ ...prev, [tabName]: count ?? 0 }));
      } catch (e: unknown) {
        if (request === queryRef.current) {
          setData((prev) => ({ ...prev, [tabName]: [] }));
          setTotalCount((prev) => ({ ...prev, [tabName]: 0 }));
          setLoadError(errorMessage(e) || "تعذر التحميل");
        }
      } finally {
        if (request === queryRef.current) setLoading(false);
      }
    },
    [
      documentId,
      initialTab,
      page,
      pageSize,
      search,
      dateFrom,
      dateTo,
      dateMode,
      statusFilter,
      onlyBackdated,
      sortBy,
      sortDesc,
    ],
  );

  useEffect(() => {
    fetchData(tab);
    setSelectedRows(new Set());
  }, [fetchData, tab]);

  const currentData = useMemo(() => data[tab] ?? [], [data, tab]);
  const currentCount = totalCount[tab] ?? 0;
  const totalPages = Math.max(1, Math.ceil(currentCount / pageSize));

  const summary = useMemo(() => {
    return {
      count: currentCount,
      total: currentData.reduce(
        (sum, row) =>
          sum +
          Number(
            row["total_yer"] ??
              Number(row["amount"] ?? 0) * Number(row["exchange_rate_to_yer"] ?? 1),
          ),
        0,
      ),
      drafts: currentData.filter((r) => r["status"] === "draft").length,
      posted: currentData.filter((r) => r["status"] === "posted").length,
    };
  }, [currentData, currentCount]);

  // Selection handlers
  const toggleRow = (id: string) => {
    setSelectedRows((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = currentData.length > 0 && currentData.every((row) => selectedRows.has(row.id));
  const clearSelection = () => setSelectedRows(new Set());
  const toggleAll = () =>
    selectAll ? clearSelection() : setSelectedRows(new Set(currentData.map((row) => row.id)));
  const anySelected = selectedRows.size > 0;
  const canBulkPost =
    Boolean(user?.id) &&
    (tab === "sales" ? canAction("sales.post") : tab !== "returns" && canAction("cash.manage")) &&
    currentData.some((row) => selectedRows.has(row.id) && row["status"] === "draft");

  const bulkPost = async () => {
    if (!canBulkPost || !user?.id || postingRef.current) return;
    postingRef.current = true;
    setPosting(true);
    const drafts = currentData.filter(
      (row) => selectedRows.has(row.id) && row["status"] === "draft",
    );
    const skipped = selectedRows.size - drafts.length;
    let posted = 0;
    let queued = 0;
    const failed = new Set<string>();
    try {
      for (const row of drafts) {
        try {
          if (tab === "sales") {
            const result = await postSaleDocument(row.id, undefined, user.id);
            if (result === "posted") posted++;
            else queued++;
          } else {
            const sameVoucher = (await getRpcQueue()).find(
              (entry) => entry.name === "post_voucher_offline" && entry.args["_id"] === row.id,
            );
            if (sameVoucher) {
              if (
                sameVoucher.ownerId !== user.id ||
                sameVoucher.status === "manual" ||
                sameVoucher.conflict
              )
                throw new Error("راجع طلب ترحيل السند في المزامنة");
              queued++;
              continue;
            }
            const operationId = voucherOperations.current.get(row.id) ?? crypto.randomUUID();
            voucherOperations.current.set(row.id, operationId);
            const args = { _id: row.id, _operation_id: operationId };
            const result = await sendOrQueueRpc(
              { id: operationId, name: "post_voucher_offline", args },
              () => supabase.rpc("post_voucher_offline", args),
            );
            if (result === "sent") posted++;
            else queued++;
            voucherOperations.current.delete(row.id);
          }
        } catch (error) {
          failed.add(row.id);
          toast.error(
            `تعذر ترحيل المستند ${String(row["display_number"])}: ${errorMessage(error)}`,
          );
        }
      }
      if (posted) toast.success(`أكد الخادم ترحيل ${posted} مستند`);
      if (queued) toast.info(`${queued} مستند بانتظار المزامنة`);
      if (skipped) toast.info(`تم تجاوز ${skipped} مستند ليس مسودة`);
      setSelectedRows(failed);
      await fetchData(tab);
    } finally {
      postingRef.current = false;
      setPosting(false);
    }
  };

  const bulkPrint = () => {
    const rows = currentData.filter((row) => selectedRows.has(row.id));
    if (!rows.length) return;
    const popup = window.open("", "_blank");
    if (!popup) {
      toast.error("اسمح بفتح نافذة الطباعة ثم أعد المحاولة");
      return;
    }
    popup.opener = null;
    const doc = popup.document;
    const fonts = resolveDocumentFontStacks();
    doc.title = "كشف المستندات المحددة";
    doc.documentElement.dir = "rtl";
    doc.documentElement.lang = "ar";
    const fontLink = doc.createElement("link");
    fontLink.rel = "stylesheet";
    fontLink.href = GOOGLE_FONTS_STYLESHEET_URL;
    const style = doc.createElement("style");
    style.textContent = `body{font-family:${fonts.sans};font-size:13px;font-variant-numeric:tabular-nums;color:#0f172a;padding:24px;line-height:1.55}h1{font-family:${fonts.display};font-size:20px;font-weight:800;color:#1e3a5f;margin:0 0 14px}table{border-collapse:collapse;width:100%}th,td{text-align:start;border:1px solid #cbd5e1;padding:8px 10px}th{background:#1e3a5f;color:#fff;font-weight:700}tbody tr:nth-child(even){background:#f8fafc}tr{break-inside:avoid}`;
    doc.head.append(fontLink, style);
    const heading = doc.createElement("h1");
    heading.textContent = doc.title;
    doc.body.append(heading);
    const table = doc.createElement("table");
    const header = table.createTHead().insertRow();
    for (const name of ["الرقم", "التاريخ", "الطرف", "الحالة", "المبلغ"]) {
      const cell = doc.createElement("th");
      cell.textContent = name;
      header.append(cell);
    }
    const body = table.createTBody();
    for (const row of rows) {
      const record = body.insertRow();
      for (const value of [
        row["display_number"],
        row["document_date"],
        row["customer_name"],
        STATUS_BADGE[String(row["status"])] ?? row["status"],
        `${formatMoney(Number(row["total_yer"] ?? row["amount"] ?? 0))} ${row["total_yer"] != null ? "ر.ي" : String(row["currency_code"] ?? "")}`,
      ])
        record.insertCell().textContent = String(value ?? "—");
    }
    doc.body.append(table);
    popup.focus();
    popup.print();
  };

  const exportCSV = () => {
    const columns = ALL_COLUMNS[tab === "receipts" || tab === "payments" ? "vouchers" : tab]
      .filter((c) => visibleColumns[tab].includes(c.key) || c.key === "select")
      .map((c) => c.key);
    const rows = currentData.map((r) =>
      columns.map((c) => {
        if (c === "select") return "";
        let val = r[c];
        if (c === "created_at" || c === "document_date")
          val = typeof val === "string" ? val.slice(0, 10) : "";
        if (c === "total_yer" || c === "amount") val = formatMoney(Number(val || 0));
        if (c === "status") {
          const status = typeof val === "string" ? val : "";
          return STATUS_BADGE[status] || status;
        }
        return val ?? "";
      }),
    );
    const header = columns.map((c) => {
      const col = ALL_COLUMNS[tab === "receipts" || tab === "payments" ? "vouchers" : tab].find(
        (x) => x.key === c,
      );
      return col?.label || c;
    });
    const csv = [
      header.join(","),
      ...rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")),
    ].join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${tab}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPDF = async () => {
    setExportingPdf(true);
    try {
      const labels: Record<DocTab, string> = {
        sales: "فواتير المبيعات",
        returns: "مرتجعات المبيعات",
        receipts: "سندات القبض",
        payments: "سندات الصرف",
      };
      const columns = ALL_COLUMNS[
        tab === "receipts" || tab === "payments" ? "vouchers" : tab
      ].filter((column) => column.key !== "select" && visibleColumns[tab].includes(column.key));
      const blob = await createDocumentsReviewPdf(
        labels[tab],
        columns,
        currentData,
        extractDocumentBranding(settings),
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${tab}-${new Date().toISOString().slice(0, 10)}.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر تصدير PDF");
    } finally {
      setExportingPdf(false);
    }
  };

  function handleSort(key: string) {
    updateGridPrefs((prev) => ({
      ...prev,
      sortBy: key,
      sortDesc: prev.sortBy === key ? !prev.sortDesc : false,
    }));
    setPage(0);
  }

  function Cell({ row, colKey }: { row: DocumentRow; colKey: string }) {
    const val = row[colKey];
    switch (colKey) {
      case "select":
        return (
          <Checkbox checked={selectedRows.has(row.id)} onCheckedChange={(e) => toggleRow(row.id)} />
        );
      case "status":
        return (
          <Badge variant={STATUS_BADGE[typeof val === "string" ? val : ""] || "secondary"}>
            {String(val ?? "")}
          </Badge>
        );
      case "total_yer":
      case "amount":
        return <span className="font-mono tabular-nums">{formatMoney(Number(val || 0))}</span>;
      case "created_at":
      case "document_date":
        return typeof val === "string" && val ? val.slice(0, 10) : "—";
      case "kind":
        return <Badge variant="outline">{val === "receipt" ? "قبض" : "صرف"}</Badge>;
      case "is_backdated":
        return val ? (
          <Badge
            variant="outline"
            className="border-warning bg-warning-soft text-warning-foreground"
          >
            قديم
          </Badge>
        ) : null;
      default:
        return <span>{val == null ? "—" : String(val)}</span>;
    }
  }

  const columns = ALL_COLUMNS[tab === "receipts" || tab === "payments" ? "vouchers" : tab].filter(
    (c) => c.key === "select" || visibleColumns[tab].includes(c.key),
  );

  return (
    <AppShell>
      <div className="space-y-4 p-4">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileSearch className="size-5 text-primary" />
            <h2 className="font-bold text-lg">مراجعة الفواتير والسندات</h2>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => fetchData(tab)} disabled={loading}>
              <RefreshCw className={`size-4 me-1 ${loading ? "animate-spin" : ""}`} /> تحديث
            </Button>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm">
                  <Columns className="size-4 me-1" /> أعمدة
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-64" align="end">
                <div className="mb-1 flex items-center justify-between px-2 py-1">
                  <p className="text-xs font-medium text-muted-foreground">
                    أعمدة{" "}
                    {tab === "sales" ? "المبيعات" : tab === "returns" ? "المرتجعات" : "السندات"}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      resetGridPrefs();
                      setPage(0);
                      toast.success("تمت استعادة الإعدادات الافتراضية للجدول");
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                  >
                    <RotateCcw className="size-3" />
                    افتراضي
                  </button>
                </div>
                {ALL_COLUMNS[tab === "receipts" || tab === "payments" ? "vouchers" : tab]
                  .filter((c) => c.key !== "select")
                  .map((c) => (
                    <label
                      key={c.key}
                      className="flex items-center gap-2 px-2 py-1 hover:bg-accent cursor-pointer"
                    >
                      <Checkbox
                        checked={visibleColumns[tab].includes(c.key)}
                        onCheckedChange={() =>
                          setVisibleColumns((prev) => {
                            const arr = prev[tab].includes(c.key)
                              ? prev[tab].filter((x) => x !== c.key)
                              : [...prev[tab], c.key];
                            return { ...prev, [tab]: arr };
                          })
                        }
                      />
                      <span className="text-sm">{c.label}</span>
                    </label>
                  ))}
              </PopoverContent>
            </Popover>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm">
                  <Download className="size-4 me-1" /> تصدير
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-56" align="end">
                <Button variant="outline" className="w-full justify-start" onClick={exportCSV}>
                  <Download className="size-4 me-1" /> CSV (المصفى)
                </Button>
                <Button
                  variant="outline"
                  className="w-full justify-start"
                  onClick={exportPDF}
                  disabled={loading || exportingPdf}
                >
                  <FileText className="size-4 me-1" /> PDF (الصفحة الحالية)
                </Button>
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid gap-3 sm:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">المستندات</CardTitle>
            </CardHeader>
            <CardContent className="text-2xl font-bold tabular-nums">{summary.count}</CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                إجمالي الصفحة (ر.ي)
              </CardTitle>
            </CardHeader>
            <CardContent className="text-2xl font-bold tabular-nums">
              {formatMoney(summary.total)}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                مسودات الصفحة
              </CardTitle>
            </CardHeader>
            <CardContent className="text-2xl font-bold text-warning-foreground tabular-nums">
              {summary.drafts}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                مرحّلة في الصفحة
              </CardTitle>
            </CardHeader>
            <CardContent className="text-2xl font-bold text-success tabular-nums">
              {summary.posted}
            </CardContent>
          </Card>
        </div>

        {documentId && tab === initialTab && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-4 py-2">
            <p className="text-sm">عرض المستند المحدد من البحث الشامل</p>
            <Button asChild variant="outline" size="sm">
              <Link to="/documents_review" search={{ tab }}>
                عرض جميع المستندات
              </Link>
            </Button>
          </div>
        )}

        {loadError && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive"
          >
            تعذر تحميل المستندات: {loadError}
          </p>
        )}
        {tab === "returns" && (
          <p className="text-sm text-muted-foreground">
            تُعتمد المرتجعات مع تفاصيل الأصناف من{" "}
            <Link to="/returns" className="text-primary underline">
              شاشة المرتجعات
            </Link>
            .
          </p>
        )}

        {/* Filters */}
        <Card className="space-y-3 p-4 shadow-card">
          <DateRangePresets
            from={dateFrom}
            to={dateTo}
            onChange={(from, to) => {
              setDateFrom(from);
              setDateTo(to);
              setPage(0);
            }}
            onClear={() => {
              setDateFrom("");
              setDateTo("");
              setPage(0);
            }}
          />
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-6">
            <div className="space-y-1 lg:col-span-2">
              <Label>بحث فوري</Label>
              <div className="relative">
                <Search className="absolute end-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <Input
                  placeholder="رقم، عميل/طرف، ملاحظة..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(0);
                  }}
                  className="pe-10"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>تاريخ على</Label>
              <Select
                value={dateMode}
                onValueChange={(v) => {
                  setDateMode(v as "doc" | "created");
                  setPage(0);
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="doc">تاريخ المستند</SelectItem>
                  <SelectItem value="created">تاريخ الإدخال</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>الحالة</Label>
              <Select
                value={statusFilter}
                onValueChange={(v) => {
                  setStatusFilter(v);
                  setPage(0);
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">الكل</SelectItem>
                  <SelectItem value="draft">مسودة</SelectItem>
                  <SelectItem value="posted">مرحّل</SelectItem>
                  <SelectItem value="cancelled">ملغى</SelectItem>
                  <SelectItem value="reversed">معكوس</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>من</Label>
              <Input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(0);
                }}
              />
            </div>
            <div className="space-y-1">
              <Label>إلى</Label>
              <Input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(0);
                }}
              />
            </div>
            <div className="flex items-end gap-2 pb-1">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyBackdated}
                  onChange={(e) => {
                    setOnlyBackdated(e.target.checked);
                    setPage(0);
                  }}
                  className="rounded"
                />
                تواريخ قديمة فقط
              </label>
            </div>
          </div>
        </Card>

        {/* Tabs */}
        <Tabs
          value={tab}
          onValueChange={(v) => {
            setTab(v as DocTab);
            setPage(0);
          }}
          dir="rtl"
        >
          <TabsList className="flex-wrap">
            <TabsTrigger value="sales">فواتير البيع</TabsTrigger>
            <TabsTrigger value="returns">مرتجعات المبيعات</TabsTrigger>
            <TabsTrigger value="receipts">سندات قبض</TabsTrigger>
            <TabsTrigger value="payments">سندات صرف</TabsTrigger>
          </TabsList>

          <TabsContent value="sales">
            <DocumentTable
              tab="sales"
              rows={currentData}
              columns={columns}
              loading={loading}
              onSort={handleSort}
              sortBy={sortBy}
              sortDesc={sortDesc}
              selectedRows={selectedRows}
              onToggleRow={toggleRow}
              onToggleAll={toggleAll}
              selectAll={selectAll}
              anySelected={anySelected}
              onBulkPost={bulkPost}
              postingDisabled={posting || loading || !canBulkPost}
              onClearSelection={clearSelection}
              onBulkPrint={bulkPrint}
              onInspectRow={setInspectedDoc}
            />
          </TabsContent>

          <TabsContent value="returns">
            <DocumentTable
              tab="returns"
              rows={currentData}
              columns={columns}
              loading={loading}
              onSort={handleSort}
              sortBy={sortBy}
              sortDesc={sortDesc}
              selectedRows={selectedRows}
              onToggleRow={toggleRow}
              onToggleAll={toggleAll}
              selectAll={selectAll}
              anySelected={anySelected}
              onBulkPost={bulkPost}
              postingDisabled={posting || loading || !canBulkPost}
              onClearSelection={clearSelection}
              onBulkPrint={bulkPrint}
              onInspectRow={setInspectedDoc}
            />
          </TabsContent>

          <TabsContent value="receipts">
            <DocumentTable
              tab="receipts"
              rows={currentData}
              columns={columns}
              loading={loading}
              onSort={handleSort}
              sortBy={sortBy}
              sortDesc={sortDesc}
              selectedRows={selectedRows}
              onToggleRow={toggleRow}
              onToggleAll={toggleAll}
              selectAll={selectAll}
              anySelected={anySelected}
              onBulkPost={bulkPost}
              postingDisabled={posting || loading || !canBulkPost}
              onClearSelection={clearSelection}
              onBulkPrint={bulkPrint}
              onInspectRow={setInspectedDoc}
            />
          </TabsContent>

          <TabsContent value="payments">
            <DocumentTable
              tab="payments"
              rows={currentData}
              columns={columns}
              loading={loading}
              onSort={handleSort}
              sortBy={sortBy}
              sortDesc={sortDesc}
              selectedRows={selectedRows}
              onToggleRow={toggleRow}
              onToggleAll={toggleAll}
              selectAll={selectAll}
              anySelected={anySelected}
              onBulkPost={bulkPost}
              postingDisabled={posting || loading || !canBulkPost}
              onClearSelection={clearSelection}
              onBulkPrint={bulkPrint}
              onInspectRow={setInspectedDoc}
            />
          </TabsContent>
        </Tabs>

        {/* Pagination */}
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            صفحة {page + 1} من {totalPages} — إجمالي {currentCount} نتيجة
          </span>
          <div className="flex gap-2">
            <Select
              value={String(pageSize)}
              onValueChange={(v) => {
                setPageSize(Number(v));
                setPage(0);
              }}
            >
              <SelectTrigger className="w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="25">25</SelectItem>
                <SelectItem value="50">50</SelectItem>
                <SelectItem value="100">100</SelectItem>
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="sm"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              <ChevronRight className="size-4" /> السابق
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              التالي <ChevronLeft className="size-4" />
            </Button>
          </div>
        </div>

        {/* Bulk Action Bar */}
        {anySelected && (
          <div className="fixed bottom-16 lg:bottom-4 right-4 left-4 md:left-auto md:right-4 md:w-auto z-50 animate-slide-up bg-card border shadow-lg p-3 rounded-xl flex flex-wrap items-center gap-2">
            <span className="font-medium">محدد: {selectedRows.size}</span>
            <Button onClick={bulkPost} disabled={posting || loading || !canBulkPost}>
              <CheckCheck className="size-4 me-1" /> ترحيل المسودات المحددة
            </Button>
            <Button variant="outline" onClick={bulkPrint}>
              <Printer className="size-4 me-1" /> طباعة المحدد
            </Button>
            <Button variant="outline" onClick={exportCSV}>
              <Download className="size-4 me-1" /> تصدير CSV
            </Button>
            <Button variant="ghost" onClick={clearSelection}>
              <X className="size-4" /> إلغاء
            </Button>
          </div>
        )}

        {/* Slide-Over Document & Accounting Inspector */}
        <Sheet open={Boolean(inspectedDoc)} onOpenChange={(open) => !open && setInspectedDoc(null)}>
          <SheetContent side="left" className="w-full overflow-y-auto sm:max-w-lg">
            <SheetHeader>
              <SheetTitle className="flex items-center gap-2">
                <FileText className="size-4 text-primary" />
                <span>
                  مستند #
                  {String(inspectedDoc?.["display_number"] || inspectedDoc?.["number"] || "—")}
                </span>
              </SheetTitle>
              <SheetDescription>
                {String(inspectedDoc?.["customer_name"] || "طرف غير محدد")} ·{" "}
                {String(inspectedDoc?.["document_date"] || "").slice(0, 10) || "—"}
              </SheetDescription>
            </SheetHeader>
            {inspectedDoc && (
              <div className="mt-4 space-y-4 text-sm">
                <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border bg-muted/30 p-3">
                  <div>
                    <div className="text-xs text-muted-foreground">الإجمالي</div>
                    <div className="text-lg font-bold text-primary tabular-nums">
                      {formatMoney(
                        Number(inspectedDoc["total_yer"] ?? inspectedDoc["amount"] ?? 0),
                      )}{" "}
                      <span className="text-xs font-normal text-muted-foreground">
                        {inspectedDoc["total_yer"] != null
                          ? "ر.ي"
                          : String(inspectedDoc["currency_code"] ?? "")}
                      </span>
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">الحالة وطريقة الدفع</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant={STATUS_BADGE[String(inspectedDoc["status"] ?? "")] ?? "secondary"}
                      >
                        {String(inspectedDoc["status"] ?? "")}
                      </Badge>
                      {Boolean(inspectedDoc["payment_method"]) && (
                        <span className="text-xs text-muted-foreground">
                          {String(inspectedDoc["payment_method"])}
                        </span>
                      )}
                    </div>
                  </div>
                  {Boolean(inspectedDoc["notes"]) && (
                    <div className="col-span-2 border-t border-border/60 pt-2 text-xs text-muted-foreground">
                      ملاحظات: {String(inspectedDoc["notes"])}
                    </div>
                  )}
                </div>

                {(tab === "sales" || tab === "returns") && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="font-bold">بنود المستند</h4>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {inspectorItems.length} صنف
                      </span>
                    </div>
                    {inspectorLoading ? (
                      <TableSkeleton rows={3} cols={3} />
                    ) : inspectorItems.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                        لا توجد بنود مسجلة لهذا المستند
                      </div>
                    ) : (
                      <div className="rounded-lg border border-border overflow-hidden">
                        <table className="w-full text-xs [&_th]:bg-muted/50 [&_th]:px-2.5 [&_th]:py-2 [&_th]:text-start [&_td]:px-2.5 [&_td]:py-2">
                          <thead>
                            <tr className="border-b border-border">
                              <th>الصنف</th>
                              <th className="text-end">الكمية</th>
                              <th className="text-end">الإجمالي</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {inspectorItems.map((item) => (
                              <tr key={item.id}>
                                <td className="font-medium">
                                  <div>{item.productName}</div>
                                  {item.meta && (
                                    <span className="text-[11px] text-muted-foreground">
                                      {item.meta}
                                    </span>
                                  )}
                                </td>
                                <td className="text-end tabular-nums">{item.quantity}</td>
                                <td className="text-end font-semibold tabular-nums">
                                  {formatMoney(item.total)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {canReadAccounting && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="flex items-center gap-1.5 font-bold">
                        <BookOpen className="size-4 text-primary" />
                        القيد المحاسبي المرتبط
                      </h4>
                      {inspectorJournal?.entryNumber && (
                        <span className="font-mono text-xs text-muted-foreground">
                          {inspectorJournal.entryNumber}
                        </span>
                      )}
                    </div>
                    {inspectorLoading ? (
                      <TableSkeleton rows={2} cols={3} />
                    ) : !inspectorJournal ? (
                      <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                        لم يُنشأ قيد محاسبي لهذا المستند بعد (أو لا يزال مسودة).
                      </div>
                    ) : (
                      <div className="rounded-lg border border-border overflow-hidden">
                        <div className="border-b border-border bg-muted/35 px-3 py-1.5 text-xs text-muted-foreground">
                          {inspectorJournal.description}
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
                            {inspectorJournal.lines.map((line) => (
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

                <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                  {tab === "sales" && (
                    <>
                      <Button asChild variant="outline" size="sm">
                        <Link to={"/sales/invoice" as FileRouteTypes["to"]}>
                          شاشة الفواتير
                          <ArrowUpLeft className="size-3.5 ms-1" />
                        </Link>
                      </Button>
                      {inspectedDoc["customer_id"] != null &&
                        canPage("customers") &&
                        Math.max(
                          0,
                          Number(inspectedDoc["total_yer"] ?? 0) -
                            Number(inspectedDoc["paid_amount"] ?? 0),
                        ) > 0 && (
                          <Button asChild variant="outline" size="sm">
                            <Link
                              to="/customers"
                              search={{
                                voucher: "receipt",
                                prefillCustomerId: String(inspectedDoc["customer_id"]),
                                amount: String(
                                  Math.max(
                                    0,
                                    Number(inspectedDoc["total_yer"] ?? 0) -
                                      Number(inspectedDoc["paid_amount"] ?? 0),
                                  ),
                                ),
                              }}
                            >
                              تحصيل سند قبض
                            </Link>
                          </Button>
                        )}
                      {inspectedDoc["status"] === "posted" && canPage("returns") && (
                        <Button asChild variant="outline" size="sm">
                          <Link to="/returns" search={{ invoiceId: inspectedDoc.id }}>
                            إنشاء مرتجع
                          </Link>
                        </Button>
                      )}
                    </>
                  )}
                  {tab === "returns" && (
                    <Button asChild variant="outline" size="sm">
                      <Link to="/returns">
                        شاشة المرتجعات
                        <ArrowUpLeft className="size-3.5 ms-1" />
                      </Link>
                    </Button>
                  )}
                  {canReadAccounting && (
                    <Button asChild variant="outline" size="sm">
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

                <DocumentAttachmentsPanel
                  entityType={
                    tab === "sales"
                      ? "sales_invoice"
                      : tab === "returns"
                        ? "sales_return"
                        : "voucher"
                  }
                  entityId={inspectedDoc.id}
                  compact
                />
              </div>
            )}
          </SheetContent>
        </Sheet>
      </div>
    </AppShell>
  );
}

function DocumentTable({
  tab,
  rows,
  columns,
  loading,
  onSort,
  sortBy,
  sortDesc,
  selectedRows,
  onToggleRow,
  onToggleAll,
  selectAll,
  anySelected,
  onBulkPost,
  postingDisabled,
  onClearSelection,
  onBulkPrint,
  onInspectRow,
}: {
  tab: DocTab;
  rows: DocumentRow[];
  columns: { key: string; label: string; width: string }[];
  loading: boolean;
  onSort: (key: string) => void;
  sortBy: string;
  sortDesc: boolean;
  selectedRows: Set<string>;
  onToggleRow: (id: string) => void;
  onToggleAll: () => void;
  selectAll: boolean;
  anySelected: boolean;
  onBulkPost: () => void;
  postingDisabled: boolean;
  onClearSelection: () => void;
  onBulkPrint: () => void;
  onInspectRow: (row: DocumentRow) => void;
}) {
  if (loading && rows.length === 0) {
    return <TableSkeleton rows={8} cols={Math.max(4, columns.length)} />;
  }

  const pageTotal = rows.reduce(
    (sum, row) =>
      sum +
      Number(
        row["total_yer"] ?? Number(row["amount"] ?? 0) * Number(row["exchange_rate_to_yer"] ?? 1),
      ),
    0,
  );
  const selectedTotal = rows
    .filter((row) => selectedRows.has(row.id))
    .reduce(
      (sum, row) =>
        sum +
        Number(
          row["total_yer"] ?? Number(row["amount"] ?? 0) * Number(row["exchange_rate_to_yer"] ?? 1),
        ),
      0,
    );

  return (
    <div className="rounded-lg border overflow-hidden">
      {/* Toolbar */}
      <div className="p-2 bg-muted/50 border-b flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Checkbox
              checked={selectAll}
              onCheckedChange={() => onToggleAll()}
              aria-label="تحديد الكل"
            />
            <span className="text-sm text-muted-foreground tabular-nums">
              تحديد الكل ({rows.length})
            </span>
          </div>
          <span className="text-xs text-muted-foreground tabular-nums">
            إجمالي المعروض:{" "}
            <strong className="text-foreground">{formatMoney(pageTotal)} ر.ي</strong>
          </span>
          {anySelected && (
            <span className="text-xs font-medium text-primary tabular-nums">
              المحدد ({selectedRows.size}): {formatMoney(selectedTotal)} ر.ي
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {anySelected && (
            <>
              <Button size="sm" onClick={onBulkPost} disabled={postingDisabled}>
                <CheckCheck className="size-3 me-1" /> ترحيل
              </Button>
              <Button size="sm" variant="outline" onClick={onBulkPrint}>
                <Printer className="size-3 me-1" /> طباعة
              </Button>
              <Button size="sm" variant="ghost" onClick={onClearSelection}>
                <X className="size-3 me-1" /> إلغاء التحديد
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="overflow-auto max-h-[65vh]">
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-muted/95 backdrop-blur-xs">
            <TableRow>
              {columns.map((col) => (
                <TableHead
                  key={col.key}
                  className={cn("p-2 text-start cursor-pointer select-none", col.width)}
                  onClick={() => col.key !== "select" && onSort(col.key)}
                >
                  <div className="flex items-center justify-end gap-1">
                    <span>{col.label}</span>
                    {col.key !== "select" && sortBy === col.key && (
                      <ArrowUpDown className={cn("size-3", sortDesc ? "rotate-180" : "")} />
                    )}
                  </div>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="p-8 text-center text-muted-foreground"
                >
                  لا توجد نتائج مطابقة للفلاتر
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <TableRow
                  key={row.id}
                  onClick={() => onInspectRow(row)}
                  className={cn(
                    row.is_backdated ? "bg-warning-soft/60" : "",
                    "cursor-pointer transition-colors hover:bg-muted/40",
                  )}
                >
                  {columns.map((col) => (
                    <TableCell
                      key={col.key}
                      className={cn("p-2", col.width)}
                      onClick={(event) => {
                        if (col.key === "select") event.stopPropagation();
                      }}
                    >
                      {col.key === "select" ? (
                        <Checkbox
                          checked={selectedRows.has(row.id)}
                          onCheckedChange={() => onToggleRow(row.id)}
                        />
                      ) : (
                        <Cell row={row} colKey={col.key} />
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function Cell({ row, colKey }: { row: DocumentRow; colKey: string }) {
  const val = row[colKey];
  switch (colKey) {
    case "status": {
      const variant = typeof val === "string" ? (STATUS_BADGE[val] ?? "secondary") : "secondary";
      return <Badge variant={variant}>{String(val ?? "")}</Badge>;
    }
    case "total_yer":
    case "amount":
      return <span className="font-mono tabular-nums">{formatMoney(Number(val || 0))}</span>;
    case "created_at":
    case "document_date":
      return typeof val === "string" && val ? val.slice(0, 10) : "—";
    case "kind":
      return <Badge variant="outline">{val === "receipt" ? "قبض" : "صرف"}</Badge>;
    case "is_backdated":
      return val ? (
        <Badge variant="outline" className="border-warning bg-warning-soft text-warning-foreground">
          تاريخ قديم
        </Badge>
      ) : null;
    default:
      return <span>{val == null ? "—" : String(val)}</span>;
  }
}

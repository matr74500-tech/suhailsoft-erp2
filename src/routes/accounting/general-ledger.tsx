import { catalogPages } from "@/lib/catalog-pages";
import { formatSystemDate } from "@/lib/dates";
import { useTranslation } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Eye } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DateRangePresets } from "@/components/DateRangePresets";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import { ArrowUpLeft, X } from "lucide-react";
import { useAuth } from "@/lib/use-auth";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  readOfflineSnapshot,
  useOnlineReload,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";

function dateFilter(value: unknown) {
  return typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(`${value}T00:00:00Z`))
    ? value
    : "";
}

type GeneralLedgerSearch = {
  page: number;
  from: string;
  to: string;
  account: string;
  account_type?: string;
};

type AccountLookup = {
  id: string;
  code: string;
  name_ar: string;
  name_en: string;
  account_type: string;
};

export const Route = createFileRoute("/accounting/general-ledger")({
  head: () => ({
    meta: [
      { title: "دفتر الأستاذ العام | نظام المخزون الذكي" },
      { name: "description", content: "دفتر الأستاذ العام وإدارة بياناتها في نظام المخزون الذكي." },
      { property: "og:title", content: "دفتر الأستاذ العام | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "دفتر الأستاذ العام وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (search: Record<string, unknown>): GeneralLedgerSearch => ({
    page: Number.isSafeInteger(Number(search["page"])) ? Math.max(1, Number(search["page"])) : 1,
    from: dateFilter(search["from"]),
    to: dateFilter(search["to"]),
    account: typeof search["account"] === "string" ? search["account"] : "",
    account_type: typeof search["account_type"] === "string" ? search["account_type"] : "",
  }),
  component: GeneralLedgerPage,
});

type LedgerEntryRow = {
  id: string;
  entry_number: string | null;
  source_date: string;
  description: string;
  account_code: string;
  account_name: string;
  debit: number;
  credit: number;
  currency_code: string;
  source_table: string | null;
  source_key: string | null;
};

type RawJournalLineJoin = {
  id: string;
  description: string | null;
  debit_base: number | null;
  credit_base: number | null;
  currency_code: string | null;
  journal_entries: {
    entry_number: string | null;
    entry_date: string;
    description: string | null;
    source_type: string | null;
    source_id: string | null;
    status: string | null;
  } | null;
  accounts: {
    code: string;
    name_ar: string;
    account_type: string | null;
  } | null;
};

function mapJournalLine(row: RawJournalLineJoin): LedgerEntryRow {
  const je = row.journal_entries;
  const acc = row.accounts;
  return {
    id: row.id,
    entry_number: je?.entry_number ?? null,
    source_date: je?.entry_date ?? "",
    description: row.description?.trim() || je?.description?.trim() || "",
    account_code: acc?.code ?? "",
    account_name: acc?.name_ar ?? "",
    debit: Number(row.debit_base ?? 0),
    credit: Number(row.credit_base ?? 0),
    currency_code: row.currency_code || "YER",
    source_table: je?.source_type ?? null,
    source_key: je?.source_id ?? null,
  };
}

function sourceReviewTab(
  sourceTable: string | null | undefined,
): "sales" | "returns" | "receipts" | null {
  if (sourceTable === "sales_invoice" || sourceTable === "sales_invoices") return "sales";
  if (sourceTable === "sales_return" || sourceTable === "sales_returns") return "returns";
  if (sourceTable === "voucher" || sourceTable === "vouchers") return "receipts";
  return null;
}

function GeneralLedgerPage() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [entries, setEntries] = useState<LedgerEntryRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [inspectedEntry, setInspectedEntry] = useState<LedgerEntryRow | null>(null);
  const limit = 20;
  const [accounts, setAccounts] = useState<AccountLookup[] | null>(null);
  const [accountsError, setAccountsError] = useState("");
  const accountTypes = new Set(
    (accounts ?? []).map((account) => account.account_type).filter(Boolean),
  );
  const matchedAccount = useMemo(
    () =>
      search.account ? ((accounts ?? []).find((a) => a.code === search.account) ?? null) : null,
    [accounts, search.account],
  );
  const accountCodes = useMemo(() => {
    if (!search.account_type) return null;
    if (!accounts) return undefined;
    return accounts
      .filter((account) => account.account_type === search.account_type)
      .map((account) => account.code);
  }, [accounts, search.account_type]);

  const [exporting, setExporting] = useState(false);
  const [retry, setRetry] = useState(0);
  const triggerReload = useCallback(() => setRetry((value) => value + 1), []);
  useOnlineReload(triggerReload);

  useEffect(() => {
    let active = true;
    const cacheKey = "accounting-accounts-lookup";
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<AccountLookup[]>(userId, cacheKey);
      if (!active || !cached) return false;
      setAccounts(cached);
      setAccountsError("");
      return true;
    };
    if (isBrowserOffline()) {
      void loadCached().then((found) => {
        if (!active || found) return;
        setAccountsError("لا يوجد اتصال بالإنترنت ولا توجد نسخة محفوظة لدليل الحسابات.");
      });
      return () => {
        active = false;
      };
    }
    void catalogPages(
      (from, to) =>
        supabase
          .from("accounts")
          .select("id, code, name_ar, name_en, account_type", { count: "exact" })
          .order("code")
          .order("id")
          .range(from, to),
      (row) => row.id,
    )
      .then(({ data }) => {
        if (!active) return;
        const nextAccounts = (data ?? []).map((account) => ({
          id: account.id,
          code: account.code,
          name_ar: account.name_ar,
          name_en: account.name_en || "",
          account_type: account.account_type || "",
        }));
        setAccounts(nextAccounts);
        setAccountsError("");
        void writeOfflineSnapshot(userId, cacheKey, nextAccounts);
      })
      .catch(async (cause) => {
        if (!active) return;
        if (isOfflineNetworkError(cause)) {
          const found = await loadCached();
          if (found) return;
        }
        const message = "تعذر تحميل دليل الحسابات كاملًا؛ أعد تحميل الصفحة";
        setAccountsError(message);
        toast.error(message);
      });
    return () => {
      active = false;
    };
  }, [userId, retry]);
  const invalidRange = Boolean(search.from && search.to && search.from > search.to);
  const ledgerQuery = useCallback(() => {
    let query = supabase
      .from("journal_lines")
      .select(
        "id, description, debit_base, credit_base, currency_code, journal_entries!inner(entry_number, entry_date, description, source_type, source_id, status), accounts!inner(code, name_ar, account_type)",
        { count: "exact" },
      )
      .eq("journal_entries.status", "posted")
      .order("created_at", { ascending: false })
      .order("id");

    if (search.from) query = query.gte("journal_entries.entry_date", search.from);
    if (search.to) query = query.lte("journal_entries.entry_date", search.to);
    if (search.account) query = query.eq("accounts.code", search.account);
    if (accountCodes) query = query.in("accounts.code", accountCodes);

    return query;
  }, [search.from, search.to, search.account, accountCodes]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    if (invalidRange) {
      setError("يجب ألا يكون تاريخ البداية بعد تاريخ النهاية.");
      setEntries([]);
      setTotal(0);
      setLoading(false);
      return;
    }
    if (accountCodes === undefined) {
      if (accountsError) {
        setError(accountsError);
        setEntries([]);
        setTotal(0);
        setLoading(false);
      }
      return () => {
        active = false;
      };
    }
    if (accountCodes && accountCodes.length === 0) {
      setEntries([]);
      setTotal(0);
      setLoading(false);
      return () => {
        active = false;
      };
    }
    const offset = (search.page - 1) * limit;
    const ledgerCacheKey = `accounting-gl-v2:${search.page}:${search.from}:${search.to}:${search.account}:${search.account_type ?? ""}`;
    const loadCachedLedger = async () => {
      const cached = await readOfflineSnapshot<{
        entries: LedgerEntryRow[];
        total: number;
      }>(userId, ledgerCacheKey);
      if (!active || !cached) return false;
      setEntries(cached.entries);
      setTotal(cached.total);
      setLoading(false);
      return true;
    };
    if (isBrowserOffline()) {
      void loadCachedLedger().then((found) => {
        if (!active) return;
        if (!found) {
          setEntries([]);
          setTotal(0);
          setError("لا يوجد اتصال بالإنترنت ولا توجد نسخة محفوظة لهذا العرض.");
        }
        setLoading(false);
      });
      return () => {
        active = false;
      };
    }
    const query = ledgerQuery().range(offset, offset + limit - 1);
    void (async () => {
      try {
        const { data, count, error: queryError } = await query;
        if (!active) return;
        if (queryError) {
          if (isOfflineNetworkError(queryError) && (await loadCachedLedger())) return;
          setError(queryError.message);
          setEntries([]);
          setTotal(0);
          setLoading(false);
          return;
        }
        const nextEntries = ((data ?? []) as unknown as RawJournalLineJoin[]).map(mapJournalLine);
        const nextTotal = count ?? 0;
        setEntries(nextEntries);
        setTotal(nextTotal);
        setLoading(false);
        void writeOfflineSnapshot(userId, ledgerCacheKey, {
          entries: nextEntries,
          total: nextTotal,
        });
      } catch (cause) {
        if (!active) return;
        if (isOfflineNetworkError(cause) && (await loadCachedLedger())) return;
        setError("تعذر تحميل دفتر الأستاذ العام.");
        setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [
    search.page,
    search.from,
    search.to,
    search.account,
    search.account_type,
    ledgerQuery,
    accountCodes,
    accountsError,
    invalidRange,
    retry,
    userId,
  ]);

  function updateFilters(patch: Partial<GeneralLedgerSearch>) {
    void navigate({
      to: "/accounting/general-ledger",
      search: { ...search, ...patch, page: patch.page ?? 1 },
    });
  }

  const formatDate = (value: string) => formatSystemDate(value, null, "date");

  async function exportAll() {
    setExporting(true);
    try {
      const { data } = await catalogPages(
        (from, to) => ledgerQuery().range(from, to),
        (entry) => entry.id,
      );
      if (data.length !== total) throw new Error();
      const mapped = (data as unknown as RawJournalLineJoin[]).map(mapJournalLine);
      downloadCsv(mapped);
    } catch {
      toast.error("تعذّر تصدير السجل كاملًا؛ حدّث الصفحة وأعد المحاولة");
    } finally {
      setExporting(false);
    }
  }
  function downloadCsv(records = entries) {
    const rows = records.map((entry) => [
      formatDate(entry.source_date),
      entry.entry_number ?? "",
      entry.description,
      entry.account_code,
      Number(entry.debit).toLocaleString(),
      Number(entry.credit).toLocaleString(),
      entry.currency_code,
      entry.source_table ?? "",
      entry.source_key ?? "",
    ]);
    const header = [
      "التاريخ",
      "رقم القيد",
      "الوصف",
      "كود الحساب",
      "مدين",
      "دائن",
      "عملة",
      "المصدر",
      "المفتاح",
    ];
    const rowsWithHeader = [header, ...rows];
    const csvContent = rowsWithHeader
      .map((r) => r.map((field) => `"${String(field ?? "").replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob(["\uFEFF", csvContent], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "general-ledger.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  const inspectedReviewTab = inspectedEntry ? sourceReviewTab(inspectedEntry.source_table) : null;

  return (
    <AppShell title={t("generalLedger")}>
      <div className="space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold">{t("generalLedger")}</h2>
            {matchedAccount && (
              <p className="mt-0.5 text-sm text-primary font-medium">
                الحساب المحدد: <span className="font-mono">{matchedAccount.code}</span> —{" "}
                {matchedAccount.name_ar}
              </p>
            )}
          </div>
          {(search.account || search.from || search.to || search.account_type) && (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                updateFilters({ account: "", from: "", to: "", account_type: "", page: 1 })
              }
            >
              <X className="size-3.5 me-1" /> إزالة جميع الفلاتر
            </Button>
          )}
        </div>

        <div className="space-y-3 rounded-xl border border-border bg-card p-3.5">
          <DateRangePresets
            from={search.from}
            to={search.to}
            onChange={(from, to) => updateFilters({ from, to })}
            onClear={() => updateFilters({ from: "", to: "" })}
          />
          <div className="flex flex-wrap gap-3 items-end">
            <div>
              <Label htmlFor="ledger-from">{t("fromDate")}</Label>
              <Input
                type="date"
                id="ledger-from"
                value={search.from}
                onChange={(event) => updateFilters({ from: event.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="ledger-to">{t("toDate")}</Label>
              <Input
                type="date"
                id="ledger-to"
                value={search.to}
                onChange={(event) => updateFilters({ to: event.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="ledger-account-code">{t("accountCode")}</Label>
              <Input
                id="ledger-account-code"
                value={search.account}
                placeholder={t("accountCode")}
                onChange={(event) => updateFilters({ account: event.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="ledger-account-type">{t("accountType")}</Label>
              <Select
                value={search.account_type || "__all__"}
                onValueChange={(v) => updateFilters({ account_type: v === "__all__" ? "" : v })}
              >
                <SelectTrigger id="ledger-account-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">{t("all")}</SelectItem>
                  {Array.from(accountTypes).map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => downloadCsv()}
                disabled={loading || !!error || entries.length === 0}
              >
                {t("downloadPageCsv")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={search.page <= 1}
                onClick={() => updateFilters({ page: Math.max(1, search.page - 1) })}
              >
                {t("previous")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={search.page * limit >= total}
                onClick={() => updateFilters({ page: search.page + 1 })}
              >
                {t("next")}
              </Button>
            </div>
          </div>
        </div>

        {loading && <TableSkeleton rows={7} cols={7} />}
        {error && (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-destructive">
            <p>
              {t("error")}: {error}
            </p>
            {!invalidRange && accountCodes !== undefined && (
              <Button size="sm" variant="outline" onClick={() => setRetry((value) => value + 1)}>
                إعادة تحميل الحركات
              </Button>
            )}
          </div>
        )}
        {!loading && !error && entries.length === 0 && (
          <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            {t("noMatching")}
          </p>
        )}
        {entries.length > 0 && (
          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("date")}</TableHead>
                  <TableHead>{t("description")}</TableHead>
                  <TableHead>{t("accountCode")}</TableHead>
                  <TableHead className="text-end">{t("debit")}</TableHead>
                  <TableHead className="text-end">{t("credit")}</TableHead>
                  <TableHead>{t("currency")}</TableHead>
                  <TableHead>{t("source")}</TableHead>
                  <TableHead>{t("details")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((entry) => (
                  <TableRow
                    key={entry.id}
                    className="cursor-pointer transition-colors hover:bg-muted/40"
                    onClick={() => setInspectedEntry(entry)}
                  >
                    <TableCell className="tabular-nums">{formatDate(entry.source_date)}</TableCell>
                    <TableCell>{entry.description}</TableCell>
                    <TableCell className="font-mono tabular-nums">{entry.account_code}</TableCell>
                    <TableCell className="text-end tabular-nums">
                      {formatMoney(entry.debit, entry.currency_code)}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      {formatMoney(entry.credit, entry.currency_code)}
                    </TableCell>
                    <TableCell>{entry.currency_code}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {entry.source_table}
                    </TableCell>
                    <TableCell>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="عرض التفاصيل"
                        onClick={(event) => {
                          event.stopPropagation();
                          setInspectedEntry(entry);
                        }}
                      >
                        <Eye className="size-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {entries.length > 0 && (
          <div className="mt-4 rounded-xl border border-border bg-card p-3">
            <div className="flex justify-between">
              <span className="tabular-nums">
                {entries.length} {t("of")} {total} {t("entries")}
              </span>
              <button
                disabled={loading || !!error || exporting}
                onClick={exportAll}
                className="text-primary hover:underline text-sm"
              >
                {exporting ? t("exporting") : t("downloadAllCsv")}
              </button>
            </div>
            <div className="mt-2">
              <div className="flex items-center justify-between">
                <span>{t("pageDebit")}</span>
                <span className="text-end font-bold tabular-nums">
                  {formatMoney(entries.reduce((s, e) => s + (e.debit || 0), 0))}
                </span>
              </div>
              <div className="flex items-center justify-between mt-1">
                <span>{t("pageCredit")}</span>
                <span className="text-end font-bold tabular-nums">
                  {formatMoney(entries.reduce((s, e) => s + (e.credit || 0), 0))}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      <Sheet
        open={Boolean(inspectedEntry)}
        onOpenChange={(open) => !open && setInspectedEntry(null)}
      >
        <SheetContent side="left" className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle>تفاصيل حركة الأستاذ العام</SheetTitle>
            <SheetDescription>
              {inspectedEntry ? formatDate(inspectedEntry.source_date) : ""}
            </SheetDescription>
          </SheetHeader>
          {inspectedEntry && (
            <div className="mt-4 space-y-4 text-sm">
              <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2">
                {inspectedEntry.entry_number && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">رقم القيد</span>
                    <span className="font-mono text-xs font-semibold">
                      {inspectedEntry.entry_number}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">الحساب</span>
                  <span className="font-mono font-bold">
                    {inspectedEntry.account_code}
                    {inspectedEntry.account_name ? ` — ${inspectedEntry.account_name}` : ""}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">الوصف</span>
                  <span className="font-medium text-end">{inspectedEntry.description}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">مدين</span>
                  <span className="font-bold tabular-nums text-success">
                    {formatMoney(inspectedEntry.debit, inspectedEntry.currency_code)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">دائن</span>
                  <span className="font-bold tabular-nums text-destructive">
                    {formatMoney(inspectedEntry.credit, inspectedEntry.currency_code)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">المصدر</span>
                  <span className="font-mono text-xs">{inspectedEntry.source_table}</span>
                </div>
                {inspectedEntry.source_key && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">مرجع المصدر</span>
                    <span className="font-mono text-xs">{inspectedEntry.source_key}</span>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const code = inspectedEntry.account_code;
                    setInspectedEntry(null);
                    updateFilters({ account: code, page: 1 });
                  }}
                >
                  حصر حركات هذا الحساب
                </Button>
                {inspectedReviewTab && inspectedEntry.source_key && (
                  <Button asChild size="sm">
                    <Link
                      to="/documents_review"
                      search={{ tab: inspectedReviewTab, documentId: inspectedEntry.source_key }}
                    >
                      فتح المستند الأصلي
                      <ArrowUpLeft className="size-3.5 ms-1" />
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </AppShell>
  );
}

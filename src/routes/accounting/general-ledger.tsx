import { catalogPages } from "@/lib/catalog-pages";
import { addDaysISO, formatSystemDate } from "@/lib/dates";
import { useTranslation } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Eye } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { toast } from "sonner";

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

export function GeneralLedgerPage() {
  const { t } = useTranslation();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [entries, setEntries] = useState<Tables<"general_ledger">[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const limit = 20;
  const [accounts, setAccounts] = useState<AccountLookup[] | null>(null);
  const [accountsError, setAccountsError] = useState("");
  const accountTypes = new Set(
    (accounts ?? []).map((account) => account.account_type).filter(Boolean),
  );
  const accountCodes = useMemo(() => {
    if (!search.account_type) return null;
    if (!accounts) return undefined;
    return accounts
      .filter((account) => account.account_type === search.account_type)
      .map((account) => account.code);
  }, [accounts, search.account_type]);

  useEffect(() => {
    let active = true;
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
        setAccounts(
          (data ?? []).map((account) => ({
            id: account.id,
            code: account.code,
            name_ar: account.name_ar,
            name_en: account.name_en || "",
            account_type: account.account_type || "",
          })),
        );
      })
      .catch(() => {
        if (!active) return;
        const message = "تعذر تحميل دليل الحسابات كاملًا؛ أعد تحميل الصفحة";
        setAccountsError(message);
        toast.error(message);
      });
    return () => {
      active = false;
    };
  }, []);

  const [exporting, setExporting] = useState(false);
  const [retry, setRetry] = useState(0);
  const invalidRange = Boolean(search.from && search.to && search.from > search.to);
  const ledgerQuery = useCallback(() => {
    let query = supabase
      .from("general_ledger")
      .select("*", { count: "exact" })
      .order("source_date", { ascending: false })
      .order("id");

    if (search.from) query = query.gte("source_date", search.from);
    if (search.to) query = query.lt("source_date", `${addDaysISO(search.to, 1)}T00:00:00Z`);
    if (search.account) query = query.eq("account_code", search.account);
    if (accountCodes) query = query.in("account_code", accountCodes);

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
    const query = ledgerQuery().range(offset, offset + limit - 1);
    void query.then(({ data, count, error: queryError }) => {
      if (!active) return;
      if (queryError) setError(queryError.message);
      setEntries(data ?? []);
      setTotal(count ?? 0);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [search.page, ledgerQuery, accountCodes, accountsError, invalidRange, retry]);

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
      downloadCsv(data);
    } catch {
      toast.error("تعذّر تصدير السجل كاملًا؛ حدّث الصفحة وأعد المحاولة");
    } finally {
      setExporting(false);
    }
  }
  function downloadCsv(records = entries) {
    const rows = records.map((entry) => [
      formatDate(entry.source_date),
      entry.description,
      entry.account_code,
      Number(entry.debit).toLocaleString(),
      Number(entry.credit).toLocaleString(),
      entry.currency_code,
      entry.source_table,
      entry.source_key,
    ]);
    const header = ["التاريخ", "الوصف", "كود الحساب", "مدين", "دائن", "عملة", "المصدر", "المفتاح"];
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

  return (
    <AppShell title={t("generalLedger")}>
      <div className="p-4 space-y-4">
        <h2 className="text-xl font-bold">{t("generalLedger")}</h2>
        <div className="flex flex-wrap gap-4 items-end">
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
        {loading && <p>{t("loading")}</p>}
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
        {!loading && !error && entries.length === 0 && <p>{t("noMatching")}</p>}
        {entries.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("date")}</TableHead>
                <TableHead>{t("description")}</TableHead>
                <TableHead>{t("accountCode")}</TableHead>
                <TableHead className="text-right">{t("debit")}</TableHead>
                <TableHead className="text-right">{t("credit")}</TableHead>
                <TableHead>{t("currency")}</TableHead>
                <TableHead>{t("source")}</TableHead>
                <TableHead>{t("details")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell>{formatDate(entry.source_date)}</TableCell>
                  <TableCell>{entry.description}</TableCell>
                  <TableCell>{entry.account_code}</TableCell>
                  <TableCell className="text-right">
                    {formatMoney(entry.debit, entry.currency_code)}
                  </TableCell>
                  <TableCell className="text-right">
                    {formatMoney(entry.credit, entry.currency_code)}
                  </TableCell>
                  <TableCell>{entry.currency_code}</TableCell>
                  <TableCell>{entry.source_table}</TableCell>
                  <TableCell>
                    <Button size="icon" variant="ghost" aria-label="عرض التفاصيل">
                      <Eye className="size-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {entries.length > 0 && (
          <div className="mt-4 p-3 border rounded">
            <div className="flex justify-between">
              <span>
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
                <span className="text-right font-bold">
                  {formatMoney(entries.reduce((s, e) => s + (e.debit || 0), 0))}
                </span>
              </div>
              <div className="flex items-center justify-between mt-1">
                <span>{t("pageCredit")}</span>
                <span className="text-right font-bold">
                  {formatMoney(entries.reduce((s, e) => s + (e.credit || 0), 0))}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

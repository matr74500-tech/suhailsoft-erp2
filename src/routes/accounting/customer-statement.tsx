import { useCallback, useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { DateRangePresets } from "@/components/DateRangePresets";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { searchRecordId } from "@/lib/dashboard-search";
import { toDateOnly, useSystemTimezone } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { catalogPages } from "@/lib/catalog-pages";
import { errorMessage } from "@/lib/utils";
import { invoiceReceivable, receivableVoucher } from "@/lib/receivable-report";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/use-auth";
import { useTranslation } from "@/lib/i18n";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  readOfflineSnapshot,
  useOnlineReload,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";

export const Route = createFileRoute("/accounting/customer-statement")({
  validateSearch: (search: Record<string, unknown>): { customerId?: string | undefined } => ({
    customerId: searchRecordId(search["customerId"]),
  }),
  head: () => ({
    meta: [
      { title: "كشف حساب العميل | نظام المخزون الذكي" },
      { name: "description", content: "كشف حساب العميل وإدارة بياناتها في نظام المخزون الذكي." },
      { property: "og:title", content: "كشف حساب العميل | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "كشف حساب العميل وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CustomerStatementPage,
});

type StatementItem = {
  id: string;
  date: string;
  ref: string;
  label: string;
  debit: number;
  credit: number;
};

function CustomerStatementPage() {
  const { session } = useAuth();
  const { customerId } = Route.useSearch();
  return (
    <CustomerStatementScreen
      key={`${session?.user.id ?? "anonymous"}:${customerId ?? ""}`}
      initialCustomerId={customerId}
    />
  );
}

function CustomerStatementScreen({
  initialCustomerId,
}: {
  initialCustomerId?: string | undefined;
}) {
  const { t } = useTranslation();
  const tz = useSystemTimezone();
  const { canPage, canAction, session } = useAuth();
  const userId = session?.user.id ?? null;
  const canReadStatement =
    canPage("customers") && (canPage("sales") || (canPage("reports") && canAction("reports.view")));
  const [customerId, setCustomerId] = useState(initialCustomerId ?? "");
  const [customers, setCustomers] = useState<{ id: string; name: string }[]>([]);
  const [rows, setRows] = useState<StatementItem[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const [error, setError] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const invalidRange = Boolean(fromDate && toDate && fromDate > toDate);
  const request = useRef(0);
  const autoLoadedRef = useRef(false);

  const loadCustomers = useCallback(async () => {
    if (!canReadStatement) return;
    const cacheKey = "accounting-statement-customers";
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<{ id: string; name: string }[]>(userId, cacheKey);
      if (!cached) return false;
      setCustomers(cached);
      setLookupError("");
      return true;
    };
    if (isBrowserOffline()) {
      const found = await loadCached();
      if (!found) setLookupError("لا يوجد اتصال بالإنترنت ولا توجد قائمة عملاء محفوظة.");
      return;
    }
    try {
      const { data } = await catalogPages(
        (from, to) =>
          supabase
            .from("customers")
            .select("id,name", { count: "exact" })
            .order("name")
            .order("id")
            .range(from, to),
        (row) => row.id,
      );
      setCustomers(data);
      setLookupError("");
      void writeOfflineSnapshot(userId, cacheKey, data);
    } catch (cause) {
      if (isOfflineNetworkError(cause) && (await loadCached())) return;
      setLookupError("تعذر تحميل قائمة العملاء. يمكنك إدخال معرّف العميل.");
    }
  }, [canReadStatement, userId]);

  useEffect(() => {
    const requestCounter = request;
    void loadCustomers();
    return () => {
      requestCounter.current++;
    };
  }, [loadCustomers]);

  function selectCustomer(id: string) {
    request.current++;
    setCustomerId(id);
    setRows(null);
    setLoading(false);
    setError("");
  }

  const load = useCallback(
    async (overrideId?: string) => {
      const id = (overrideId ?? customerId).trim();
      if (!id || !canReadStatement) return;
      if (
        !customers.some((customer) => customer.id === id) &&
        !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)
      ) {
        setError("اختر عميلًا من القائمة أو أدخل معرّفًا صالحًا");
        return;
      }
      const current = ++request.current;
      const cacheKey = `accounting-customer-statement:${id}`;
      const loadCached = async () => {
        const cached = await readOfflineSnapshot<StatementItem[]>(userId, cacheKey);
        if (current !== request.current || !cached) return false;
        setRows(cached);
        setLoading(false);
        return true;
      };
      setRows(null);
      setLoading(true);
      setError("");
      if (isBrowserOffline()) {
        const found = await loadCached();
        if (current === request.current && !found) {
          setError("لا يوجد اتصال بالإنترنت ولا توجد نسخة محفوظة لكشف هذا العميل.");
          setLoading(false);
        }
        return;
      }
      const dateFor = (date: string | null, posted: string | null, created: string) =>
        date || toDateOnly(posted ?? created, tz);
      try {
        const [{ data: invoices }, { data: vouchers }, { data: returns }, { data: legacy }] =
          await Promise.all([
            catalogPages(
              (from, to) =>
                supabase
                  .from("sales_invoices")
                  .select(
                    "id,number,display_number,document_date,created_at,posted_at,total_yer,paid_amount,exchange_rate_to_yer",
                    { count: "exact" },
                  )
                  .eq("customer_id", id)
                  .eq("status", "posted")
                  .order("id")
                  .range(from, to),
              (row) => row.id,
            ),
            catalogPages(
              (from, to) =>
                supabase
                  .from("vouchers")
                  .select(
                    "id,number,display_number,document_date,created_at,posted_at,kind,amount,exchange_rate_to_yer",
                    { count: "exact" },
                  )
                  .eq("customer_id", id)
                  .eq("status", "posted")
                  .order("id")
                  .range(from, to),
              (row) => row.id,
            ),
            catalogPages(
              (from, to) =>
                supabase
                  .from("sales_returns")
                  .select("id,number,display_number,document_date,created_at,posted_at,total_yer", {
                    count: "exact",
                  })
                  .eq("customer_id", id)
                  .eq("status", "posted")
                  .eq("refund_kind", "credit")
                  .order("id")
                  .range(from, to),
              (row) => row.id,
            ),
            catalogPages(
              (from, to) =>
                supabase
                  .from("customer_legacy_entries")
                  .select("id,entry_date,legacy_id,description,debit_yer,credit_yer", {
                    count: "exact",
                  })
                  .eq("customer_id", id)
                  .order("id")
                  .range(from, to),
              (row) => row.id,
            ),
          ]);
        if (current !== request.current) return;
        const movements: StatementItem[] = [
          ...invoices.map((row) => ({
            id: row.id,
            date: dateFor(row.document_date, row.posted_at, row.created_at),
            ref: row.display_number ?? `INV-${row.number}`,
            label: "فاتورة بيع · المتبقي بعد الدفعة",
            debit: invoiceReceivable(row),
            credit: 0,
          })),
          ...vouchers.flatMap((row) => {
            const amounts = receivableVoucher(row);
            return amounts
              ? [
                  {
                    id: row.id,
                    date: dateFor(row.document_date, row.posted_at, row.created_at),
                    ref: row.display_number ?? `VCH-${row.number}`,
                    label: row.kind === "receipt" ? "سند قبض" : "سند صرف",
                    ...amounts,
                  },
                ]
              : [];
          }),
          ...returns.map((row) => ({
            id: row.id,
            date: dateFor(row.document_date, row.posted_at, row.created_at),
            ref: row.display_number ?? `RET-${row.number}`,
            label: "مرتجع على الحساب",
            debit: 0,
            credit: Number(row.total_yer),
          })),
          ...legacy.map((row) => ({
            id: row.id,
            date: row.entry_date,
            ref: row.legacy_id ? `OLD-${row.legacy_id}` : "—",
            label: row.description || "حركة سابقة",
            debit: Number(row.debit_yer),
            credit: Number(row.credit_yer),
          })),
        ];
        const sorted = movements.sort(
          (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
        );
        setRows(sorted);
        void writeOfflineSnapshot(userId, cacheKey, sorted);
      } catch (cause) {
        if (current !== request.current) return;
        if (isOfflineNetworkError(cause) && (await loadCached())) return;
        setError(errorMessage(cause));
      } finally {
        if (current === request.current) setLoading(false);
      }
    },
    [canReadStatement, customerId, customers, tz, userId],
  );

  useOnlineReload(() => {
    void loadCustomers();
    if (customerId.trim()) void load(customerId);
  });

  useEffect(() => {
    if (!initialCustomerId || !canReadStatement || autoLoadedRef.current) return;
    autoLoadedRef.current = true;
    void load(initialCustomerId);
  }, [initialCustomerId, canReadStatement, load]);

  const all = rows ?? [];
  const opening = fromDate
    ? all.filter((row) => row.date < fromDate).reduce((sum, row) => sum + row.debit - row.credit, 0)
    : 0;
  const visible = all.filter(
    (row) => (!fromDate || row.date >= fromDate) && (!toDate || row.date <= toDate),
  );
  let balance = opening;
  const period = visible.map((row) => ({ ...row, balance: (balance += row.debit - row.credit) }));
  const selected = customers.find((customer) => customer.id === customerId);

  return (
    <AppShell title={t("customerStatement")}>
      {!canReadStatement ? (
        <p role="alert" className="rounded-lg border bg-card p-4">
          يتطلب كشف الحساب الكامل صلاحية العملاء وصلاحية قراءة المبيعات أو التقارير.
        </p>
      ) : (
        <div className="space-y-4 rounded-xl border bg-card p-4">
          <form
            className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto]"
            onSubmit={(event) => {
              event.preventDefault();
              void load();
            }}
          >
            <div className="space-y-1">
              <Label htmlFor="statement-customer">العميل</Label>
              <select
                id="statement-customer"
                className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                value={selected?.id ?? ""}
                onChange={(event) => selectCustomer(event.target.value)}
              >
                <option value="">اختر عميلًا</option>
                {customers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="statement-from">من تاريخ</Label>
              <Input
                id="statement-from"
                type="date"
                value={fromDate}
                onChange={(event) => setFromDate(event.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="statement-to">إلى تاريخ</Label>
              <Input
                id="statement-to"
                type="date"
                value={toDate}
                onChange={(event) => setToDate(event.target.value)}
              />
            </div>
            <Button disabled={loading || !customerId.trim() || invalidRange}>
              {loading ? "جارٍ التحميل…" : t("view")}
            </Button>
            <div className="sm:col-span-2">
              <Label htmlFor="statement-id">إدخال معرّف العميل يدويًا</Label>
              {lookupError && <p className="text-sm text-muted-foreground">{lookupError}</p>}

              <Input
                id="statement-id"
                className="mt-2"
                dir="ltr"
                value={customerId}
                onChange={(event) => selectCustomer(event.target.value)}
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <DateRangePresets
                from={fromDate}
                to={toDate}
                onChange={(nextFrom, nextTo) => {
                  setFromDate(nextFrom);
                  setToDate(nextTo);
                }}
                onClear={() => {
                  setFromDate("");
                  setToDate("");
                }}
              />
            </div>
          </form>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              تعذر عرض الكشف: {error}
            </p>
          )}
          {invalidRange && (
            <p role="alert" className="text-sm text-destructive">
              يجب ألا يكون تاريخ البداية بعد تاريخ النهاية.
            </p>
          )}
          {rows && !invalidRange && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <p className="rounded-lg bg-muted p-3">
                  رصيد بداية الفترة: <strong>{formatMoney(opening)}</strong>
                </p>
                <p className="rounded-lg bg-muted p-3">
                  رصيد نهاية الفترة: <strong>{formatMoney(balance)}</strong>
                </p>
              </div>
              <div className="max-w-full overflow-x-auto rounded-lg border">
                <table className="w-full min-w-[640px] text-sm [&_th]:text-start [&_th]:p-3 [&_td]:p-3">
                  <thead className="bg-muted">
                    <tr>
                      <th scope="col">{t("date")}</th>
                      <th scope="col">{t("ref")}</th>
                      <th scope="col">الحركة</th>
                      <th scope="col">{t("debit")}</th>
                      <th scope="col">{t("credit")}</th>
                      <th scope="col">{t("balance")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {period.map((row) => (
                      <tr key={row.id} className="border-t">
                        <td>{row.date}</td>
                        <td>{row.ref}</td>
                        <td>{row.label}</td>
                        <td>{formatMoney(row.debit)}</td>
                        <td>{formatMoney(row.credit)}</td>
                        <td>{formatMoney(row.balance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!period.length && (
                  <p className="p-6 text-center text-muted-foreground">
                    لا توجد حركات مرحلة في الفترة المختارة.
                  </p>
                )}
              </div>
            </>
          )}
          {!rows && !error && !loading && (
            <p className="text-sm text-muted-foreground">
              اختر العميل ثم اعرض حركاته المرحلة بالريال اليمني.
            </p>
          )}
        </div>
      )}
    </AppShell>
  );
}

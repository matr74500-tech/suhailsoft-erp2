import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Plus, Printer } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { ServiceOrderForm } from "@/components/services/ServiceOrderForm";
import { useServiceTypes } from "@/hooks/use-service-types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/use-auth";
import { formatMoney, formatNumber } from "@/lib/money";
import { standardizeSearchDigits } from "@/lib/dashboard-search";
import type { DocumentBranding } from "@/lib/document-branding";
import {
  buildStyledSalesDocumentHtml,
  buildStyledThermalReceiptHtml,
  executeDirectPrint,
  useScreenDirectPrint,
  type ScreenPrintConfig,
} from "@/lib/direct-print";
import { DirectPrintBar } from "@/components/sales/DirectPrintBar";
import {
  SERVICE_MATERIAL_POLICY,
  SERVICE_PAYMENTS,
  SERVICE_STATUS,
  serviceLabel,
  type ServiceOrder,
  type ServiceMaterial,
  type ServiceType,
} from "@/lib/service-orders";
import { supabase } from "@/integrations/supabase/client";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  offlineActionMessage,
  readOfflineSnapshot,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";

export const Route = createFileRoute("/sales/services")({
  head: () => ({
    meta: [
      { title: "الأعمال والخدمات | نظام المخزون الذكي" },
      {
        name: "description",
        content: "تسجيل الأعمال والخدمات وموادها وتكاليفها وصافي دخلها التشغيلي.",
      },
    ],
  }),
  component: ServiceOrdersPage,
});

type Listing = {
  rows: ServiceOrder[];
  count: number;
  revenue_yer: number;
  cost_yer: number;
  net_yer: number;
};
const empty: Listing = { rows: [], count: 0, revenue_yer: 0, cost_yer: 0, net_yer: 0 };

function normalizeListing(raw: unknown): Listing {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return empty;
  const candidate = raw as Partial<Listing>;
  const rows = Array.isArray(candidate.rows) ? candidate.rows : [];
  const toFinite = (value: unknown) => {
    const num = Number(value);
    return Number.isFinite(num) ? num : 0;
  };
  return {
    rows,
    count: toFinite(candidate.count),
    revenue_yer: toFinite(candidate.revenue_yer),
    cost_yer: toFinite(candidate.cost_yer),
    net_yer: toFinite(candidate.net_yer),
  };
}
const filterDefaults = {
  query: "",
  date_from: "",
  date_to: "",
  service_type_id: "",
  received_by: "",
  status: "",
  payment_method: "",
};
const selectStyle = "h-10 w-full rounded-md border bg-background px-2 text-sm";

function printText(
  title: string,
  lines: string[],
  config: ScreenPrintConfig,
  branding?: DocumentBranding,
) {
  const activeBranding: DocumentBranding = branding ?? {
    businessName: "الأعمال والخدمات",
    businessActivity: null,
    address: null,
    phone: null,
    logoUrl: null,
    marketingSlogan: null,
  };
  const isThermal = config.paperFormat === "thermal_80" || config.paperFormat === "thermal_58";
  const html = isThermal
    ? buildStyledThermalReceiptHtml(
        {
          title,
          number: title.match(/#(\S+)/)?.[1] ?? "SVC",
          customer: "عميل خدمات",
          branding: activeBranding,
          items: lines.map((line) => ({
            name: line,
            quantity: 1,
            total: 0,
          })),
          totals: [],
          notes: lines.join("\n"),
        },
        config,
      )
    : buildStyledSalesDocumentHtml(
        {
          title,
          number: title.match(/#(\S+)/)?.[1] ?? "SVC",
          accent: "teal",
          branding: activeBranding,
          metaItems: [{ label: "نوع المستند", value: "الأعمال والخدمات" }],
          columns: [
            { label: "#", align: "center" },
            { label: "البيان", align: "right" },
          ],
          rows: lines.map((line, index) => [index + 1, line]),
          totals: [],
        },
        config,
      );

  void executeDirectPrint({
    config,
    html,
    escPos: {
      shopName: activeBranding.businessName,
      title,
      number: title.match(/#(\S+)/)?.[1] ?? "SVC",
      customer: "Service",
      lines: lines.slice(0, 12).map((line) => ({ name: line.slice(0, 28), qty: 1, total: 0 })),
      totalLabel: "Lines",
      totalValue: String(lines.length),
      footer: config.footerNote || activeBranding.marketingSlogan || "Thank you",
    },
    onPopupBlocked: () => toast.error("اسمح بفتح نافذة الطباعة أو فعّل الطباعة المباشرة"),
  });
}

function TypeEditor({ type, onSaved }: { type: ServiceType | null; onSaved: () => void }) {
  const [name, setName] = useState(type?.name ?? "");
  const [category, setCategory] = useState(type?.category ?? "");
  const [price, setPrice] = useState(String(type?.default_price ?? 0));
  const [policy, setPolicy] = useState(type?.material_policy ?? "optional");
  const [active, setActive] = useState(type?.active ?? true);
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("save_service_type", {
        _id: type?.id ?? null,
        _name: name.trim(),
        _category: category.trim() || null,
        _default_price: Number(price),
        _material_policy: policy,
        _active: active,
      });
      if (error) throw new Error(error.message);
      toast.success("حُفظ نوع العمل");
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر حفظ نوع العمل");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-3" onSubmit={(event) => void save(event)}>
      <Label className="grid gap-1">
        الاسم
        <Input required value={name} onChange={(event) => setName(event.target.value)} />
      </Label>
      <Label className="grid gap-1">
        التصنيف (اختياري)
        <Input value={category} onChange={(event) => setCategory(event.target.value)} />
      </Label>
      <Label className="grid gap-1">
        السعر الافتراضي (ر.ي)
        <Input
          required
          type="number"
          min="0"
          step="0.0001"
          value={price}
          onChange={(event) => setPrice(event.target.value)}
        />
      </Label>
      <Label className="grid gap-1">
        سياسة المواد
        <select
          value={policy}
          className={selectStyle}
          onChange={(event) => setPolicy(event.target.value)}
        >
          {Object.entries(SERVICE_MATERIAL_POLICY).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </Label>
      <Label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={active}
          onChange={(event) => setActive(event.target.checked)}
        />
        نشط
      </Label>
      <Button type="submit" disabled={busy}>
        حفظ النوع
      </Button>
    </form>
  );
}

function ServiceOrdersPage() {
  const { canPage, canAction, session } = useAuth();
  const allowed = Boolean(session?.user.id && canPage("sales"));
  return (
    <AppShell title="الأعمال والخدمات">
      {allowed && (
        <ServiceLedger
          key={session?.user.id}
          canDraft={canAction("sales.draft")}
          canPost={canAction("sales.post")}
          canManage={canAction("settings.manage")}
        />
      )}
    </AppShell>
  );
}

function ServiceLedger({
  canDraft,
  canPost,
  canManage,
}: {
  canDraft: boolean;
  canPost: boolean;
  canManage: boolean;
}) {
  const { types, reload, error: typeError } = useServiceTypes();
  const [filters, setFilters] = useState(filterDefaults);
  const [page, setPage] = useState(0);
  const [data, setData] = useState<Listing>(empty);
  const [issue, setIssue] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [editor, setEditor] = useState<{
    order?: ServiceOrder;
    materials?: ServiceMaterial[];
  } | null>(null);
  const [typeEditor, setTypeEditor] = useState<{ type: ServiceType | null } | null>(null);
  const [cancel, setCancel] = useState<{ row: ServiceOrder; op: string } | null>(null);
  const [mutating, setMutating] = useState(false);

  const { session } = useAuth();
  const userId = session?.user.id;
  const directPrint = useScreenDirectPrint("services", userId);
  const cacheKey = `service-orders:${page}`;

  useEffect(() => {
    const abort = new AbortController();
    const isDefaultFilter = Object.values(filters).every((v) => !v);
    setLoading(true);
    const load = async () => {
      let cached: Listing | null = null;
      if (isDefaultFilter) {
        cached = await readOfflineSnapshot<Listing>(userId, cacheKey);
        if (!abort.signal.aborted && cached) {
          setData(normalizeListing(cached));
          setIssue("");
          setLoading(false);
        }
      }
      if (isBrowserOffline()) {
        if (!abort.signal.aborted) {
          setIssue(
            cached || !isDefaultFilter ? "" : offlineActionMessage("تحميل الأعمال والخدمات"),
          );
          setLoading(false);
        }
        return;
      }
      try {
        const { data: result, error } = await supabase
          .rpc("list_service_orders", {
            _filters: {
              ...filters,
              query: standardizeSearchDigits(filters.query.trim()),
              received_by: filters.received_by.trim(),
            },
            _page: page,
          })
          .abortSignal(abort.signal);
        if (abort.signal.aborted) return;
        if (error) {
          if (isOfflineNetworkError(error) && cached) {
            setIssue("");
          } else {
            setIssue(error.message);
            if (!cached) setData(empty);
          }
        } else {
          const next = normalizeListing(result);
          setIssue("");
          setData(next);
          if (isDefaultFilter) void writeOfflineSnapshot(userId, cacheKey, next);
        }
      } catch (err) {
        if (!abort.signal.aborted) {
          if (isOfflineNetworkError(err) && cached) setIssue("");
          else
            setIssue(
              err instanceof Error ? err.message : offlineActionMessage("تحميل الأعمال والخدمات"),
            );
        }
      } finally {
        if (!abort.signal.aborted) setLoading(false);
      }
    };
    const timer = setTimeout(() => void load(), 200);
    const onOnline = () => void load();
    window.addEventListener("online", onOnline);
    return () => {
      clearTimeout(timer);
      abort.abort();
      window.removeEventListener("online", onOnline);
    };
  }, [filters, page, refresh, userId, cacheKey]);

  function updateFilter(key: keyof typeof filterDefaults, value: string) {
    setPage(0);
    setFilters((current) => ({ ...current, [key]: value }));
  }
  function saved() {
    setEditor(null);
    setRefresh((value) => value + 1);
    void reload();
  }
  async function edit(row: ServiceOrder) {
    if (mutating) return;
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("تعديل مواد العمل"));
      return;
    }
    setMutating(true);
    try {
      const { data: materials, error } = await supabase
        .from("service_order_materials")
        .select("*")
        .eq("order_id", row.id)
        .order("id");
      if (error) throw new Error(error.message);
      setEditor({ order: row, materials: materials ?? [] });
    } catch (error) {
      toast.error(
        isOfflineNetworkError(error)
          ? offlineActionMessage("تحميل مواد العمل")
          : error instanceof Error
            ? error.message
            : "تعذر تحميل المواد",
      );
    } finally {
      setMutating(false);
    }
  }
  async function cancelOrder() {
    if (!cancel || mutating) return;
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("إلغاء العمل"));
      return;
    }
    setMutating(true);
    try {
      const { error } = await supabase.rpc("save_service_order", {
        _id: cancel.row.id,
        _operation_id: cancel.op,
        _expected_revision: cancel.row.revision,
        _order: { status: "cancelled" },
        _materials: [],
      });
      if (error) throw new Error(error.message);
      toast.success("ألغيت العملية وعُكست آثارها إن سبق اعتمادها");
      setCancel(null);
      setRefresh((value) => value + 1);
    } catch (error) {
      toast.error(
        isOfflineNetworkError(error)
          ? offlineActionMessage("إلغاء العمل")
          : error instanceof Error
            ? error.message
            : "تعذر الإلغاء؛ أعد المحاولة",
      );
    } finally {
      setMutating(false);
    }
  }

  return (
    <main dir="rtl" className="w-full space-y-5 p-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">الأعمال والخدمات</h1>
          <p className="text-sm text-muted-foreground">
            سجل أي عمل أو مهمة وتابع الإيراد والتكاليف وصافي الدخل.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canDraft && (
            <Button onClick={() => setEditor({})}>
              <Plus />
              تسجيل عمل أو خدمة
            </Button>
          )}
          <Button
            variant="outline"
            disabled={loading}
            onClick={() =>
              printText(
                "كشف الأعمال والخدمات · الصفحة " + (page + 1),
                [
                  `إجماليات النتائج المعتمدة: الإيراد ${formatMoney(data.revenue_yer)}، التكاليف ${formatMoney(data.cost_yer)}، الصافي ${formatMoney(data.net_yer)}`,
                  ...data.rows.map(
                    (r) =>
                      `#${r.number} · ${r.service_date} · ${r.service_name} · ${r.received_by} · ${serviceLabel(SERVICE_STATUS, r.status)} · ${formatMoney(r.net_profit, r.currency_code)}`,
                  ),
                ],
                directPrint.config,
              )
            }
          >
            <Printer />
            طباعة الكشف
          </Button>
          <DirectPrintBar screen="services" userId={userId} />
        </div>
      </header>
      <section
        aria-label="فلاتر سجل الأعمال"
        className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <Label className="grid gap-1">
          بحث في السجل
          <Input
            placeholder="الاسم أو رقم العملية أو الملاحظات"
            value={filters.query}
            onChange={(e) => updateFilter("query", e.target.value)}
          />
        </Label>
        <Label className="grid gap-1">
          المستلم أو المنفذ
          <Input
            value={filters.received_by}
            onChange={(e) => updateFilter("received_by", e.target.value)}
          />
        </Label>
        <Label className="grid gap-1">
          من تاريخ
          <Input
            type="date"
            value={filters.date_from}
            onChange={(e) => updateFilter("date_from", e.target.value)}
          />
        </Label>
        <Label className="grid gap-1">
          إلى تاريخ
          <Input
            type="date"
            value={filters.date_to}
            onChange={(e) => updateFilter("date_to", e.target.value)}
          />
        </Label>
        <Label className="grid gap-1">
          نوع العمل
          <select
            className={selectStyle}
            value={filters.service_type_id}
            onChange={(e) => updateFilter("service_type_id", e.target.value)}
          >
            <option value="">كل الأنواع</option>
            {types.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </select>
        </Label>
        <Label className="grid gap-1">
          الحالة
          <select
            className={selectStyle}
            value={filters.status}
            onChange={(e) => updateFilter("status", e.target.value)}
          >
            <option value="">كل الحالات</option>
            {Object.entries(SERVICE_STATUS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </Label>
        <Label className="grid gap-1">
          طريقة الدفع
          <select
            className={selectStyle}
            value={filters.payment_method}
            onChange={(e) => updateFilter("payment_method", e.target.value)}
          >
            <option value="">كل الطرق</option>
            {Object.entries(SERVICE_PAYMENTS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </Label>
        <Button
          variant="outline"
          className="self-end"
          onClick={() => {
            setFilters(filterDefaults);
            setPage(0);
          }}
        >
          مسح الفلاتر
        </Button>
      </section>
      <section
        aria-label="إجماليات الأعمال المعتمدة بالريال اليمني"
        className="grid gap-3 sm:grid-cols-3"
      >
        {(
          [
            ["الإيراد المعتمد", data.revenue_yer],
            ["التكاليف المباشرة", data.cost_yer],
            ["صافي الربح أو الخسارة", data.net_yer],
          ] as const
        ).map(([label, amount]) => (
          <div key={label} className="rounded-lg border bg-card p-3">
            <p className="text-sm text-muted-foreground">{label}</p>
            <strong>{formatMoney(amount)}</strong>
          </div>
        ))}
      </section>
      <section aria-label="سجل الأعمال" aria-busy={loading} className="space-y-3">
        {issue && (
          <p role="alert" className="rounded-lg border p-3 text-destructive">
            تعذر تحميل السجل: {issue}
          </p>
        )}
        {loading ? (
          <p role="status">جارٍ تحميل الأعمال…</p>
        ) : (
          !issue &&
          !data.rows.length && (
            <p className="rounded-lg border p-4 text-muted-foreground">لا توجد أعمال مطابقة.</p>
          )
        )}
        {!loading &&
          data.rows.map((row) => (
            <article
              key={row.id}
              className="grid gap-2 rounded-lg border bg-card p-3 sm:grid-cols-[1fr_auto]"
            >
              <div>
                <h2 className="font-bold">
                  #{row.number} · {row.service_name}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {row.service_date} · {row.received_by} ·{" "}
                  {serviceLabel(SERVICE_STATUS, row.status)} ·{" "}
                  {serviceLabel(SERVICE_PAYMENTS, row.payment_method)}
                </p>
                {Array.isArray(row.performers) && row.performers.length > 0 && (
                  <p className="text-sm">المنفذون: {row.performers.join("، ")}</p>
                )}
                <p className="text-sm">
                  الإيراد: {formatNumber(row.revenue)} · الصافي: {formatNumber(row.net_profit)}{" "}
                  {row.currency_code}
                </p>
              </div>
              <div className="flex flex-wrap items-start gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    printText(
                      `إيصال عمل #${row.number}`,
                      [
                        row.service_name,
                        row.service_date,
                        `المستلم: ${row.received_by}`,
                        `الكمية: ${row.quantity}`,
                        `المبلغ: ${formatMoney(row.revenue, row.currency_code)}`,
                        `الدفع: ${serviceLabel(SERVICE_PAYMENTS, row.payment_method)} · الحالة: ${serviceLabel(SERVICE_STATUS, row.status)}`,
                      ],
                      directPrint.config,
                    )
                  }
                >
                  طباعة إيصال
                </Button>
                {canDraft &&
                  row.status !== "cancelled" &&
                  (row.status === "pending" || canPost) && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={mutating}
                      onClick={() => void edit(row)}
                    >
                      تعديل
                    </Button>
                  )}
                {canDraft && canPost && row.status !== "cancelled" && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setCancel({ row, op: crypto.randomUUID() })}
                  >
                    إلغاء
                  </Button>
                )}
              </div>
            </article>
          ))}
        <div className="flex items-center justify-between">
          <Button variant="outline" disabled={loading || !page} onClick={() => setPage(page - 1)}>
            السابق
          </Button>
          <span>
            {data.count} عملية · صفحة {page + 1}
          </span>
          <Button
            variant="outline"
            disabled={loading || (page + 1) * 30 >= data.count}
            onClick={() => setPage(page + 1)}
          >
            التالي
          </Button>
        </div>
      </section>
      <details className="rounded-lg border bg-card p-4">
        <summary className="cursor-pointer font-semibold">إدارة أنواع الأعمال والخدمات</summary>
        {typeError && <p className="text-sm text-destructive">تعذر تحميل أنواع الأعمال.</p>}
        {canDraft && (
          <Button className="my-2" variant="outline" onClick={() => setTypeEditor({ type: null })}>
            نوع جديد
          </Button>
        )}
        {types.map((type) => (
          <div
            key={type.id}
            className="flex flex-wrap items-center justify-between gap-2 border-t py-2"
          >
            <span>
              {type.name}
              {type.category ? ` · ${type.category}` : ""} · {formatNumber(type.default_price)} ·{" "}
              {serviceLabel(SERVICE_MATERIAL_POLICY, type.material_policy)} ·{" "}
              {type.active ? "نشط" : "معطّل"}
            </span>
            {canDraft && canManage && (
              <Button size="sm" variant="outline" onClick={() => setTypeEditor({ type })}>
                تعديل النوع
              </Button>
            )}
          </div>
        ))}
      </details>
      <Dialog
        open={editor !== null}
        onOpenChange={(open) => {
          if (!open) setEditor(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editor?.order ? "تعديل العمل" : "تسجيل عمل أو خدمة"}</DialogTitle>
            <DialogDescription>راجع المبلغ والمواد قبل الاعتماد.</DialogDescription>
          </DialogHeader>
          {editor && (
            <ServiceOrderForm
              {...(editor.order ? { order: editor.order } : {})}
              initialMaterials={editor.materials ?? []}
              onSaved={saved}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={typeEditor !== null}
        onOpenChange={(open) => {
          if (!open) setTypeEditor(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>نوع العمل أو الخدمة</DialogTitle>
            <DialogDescription>اضبط التصنيف والسعر وسياسة المواد.</DialogDescription>
          </DialogHeader>
          {typeEditor && (
            <TypeEditor
              type={typeEditor.type}
              onSaved={() => {
                setTypeEditor(null);
                void reload();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={cancel !== null}
        onOpenChange={(open) => {
          if (!open && !mutating) setCancel(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>إلغاء العمل #{cancel?.row.number}</DialogTitle>
            <DialogDescription>
              إذا سبق اعتماد العملية، تُعاد موادها المخزنية ويُسجّل قيد عكسي وحركة رد نقدي عند اللزوم.
            </DialogDescription>
          </DialogHeader>
          <Button variant="destructive" disabled={mutating} onClick={() => void cancelOrder()}>
            تأكيد الإلغاء
          </Button>
        </DialogContent>
      </Dialog>
    </main>
  );
}

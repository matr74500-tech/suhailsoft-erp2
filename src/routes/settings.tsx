import { useConfirmDialog } from "@/components/ConfirmDialog";
import { SettingsNav } from "@/components/SettingsNav";
import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Outlet, useLocation } from "@tanstack/react-router";
import { Pencil, Plus, Trash2, Check, X } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { useInventory } from "@/hooks/use-inventory";
import { useAuth } from "@/lib/use-auth";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { enqueueRpc, isTransientNetworkError } from "@/lib/offline/rpc-queue";
import { patchCachedInventoryRow } from "@/lib/offline/inventory-cache";
import { getCurrentBranchId } from "@/lib/branches";
import { OptionalFeaturesPanel } from "@/components/settings/OptionalFeaturesPanel";
import { CatalogSettingsPanel } from "@/components/settings/CatalogSettingsPanel";
import { AdvancedOpsSettingsPanel } from "@/components/settings/AdvancedOpsSettingsPanel";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "الإعدادات | نظام المخزون الذكي" },
      {
        name: "description",
        content: "إعداد الفئات والمستودعات والوحدات والحقول الإضافية وبيانات المحل.",
      },
      { property: "og:title", content: "الإعدادات | نظام المخزون الذكي" },
      { property: "og:description", content: "تخصيص الفئات والمستودعات والوحدات." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SettingsPage,
});

type Col = { key: string; label: string; type?: "text" | "number" | "kind" | "list"; dir?: "ltr" };
type Table = "categories" | "warehouses" | "units" | "custom_fields";

const KINDS: Record<string, string> = { text: "نص", number: "رقم", select: "قائمة اختيار" };

function SettingsPage() {
  const pathname = useLocation({ select: (location) => location.pathname });
  return pathname.replace(/\/$/, "") === "/settings" ? <GeneralSettings /> : <Outlet />;
}

function GeneralSettings() {
  const inv = useInventory();
  const { can, canAction, canPage, session } = useAuth();
  const canManageSettings = Boolean(
    can("admin") || (canAction("settings.manage") && canPage("settings")),
  );
  return (
    <AppShell title="الإعدادات" roles={["storekeeper"]}>
      <SettingsNav current="/settings" />
      {inv.cacheError ? (
        <div className="mb-4 rounded-xl border border-destructive bg-destructive/5 p-4 text-sm text-destructive shadow-card">
          تعذر تحميل بيانات المخزون من الكاش المحلي. سيتم استعادة البيانات من الخادم عند توفر
          الاتصال.
        </div>
      ) : (
        <div className="mb-4 rounded-xl bg-card p-4 text-sm text-muted-foreground shadow-card">
          {inv.loading
            ? "جارٍ تحميل بيانات المخزون من الكاش أو الخادم."
            : "تمت مزامنة أو استرجاع بيانات المخزون عبر مسار الكاش والمزامنة الحالي."}
        </div>
      )}
      <fieldset disabled={!canManageSettings}>
        <Tabs defaultValue="categories" dir="rtl">
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="categories">الفئات</TabsTrigger>
            <TabsTrigger value="warehouses">المستودعات</TabsTrigger>
            <TabsTrigger value="units">الوحدات</TabsTrigger>
            <TabsTrigger value="fields">حقول إضافية</TabsTrigger>
            <TabsTrigger value="mins">حد أدنى لكل مستودع</TabsTrigger>
            <TabsTrigger value="autoreorder">التوريد التلقائي</TabsTrigger>
            <TabsTrigger value="catalog">الكتالوج وعروض الأسعار</TabsTrigger>
            <TabsTrigger value="optional">الميزات الاختيارية</TabsTrigger>
            <TabsTrigger value="advancedops">العمليات والميزات المتقدمة</TabsTrigger>
            {can("admin") && <TabsTrigger value="shop">بيانات المحل</TabsTrigger>}
            {can("admin") && <TabsTrigger value="currencies">العملات وسعر الصرف</TabsTrigger>}
            {can("admin") && <TabsTrigger value="activity">متابعة العملاء</TabsTrigger>}
          </TabsList>
          <TabsContent value="categories">
            <ListEditor
              table="categories"
              rows={inv.categories}
              cols={[
                { key: "name", label: "اسم الفئة" },
                { key: "prefix", label: "بادئة الكود", dir: "ltr" },
              ]}
              hint="بادئة الكود تُستخدم لتوليد كود الصنف تلقائياً، مثل OFF-0001."
              canManage={canManageSettings}
              onSaved={inv.reload}
            />
          </TabsContent>
          <TabsContent value="warehouses">
            <ListEditor
              table="warehouses"
              rows={inv.warehouses}
              cols={[{ key: "name", label: "اسم المستودع / المعرض" }]}
              hint="أي تعديل يظهر فوراً في كل الشاشات والأجهزة."
              canManage={canManageSettings}
              onSaved={inv.reload}
            />
          </TabsContent>
          <TabsContent value="units">
            <ListEditor
              table="units"
              rows={inv.units}
              cols={[
                { key: "name", label: "اسم الوحدة" },
                { key: "factor", label: "معامل التحويل الافتراضي", type: "number" },
              ]}
              hint="سعة العبوة الفعلية تُحدد لكل صنف، والمعامل هنا قيمة مقترحة."
              canManage={canManageSettings}
              onSaved={inv.reload}
            />
          </TabsContent>
          <TabsContent value="fields">
            <ListEditor
              table="custom_fields"
              rows={inv.fields}
              cols={[
                { key: "name", label: "اسم الحقل (مثل اللون، الحجم، الوزن)" },
                { key: "kind", label: "النوع", type: "kind" },
                { key: "options", label: "الخيارات (افصل بفاصلة)", type: "list" },
              ]}
              hint="الحقول الإضافية تظهر في نموذج الصنف وهي اختيارية."
              canManage={canManageSettings}
              onSaved={inv.reload}
            />
          </TabsContent>
          <TabsContent value="mins">
            <MinimumsEditor inv={inv} />
          </TabsContent>
          <TabsContent value="autoreorder">
            <AutoReorderSettings />
          </TabsContent>
          <TabsContent value="catalog">
            <CatalogSettingsPanel userId={session?.user.id} />
          </TabsContent>
          <TabsContent value="optional">
            <OptionalFeaturesPanel userId={session?.user.id} />
          </TabsContent>
          <TabsContent value="advancedops">
            <AdvancedOpsSettingsPanel userId={session?.user.id} />
          </TabsContent>
          <TabsContent value="shop">
            <ShopSettings
              reload={inv.reload}
              name={inv.settings?.shop_name ?? ""}
              phone={inv.settings?.phone ?? ""}
              paymentMethods={
                (inv.settings?.payment_methods as string[]) ?? [
                  "نقدي YER",
                  "سعودي SAR",
                  "تحويلات شبكات محلية",
                  "آجل",
                ]
              }
            />
          </TabsContent>
          <TabsContent value="currencies">
            <CurrenciesEditor currencies={inv.currencies} exchangeRates={inv.exchangeRates} />
          </TabsContent>
          <TabsContent value="activity">
            <InactiveCustomerSettings days={inv.settings?.inactive_customer_days ?? null} />
          </TabsContent>
        </Tabs>
      </fieldset>
    </AppShell>
  );
}

function InactiveCustomerSettings({ days }: { days: number | null }) {
  const [value, setValue] = useState(days?.toString() ?? "");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setValue(days?.toString() ?? "");
  }, [days]);

  async function save(e: FormEvent) {
    e.preventDefault();
    const trimmed = value.trim();
    const parsedDays = trimmed ? Number(trimmed) : null;
    if (parsedDays !== null && (!Number.isInteger(parsedDays) || parsedDays < 1)) {
      toast.error("أدخل عدد أيام صحيحًا أكبر من صفر أو اتركه فارغًا لإيقاف التنبيه");
      return;
    }
    setBusy(true);
    const { error } = await supabase
      .from("app_settings")
      .update({ inactive_customer_days: parsedDays })
      .eq("id", 1);
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(
      parsedDays === null
        ? "تم إيقاف تنبيه العملاء غير النشطين"
        : `سيظهر تنبيه بعد ${parsedDays} يومًا من عدم النشاط`,
    );
  }

  return (
    <form onSubmit={save} className="mt-4 max-w-xl rounded-xl bg-card p-4 shadow-card space-y-3">
      <p className="text-sm text-muted-foreground">
        حدد عدد الأيام منذ آخر عملية بيع لترشيح العميل كغير نشط. اترك الحقل فارغًا لإيقاف هذا
        التنبيه.
      </p>
      <div className="space-y-1">
        <Label>فترة عدم النشاط بالأيام</Label>
        <Input
          type="number"
          min="1"
          step="1"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="مثال: 90"
        />
      </div>
      <Button type="submit" disabled={busy}>
        {busy ? "جارٍ الحفظ…" : "حفظ الإعداد"}
      </Button>
    </form>
  );
}

function AutoReorderSettings() {
  const [suppliers, setSuppliers] = useState<Tables<"suppliers">[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    supabase
      .from("suppliers")
      .select("*")
      .eq("active", true)
      .order("name")
      .then(({ data, error }) => {
        if (!active) return;
        if (error) toast.error(`تعذر تحميل الموردين: ${error.message}`);
        else setSuppliers(data ?? []);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function setMethod(id: string, method: "auto" | "manual") {
    const { error } = await supabase.rpc("set_supplier_order_method", {
      _id: id,
      _method: method,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    setSuppliers((prev) =>
      prev.map((supplier) => (supplier.id === id ? { ...supplier, po_method: method } : supplier)),
    );
    toast.success(
      method === "auto"
        ? "سيُرسَل أمر الشراء تلقائيًا لهذا المورد عند التوليد"
        : "سيُحفَظ أمر الشراء كمسودة لمراجعته واعتماده يدويًا",
    );
  }

  return (
    <div className="mt-4 space-y-3">
      <p className="text-sm text-muted-foreground">
        لكل مورد اختر طريقة تحويل طلب الشراء: «تلقائي» يُرسل الأمر للمورد فور توليده، و«يدوي» يُنشئه
        كمسودة لمراجعته واعتماده قبل الإرسال.
      </p>
      <div className="rounded-xl bg-card shadow-card divide-y">
        {loading && <div className="p-4 text-sm text-muted-foreground">جارٍ التحميل...</div>}
        {suppliers.map((supplier) => (
          <div key={supplier.id} className="flex items-center justify-between gap-3 p-4">
            <div className="font-medium">{supplier.name}</div>
            <Select
              value={supplier.po_method === "auto" ? "auto" : "manual"}
              onValueChange={(value) => void setMethod(supplier.id, value as "auto" | "manual")}
            >
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">تلقائي (إرسال)</SelectItem>
                <SelectItem value="manual">يدوي (مسودة)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        ))}
        {!loading && !suppliers.length && (
          <div className="p-6 text-center text-sm text-muted-foreground">لا يوجد موردون نشطون</div>
        )}
      </div>
    </div>
  );
}

function CurrenciesEditor({
  currencies,
  exchangeRates,
}: {
  currencies: ReturnType<typeof useInventory>["currencies"];
  exchangeRates: ReturnType<typeof useInventory>["exchangeRates"];
}) {
  const { session } = useAuth();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [newRate, setNewRate] = useState("");
  const [draftRates, setDraftRates] = useState<Record<string, string>>({});
  const latestRates = new Map<string, (typeof exchangeRates)[number]>();
  for (const rate of exchangeRates) {
    if (!latestRates.has(rate.currency_code)) latestRates.set(rate.currency_code, rate);
  }

  async function addCurrency(e: FormEvent) {
    e.preventDefault();
    const normalizedCode = code.trim().toUpperCase();
    const rate = Number(newRate);
    if (
      !/^[A-Z]{3,8}$/.test(normalizedCode) ||
      !name.trim() ||
      !Number.isFinite(rate) ||
      rate <= 0
    ) {
      toast.error("أدخل رمزًا من 3 إلى 8 أحرف واسمًا وسعرًا أكبر من صفر");
      return;
    }
    const { error: currencyError } = await supabase
      .from("currencies")
      .insert({ code: normalizedCode, name: name.trim() });
    if (currencyError) {
      toast.error(
        currencyError.code === "23505" ? "رمز العملة موجود مسبقًا" : currencyError.message,
      );
      return;
    }
    const { error: rateError } = await supabase.from("exchange_rates").insert({
      currency_code: normalizedCode,
      rate_to_yer: rate,
      created_by: session?.user.id ?? null,
    });
    if (rateError) {
      toast.error(`أُضيفت العملة، لكن تعذر حفظ سعرها: ${rateError.message}`);
      setCode("");
      setName("");
      setNewRate("");
      return;
    }
    setCode("");
    setName("");
    setNewRate("");
    toast.success("تمت إضافة العملة وسعر الصرف");
  }

  async function saveRate(currencyCode: string) {
    const rate = Number(draftRates[currencyCode]);
    if (!Number.isFinite(rate) || rate <= 0) {
      toast.error("يجب أن يكون سعر الصرف أكبر من صفر");
      return;
    }
    const { error } = await supabase.from("exchange_rates").insert({
      currency_code: currencyCode,
      rate_to_yer: rate,
      created_by: session?.user.id ?? null,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    setDraftRates((values) => {
      const next = { ...values };
      delete next[currencyCode];
      return next;
    });
    toast.success("تم حفظ سعر الصرف الجديد");
  }

  return (
    <div className="mt-4 space-y-4">
      <p className="text-sm text-muted-foreground">
        سعر الصرف هو عدد الريالات اليمنية مقابل وحدة واحدة من العملة. كل تعديل يُحفظ كسجل جديد؛ أسعار
        المعاملات السابقة لا تتغير.
      </p>
      <form
        onSubmit={addCurrency}
        className="rounded-xl bg-card p-4 shadow-card grid sm:grid-cols-4 gap-3 items-end"
      >
        <div className="space-y-1">
          <Label>رمز العملة</Label>
          <Input
            dir="ltr"
            maxLength={8}
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="مثال: EUR"
          />
        </div>
        <div className="space-y-1">
          <Label>اسم العملة</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label>سعرها بالريال اليمني</Label>
          <Input
            type="number"
            min="0.000001"
            step="any"
            value={newRate}
            onChange={(e) => setNewRate(e.target.value)}
          />
        </div>
        <Button type="submit">إضافة عملة</Button>
      </form>
      <div className="rounded-xl bg-card shadow-card divide-y">
        {currencies.map((currency) => {
          const current = latestRates.get(currency.code);
          return (
            <div key={currency.code} className="flex flex-wrap items-end gap-3 p-4">
              <div className="min-w-36 flex-1">
                <div className="font-semibold">
                  {currency.name}{" "}
                  <span className="text-xs text-muted-foreground" dir="ltr">
                    {currency.code}
                  </span>
                </div>
                <div className="text-xs text-muted-foreground">
                  {currency.is_base
                    ? "العملة الأساسية"
                    : current
                      ? `السعر الحالي: ${Number(current.rate_to_yer)}`
                      : "لا يوجد سعر مسجل"}
                  {current && !currency.is_base
                    ? ` · ${new Date(current.effective_at).toLocaleString("ar")}`
                    : ""}
                </div>
              </div>
              {!currency.is_base && (
                <>
                  <div className="w-40 space-y-1">
                    <Label>سعر جديد (YER)</Label>
                    <Input
                      type="number"
                      min="0.000001"
                      step="any"
                      value={draftRates[currency.code] ?? ""}
                      onChange={(e) =>
                        setDraftRates((values) => ({ ...values, [currency.code]: e.target.value }))
                      }
                    />
                  </div>
                  <Button type="button" variant="outline" onClick={() => saveRate(currency.code)}>
                    حفظ السعر
                  </Button>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

type AnyRow = { id: string; [k: string]: unknown };

function toValue(c: Col, v: string) {
  if (c.type === "number") return Number(v || 0);
  if (c.type === "list")
    return v
      .split(/[,،]/)
      .map((s) => s.trim())
      .filter(Boolean);
  return v.trim();
}
const show = (c: Col, v: unknown) =>
  c.type === "list"
    ? ((v as string[]) ?? []).join("، ")
    : c.type === "kind"
      ? KINDS[String(v)]
      : String(v ?? "");

function ListEditor({
  table,
  rows,
  cols,
  hint,
  canManage = true,
  onSaved,
}: {
  table: Table;
  rows: AnyRow[];
  cols: Col[];
  hint: string;
  canManage?: boolean;
  onSaved?: () => Promise<void> | void;
}) {
  const empty = Object.fromEntries(cols.map((c) => [c.key, c.type === "kind" ? "text" : ""]));
  const [draft, setDraft] = useState<Record<string, string>>(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const [edit, setEdit] = useState<Record<string, string>>({});
  const { confirmAction, confirmDialog } = useConfirmDialog();
  const [localRows, setLocalRows] = useState(rows);
  useEffect(() => setLocalRows(rows), [rows]);

  const payload = (d: Record<string, string>) =>
    Object.fromEntries(cols.map((c) => [c.key, toValue(c, d[c.key] ?? "")]));

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!canManage) {
      toast.error("ليس لديك صلاحية إضافة أو تعديل الإعدادات");
      return;
    }
    if (!draft[cols[0]?.key ?? ""]?.trim()) return;
    const id = crypto.randomUUID();
    const operationId = crypto.randomUUID();
    const baseRecord = payload(draft);
    const record =
      table === "warehouses" ? { ...baseRecord, branch_id: getCurrentBranchId() } : baseRecord;
    let { error } = await supabase.rpc("save_catalog_setting_offline", {
      _operation_id: operationId,
      _table: table,
      _id: id,
      _record: record,
    });
    if (error && (error.code === "42883" || error.code === "PGRST202")) {
      const legacy = await supabase.from(table).insert({ ...record, id } as never);
      error = legacy.error;
    }
    if (error && isTransientNetworkError(error)) {
      try {
        await enqueueRpc({
          id: operationId,
          name: "save_catalog_setting_offline",
          args: {
            _operation_id: operationId,
            _table: table,
            _id: id,
            _record: record as never,
          },
        });
      } catch (queueError) {
        toast.error(queueError instanceof Error ? queueError.message : "تعذر حفظ الإعداد محليًا");
        return;
      }
      setDraft(empty);
      const localRow = { ...record, id } as AnyRow;
      setLocalRows((items) => [...items, localRow]);
      const { data: auth } = await supabase.auth.getSession();
      if (auth.session?.user.id)
        await patchCachedInventoryRow(
          auth.session.user.id,
          table === "custom_fields" ? "fields" : table,
          id,
          record,
        );
      toast.info("حُفظ الإعداد على الجهاز وسيُزامن عند عودة الاتصال");
      return;
    }
    if (error) {
      toast.error(
        error.code === "23505"
          ? "الاسم موجود مسبقاً"
          : error.code === "42501"
            ? "ليس لديك صلاحية تنفيذ هذا الإجراء"
            : error.message,
      );
      return;
    }
    setDraft(empty);
    const addedRow = { ...record, id } as AnyRow;
    setLocalRows((items) => [...items, addedRow]);
    const { data: auth } = await supabase.auth.getSession();
    if (auth.session?.user.id)
      await patchCachedInventoryRow(
        auth.session.user.id,
        table === "custom_fields" ? "fields" : table,
        id,
        record,
      );
    await onSaved?.();
    toast.success("تمت الإضافة");
  }
  async function save(id: string) {
    if (!canManage) {
      toast.error("ليس لديك صلاحية تعديل الإعدادات");
      return;
    }
    const operationId = crypto.randomUUID();
    const record = payload(edit);
    let { error } = await supabase.rpc("save_catalog_setting_offline", {
      _operation_id: operationId,
      _table: table,
      _id: id,
      _record: record,
    });
    if (error && (error.code === "42883" || error.code === "PGRST202")) {
      const legacy = await supabase
        .from(table)
        .update(record as never)
        .eq("id", id);
      error = legacy.error;
    }
    if (error && isTransientNetworkError(error)) {
      try {
        await enqueueRpc({
          id: operationId,
          name: "save_catalog_setting_offline",
          args: {
            _operation_id: operationId,
            _table: table,
            _id: id,
            _record: record as never,
          },
        });
      } catch (queueError) {
        toast.error(queueError instanceof Error ? queueError.message : "تعذر حفظ الإعداد محليًا");
        return;
      }
      setEditing(null);
      setLocalRows((items) =>
        items.map((row) => (row.id === id ? ({ ...row, ...record } as AnyRow) : row)),
      );
      const { data: auth } = await supabase.auth.getSession();
      if (auth.session?.user.id)
        await patchCachedInventoryRow(
          auth.session.user.id,
          table === "custom_fields" ? "fields" : table,
          id,
          record,
        );
      toast.info("حُفظ التعديل على الجهاز وسيُزامن عند عودة الاتصال");
      return;
    }
    if (error) {
      toast.error(error.code === "42501" ? "ليس لديك صلاحية تعديل الإعدادات" : error.message);
      return;
    }
    setEditing(null);
    setLocalRows((items) =>
      items.map((row) => (row.id === id ? ({ ...row, ...record } as AnyRow) : row)),
    );
    const { data: auth } = await supabase.auth.getSession();
    if (auth.session?.user.id)
      await patchCachedInventoryRow(
        auth.session.user.id,
        table === "custom_fields" ? "fields" : table,
        id,
        record,
      );
    await onSaved?.();
    toast.success("تم حفظ التعديل");
  }
  async function remove(id: string) {
    if (!canManage) {
      toast.error("ليس لديك صلاحية حذف الإعدادات");
      return;
    }
    if (
      !(await confirmAction({
        title: "تأكيد الحذف؟",
        description: "سيُحذف هذا العنصر إذا لم يكن مرتبطًا ببيانات أخرى.",
        confirmLabel: "تأكيد الحذف",
        variant: "destructive",
      }))
    )
      return;
    const { error } = await supabase.from(table).delete().eq("id", id);
    if (error) {
      toast.error(
        error.code === "23503"
          ? "لا يمكن الحذف لوجود بيانات مرتبطة"
          : error.code === "42501"
            ? "ليس لديك صلاحية الحذف"
            : error.message,
      );
      return;
    }
    setLocalRows((items) => items.filter((row) => row.id !== id));
    await onSaved?.();
    toast.success("تم الحذف");
  }

  const field = (c: Col, val: string, set: (v: string) => void) =>
    c.type === "kind" ? (
      <Select value={val || "text"} onValueChange={set}>
        <SelectTrigger className="bg-card">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(KINDS).map(([k, l]) => (
            <SelectItem key={k} value={k}>
              {l}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    ) : (
      <Input
        className="bg-card"
        dir={c.dir}
        type={c.type === "number" ? "number" : "text"}
        step="any"
        value={val}
        onChange={(e) => set(e.target.value)}
      />
    );

  return (
    <div className="space-y-4 mt-4">
      {canManage ? (
        <form
          onSubmit={add}
          className="rounded-xl bg-card shadow-card p-4 flex flex-wrap items-end gap-3"
        >
          {cols.map((c) => (
            <div key={c.key} className="space-y-1 flex-1 min-w-40">
              <Label>{c.label}</Label>
              {field(c, draft[c.key] ?? "", (v) => setDraft((d) => ({ ...d, [c.key]: v })))}
            </div>
          ))}
          <Button type="submit">
            <Plus className="size-4" /> إضافة
          </Button>
        </form>
      ) : (
        <div className="rounded-xl border bg-muted/40 p-3 text-xs text-muted-foreground">
          وضع القراءة فقط — يلزم توفر صلاحية إدارة الإعدادات لإضافة أو تعديل أو حذف العناصر.
        </div>
      )}
      <p className="text-xs text-muted-foreground">{hint}</p>
      <div className="rounded-xl bg-card shadow-card divide-y">
        {localRows.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-3 p-3">
            {canManage && editing === r.id ? (
              <>
                {cols.map((c) => (
                  <div key={c.key} className="flex-1 min-w-32">
                    {field(c, edit[c.key] ?? "", (v) => setEdit((d) => ({ ...d, [c.key]: v })))}
                  </div>
                ))}
                <Button size="icon" onClick={() => save(r.id)} aria-label="حفظ">
                  <Check className="size-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => setEditing(null)}
                  aria-label="إلغاء"
                >
                  <X className="size-4" />
                </Button>
              </>
            ) : (
              <>
                {cols.map((c, i) => (
                  <div
                    key={c.key}
                    className={`flex-1 min-w-32 ${i === 0 ? "font-medium" : "text-sm text-muted-foreground"}`}
                    dir={c.dir}
                  >
                    {show(c, r[c.key])}
                  </div>
                ))}
                {canManage && (
                  <>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="تعديل"
                      onClick={() => {
                        setEditing(r.id);
                        setEdit(
                          Object.fromEntries(
                            cols.map((c) => [
                              c.key,
                              c.type === "list"
                                ? ((r[c.key] as string[]) ?? []).join("، ")
                                : String(r[c.key] ?? ""),
                            ]),
                          ),
                        );
                      }}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="حذف"
                      onClick={() => void remove(r.id)}
                    >
                      <Trash2 className="size-4 text-destructive" />
                    </Button>
                  </>
                )}
              </>
            )}
          </div>
        ))}
        {localRows.length === 0 && (
          <div className="p-6 text-center text-muted-foreground">لا توجد عناصر بعد</div>
        )}
      </div>
      {confirmDialog}
    </div>
  );
}

function ShopSettings({
  name,
  phone,
  paymentMethods,
  reload,
}: {
  name: string;
  phone: string;
  paymentMethods: string[];
  reload: ReturnType<typeof useInventory>["reload"];
}) {
  const { can, canAction } = useAuth();
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !can("admin") || !canAction("settings.manage")) return;
    const f = new FormData(e.currentTarget);
    const shopName = String(f.get("shop_name") ?? "").trim();
    const methods = [
      ...new Set(
        String(f.get("payment_methods") ?? "")
          .split("\n")
          .map((method) => method.trim())
          .filter(Boolean),
      ),
    ];
    if (!shopName || methods.length === 0) {
      toast.error("أدخل اسم المحل وطريقة دفع واحدة على الأقل");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.from("app_settings").upsert({
        id: 1,
        shop_name: shopName,
        phone: String(f.get("phone") ?? "").trim() || null,
        payment_methods: methods,
      });
      if (error) {
        toast.error(error.message);
        return;
      }
      await reload();
      toast.success("تم حفظ بيانات المحل وطرق الدفع");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      key={JSON.stringify([name, phone, paymentMethods])}
      onSubmit={save}
      className="mt-4 rounded-xl bg-card shadow-card p-4 grid sm:grid-cols-2 gap-3 max-w-xl"
    >
      <div className="space-y-1">
        <Label htmlFor="shop-name">اسم المحل (يظهر على الملصقات والكتالوج)</Label>
        <Input id="shop-name" disabled={busy} name="shop_name" defaultValue={name} required />
      </div>
      <div className="space-y-1">
        <Label htmlFor="shop-phone">رقم الهاتف</Label>
        <Input
          id="shop-phone"
          disabled={busy}
          name="phone"
          type="tel"
          dir="ltr"
          defaultValue={phone}
        />
      </div>
      <div className="sm:col-span-2 space-y-1">
        <Label htmlFor="shop-payment-methods">طرق الدفع (سطر لكل طريقة)</Label>
        <textarea
          id="shop-payment-methods"
          name="payment_methods"
          disabled={busy}
          className="w-full h-24 rounded-md border border-input bg-background p-2 text-sm font-mono"
          defaultValue={paymentMethods.join("\n")}
          placeholder="نقدي YER&#10;سعودي SAR&#10;تحويلات شبكات محلية&#10;آجل"
        />
      </div>
      <Button type="submit" disabled={busy} className="sm:col-span-2">
        {busy ? "جارٍ الحفظ…" : "حفظ"}
      </Button>
    </form>
  );
}

function MinimumsEditor({ inv }: { inv: ReturnType<typeof useInventory> }) {
  const [wh, setWh] = useState("");
  const [q, setQ] = useState("");
  const warehouse = inv.warehouses.some(({ id }) => id === wh) ? wh : (inv.warehouses[0]?.id ?? "");
  const minimums = new Map(
    inv.minimums
      .filter((min) => min.warehouse_id === warehouse)
      .map((min) => [min.product_id, min.min_qty]),
  );
  const list = inv.products.filter((p) => !q || p.name.includes(q) || p.code?.includes(q));
  return (
    <div className="space-y-3 mt-4">
      <div className="flex flex-wrap gap-2">
        <Select value={warehouse} onValueChange={setWh}>
          <SelectTrigger className="w-56 bg-card">
            <SelectValue placeholder="المستودع" />
          </SelectTrigger>
          <SelectContent>
            {inv.warehouses.map((w) => (
              <SelectItem key={w.id} value={w.id}>
                {w.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          className="flex-1 min-w-40 bg-card"
          placeholder="بحث عن صنف…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <p className="text-sm text-muted-foreground">
        يظهر تنبيه المستودع عند نزول الرصيد عن الحد المحدد. احفظ 0 لتعطيل تنبيه هذا الصنف في هذا
        المستودع.
      </p>
      {!warehouse && (
        <p className="text-sm text-muted-foreground">أضف مستودعًا لتحديد حدود المخزون.</p>
      )}
      <div className="rounded-xl bg-card shadow-card divide-y">
        {warehouse &&
          list.map((product) => (
            <MinimumRow
              key={JSON.stringify([warehouse, product.id, minimums.get(product.id)])}
              product={product}
              warehouse={warehouse}
              minimum={minimums.get(product.id)}
              inv={inv}
            />
          ))}
        {warehouse && !list.length && (
          <div className="p-6 text-center text-muted-foreground">لا توجد أصناف</div>
        )}
      </div>
    </div>
  );
}

function MinimumRow({
  product,
  warehouse,
  minimum,
  inv,
}: {
  product: ReturnType<typeof useInventory>["products"][number];
  warehouse: string;
  minimum: number | undefined;
  inv: ReturnType<typeof useInventory>;
}) {
  const { canAction } = useAuth();
  const [value, setValue] = useState(minimum?.toString() ?? "");
  const [busy, setBusy] = useState(false);
  const amount = Number(value);
  const valid = value.trim() !== "" && Number.isFinite(amount) && amount >= 0;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || amount === minimum || busy || !canAction("settings.manage")) return;
    setBusy(true);
    try {
      const { error } = await supabase.from("stock_minimums").upsert({
        product_id: product.id,
        warehouse_id: warehouse,
        min_qty: amount,
      });
      if (error) {
        toast.error(error.message);
        return;
      }
      await inv.reload();
      toast.success(
        amount === 0 ? "تم تعطيل تنبيه الحد الأدنى لهذا المستودع" : "تم حفظ الحد الأدنى",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-wrap items-center gap-3 p-3">
      <div className="min-w-32 flex-1">
        <div className="font-medium">{product.name}</div>
        <div className="text-xs text-muted-foreground">
          الرصيد هنا: {inv.qty(product.id, warehouse)} {product.unit}
        </div>
      </div>
      <Input
        aria-label={`الحد الأدنى: ${product.name}`}
        type="number"
        min="0"
        step="any"
        className="w-24"
        placeholder="غير محدد"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        disabled={busy}
      />
      <Button
        type="submit"
        size="sm"
        variant="outline"
        disabled={!valid || amount === minimum || busy}
      >
        حفظ
      </Button>
    </form>
  );
}

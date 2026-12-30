import { useConfirmDialog } from "@/components/ConfirmDialog";
import { matchesSearch } from "@/lib/arabic";
import { buildWhatsAppUrl } from "@/lib/share";
import {
  buildDocumentShareText,
  extractDocumentBranding,
  renderBrandedA4DocumentHtml,
} from "@/lib/document-branding";
import { FinancePageHeader, FinanceStat } from "@/components/FinanceWorkspace";
import { useState, useEffect, useMemo, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { searchRecordId } from "@/lib/dashboard-search";
import {
  Users,
  UserPlus,
  Phone,
  MapPin,
  ShieldAlert,
  FileText,
  DollarSign,
  Calendar,
  MessageSquare,
  CheckCircle2,
  Trash2,
  Search,
  CreditCard,
  Receipt,
  Send,
  Eye,
  ArrowUpLeft,
  FileSpreadsheet,
  Printer,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { SavedFilterViews } from "@/components/SavedFilterViews";
import { CustomerCollectionLog } from "@/components/customers/CustomerCollectionLog";
import { DebtFollowUpPanel } from "@/components/customers/DebtFollowUpPanel";
import { LoyaltyDormancyPanel } from "@/components/customers/LoyaltyDormancyPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/lib/use-auth";
import { useInventory } from "@/hooks/use-inventory";
import { useGridPreferences, type GridPreferences } from "@/hooks/use-grid-preferences";
import { Checkbox } from "@/components/ui/checkbox";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { enqueueRpc, isTransientNetworkError } from "@/lib/offline/rpc-queue";
import { getPrivateSnapshot, savePrivateSnapshot } from "@/lib/offline/inventory-cache";
import { formatMoney } from "@/lib/money";
import { ContactPickerButton } from "@/components/ContactPickerButton";
import { DocumentAttachmentsPanel } from "@/components/DocumentAttachmentsPanel";
import { savePendingAttachments, type PendingAttachment } from "@/lib/document-attachments";
import { Badge } from "@/components/ui/badge";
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
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

import { uniqueChannelName } from "@/lib/realtime";
export const Route = createFileRoute("/customers")({
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    customerId?: string | undefined;
    voucherId?: string | undefined;
    voucher?: "receipt" | "payment" | undefined;
    prefillCustomerId?: string | undefined;
    amount?: string | undefined;
  } => {
    const rawAmount = search["amount"];
    const numericAmount =
      typeof rawAmount === "number"
        ? rawAmount
        : typeof rawAmount === "string"
          ? Number(rawAmount)
          : NaN;
    return {
      customerId: searchRecordId(search["customerId"]),
      voucherId: searchRecordId(search["voucherId"]),
      voucher:
        search["voucher"] === "receipt" || search["voucher"] === "payment"
          ? search["voucher"]
          : undefined,
      prefillCustomerId: searchRecordId(search["prefillCustomerId"]),
      amount:
        Number.isFinite(numericAmount) && numericAmount > 0 ? String(numericAmount) : undefined,
    };
  },
  head: () => ({
    meta: [
      { title: "إدارة العملاء والحسابات المالية | نظام المخزون الذكي" },
      {
        name: "description",
        content: "إدارة العملاء، الديون، خطط السداد، سندات القبض والصرف، وأتمتة الواتساب.",
      },

      { property: "og:title", content: "إدارة العملاء والحسابات المالية | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "إدارة العملاء، الديون، خطط السداد، سندات القبض والصرف، وأتمتة الواتساب.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CustomersPage,
});

import {
  isInactiveCustomer,
  mapCustomer,
  mapPaymentPlan,
  mapVoucher,
  type Customer,
  type PaymentPlan,
  type Voucher,
} from "@/lib/customers-mappers";

const CUSTOMER_TABS = ["directory"] as const;
const CUSTOMER_GRID_DEFAULTS: GridPreferences<(typeof CUSTOMER_TABS)[number]> = {
  visibleColumns: { directory: ["name"] },
  pageSize: 50,
  sortBy: "default",
  sortDesc: false,
};

function CustomersPage() {
  const { customerId, voucherId } = Route.useSearch();
  return (
    <CustomerDirectory
      key={`${customerId ?? ""}:${voucherId ?? ""}`}
      customerTarget={customerId}
      voucherTarget={voucherId}
    />
  );
}

function CustomerDirectory({
  customerTarget,
  voucherTarget,
}: {
  customerTarget?: string | undefined;
  voucherTarget?: string | undefined;
}) {
  const { canAction, canPage, session } = useAuth();
  const canReadSales = canPage("sales");
  const canReadStatement = canPage("customers") && (canPage("sales") || canPage("reports"));
  const { settings, currencies, exchangeRates } = useInventory();
  const { voucher: voucherShortcut, prefillCustomerId, amount: prefillAmount } = Route.useSearch();
  const { confirmAction, confirmDialog } = useConfirmDialog();
  const [customers, setCustomers] = useState<Customer[]>([]);

  const [plans, setPlans] = useState<PaymentPlan[]>([]);

  const [vouchers, setVouchers] = useState<Voucher[]>([]);

  const [q, setQ] = useState("");
  const [balanceFilter, setBalanceFilter] = useState("all");
  const { prefs: gridPrefs, updatePrefs: updateGridPrefs } = useGridPreferences(
    "customers",
    session?.user?.id,
    CUSTOMER_GRID_DEFAULTS,
    CUSTOMER_TABS,
  );
  const sortBy = gridPrefs.sortBy;
  const [foundCustomer, setFoundCustomer] = useState<Customer | null>(null);
  const [foundVoucher, setFoundVoucher] = useState<Voucher | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    if (customerTarget) {
      void supabase
        .from("customers")
        .select("*")
        .eq("id", customerTarget)
        .eq("active", true)
        .abortSignal(abort.signal)
        .maybeSingle()
        .then(({ data }) => {
          if (data && !abort.signal.aborted) setFoundCustomer(mapCustomer(data));
        });
    }
    if (voucherTarget) {
      void supabase
        .from("vouchers")
        .select("*")
        .eq("id", voucherTarget)
        .abortSignal(abort.signal)
        .maybeSingle()
        .then(({ data }) => {
          if (data && !abort.signal.aborted) setFoundVoucher(mapVoucher(data));
        });
    }
    return () => abort.abort();
  }, [customerTarget, voucherTarget, session?.user.id]);
  const [inactiveOnly, setInactiveOnly] = useState(false);
  const [openAdd, setOpenAdd] = useState(false);
  const [openVoucher, setOpenVoucher] = useState(false);
  const [openPlan, setOpenPlan] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [inspectedCustomer, setInspectedCustomer] = useState<Customer | null>(null);
  const [customerInvoices, setCustomerInvoices] = useState<
    Array<{
      id: string;
      number: number;
      display_number: string | null;
      document_date: string;
      status: string;
      total_yer: number;
    }>
  >([]);
  const [loadingCustomerInvoices, setLoadingCustomerInvoices] = useState(false);

  useEffect(() => {
    if (!inspectedCustomer || !canReadSales) {
      setCustomerInvoices([]);
      return;
    }
    let active = true;
    setLoadingCustomerInvoices(true);
    void supabase
      .from("sales_invoices")
      .select("id,number,display_number,document_date,status,total_yer")
      .eq("customer_id", inspectedCustomer.id)
      .order("document_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(5)
      .then(({ data }) => {
        if (!active) return;
        setCustomerInvoices(data ?? []);
        setLoadingCustomerInvoices(false);
      });
    return () => {
      active = false;
    };
  }, [inspectedCustomer, canReadSales]);
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [pendingCustomerOp, setPendingCustomerOp] = useState<{
    operationId: string;
    customerId: string;
  } | null>(null);
  const [voucherPendingCustomerId, setVoucherPendingCustomerId] = useState<string | null>(null);

  // Customer Form state
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [phone, setPhone] = useState("");
  const [secPhone, setSecPhone] = useState("");
  const [address, setAddress] = useState("");
  const [type, setType] = useState<"cash" | "credit" | "wholesale">("credit");
  const [limit, setLimit] = useState("500000");

  // Voucher Form state
  const [vType, setVType] = useState<"receipt" | "payment">("receipt");
  const [vCustId, setVCustId] = useState("");
  const [vPayee, setVPayee] = useState("");
  const [vAmount, setVAmount] = useState("");
  const [vCurr, setVCurr] = useState("YER");
  const [vMethod, setVMethod] = useState("نقدي YER");
  const [walletOptions, setWalletOptions] = useState<{ id: string; name: string }[]>([]);
  const [vNotes, setVNotes] = useState("");
  const [vAttachments, setVAttachments] = useState<PendingAttachment[]>([]);

  useEffect(() => {
    void supabase
      .from("wallets_" as never)
      .select("id,name")
      .eq("is_active", true)
      .order("name")
      .then(({ data }) =>
        setWalletOptions((data ?? []) as unknown[] as { id: string; name: string }[]),
      );
  }, []);

  useEffect(() => {
    let active = true;
    const isMissingRelationOrRpc = (
      err: { code?: string; message?: string } | null | undefined,
    ) => {
      if (!err) return false;
      const code = String(err.code ?? "");
      if (code === "PGRST202" || code === "PGRST205" || code === "42883" || code === "42P01") {
        return true;
      }
      return /could not find the (function|table)|does not exist/i.test(err.message ?? "");
    };
    const loadFinancialData = async () => {
      const userId = session?.user.id;
      let cachedCustomers: Customer[] | null = null;
      let cachedVouchers: Voucher[] | null = null;
      let cachedPlans: PaymentPlan[] | null = null;
      if (userId) {
        [cachedCustomers, cachedVouchers, cachedPlans] = await Promise.all([
          getPrivateSnapshot<Customer[]>(userId, "customers"),
          getPrivateSnapshot<Voucher[]>(userId, "vouchers"),
          getPrivateSnapshot<PaymentPlan[]>(userId, "payment-plans"),
        ]);
        if (!active) return;
        if (cachedCustomers) setCustomers(cachedCustomers);
        if (cachedVouchers) setVouchers(cachedVouchers);
        if (cachedPlans) setPlans(cachedPlans);
      }
      if (!navigator.onLine) return;

      try {
        const { error: statusError } = await supabase.rpc("refresh_payment_plan_statuses");
        if (
          statusError &&
          !isTransientNetworkError(statusError) &&
          !isMissingRelationOrRpc(statusError) &&
          String(statusError.code ?? "") !== "42501"
        ) {
          if (!cachedPlans?.length) {
            toast.error(`تعذر تحديث حالات خطط السداد: ${statusError.message}`);
          }
        }
      } catch {
        // Skip silent status refresh when offline or on flaky connections.
      }

      try {
        const [customerResult, voucherResult, planResult] = await Promise.all([
          supabase.from("customers").select("*").eq("active", true).order("name"),
          supabase.from("vouchers").select("*").order("created_at", { ascending: false }),
          supabase
            .from("customer_payment_plans")
            .select("*")
            .order("created_at", { ascending: false }),
        ]);
        if (!active) return;
        if (customerResult.error) {
          if (!isTransientNetworkError(customerResult.error) || !cachedCustomers?.length) {
            toast.error(`تعذر تحميل العملاء: ${customerResult.error.message}`);
          }
        } else {
          const mapped = (customerResult.data ?? []).map(mapCustomer);
          setCustomers(mapped);
          if (userId) await savePrivateSnapshot(userId, "customers", mapped);
        }
        if (voucherResult.error) {
          if (!isTransientNetworkError(voucherResult.error) || !cachedVouchers?.length) {
            toast.error(`تعذر تحميل السندات: ${voucherResult.error.message}`);
          }
        } else {
          const mapped = (voucherResult.data ?? []).map(mapVoucher);
          setVouchers(mapped);
          if (userId) await savePrivateSnapshot(userId, "vouchers", mapped);
        }
        if (planResult.error) {
          if (
            !isMissingRelationOrRpc(planResult.error) &&
            (!isTransientNetworkError(planResult.error) || !cachedPlans?.length)
          ) {
            toast.error(`تعذر تحميل خطط السداد: ${planResult.error.message}`);
          }
        } else {
          const mapped = (planResult.data ?? []).map(mapPaymentPlan);
          setPlans(mapped);
          if (userId) await savePrivateSnapshot(userId, "payment-plans", mapped);
        }
      } catch {
        // Keep hydrated IndexedDB snapshots when network calls throw.
      }
    };
    void loadFinancialData();
    const handleOnline = () => void loadFinancialData();
    window.addEventListener("online", handleOnline);
    const channel = supabase
      .channel(uniqueChannelName("customer-financial-data"))
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "customers" },
        () => void loadFinancialData(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "vouchers" },
        () => void loadFinancialData(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "customer_payment_plans" },
        () => void loadFinancialData(),
      )
      .subscribe();
    return () => {
      active = false;
      window.removeEventListener("online", handleOnline);
      void supabase.removeChannel(channel);
    };
  }, [session?.user.id]);

  useEffect(() => {
    if (!voucherShortcut) return;
    setVType(voucherShortcut === "payment" ? "payment" : "receipt");
    if (prefillCustomerId) setVCustId(prefillCustomerId);
    if (prefillAmount) setVAmount(prefillAmount);
    setOpenVoucher(true);
  }, [voucherShortcut, prefillCustomerId, prefillAmount]);

  // Plan Form state
  const [pCustId, setPCustId] = useState("");
  const [pAmount, setPAmount] = useState("");
  const [pCount, setPCount] = useState("3");
  const [pDate, setPDate] = useState("");

  useEffect(() => {
    if (!openAdd) setPendingCustomerOp(null);
  }, [openAdd]);

  const openAddCustomer = () => {
    if (!pendingCustomerOp) {
      setPendingCustomerOp({ operationId: crypto.randomUUID(), customerId: crypto.randomUUID() });
    }
    setOpenAdd(true);
  };

  const saveCustomer = async (e: FormEvent) => {
    e.preventDefault();
    if (savingCustomer) return;
    if (!name.trim() || !phone.trim()) {
      toast.error("الاسم ورقم الهاتف مطلوبان");
      return;
    }
    const creditLimit = Number(limit);
    if (!Number.isFinite(creditLimit) || creditLimit < 0) {
      toast.error("سقف المديونية يجب أن يكون رقماً موجباً أو صفراً");
      return;
    }
    const operationId = crypto.randomUUID();
    const customerId = crypto.randomUUID();
    const args = {
      _operation_id: operationId,
      _id: customerId,
      _name: name.trim(),
      _code: code.trim(),
      _phone: phone.trim(),
      _secondary_phone: secPhone.trim() || "",
      _address: address.trim(),
      _customer_type: type,
      _credit_limit_yer: creditLimit,
      _inactive_alert_enabled: true,
    };
    const localCustomer: Customer = {
      id: customerId,
      name: name.trim(),
      phone: phone.trim(),
      ...(code.trim() ? { code: code.trim() } : {}),
      ...(secPhone.trim() ? { secondary_phone: secPhone.trim() } : {}),
      address: address.trim(),
      customer_type: type,
      credit_limit: creditLimit,
      balance: 0,
      created_at: new Date().toISOString(),
    };
    const cacheLocalCustomer = async () => {
      setCustomers((items) => [localCustomer, ...items.filter((item) => item.id !== customerId)]);
      if (session?.user.id) {
        const cached = await getPrivateSnapshot<Customer[]>(session.user.id, "customers");
        await savePrivateSnapshot(session.user.id, "customers", [
          localCustomer,
          ...(cached ?? []).filter((item) => item.id !== customerId),
        ]);
      }
    };
    setSavingCustomer(true);
    if (!navigator.onLine) {
      await enqueueRpc({ id: operationId, name: "save_customer_offline", args });
      await cacheLocalCustomer();
      toast.success("تم حفظ العميل على الجهاز وسيُزامن عند عودة الاتصال");
      setName("");
      setPhone("");
      setSecPhone("");
      setAddress("");
      setOpenAdd(false);
      if (voucherPendingCustomerId) {
        setVoucherPendingCustomerId(null);
        setVCustId(customerId);
        setOpenVoucher(true);
      }
      setSavingCustomer(false);
      return;
    }
    let customerResult: { data: string | null; error: { message: string } | null };
    try {
      customerResult = await supabase.rpc("save_customer_offline", args);
    } catch (networkError) {
      if (!isTransientNetworkError(networkError)) {
        toast.error(networkError instanceof Error ? networkError.message : "تعذر حفظ العميل");
        setSavingCustomer(false);
        return;
      }
      await enqueueRpc({ id: operationId, name: "save_customer_offline", args });
      await cacheLocalCustomer();
      toast.success("انقطع الاتصال؛ حُفظ العميل محليًا للمزامنة");
      setName("");
      setPhone("");
      setSecPhone("");
      setAddress("");
      setOpenAdd(false);
      setSavingCustomer(false);
      return;
    }
    const { data: savedCustomerId, error } = customerResult;
    if (error) {
      if (isTransientNetworkError(error)) {
        await enqueueRpc({ id: operationId, name: "save_customer_offline", args });
        await cacheLocalCustomer();
        toast.success("تعذر الاتصال؛ حُفظ العميل محليًا للمزامنة");
        setOpenAdd(false);
        setSavingCustomer(false);
        return;
      }
      toast.error(`تعذر حفظ العميل: ${error.message}`);
      setSavingCustomer(false);
      return;
    }
    if (!savedCustomerId) {
      toast.error("تمت العملية دون إرجاع معرف العميل؛ أعد تحميل القائمة عند الاتصال");
      setSavingCustomer(false);
      return;
    }
    const { data, error: loadError } = await supabase
      .from("customers")
      .select("*")
      .eq("id", savedCustomerId)
      .single();
    if (loadError) {
      toast.error(`تم حفظ العميل لكن تعذر تحديث القائمة: ${loadError.message}`);
      setSavingCustomer(false);
      return;
    }
    const mappedCustomer = mapCustomer(data);
    setCustomers((items) => [mappedCustomer, ...items.filter((item) => item.id !== data.id)]);
    if (session?.user.id) {
      const cached = await getPrivateSnapshot<Customer[]>(session.user.id, "customers");
      await savePrivateSnapshot(session.user.id, "customers", [
        mappedCustomer,
        ...(cached ?? []).filter((item) => item.id !== data.id),
      ]);
    }
    toast.success("تم حفظ العميل ومزامنته");
    setName("");
    setPhone("");
    setSecPhone("");
    setAddress("");
    setOpenAdd(false);
    if (voucherPendingCustomerId) {
      setVoucherPendingCustomerId(null);
      setVCustId(savedCustomerId);
      setOpenVoucher(true);
    }
    setSavingCustomer(false);
  };

  const saveVoucher = async (post = true) => {
    if (!vAmount || (vType === "receipt" && !vCustId)) {
      toast.error(vType === "receipt" ? "اختر العميل وحدد المبلغ" : "حدد المبلغ");
      return;
    }
    const amt = Number(vAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("مبلغ غير صالح");
      return;
    }

    const cust = customers.find((c) => c.id === vCustId);
    if (vCustId && !cust) {
      toast.error("العميل غير موجود");
      return;
    }
    if (vType === "payment" && !cust && !vPayee.trim()) {
      toast.error("أدخل اسم المستفيد أو جهة الصرف");
      return;
    }
    const rate =
      vCurr === "YER" ? 1 : exchangeRates.find((item) => item.currency_code === vCurr)?.rate_to_yer;
    if (!rate || !Number.isFinite(Number(rate)) || Number(rate) <= 0) {
      toast.error("لا يوجد سعر صرف صالح لهذه العملة");
      return;
    }
    const voucherIdStable = crypto.randomUUID();
    const saveOperationId = crypto.randomUUID();
    const args = {
      _operation_id: saveOperationId,
      _id: voucherIdStable,
      _kind: vType,
      _customer_id: (vCustId?.trim() || null) as string | null,
      _payee: cust?.name ?? (vPayee.trim() || ""),
      _category: "عام",
      _amount: amt,
      _currency_code: vCurr,
      _rate_to_yer: Number(rate),
      _payment_method: vMethod,
      _affects_drawer: vMethod.includes("نقدي") || vMethod.startsWith("سعودي"),
      _notes: vNotes.trim() || "",
    };
    if (!navigator.onLine) {
      await enqueueRpc({
        id: saveOperationId,
        name: "save_voucher_draft_offline",
        args: args as never,
      });
      if (post) {
        const postOperationId = crypto.randomUUID();
        await enqueueRpc({
          id: postOperationId,
          name: "post_voucher_offline",
          args: { _operation_id: postOperationId, _id: voucherIdStable },
        });
      }
      if (session?.user.id && vAttachments.length > 0) {
        await savePendingAttachments(session.user.id, "voucher", voucherIdStable, vAttachments);
      }
      toast.success("تم حفظ السند محليًا للمزامنة عند عودة الاتصال");
      setVAmount("");
      setVNotes("");
      setVPayee("");
      setVCustId("");
      setVAttachments([]);
      setOpenVoucher(false);
      return;
    }
    const { data: voucherId, error } = await supabase.rpc(
      "save_voucher_draft_offline" as never,
      args as never,
    );
    if (error) {
      if (/network|fetch|offline|failed/i.test(error.message)) {
        await enqueueRpc({
          id: saveOperationId,
          name: "save_voucher_draft_offline",
          args: args as never,
        });
        if (post) {
          const postOperationId = crypto.randomUUID();
          await enqueueRpc({
            id: postOperationId,
            name: "post_voucher_offline",
            args: { _operation_id: postOperationId, _id: voucherIdStable },
          });
        }
        toast.success("تعذر الاتصال؛ حُفظ السند محليًا للمزامنة");
        setVAmount("");
        setOpenVoucher(false);
        return;
      }
      toast.error(`تعذر حفظ السند: ${error.message}`);
      return;
    }
    if (post) {
      const postOperationId = crypto.randomUUID();
      const postArgs = { _operation_id: postOperationId, _id: voucherId };
      const { error: postError } = await supabase.rpc("post_voucher_offline", postArgs);
      if (postError) {
        if (/network|fetch|offline|failed/i.test(postError.message)) {
          await enqueueRpc({ id: postOperationId, name: "post_voucher_offline", args: postArgs });
          toast.success("تم حفظ السند؛ سيُرحّل تلقائيًا عند عودة الاتصال");
          setOpenVoucher(false);
          return;
        }
        toast.error(`حُفظ السند كمسودة، لكن تعذر ترحيله: ${postError.message}`);
        return;
      }
    }
    const { data, error: loadError } = await supabase
      .from("vouchers")
      .select("*")
      .eq("id", voucherId)
      .single();
    if (loadError) {
      toast.error(`تم حفظ السند لكن تعذر تحديث القائمة: ${loadError.message}`);
      return;
    }
    if (session?.user.id && vAttachments.length > 0) {
      await savePendingAttachments(
        session.user.id,
        "voucher",
        String(voucherId ?? voucherIdStable),
        vAttachments,
      );
    }
    setVouchers((items) => [mapVoucher(data), ...items.filter((item) => item.id !== data.id)]);
    toast.success(post ? "تم حفظ السند وترحيله ومزامنة رصيد العميل" : "تم حفظ السند كمسودة");
    setVAmount("");
    setVNotes("");
    setVPayee("");
    setVCustId("");
    setVAttachments([]);
    setOpenVoucher(false);
  };

  const savePlan = async (e: FormEvent) => {
    e.preventDefault();
    if (!pCustId || !pAmount || !pDate) {
      toast.error("جميع الحقول مطلوبة");
      return;
    }
    const operationId = crypto.randomUUID();
    const args = {
      _id: operationId,
      _customer_id: pCustId,
      _total_amount_yer: Number(pAmount),
      _installments_count: Number(pCount) || 3,
      _due_date: pDate,
    };
    const optimisticPlan: PaymentPlan = {
      id: operationId,
      customerId: pCustId,
      totalAmount: Number(pAmount),
      installmentsCount: Number(pCount) || 3,
      dueDate: pDate,
      status: "active",
    };
    const queuePlanOffline = async (message: string) => {
      await enqueueRpc({ id: operationId, name: "save_payment_plan", args });
      setPlans((items) => {
        const next = [optimisticPlan, ...items];
        if (session?.user.id) void savePrivateSnapshot(session.user.id, "payment-plans", next);
        return next;
      });
      toast.success(message);
      setPAmount("");
      setOpenPlan(false);
    };
    if (!navigator.onLine) {
      await queuePlanOffline("تم حفظ خطة السداد محليًا وستتم مزامنتها عند عودة الاتصال");
      return;
    }
    try {
      const { data, error } = await supabase.rpc("save_payment_plan", args);
      if (error || !data) {
        if (error && isTransientNetworkError(error)) {
          await queuePlanOffline("تعذر الاتصال؛ تم حفظ الخطة محليًا وستتم مزامنتها تلقائيًا");
          return;
        }
        toast.error(`تعذر إنشاء خطة السداد: ${error?.message || "استجابة غير صالحة"}`);
        return;
      }
      setPlans((items) => {
        const next = [mapPaymentPlan(data), ...items];
        if (session?.user.id) void savePrivateSnapshot(session.user.id, "payment-plans", next);
        return next;
      });
      toast.success("تم إنشاء خطة السداد بنجاح");
      setPAmount("");
      setOpenPlan(false);
    } catch (error) {
      if (isTransientNetworkError(error)) {
        await queuePlanOffline("تعذر الاتصال؛ تم حفظ الخطة محليًا وستتم مزامنتها تلقائيًا");
        return;
      }
      toast.error(
        `تعذر إنشاء خطة السداد: ${error instanceof Error ? error.message : "خطأ غير متوقع"}`,
      );
    }
  };

  const updatePlanStatus = async (planId: string, status: "active" | "completed" | "cancelled") => {
    if (!canAction("customers.manage")) {
      toast.error("ليس لديك صلاحية تعديل خطط السداد");
      return;
    }
    if (!navigator.onLine) {
      toast.error("تعديل حالة خطة السداد يتطلب الاتصال بالإنترنت");
      return;
    }
    try {
      const { data, error } = await supabase.rpc("update_payment_plan_status", {
        _id: planId,
        _status: status,
      });
      if (error || !data) {
        if (error && isTransientNetworkError(error)) {
          toast.error("تعذر الاتصال لتحديث حالة خطة السداد؛ حاول عند عودة الشبكة");
          return;
        }
        toast.error(`تعذر تحديث الخطة: ${error?.message || "استجابة غير صالحة"}`);
        return;
      }
      setPlans((items) => {
        const next = items.map((item) => (item.id === planId ? mapPaymentPlan(data) : item));
        if (session?.user.id) void savePrivateSnapshot(session.user.id, "payment-plans", next);
        return next;
      });
      toast.success(status === "completed" ? "تم إكمال خطة السداد" : "تم إلغاء خطة السداد");
    } catch (error) {
      if (isTransientNetworkError(error)) {
        toast.error("تعذر الاتصال لتحديث حالة خطة السداد؛ حاول عند عودة الشبكة");
        return;
      }
      toast.error(`تعذر تحديث الخطة: ${error instanceof Error ? error.message : "خطأ غير متوقع"}`);
    }
  };

  const deleteCust = async (id: string, custName: string) => {
    if (!canAction("customers.manage")) {
      toast.error("ليس لديك صلاحية أرشفة العملاء");
      return;
    }
    if (
      !(await confirmAction({
        title: `تأكيد أرشفة العميل ${custName}؟`,
        description: "سيتم إخفاء العميل من القائمة النشطة مع الاحتفاظ بسجله المالي.",
        confirmLabel: "أرشفة العميل",
        variant: "destructive",
      }))
    )
      return;
    const { error } = await supabase.rpc("archive_customer", { _id: id });
    if (error) {
      toast.error(`تعذر أرشفة العميل: ${error.message}`);
      return;
    }
    setCustomers((items) => items.filter((customer) => customer.id !== id));
    toast.success("تمت أرشفة العميل");
    if (selectedCustomer?.id === id) setSelectedCustomer(null);
  };

  async function postSavedVoucher(id: string) {
    if (!canAction("cash.manage")) {
      toast.error("ليس لديك صلاحية ترحيل السند");
      return;
    }
    const { error } = await supabase.rpc("post_voucher", { _id: id });
    if (error) {
      toast.error(`تعذر ترحيل السند: ${error.message}`);
      return;
    }
    const { data, error: loadError } = await supabase
      .from("vouchers")
      .select("*")
      .eq("id", id)
      .single();
    if (loadError) {
      toast.error(`تم ترحيل السند لكن تعذر تحديث القائمة: ${loadError.message}`);
      return;
    }
    setVouchers((items) => items.map((item) => (item.id === id ? mapVoucher(data) : item)));
    toast.success("تم ترحيل السند وتحديث رصيد العميل");
  }

  const targetVoucher = vouchers.find((row) => row.id === voucherTarget) ?? foundVoucher;
  const listedVouchers = voucherTarget ? (targetVoucher ? [targetVoucher] : []) : vouchers;
  const inactivityDays = settings?.inactive_customer_days ?? null;
  const filtered = useMemo(() => {
    const list = (
      customerTarget && foundCustomer && !customers.some((row) => row.id === customerTarget)
        ? [...customers, foundCustomer]
        : customers
    ).filter(
      (c) =>
        (!customerTarget || c.id === customerTarget) &&
        matchesSearch([c.name, c.phone, c.secondary_phone, c.address, c.code], q) &&
        (balanceFilter === "all" ||
          (balanceFilter === "due" && c.balance > 0) ||
          (balanceFilter === "over" &&
            c.customer_type === "credit" &&
            c.balance > c.credit_limit) ||
          (balanceFilter === "credit" && c.balance < 0)) &&
        (!inactiveOnly || isInactiveCustomer(c, inactivityDays)),
    );
    if (sortBy === "name") return [...list].sort((a, b) => a.name.localeCompare(b.name, "ar"));
    if (sortBy === "balance_desc") return [...list].sort((a, b) => b.balance - a.balance);
    if (sortBy === "balance_asc") return [...list].sort((a, b) => a.balance - b.balance);
    return list;
  }, [
    customers,
    customerTarget,
    foundCustomer,
    q,
    inactiveOnly,
    inactivityDays,
    balanceFilter,
    sortBy,
  ]);
  const directorySummary = useMemo(() => {
    let totalDue = 0;
    let totalCredit = 0;
    let overLimitCount = 0;
    for (const c of filtered) {
      if (c.balance > 0) totalDue += c.balance;
      else if (c.balance < 0) totalCredit += Math.abs(c.balance);
      if (c.customer_type === "credit" && c.balance > c.credit_limit) overLimitCount++;
    }
    return { totalDue, totalCredit, overLimitCount };
  }, [filtered]);
  const inactiveCustomers = customers.filter((customer) =>
    isInactiveCustomer(customer, inactivityDays),
  );

  async function setInactiveAlert(customerId: string, enabled: boolean) {
    const customer = customers.find((item) => item.id === customerId);
    if (!customer) return;
    const { error } = await supabase.rpc("save_customer", {
      _id: customer.id,
      _name: customer.name,
      _phone: customer.phone,
      _secondary_phone: customer.secondary_phone ?? "",
      _address: customer.address,
      _customer_type: customer.customer_type,
      _credit_limit_yer: customer.credit_limit,
      _inactive_alert_enabled: enabled,
    });
    if (error) {
      toast.error(`تعذر حفظ إعداد تنبيه العميل: ${error.message}`);
      return;
    }
    setCustomers((items) =>
      items.map((item) =>
        item.id === customerId ? { ...item, inactive_alert_enabled: enabled } : item,
      ),
    );
  }

  function printVoucher(v: Voucher, customerName: string, customerPhone?: string | null) {
    const win = window.open("", "_blank", "width=840,height=900");
    if (!win) {
      toast.error("تعذر فتح نافذة الطباعة؛ اسمح بالنوافذ المنبثقة لهذا الموقع");
      return;
    }
    const branding = extractDocumentBranding(settings);
    const isReceipt = v.type === "receipt";
    const statusLabel =
      v.status === "posted" ? "مرحّل" : v.status === "cancelled" ? "ملغى" : "مسودة";
    const html = renderBrandedA4DocumentHtml({
      title: isReceipt ? "سند قبض" : "سند صرف",
      number: v.id.slice(0, 8),
      statusLabel,
      accent: isReceipt ? "teal" : "crimson",
      branding,
      metaItems: [
        { label: isReceipt ? "استلمنا من" : "صرفنا إلى", value: v.payee || customerName },
        { label: "الحساب / العميل", value: customerName },
        { label: "الهاتف", value: customerPhone || "—" },
        { label: "التاريخ", value: v.at ? new Date(v.at).toLocaleString("ar-YE") : "—" },
        { label: "طريقة الدفع", value: v.method || "—" },
        { label: "العملة", value: v.currency || "YER" },
      ],
      columns: [
        { label: "البيان", align: "right" },
        { label: "طريقة الدفع", align: "center" },
        { label: "العملة", align: "center" },
        { label: "المبلغ", align: "left" },
      ],
      rows: [
        [
          v.notes?.trim() || (isReceipt ? "دفعة من الحساب" : "صرف مبلغ للعميل"),
          v.method || "—",
          v.currency || "YER",
          Number(v.amount).toFixed(2),
        ],
      ],
      totals: [
        {
          label: isReceipt ? "إجمالي المقبوض" : "إجمالي المصروف",
          value: `${Number(v.amount).toFixed(2)} ${v.currency || "YER"}`,
          highlight: true,
        },
      ],
      notes: v.notes || null,
      signatures: ["توقيع أمين الصندوق / المحاسب", isReceipt ? "توقيع المسلم" : "توقيع المستلم"],
    });
    win.document.write(html);
    win.document.close();
  }

  function sendWhatsApp(c: Customer, text: string) {
    const raw = (c.phone ?? "").replace(/[^\d+]/g, "");
    const digits = raw.startsWith("+") ? raw.slice(1) : raw;
    const normalized =
      digits && !digits.startsWith("967") && (digits.startsWith("0") || digits.length === 9)
        ? `967${digits.replace(/^0+/, "")}`
        : digits;
    const brandedText = buildDocumentShareText(
      `إشعار للعميل: ${c.name}`,
      [text],
      extractDocumentBranding(settings),
    );
    const url = buildWhatsAppUrl(brandedText, normalized);
    window.open(url, "_blank", "noopener,noreferrer");
    toast.success("تم فتح الواتساب للإرسال");
  }

  const TYPE_LABEL: Record<string, string> = {
    cash: "نقدي",
    credit: "آجل",
    wholesale: "جملة",
  };

  return (
    <AppShell title="إدارة العملاء والحسابات المالية (CRM & Credit)">
      <div className="space-y-5">
        <FinancePageHeader
          page="customers"
          title="العملاء والحسابات المالية"
          description="دليل العملاء والمديونيات وخطط السداد وسندات القبض والصرف."
          actions={
            <>
              <Button
                variant="outline"
                onClick={() => setOpenVoucher(true)}
                disabled={!canAction("cash.manage")}
                size="sm"
              >
                <Receipt className="size-4 me-2" /> سند جديد
              </Button>
              <Button onClick={openAddCustomer} disabled={!canAction("customers.manage")}>
                <UserPlus className="size-4 me-2" /> إضافة عميل
              </Button>
            </>
          }
        />

        {(customerTarget || voucherTarget) && (
          <div className="flex items-center justify-between gap-2 rounded-md border px-4 py-2">
            <p className="text-sm">
              {voucherTarget ? "السند المحدد من نتائج البحث" : "العميل المحدد من نتائج البحث"}
            </p>
            <Button asChild variant="outline" size="sm">
              <Link to="/customers">إزالة تصفية البحث</Link>
            </Button>
          </div>
        )}
        <Tabs
          defaultValue={voucherTarget ? "vouchers" : "directory"}
          dir="rtl"
          className="space-y-4"
        >
          <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-4 [&_button]:whitespace-normal">
            <TabsTrigger value="directory">دليل العملاء</TabsTrigger>
            <TabsTrigger value="crm">التحليل والمتابعة (CRM)</TabsTrigger>
            <TabsTrigger value="vouchers">سندات القبض والصرف</TabsTrigger>
            <TabsTrigger value="plans">خطط السداد</TabsTrigger>
          </TabsList>

          {/* Directory */}
          <TabsContent value="directory" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative min-w-0 flex-1 basis-60">
                <Search className="absolute start-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <Input
                  className="ps-10 h-10 bg-card"
                  aria-label="بحث في دليل العملاء"
                  placeholder="الاسم أو الهاتف أو الرمز أو العنوان…"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </div>
              <select
                aria-label="حالة رصيد العميل"
                className="h-10 rounded-md border bg-card px-3 text-sm"
                value={balanceFilter}
                onChange={(event) => setBalanceFilter(event.target.value)}
              >
                <option value="all">جميع الأرصدة</option>
                <option value="due">رصيد مستحق على العميل</option>
                <option value="over">متجاوز الحد الائتماني</option>
                <option value="credit">رصيد لصالح العميل</option>
              </select>
              <select
                aria-label="ترتيب دليل العملاء"
                className="h-10 rounded-md border bg-card px-3 text-sm"
                value={sortBy}
                onChange={(event) =>
                  updateGridPrefs((prev) => ({ ...prev, sortBy: event.target.value }))
                }
              >
                <option value="default">الترتيب الافتراضي</option>
                <option value="name">الاسم (أ-ي)</option>
                <option value="balance_desc">الأعلى مديونية</option>
                <option value="balance_asc">الأقل رصيداً</option>
              </select>
              {inactivityDays !== null && (
                <Button
                  variant={inactiveOnly ? "default" : "outline"}
                  size="sm"
                  onClick={() => setInactiveOnly((value) => !value)}
                >
                  غير النشطين: {inactiveCustomers.length}
                </Button>
              )}
            </div>

            <SavedFilterViews
              storageKey="customers"
              userId={session?.user?.id}
              currentFilters={{ q, balanceFilter, sortBy, inactiveOnly }}
              onApply={(f) => {
                if (f.q !== undefined) setQ(f.q as string);
                if (f.balanceFilter) setBalanceFilter(f.balanceFilter as string);
                if (f.sortBy) updateGridPrefs((prev) => ({ ...prev, sortBy: f.sortBy as string }));
                if (f.inactiveOnly !== undefined) setInactiveOnly(Boolean(f.inactiveOnly));
              }}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground tabular-nums">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span role="status">{filtered.length} عميل مطابق</span>
                <span>
                  مستحق على العملاء:{" "}
                  <strong className="text-foreground">
                    {formatMoney(directorySummary.totalDue)} ر.ي
                  </strong>
                </span>
                {directorySummary.totalCredit > 0 && (
                  <span>
                    أرصدة دائنة:{" "}
                    <strong className="text-success">
                      {formatMoney(directorySummary.totalCredit)} ر.ي
                    </strong>
                  </span>
                )}
                {directorySummary.overLimitCount > 0 && (
                  <span className="font-medium text-destructive">
                    متجاوز الحد: {directorySummary.overLimitCount}
                  </span>
                )}
              </div>
              {(q || balanceFilter !== "all" || inactiveOnly) && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7"
                  onClick={() => {
                    setQ("");
                    setBalanceFilter("all");
                    setInactiveOnly(false);
                  }}
                >
                  مسح تصفية الدليل
                </Button>
              )}
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filtered.map((c) => {
                const overLimit = c.customer_type === "credit" && c.balance > c.credit_limit;
                const inactive = isInactiveCustomer(c, inactivityDays);
                return (
                  <Card
                    key={c.id}
                    className="rounded-xl shadow-sm border hover:shadow-md transition-all group"
                  >
                    <CardHeader className="px-4 py-3">
                      <div className="flex justify-between items-start gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setInspectedCustomer(c)}
                              className="font-bold text-base truncate text-start transition-colors hover:text-primary"
                            >
                              {c.name}
                            </button>
                            {c.code && (
                              <Badge variant="outline" className="text-xs px-2 py-1">
                                {c.code}
                              </Badge>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground truncate">
                            {TYPE_LABEL[c.customer_type]}
                          </div>
                        </div>
                        <Badge
                          variant={overLimit ? "destructive" : inactive ? "secondary" : "secondary"}
                          className="text-xs px-2 py-1 shrink-0 tabular-nums"
                        >
                          {overLimit ? "متجاوز الحد" : inactive ? "غير نشط" : `رصيد: ${c.balance}`}
                        </Badge>
                      </div>
                      <div className="mt-3 space-y-1 text-xs text-muted-foreground">
                        <div className="flex items-center gap-1.5">
                          <Phone className="size-3.5" /> {c.phone}{" "}
                          {c.secondary_phone ? `· ${c.secondary_phone}` : ""}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <MapPin className="size-3.5" /> {c.address || "بدون عنوان"}
                        </div>
                        {inactive && <div className="font-semibold text-warning">عميل غير نشط</div>}
                        {c.customer_type === "credit" && (
                          <div>
                            سقف المديونية:{" "}
                            <span className="tabular-nums">{formatMoney(c.credit_limit)}</span>
                            {overLimit && (
                              <span className="text-destructive font-bold text-xs">
                                (متجاوز الحد!)
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </CardHeader>
                    <CardFooter className="border-t pt-3 px-4">
                      <div className="flex items-center justify-between gap-2 w-full">
                        {inactivityDays !== null && (
                          <label className="flex items-center gap-1 cursor-pointer">
                            <Checkbox
                              checked={c.inactive_alert_enabled !== false}
                              disabled={!canAction("customers.manage")}
                              onCheckedChange={(checked) =>
                                void setInactiveAlert(c.id, checked === true)
                              }
                            />
                            <span className="text-xs">تنبيه عدم النشاط</span>
                          </label>
                        )}
                        <div className="flex gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-8 p-1.5 text-muted-foreground hover:text-primary"
                            aria-label={`معاينة ${c.name}`}
                            title="بطاقة العميل السريعة"
                            onClick={() => setInspectedCustomer(c)}
                          >
                            <Eye className="size-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setSelectedCustomer(c)}
                            className="px-3"
                          >
                            كشف حساب
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-success p-1.5 size-8"
                            onClick={() =>
                              sendWhatsApp(
                                c,
                                `مرحباً بك يا ${c.name}، نود تذكيركم بأن رصيدكم الحالي هو ${formatMoney(c.balance)} ر.ي. شكراً لتعاملكم معنا (مكتبة ومحلات الإخوة).`,
                              )
                            }
                          >
                            <MessageSquare className="size-4 me-1" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-8 text-destructive p-1.5"
                            onClick={() => deleteCust(c.id, c.name)}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      </div>
                    </CardFooter>
                  </Card>
                );
              })}
              {filtered.length === 0 && (
                <div className="col-span-full p-12 text-center text-muted-foreground flex flex-col items-center gap-2">
                  <Users className="size-16 opacity-30" />
                  <p>لا توجد عملاء مطابقة للبحث</p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {q.trim() && canAction("customers.manage") && !customerTarget && (
                      <Button
                        size="sm"
                        onClick={() => {
                          setName(q.trim());
                          openAddCustomer();
                        }}
                      >
                        <UserPlus className="size-4 me-1.5" />
                        إضافة عميل باسم «{q.trim()}»
                      </Button>
                    )}
                    {q && (
                      <Button variant="outline" size="sm" onClick={() => setQ("")}>
                        مسح البحث
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </TabsContent>

          {/* CRM */}
          <TabsContent value="crm" className="space-y-4">
            <div className="rounded-xl bg-card shadow-card p-4">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg font-bold">
                  <Users className="size-5 text-primary" /> تحليل ومتابعة العملاء (CRM)
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <FinanceStat label="إجمالي العملاء" tone="primary" value={customers.length} />
                  <FinanceStat
                    label="عملاء عليهم مديونيات"
                    tone="warning"
                    value={customers.filter((c) => c.balance > 0).length}
                  />
                  <FinanceStat
                    label="متجاوزو سقف المديونية"
                    tone="destructive"
                    value={
                      customers.filter(
                        (c) => c.customer_type === "credit" && c.balance > c.credit_limit,
                      ).length
                    }
                  />
                  <FinanceStat
                    label="عملاء غير نشطين"
                    tone="primary"
                    value={inactiveCustomers.length}
                  />
                </div>
                {inactivityDays === null && (
                  <p className="mt-4 text-sm text-muted-foreground">
                    حدد فترة عدم النشاط من الإعدادات لتفعيل متابعة العملاء غير النشطين.
                  </p>
                )}
                <div className="mt-6 pt-6 border-t flex gap-2">
                  <Button
                    onClick={(): void => {
                      const overdueList = inactiveCustomers.filter(
                        (customer) => customer.inactive_alert_enabled !== false,
                      );
                      if (!overdueList.length) {
                        toast.error("لا يوجد عملاء غير نشطين يسمح تنبيههم");
                        return;
                      }
                      for (const c of overdueList) {
                        const message =
                          c.balance > 0
                            ? `مرحباً ${c.name}، نود تذكيركم بالرصيد المستحق ${formatMoney(c.balance)} ر.ي. يسعدنا تواصلكم.`
                            : `مرحباً ${c.name}، نفتقد زيارتكم ونسعد بخدمتكم من جديد.`;
                        sendWhatsApp(c, message);
                      }
                    }}
                    disabled={inactivityDays === null}
                    className="flex-1"
                  >
                    <Send className="size-4 me-2" /> تنبيه العملاء غير النشطين عبر واتساب
                  </Button>
                </div>
              </CardContent>
            </div>
            <DebtFollowUpPanel
              userId={session?.user.id}
              customers={customers}
              vouchers={vouchers}
              shopName={settings?.business_name || settings?.shop_name || "مخزوني ERP"}
              canReceipt={canAction("cash.manage")}
              onQuickReceipt={(c) => {
                setVType("receipt");
                setVCustId(c.id);
                setVAmount(c.balance > 0 ? String(c.balance) : "");
                setVNotes(`تحصيل دفعة من الحساب (${c.name})`);
                setOpenVoucher(true);
              }}
              onSendWhatsApp={(c, msg) => sendWhatsApp(c, msg)}
            />
            <LoyaltyDormancyPanel
              customers={customers}
              shopName={settings?.business_name || settings?.shop_name || "مخزوني ERP"}
              onSendWhatsApp={(c, msg) => sendWhatsApp(c, msg)}
            />
          </TabsContent>

          {/* Vouchers */}
          <TabsContent value="vouchers" className="space-y-4">
            <div className="rounded-xl bg-card shadow-card p-4">
              <CardHeader className="flex justify-between items-center">
                <CardTitle className="text-lg font-bold">سندات القبض والصرف الخزينة</CardTitle>
                <Button size="sm" onClick={() => setOpenVoucher(true)}>
                  <Receipt className="size-4 me-2" /> سند جديد
                </Button>
              </CardHeader>
              <CardContent>
                <div className="rounded-lg border divide-y text-sm overflow-hidden">
                  {listedVouchers.map((v) => {
                    const cust = customers.find((c) => c.id === v.customerId);
                    return (
                      <div
                        key={v.id}
                        className="p-4 flex justify-between items-center hover:bg-muted/50 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <Badge
                              variant={v.type === "receipt" ? "secondary" : "destructive"}
                              className="text-xs px-2 py-1"
                            >
                              {v.type === "receipt" ? "سند قبض" : "سند صرف"}
                            </Badge>
                            {v.status === "draft" && (
                              <Badge variant="outline" className="text-xs px-2 py-1">
                                مسودة
                              </Badge>
                            )}
                          </div>
                          <div className="font-semibold text-foreground truncate">
                            {cust?.name || v.payee || "غير محدد"}
                          </div>
                          <div className="text-xs text-muted-foreground">{v.method}</div>
                        </div>
                        <div className="text-start">
                          <div className="font-bold">
                            {v.amount} {v.currency}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {new Date(v.at).toLocaleString("ar")}
                          </div>
                        </div>
                        {v.status === "draft" && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!canAction("cash.manage")}
                            onClick={() => void postSavedVoucher(v.id)}
                          >
                            ترحيل
                          </Button>
                        )}
                      </div>
                    );
                  })}
                  {listedVouchers.length === 0 && (
                    <div className="p-8 text-center text-muted-foreground flex flex-col items-center gap-2">
                      <Receipt className="size-12 opacity-30" />
                      <p>لا توجد سندات مسجلة بعد</p>
                    </div>
                  )}
                </div>
              </CardContent>
            </div>
          </TabsContent>

          {/* Plans */}
          <TabsContent value="plans" className="space-y-4">
            <div className="rounded-xl bg-card shadow-card p-4">
              <CardHeader className="flex justify-between items-center">
                <CardTitle className="text-lg font-bold">خطط السداد وجدولة الديون</CardTitle>
                <Button size="sm" onClick={() => setOpenPlan(true)}>
                  <Calendar className="size-4 me-2" /> خطة جديدة
                </Button>
              </CardHeader>
              <CardContent>
                <div className="rounded-lg border divide-y text-sm overflow-hidden">
                  {plans.map((p) => {
                    const cust = customers.find((c) => c.id === p.customerId);
                    return (
                      <div
                        key={p.id}
                        className="p-4 flex justify-between items-center hover:bg-muted/50 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-foreground truncate">
                            {cust?.name || "عميل"}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            عدد الأقساط: {p.installmentsCount} · تاريخ الاستحقاق: {p.dueDate}
                          </div>
                        </div>
                        <div className="flex items-center gap-3 text-end">
                          <div>
                            <div className="font-bold text-foreground">
                              {formatMoney(p.totalAmount)}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {p.status === "active"
                                ? "نشطة"
                                : p.status === "overdue"
                                  ? "متأخرة"
                                  : p.status === "completed"
                                    ? "مكتملة"
                                    : "ملغاة"}
                            </div>
                          </div>
                          {(p.status === "active" || p.status === "overdue") && (
                            <div className="flex gap-1">
                              <Button
                                size="icon"
                                variant="ghost"
                                title="تحديد كمكتملة"
                                onClick={() => void updatePlanStatus(p.id, "completed")}
                              >
                                <CheckCircle2 className="size-4 text-success" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                title="إلغاء الخطة"
                                onClick={() => void updatePlanStatus(p.id, "cancelled")}
                              >
                                <Trash2 className="size-4 text-destructive" />
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {plans.length === 0 && (
                    <div className="p-8 text-center text-muted-foreground flex flex-col items-center gap-2">
                      <Calendar className="size-12 opacity-30" />
                      <p>لا توجد خطط سداد نشطة</p>
                    </div>
                  )}
                </div>
              </CardContent>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      {/* Add Customer Dialog (modern Dialog component) */}
      <Dialog open={openAdd} onOpenChange={setOpenAdd}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>إضافة عميل جديد</DialogTitle>
            <DialogDescription>
              أضف بيانات العميل الأساسية ورقم الهاتف وسقف المديونية.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={saveCustomer}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !savingCustomer) {
                e.preventDefault();
                e.currentTarget.requestSubmit();
              }
            }}
            className="space-y-4 p-4"
          >
            <div className="space-y-1">
              <Label>اسم العميل *</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="اسم العميل الكامل"
                required
              />
            </div>
            <div className="space-y-1">
              <Label>الرمز الخاص للعميل (اختياري)</Label>
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="مثال: C-1001"
                dir="ltr"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <Label>رقم الهاتف الأساسي *</Label>
                  <ContactPickerButton
                    label="استيراد"
                    onPick={(picked) => {
                      setPhone(picked.phone);
                      if (picked.name && !name.trim()) setName(picked.name);
                    }}
                  />
                </div>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="777123456"
                  required
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <Label>رقم هاتف ثانوي</Label>
                  <ContactPickerButton
                    label="استيراد"
                    onPick={(picked) => {
                      setSecPhone(picked.phone);
                    }}
                  />
                </div>
                <Input
                  value={secPhone}
                  onChange={(e) => setSecPhone(e.target.value)}
                  placeholder="اختياري"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>العنوان</Label>
              <Input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="المدينة - الشارع"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>طبيعة العميل</Label>
                <Select value={type} onValueChange={(value) => setType(value as typeof type)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="credit">آجل</SelectItem>
                    <SelectItem value="cash">نقدي</SelectItem>
                    <SelectItem value="wholesale">جملة</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>سقف المديونية (ر.ي)</Label>
                <Input
                  type="number"
                  value={limit}
                  onChange={(e) => setLimit(e.target.value)}
                  placeholder="500000"
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpenAdd(false)}>
                إلغاء
              </Button>
              <Button type="submit" disabled={savingCustomer}>
                حفظ العميل
                <kbd className="ms-1.5 hidden rounded border border-primary-foreground/30 px-1 text-[10px] font-mono sm:inline">
                  Ctrl+Enter
                </kbd>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Voucher Dialog */}
      <Dialog open={openVoucher} onOpenChange={setOpenVoucher}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>سند قبض / صرف جديد</DialogTitle>
            <DialogDescription>
              سند مالية لتسجيل القبض أو الصرف وترحيل رصيد العميل.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void saveVoucher(true);
            }}
            onKeyDown={(event) => {
              if (
                (event.ctrlKey || event.metaKey) &&
                event.key === "Enter" &&
                canAction("cash.manage")
              ) {
                event.preventDefault();
                event.currentTarget.requestSubmit();
              }
            }}
            className="space-y-4 p-4"
          >
            <div className="space-y-1">
              <Label>نوع السند</Label>
              <Select value={vType} onValueChange={(value) => setVType(value as typeof vType)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="receipt">سند قبض (قبض دفعة من عميل)</SelectItem>
                  <SelectItem value="payment">سند صرف (صرف مصروفات)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>العميل {vType === "payment" ? "(اختياري للمصروفات)" : "*"}</Label>
              <div className="flex items-end gap-2">
                <div className="flex-1 min-w-0">
                  <Select
                    value={vCustId || "__none__"}
                    onValueChange={(value) => setVCustId(value === "__none__" ? "" : value)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="اختر العميل" />
                    </SelectTrigger>
                    <SelectContent>
                      {vType === "payment" && (
                        <SelectItem value="__none__">مصروف عام / مورد</SelectItem>
                      )}
                      {customers.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name} (رصيد: {c.balance})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  type="button"
                  size="icon"
                  onClick={() => {
                    setVoucherPendingCustomerId("pending");
                    setOpenVoucher(false);
                    setOpenAdd(true);
                  }}
                  aria-label="إضافة عميل جديد"
                  title="إضافة عميل جديد"
                >
                  <UserPlus className="size-5" />
                </Button>
              </div>
            </div>
            {vType === "payment" && !vCustId && (
              <div className="space-y-1">
                <Label htmlFor="voucher-payee">المستفيد / جهة الصرف *</Label>
                <Input
                  id="voucher-payee"
                  value={vPayee}
                  onChange={(event) => setVPayee(event.target.value)}
                  required
                />
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>المبلغ *</Label>
                <Input
                  type="number"
                  step="any"
                  value={vAmount}
                  onChange={(e) => setVAmount(e.target.value)}
                  placeholder="0.00"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>العملة</Label>
                <Select value={vCurr} onValueChange={setVCurr}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {currencies
                      .filter((currency) => currency.active)
                      .map((currency) => (
                        <SelectItem key={currency.code} value={currency.code}>
                          {currency.name} ({currency.code})
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>طريقة الدفع</Label>
              <Select value={vMethod} onValueChange={setVMethod}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="نقدي YER">نقدي</SelectItem>
                  <SelectItem value="شبكة">شبكة</SelectItem>
                  <SelectItem value="آجل">آجل</SelectItem>
                  {walletOptions.map((w) => (
                    <SelectItem key={w.id} value={w.name}>
                      {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>ملاحظات / البيان</Label>
              <Input
                value={vNotes}
                onChange={(e) => setVNotes(e.target.value)}
                placeholder="البيان التفصيلي"
              />
            </div>
            <DocumentAttachmentsPanel
              entityType="voucher"
              pending={vAttachments}
              onPendingChange={setVAttachments}
              title="صورة السند / إيصال التحويل (اختياري)"
              compact
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpenVoucher(false)}>
                إلغاء
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!canAction("cash.manage")}
                onClick={() => void saveVoucher(false)}
              >
                حفظ كمسودة
              </Button>
              <Button type="submit" disabled={!canAction("cash.manage")}>
                حفظ وترحيل السند
                <kbd className="ms-1.5 hidden rounded border border-primary-foreground/30 px-1 text-[10px] font-mono sm:inline">
                  Ctrl+Enter
                </kbd>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Plan Dialog */}
      <Dialog open={openPlan} onOpenChange={setOpenPlan}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>إنشاء خطة سداد مخصصة</DialogTitle>
            <DialogDescription>جدولة دين العميل على أقساط مع تاريخ استحقاق.</DialogDescription>
          </DialogHeader>
          <form onSubmit={savePlan} className="space-y-4 p-4">
            <div className="space-y-1">
              <Label>العميل</Label>
              <Select value={pCustId} onValueChange={setPCustId}>
                <SelectTrigger>
                  <SelectValue placeholder="اختر العميل" />
                </SelectTrigger>
                <SelectContent>
                  {customers.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>المبلغ الإجمالي المستحق *</Label>
              <Input
                type="number"
                value={pAmount}
                onChange={(e) => setPAmount(e.target.value)}
                placeholder="100000"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>عدد الأقساط</Label>
                <Input
                  type="number"
                  value={pCount}
                  onChange={(e) => setPCount(e.target.value)}
                  placeholder="3"
                />
              </div>
              <div className="space-y-1">
                <Label>تاريخ استحقاق القسط الأول *</Label>
                <Input
                  type="date"
                  value={pDate}
                  onChange={(e) => setPDate(e.target.value)}
                  required
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpenPlan(false)}>
                إلغاء
              </Button>
              <Button type="submit">حفظ الخطة</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Statement Dialog */}
      {selectedCustomer && (
        <Dialog open={true} onOpenChange={() => setSelectedCustomer(null)}>
          <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-xl">{selectedCustomer.name}</DialogTitle>
              <DialogDescription>
                {selectedCustomer.phone} · {selectedCustomer.address}
              </DialogDescription>
            </DialogHeader>
            <div className="p-4 space-y-4">
              <div className="grid sm:grid-cols-2 gap-3 bg-muted p-4 rounded-xl">
                <div>
                  <div className="text-xs text-muted-foreground">الرصيد الحالي</div>
                  <div className="text-2xl font-bold text-primary">
                    {formatMoney(selectedCustomer.balance)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">سقف المديونية</div>
                  <div className="text-2xl font-bold">
                    {formatMoney(selectedCustomer.credit_limit)}
                  </div>
                </div>
              </div>
              <div className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">
                ميزة الولاء غير مفعّلة في هذه النسخة، ولن تُظهر نقاطًا وهمية للعميل.
              </div>
              <div className="space-y-2">
                <h4 className="font-semibold text-sm">سجل العمليات وكشف الحساب</h4>
                <div className="rounded-lg border divide-y text-sm">
                  <div className="p-3 flex justify-between items-center text-muted-foreground">
                    <span>رصيد افتتاح الحساب</span>
                    <span>{formatMoney(0)}</span>
                  </div>
                  {vouchers
                    .filter((v) => v.customerId === selectedCustomer.id && v.status === "posted")
                    .map((v) => (
                      <div
                        key={v.id}
                        className="p-3 flex justify-between items-center gap-2 hover:bg-muted/50 transition-colors"
                      >
                        <span className="min-w-0 flex-1">
                          {v.type === "receipt" ? "سند قبض" : "سند صرف"} ({v.notes || v.method})
                        </span>
                        <span
                          className={
                            v.type === "receipt"
                              ? "text-success font-bold tabular-nums"
                              : "text-destructive font-bold tabular-nums"
                          }
                        >
                          {v.type === "receipt" ? `-${v.amount}` : `+${v.amount}`} {v.currency}
                        </span>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="size-7 shrink-0"
                          aria-label={`طباعة ${v.type === "receipt" ? "سند القبض" : "سند الصرف"}`}
                          title="طباعة السند"
                          onClick={() =>
                            printVoucher(v, selectedCustomer.name, selectedCustomer.phone)
                          }
                        >
                          <Printer className="size-3.5" />
                        </Button>
                      </div>
                    ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-4 border-t">
                <Button
                  variant="outline"
                  onClick={() =>
                    sendWhatsApp(
                      selectedCustomer,
                      `كشف حساب العميل ${selectedCustomer.name}: الرصيد الحالي هو ${formatMoney(selectedCustomer.balance)} ر.ي. (مكتبة ومحلات الإخوة).`,
                    )
                  }
                >
                  <MessageSquare className="size-4 me-1.5" /> إرسال كشف الحساب واتساب
                </Button>
                <Button variant="outline" onClick={() => setSelectedCustomer(null)}>
                  إغلاق
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
      {/* Quick Customer Inspector Sheet */}
      <Sheet
        open={Boolean(inspectedCustomer)}
        onOpenChange={(open) => !open && setInspectedCustomer(null)}
      >
        <SheetContent side="left" className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{inspectedCustomer?.name}</SheetTitle>
            <SheetDescription>
              {inspectedCustomer?.phone}
              {inspectedCustomer?.address ? ` · ${inspectedCustomer.address}` : ""}
            </SheetDescription>
          </SheetHeader>
          {inspectedCustomer && (
            <div className="mt-4 space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border bg-muted/30 p-3">
                <div>
                  <div className="text-xs text-muted-foreground">الرصيد الحالي</div>
                  <div className="text-xl font-bold text-primary tabular-nums">
                    {formatMoney(inspectedCustomer.balance)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">سقف المديونية</div>
                  <div className="text-xl font-bold tabular-nums">
                    {formatMoney(inspectedCustomer.credit_limit)}
                  </div>
                </div>
                {inspectedCustomer.customer_type === "credit" &&
                  inspectedCustomer.credit_limit > 0 && (
                    <div className="col-span-2 space-y-1 border-t border-border/60 pt-2">
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>استغلال السقف الائتماني</span>
                        <span className="tabular-nums">
                          {Math.min(
                            100,
                            Math.max(
                              0,
                              Math.round(
                                (inspectedCustomer.balance / inspectedCustomer.credit_limit) * 100,
                              ),
                            ),
                          )}
                          %
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className={`h-full transition-all ${
                            inspectedCustomer.balance > inspectedCustomer.credit_limit
                              ? "bg-destructive"
                              : "bg-primary"
                          }`}
                          style={{
                            width: `${Math.min(100, Math.max(0, (inspectedCustomer.balance / inspectedCustomer.credit_limit) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}
              </div>

              {canReadSales && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold">آخر الفواتير</h4>
                    {customerInvoices.length > 0 && (
                      <Link
                        to="/documents_review"
                        search={{ tab: "sales" }}
                        className="text-xs text-primary hover:underline"
                      >
                        مراجعة الفواتير
                      </Link>
                    )}
                  </div>
                  {loadingCustomerInvoices ? (
                    <div className="rounded-lg border p-3 text-xs text-muted-foreground">
                      جارٍ تحميل آخر الفواتير…
                    </div>
                  ) : customerInvoices.length === 0 ? (
                    <div className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
                      لا توجد فواتير مسجلة لهذا العميل.
                    </div>
                  ) : (
                    <div className="divide-y rounded-lg border border-border overflow-hidden text-xs">
                      {customerInvoices.map((inv) => (
                        <div key={inv.id} className="flex items-center justify-between px-3 py-2">
                          <div>
                            <div className="font-semibold">#{inv.display_number || inv.number}</div>
                            <div className="text-muted-foreground tabular-nums">
                              {inv.document_date} · {inv.status}
                            </div>
                          </div>
                          <span className="font-bold tabular-nums">
                            {formatMoney(inv.total_yer)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <h4 className="font-bold">آخر السندات</h4>
                {vouchers.filter((v) => v.customerId === inspectedCustomer.id).length === 0 ? (
                  <div className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
                    لا توجد سندات مسجلة لهذا العميل.
                  </div>
                ) : (
                  <div className="divide-y rounded-lg border border-border overflow-hidden text-xs">
                    {vouchers
                      .filter((v) => v.customerId === inspectedCustomer.id)
                      .slice(0, 5)
                      .map((v) => (
                        <div
                          key={v.id}
                          className="flex items-center justify-between gap-2 px-3 py-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold">
                              {v.type === "receipt" ? "سند قبض" : "سند صرف"}
                            </div>
                            <div className="text-muted-foreground">{v.method}</div>
                          </div>
                          <span
                            className={`font-bold tabular-nums ${
                              v.type === "receipt" ? "text-success" : "text-destructive"
                            }`}
                          >
                            {v.amount} {v.currency}
                          </span>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="size-7 shrink-0"
                            aria-label={`طباعة ${v.type === "receipt" ? "سند القبض" : "سند الصرف"}`}
                            title="طباعة السند"
                            onClick={() =>
                              printVoucher(v, inspectedCustomer.name, inspectedCustomer.phone)
                            }
                          >
                            <Printer className="size-3.5" />
                          </Button>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {/* Collection Follow-up Notes & Reminders */}
              <CustomerCollectionLog
                customerId={inspectedCustomer.id}
                customerName={inspectedCustomer.name}
                customerPhone={inspectedCustomer.phone}
                customerBalance={inspectedCustomer.balance}
              />

              <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                <Button
                  size="sm"
                  disabled={!canAction("cash.manage")}
                  onClick={() => {
                    const target = inspectedCustomer;
                    setInspectedCustomer(null);
                    setVType("receipt");
                    setVCustId(target.id);
                    setOpenVoucher(true);
                  }}
                >
                  <Receipt className="size-3.5 me-1.5" />
                  تحصيل سند قبض
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const target = inspectedCustomer;
                    setInspectedCustomer(null);
                    setSelectedCustomer(target);
                  }}
                >
                  <FileText className="size-3.5 me-1.5" />
                  ملخص الحركات
                </Button>
                {canReadStatement && (
                  <Button asChild size="sm" variant="outline">
                    <Link
                      to="/accounting/customer-statement"
                      search={{ customerId: inspectedCustomer.id }}
                    >
                      <FileSpreadsheet className="size-3.5 me-1.5" />
                      كشف الحساب الكامل
                      <ArrowUpLeft className="size-3.5 ms-1" />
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

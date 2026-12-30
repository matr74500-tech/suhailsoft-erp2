import { useConfirmDialog } from "@/components/ConfirmDialog";
import { useState, useEffect, useMemo, useCallback } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Search,
  Plus,
  Trash2,
  Edit,
  Eye,
  UserPlus,
  Phone,
  Mail,
  MapPin,
  CreditCard,
  DollarSign,
  TrendingUp,
  TrendingDown,
  Activity,
  MoreHorizontal,
  Filter,
  Download,
  Upload,
  ChevronLeft,
  ChevronRight,
  Loader2,
  X,
  Check,
  AlertTriangle,
  Clock,
  History,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { ContactPickerButton } from "@/components/ContactPickerButton";
import { useAuth } from "@/lib/use-auth";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn, errorMessage } from "@/lib/utils";
import { formatNumber } from "@/lib/arabic";
import { enqueueRpc } from "@/lib/offline/rpc-queue";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  offlineActionMessage,
  readOfflineSnapshot,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";

export const Route = createFileRoute("/sales/customers")({
  head: () => ({
    meta: [
      { title: "إدارة العملاء | نظام المخزون الذكي" },
      { name: "description", content: "إدارة بيانات العملاء والرصيد والحد الائتماني" },

      { property: "og:title", content: "إدارة العملاء | نظام المخزون الذكي" },
      { property: "og:description", content: "إدارة بيانات العملاء والرصيد والحد الائتماني" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SalesCustomersPage,
});

type Customer = Tables<"customers">;
type SalesRep = Tables<"sales_representatives">;
type SalesInvoice = Tables<"sales_invoices">;

const CUSTOMER_TYPES = [
  { value: "retail", label: "تجزئة" },
  { value: "wholesale", label: "جملة" },
  { value: "corporate", label: "شركات" },
  { value: "government", label: "جهات حكومية" },
] as const;

function SalesCustomersPage() {
  const { canAction, session } = useAuth();
  const user = session?.user;
  const { confirmAction, confirmDialog } = useConfirmDialog();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [reps, setReps] = useState<SalesRep[]>([]);
  const [invoices, setInvoices] = useState<SalesInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [totalCount, setTotalCount] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [viewingCustomer, setViewingCustomer] = useState<Customer | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const formState = {
    name: "",
    phone: "",
    secondary_phone: "",
    email: "",
    address: "",
    customer_type: "retail" as "retail" | "wholesale" | "corporate" | "government",
    credit_limit_yer: 0,
    balance_yer: 0,
    tax_number: "",
    commercial_register: "",
    sales_rep_id: "",
    notes: "",
    active: true,
  };
  const [form, setForm] = useState(formState);

  const loadData = useCallback(async () => {
    const userId = user?.id;
    const cached = await readOfflineSnapshot<{
      customers: Customer[];
      reps: SalesRep[];
      totalCount: number;
    }>(userId, "sales-customers-page");
    if (cached) {
      const q = searchQuery.trim().toLowerCase();
      const filtered = cached.customers.filter((c) => {
        if (q && !c.name.toLowerCase().includes(q)) return false;
        if (filterStatus !== "all" && c.active !== (filterStatus === "active")) return false;
        if (filterType !== "all" && c.customer_type !== filterType) return false;
        return true;
      });
      setCustomers(filtered);
      setTotalCount(filtered.length);
      setReps(cached.reps);
      setLoading(false);
    } else {
      setLoading(true);
    }
    if (isBrowserOffline()) {
      setLoading(false);
      return;
    }
    try {
      let customerQuery = supabase
        .from("customers")
        .select("*", { count: "exact" })
        .ilike("name", `%${searchQuery}%`);
      if (filterStatus !== "all")
        customerQuery = customerQuery.eq("active", filterStatus === "active");
      if (filterType !== "all") customerQuery = customerQuery.eq("customer_type", filterType);
      const [c, r] = await Promise.all([
        customerQuery.order("name").range((page - 1) * pageSize, page * pageSize - 1),
        supabase.from("sales_representatives").select("*").eq("active", true).order("name"),
      ]);
      if (!c.error && !r.error) {
        const nextCustomers = c.data ?? [];
        const nextReps = r.data ?? [];
        setCustomers(nextCustomers);
        setTotalCount(c.count ?? 0);
        setReps(nextReps);
        if (!searchQuery.trim() && filterStatus === "all" && filterType === "all" && page === 1) {
          void writeOfflineSnapshot(userId, "sales-customers-page", {
            customers: nextCustomers,
            reps: nextReps,
            totalCount: c.count ?? 0,
          });
        }
      }
    } catch {
      // Keep hydrated offline snapshot when network throws.
    } finally {
      setLoading(false);
    }
  }, [searchQuery, filterType, filterStatus, page, pageSize, user?.id]);

  useEffect(() => {
    void loadData();
    const onOnline = () => void loadData();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [loadData]);

  const filteredCustomers = useMemo(() => customers, [customers]);

  const stats = useMemo(
    () => ({
      total: customers.length,
      active: customers.filter((c) => c.active).length,
      withBalance: customers.filter((c) => (c.balance_yer || 0) > 0).length,
      overLimit: customers.filter((c) => (c.balance_yer || 0) > (c.credit_limit_yer || 0)).length,
      totalBalance: customers.reduce((s, c) => s + (c.balance_yer || 0), 0),
      totalCredit: customers.reduce((s, c) => s + (c.credit_limit_yer || 0), 0),
    }),
    [customers],
  );

  function resetForm() {
    setForm(formState);
    setEditingCustomer(null);
  }

  function openCreate() {
    resetForm();
    setShowForm(true);
  }
  function openEdit(c: Customer) {
    setEditingCustomer(c);
    setForm(c as typeof formState);
    setShowForm(true);
  }
  function openView(c: Customer) {
    setViewingCustomer(c);
    void loadInvoicesForCustomer(c.id);
  }

  async function loadInvoicesForCustomer(customerId: string) {
    const cacheKey = `sales-customer-invoices:${customerId}`;
    const cached = await readOfflineSnapshot<SalesInvoice[]>(user?.id, cacheKey);
    if (cached) setInvoices(cached);
    if (isBrowserOffline()) return;
    try {
      const { data, error } = await supabase
        .from("sales_invoices")
        .select("*")
        .eq("customer_id", customerId)
        .order("created_at", { ascending: false })
        .limit(20);
      if (!error) {
        const next = data ?? [];
        setInvoices(next);
        void writeOfflineSnapshot(user?.id, cacheKey, next);
      }
    } catch {
      // Keep cached invoices offline.
    }
  }

  async function saveCustomer() {
    if (!form.name.trim()) {
      toast.error("الاسم مطلوب");
      return;
    }
    setIsSaving(true);
    try {
      // Customers are saved through the permission-checked operation; map this form onto the fields it stores.
      const creditLimit = Number(form.credit_limit_yer) || 0;
      const customerType =
        form.customer_type === "wholesale" ? "wholesale" : creditLimit > 0 ? "credit" : "cash";
      const customerId = editingCustomer?.id ?? crypto.randomUUID();
      const args = {
        _id: customerId,
        _name: form.name.trim(),
        _phone: form.phone ?? "",
        _secondary_phone: form.secondary_phone ?? "",
        _address: form.address ?? "",
        _customer_type: customerType,
        _credit_limit_yer: creditLimit,
        _inactive_alert_enabled: true,
      };
      if (isBrowserOffline()) {
        await enqueueRpc({
          id: crypto.randomUUID(),
          name: "save_customer_offline",
          args: {
            _id: customerId,
            _record: {
              name: args._name,
              phone: args._phone,
              secondary_phone: args._secondary_phone,
              address: args._address,
              customer_type: args._customer_type,
              credit_limit_yer: args._credit_limit_yer,
              inactive_alert_enabled: true,
            },
          },
        });
        toast.success("تم حفظ العميل محلياً وستتم مزامنته عند عودة الاتصال");
        setShowForm(false);
        return;
      }
      const { error } = await supabase.rpc("save_customer", {
        ...args,
        _id: editingCustomer?.id ?? null,
      } as never);
      if (error) {
        if (isOfflineNetworkError(error)) {
          await enqueueRpc({
            id: crypto.randomUUID(),
            name: "save_customer_offline",
            args: {
              _id: customerId,
              _record: {
                name: args._name,
                phone: args._phone,
                secondary_phone: args._secondary_phone,
                address: args._address,
                customer_type: args._customer_type,
                credit_limit_yer: args._credit_limit_yer,
                inactive_alert_enabled: true,
              },
            },
          });
          toast.success("تعذر الاتصال؛ تم حفظ العميل محلياً للمزامنة التلقائية");
          setShowForm(false);
          return;
        }
        throw new Error(error.message);
      }
      toast.success(editingCustomer ? "تم تحديث العميل" : "تم إضافة العميل");
      setShowForm(false);
      void loadData();
    } catch (e: unknown) {
      toast.error(errorMessage(e));
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteCustomer(id: string) {
    if (
      !(await confirmAction({
        title: "تعطيل العميل؟",
        description: "سيتم أرشفة العميل وإخفاؤه من القائمة النشطة.",
        confirmLabel: "تأكيد التعطيل",
        variant: "destructive",
      }))
    )
      return;
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("تعطيل العميل"));
      return;
    }
    try {
      const { error } = await supabase.rpc("archive_customer", { _id: id });
      if (error) throw new Error(error.message);
      toast.success("تم تعطيل العميل");
      void loadData();
    } catch (e: unknown) {
      toast.error(
        isOfflineNetworkError(e) ? offlineActionMessage("تعطيل العميل") : errorMessage(e),
      );
    }
  }

  function getBalanceColor(balance: number, limit: number) {
    if (balance > limit && limit > 0) return "text-destructive";
    if (balance > 0) return "text-success";
    return "text-muted-foreground";
  }

  const totalPages = Math.ceil(totalCount / pageSize);

  return (
    <AppShell>
      <div className="h-full flex flex-col">
        <header className="sticky top-0 z-10 bg-card border-b p-4 flex flex-wrap items-center gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-bold text-2xl">إدارة العملاء</h1>
            <Badge variant="secondary">الكل: {stats.total}</Badge>
            <Badge className="bg-success-soft text-success">نشط: {stats.active}</Badge>
            <Badge className="bg-info-soft text-info">بمديونية: {stats.withBalance}</Badge>
            {stats.overLimit > 0 && (
              <Badge className="bg-danger-soft text-destructive">فوق الحد: {stats.overLimit}</Badge>
            )}
          </div>
          <div className="flex-1" />
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 text-sm text-muted-foreground">
              <DollarSign className="h-4 w-4" /> رصيد كلي: {formatNumber(stats.totalBalance)}
              <Separator className="h-4 mx-2" />
              <CreditCard className="h-4 w-4" /> حد ائتماني: {formatNumber(stats.totalCredit)}
            </div>
            <Button onClick={openCreate} className="bg-primary text-primary-foreground">
              <UserPlus className="h-4 w-4 me-1" /> عميل جديد
            </Button>
          </div>
        </header>

        <main className="flex-1 overflow-auto p-4">
          {/* Stats Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">إجمالي العملاء</p>
                    <p className="text-2xl font-bold">{stats.total}</p>
                  </div>
                  <Users className="h-8 w-8 text-muted-foreground" />
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">العملاء النشطون</p>
                    <p className="text-2xl font-bold text-success tabular-nums">{stats.active}</p>
                  </div>
                  <Activity className="h-8 w-8 text-success" />
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">إجمالي المديونية</p>
                    <p className="text-2xl font-bold text-primary tabular-nums">
                      {formatNumber(stats.totalBalance)}
                    </p>
                  </div>
                  <DollarSign className="h-8 w-8 text-primary" />
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">إجمالي الحد الائتماني</p>
                    <p className="text-2xl font-bold text-info tabular-nums">
                      {formatNumber(stats.totalCredit)}
                    </p>
                  </div>
                  <CreditCard className="h-8 w-8 text-info" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Filters */}
          <Card className="mb-4">
            <CardContent className="p-4">
              <div className="flex flex-wrap items-center gap-4">
                <div className="relative flex-1 min-w-[250px] max-w-md">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="بحث بالاسم، الهاتف، الإيميل..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pe-10"
                  />
                </div>
                <Select value={filterType} onValueChange={setFilterType}>
                  <SelectTrigger className="w-40">
                    <SelectValue placeholder="النوع" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">الكل</SelectItem>
                    {CUSTOMER_TYPES.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={filterStatus} onValueChange={setFilterStatus}>
                  <SelectTrigger className="w-36">
                    <SelectValue placeholder="الحالة" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">الكل</SelectItem>
                    <SelectItem value="active">نشط</SelectItem>
                    <SelectItem value="inactive">غير نشط</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          {/* Table */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                قائمة العملاء ({totalCount})
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      /* export */
                    }}
                  >
                    <Download className="h-4 w-4 me-1" /> تصدير
                  </Button>
                </div>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10">#</TableHead>
                      <TableHead>الاسم</TableHead>
                      <TableHead className="w-36">الهاتف</TableHead>
                      <TableHead className="w-36">النوع</TableHead>
                      <TableHead className="w-36">المديونية</TableHead>
                      <TableHead className="w-36">الحد الائتماني</TableHead>
                      <TableHead className="w-28">المندوب</TableHead>
                      <TableHead className="w-24">الحالة</TableHead>
                      <TableHead className="w-48">إجراءات</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loading ? (
                      <TableRow>
                        <TableCell colSpan={9} className="text-center py-8">
                          <Loader2 className="h-8 w-8 animate-spin mx-auto" />
                        </TableCell>
                      </TableRow>
                    ) : filteredCustomers.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                          لا توجد عملاء
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredCustomers.map((c, idx) => (
                        <TableRow key={c.id}>
                          <TableCell className="font-medium">
                            {(page - 1) * pageSize + idx + 1}
                          </TableCell>
                          <TableCell className="font-medium">{c.name}</TableCell>
                          <TableCell>
                            <div className="text-sm">{c.phone || "-"}</div>
                            {c.secondary_phone && (
                              <div className="text-xs text-muted-foreground">
                                {c.secondary_phone}
                              </div>
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge variant="secondary">
                              {CUSTOMER_TYPES.find((t) => t.value === c.customer_type)?.label ||
                                c.customer_type}
                            </Badge>
                          </TableCell>
                          <TableCell
                            className={cn(
                              "font-medium",
                              getBalanceColor(c.balance_yer || 0, c.credit_limit_yer || 0),
                            )}
                          >
                            {formatNumber(c.balance_yer || 0)}
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {formatNumber(c.credit_limit_yer || 0)}
                          </TableCell>
                          <TableCell className="text-sm">
                            {reps.find((r) => r.id === c.sales_rep_id)?.name || "-"}
                          </TableCell>
                          <TableCell>
                            <Badge
                              className={
                                c.active
                                  ? "bg-success-soft text-success"
                                  : "bg-muted text-muted-foreground"
                              }
                            >
                              {c.active ? "نشط" : "غير نشط"}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => openView(c)}
                                title="عرض"
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => openEdit(c)}
                                title="تعديل"
                              >
                                <Edit className="h-4 w-4" />
                              </Button>
                              {!c.active && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() =>
                                    supabase
                                      .rpc("restore_customer", { _id: c.id })
                                      .then(({ error }) => {
                                        if (error) toast.error(error.message);
                                        else {
                                          toast.success("تم تفعيل العميل");
                                          loadData();
                                        }
                                      })
                                  }
                                  title="تفعيل"
                                >
                                  <Check className="h-4 w-4 text-success" />
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => deleteCustomer(c.id)}
                                title="حذف/تعطيل"
                                className="text-destructive"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell colSpan={9} className="flex items-center justify-between">
                        <div className="text-sm text-muted-foreground">
                          إجمالي {totalCount} عميل
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setPage((p) => Math.max(1, p - 1))}
                            disabled={page === 1}
                          >
                            <ChevronLeft className="h-4 w-4" />
                          </Button>
                          <span className="px-2">
                            صفحة {page} من {totalPages}
                          </span>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                            disabled={page === totalPages}
                          >
                            <ChevronRight className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            </CardContent>
          </Card>
        </main>
      </div>

      {/* Create/Edit Form */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="flex max-w-2xl max-h-[min(88dvh,calc(100dvh-1.5rem))] flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="shrink-0 border-b px-5 py-4">
            <DialogTitle>{editingCustomer ? "تعديل عميل" : "عميل جديد"}</DialogTitle>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-4">
                <Label>الاسم *</Label>
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="اسم العميل"
                />
                <div className="flex items-center justify-between gap-2">
                  <Label>الهاتف *</Label>
                  <ContactPickerButton
                    label="استيراد"
                    onPick={(picked) =>
                      setForm({
                        ...form,
                        phone: picked.phone,
                        ...(picked.name && !form.name.trim() ? { name: picked.name } : {}),
                      })
                    }
                  />
                </div>
                <Input
                  type="tel"
                  dir="ltr"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="077xxxxxxx"
                />
                <div className="flex items-center justify-between gap-2">
                  <Label>هاتف ثانوي</Label>
                  <ContactPickerButton
                    label="استيراد"
                    onPick={(picked) => setForm({ ...form, secondary_phone: picked.phone })}
                  />
                </div>
                <Input
                  type="tel"
                  dir="ltr"
                  value={form.secondary_phone}
                  onChange={(e) => setForm({ ...form, secondary_phone: e.target.value })}
                />
                <Label>الإيميل</Label>
                <Input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="email@domain.com"
                />
                <Label>العنوان</Label>
                <Input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="العنوان الكامل"
                />
                <Label>النوع</Label>
                <Select
                  value={form.customer_type}
                  onValueChange={(v) =>
                    setForm({ ...form, customer_type: v as (typeof formState)["customer_type"] })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CUSTOMER_TYPES.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-4">
                <Label>الحد الائتماني (ر.ي)</Label>
                <Input
                  type="number"
                  step="1000"
                  value={form.credit_limit_yer}
                  onChange={(e) =>
                    setForm({ ...form, credit_limit_yer: Number(e.target.value) || 0 })
                  }
                  placeholder="0"
                />
                <Label>الرصيد الحالي (ر.ي)</Label>
                <Input
                  type="number"
                  step="100"
                  value={form.balance_yer}
                  onChange={(e) => setForm({ ...form, balance_yer: Number(e.target.value) || 0 })}
                  placeholder="0"
                />
                <Label>الرقم الضريبي</Label>
                <Input
                  value={form.tax_number}
                  onChange={(e) => setForm({ ...form, tax_number: e.target.value })}
                />
                <Label>السجل التجاري</Label>
                <Input
                  value={form.commercial_register}
                  onChange={(e) => setForm({ ...form, commercial_register: e.target.value })}
                />
                <Label>المندوب</Label>
                <Select
                  value={form.sales_rep_id}
                  onValueChange={(v) => setForm({ ...form, sales_rep_id: v })}
                >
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
                <Label>الحالة</Label>
                <Select
                  value={form.active.toString()}
                  onValueChange={(v) => setForm({ ...form, active: v === "true" })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">نشط</SelectItem>
                    <SelectItem value="false">غير نشط</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="col-span-2 space-y-2">
                <Label>ملاحظات</Label>
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  rows={3}
                  className="w-full border rounded p-2"
                  placeholder="ملاحظات داخلية..."
                />
              </div>
            </div>
          </div>
          <DialogFooter className="shrink-0 border-t px-5 py-3">
            <Button variant="outline" onClick={() => setShowForm(false)}>
              إلغاء
            </Button>
            <Button onClick={saveCustomer} disabled={isSaving}>
              {isSaving ? <Loader2 className="h-4 w-4 animate-spin me-1" /> : "حفظ"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View Customer Details */}
      <Dialog open={!!viewingCustomer} onOpenChange={(v) => !v && setViewingCustomer(null)}>
        <DialogContent className="flex max-w-3xl max-h-[min(88dvh,calc(100dvh-1.5rem))] flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="shrink-0 border-b px-5 py-4">
            <DialogTitle>تفاصيل العميل: {viewingCustomer?.name}</DialogTitle>
          </DialogHeader>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
              <div>
                <p className="text-muted-foreground">الهاتف</p>
                <p className="font-medium">{viewingCustomer?.phone}</p>
              </div>
              <div>
                <p className="text-muted-foreground">النوع</p>
                <p className="font-medium">
                  {CUSTOMER_TYPES.find((t) => t.value === viewingCustomer?.customer_type)?.label}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">المديونية</p>
                <p
                  className={cn(
                    "font-bold",
                    getBalanceColor(
                      viewingCustomer?.balance_yer || 0,
                      viewingCustomer?.credit_limit_yer || 0,
                    ),
                  )}
                >
                  {formatNumber(viewingCustomer?.balance_yer || 0)}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">الحد الائتماني</p>
                <p className="font-medium">
                  {formatNumber(viewingCustomer?.credit_limit_yer || 0)}
                </p>
              </div>
            </div>
            <Separator />
            <div className="flex items-center justify-between">
              <h3 className="font-medium">الفواتير الأخيرة</h3>
              <Badge variant="secondary">{invoices.length}</Badge>
            </div>
            <div className="max-h-64 overflow-y-auto space-y-1">
              {invoices.length === 0 ? (
                <p className="text-center text-muted-foreground py-4">لا توجد فواتير</p>
              ) : (
                invoices.map((inv) => (
                  <div key={inv.id} className="flex items-center justify-between p-2 border-b">
                    <div>
                      <span className="font-medium">#${inv.number}</span>{" "}
                      <span className="text-sm text-muted-foreground me-2">
                        ${formatNumber(inv.total_yer || 0)}
                      </span>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {new Date(inv.created_at).toLocaleString("ar-SA")}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setViewingCustomer(null)}>
              إغلاق
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </AppShell>
  );
}

/**
 * assistant-dashboard.tsx
 * مكون واجهة المساعد المجاني (Free Assistant).
 * يعرض ملخص المهام التلقائية ويساعد في متابعة العملاء والمخزون.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Textarea } from "@/components/ui/textarea";
import { AssistantChat } from "@/components/AssistantChat";
import { buildWhatsAppUrl } from "@/lib/share";
import { errorMessage } from "@/lib/utils";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Mail,
  Phone,
  RotateCcw,
  Truck,
  AlertCircle,
  AlertTriangle,
  Clock,
  Users,
  FileText,
  RefreshCw,
  Loader2,
  Send,
  DollarSign,
  ShoppingCart,
  BarChart3,
} from "lucide-react";
import {
  getOverdueCustomers,
  getCustomerBalances,
  getLowStockItems,
  getStagnantItems,
  getExpiringItems,
  getDailyReportSummary,
  getWeeklyReportSummary,
  buildCustomerOfferMessage,
  buildOverdueReminderMessage,
  buildLowStockAlertMessage,
  getShopName,
  getShopPhone,
  type OverdueCustomer,
  type BalanceCustomer,
  type LowStockItem,
  type StagnantItem,
  type ExpiringItem,
  type DailyReportSummary,
  type WeeklyReportSummary,
} from "@/lib/assistant";
import { toast } from "sonner";
import { formatNumber, formatCurrency } from "@/lib/arabic";

type AssistantTab =
  "overview" | "overdue" | "balances" | "low-stock" | "stagnant" | "expiring" | "reports";

const TAB_LABELS: Record<AssistantTab, { label: string; icon: string }> = {
  overview: { label: "نظرة عامة", icon: "BarChart3" },
  overdue: { label: "استحقاقات للمراجعة", icon: "AlertCircle" },
  balances: { label: "أرصدة العملاء", icon: "Users" },
  "low-stock": { label: "الأصناف الناقصة", icon: "Warning" },
  stagnant: { label: "الأصناف الراكدة", icon: "Clock" },
  expiring: { label: "قريبة من الانتهاء", icon: "RotateCcw" },
  reports: { label: "التقارير", icon: "FileText" },
};

export function AssistantDashboard() {
  const [activeTab, setActiveTab] = useState<AssistantTab>("overview");
  const [loading, setLoading] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [shopName, setShopName] = useState("");
  const [overviewError, setOverviewError] = useState("");
  const [reportsError, setReportsError] = useState("");
  const [draftMessage, setDraftMessage] = useState("");
  const [offerPercent, setOfferPercent] = useState("10");
  const [draftPhone, setDraftPhone] = useState("");

  // Overview data
  const [balanceCustomers, setBalanceCustomers] = useState<BalanceCustomer[]>([]);
  const [overdueCustomers, setOverdueCustomers] = useState<OverdueCustomer[]>([]);
  const [lowStockItems, setLowStockItems] = useState<LowStockItem[]>([]);
  const [stagnantItems, setStagnantItems] = useState<StagnantItem[]>([]);
  const [expiringItems, setExpiringItems] = useState<ExpiringItem[]>([]);

  // Reports data
  const [dailyReport, setDailyReport] = useState<DailyReportSummary | null>(null);
  const [weeklyReport, setWeeklyReport] = useState<WeeklyReportSummary | null>(null);

  // Overdue filters
  const [overdueSearch, setOverdueSearch] = useState("");
  const [stagnantDays, setStagnantDays] = useState(90);
  const [expiringDays, setExpiringDays] = useState(30);

  // Send dialog state
  const [sendDialog, setSendDialog] = useState<{
    type: "offer" | "overdue" | "stock";
    item: BalanceCustomer | LowStockItem | null;
  } | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const [overdue, balances, lowStock, stagnant, expiring, shop] = await Promise.allSettled([
        getOverdueCustomers(true),
        getCustomerBalances(true),
        getLowStockItems(true),
        getStagnantItems(stagnantDays, true),
        getExpiringItems(expiringDays, true),
        getShopName(),
      ]);
      if (overdue.status === "fulfilled") setOverdueCustomers(overdue.value);
      if (balances.status === "fulfilled") setBalanceCustomers(balances.value);
      if (lowStock.status === "fulfilled") setLowStockItems(lowStock.value);
      if (stagnant.status === "fulfilled") setStagnantItems(stagnant.value);
      if (expiring.status === "fulfilled") setExpiringItems(expiring.value);
      if (shop.status === "fulfilled") setShopName(shop.value);
      const failures = [overdue, balances, lowStock, stagnant, expiring].flatMap((result) =>
        result.status === "rejected" ? [errorMessage(result.reason)] : [],
      );
      setOverviewError(failures.join("؛ "));
    } finally {
      setInitialized(true);
      setLoading(false);
    }
  }, [stagnantDays, expiringDays]);

  const loadReports = useCallback(async () => {
    try {
      const [daily, weekly] = await Promise.all([
        getDailyReportSummary(undefined, true),
        getWeeklyReportSummary(true),
      ]);
      setDailyReport(daily);
      setWeeklyReport(weekly);
      setReportsError("");
    } catch (error) {
      setReportsError(errorMessage(error));
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (activeTab === "reports") {
      void loadReports();
    }
  }, [activeTab, loadReports]);

  const filteredOverdue = useMemo(() => {
    const term = overdueSearch.trim().toLowerCase();
    if (!term) return overdueCustomers;
    return overdueCustomers.filter(
      (c) =>
        c.name.toLowerCase().includes(term) ||
        (c.phone && c.phone.includes(term)) ||
        (c.email && c.email.toLowerCase().includes(term)),
    );
  }, [overdueCustomers, overdueSearch]);

  const handleSendOffer = (customer: BalanceCustomer) => {
    setOfferPercent("10");
    setDraftPhone(customer.phone ?? "");
    setDraftMessage(
      buildCustomerOfferMessage({
        customerName: customer.name,
        shopName: shopName || "متجري",
        discountPercent: 10,
      }),
    );
    setSendDialog({ type: "offer", item: customer });
  };

  const handleSendOverdueReminder = (customer: BalanceCustomer) => {
    setDraftPhone(customer.phone ?? "");
    setDraftMessage(
      buildOverdueReminderMessage({
        customerName: customer.name,
        shopName: shopName || "متجري",
        balanceYer: customer.balanceYer,
        daysOverdue: 0,
      }),
    );
    setSendDialog({ type: "overdue", item: customer });
  };

  const handleSendStockAlert = async (item: LowStockItem) => {
    setDraftPhone((await getShopPhone()) ?? "");
    setDraftMessage(
      buildLowStockAlertMessage({
        shopName: shopName || "متجري",
        itemsCount: 1,
        shortageItems: [{ name: item.name, shortage: item.shortage }],
      }),
    );
    setSendDialog({ type: "stock", item });
  };

  const handleSendSelected = () => {
    if (!draftPhone.trim() || !draftMessage.trim()) {
      toast.error("أدخل رقم الهاتف ونص الرسالة");
      return;
    }
    try {
      window.open(buildWhatsAppUrl(draftMessage, draftPhone), "_blank", "noopener,noreferrer");
      setSendDialog(null);
    } catch (error) {
      toast.error(`تعذر فتح واتساب: ${errorMessage(error)}`);
    }
  };

  if (loading && !initialized) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <div className="flex flex-col items-center gap-2 text-muted-foreground">
          <Loader2 className="h-8 w-8 animate-spin" />
          <p>جاري تحميل بيانات المساعد...</p>
        </div>
      </div>
    );
  }

  const stats = [
    {
      label: "عملاء للمراجعة",
      value: overdueCustomers.length,
      icon: AlertCircle,
      color: "text-destructive",
      bg: "bg-destructive/10",
      border: "border-destructive/20",
    },
    {
      label: "الأصناف الناقصة",
      value: lowStockItems.length,
      icon: AlertTriangle,
      color: "text-warning",
      bg: "bg-warning/10",
      border: "border-warning/20",
    },
    {
      label: "الأصناف الراكدة",
      value: stagnantItems.length,
      icon: Clock,
      color: "text-secondary",
      bg: "bg-secondary/10",
      border: "border-secondary/20",
    },
    {
      label: "قريبة من الانتهاء",
      value: expiringItems.length,
      icon: RotateCcw,
      color: "text-warning",
      bg: "bg-warning/10",
      border: "border-warning/20",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">المساعد التجاري المجاني</h1>
          <p className="text-muted-foreground">
            مساعد ذكي مجاني لمتابعة العملاء والمخزون، إرسال العروض، والتقارير التلقائية. لا يتطلب أي
            خدمات خارجية مدفوعة.
          </p>
        </div>
        <Button
          onClick={() => void loadOverview()}
          disabled={loading}
          className="flex items-center gap-2"
        >
          <RefreshCw className="size-4" /> تحديث البيانات
        </Button>
      </div>

      {/* Stats cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <Card key={stat.label} className={stat.bg}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">{stat.label}</CardTitle>
              <stat.icon className={`size-5 ${stat.color}`} />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold tabular-nums dir-ltr">
                {overviewError ? "—" : formatNumber(stat.value)}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {overviewError && (
        <p role="alert" className="rounded-md border border-destructive p-3 text-destructive">
          تعذّر تحديث بيانات المساعد: {overviewError}. قد تكون البيانات المعروضة قديمة؛ أعد
          المحاولة.
        </p>
      )}

      <Dialog
        open={sendDialog !== null}
        onOpenChange={(open) => {
          if (!open) setSendDialog(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>مراجعة رسالة واتساب</DialogTitle>
            <DialogDescription>راجع الرقم والرسالة قبل فتح واتساب.</DialogDescription>
          </DialogHeader>
          <Label htmlFor="assistant-phone">رقم الهاتف</Label>
          <Input
            id="assistant-phone"
            value={draftPhone}
            onChange={(event) => setDraftPhone(event.target.value)}
          />
          {sendDialog?.type === "offer" && sendDialog.item && "balanceYer" in sendDialog.item && (
            <div className="space-y-2">
              <Label htmlFor="assistant-discount">نسبة الخصم %</Label>
              <div className="flex gap-2">
                <Input
                  id="assistant-discount"
                  type="number"
                  min="0"
                  max="100"
                  value={offerPercent}
                  onChange={(event) => setOfferPercent(event.target.value)}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const discount = Number(offerPercent);
                    if (
                      offerPercent.trim() === "" ||
                      !Number.isFinite(discount) ||
                      discount < 0 ||
                      discount > 100
                    ) {
                      toast.error("أدخل نسبة بين 0 و100");
                      return;
                    }
                    const customer = sendDialog.item as BalanceCustomer;
                    setDraftMessage(
                      buildCustomerOfferMessage({
                        customerName: customer.name,
                        shopName: shopName || "متجري",
                        discountPercent: discount,
                      }),
                    );
                  }}
                >
                  تحديث نص العرض
                </Button>
              </div>
            </div>
          )}
          <Label htmlFor="assistant-message">الرسالة</Label>
          <Textarea
            id="assistant-message"
            rows={7}
            value={draftMessage}
            onChange={(event) => setDraftMessage(event.target.value)}
          />
          <DialogFooter>
            <Button type="button" onClick={handleSendSelected}>
              فتح واتساب
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AssistantChat />

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as AssistantTab)}>
        <TabsList className="grid h-auto w-full grid-cols-2 sm:grid-cols-3 lg:grid-cols-7">
          {(Object.keys(TAB_LABELS) as AssistantTab[]).map((tab) => {
            const labelInfo = TAB_LABELS[tab];
            const isActive = activeTab === tab;
            return (
              <TabsTrigger
                key={tab}
                value={tab}
                className="flex flex-col items-center gap-1 px-2 py-3 text-sm"
              >
                {isActive ? <div className="w-3 h-3 rounded-full bg-primary" /> : null}
                <span className={isActive ? "font-semibold text-primary" : "text-muted-foreground"}>
                  {labelInfo.label}
                </span>
              </TabsTrigger>
            );
          })}
        </TabsList>

        {/* Overview Tab */}
        <TabsContent value="overview" className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {stats.map((stat) => {
              const countMap: Record<string, number> = {
                "عملاء للمراجعة": overdueCustomers.length,
                "الأصناف الناقصة": lowStockItems.length,
                "الأصناف الراكدة": stagnantItems.length,
                "قريبة من الانتهاء": expiringItems.length,
              };
              return (
                <Card key={stat.label} className={stat.bg}>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">{stat.label}</CardTitle>
                    <stat.icon className={`size-5 ${stat.color}`} />
                  </CardHeader>
                  <CardContent>
                    <div className="text-3xl font-bold tabular-nums dir-ltr">
                      {overviewError ? "—" : formatNumber(countMap[stat.label] ?? 0)}
                    </div>
                  </CardContent>
                  <CardFooter>
                    <Button
                      size="sm"
                      onClick={() => {
                        const tabMap: Record<string, AssistantTab> = {
                          "عملاء للمراجعة": "overdue",
                          "الأصناف الناقصة": "low-stock",
                          "الأصناف الراكدة": "stagnant",
                          "قريبة من الانتهاء": "expiring",
                        };
                        setActiveTab(tabMap[stat.label] ?? "overview");
                      }}
                    >
                      عرض التفاصيل
                    </Button>
                  </CardFooter>
                </Card>
              );
            })}
          </div>

          <div className="grid gap-4">
            {overdueCustomers.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <AlertCircle className="size-4 text-destructive" />
                    عملاء متأخرون في السداد يحتاجون متابعة
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-right text-muted-foreground border-b">
                          <th className="p-2">العميل</th>
                          <th className="p-2 dir-ltr tabular-nums">الرصيد</th>
                          <th className="p-2 dir-ltr tabular-nums">أيام منذ الاستحقاق</th>
                          <th className="p-2">الإجراء</th>
                        </tr>
                      </thead>
                      <tbody>
                        {overdueCustomers.slice(0, 5).map((customer) => (
                          <tr key={customer.id} className="border-b last:border-0">
                            <td className="p-2">
                              <div className="font-medium">{customer.name}</div>
                              <div className="text-xs text-muted-foreground">
                                {customer.phone ?? "بدون هاتف"}
                              </div>
                            </td>
                            <td className="p-2 dir-ltr tabular-nums text-destructive font-medium">
                              {formatCurrency(customer.balanceYer)}
                            </td>
                            <td className="p-2 dir-ltr tabular-nums">{customer.daysOverdue} يوم</td>
                            <td className="p-2">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleSendOverdueReminder(customer)}
                              >
                                إرسال تذكير
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {overdueCustomers.length > 5 && (
                    <div className="pt-2 text-right text-sm text-muted-foreground">
                      واعرض {overdueCustomers.length - 5} عملاء إضافيون في التبويب أدناه
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {lowStockItems.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <AlertTriangle className="size-4 text-warning" />
                    أصناف ناقصة تحتاج إعادة طلب
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-right text-muted-foreground border-b">
                          <th className="p-2">الصنف</th>
                          <th className="p-2 dir-ltr tabular-nums">المتاح</th>
                          <th className="p-2 dir-ltr tabular-nums">الحد الأدنى</th>
                          <th className="p-2 dir-ltr tabular-nums">الناقص</th>
                          <th className="p-2">الإجراء</th>
                        </tr>
                      </thead>
                      <tbody>
                        {lowStockItems.slice(0, 5).map((item) => (
                          <tr
                            key={`${item.id}:${item.warehouseId}`}
                            className="border-b last:border-0"
                          >
                            <td className="p-2">
                              <div className="font-medium">{item.name}</div>
                              <div className="text-xs text-muted-foreground">
                                {item.warehouseName ?? "بدون مستودع"}
                              </div>
                            </td>
                            <td className="p-2 dir-ltr tabular-nums">
                              {formatNumber(item.currentQty)}
                            </td>
                            <td className="p-2 dir-ltr tabular-nums">
                              {formatNumber(item.reorderLevel)}
                            </td>
                            <td className="p-2 dir-ltr tabular-nums text-destructive font-medium">
                              {formatNumber(item.shortage)}
                            </td>
                            <td className="p-2">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => void handleSendStockAlert(item)}
                              >
                                إرسال تنبيه
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {lowStockItems.length > 5 && (
                    <div className="pt-2 text-right text-sm text-muted-foreground">
                      واعرض {lowStockItems.length - 5} أصناف إضافية في التبويب أدناه
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        </TabsContent>

        {/* Overdue Customers Tab */}
        <TabsContent value="overdue" className="space-y-4">
          <p className="rounded-md bg-muted p-3 text-sm">
            تعرض القائمة فواتير تجاوز تاريخ استحقاقها وكانت غير مكتملة السداد عند البيع. رصيد العميل
            المعروض إجمالي رصيده؛ قد تكون التحصيلات والمرتجعات اللاحقة غير مرتبطة بالفاتورة. راجع
            التسويات قبل الإرسال. الفواتير دون تاريخ استحقاق لا تظهر هنا.
          </p>
          <div className="flex items-center justify-between">
            <div className="relative flex-1 min-w-56">
              <Phone className="absolute right-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <Input
                value={overdueSearch}
                onChange={(e) => setOverdueSearch(e.target.value)}
                placeholder="بحث باسم العميل أو الهاتف أو البريد"
                className="pr-9"
              />
            </div>
            <Badge variant="secondary">{filteredOverdue.length} عميل للمراجعة</Badge>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="p-2">العميل</th>
                  <th className="p-2 dir-ltr tabular-nums">إجمالي رصيد العميل</th>
                  <th className="p-2 dir-ltr tabular-nums">سقف المديونية</th>
                  <th className="p-2 dir-ltr tabular-nums">أيام منذ الاستحقاق</th>
                  <th className="p-2">أقدم استحقاق</th>
                  <th className="p-2">الهاتف</th>
                  <th className="p-2">الإجراء</th>
                </tr>
              </thead>
              <tbody>
                {filteredOverdue.map((customer) => (
                  <tr key={customer.id} className="border-b last:border-0">
                    <td className="p-2 font-medium">{customer.name}</td>
                    <td className="p-2 dir-ltr tabular-nums text-destructive font-medium">
                      {formatCurrency(customer.balanceYer)}
                    </td>
                    <td className="p-2 dir-ltr tabular-nums">
                      {formatCurrency(customer.creditLimitYer)}
                    </td>
                    <td className="p-2 dir-ltr tabular-nums">{customer.daysOverdue} يوم</td>
                    <td className="p-2 text-xs text-muted-foreground">{customer.oldestDueDate}</td>
                    <td className="p-2 text-xs text-muted-foreground">{customer.phone ?? "—"}</td>
                    <td className="p-2">
                      <Button size="sm" onClick={() => handleSendOverdueReminder(customer)}>
                        إرسال تذكير واتساب
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => handleSendOffer(customer)}>
                        إعداد عرض
                      </Button>
                    </td>
                  </tr>
                ))}
                {filteredOverdue.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-muted-foreground">
                      لا توجد فواتير تجاوزت استحقاقها للمراجعة
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="balances" className="space-y-4">
          <p className="text-sm text-muted-foreground">
            أرصدة العملاء الموجبة، بما فيها الأرصدة التي لا يتوفر لها تاريخ استحقاق. راجع كشف العميل
            قبل إرسال أي تذكير.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right border-b">
                  <th className="p-2">العميل</th>
                  <th className="p-2">إجمالي الرصيد</th>
                  <th className="p-2">آخر بيع</th>
                  <th className="p-2">الإجراءات</th>
                </tr>
              </thead>
              <tbody>
                {balanceCustomers.map((customer) => (
                  <tr key={customer.id} className="border-b">
                    <td className="p-2">{customer.name}</td>
                    <td className="p-2">{formatCurrency(customer.balanceYer)}</td>
                    <td className="p-2">{customer.lastSaleAt ?? "—"}</td>
                    <td className="p-2">
                      <div className="flex flex-wrap gap-1">
                        <Button size="sm" onClick={() => handleSendOverdueReminder(customer)}>
                          إعداد تذكير
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleSendOffer(customer)}
                        >
                          إعداد عرض
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {balanceCustomers.length === 0 && (
                  <tr>
                    <td colSpan={4} className="p-8 text-center">
                      {overviewError ? "تعذّر التحقق من الأرصدة" : "لا توجد أرصدة موجبة"}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {/* Low Stock Tab */}
        <TabsContent value="low-stock" className="space-y-4">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="p-2">الصنف</th>
                  <th className="p-2 dir-ltr tabular-nums">المتاح</th>
                  <th className="p-2 dir-ltr tabular-nums">الحد الأدنى</th>
                  <th className="p-2 dir-ltr tabular-nums">الناقص</th>
                  <th className="p-2">المستودع</th>
                  <th className="p-2">الإجراء</th>
                </tr>
              </thead>
              <tbody>
                {lowStockItems.map((item) => (
                  <tr key={`${item.id}:${item.warehouseId}`} className="border-b last:border-0">
                    <td className="p-2 font-medium">{item.name}</td>
                    <td className="p-2 dir-ltr tabular-nums">{formatNumber(item.currentQty)}</td>
                    <td className="p-2 dir-ltr tabular-nums">{formatNumber(item.reorderLevel)}</td>
                    <td className="p-2 dir-ltr tabular-nums text-destructive font-medium">
                      {formatNumber(item.shortage)}
                    </td>
                    <td className="p-2 text-sm text-muted-foreground">
                      {item.warehouseName ?? "—"}
                    </td>
                    <td className="p-2">
                      <Button size="sm" onClick={() => void handleSendStockAlert(item)}>
                        إرسال تنبيه واتساب
                      </Button>
                    </td>
                  </tr>
                ))}
                {lowStockItems.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-muted-foreground">
                      لا توجد أصناف ناقصة في المخزون
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {/* Stagnant Stock Tab */}
        <TabsContent value="stagnant" className="space-y-4">
          <div className="flex items-center justify-between mb-3">
            <Label>عدد الأيام التي يعتبر بعدها الصنف راكداً:</Label>
            <Select
              value={String(stagnantDays)}
              onValueChange={(v) => {
                setStagnantDays(Number(v));
              }}
            >
              <SelectTrigger className="w-24">
                <SelectValue placeholder="90" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="30">30 يوماً</SelectItem>
                <SelectItem value="60">60 يوماً</SelectItem>
                <SelectItem value="90">90 يوماً</SelectItem>
                <SelectItem value="180">180 يوماً</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="p-2">الصنف</th>
                  <th className="p-2 dir-ltr tabular-nums">الكمية الحالية</th>
                  <th className="p-2 dir-ltr tabular-nums">أيام الركود</th>
                  <th className="p-2">آخر حركة</th>
                  <th className="p-2">المستودع</th>
                  <th className="p-2">الإجراء</th>
                </tr>
              </thead>
              <tbody>
                {stagnantItems.map((item) => (
                  <tr key={`${item.id}:${item.warehouseId}`} className="border-b last:border-0">
                    <td className="p-2 font-medium">{item.name}</td>
                    <td className="p-2 dir-ltr tabular-nums">{formatNumber(item.currentQty)}</td>
                    <td className="p-2 dir-ltr tabular-nums text-warning font-medium">
                      {item.daysStagnant} يوم
                    </td>
                    <td className="p-2 text-xs text-muted-foreground">
                      {item.lastMovementAt ?? "—"}
                    </td>
                    <td className="p-2 text-sm text-muted-foreground">
                      {item.warehouseName ?? "—"}
                    </td>
                    <td className="p-2">
                      <Button size="sm" variant="outline" asChild>
                        <Link to="/inventory" search={{ q: item.code || item.name }}>
                          مراجعة الصنف
                        </Link>
                      </Button>
                    </td>
                  </tr>
                ))}
                {stagnantItems.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-muted-foreground">
                      لا توجد أصناف راكدة في المخزون
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {/* Expiring Stock Tab */}
        <TabsContent value="expiring" className="space-y-4">
          <div className="flex items-center justify-between mb-3">
            <Label>عدد الأيام التي تعتبر فيها الصنف قريباً من الانتهاء:</Label>
            <Select
              value={String(expiringDays)}
              onValueChange={(v) => {
                setExpiringDays(Number(v));
              }}
            >
              <SelectTrigger className="w-24">
                <SelectValue placeholder="30" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="7">7 أيام</SelectItem>
                <SelectItem value="15">15 يوماً</SelectItem>
                <SelectItem value="30">30 يوماً</SelectItem>
                <SelectItem value="60">60 يوماً</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="p-2">الصنف</th>
                  <th className="p-2">تاريخ انتهاء الصلاحية</th>
                  <th className="p-2 dir-ltr tabular-nums">الأيام المتبقية</th>
                  <th className="p-2 dir-ltr tabular-nums">الكمية الحالية</th>
                  <th className="p-2">المستودع</th>
                  <th className="p-2">الإجراء</th>
                </tr>
              </thead>
              <tbody>
                {expiringItems.map((item) => (
                  <tr key={`${item.id}:${item.warehouseId}`} className="border-b last:border-0">
                    <td className="p-2 font-medium">{item.name}</td>
                    <td className="p-2 text-sm text-muted-foreground">{item.expiryDate ?? "—"}</td>
                    <td className="p-2 dir-ltr tabular-nums text-destructive font-medium">
                      {item.daysUntilExpiry} يوم
                    </td>
                    <td className="p-2 dir-ltr tabular-nums">{formatNumber(item.currentQty)}</td>
                    <td className="p-2 text-sm text-muted-foreground">
                      {item.warehouseName ?? "—"}
                    </td>
                    <td className="p-2">
                      <Button size="sm" variant="outline" asChild>
                        <Link to="/inventory" search={{ q: item.code || item.name }}>
                          مراجعة الصنف
                        </Link>
                      </Button>
                    </td>
                  </tr>
                ))}
                {expiringItems.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-muted-foreground">
                      لا توجد أصناف قريبة من انتهاء الصلاحية
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {/* Reports Tab */}
        <TabsContent value="reports" className="space-y-6">
          {reportsError && (
            <p role="alert" className="rounded-md border border-destructive p-3 text-destructive">
              تعذّر تحديث التقارير: {reportsError}. قد تكون البيانات المعروضة قديمة.
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader>
                <CardTitle>مبيعات اليوم</CardTitle>
                <CardDescription>حسب تاريخ المستند والفرع المحدد</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {dailyReport ? (
                  <div className="space-y-2">
                    <div className="flex justify-between">
                      <span className="text-sm text-muted-foreground">إجمالي المبيعات</span>
                      <span className="font-bold dir-ltr tabular-nums">
                        {formatCurrency(dailyReport.totalSales)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm text-muted-foreground">عدد الفواتير</span>
                      <span className="font-bold dir-ltr tabular-nums">
                        {formatNumber(dailyReport.totalInvoices)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm text-muted-foreground">متوسط الفاتورة</span>
                      <span className="font-bold dir-ltr tabular-nums">
                        {formatCurrency(dailyReport.avgInvoiceValue)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm text-muted-foreground">
                        العملاء الذين اشتروا اليوم
                      </span>
                      <span className="font-bold dir-ltr tabular-nums">
                        {formatNumber(dailyReport.newCustomers)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="text-center text-muted-foreground">
                    انقر على علامة التبويب لتحميل التقرير
                  </div>
                )}
              </CardContent>
              <CardFooter>
                <Button size="sm" onClick={() => void loadReports()}>
                  تحديث التقرير
                </Button>
              </CardFooter>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>الأسبوع الحالي</CardTitle>
                <CardDescription>حسب تاريخ المستند؛ من الاثنين إلى الأحد</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {weeklyReport && Array.isArray(weeklyReport) === false ? (
                  <div className="space-y-2">
                    <div className="flex justify-between">
                      <span className="text-sm text-muted-foreground">إجمالي المبيعات</span>
                      <span className="font-bold dir-ltr tabular-nums">
                        {formatCurrency(weeklyReport.totalSales)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm text-muted-foreground">متوسط يومي</span>
                      <span className="font-bold dir-ltr tabular-nums">
                        {formatCurrency(weeklyReport.avgDailySales)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm text-muted-foreground">أفضل العملاء</span>
                      <span className="font-bold dir-ltr tabular-nums">
                        {formatNumber(weeklyReport.topCustomers.length)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm text-muted-foreground">أفضل الأصناف</span>
                      <span className="font-bold dir-ltr tabular-nums">
                        {formatNumber(weeklyReport.topProducts.length)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="text-center text-muted-foreground">
                    انقر على علامة التبويب لتحميل التقرير
                  </div>
                )}
              </CardContent>
              <CardFooter>
                <Button size="sm" onClick={() => void loadReports()}>
                  تحديث التقرير
                </Button>
              </CardFooter>
            </Card>
          </div>

          <Separator />

          <div className="space-y-4">
            <h3 className="text-lg font-bold">أفضل الأصناف مبيعاً (اليوم)</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-right text-muted-foreground border-b">
                    <th className="p-2">الصنف</th>
                    <th className="p-2 dir-ltr tabular-nums">الكمية بالوحدة الأساسية</th>
                    <th className="p-2 dir-ltr tabular-nums">قيمة البيع قبل الخصم والضريبة</th>
                  </tr>
                </thead>
                <tbody>
                  {dailyReport?.topProducts.map((p) => (
                    <tr key={p.name} className="border-b last:border-0">
                      <td className="p-2">{p.name}</td>
                      <td className="p-2 dir-ltr tabular-nums">{formatNumber(p.qty)}</td>
                      <td className="p-2 dir-ltr tabular-nums">{formatCurrency(p.revenue)}</td>
                    </tr>
                  ))}
                  {dailyReport?.topProducts.length === 0 && (
                    <tr>
                      <td colSpan={3} className="p-8 text-center text-muted-foreground">
                        لا توجد بيانات مبيعات اليوم
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="text-lg font-bold">أفضل العملاء (الأسبوع)</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-right text-muted-foreground border-b">
                    <th className="p-2">العميل</th>
                    <th className="p-2 dir-ltr tabular-nums">إجمالي المشتريات</th>
                  </tr>
                </thead>
                <tbody>
                  {weeklyReport && Array.isArray(weeklyReport) === false
                    ? weeklyReport.topCustomers.map((c) => (
                        <tr key={c.name} className="border-b last:border-0">
                          <td className="p-2">{c.name}</td>
                          <td className="p-2 dir-ltr tabular-nums">{formatCurrency(c.total)}</td>
                        </tr>
                      ))
                    : null}
                  {(weeklyReport === null || Array.isArray(weeklyReport)) && (
                    <tr>
                      <td colSpan={2} className="p-8 text-center text-muted-foreground">
                        لا توجد بيانات عملاء هذا الأسبوع
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default AssistantDashboard;

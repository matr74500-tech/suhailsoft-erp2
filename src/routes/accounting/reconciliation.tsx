import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  History,
  Play,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import type { Json, Tables } from "@/integrations/supabase/types";
import { formatSystemDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { useAuth } from "@/lib/use-auth";
import { errorMessage } from "@/lib/utils";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  offlineActionMessage,
  readOfflineSnapshot,
  useOnlineReload,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";

type ReconciliationRun = Tables<"reconciliation_runs">;
type ReconciliationScope = "all" | "stock" | "customer_balances";
type DiscrepancyFilter = "all" | "stock" | "customer_balance";

type DiscrepancyItem = {
  type: "stock" | "customer_balance";
  name: string;
  stored: number;
  computed: number;
  discrepancy: number;
  refId: string;
};

const SCOPE_LABELS: Record<ReconciliationScope, string> = {
  all: "شامل (المخزون والعملاء)",
  stock: "أرصدة المخزون",
  customer_balances: "أرصدة العملاء",
};

function scopeLabel(scope: string): string {
  if (scope === "all") return SCOPE_LABELS.all;
  if (scope === "stock") return SCOPE_LABELS.stock;
  if (scope === "customer_balances") return SCOPE_LABELS.customer_balances;
  return scope;
}

function parseDiscrepancies(details: Json | null): DiscrepancyItem[] {
  if (!Array.isArray(details)) return [];
  const items: DiscrepancyItem[] = [];
  for (const raw of details) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const obj = raw as Record<string, unknown>;
    const type = obj["type"] === "stock" ? "stock" : "customer_balance";
    const name =
      type === "stock"
        ? String(obj["product_name"] ?? obj["product_id"] ?? "صنف غير محدد")
        : String(obj["customer_name"] ?? obj["customer_id"] ?? "عميل غير محدد");
    const refId =
      type === "stock"
        ? String(obj["product_id"] ?? obj["warehouse_id"] ?? "")
        : String(obj["customer_id"] ?? "");
    items.push({
      type,
      name,
      stored: Number(obj["stored"] ?? 0) || 0,
      computed: Number(obj["computed"] ?? 0) || 0,
      discrepancy: Number(obj["discrepancy"] ?? 0) || 0,
      refId,
    });
  }
  return items;
}

export const Route = createFileRoute("/accounting/reconciliation")({
  head: () => ({
    meta: [
      { title: "لوحة المطابقة المحاسبية | نظام المخزون الذكي" },
      {
        name: "description",
        content: "تشغيل ومتابعة مطابقات أرصدة المخزون والعملاء واكتشاف الفروقات.",
      },
      { property: "og:title", content: "لوحة المطابقة المحاسبية | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "تشغيل ومتابعة مطابقات أرصدة المخزون والعملاء واكتشاف الفروقات.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ReconciliationDashboardPage,
});

function ReconciliationDashboardPage() {
  const { canPage, canAction, session } = useAuth();
  const userId = session?.user.id ?? null;
  const canAccess = canPage("accounting") && canAction("reports.view");

  const [runs, setRuns] = useState<ReconciliationRun[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string>("");
  const [scope, setScope] = useState<ReconciliationScope>("all");
  const [detailFilter, setDetailFilter] = useState<DiscrepancyFilter>("all");
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);

  const loadRuns = useCallback(async () => {
    if (!canAccess) {
      setLoading(false);
      return;
    }
    const cacheKey = "accounting-reconciliation-runs";
    const applyRuns = (nextRuns: ReconciliationRun[]) => {
      setRuns(nextRuns);
      setSelectedRunId((prev) =>
        prev && nextRuns.some((r) => r.id === prev) ? prev : (nextRuns[0]?.id ?? ""),
      );
    };
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<ReconciliationRun[]>(userId, cacheKey);
      if (!cached) return false;
      applyRuns(cached);
      return true;
    };
    setLoading(true);
    if (isBrowserOffline()) {
      await loadCached();
      setLoading(false);
      return;
    }
    try {
      const { data, error } = await supabase
        .from("reconciliation_runs")
        .select("*")
        .order("run_at", { ascending: false })
        .limit(30);
      if (error) {
        if (isOfflineNetworkError(error) && (await loadCached())) return;
        toast.error(`تعذر تحميل سجل المطابقات: ${error.message}`);
        return;
      }
      const nextRuns = data ?? [];
      applyRuns(nextRuns);
      void writeOfflineSnapshot(userId, cacheKey, nextRuns);
    } catch (error) {
      if (isOfflineNetworkError(error) && (await loadCached())) return;
      toast.error(`تعذر الاتصال بقاعدة البيانات: ${errorMessage(error)}`);
    } finally {
      setLoading(false);
    }
  }, [canAccess, userId]);

  useEffect(() => {
    void loadRuns();
  }, [loadRuns]);

  useOnlineReload(() => {
    void loadRuns();
  });

  async function executeReconciliation() {
    if (!canAccess) {
      toast.error("ليس لديك صلاحية تشغيل المطابقة");
      return;
    }
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("تشغيل المطابقة المحاسبية"));
      return;
    }
    setRunning(true);
    try {
      const { data: runId, error } = await supabase.rpc("run_reconciliation", {
        p_scope: scope,
      });
      if (error) {
        toast.error(`فشل تشغيل المطابقة: ${error.message}`);
        return;
      }
      toast.success("تم تنفيذ المطابقة وتحديث السجل بنجاح");
      await loadRuns();
      if (runId) setSelectedRunId(runId);
    } catch (error) {
      toast.error(`تعذر الاتصال لتشغيل المطابقة: ${errorMessage(error)}`);
    } finally {
      setRunning(false);
    }
  }

  const latestRun = runs[0] ?? null;
  const selectedRun = useMemo(
    () => runs.find((r) => r.id === selectedRunId) ?? latestRun,
    [runs, selectedRunId, latestRun],
  );

  const discrepancies = useMemo(
    () => parseDiscrepancies(selectedRun?.details ?? null),
    [selectedRun],
  );

  const filteredDiscrepancies = useMemo(() => {
    if (detailFilter === "all") return discrepancies;
    return discrepancies.filter((item) => item.type === detailFilter);
  }, [discrepancies, detailFilter]);

  const stockIssuesCount = useMemo(
    () => discrepancies.filter((item) => item.type === "stock").length,
    [discrepancies],
  );
  const customerIssuesCount = useMemo(
    () => discrepancies.filter((item) => item.type === "customer_balance").length,
    [discrepancies],
  );

  return (
    <AppShell title="لوحة المطابقة المحاسبية">
      <div className="space-y-6" dir="rtl">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-5 shadow-card">
          <div className="space-y-1">
            <h1 className="flex items-center gap-2 text-xl font-bold">
              <ClipboardCheck className="h-5 w-5 text-primary" />
              لوحة المطابقة المحاسبية
            </h1>
            <p className="text-sm text-muted-foreground">
              مطابقة أرصدة المخزون المحفوظة مع حركات المستودعات، وأرصدة العملاء مع الفواتير والسندات
              والمرتجعات.
            </p>
          </div>
          {canAccess && (
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={scope}
                onValueChange={(value) => setScope(value as ReconciliationScope)}
              >
                <SelectTrigger className="w-52" aria-label="نطاق المطابقة">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{SCOPE_LABELS.all}</SelectItem>
                  <SelectItem value="stock">{SCOPE_LABELS.stock}</SelectItem>
                  <SelectItem value="customer_balances">
                    {SCOPE_LABELS.customer_balances}
                  </SelectItem>
                </SelectContent>
              </Select>
              <Button onClick={executeReconciliation} disabled={running}>
                <Play className="h-4 w-4" />
                {running ? "جارٍ التشغيل…" : "تشغيل المطابقة الآن"}
              </Button>
              <Button
                variant="outline"
                size="icon"
                onClick={() => void loadRuns()}
                disabled={loading || running}
                aria-label="تحديث سجل المطابقات"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </Button>
            </div>
          )}
        </header>

        {!canAccess ? (
          <Card>
            <CardContent className="py-10 text-center text-muted-foreground">
              تتطلب هذه الشاشة صلاحية صفحة المحاسبة وصلاحية عرض التقارير.
            </CardContent>
          </Card>
        ) : (
          <>
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    حالة آخر مطابقة
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex items-center gap-2">
                  {!latestRun ? (
                    <span className="text-lg font-semibold text-muted-foreground">لم تُشغّل بعد</span>
                  ) : latestRun.discrepancies_count === 0 ? (
                    <>
                      <CheckCircle2 className="h-5 w-5 text-success" />
                      <span className="text-lg font-bold text-success">مطابق بالكامل</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-5 w-5 text-destructive" />
                      <span className="text-lg font-bold text-destructive">توجد فروقات</span>
                    </>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    عدد الفروقات
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div
                    className={`text-2xl font-bold tabular-nums ${
                      (latestRun?.discrepancies_count ?? 0) > 0
                        ? "text-destructive"
                        : "text-foreground"
                    }`}
                  >
                    {latestRun ? latestRun.discrepancies_count : 0}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    إجمالي الفروقات المطلقة
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold tabular-nums">
                    {latestRun ? formatMoney(Number(latestRun.total_discrepancy_amount)) : "—"}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    تاريخ آخر تشغيل
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-base font-semibold tabular-nums">
                    {latestRun ? formatSystemDate(latestRun.run_at, null, "datetime") : "—"}
                  </div>
                </CardContent>
              </Card>
            </section>

            <section className="rounded-xl border border-border bg-card shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
                <div>
                  <h2 className="font-bold">تفاصيل الفروقات</h2>
                  <p className="text-xs text-muted-foreground">
                    {selectedRun
                      ? `${scopeLabel(selectedRun.scope)} — ${formatSystemDate(selectedRun.run_at, null, "datetime")}`
                      : "اختر عملية مطابقة من السجل أو شغّل مطابقة جديدة."}
                  </p>
                </div>
                {discrepancies.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant={detailFilter === "all" ? "default" : "outline"}
                      onClick={() => setDetailFilter("all")}
                    >
                      الكل ({discrepancies.length})
                    </Button>
                    <Button
                      size="sm"
                      variant={detailFilter === "stock" ? "default" : "outline"}
                      onClick={() => setDetailFilter("stock")}
                    >
                      المخزون ({stockIssuesCount})
                    </Button>
                    <Button
                      size="sm"
                      variant={detailFilter === "customer_balance" ? "default" : "outline"}
                      onClick={() => setDetailFilter("customer_balance")}
                    >
                      العملاء ({customerIssuesCount})
                    </Button>
                  </div>
                )}
              </div>

              {loading ? (
                <p className="p-8 text-center text-sm text-muted-foreground">جارٍ تحميل البيانات…</p>
              ) : !selectedRun ? (
                <p className="p-8 text-center text-sm text-muted-foreground">
                  لا توجد عمليات مطابقة مسجلة حتى الآن. اضغط &quot;تشغيل المطابقة الآن&quot; للبدء.
                </p>
              ) : filteredDiscrepancies.length === 0 ? (
                <div className="flex flex-col items-center gap-2 p-8 text-center">
                  <CheckCircle2 className="h-8 w-8 text-success" />
                  <p className="font-medium text-success">لا توجد فروقات في هذا العرض.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[40rem] text-sm">
                    <thead className="bg-muted text-muted-foreground">
                      <tr>
                        <th className="p-3 text-start">النوع</th>
                        <th className="p-3 text-start">الصنف / العميل</th>
                        <th className="p-3 text-end">الرصيد المخزّن</th>
                        <th className="p-3 text-end">الرصيد المحسوب</th>
                        <th className="p-3 text-end">الفرق</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filteredDiscrepancies.map((item, idx) => (
                        <tr key={`${item.type}-${item.refId}-${idx}`}>
                          <td className="p-3">
                            <Badge variant="outline">
                              {item.type === "stock" ? "مخزون" : "عميل"}
                            </Badge>
                          </td>
                          <td className="p-3 font-medium">{item.name}</td>
                          <td className="p-3 text-end tabular-nums">
                            {item.type === "stock"
                              ? item.stored.toFixed(3)
                              : formatMoney(item.stored)}
                          </td>
                          <td className="p-3 text-end tabular-nums">
                            {item.type === "stock"
                              ? item.computed.toFixed(3)
                              : formatMoney(item.computed)}
                          </td>
                          <td className="p-3 text-end font-bold tabular-nums text-destructive">
                            {item.type === "stock"
                              ? item.discrepancy.toFixed(3)
                              : formatMoney(item.discrepancy)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="rounded-xl border border-border bg-card shadow-card">
              <div className="flex items-center gap-2 border-b border-border p-4">
                <History className="h-4 w-4 text-muted-foreground" />
                <h2 className="font-bold">سجل عمليات المطابقة السابقة</h2>
              </div>
              {runs.length === 0 ? (
                <p className="p-6 text-center text-sm text-muted-foreground">السجل فارغ حالياً.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[38rem] text-sm">
                    <thead className="bg-muted text-muted-foreground">
                      <tr>
                        <th className="p-3 text-start">التاريخ والوقت</th>
                        <th className="p-3 text-start">النطاق</th>
                        <th className="p-3 text-center">الحالة</th>
                        <th className="p-3 text-end">عدد الفروقات</th>
                        <th className="p-3 text-end">إجمالي الفروقات</th>
                        <th className="p-3 text-center">عرض</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {runs.map((run) => {
                        const isSelected = selectedRun?.id === run.id;
                        return (
                          <tr key={run.id} className={isSelected ? "bg-muted/50" : undefined}>
                            <td className="p-3 tabular-nums">
                              {formatSystemDate(run.run_at, null, "datetime")}
                            </td>
                            <td className="p-3">{scopeLabel(run.scope)}</td>
                            <td className="p-3 text-center">
                              <Badge
                                variant={run.discrepancies_count === 0 ? "default" : "destructive"}
                              >
                                {run.discrepancies_count === 0 ? "مطابق" : "فروقات"}
                              </Badge>
                            </td>
                            <td className="p-3 text-end tabular-nums">{run.discrepancies_count}</td>
                            <td className="p-3 text-end tabular-nums">
                              {formatMoney(Number(run.total_discrepancy_amount))}
                            </td>
                            <td className="p-3 text-center">
                              <Button
                                size="sm"
                                variant={isSelected ? "default" : "outline"}
                                onClick={() => setSelectedRunId(run.id)}
                              >
                                {isSelected ? "معروض" : "التفاصيل"}
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}

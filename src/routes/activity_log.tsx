import { useCallback, useEffect, useMemo, useState, Fragment } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  RotateCcw,
  Filter,
  User,
  Activity,
  Clock,
  Loader2,
  Search,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/lib/use-auth";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import {
  isBrowserOffline,
  readOfflineSnapshot,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { uniqueChannelName } from "@/lib/realtime";
import { formatSystemDate, useSystemTimezone } from "@/lib/dates";
import { useTranslation } from "@/lib/i18n";
export const Route = createFileRoute("/activity_log")({
  head: () => ({
    meta: [
      { title: "سجل تحركات النظام | نظام المخزون الذكي" },
      {
        name: "description",
        content: "توثيق العمليات والتعديلات والحركات المهمة مع المستخدم والوقت والتفاصيل.",
      },

      { property: "og:title", content: "سجل تحركات النظام | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "توثيق العمليات والتعديلات والحركات المهمة مع المستخدم والوقت والتفاصيل.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ActivityLogPage,
});

type ActivityLog = Tables<"system_activity_log">;

function ActivityLogPage() {
  const { t } = useTranslation();
  const tz = useSystemTimezone();
  const { canAction, can, session } = useAuth();
  const userId = session?.user.id;
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [users, setUsers] = useState<{ id: string; username: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterUser, setFilterUser] = useState<string>("all");
  const [filterAction, setFilterAction] = useState<string>("all");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [totalCount, setTotalCount] = useState(0);

  const loadLogs = useCallback(async () => {
    const isDefaultQuery =
      page === 0 &&
      filterUser === "all" &&
      filterAction === "all" &&
      !filterDateFrom &&
      !filterDateTo;
    if (isDefaultQuery) {
      const cached = await readOfflineSnapshot<{ logs: ActivityLog[]; totalCount: number }>(
        userId,
        "activity-log-snapshot",
      );
      if (cached) {
        setLogs(cached.logs);
        setTotalCount(cached.totalCount);
        setLoading(false);
      }
    }
    if (isBrowserOffline()) {
      setLoading(false);
      return;
    }
    try {
      const from = page * pageSize;
      const to = from + pageSize - 1;
      let query = supabase
        .from("system_activity_log")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: false })
        .range(from, to);

      if (filterUser !== "all") {
        query = query.eq("user_id", filterUser);
      }
      if (filterAction !== "all") {
        query = query.ilike("action", `%${filterAction}%`);
      }
      if (filterDateFrom) {
        query = query.gte("created_at", filterDateFrom);
      }
      if (filterDateTo) {
        query = query.lte("created_at", filterDateTo);
      }

      const { data, error, count } = await query;
      if (!error) {
        const nextLogs = data ?? [];
        const nextCount = count ?? 0;
        setLogs(nextLogs);
        setTotalCount(nextCount);
        if (isDefaultQuery) {
          void writeOfflineSnapshot(userId, "activity-log-snapshot", {
            logs: nextLogs,
            totalCount: nextCount,
          });
        }
      }
    } catch {
      // Keep cached activity logs offline.
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, filterUser, filterAction, filterDateFrom, filterDateTo, userId]);

  const loadUsers = useCallback(async () => {
    const cached = await readOfflineSnapshot<{ id: string; username: string }[]>(
      userId,
      "activity-log-users",
    );
    if (cached) setUsers(cached);
    if (isBrowserOffline()) return;
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, username")
        .order("username");
      if (!error) {
        const next = data ?? [];
        setUsers(next);
        void writeOfflineSnapshot(userId, "activity-log-users", next);
      }
    } catch {
      // Keep cached users offline.
    }
  }, [userId]);

  useEffect(() => {
    void loadLogs();
    void loadUsers();
    const onOnline = () => {
      void loadLogs();
      void loadUsers();
    };
    window.addEventListener("online", onOnline);
    const channel = supabase
      .channel(uniqueChannelName("system-activity-log"))
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "system_activity_log" },
        () => void loadLogs(),
      )
      .subscribe();
    return () => {
      window.removeEventListener("online", onOnline);
      void supabase.removeChannel(channel);
    };
  }, [loadLogs, loadUsers]);

  // إعادة رقم الصفحة إلى الصفر عند تغيير أي فلتر.
  useEffect(() => {
    setPage(0);
  }, [filterUser, filterAction, filterDateFrom, filterDateTo, search]);

  const filteredLogs = useMemo(() => {
    const term = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (filterUser !== "all" && log.user_id !== filterUser) return false;
      if (
        filterAction !== "all" &&
        !(log.action ?? "").toLowerCase().includes(filterAction.toLowerCase())
      )
        return false;
      if (filterDateFrom && log.created_at < filterDateFrom) return false;
      if (filterDateTo && log.created_at > filterDateTo) return false;
      if (term) {
        const hay =
          `${log.action} ${log.entity_type ?? ""} ${log.entity_id ?? ""} ${log.username ?? ""} ${JSON.stringify(log.details ?? {})}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [logs, filterUser, filterAction, filterDateFrom, filterDateTo, search]);

  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u.username])), [users]);

  const fmtDate = (val: string | null) => formatSystemDate(val ?? null, tz, "datetime");

  const actionLabels: Record<string, string> = {
    record_expense: "تسجيل مصروف",
    save_sales_representative: "حفظ مندوب",
    calculate_rep_commission: "حساب عمولة",
    pay_rep_commission: "دفع عمولة",
    set_product_free_price: "تحديد سعر حر",
    log_system_activity: "تسجيل نشاط نظام",
  };

  return (
    <AppShell title="سجل تحركات النظام" roles={["storekeeper"]}>
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-lg">سجل تحركات النظام</h2>
            <p className="text-sm text-muted-foreground">
              توثيق العمليات والتعديلات والحركات المهمة مع المستخدم والوقت والتفاصيل.
            </p>
          </div>
          <Button variant="outline" size="icon" onClick={() => void loadLogs()}>
            <RotateCcw className="size-4" />
          </Button>
        </div>

        {/* Filters */}
        <div className="rounded-xl bg-card p-4 shadow-card space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Filter className="size-4" /> تصفية وبحث
          </div>
          <div className="grid gap-3 md:grid-cols-4">
            <div className="space-y-1">
              <Label>المستخدم</Label>
              <Select value={filterUser} onValueChange={setFilterUser}>
                <SelectTrigger>
                  <SelectValue placeholder="كل المستخدمين" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">الكل</SelectItem>
                  {users.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.username}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>نوع العملية</Label>
              <Input
                value={filterAction}
                onChange={(e) => setFilterAction(e.target.value)}
                placeholder="مثال: مصروف، عمولة، سعر"
              />
            </div>
            <Input
              type="date"
              value={filterDateFrom}
              onChange={(e) => setFilterDateFrom(e.target.value)}
              placeholder="من تاريخ"
            />
            <Input
              type="date"
              value={filterDateTo}
              onChange={(e) => setFilterDateTo(e.target.value)}
              placeholder="إلى تاريخ"
            />
          </div>
          <div className="space-y-1">
            <Label>بحث في التفاصيل</Label>
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث في الإجراء، الكيان، التفاصيل…"
            />
          </div>
        </div>

        {/* Logs list */}
        <div className="rounded-xl bg-card shadow-card">
          <div className="border-b p-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold">{t("activityLog")}</h2>
                <p className="text-sm text-muted-foreground">
                  {filteredLogs.length} {t("recordsLogged")}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Select
                  value={String(pageSize)}
                  onValueChange={(v) => {
                    setPageSize(Number(v));
                    setPage(0);
                  }}
                >
                  <SelectTrigger className="w-20">
                    <SelectValue>{pageSize}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="25">25</SelectItem>
                    <SelectItem value="50">50</SelectItem>
                    <SelectItem value="100">100</SelectItem>
                  </SelectContent>
                </Select>
                <Label className="text-xs text-muted-foreground">{t("perPage")}</Label>{" "}
              </div>
            </div>
          </div>
          {loading ? (
            <p className="p-8 text-center text-muted-foreground">{t("loading")}</p>
          ) : filteredLogs.length === 0 ? (
            <p className="p-8 text-center text-muted-foreground">{t("noData")}</p>
          ) : (
            <div className="divide-y">
              {filteredLogs.map((log) => (
                <Fragment key={log.id}>
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm"
                  >
                    <div className="flex-1 min-w-64">
                      <div className="font-medium">{actionLabels[log.action] ?? log.action}</div>
                      <div className="text-xs text-muted-foreground">
                        {log.username ?? t("user")} ·
                        {log.entity_type ? `الكيان: ${log.entity_type}` : ""} ·
                        {log.entity_id ? `المعرف: ${String(log.entity_id).slice(0, 8)}…` : ""}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-muted-foreground">
                        {fmtDate(log.created_at)}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          const details = JSON.stringify(log.details ?? {}, null, 2);
                          navigator.clipboard.writeText(details);
                          toast.success(t("saved"));
                        }}
                        aria-label={t("view")}
                      >
                        <Activity className="size-4" />
                      </Button>
                    </div>
                  </div>
                  <div className="border-t p-3 text-xs text-muted-foreground">
                    <div className="flex justify-between">
                      <span>{t("details")}:</span>
                      <pre className="whitespace-pre-wrap break-all text-left dir-ltr mt-1">
                        {JSON.stringify(log.details ?? {}, null, 2)}
                      </pre>
                    </div>
                  </div>
                </Fragment>
              ))}
            </div>
          )}
          {!loading && filteredLogs.length > 0 && (
            <div className="border-t p-3 flex items-center justify-between text-sm">
              <div className="text-muted-foreground">
                {Math.min((page + 1) * pageSize, totalCount)} / {totalCount} {t("records")}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                >
                  <ChevronLeft className="size-4" /> {t("previous")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={(page + 1) * pageSize >= totalCount}
                  onClick={() => setPage((p) => p + 1)}
                >
                  {t("next")} <ChevronRight className="size-4" />
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}

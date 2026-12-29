/**
 * notifications.tsx
 * صفحة إدارة التنبيهات والإشعارات الموحدة.
 * المسار: /notifications
 *
 * تعرض قائمة التنبيهات مع إمكانية تحديدها كمقروءة فردياً أو Collectively،
 * وإعدادات تفعيل/تعطيل أنواع التنبيهات المختلفة.
 */

import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/lib/use-auth";
import { cn } from "@/lib/utils";
import {
  isBrowserOffline,
  offlineActionMessage,
  readOfflineSnapshot,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  AlertTriangle,
  Clock,
  RotateCcw,
  ShoppingCart,
  DollarSign,
  Truck,
  Loader2,
  RefreshCw,
  CheckCheck,
  BellOff,
  Bell,
} from "lucide-react";
import {
  fetchNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  getNotificationSettings,
  saveNotificationSettings,
  type NotificationItem,
  type NotificationType,
  NOTIFICATION_TYPE_LABELS,
  NOTIFICATION_TYPE_TONES,
  NOTIFICATION_TYPE_ICONS,
  formatRelativeTime,
  DEFAULT_NOTIFICATION_SETTINGS,
} from "@/lib/notifications";

type NotificationIconProps = { type: NotificationType; className?: string };

function NotificationIcon({ type, className }: NotificationIconProps) {
  const iconName = NOTIFICATION_TYPE_ICONS[type];
  const IconMap: Record<string, React.ComponentType> = {
    AlertTriangle,
    Clock,
    RotateCcw,
    ShoppingCart,
    DollarSign,
    Truck,
  };
  const Icon = IconMap[iconName] || Bell;
  return <Icon className={className} />;
}

export const Route = createFileRoute("/notifications")({
  head: () => ({
    meta: [
      {
        title: "مركز التنبيهات | نظام المخزون الذكي",
      },
      {
        name: "description",
        content:
          "مركز التنبيهات الموحد لمتابعة الأحداث المهمة في النظام: مخزون ناقص، عملاء متأخرون، انتهاء صلاحية، مبيعات جديدة، دفوعات مستلمة، وتوريدات.",
      },
      { property: "og:title", content: "مركز التنبيهات | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "مركز التنبيهات الموحد لمتابعة الأحداث المهمة في النظام.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: NotificationsPage,
});

function NotificationsPage() {
  const { canPage, session } = useAuth();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [settings, setSettings] = useState<Record<NotificationType, { enabled: boolean }>>(
    DEFAULT_NOTIFICATION_SETTINGS,
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preferencesReady, setPreferencesReady] = useState(false);

  const canViewNotifications = canPage("notifications");

  const userId = session?.user.id;
  const loadNotifications = useCallback(async () => {
    const cached = await readOfflineSnapshot<{
      notifications: NotificationItem[];
      settings: Record<NotificationType, { enabled: boolean }>;
    }>(userId, "notifications-snapshot");
    if (cached) {
      setNotifications(cached.notifications);
      setSettings(cached.settings);
      setPreferencesReady(true);
      setLoading(false);
    } else {
      setLoading(true);
    }
    if (isBrowserOffline()) {
      setLoading(false);
      return;
    }
    try {
      const [notifs, settingsData] = await Promise.all([
        fetchNotifications({ limit: 100 }),
        getNotificationSettings().catch(() => null),
      ]);
      const nextSettings = settingsData ?? cached?.settings ?? DEFAULT_NOTIFICATION_SETTINGS;
      setNotifications(notifs);
      setSettings(nextSettings);
      setPreferencesReady(Boolean(settingsData ?? cached));
      void writeOfflineSnapshot(userId, "notifications-snapshot", {
        notifications: notifs,
        settings: nextSettings,
      });
    } catch {
      // Keep cached notifications on transient network errors.
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!canViewNotifications) return;
    void loadNotifications();
    const onOnline = () => void loadNotifications();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [loadNotifications, canViewNotifications]);

  const visibleNotifications = notifications.filter(
    (entry) => settings[entry.type]?.enabled !== false,
  );
  const unreadCount = visibleNotifications.filter((n) => n.status === "unread").length;

  const handleMarkAsRead = async (notification: NotificationItem) => {
    if (notification.status === "read") return;
    if (isBrowserOffline()) {
      setNotifications((prev) => {
        const next = prev.map((n) =>
          n.id === notification.id ? { ...n, status: "read" as const } : n,
        );
        void writeOfflineSnapshot(userId, "notifications-snapshot", {
          notifications: next,
          settings,
        });
        return next;
      });
      toast.info("تم تحديد التنبيه كمقروء محلياً");
      return;
    }
    const result = await markNotificationAsRead(notification.id);
    if (result.success) {
      setNotifications((prev) => {
        const next = prev.map((n) =>
          n.id === notification.id ? { ...n, status: "read" as const } : n,
        );
        void writeOfflineSnapshot(userId, "notifications-snapshot", {
          notifications: next,
          settings,
        });
        return next;
      });
      toast.success("تم تحديد التنبيه كمقروء");
    } else {
      toast.error(result.error || "تعذر تحديد التنبيه كمقروء");
    }
  };

  const handleMarkAllAsRead = async () => {
    if (isBrowserOffline()) {
      setNotifications((prev) => {
        const next = prev.map((n) => ({ ...n, status: "read" as const }));
        void writeOfflineSnapshot(userId, "notifications-snapshot", {
          notifications: next,
          settings,
        });
        return next;
      });
      toast.info("تم تحديد جميع التنبيهات كمقروءة محلياً");
      return;
    }
    setRefreshing(true);
    try {
      const result = await markAllNotificationsAsRead();
      if (result.success) {
        setNotifications((prev) => {
          const next = prev.map((n) => ({ ...n, status: "read" as const }));
          void writeOfflineSnapshot(userId, "notifications-snapshot", {
            notifications: next,
            settings,
          });
          return next;
        });
        toast.success("تم تحديد جميع التنبيهات كمقروءة");
      } else {
        toast.error(result.error || "تعذر تحديد جميع التنبيهات كمقروءة");
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleRefresh = async () => {
    if (isBrowserOffline()) {
      toast.info(offlineActionMessage("تحديث التنبيهات"));
      return;
    }
    setRefreshing(true);
    try {
      const notifs = await fetchNotifications({ limit: 100 });
      setNotifications(notifs);
      void writeOfflineSnapshot(userId, "notifications-snapshot", {
        notifications: notifs,
        settings,
      });
    } finally {
      setRefreshing(false);
    }
  };

  const handleToggleSetting = async (type: NotificationType) => {
    if (saving || !preferencesReady || !session?.user.id) return;
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("تعديل تفضيلات التنبيهات"));
      return;
    }
    const enabled = !settings[type]?.enabled;
    setSaving(true);
    try {
      await saveNotificationSettings(type, enabled, session.user.id);
      setSettings((prev) => {
        const next = { ...prev, [type]: { enabled } };
        void writeOfflineSnapshot(userId, "notifications-snapshot", {
          notifications,
          settings: next,
        });
        return next;
      });
      toast.success("تم حفظ الإعداد");
    } catch {
      toast.error("تعذّر حفظ تفضيل التنبيه. أعد المحاولة.");
    } finally {
      setSaving(false);
    }
  };

  if (!canViewNotifications) {
    return (
      <AppShell title="مركز التنبيهات">
        <div className="p-6 text-center">
          <div className="inline-flex items-center justify-center p-4 bg-destructive/10 rounded-lg text-destructive mb-4">
            <BellOff className="size-8 mr-2" />
            <span>غير مصرح لك بعرض هذه الصفحة</span>
          </div>
          <p className="text-sm text-muted-foreground">
            يرجى التواصل مع المسؤول للحصول على صلاحية عرض مركز التنبيهات.
          </p>
        </div>
      </AppShell>
    );
  }

  if (loading) {
    return (
      <AppShell title="مركز التنبيهات">
        <div className="p-6 flex h-[60vh] items-center justify-center">
          <div className="flex flex-col items-center gap-2 text-muted-foreground">
            <Loader2 className="h-8 w-8 animate-spin" />
            <p>جاري تحميل التنبيهات…</p>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell title="مركز التنبيهات">
      <div className="p-3 space-y-3">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">مركز التنبيهات</h1>
            <p className="text-muted-foreground">
              متابعة التنبيهات وإدارة إعدادات الإشعارات في النظام.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="secondary">{unreadCount} غير مقروء</Badge>
            <Button
              onClick={handleMarkAllAsRead}
              disabled={refreshing || unreadCount === 0}
              className="flex items-center gap-1 px-3"
            >
              <CheckCheck className="size-4" /> الكل مقروء
            </Button>
            <Button
              onClick={handleRefresh}
              disabled={refreshing}
              className="flex items-center gap-1 px-3"
            >
              {refreshing ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <RefreshCw className="size-4" />
              )}
            </Button>
          </div>
        </div>

        {/* Settings Section */}
        <section aria-label="إعدادات أنواع التنبيهات">
          <h2 className="text-lg font-bold mb-4">إعدادات أنواع التنبيهات</h2>
          <p className="text-sm text-muted-foreground mb-4">
            اختر أنواع التنبيهات التي تظهر في حسابك.
          </p>
          {!preferencesReady && (
            <p role="status" className="text-sm text-muted-foreground">
              تعذّر تحميل التفضيلات. حدّث الصفحة للمحاولة مجددًا.
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(Object.keys(DEFAULT_NOTIFICATION_SETTINGS) as NotificationType[]).map((type) => (
              <Card key={type} className="border border-border">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <div className="flex items-center gap-2">
                    <div
                      className={cn(
                        "p-2 rounded-md",
                        settings[type]?.enabled
                          ? "bg-primary/10 text-primary"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      <NotificationIcon type={type} className="size-4" />
                    </div>
                    <div>
                      <CardTitle className="text-sm font-medium">
                        {NOTIFICATION_TYPE_LABELS[type]}
                      </CardTitle>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleToggleSetting(type)}
                    disabled={saving || !preferencesReady}
                    aria-pressed={settings[type]?.enabled}
                  >
                    {settings[type]?.enabled ? "مفعل" : "معطل"}
                  </Button>
                </CardHeader>
                <CardContent className="pt-0">
                  <p className="text-xs text-muted-foreground">{getSettingDescription(type)}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        <Separator />

        {/* Notifications List */}
        <section aria-label="قائمة التنبيهات">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-bold">التنبيهات</h2>
            <span className="text-sm text-muted-foreground">
              {visibleNotifications.length} تنبيه
            </span>
          </div>

          {visibleNotifications.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center">
                <Bell className="size-12 mb-3 opacity-50" />
                <p className="text-muted-foreground">لا توجد تنبيهات حتى الآن</p>
              </CardContent>
            </Card>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="text-right text-muted-foreground border-b">
                  <TableHeader className="p-2">العنوان</TableHeader>
                  <TableHeader className="p-2">النوع</TableHeader>
                  <TableHeader className="p-2">الوقت</TableHeader>
                  <TableHeader className="p-2">الحالة</TableHeader>
                  <TableHeader className="p-2">الإجراء</TableHeader>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleNotifications.map((notification) => (
                  <TableRow
                    key={notification.id}
                    className="border-b last:border-0 hover:bg-muted/50"
                  >
                    <TableCell className="p-2">
                      <div className="font-medium text-sm">{notification.title}</div>
                      <div className="text-xs text-muted-foreground">{notification.body}</div>
                    </TableCell>
                    <TableCell className="p-2">
                      <span
                        className={cn(
                          "text-xs font-semibold px-2 py-1 rounded",
                          NOTIFICATION_TYPE_TONES[notification.type],
                        )}
                      >
                        <NotificationIcon type={notification.type} className="size-3 mr-1" />
                        {NOTIFICATION_TYPE_LABELS[notification.type]}
                      </span>
                    </TableCell>
                    <TableCell className="p-2 text-xs text-muted-foreground">
                      {formatRelativeTime(notification.createdAt)}
                    </TableCell>
                    <TableCell className="p-2">
                      <Badge
                        variant={notification.status === "unread" ? "default" : "secondary"}
                        className="h-6 w-6 min-w-[20px] px-1 text-[10px]"
                      >
                        {notification.status === "unread" ? "جديد" : "مقروء"}
                      </Badge>
                    </TableCell>
                    <TableCell className="p-2">
                      {notification.status === "unread" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleMarkAsRead(notification)}
                        >
                          تحديد مقروء
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>
      </div>
    </AppShell>
  );
}

function getSettingDescription(type: NotificationType): string {
  const descriptions: Record<NotificationType, string> = {
    low_stock: "تنبيه عندما يصل صنف إلى الحد الأدنى لإعادة الطلب",
    overdue_customer: "تنبيه عندما يكون لدى عميل رصيد مستحق ومتأخر",
    expiring_stock: "تنبيه عندما يقترب صنف من انتهاء صلاحيته",
    sale_posted: "تنبيه عند ترحيل فاتورة بيع جديدة",
    payment_received: "تنبيه عند استلام دفعة جديدة",
    stock_received: "تنبيه عند استلام توريد صنف جديد",
  };
  return descriptions[type];
}

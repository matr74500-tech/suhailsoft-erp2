/**
 * notification-drawer.tsx
 * مكونrawer التنبيهات الموحد.
 * يعرض قائمة التنبيهات مع إمكانية تحديدها كمقروءة individual أو جميعها.
 */

import { useCallback, useEffect, useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
  SheetClose,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Bell,
  CheckCheck,
  Loader2,
  AlertTriangle,
  Clock,
  RotateCcw,
  ShoppingCart,
  DollarSign,
  Truck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  fetchNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  type NotificationItem,
  type NotificationType,
  NOTIFICATION_TYPE_LABELS,
  NOTIFICATION_TYPE_TONES,
  NOTIFICATION_TYPE_ICONS,
  formatRelativeTime,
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

export function NotificationDrawer({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchNotifications({ limit: 50 });
      setNotifications(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void loadNotifications();
    }
  }, [open, loadNotifications]);

  const unreadCount = notifications.filter((n) => n.status === "unread").length;

  const handleMarkAsRead = async (notification: NotificationItem) => {
    if (notification.status === "read") return;
    const result = await markNotificationAsRead(notification.id);
    if (result.success) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notification.id ? { ...n, status: "read" as const } : n)),
      );
    } else {
      toast.error(result.error || "تعذر تحديد التنبيه كمقروء");
    }
  };

  const handleMarkAllAsRead = async () => {
    setRefreshing(true);
    try {
      const result = await markAllNotificationsAsRead();
      if (result.success) {
        setNotifications((prev) => prev.map((n) => ({ ...n, status: "read" as const })));
        toast.success("تم تحديد جميع التنبيهات كمقروءة");
      } else {
        toast.error(result.error || "تعذر تحديد جميع التنبيهات كمقروءة");
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await loadNotifications();
    } finally {
      setRefreshing(false);
    }
  };

  const ICONS: Record<NotificationType, React.ComponentType> = {
    low_stock: AlertTriangle,
    overdue_customer: Clock,
    expiring_stock: RotateCcw,
    sale_posted: ShoppingCart,
    payment_received: DollarSign,
    stock_received: Truck,
  };

  if (loading) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent className="w-full max-w-[100vw] sm:max-w-[420px]">
          <SheetHeader>
            <SheetTitle>التنبيهات</SheetTitle>
            <SheetDescription>جاري تحميل التنبيهات…</SheetDescription>
          </SheetHeader>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex h-full max-h-[100dvh] w-full max-w-[100vw] flex-col sm:max-w-[440px]">
        <SheetHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <SheetTitle>التنبيهات</SheetTitle>
              <SheetDescription>
                {unreadCount > 0 ? `${unreadCount} تنبيه غير مقروء` : "لا توجد تنبيهات غير مقروءة"}
              </SheetDescription>
            </div>
            {unreadCount > 0 && (
              <Button
                size="sm"
                onClick={handleMarkAllAsRead}
                disabled={refreshing}
                className="flex items-center gap-1"
              >
                <CheckCheck className="size-4" /> تحديد الكل كمقروء
              </Button>
            )}
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={handleRefresh}
            disabled={refreshing}
            className="w-full"
          >
            {refreshing ? (
              <>
                <Loader2 className="size-4 animate-spin mr-2" /> جاري التحديث…
              </>
            ) : (
              <>
                <Bell className="size-4 mr-2" /> تحديث
              </>
            )}
          </Button>
        </SheetHeader>

        <Separator className="my-3" />

        <div className="flex-1 overflow-y-auto overscroll-contain p-0">
          {notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground">
              <Bell className="size-12 mb-3 opacity-50" />
              <p>لا توجد تنبيهات حتى الآن</p>
              <p className="text-xs mt-1">ستظهر التنبيهات هنا عند حدوث أحداث مهمة في النظام</p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {notifications.map((notification) => {
                const Icon = ICONS[notification.type] as React.ComponentType<{
                  className?: string;
                }>;
                return (
                  <div
                    key={notification.id}
                    className="p-3 hover:bg-muted/50 transition-colors cursor-pointer group"
                    onClick={() => void handleMarkAsRead(notification)}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={cn(
                          "p-2 rounded-md shrink-0",
                          NOTIFICATION_TYPE_TONES[notification.type],
                        )}
                      >
                        <Icon className="size-4 shrink-0" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between mb-1">
                          <h4 className="font-semibold text-sm text-foreground group-hover:text-primary">
                            {notification.title}
                          </h4>
                          <span className="text-xs text-muted-foreground">
                            {formatRelativeTime(notification.createdAt)}
                          </span>
                        </div>
                        <p className="text-sm text-muted-foreground line-clamp-2">
                          {notification.body}
                        </p>
                        {notification.status === "unread" && (
                          <Badge
                            variant="secondary"
                            className="mt-2 h-5 w-5 min-w-[20px] px-1.5 text-[10px]"
                          >
                            جديد
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <SheetFooter className="pt-3">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            <X className="size-4 mr-2" /> إغلاق
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

export default NotificationDrawer;

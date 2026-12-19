/**
 * notification-bell.tsx
 * مكون أيقونة الجرس مع شاة عدد التنبيهات غير المقروءة.
 * تُعرض في الهيدر العلوي لـ AppShell.
 */

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Bell, BellRing } from "lucide-react";
import { fetchUnreadCount } from "@/lib/notifications";
import { toast } from "sonner";

export function NotificationBell() {
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const loadCount = async () => {
    try {
      setLoading(true);
      const count = await fetchUnreadCount();
      setUnreadCount(count);
    } catch {
      setUnreadCount(0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCount();
  }, []);

  const hasUnread = unreadCount > 0;

  return (
    <Button
      variant="ghost"
      size="icon"
      className="relative shrink-0 rounded-lg hover:bg-accent"
      aria-label="التنبيهات"
      title={hasUnread ? `${unreadCount} تنبيه غير مقروء` : "التنبيهات"}
    >
      {hasUnread ? <BellRing className="size-5 text-destructive" /> : <Bell className="size-5" />}
      {hasUnread && !loading && (
        <Badge
          variant="destructive"
          className="absolute -right-1 -top-1 px-1.5 py-0.5 text-[10px] min-w-[18px] text-center"
        >
          {unreadCount > 9 ? "9+" : unreadCount}
        </Badge>
      )}
      {loading && (
        <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-primary animate-pulse" />
      )}
    </Button>
  );
}

export default NotificationBell;

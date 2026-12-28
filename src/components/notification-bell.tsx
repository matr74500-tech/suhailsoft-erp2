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

export function NotificationBell({ onClick }: { onClick?: () => void }) {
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
      onClick={onClick}
      className="relative size-9 shrink-0 rounded-lg text-foreground/80 transition-colors hover:bg-muted hover:text-primary"
      aria-label="التنبيهات"
      title={hasUnread ? `${unreadCount} تنبيه غير مقروء` : "التنبيهات"}
    >
      {hasUnread ? (
        <BellRing className="size-[18px] text-destructive" />
      ) : (
        <Bell className="size-[18px]" />
      )}
      {hasUnread && !loading && (
        <Badge
          variant="destructive"
          className="absolute -end-0.5 -top-0.5 min-w-[16px] px-1 py-0 text-center text-[10px] leading-4"
        >
          {unreadCount > 9 ? "9+" : unreadCount}
        </Badge>
      )}
    </Button>
  );
}

export default NotificationBell;

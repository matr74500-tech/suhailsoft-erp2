/**
 * whatsapp-notifications.tsx
 * صفحة إعدادات إشعارات العملاء عبر واتساب.
 * المسار: /settings/whatsapp-notifications
 */

import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { WhatsAppNotificationSettings } from "@/components/whatsapp-notifications-settings";
import { Phone } from "lucide-react";

export const Route = createFileRoute("/settings/whatsapp-notifications")({
  head: () => ({
    meta: [
      {
        title: "إشعارات واتساب العملاء | نظام المخزون الذكي",
      },
      {
        name: "description",
        content:
          "إعداد إرسال رسائل واتساب تلقائية للعملاء عند اعتماد الفواتير، المرتجعات، السندات، والمدفوعات.",
      },
    ],
  }),
  component: WhatsAppNotificationsPage,
});

function WhatsAppNotificationsPage() {
  return (
    <AppShell title="إشعارات واتساب العملاء">
      <div className="p-6">
        <div className="flex items-center gap-2 mb-6">
          <Phone className="h-6 w-6" />
          <h1 className="text-xl font-bold">إشعارات العملاء عبر واتساب</h1>
        </div>
        <p className="text-muted-foreground mb-6">
          إعداد إرسال رسائل واتساب تلقائياً للعملاء عند حدوث أحداث معينة في النظام. يتم فتح رابط
          واتساب على جهاز المستخدم لإتمام الإرسال.
        </p>
        <WhatsAppNotificationSettings />
      </div>
    </AppShell>
  );
}

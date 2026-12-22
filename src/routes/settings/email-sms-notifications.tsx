/**
 * email-sms-notifications.tsx
 * صفحة إعدادات إشعارات العملاء عبر البريد الإلكتروني والرسائل النصية (SMS).
 * المسار: /settings/email-sms-notifications
 */

import { createFileRoute } from "@tanstack/react-router";
import { SettingsNav } from "@/components/SettingsNav";
import { AppShell } from "@/components/AppShell";
import { EmailSMSNotificationSettings } from "@/components/email-sms-notifications-settings";
import { Mail, Phone } from "lucide-react";

export const Route = createFileRoute("/settings/email-sms-notifications")({
  head: () => ({
    meta: [
      {
        title: "إشعارات البريد الإلكتروني و SMS | نظام المخزون الذكي",
      },
      {
        name: "description",
        content:
          "إعداد إرسال رسائل بريد إلكتروني ونصوص SMS للعملاء عند اعتماد الفواتير، المرتجعات، السندات، والمدفوعات.",
      },
    ],
  }),
  component: EmailSMSNotificationsPage,
});

function EmailSMSNotificationsPage() {
  return (
    <AppShell title="إشعارات البريد الإلكتروني و SMS">
      <SettingsNav current="/settings/email-sms-notifications" />
      <div className="space-y-3 sm:p-2">
        <div className="flex items-center gap-2 mb-6">
          <Mail className="h-6 w-6" />
          <Phone className="h-6 w-6 ml-2" />
          <h1 className="text-xl font-bold">إشعارات العملاء عبر البريد الإلكتروني و SMS</h1>
        </div>
        <p className="text-muted-foreground mb-6">
          إعداد إرسال رسائل بريد إلكتروني ونصوص SMS للعملاء عند حدوث أحداث معينة في النظام. يتم فتح
          تطبيق البريد أو الرسائل على جهاز المستخدم لإتمام الإرسال.
        </p>
        <p className="rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
          يستخدم البيع السريع ونقاط البيع حاليًا قالب اعتماد الفاتورة. تظهر القوالب الأخرى هنا
          للإعداد ولا تطلق رسائل من تلقاء نفسها.
        </p>
        <EmailSMSNotificationSettings />
      </div>
    </AppShell>
  );
}

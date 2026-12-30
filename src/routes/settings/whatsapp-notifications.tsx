/**
 * whatsapp-notifications.tsx
 * صفحة إعدادات إشعارات العملاء عبر واتساب.
 * المسار: /settings/whatsapp-notifications
 */

import { createFileRoute } from "@tanstack/react-router";
import { SettingsNav } from "@/components/SettingsNav";
import { AppShell } from "@/components/AppShell";
import { WhatsAppNotificationSettings } from "@/components/whatsapp-notifications-settings";
import { QuickWhatsAppTemplatesEditor } from "@/components/whatsapp/QuickWhatsAppTemplatePicker";
import { useAuth } from "@/lib/use-auth";
import { useOptionalFeatures } from "@/lib/optional-features";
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
  const { session } = useAuth();
  const { features } = useOptionalFeatures(session?.user.id);
  return (
    <AppShell title="إشعارات واتساب العملاء">
      <SettingsNav current="/settings/whatsapp-notifications" />
      <div className="space-y-3 sm:p-2">
        <div className="flex items-center gap-2 mb-6">
          <Phone className="h-6 w-6" />
          <h1 className="text-xl font-bold">إشعارات العملاء عبر واتساب</h1>
        </div>
        <p className="text-muted-foreground mb-6">
          إعداد إرسال رسائل واتساب تلقائياً للعملاء عند حدوث أحداث معينة في النظام. يتم فتح رابط
          واتساب على جهاز المستخدم لإتمام الإرسال.
        </p>
        <p className="rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
          يستخدم البيع السريع ونقاط البيع حاليًا قالب اعتماد الفاتورة. تظهر القوالب الأخرى هنا
          للإعداد ولا تطلق رسائل من تلقاء نفسها.
        </p>
        <WhatsAppNotificationSettings />
        {features.whatsappQuickTemplates && (
          <QuickWhatsAppTemplatesEditor userId={session?.user.id} />
        )}
      </div>
    </AppShell>
  );
}

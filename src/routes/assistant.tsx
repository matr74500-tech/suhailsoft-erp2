/**
 * assistant.tsx
 * صفحة المساعد التجاري المجاني.
 * المسار: /assistant
 */

import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { AssistantDashboard } from "@/components/assistant-dashboard";
import { Users, ShoppingCart, AlertCircle, Clock, FileText } from "lucide-react";

export const Route = createFileRoute("/assistant")({
  head: () => ({
    meta: [
      {
        title: "المساعد التجاري المجاني | نظام المخزون الذكي",
      },
      {
        name: "description",
        content:
          "مساعد ذكي مجاني لمتابعة العملاء المتأخرين في السداد، الأصناف الناقصة، الراكدة، والقريبة من انتهاء الصلاحية، وإرسال العروض والتقارير التلقائية.",
      },
      { property: "og:title", content: "المساعد التجاري المجاني | نظام المخزون الذكي" },
      {
        property: "og:description",
        content:
          "مساعد ذكي مجاني لمتابعة العملاء والمخزون، إرسال العروض، والتقارير التلقائية. لا يتطلب أي خدمات خارجية مدفوعة.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AssistantPage,
});

function AssistantPage() {
  return (
    <AppShell title="المساعد التجاري المجاني">
      <div className="p-6">
        <div className="flex items-center gap-2 mb-6">
          <Users className="h-6 w-6" />
          <ShoppingCart className="h-6 w-6 ml-2" />
          <AlertCircle className="h-6 w-6 ml-2 text-warning" />
          <h1 className="text-xl font-bold">المساعد التجاري المجاني</h1>
        </div>
        <p className="text-muted-foreground mb-6">
          مساعد ذكي مجاني يساعدك في متابعة العملاء المتأخرين في السداد، والأصناف الناقصة، والراكدة،
          والقريبة من انتهاء الصلاحية، مع إمكانية إرسال العروض والتقارير عبر واتساب وبريد إلكتروني
          ورسائل SMS. لا يتطلب أي خدمات خارجية مدفوعة.
        </p>
        <AssistantDashboard />
      </div>
    </AppShell>
  );
}

export default AssistantPage;

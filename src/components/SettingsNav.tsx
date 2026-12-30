import { Link } from "@tanstack/react-router";
import {
  Bell,
  Building2,
  Clock,
  DatabaseBackup,
  LayoutGrid,
  Mail,
  Palette,
  Printer,
  RefreshCw,
  ScanBarcode,
  Settings,
  Share2,
  ShoppingCart,
  Tags,
  Users,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { ADMIN_ONLY } from "@/components/app-navigation";
import { useAuth } from "@/lib/use-auth";
import { pageForPath } from "@/lib/permissions";
import type { FileRouteTypes } from "@/routeTree.gen";

type Item = { to: FileRouteTypes["fullPaths"]; label: string; hint: string; icon: LucideIcon };
const GROUPS = [
  {
    title: "المنشأة والمخزون",
    items: [
      {
        to: "/settings",
        label: "الإعدادات العامة",
        hint: "الفئات والمستودعات وطرق الدفع",
        icon: Settings,
      },
      {
        to: "/settings_establishment",
        label: "بيانات المنشأة",
        hint: "الاسم والشعار وبيانات التواصل",
        icon: Building2,
      },
    ],
  },
  {
    title: "المبيعات والطباعة",
    items: [
      {
        to: "/settings_sales",
        label: "إعدادات البيع",
        hint: "القيم الافتراضية للفاتورة",
        icon: ShoppingCart,
      },
      {
        to: "/sales_settings",
        label: "المبيعات والطباعة",
        hint: "خيارات الفواتير والطابعات",
        icon: Printer,
      },
      { to: "/barcode_labels", label: "ملصقات الباركود", hint: "حجم الملصق وحقوله", icon: Tags },
      {
        to: "/scanner_settings",
        label: "ماسح الباركود",
        hint: "مسح الأصناف وإدخالها",
        icon: ScanBarcode,
      },
    ],
  },
  {
    title: "المشاركة والإشعارات",
    items: [
      {
        to: "/share_settings",
        label: "مشاركة المستندات",
        hint: "طرق مشاركة الفواتير والسندات",
        icon: Share2,
      },
      {
        to: "/settings/whatsapp-notifications",
        label: "إشعارات واتساب",
        hint: "قوالب رسائل العملاء",
        icon: Bell,
      },
      {
        to: "/settings/email-sms-notifications",
        label: "البريد والرسائل النصية",
        hint: "قوالب البريد وSMS",
        icon: Mail,
      },
    ],
  },
  {
    title: "واجهة النظام",
    items: [
      { to: "/ui_theme", label: "مظهر الواجهة", hint: "ألوان وخطوط النظام", icon: Palette },
      {
        to: "/system_timezone",
        label: "التوقيت",
        hint: "المنطقة وتنسيق التاريخ والساعة",
        icon: Clock,
      },
      {
        to: "/home_shortcuts",
        label: "اختصارات الرئيسية",
        hint: "ترتيب الوصول إلى الشاشات",
        icon: LayoutGrid,
      },
    ],
  },
  {
    title: "الإدارة",
    items: [
      {
        to: "/users",
        label: "المستخدمون والصلاحيات",
        hint: "الأدوار والوصول إلى الشاشات",
        icon: Users,
      },
      {
        to: "/settings/sync-center",
        label: "مركز المزامنة والتعارضات",
        hint: "متابعة العمليات المعلقة وحل التعارضات",
        icon: RefreshCw,
      },
      { to: "/backup", label: "النسخ الاحتياطي", hint: "النسخ والاستعادة", icon: DatabaseBackup },
      {
        to: "/cleanup",
        label: "تصفير وتنظيف البيانات",
        hint: "تصفير أرصدة المخزون أو تهيئة البيانات",
        icon: Trash2,
      },
    ],
  },
] as const satisfies readonly { title: string; items: readonly Item[] }[];

type SettingsPath = (typeof GROUPS)[number]["items"][number]["to"];

export function SettingsNav({ current }: { current: SettingsPath }) {
  const { canPage, can } = useAuth();
  const isAdmin = can("admin");
  const groups = GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      ({ to }) => canPage(pageForPath(to)) && (!ADMIN_ONLY.includes(to) || isAdmin),
    ),
  })).filter(({ items }) => items.length > 0);
  const currentItem = groups.flatMap(({ items }) => items).find(({ to }) => to === current);

  return (
    <nav
      aria-label="أقسام الإعدادات"
      className="mb-5 rounded-xl border bg-card p-3 sm:p-4 print:hidden"
    >
      <details open={current === "/settings"}>
        <summary className="cursor-pointer rounded-sm text-sm font-bold focus-visible:outline focus-visible:outline-primary">
          مركز الإعدادات{currentItem ? ` · ${currentItem.label}` : ""}
        </summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {groups.map(({ title, items }) => (
            <div key={title} className="min-w-0 rounded-lg border bg-background p-2">
              <h2 className="px-2 py-1 text-xs font-bold text-muted-foreground">{title}</h2>
              {items.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={item.to === current ? "page" : undefined}
                  className="flex min-h-11 items-center gap-2 rounded-md p-2 hover:bg-accent aria-[current=page]:bg-primary/10 aria-[current=page]:text-primary"
                >
                  <item.icon className="size-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{item.label}</span>
                    <span className="block text-xs text-muted-foreground">{item.hint}</span>
                  </span>
                </Link>
              ))}
            </div>
          ))}
        </div>
      </details>
    </nav>
  );
}

/**
 *whatsapp-notifications.ts
 * مكتبة إرسال إشعارات العملاء التلقائية عبر واتساب.
 *
 * تستخدم دالة buildWhatsAppUrl الموجودة بالفعل لبناء روابط wa.me
 * ولا تقوم بإرسال رسائل فعالة عبر خوادم خارجية (يعتمد على تطبيق واتساب المثبت على الجهاز).
 * يمكن تفعيل/تعطيل الإشعارات لكل نوع حدث عبر إعدادات النظام.
 */

import { buildWhatsAppUrl } from "@/lib/share";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

/** أنواع الأحداث التي يمكن إرسال إشعار عنها للعميل */
export type WhatsAppEventType =
  | "sale_posted" // تم ترحيل فاتورة بيع
  | "sale_returned" // تم ترحيل مرتجع بيع
  | "sale_cancelled" // تم إلغاء فاتورة بيع
  | "voucher_posted" // تم ترحيل سند
  | "payment_received" // تم استلام دفعة
  | "order_ready"; // الطلب جاهز للاستلام (للمبيعات المؤجلة)

/** قالب رسالة افتراضي لكل نوع حدث (بالعربية) */
export const DEFAULT_TEMPLATES: Record<WhatsAppEventType, string> = {
  sale_posted:
    "مرحباً {{customerName}}، thank you for your purchase!\nفاتورتك رقم {{invoiceNumber}} قد تم اعتمادها.\nالمجموع: {{total}} ر.ي\nتاريخ: {{date}}\nشكراً لتعاملكم مع {{shopName}}",
  sale_returned:
    "مرحباً {{customerName}}، تم اعتماد مرتجع بيع رقم {{returnNumber}}.\nالمبلغ المسترد: {{total}} ر.ي\nتاريخ: {{date}}\n{{shopName}}",
  sale_cancelled:
    "مرحباً {{customerName}}، تم إلغاء فاتورة رقم {{invoiceNumber}}.\nإذا كان لديك أي استفسار، يرجى التواصل معنا.\n{{shopName}}",
  voucher_posted:
    "مرحباً {{customerName}}، تم ترحيل السند رقم {{voucherNumber}}.\nالمبلغ: {{amount}} ر.ي\nتاريخ: {{date}}\n{{shopName}}",
  payment_received:
    "مرحباً {{customerName}}، تم استلام دفعة بقيمة {{amount}} ر.ي.\nرقم الفاتورة: {{invoiceNumber}}\nتاريخ: {{date}}\n{{shopName}}",
  order_ready:
    "مرحباً {{customerName}}، طلبك رقم {{orderNumber}} جاهز للاستلام.\nيمكنك زيارة المتجر خلال ساعات العمل.\n{{shopName}}",
};

/** حالة القالب في الإعدادات */
export type WhatsAppTemplateSettings = {
  enabled: boolean;
  template: string;
};

/** إعدادات الإشعارات لكل نوع حدث */
export type WhatsAppNotificationSettings = Record<WhatsAppEventType, WhatsAppTemplateSettings>;

/** النتيجة المرجعة من دالة الإرسال */
export type WhatsAppSendResult =
  { status: "opened"; url: string } | { status: "error"; message: string };

/**
 * جلب إعدادات إشعارات واتساب من جدول share_settings.
 * يتم تخزين الإعدادات ك JSONB في حقل whatsapp_notifications внутри سجلات share_settings.
 */
export async function getWhatsAppSettings(): Promise<WhatsAppNotificationSettings> {
  try {
    const { data } = await supabase
      .from("share_settings")
      .select("share_methods")
      .eq("document_type", "whatsapp_notifications")
      .maybeSingle();

    const raw = data?.share_methods as unknown as WhatsAppNotificationSettings | null;
    if (!raw) {
      // الإعدادات الافتراضية: सभी الأحداث مفعلة بالقوالب الافتراضية
      const defaults: WhatsAppNotificationSettings = {} as WhatsAppNotificationSettings;
      for (const event of Object.keys(DEFAULT_TEMPLATES) as WhatsAppEventType[]) {
        defaults[event] = { enabled: true, template: DEFAULT_TEMPLATES[event] };
      }
      return defaults;
    }
    return raw;
  } catch {
    const defaults: WhatsAppNotificationSettings = {} as WhatsAppNotificationSettings;
    for (const event of Object.keys(DEFAULT_TEMPLATES) as WhatsAppEventType[]) {
      defaults[event] = { enabled: true, template: DEFAULT_TEMPLATES[event] };
    }
    return defaults;
  }
}

/**
 * حفظ إعدادات إشعارات واتساب في جدول share_settings.
 */
export async function saveWhatsAppSettings(settings: WhatsAppNotificationSettings): Promise<void> {
  const { error } = await supabase
    .from("share_settings")
    .upsert({
      document_type: "whatsapp_notifications",
      auto_share: true,
      share_methods: settings,
      default_message: "إشعارات العملاء عبر واتساب",
      require_confirmation: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .select();

  if (error) throw error;
}

/**
 * استبدال متغيرات القالب بالقيم الفعلية.
 */
function renderTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key) => {
    const value = values[key];
    return value !== undefined ? String(value) : `{{${key}}}`;
  });
}

/**
 * بناء رابط واتساب للعميل مع رسالة مخصصة.
 * يُرجع الرابط ليتم فتحه في نافذة جديدة أو نسخه.
 */
export function buildCustomerWhatsAppUrl(
  phone: string,
  template: string,
  values: Record<string, string | number>,
): string {
  const message = renderTemplate(template, values);
  return buildWhatsAppUrl(message, phone);
}

/**
 * إرسال إشعار واتساب للعميل (يفتح رابط wa.me في نفس النافذة أو نافذة جديدة).
 * لا يرسل رسالة فعالة عبر خادم، بل يعتمد على تطبيق واتساب للمستخدم.
 */
export async function sendCustomerWhatsAppNotification(
  phone: string,
  eventType: WhatsAppEventType,
  values: Record<string, string | number>,
  settings: WhatsAppNotificationSettings,
): Promise<WhatsAppSendResult> {
  const eventSetting = settings[eventType];
  if (!eventSetting?.enabled) {
    return { status: "error", message: "الإشعارات معطلة لهذا النوع من الأحداث" };
  }

  if (!phone) {
    return { status: "error", message: "رقم هاتف العميل غير متوفر" };
  }

  const url = buildCustomerWhatsAppUrl(phone, eventSetting.template, values);
  return { status: "opened", url };
}

/**
 * استخراج رقم هاتف العميل من سجل العميل.
 */
export function getCustomerPhone(customer: { phone?: string | null } | null): string | null {
  if (!customer) return null;
  return customer.phone || null;
}

/**
 * قيم القالب comunes لفاتورة بيع.
 */
export function buildSaleTemplateValues(
  invoice: {
    number?: number | string;
    display_number?: string | null;
    total_yer?: number;
    document_date?: string | null;
    customer_name?: string | null;
  },
  shopName: string,
): Record<string, string | number> {
  return {
    customerName: invoice.customer_name ?? "عميل",
    invoiceNumber: invoice.display_number ?? invoice.number ?? "",
    total: invoice.total_yer ?? 0,
    date: invoice.document_date ?? new Date().toISOString().slice(0, 10),
    shopName,
  };
}

/**
 * إرسال إشعار واتساب للعميل بعد نجاح ترحيل فاتورة بيع، إذا كان الإعداد مفعّلاً
 * وكان للعميل رقم هاتف مسجل. تُفتح الرابط في نافذة جديدة ليكمل المستخدم الإرسال عبر تطبيق واتساب.
 *
 * يُعاد `{ sent: false }` إذا كان الإرسال معطلاً أو لا يوجد هاتف أو العميل نقدي بدون هاتف.
 */
export async function notifySalePosted({
  invoice,
  customer,
  shopName,
  settings,
  onOpenUrl,
}: {
  invoice: {
    id: string;
    number?: number | string;
    display_number?: string | null;
    total_yer?: number;
    document_date?: string | null;
    customer_name?: string | null;
    customer_id?: string | null;
  };
  customer: { id: string; name?: string | null; phone?: string | null } | null;
  shopName: string;
  settings: WhatsAppNotificationSettings;
  onOpenUrl?: (url: string) => void;
}): Promise<{ sent: boolean; skippedReason?: string }> {
  const eventSetting = settings.sale_posted;
  if (!eventSetting?.enabled) {
    return { sent: false, skippedReason: "الإشعارات معطلة لفواتير البيع" };
  }

  if (!customer) {
    return { sent: false, skippedReason: "لا يوجد عميل مسجل على الفاتورة" };
  }

  const phone = customer.phone;
  if (!phone) {
    return { sent: false, skippedReason: "رقم هاتف العميل غير مسجل" };
  }

  const result = await sendCustomerWhatsAppNotification(
    phone,
    "sale_posted",
    buildSaleTemplateValues(invoice, shopName),
    settings,
  );

  if (result.status === "opened" && onOpenUrl) {
    onOpenUrl(result.url);
    return { sent: true };
  }

  return {
    sent: false,
    skippedReason: result.status === "error" ? result.message : "تعذر فتح رابط واتساب",
  };
}

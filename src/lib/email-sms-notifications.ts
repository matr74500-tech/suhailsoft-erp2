/**
 * email-sms-notifications.ts
 * مكتبة إرسال إشعارات العملاء عبر البريد الإلكتروني ورسائل SMS.
 *
 * النمط المطبق يشبه whatsapp-notifications.ts:
 * - تبني روابط mailto: و sms: لفتح تطبيقات البريد والرسائل على جهاز المستخدم.
 * - لا تتم عملية الإرسال عبر خادم خارجي (يعتمد على تطبيق المثبت على الجهاز).
 * - يمكن تفعيل/تعطيل الإشعارات لكل نوع حدث عبر إعدادات النظام.
 * - الإعدادات تُخزّن في جدول share_settings (نفس الجدول المستخدم لإعدادات المشاركة).
 */

import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

/** أنواع الأحداث التي يمكن إرسال إشعار عنها للعميل */
export type EmailSMSEventType =
  | "sale_posted" // تم ترحيل فاتورة بيع
  | "sale_returned" // تم ترحيل مرتجع بيع
  | "sale_cancelled" // تم إلغاء فاتورة بيع
  | "voucher_posted" // تم ترحيل سند
  | "payment_received" // تم استلام دفعة
  | "order_ready"; // الطلب جاهز للاستلام

/** حالة الإعداد لكل نوع حدث */
export type EmailSMSSettings = Record<
  EmailSMSEventType,
  {
    emailEnabled: boolean;
    emailTemplate: string;
    smsEnabled: boolean;
    smsTemplate: string;
  }
>;

/** قوالب افتراضية للبريد الإلكتروني (بالعربية) */
export const DEFAULT_EMAIL_TEMPLATES: Record<EmailSMSEventType, string> = {
  sale_posted:
    "مرحباً {{customerName}},\n\nشكراً لشرائك! تم اعتماد فاتورتك رقم {{invoiceNumber}}.\nالمجموع: {{total}} ر.ي\nالتاريخ: {{date}}\n\nشكراً لتعاملكم مع {{shopName}}",
  sale_returned:
    "مرحباً {{customerName}},\n\nتم اعتماد مرتجع البيع رقم {{returnNumber}}.\nالمبلغ المسترد: {{total}} ر.ي\nالتاريخ: {{date}}\n\n{{shopName}}",
  sale_cancelled:
    "مرحباً {{customerName}},\n\nتم إلغاء الفاتورة رقم {{invoiceNumber}}.\nإذا كان لديك أي استفسار، يرجى التواصل معنا.\n\n{{shopName}}",
  voucher_posted:
    "مرحباً {{customerName}},\n\nتم ترحيل السند رقم {{voucherNumber}}.\nالمبلغ: {{amount}} ر.ي\nالتاريخ: {{date}}\n\n{{shopName}}",
  payment_received:
    "مرحباً {{customerName}},\n\nتم استلام دفعة بقيمة {{amount}} ر.ي.\nرقم الفاتورة: {{invoiceNumber}}\nالتاريخ: {{date}}\n\n{{shopName}}",
  order_ready:
    "مرحباً {{customerName}},\n\nطلبك رقم {{orderNumber}} جاهز للاستلام.\nيمكنك زيارة المتجر خلال ساعات العمل.\n\n{{shopName}}",
};

/** قوالب افتراضية لرسائل SMS (قصيرة) */
export const DEFAULT_SMS_TEMPLATES: Record<EmailSMSEventType, string> = {
  sale_posted:
    "مرحباً {{customerName}}، تم اعتماد فاتورة #{{invoiceNumber}}. المجموع: {{total}} ر.ي. التاريخ: {{date}}. {{shopName}}",
  sale_returned:
    "مرحباً {{customerName}}، تم اعتماد مرتجع بيع #{{returnNumber}}. المبلغ المسترد: {{total}} ر.ي. التاريخ: {{date}}. {{shopName}}",
  sale_cancelled:
    "مرحباً {{customerName}}، تم إلغاء الفاتورة #{{invoiceNumber}}. للاستفسار تواصل معنا. {{shopName}}",
  voucher_posted:
    "مرحباً {{customerName}}، تم ترحيل السند #{{voucherNumber}}. المبلغ: {{amount}} ر.ي. التاريخ: {{date}}. {{shopName}}",
  payment_received:
    "مرحباً {{customerName}}، تم استلام دفعة بقيمة {{amount}} ر.ي. الفاتورة #{{invoiceNumber}}. التاريخ: {{date}}. {{shopName}}",
  order_ready:
    "مرحباً {{customerName}}، طلبك #{{orderNumber}} جاهز للاستلام. زرنا خلال ساعات العمل. {{shopName}}",
};

/** 가져 الإعدادات من جدول share_settings */
export async function getEmailSMSSettings(): Promise<EmailSMSSettings> {
  try {
    const { data } = await supabase
      .from("share_settings")
      .select("*")
      .in("document_type", ["email_notifications", "sms_notifications"])
      .order("document_type");

    const rows = data ?? [];
    const emailRow = rows.find((r) => r.document_type === "email_notifications");
    const smsRow = rows.find((r) => r.document_type === "sms_notifications");

    const defaults: EmailSMSSettings = {} as EmailSMSSettings;
    for (const event of Object.keys(DEFAULT_EMAIL_TEMPLATES) as EmailSMSEventType[]) {
      defaults[event] = {
        emailEnabled: true,
        emailTemplate: DEFAULT_EMAIL_TEMPLATES[event],
        smsEnabled: true,
        smsTemplate: DEFAULT_SMS_TEMPLATES[event],
      };
    }

    if (emailRow?.share_methods) {
      const emailMethods = emailRow.share_methods as unknown as Record<
        EmailSMSEventType,
        { enabled: boolean; template: string }
      >;
      for (const event of Object.keys(defaults) as EmailSMSEventType[]) {
        if (emailMethods?.[event]) {
          defaults[event].emailEnabled = emailMethods[event].enabled ?? true;
          defaults[event].emailTemplate =
            emailMethods[event].template ?? DEFAULT_EMAIL_TEMPLATES[event];
        }
      }
    }

    if (smsRow?.share_methods) {
      const smsMethods = smsRow.share_methods as unknown as Record<
        EmailSMSEventType,
        { enabled: boolean; template: string }
      >;
      for (const event of Object.keys(defaults) as EmailSMSEventType[]) {
        if (smsMethods?.[event]) {
          defaults[event].smsEnabled = smsMethods[event].enabled ?? true;
          defaults[event].smsTemplate = smsMethods[event].template ?? DEFAULT_SMS_TEMPLATES[event];
        }
      }
    }

    return defaults;
  } catch {
    const defaults: EmailSMSSettings = {} as EmailSMSSettings;
    for (const event of Object.keys(DEFAULT_EMAIL_TEMPLATES) as EmailSMSEventType[]) {
      defaults[event] = {
        emailEnabled: true,
        emailTemplate: DEFAULT_EMAIL_TEMPLATES[event],
        smsEnabled: true,
        smsTemplate: DEFAULT_SMS_TEMPLATES[event],
      };
    }
    return defaults;
  }
}

/** حفظ الإعدادات في جدول share_settings */
export async function saveEmailSMSSettings(settings: EmailSMSSettings): Promise<void> {
  const events = Object.keys(settings) as EmailSMSEventType[];

  const emailMethods: Record<string, { enabled: boolean; template: string }> = {};
  const smsMethods: Record<string, { enabled: boolean; template: string }> = {};

  for (const event of events) {
    emailMethods[event] = {
      enabled: settings[event].emailEnabled,
      template: settings[event].emailTemplate,
    };
    smsMethods[event] = {
      enabled: settings[event].smsEnabled,
      template: settings[event].smsTemplate,
    };
  }

  const now = new Date().toISOString();

  // حفظ إعدادات البريد الإلكتروني
  const { error: emailError } = await supabase.from("share_settings").upsert({
    document_type: "email_notifications",
    auto_share: events.some((e) => settings[e].emailEnabled),
    share_methods: emailMethods,
    default_message: "إشعارات العملاء عبر البريد الإلكتروني",
    require_confirmation: false,
    created_at: now,
    updated_at: now,
  });

  if (emailError) throw emailError;

  // حفظ إعدادات SMS
  const { error: smsError } = await supabase.from("share_settings").upsert({
    document_type: "sms_notifications",
    auto_share: events.some((e) => settings[e].smsEnabled),
    share_methods: smsMethods,
    default_message: "إشعارات العملاء عبر الرسائل النصية",
    require_confirmation: false,
    created_at: now,
    updated_at: now,
  });

  if (smsError) throw smsError;
}

/** استبدال متغيرات القالب بالقيم الفعلية */
function renderTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key) => {
    const value = values[key];
    return value !== undefined ? String(value) : `{{${key}}}`;
  });
}

/** بناء رابط بريد إلكتروني (mailto:) */
export function buildEmailUrl(to: string, subject: string, body: string): string {
  const encodedSubject = encodeURIComponent(subject);
  const encodedBody = encodeURIComponent(body);
  return `mailto:${to}?subject=${encodedSubject}&body=${encodedBody}`;
}

/** بناء رابط رسالة نصية (sms:) */
export function buildSmsUrl(to: string, body: string): string {
  const encodedBody = encodeURIComponent(body);
  return `sms:${to}?body=${encodedBody}`;
}

/** استخراج بريد العميل من سجل العميل */
export function getCustomerEmail(customer: { email?: string | null } | null): string | null {
  if (!customer) return null;
  return customer.email || null;
}

/** استخراج هاتف العميل من سجل العميل */
export function getCustomerPhone(customer: { phone?: string | null } | null): string | null {
  if (!customer) return null;
  return customer.phone || null;
}

/** قيم القالب لفاتورة بيع */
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

/** إرسال إشعار بريد الإلكتروني للعميل (يفتح تطبيق البريد على الجهاز) */
export async function sendCustomerEmailNotification(
  email: string,
  eventType: EmailSMSEventType,
  values: Record<string, string | number>,
  settings: EmailSMSSettings,
  onOpenUrl?: (url: string) => void,
): Promise<{ sent: boolean; skippedReason?: string }> {
  const eventSetting = settings[eventType];
  if (!eventSetting?.emailEnabled) {
    return { sent: false, skippedReason: "إشعارات البريد الإلكتروني معطلة لهذا النوع من الأحداث" };
  }

  if (!email) {
    return { sent: false, skippedReason: "بريد العميل الإلكتروني غير متوفر" };
  }

  const subject = renderTemplate(`إشعار من {{shopName}} - ${{ eventType }}`, {
    ...values,
    eventType,
  });
  const body = renderTemplate(eventSetting.emailTemplate, values);
  const url = buildEmailUrl(email, subject, body);

  if (onOpenUrl) {
    onOpenUrl(url);
    return { sent: true };
  }

  return { sent: false, skippedReason: "تعذر فتح رابط البريد الإلكتروني" };
}

/** إرسال إشعار رسالة نصية للعميل (يفتح تطبيق الرسائل على الجهاز) */
export async function sendCustomerSMSNotification(
  phone: string,
  eventType: EmailSMSEventType,
  values: Record<string, string | number>,
  settings: EmailSMSSettings,
  onOpenUrl?: (url: string) => void,
): Promise<{ sent: boolean; skippedReason?: string }> {
  const eventSetting = settings[eventType];
  if (!eventSetting?.smsEnabled) {
    return { sent: false, skippedReason: "إشعارات الرسائل النصية معطلة لهذا النوع من الأحداث" };
  }

  if (!phone) {
    return { sent: false, skippedReason: "رقم هاتف العميل غير متوفر" };
  }

  const body = renderTemplate(eventSetting.smsTemplate, values);
  const url = buildSmsUrl(phone, body);

  if (onOpenUrl) {
    onOpenUrl(url);
    return { sent: true };
  }

  return { sent: false, skippedReason: "تعذر فتح رابط الرسالة النصية" };
}

/** إرسال إشعار بيع عبر البريد الإلكتروني و SMS بعد نجاح ترحيل الفاتورة */
export async function notifySalePostedEmailSMS({
  invoice,
  customer,
  shopName,
  settings,
  onOpenEmailUrl,
  onOpenSmsUrl,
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
  customer: {
    id: string;
    name?: string | null;
    email?: string | null;
    phone?: string | null;
  } | null;
  shopName: string;
  settings: EmailSMSSettings;
  onOpenEmailUrl?: (url: string) => void;
  onOpenSmsUrl?: (url: string) => void;
}): Promise<{
  email: { sent: boolean; skippedReason?: string };
  sms: { sent: boolean; skippedReason?: string };
}> {
  const results = {
    email: { sent: false, skippedReason: "لا يوجد عميل" } as {
      sent: boolean;
      skippedReason?: string;
    },
    sms: { sent: false, skippedReason: "لا يوجد عميل" } as {
      sent: boolean;
      skippedReason?: string;
    },
  };

  if (!customer) return results;

  const email = customer.email;
  const phone = customer.phone;

  const values = buildSaleTemplateValues(invoice, shopName);

  if (email) {
    results.email = await sendCustomerEmailNotification(
      email,
      "sale_posted",
      values,
      settings,
      onOpenEmailUrl,
    );
  }

  if (phone) {
    results.sms = await sendCustomerSMSNotification(
      phone,
      "sale_posted",
      values,
      settings,
      onOpenSmsUrl,
    );
  }

  return results;
}

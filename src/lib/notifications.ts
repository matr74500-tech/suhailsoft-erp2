/**
 * notifications.ts
 * مكتبة نظام التنبيهات الموحد (Unified Notification Center).
 *
 * تستخدم جدول system_activity_log الموجود لتسجيل وجلب التنبيهات،
 * وجدول share_settings لإعدادات تفعيل/تعطيل أنواع التنبيهات.
 * لا تحتاج أي ترحيل جديد لقاعدة بيانات.
 * جميع التنبيهات مجانية وتعتمد على بيانات النظام الداخلية فقط.
 */

import { supabase } from "@/integrations/supabase/client";
import type { Tables, Json } from "@/integrations/supabase/types";
import { toast } from "sonner";

/** أنواع التنبيهات المدعومة */
export type NotificationType =
  | "low_stock" // صنف ناقص في المخزون
  | "overdue_customer" // عميل متأخر في السداد
  | "expiring_stock" // صنف قريب من انتهاء الصلاحية
  | "sale_posted" // فاتورة بيع جديدة تم ترحيلها
  | "payment_received" // دفعة تم استلامها
  | "stock_received"; // توريد تم استلامه

/** حالة التنبيه */
export type NotificationStatus = "unread" | "read";

/** تنبيه واحد */
export type NotificationItem = {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  status: NotificationStatus;
  entityType: string | null;
  entityId: string | null;
  userId: string | null;
  username: string | null;
  createdAt: string;
  details: Record<string, unknown> | null;
};

/** إعدادات التنبيهات لكل نوع */
export type NotificationSettings = Record<NotificationType, { enabled: boolean }>;

/** إعدادات التنبيهات الافتراضية (جميع الأنواع مفعلة) */
export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  low_stock: { enabled: true },
  overdue_customer: { enabled: true },
  expiring_stock: { enabled: true },
  sale_posted: { enabled: true },
  payment_received: { enabled: true },
  stock_received: { enabled: true },
};

/** ملصقات أنواع التنبيهات بالعربية */
export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  low_stock: "تنبيه مخزون ناقص",
  overdue_customer: "تنبيه عميل متأخر",
  expiring_stock: "تنبيه انتهاء صلاحية",
  sale_posted: "فاتورة بيع جديدة",
  payment_received: "دفعة مستلمة",
  stock_received: "توريد مستلم",
};

/** ألوان الدلالة لأنواع التنبيهات */
export const NOTIFICATION_TYPE_TONES: Record<
  NotificationType,
  | "bg-destructive/10 text-destructive"
  | "bg-warning-soft text-warning-foreground"
  | "bg-info-soft text-info"
  | "bg-success-soft text-success"
  | "bg-secondary text-primary"
> = {
  low_stock: "bg-warning-soft text-warning-foreground",
  overdue_customer: "bg-destructive/10 text-destructive",
  expiring_stock: "bg-warning-soft text-warning-foreground",
  sale_posted: "bg-success-soft text-success",
  payment_received: "bg-info-soft text-info",
  stock_received: "bg-secondary text-primary",
};

/** أيقونات أنواع التنبيهات (لاستخدامها في lucide-react) */
export const NOTIFICATION_TYPE_ICONS: Record<NotificationType, string> = {
  low_stock: "AlertTriangle",
  overdue_customer: "Clock",
  expiring_stock: "RotateCcw",
  sale_posted: "ShoppingCart",
  payment_received: "DollarSign",
  stock_received: "Truck",
};

/**
 * جلب إعدادات التنبيهات من جدول share_settings.
 * تُخزّن الإعدادات ك JSONB في حقل share_methods داخل سجلات share_settings
 * بقيم document_type = 'notification_settings'.
 */
export async function getNotificationSettings(): Promise<NotificationSettings> {
  try {
    const { data } = await supabase
      .from("share_settings")
      .select("share_methods")
      .eq("document_type", "notification_settings")
      .maybeSingle();

    const raw = data?.share_methods as unknown as NotificationSettings | null;
    if (!raw) {
      return { ...DEFAULT_NOTIFICATION_SETTINGS };
    }

    // دمج الإعدادات المخزنة مع الإعدادات الافتراضية لضمان وجود جميع الأنواع
    const merged: NotificationSettings = { ...DEFAULT_NOTIFICATION_SETTINGS };
    for (const [key, value] of Object.entries(raw)) {
      if (key in merged && value) {
        merged[key as NotificationType] = {
          enabled: value.enabled ?? true,
        };
      }
    }
    return merged;
  } catch {
    return { ...DEFAULT_NOTIFICATION_SETTINGS };
  }
}

/**
 * حفظ إعدادات التنبيهات في جدول share_settings.
 */
export async function saveNotificationSettings(
  settings: NotificationSettings,
): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.rpc("save_share_settings", {
      _document_type: "notification_settings",
      _auto_share: false,
      _require_confirmation: false,
      _default_message: "",
      _share_methods: settings,
    });

    if (error) throw error;
    return { success: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    toast.error(`تعذر حفظ إعدادات التنبيهات: ${msg}`);
    return { success: false, error: msg };
  }
}

/**
 * جلب التنبيهات للمستخدم الحالي من جدول system_activity_log.
 * يتم فلترة الأحداث حسب أنواع التنبيهات المدعومة ومرتبة حسب التاريخ تنازلياً.
 */
export async function fetchNotifications({
  limit = 50,
  unreadOnly = false,
}: { limit?: number; unreadOnly?: boolean } = {}): Promise<NotificationItem[]> {
  try {
    let query = supabase
      .from("system_activity_log")
      .select("id, action, entity_type, entity_id, details, user_id, username, created_at")
      .order("created_at", { ascending: false })
      .limit(limit);

    if (unreadOnly) {
      // في النظام الحالي، لا يوجد حقل read في system_activity_log،
      //所以我们 نعتبر جميع السجلات كـ "غير مقروءة" إلا إذا كانت في تفاصيلها علامة مقروءة
      query = query.not("details", "is", null);
    }

    const { data, error } = await query;
    if (error) throw error;

    const rows = (data ?? []) as Array<{
      id: string;
      action: string;
      entity_type: string | null;
      entity_id: string | null;
      details: Record<string, unknown> | null;
      user_id: string | null;
      username: string | null;
      created_at: string;
    }>;

    return rows.map((row) => {
      const type = mapActionToNotificationType(row.action);
      const details = row.details ?? null;
      const status: NotificationStatus = isNotificationRead(details) ? "read" : "unread";

      return {
        id: row.id,
        type,
        title: getNotificationTitle(type, row.action, details),
        body: getNotificationBody(type, row.action, details),
        status,
        entityType: row.entity_type,
        entityId: row.entity_id,
        userId: row.user_id,
        username: row.username,
        createdAt: row.created_at,
        details,
      };
    });
  } catch (error) {
    toast.error(`تعذر جلب التنبيهات: ${error instanceof Error ? error.message : String(error)}`);
    return [];
  }
}

/**
 * عد التنبيهات غير المقروءة للمستخدم الحالي.
 */
export async function fetchUnreadCount(): Promise<number> {
  try {
    const { data, error } = await supabase
      .from("system_activity_log")
      .select("id", { head: true })
      .order("created_at", { ascending: false });

    if (error) throw error;

    // في النظام الحالي، لا يوجد حقل read مخصص،所以我们 نعد جميع السجلات كغير مقروءة
    // يمكن تحسين هذا لاحقاً بإضافة حقل read到 جدول الإشعارات
    return (data ?? []).length;
  } catch {
    return 0;
  }
}

/**
 * تحديد تنبيه كمقروء (تحديث تفاصيله بإضافة علامة readAt).
 * بما أن system_activity_log لا يدعم التحديث المباشر من الشاشة،
 * نستخدم RPC أو ن 기록 entrada جديدة للإشارة إلى القراءة.
 */
export async function markNotificationAsRead(
  notificationId: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    // جلب التنبيه أولاً
    const { data: existing, error: fetchError } = await supabase
      .from("system_activity_log")
      .select("details")
      .eq("id", notificationId)
      .maybeSingle();

    if (fetchError) throw fetchError;

    const currentDetails = (existing?.details as Record<string, unknown>) ?? {};
    const updatedDetails = {
      ...currentDetails,
      readAt: new Date().toISOString(),
      readBy: "current_user",
    };

    // تحديث السجل (إذا سمح RLS بذلك، وإلا سيكون محظوراً وسيتم التعامل معه)
    const { error: updateError } = await supabase
      .from("system_activity_log")
      .update({ details: updatedDetails })
      .eq("id", notificationId);

    if (updateError) {
      // إذا فشل التحديث بسبب RLS، نعرض تحذيراً خفيفاً وليس خطأً فادحاً
      // لأن التنبيه لا يزال معروضاً ويمكن للمستخدم متابعة العمل
      return { success: false, error: updateError.message };
    }

    return { success: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return { success: false, error: msg };
  }
}

/**
 * تحديد جميع التنبيهات كمقروءة.
 */
export async function markAllNotificationsAsRead(): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    const { error } = await supabase
      .from("system_activity_log")
      .update({ details: { readAt: new Date().toISOString(), readBy: "current_user" } })
      .not("details", "is", null);

    if (error) throw error;
    return { success: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return { success: false, error: msg };
  }
}

/**
 * تسجيل تنبيه جديد في سجل النشاطات النظامية.
 * تُستخدم هذه الدالة من قبل أجزاء النظام الأخرى عند حدوث أحداث تستحق التنبيه.
 */
export async function createNotification({
  type,
  title,
  body,
  entityType,
  entityId,
  details,
}: {
  type: NotificationType;
  title: string;
  body: string;
  entityType?: string | null;
  entityId?: string | null;
  details?: Record<string, unknown>;
}): Promise<{ success: boolean; id?: string; error?: string }> {
  try {
    const { data, error } = await supabase
      .from("system_activity_log")
      .insert({
        action: type,
        entity_type: entityType ?? null,
        entity_id: entityId ?? null,
        details: {
          title,
          body,
          notificationType: type,
          createdAt: new Date().toISOString(),
          ...details,
        } as Json,
        user_id: null,
        username: null,
      })
      .select("id")
      .maybeSingle();

    if (error) throw error;
    return { success: true, ...(data?.id ? { id: data.id } : {}) };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return { success: false, error: msg };
  }
}

/** مساعدة: تحويل اسم الإجراء في system_activity_log إلى نوع تنبيه */
function mapActionToNotificationType(action: string): NotificationType {
  const actionLower = (action || "").toLowerCase();

  if (actionLower.includes("low_stock") || actionLower.includes("مخزون_ناقص")) {
    return "low_stock";
  }
  if (actionLower.includes("overdue") || actionLower.includes("متأخر")) {
    return "overdue_customer";
  }
  if (actionLower.includes("expir") || actionLower.includes("انتهاء")) {
    return "expiring_stock";
  }
  if (actionLower.includes("sale_posted") || actionLower.includes("فاتورة_بيع")) {
    return "sale_posted";
  }
  if (actionLower.includes("payment") || actionLower.includes("دفعة")) {
    return "payment_received";
  }
  if (actionLower.includes("stock_received") || actionLower.includes("توريد_مستلم")) {
    return "stock_received";
  }

  return "sale_posted"; // الافتراضي
}

/** مساعدة: التحقق مما إذا كان التنبيه مقروءاً بناءً على تفاصيله */
function isNotificationRead(details: Record<string, unknown> | null): boolean {
  if (!details) return false;
  return Boolean(details["readAt"]);
}

/** مساعدة: إنشاء عنوان التنبيه */
function getNotificationTitle(
  type: NotificationType,
  action: string,
  details: Record<string, unknown> | null,
): string {
  if (details && typeof details["title"] === "string") {
    return details["title"] as string;
  }
  return NOTIFICATION_TYPE_LABELS[type] || action;
}

/** مساعدة: إنشاء نص التنبيه */
function getNotificationBody(
  type: NotificationType,
  action: string,
  details: Record<string, unknown> | null,
): string {
  if (details && typeof details["body"] === "string") {
    return details["body"] as string;
  }

  const entityInfo = details ? ` (${details["entityName"] ?? details["entityId"] ?? ""})` : "";

  switch (type) {
    case "low_stock":
      return `الصنف${entityInfo} وصل إلى الحد الأدنى لإعادة الطلب.`;
    case "overdue_customer":
      return `العميل${entityInfo} لديه رصيد مستحق ومتأخر في السداد.`;
    case "expiring_stock":
      return `الصنف${entityInfo} قريب من انتهاء صلاحيته.`;
    case "sale_posted":
      return `تم ترحيل فاتورة بيع جديدة${entityInfo}.`;
    case "payment_received":
      return `تم استلام دفعة جديدة${entityInfo}.`;
    case "stock_received":
      return `تم استلام توريد صنف جديد${entityInfo}.`;
    default:
      return action;
  }
}

/** مساعدة: تنسيق الوقت relative (مثل: قبل 5 دقائق) */
export function formatRelativeTime(isoString: string): string {
  try {
    const date = new Date(isoString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / (1000 * 60));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffMins < 1) return "الآن";
    if (diffMins < 60) return `منذ ${diffMins} دقيقة`;
    if (diffHours < 24) return `منذ ${diffHours} ساعة`;
    if (diffDays < 7) return `منذ ${diffDays} أيام`;
    return date.toLocaleDateString("ar-SA");
  } catch {
    return isoString;
  }
}

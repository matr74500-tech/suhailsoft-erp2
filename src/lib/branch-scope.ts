/**
 * branch-scope.ts
 * وسط مركزي لفلترة البيانات حسب الفرع الحالي.
 *
 * قبل تطبيق ترحيل 008 لا توجد جدول branches/أعمدة branch_id، لذلك:
 * - نتحقق من توفّر دعم الفروع مرة واحدة لكل جلسة.
 * - إن لم يتوفر تُنفّذ الاستعلام بدون فلتر (السلوك الحالي) دون كسر التطبيق.
 * - إن ظهر خطأ "branch_id does not exist" نُعيد تنفيذ الاستعلام بدون فلتر له.
 *
 * بعد تطبيق 008: تُفلتر الاستعلامات الممرّرة عبر branchScoped بالفرع الحالي.
 */

import { supabase } from "@/integrations/supabase/client";
import { errorMessage } from "./utils";
import { getCurrentBranchId } from "./branches";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyBuilder = any;
type ApplyFilter = <Q extends AnyBuilder>(query: Q) => Q;

type SupportState = "unknown" | "enabled" | "disabled";

let support: SupportState = "unknown";
let warned = false;

function isMissingBranchColumn(error: unknown): boolean {
  const message = errorMessage(error);
  return (
    /branch_id/.test(message) &&
    /does not exist|could not find|invalid schema|cache relation not found/i.test(message)
  );
}

async function detectBranchSupport(client: AnyBuilder = supabase): Promise<boolean> {
  if (support === "enabled") return true;
  if (support === "disabled") return false;
  try {
    const { error } = await client.from("branches").select("id").limit(1);
    support = error ? "disabled" : "enabled";
  } catch {
    support = "disabled";
  }
  return support === "enabled";
}

/** هل دعم الفروع متاح في القاعدة؟ (يُختبَر مرة واحدة لكل جلسة) */
export async function branchSupportEnabled(client: AnyBuilder = supabase): Promise<boolean> {
  return detectBranchSupport(client);
}

/** تعطيل الفلترة مؤقتًا (مثلًا بعد تطبيق ترحيل جزئي) */
export function disableBranchSupport(): void {
  support = "disabled";
}

/**
 * ينفّذ استعلامًا مع فلترة الفرع الحالي إن كان دعم الفروع متاحًا.
 * تمرّر دالة تستقبل `apply` وتضيف الفلتر إلى الاستعلام قبل التنفيذ.
 *
 * مثال:
 *   const { data, error } = await branchScoped((apply) =>
 *     apply(supabase.from("sales_invoices").select("*"))
 *   );
 */
export function branchScoped<T extends AnyBuilder>(
  run: (applyFilter: ApplyFilter) => T,
  client?: AnyBuilder,
): Promise<Awaited<T>>;
export async function branchScoped<T>(
  run: (applyFilter: ApplyFilter) => T | Promise<T>,
  client: AnyBuilder = supabase,
): Promise<T> {
  const enabled = await detectBranchSupport(client);
  const apply: ApplyFilter = (query) =>
    (enabled ? (query as AnyBuilder).eq("branch_id", getCurrentBranchId()) : query) as never;

  try {
    return (await run(apply)) as T;
  } catch (error) {
    if (enabled && isMissingBranchColumn(error)) {
      // جدول/عمود غير متاح بعد (مثلًا قبل تطبيق 008 أو جدول غير مشمول فيه) —
      // نفّذ هذا الاستعلام بدون فلتر مع الإبقاء على دعم الفروع للمبرّدات الأخرى.
      if (!warned) {
        warned = true;
        console.warn("[branch] تعذّر تطبيق فلتر الفرع على استعلام؛ نُفّذ بدون فلتر له.");
      }
      return (await run((query) => query)) as T;
    }
    throw error;
  }
}

/** يضيف فلتر الفرع إلى استعلام جاهز (للاستخدام المباشر بعد الحصول على الحالة). */
export function applyBranchFilter<Q extends AnyBuilder>(query: Q, enabled: boolean): Q {
  return (enabled ? (query as AnyBuilder).eq("branch_id", getCurrentBranchId()) : query) as Q;
}

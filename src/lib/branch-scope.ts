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
import { getCurrentBranchId } from "./branches";
import { isMissingBranchesTable, requestErrorMessage } from "./request-error";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyBuilder = any;
type ApplyFilter = <Q extends AnyBuilder>(query: Q) => Q;

type SupportState = "unknown" | "enabled" | "disabled";

const BRANCH_SUPPORT_KEY = "smart_inventory_branch_support_v1";
const supportByClient = new WeakMap<object, SupportState>();
let disabled = false;
let warned = false;

function readStoredSupport(): SupportState {
  if (typeof window === "undefined") return "unknown";
  try {
    const value = localStorage.getItem(BRANCH_SUPPORT_KEY);
    if (value === "enabled" || value === "disabled") return value;
  } catch {
    // Ignore storage read errors.
  }
  return "unknown";
}

function writeStoredSupport(state: "enabled" | "disabled"): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(BRANCH_SUPPORT_KEY, state);
  } catch {
    // Ignore storage quota errors.
  }
}

function isMissingBranchColumn(error: unknown): boolean {
  const message = requestErrorMessage(error);
  const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
  return (
    (code === undefined || code === "42703" || code === "PGRST204") &&
    /branch_id/.test(message) &&
    /does not exist|could not find|invalid schema|cache relation not found/i.test(message)
  );
}

function isTransientSupportError(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  if (error && typeof error === "object" && "code" in error && error.code) {
    return false;
  }
  return /network|fetch|offline|failed to fetch|connection|internet|timeout|abort/i.test(
    requestErrorMessage(error),
  );
}

async function detectBranchSupport(client: AnyBuilder = supabase): Promise<boolean> {
  if (disabled) return false;
  const isDefaultClient = client === supabase;
  let support = supportByClient.get(client) ?? "unknown";
  if (support === "unknown" && isDefaultClient) {
    const stored = readStoredSupport();
    if (stored !== "unknown") {
      support = stored;
      supportByClient.set(client, stored);
    }
  }
  if (support === "enabled") return true;
  if (support === "disabled") return false;
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return false;
  }
  try {
    const { error } = await client.from("branches").select("id").limit(1);
    if (error && !isMissingBranchesTable(error)) {
      if (isTransientSupportError(error)) return false;
      throw error;
    }
    const nextState: "enabled" | "disabled" = error ? "disabled" : "enabled";
    supportByClient.set(client, nextState);
    if (isDefaultClient) writeStoredSupport(nextState);
    return !error;
  } catch (error) {
    if (isTransientSupportError(error)) return false;
    throw error;
  }
}

/** هل دعم الفروع متاح في القاعدة؟ (يُختبَر مرة واحدة لكل جلسة) */
export async function branchSupportEnabled(client: AnyBuilder = supabase): Promise<boolean> {
  return detectBranchSupport(client);
}

/** تعطيل الفلترة مؤقتًا (مثلًا بعد تطبيق ترحيل جزئي) */
export function disableBranchSupport(): void {
  disabled = true;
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

  const retryUnfiltered = () => {
    if (!warned) {
      warned = true;
      console.warn("[branch] تعذّر تطبيق فلتر الفرع على استعلام؛ نُفّذ بدون فلتر له.");
    }
    return run((query) => query);
  };

  try {
    const result = await run(apply);
    const error =
      result && typeof result === "object" && "error" in result ? result.error : undefined;
    if (enabled && isMissingBranchColumn(error)) return retryUnfiltered() as Promise<T>;
    return result as T;
  } catch (error) {
    if (enabled && isMissingBranchColumn(error)) return retryUnfiltered() as Promise<T>;
    throw error;
  }
}

/** يضيف فلتر الفرع إلى استعلام جاهز (للاستخدام المباشر بعد الحصول على الحالة). */
export function applyBranchFilter<Q extends AnyBuilder>(query: Q, enabled: boolean): Q {
  return (enabled ? (query as AnyBuilder).eq("branch_id", getCurrentBranchId()) : query) as Q;
}

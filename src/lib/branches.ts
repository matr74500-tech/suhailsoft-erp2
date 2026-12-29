/**
 * branches.ts
 * مكتبة إدارة الفروع المتعددة (Multi-Branch Support).
 *
 * توفر دوال لجلب الفروع، اختيار الفرع الحالي، والتحقق من صلاحية الوصول للفرع.
 * يتم تخزين الفرع المختار في localStorage للبقاء بعد إعادة تحميل الصفحة.
 */

import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { isMissingBranchesTable } from "./request-error";
import { errorMessage } from "./utils";
import { toast } from "sonner";

/** مفتاح التخزين المحلي للفرع المختار */
const CURRENT_BRANCH_KEY = "smart_inventory_current_branch";

/** معرف الفرع الافتراضي (الفرع الرئيسي) */
export const DEFAULT_BRANCH_ID = "00000000-0000-0000-0000-000000000001";

/** نوع الفرع المولّد من مخطط قاعدة البيانات */
export type Branch = Tables<"branches">;

/** حالة اختيار الفرع */
export type BranchSelection = {
  branchId: string;
  branchName: string;
  branchCode: string;
};

const BRANCH_CACHE_TTL_MS = 60_000;
const BRANCH_STORAGE_KEY = "smart_inventory_branches_cache_v1";
let branchesCache: { data: Branch[]; expiresAt: number } | null = null;
let branchesInFlight: Promise<Branch[]> | null = null;

function readStoredBranches(): Branch[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(BRANCH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) return parsed as Branch[];
    if (parsed && typeof parsed === "object" && "data" in parsed && Array.isArray(parsed.data)) {
      return parsed.data as Branch[];
    }
  } catch {
    // Ignore storage read errors.
  }
  return null;
}

function writeStoredBranches(data: Branch[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(BRANCH_STORAGE_KEY, JSON.stringify({ data, savedAt: Date.now() }));
  } catch {
    // Ignore storage quota errors.
  }
}

function isUnavailableBranchError(error: unknown): boolean {
  if (isMissingBranchesTable(error)) return true;
  if (error && typeof error === "object" && "code" in error) {
    const code = String(error.code ?? "");
    if (code === "PGRST205" || code === "42P01") return true;
  }
  if (error instanceof TypeError) return true;
  const msg = errorMessage(error);
  return /network|fetch|offline|failed to fetch|connection|internet|timeout|abort/i.test(msg);
}

/** تفريغ ذاكرة التخزين المؤقت للفروع بعد أي تعديل */
export function invalidateBranchesCache(): void {
  branchesCache = null;
  branchesInFlight = null;
}

/** جلب جميع الفروع (مرتّبة حسب الاسم) مع تخزين مؤقت في الذاكرة وlocalStorage للعمل دون اتصال */
export async function fetchBranches(options?: {
  quietIfUnavailable?: boolean;
  forceRefresh?: boolean;
}): Promise<Branch[]> {
  if (!options?.forceRefresh && branchesCache && Date.now() < branchesCache.expiresAt) {
    return branchesCache.data;
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return branchesCache?.data ?? readStoredBranches() ?? [];
  }
  if (!options?.forceRefresh && branchesInFlight) {
    return branchesInFlight;
  }
  branchesInFlight = (async () => {
    try {
      const { data, error } = await supabase
        .from("branches")
        .select("*")
        .order("name", { ascending: true });

      if (error) throw error;
      const sorted = (data ?? []).sort((a, b) => a.name.localeCompare(b.name, "ar"));
      branchesCache = { data: sorted, expiresAt: Date.now() + BRANCH_CACHE_TTL_MS };
      writeStoredBranches(sorted);
      return sorted;
    } catch (error) {
      const cached = branchesCache?.data ?? readStoredBranches();
      if (
        (!options?.quietIfUnavailable || !isUnavailableBranchError(error)) &&
        !cached?.length &&
        !(typeof navigator !== "undefined" && !navigator.onLine)
      ) {
        toast.error(`تعذر جلب الفروع: ${errorMessage(error)}`);
      }
      return cached ?? [];
    } finally {
      branchesInFlight = null;
    }
  })();
  return branchesInFlight;
}

/** جلب الفرع الحالي المختار من التخزين المحلي أو القيمة الافتراضية */
export function getCurrentBranchId(): string {
  if (typeof window === "undefined") return DEFAULT_BRANCH_ID;
  try {
    const stored = localStorage.getItem(CURRENT_BRANCH_KEY);
    return stored ?? DEFAULT_BRANCH_ID;
  } catch {
    return DEFAULT_BRANCH_ID;
  }
}

/** حفظ الفرع الحالي المختار في التخزين المحلي */
export function setCurrentBranchId(branchId: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(CURRENT_BRANCH_KEY, branchId);
  } catch {
    // تجاهل خطأ التخزين المحلي
  }
}

/** جلب تفاصيل الفرع الحالي المختار (مع الرجوع للكاش دون اتصال) */
export async function getCurrentBranch(): Promise<Branch | null> {
  const branchId = getCurrentBranchId();
  const cached = (branchesCache?.data ?? readStoredBranches() ?? []).find((b) => b.id === branchId);
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return cached ?? null;
  }
  try {
    const { data, error } = await supabase
      .from("branches")
      .select("*")
      .eq("id", branchId)
      .maybeSingle();

    if (error) throw error;
    return data ?? cached ?? null;
  } catch {
    return cached ?? null;
  }
}

/** جلب كائن اختيار الفرع الحالي (المعرف، الاسم، الرمز) */
export async function getCurrentBranchSelection(): Promise<BranchSelection> {
  const branch = await getCurrentBranch();
  if (branch) {
    return {
      branchId: branch.id,
      branchName: branch.name,
      branchCode: branch.code,
    };
  }
  return {
    branchId: DEFAULT_BRANCH_ID,
    branchName: "الفرع الرئيسي",
    branchCode: "MAIN",
  };
}

/** التحقق مما إذا كان المستخدم يمكنه الوصول إلى فرع معين */
export async function canAccessBranch(branchId: string): Promise<boolean> {
  try {
    const currentBranchId = getCurrentBranchId();
    if (currentBranchId === branchId) return true;

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;

    const { data: profile } = await supabase
      .from("profiles")
      .select("branch_id")
      .eq("id", user.id)
      .maybeSingle();

    const userBranchId = profile?.branch_id ?? null;

    // إذا كان المستخدم مرتبطاً بفرع آخر فلا يصل إليه إلا المديرون
    return userBranchId === null || userBranchId === branchId;
  } catch {
    return false;
  }
}

/** جلب الفروع التي يمكن للمستخدم الحالي الوصول إليها */
export async function fetchAccessibleBranches(): Promise<Branch[]> {
  try {
    const allBranches = await fetchBranches();
    const accessible: Branch[] = [];

    for (const branch of allBranches) {
      if (await canAccessBranch(branch.id)) {
        accessible.push(branch);
      }
    }

    return accessible;
  } catch {
    return [];
  }
}

/** إنشاء فرع جديد */
export async function createBranch({
  name,
  code,
  address,
  phone,
  is_active = true,
}: {
  name: string;
  code: string;
  address?: string | undefined;
  phone?: string | undefined;
  is_active?: boolean;
}): Promise<{ success: boolean; branch?: Branch; error?: string }> {
  try {
    const { data, error } = await supabase
      .from("branches")
      .insert({
        name,
        code,
        address: address ?? null,
        phone: phone ?? null,
        is_active,
      })
      .select()
      .maybeSingle();

    if (error) throw error;
    invalidateBranchesCache();
    return { success: true, ...(data ? { branch: data } : {}) };
  } catch (error) {
    const msg = errorMessage(error);
    toast.error(`تعذر إنشاء الفرع: ${msg}`);
    return { success: false, error: msg };
  }
}

/** تحديث فرع موجود */
export async function updateBranch({
  id,
  name,
  code,
  address,
  phone,
  is_active,
}: {
  id: string;
  name?: string;
  code?: string;
  address?: string | null;
  phone?: string | null;
  is_active?: boolean;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase
      .from("branches")
      .update({
        ...(name !== undefined ? { name } : {}),
        ...(code !== undefined ? { code } : {}),
        ...(address !== undefined ? { address } : {}),
        ...(phone !== undefined ? { phone } : {}),
        ...(is_active !== undefined ? { is_active } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);

    if (error) throw error;
    invalidateBranchesCache();
    return { success: true };
  } catch (error) {
    const msg = errorMessage(error);
    toast.error(`تعذر تحديث الفرع: ${msg}`);
    return { success: false, error: msg };
  }
}

/** حذف (تعطيل) فرع */
export async function deleteBranch(id: string): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    // لا نسمح بحذف الفرع الافتراضي
    if (id === DEFAULT_BRANCH_ID) {
      toast.error("لا يمكن حذف الفرع الرئيسي");
      return { success: false, error: "لا يمكن حذف الفرع الرئيسي" };
    }

    const { error } = await supabase
      .from("branches")
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq("id", id);

    if (error) throw error;
    invalidateBranchesCache();
    return { success: true };
  } catch (error) {
    const msg = errorMessage(error);
    toast.error(`تعذر تعطيل الفرع: ${msg}`);
    return { success: false, error: msg };
  }
}

/** helper: تنسيق اسم الفرع للعرض */
export function formatBranchLabel(branch: Branch): string {
  return `${branch.name} (${branch.code})`;
}

/** helper: التحقق إذا كان الفرع نشطاً */
export function isBranchActive(branch: Branch | null): boolean {
  return branch?.is_active ?? false;
}

/** جلب عدد الفروع النشطة */
export async function fetchActiveBranchesCount(): Promise<number> {
  try {
    const { count, error } = await supabase
      .from("branches")
      .select("*", { count: "exact", head: true })
      .eq("is_active", true);

    if (error) throw error;
    return count ?? 0;
  } catch {
    return 0;
  }
}

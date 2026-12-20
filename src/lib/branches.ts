import { requestErrorMessage, isMissingBranchesTable } from "@/lib/request-error";
/**
 * branches.ts
 * مكتبة إدارة الفروع المتعددة (Multi-Branch Support).
 *
 * توفر دوال لجلب الفروع، اختيار الفرع الحالي، والتحقق من صلاحية الوصول للفرع.
 * يتم تخزين الفرع المختار في localStorage للبقاء بعد إعادة تحميل الصفحة.
 *
 * ملاحظة: جدول branches غير موجود في أنواع Supabase المولدة،
 * لذا نستخدم نوع محلي ونسدّد الاستعلامات عبره.
 */

import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

/** مفتاح التخزين المحلي للفرع المختار */
const CURRENT_BRANCH_KEY = "smart_inventory_current_branch";

/** معرف الفرع الافتراضي (الفرع الرئيسي) */
export const DEFAULT_BRANCH_ID = "00000000-0000-0000-0000-000000000001";

/** نوع الفرع (يُعرّف محلياً لعدم الاعتماد على نوع مولد لجدول branches) */
export type Branch = {
  id: string;
  name: string;
  code: string;
  address: string | null;
  phone: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

/** حالة اختيار الفرع */
export type BranchSelection = {
  branchId: string;
  branchName: string;
  branchCode: string;
};

/** خطأ Supabase مبسّط */
type SupabaseError = { message: string };

/** نتيجة استعلام جلب الفروع */
type BranchListResult = { data: Branch[] | null; error: SupabaseError | null };
type SingleBranchResult = { data: Branch | null; error: SupabaseError | null };
type UpdateResult = { error: SupabaseError | null };

/** بناء استعلامات جدول branches بأنواع محلية (الجدول غير مولد في أنواع Supabase) */
type BranchesQuery = {
  select: (columns?: string) => BranchesQuery;
  order: (column: string, options: { ascending: boolean }) => Promise<BranchListResult>;
  eq: (column: string, value: string) => BranchesQuery;
  maybeSingle: () => Promise<SingleBranchResult>;
  insert: (values: Record<string, unknown>) => BranchesQuery;
  update: (values: Record<string, unknown>) => {
    eq: (column: string, value: string) => Promise<UpdateResult>;
  };
};

type BranchCountQuery = {
  select: (columns: string, options: { count: "exact"; head: boolean }) => BranchCountQuery;
  eq: (
    column: string,
    value: string | boolean,
  ) => Promise<{ count: number | null; error: SupabaseError | null }>;
};

type BranchTableClient = {
  from: (table: "branches") => BranchesQuery & BranchCountQuery;
};

/** عميل Supabase مع أنواع محلية لجدول branches */
const branchClient = supabase as unknown as BranchTableClient;

/** جلب جميع الفروع (مرتّبة حسب الاسم) */
export async function fetchBranches(options?: { quietIfUnavailable?: boolean }): Promise<Branch[]> {
  try {
    const { data, error } = await branchClient
      .from("branches")
      .select("*")
      .order("name", { ascending: true });

    if (error) throw error;
    return (data ?? []).sort((a, b) => a.name.localeCompare(b.name, "ar"));
  } catch (error) {
    if (!options?.quietIfUnavailable || !isMissingBranchesTable(error)) {
      toast.error(`تعذر جلب الفروع: ${requestErrorMessage(error)}`);
    }
    return [];
  }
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

/** جلب تفاصيل الفرع الحالي المختار */
export async function getCurrentBranch(): Promise<Branch | null> {
  const branchId = getCurrentBranchId();
  try {
    const { data, error } = await branchClient
      .from("branches")
      .select("*")
      .eq("id", branchId)
      .maybeSingle();

    if (error) throw error;
    return data;
  } catch {
    return null;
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

    const userBranchId = (profile as { branch_id?: string | null } | null)?.branch_id ?? null;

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
    const { data, error } = await branchClient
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
    return { success: true, ...(data ? { branch: data } : {}) };
  } catch (error) {
    const msg = requestErrorMessage(error);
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
    const { error } = await branchClient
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
    return { success: true };
  } catch (error) {
    const msg = requestErrorMessage(error);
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

    const { error } = await branchClient
      .from("branches")
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq("id", id);

    if (error) throw error;
    return { success: true };
  } catch (error) {
    const msg = requestErrorMessage(error);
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
    const { count, error } = await branchClient
      .from("branches")
      .select("*", { count: "exact", head: true })
      .eq("is_active", true);

    if (error) throw error;
    return count ?? 0;
  } catch {
    return 0;
  }
}

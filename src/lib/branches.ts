/**
 * branches.ts
 * مكتبة إدارة الفروع المتعددة (Multi-Branch Support).
 *
 * توفر دوال لجلب الفروع، اختيار الفرع الحالي، والتحقق من صلاحية الوصول للفرع.
 * يتم تخزين الفرع المختار في localStorage للبقاء بعد إعادة تحميل الصفحة.
 * لا تتطلب أي ترحيل جديد للبيانات bestehende - يستخدم الجداول الموجودة.
 */

import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { toast } from "sonner";

/** مفتاح التخزين المحلي للفرع المختار */
const CURRENT_BRANCH_KEY = "smart_inventory_current_branch";

/** معرف الفرع الافتراضي (الفرع الرئيسي) */
export const DEFAULT_BRANCH_ID = "00000000-0000-0000-0000-000000000001";

/** نوع الفرع */
export type Branch = Tables<"branches">;

/** حالة اختيار الفرع */
export type BranchSelection = {
  branchId: string;
  branchName: string;
  branchCode: string;
};

/** جلب جميع الفروع النشطة (أو جميع الفروع للمدير) */
export async function fetchBranches(): Promise<Branch[]> {
  try {
    const { data, error } = await supabase
      .from("branches")
      .select("*")
      .order("name", { ascending: true });

    if (error) throw error;
    return (data ?? []).sort((a, b) => a.name.localeCompare(b.name, "ar"));
  } catch (error) {
    toast.error(
      `تعذر جلب الفروع: ${error instanceof Error ? error.message : String(error)}`,
    );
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
    const { data, error } = await supabase
      .from("branches")
      .select("*")
      .eq("id", branchId)
      .maybeSingle();

    if (error) throw error;
    return data ?? null;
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
    // إذا كان الفرع هو نفس الفرع الحالي للمستخدم، يمكن الوصول إليه
    const currentBranchId = getCurrentBranchId();
    if (currentBranchId === branchId) return true;

    // إذا كان المستخدم مديراً، يمكنه الوصول لجميع الفروع
    const { data: profiles } = await supabase
      .from("profiles")
      .select("branch_id")
      .eq("id", (await supabase.auth.getUser()).data.user?.id ?? "")
      .maybeSingle();

    const userBranchId = profiles?.branch_id ?? null;

    // المدير يمكنه الوصول لأي فرع
    if (!userBranchId) return true;

    return userBranchId === branchId;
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
  address?: string;
  phone?: string;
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
    return { success: true, branch: data ?? undefined };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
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
    return { success: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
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
    return { success: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    toast.error(`تعذر حذف الفرع: ${msg}`);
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

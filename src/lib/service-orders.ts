import type { Tables } from "@/integrations/supabase/types";

export type ServiceType = Tables<"service_types">;
export type ServiceOrder = Tables<"service_orders">;
export type ServiceMaterial = Tables<"service_order_materials">;
export type ServiceOrderOperation = Tables<"service_order_operations">;

export const SERVICE_STATUS = { pending: "قيد التنفيذ", completed: "معتمد", cancelled: "ملغى" };
export const SERVICE_PAYMENTS = { cash: "نقدي", bank: "تحويل بنكي", wallet: "محفظة" };
export const SERVICE_MATERIAL_POLICY = {
  required: "مطلوبة للاعتماد",
  optional: "اختيارية",
  none: "دون مواد",
};

export function serviceLabel(labels: Record<string, string>, value: string) {
  return labels[value] ?? value;
}

export function serviceTotals(
  revenue: number,
  labor: number,
  other: number,
  materials: { quantity: number; unitCost: number }[],
) {
  const round = (value: number) => Math.round((value + Number.EPSILON) * 10_000) / 10_000;
  const materialCost = round(
    materials.reduce((sum, item) => sum + round(item.quantity * item.unitCost), 0),
  );
  return { materialCost, netProfit: round(revenue - materialCost - labor - other) };
}

export function localServiceDate() {
  const today = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
}

import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

type SaleSettings = Pick<
  Tables<"sales_settings">,
  | "apply_to_quick_sales"
  | "apply_to_new_invoice"
  | "default_customer_id"
  | "default_warehouse_id"
  | "is_customer_required"
  | "is_warehouse_required"
>;

export function resolveSaleSettings<C extends { id: string }>(
  settings: SaleSettings | null,
  mode: "quick" | "invoice",
  customers: C[],
  warehouses: { id: string }[],
  customerChoice: C | null | undefined,
  warehouseChoice: string,
) {
  const rules = (mode === "quick" ? settings?.apply_to_quick_sales : settings?.apply_to_new_invoice)
    ? settings
    : null;
  const requiresCustomer = rules?.is_customer_required ?? false;
  const requiresWarehouse = rules?.is_warehouse_required ?? false;
  const customer =
    customerChoice === undefined && !requiresCustomer
      ? (customers.find(({ id }) => id === rules?.default_customer_id) ?? null)
      : (customerChoice ?? null);
  const warehouse = warehouses.some(({ id }) => id === warehouseChoice)
    ? warehouseChoice
    : requiresWarehouse
      ? ""
      : (warehouses.find(({ id }) => id === rules?.default_warehouse_id)?.id ??
        warehouses[0]?.id ??
        "");
  return { customer, warehouse, requiresCustomer, requiresWarehouse };
}

export function useSaleSettings(userId: string | undefined) {
  const [result, setResult] = useState<{ userId: string; settings: SaleSettings | null }>();
  useEffect(() => {
    if (!userId) return;
    let active = true;
    const key = `erp.sale-settings.${userId}`;
    try {
      const cached = window.localStorage.getItem(key);
      if (cached) setResult({ userId, settings: JSON.parse(cached) as SaleSettings | null });
    } catch {
      /* The form can load without browser storage. */
    }
    async function load(id: string) {
      try {
        const { data, error } = await supabase
          .from("sales_settings")
          .select(
            "apply_to_quick_sales,apply_to_new_invoice,default_customer_id,default_warehouse_id,is_customer_required,is_warehouse_required",
          )
          .limit(1)
          .maybeSingle();
        if (!error && active) {
          setResult({ userId: id, settings: data });
          window.localStorage.setItem(key, JSON.stringify(data));
        }
      } catch {
        // Keep the most recent settings for this user if the connection drops.
      }
    }
    void load(userId);
    const retry = () => void load(userId);
    window.addEventListener("online", retry);
    return () => {
      active = false;
      window.removeEventListener("online", retry);
    };
  }, [userId]);
  return result?.userId === userId ? (result?.settings ?? null) : null;
}

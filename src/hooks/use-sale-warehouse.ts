import { useMemo, useSyncExternalStore } from "react";
import {
  orderSaleWarehouses,
  selectSaleWarehouse,
  warehouseReservations,
} from "@/lib/sale-warehouse";

type Preference = { automatic: boolean; priority: string[] };
const event = "sale-warehouse-preference-changed";
const empty: Preference = { automatic: false, priority: [] };

function subscribe(update: () => void) {
  window.addEventListener(event, update);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener(event, update);
    window.removeEventListener("storage", update);
  };
}

export function useSaleWarehousePreference(owner?: string) {
  const key = `sale-warehouse-preference:v1:${owner ?? ""}`;
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return owner ? localStorage.getItem(key) : null;
      } catch {
        return null;
      }
    },
    () => null,
  );
  const value = useMemo(() => {
    if (!raw) return empty;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed === "object" &&
        "automatic" in parsed &&
        "priority" in parsed &&
        typeof parsed.automatic === "boolean" &&
        Array.isArray(parsed.priority)
      ) {
        return {
          automatic: parsed.automatic,
          priority: parsed.priority.filter((id): id is string => typeof id === "string"),
        };
      }
    } catch {
      // Fall back to manual mode if the preference cannot be read.
    }
    return empty;
  }, [raw]);
  function save(next: Preference) {
    if (!owner) throw new Error("سجّل الدخول لحفظ إعداد المستودعات");
    localStorage.setItem(key, JSON.stringify(next));
    window.dispatchEvent(new Event(event));
  }
  return { value, save };
}

export function useSaleWarehouse(
  owner: string | undefined,
  canSeeQuantity: boolean,
  warehouses: Parameters<typeof orderSaleWarehouses>[0],
  qty: Parameters<typeof selectSaleWarehouse>[1],
  cart: Parameters<typeof warehouseReservations>[0],
) {
  const { value } = useSaleWarehousePreference(owner);
  const automatic = value.automatic && canSeeQuantity;
  const ordered = useMemo(
    () => orderSaleWarehouses(warehouses, value.priority),
    [warehouses, value.priority],
  );
  const reserved = useMemo(
    () => (automatic ? warehouseReservations(cart) : new Map<string, number>()),
    [automatic, cart],
  );
  const pick = useMemo(
    () => (productId: string, required: number) =>
      selectSaleWarehouse(ordered, qty, reserved, productId, required),
    [ordered, qty, reserved],
  );
  return { automatic, pick };
}

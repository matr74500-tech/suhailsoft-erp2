import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { useMemo } from "react";

const changed = "held-carts-changed";
function subscribe(refresh: () => void) {
  window.addEventListener("storage", refresh);
  window.addEventListener(changed, refresh);
  return () => {
    window.removeEventListener("storage", refresh);
    window.removeEventListener(changed, refresh);
  };
}

// Keep only references to catalog/customer records. Resolve them against current permissions on recall.
export function useHeldCarts<
  T extends {
    id: string;
    cart: { product: { id: string }; warehouseId: string }[];
    customer: { id: string } | null;
  },
>(owner: string | undefined, screen: string) {
  const key = `held:v1:${screen}:${owner}`;
  function read() {
    try {
      return owner ? (localStorage.getItem(key) ?? "[]") : null;
    } catch {
      return null;
    }
  }
  const raw = useSyncExternalStore(subscribe, read, () => null);
  const carts = useMemo(() => {
    try {
      const data = JSON.parse(raw ?? "null");
      if (
        Array.isArray(data) &&
        data.every(
          (h) =>
            typeof h?.id === "string" &&
            Array.isArray(h.cart) &&
            h.cart.length &&
            h.cart.every((line: T["cart"][number]) => line?.product?.id && line.warehouseId),
        )
      )
        return data as T[];
    } catch {
      /* Keep unreadable storage intact. */
    }
    return null;
  }, [raw]);
  function save(next: T[]) {
    try {
      if (!carts || !owner || raw !== read()) throw new Error();
      localStorage.setItem(
        key,
        JSON.stringify(
          next.map((h) => ({
            ...h,
            customer: h.customer ? { id: h.customer.id } : null,
            cart: h.cart.map((line) => ({ ...line, product: { id: line.product.id } })),
          })),
        ),
      );
      window.dispatchEvent(new Event(changed));
      return true;
    } catch {
      toast.error("تعذّر تحديث الفواتير المعلقة. تحقق من مساحة الجهاز وأعد فتح الصفحة.");
      return false;
    }
  }
  return [carts ?? [], save] as const;
}

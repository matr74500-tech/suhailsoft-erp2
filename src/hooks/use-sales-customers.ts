import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { branchScoped } from "@/lib/branch-scope";
import type { Tables } from "@/integrations/supabase/types";
import { useAuth } from "@/lib/use-auth";
import { getPrivateSnapshot, savePrivateSnapshot } from "@/lib/offline/inventory-cache";

export type SalesCustomer = Pick<
  Tables<"customers">,
  "id" | "name" | "phone" | "code" | "balance_yer"
>;
const CACHE_KEY = "sales-customer-lookup";
const EMPTY: SalesCustomer[] = [];

export function useSalesCustomers() {
  const { session, canPage, loading: authLoading } = useAuth();
  const userId = !authLoading && canPage("sales") ? session?.user.id : undefined;
  const [lookup, setLookup] = useState<{
    userId: string;
    customers: SalesCustomer[] | null;
    offline: boolean;
  }>();
  useEffect(() => {
    if (!userId) return;
    let active = true;
    let request: AbortController | undefined;

    async function refresh(id: string) {
      request?.abort();
      request = new AbortController();
      const { signal } = request;
      let offline = !navigator.onLine;
      let customers: SalesCustomer[] | null = null;
      try {
        if (offline) {
          customers = await getPrivateSnapshot<SalesCustomer[]>(id, CACHE_KEY);
        } else {
          const { data, error } = await branchScoped(async (apply) =>
            apply(
              supabase
                .from("customers")
                .select("id,name,phone,code,balance_yer")
                .eq("active", true)
                .order("name")
                .abortSignal(signal),
            ),
          );
          if (!active || signal.aborted) return;
          if (!error) {
            customers = data ?? [];
            void savePrivateSnapshot(id, CACHE_KEY, customers);
          } else {
            customers = await getPrivateSnapshot<SalesCustomer[]>(id, CACHE_KEY);
            offline = true;
          }
        }
      } catch {
        customers = await getPrivateSnapshot<SalesCustomer[]>(id, CACHE_KEY).catch(() => null);
        offline = true;
      }
      if (active && !signal.aborted) setLookup({ userId: id, customers, offline });
    }

    const update = () => void refresh(userId);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      active = false;
      request?.abort();
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, [userId]);

  const current = lookup?.userId === userId ? lookup : undefined;
  const upsertCustomer = useCallback(
    (customer: SalesCustomer) => {
      if (!userId) return;
      setLookup((previous) => ({
        userId,
        customers: [
          ...(previous?.userId === userId ? (previous.customers ?? []) : []).filter(
            (item) => item.id !== customer.id,
          ),
          customer,
        ],
        offline: false,
      }));
    },
    [userId],
  );
  return {
    customers: current?.customers ?? EMPTY,
    loading: Boolean(userId && !current),
    offline: current?.offline ?? false,
    missingOffline: Boolean(current?.offline && !current.customers),
    upsertCustomer,
  };
}

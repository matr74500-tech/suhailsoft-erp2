import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

import { isTransientNetworkError } from "./offline/rpc-queue";

type SaleRewardsPayload = {
  program: Tables<"loyalty_program">;
  balance: number;
  rewards: Tables<"loyalty_rewards">[];
} | null;

const saleRewardsKey = (customerId: string) => `erp.sale-rewards.${customerId}`;

function readCachedSaleRewards(customerId: string): SaleRewardsPayload | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = localStorage.getItem(saleRewardsKey(customerId));
    if (!raw) return undefined;
    return JSON.parse(raw) as SaleRewardsPayload;
  } catch {
    return undefined;
  }
}

function writeCachedSaleRewards(customerId: string, value: SaleRewardsPayload): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(saleRewardsKey(customerId), JSON.stringify(value));
  } catch {
    // Ignore storage quota errors.
  }
}

export async function loadSaleRewards(customerId: string): Promise<SaleRewardsPayload> {
  const cached = readCachedSaleRewards(customerId);
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return cached ?? null;
  }
  try {
    const { data: program, error } = await supabase
      .from("loyalty_program")
      .select("*")
      .eq("id", 1)
      .maybeSingle();
    if (error) throw error;
    if (!program?.enabled) {
      writeCachedSaleRewards(customerId, null);
      return null;
    }
    const [balance, rewards] = await Promise.all([
      supabase.rpc("loyalty_balance", { _customer_id: customerId }),
      supabase
        .from("loyalty_rewards")
        .select("*")
        .eq("active", true)
        .in("type", ["discount_fixed", "discount_percent"])
        .order("name"),
    ]);
    if (balance.error) throw balance.error;
    if (rewards.error) throw rewards.error;
    const payload: SaleRewardsPayload = {
      program,
      balance: Number(balance.data),
      rewards: rewards.data.filter(
        ({ points_cost }) => points_cost >= program.min_points && points_cost <= balance.data,
      ),
    };
    writeCachedSaleRewards(customerId, payload);
    return payload;
  } catch (error) {
    if (isTransientNetworkError(error) || cached !== undefined) {
      return cached ?? null;
    }
    throw error;
  }
}

export function rewardDiscount(
  reward: Pick<Tables<"loyalty_rewards">, "type" | "value" | "points_cost">,
  program: Pick<Tables<"loyalty_program">, "max_discount_percent" | "yer_per_point">,
  subtotal: number,
) {
  const nominal =
    reward.type === "discount_percent" ? (subtotal * reward.value) / 100 : reward.value;
  return (
    Math.round(
      (Math.min(
        nominal,
        (subtotal * program.max_discount_percent) / 100,
        reward.points_cost * program.yer_per_point,
      ) +
        Number.EPSILON) *
        100,
    ) / 100
  );
}

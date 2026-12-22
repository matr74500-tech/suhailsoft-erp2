import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export async function loadSaleRewards(customerId: string) {
  const { data: program, error } = await supabase
    .from("loyalty_program")
    .select("*")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw error;
  if (!program?.enabled) return null;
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
  return {
    program,
    balance: Number(balance.data),
    rewards: rewards.data.filter(
      ({ points_cost }) => points_cost >= program.min_points && points_cost <= balance.data,
    ),
  };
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

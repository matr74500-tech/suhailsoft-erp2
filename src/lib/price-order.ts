import { PRICE_TIERS, type PriceKey } from "@/lib/inventory-utils";

const standardPrices = ["price_bulk", "price_wholesale", "price_half", "price"] as const;

export function inconsistentPriceTiers(prices: Partial<Record<PriceKey, number | null>>) {
  let previous: { key: PriceKey; amount: number } | undefined;
  for (const key of standardPrices) {
    const amount = prices[key];
    if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) continue;
    if (previous && previous.amount > amount) {
      return [previous.key, key].map(
        (tier) => PRICE_TIERS.find((entry) => entry.key === tier)?.label ?? tier,
      );
    }
    previous = { key, amount };
  }
  return null;
}

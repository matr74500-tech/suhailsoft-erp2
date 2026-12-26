import { PRICE_TIERS, type PriceKey } from "@/lib/inventory-utils";

export type PriceTierStatus = "below_special" | "below_retail" | "normal";

export interface PriceTierEvaluation {
  status: PriceTierStatus;
  specialFloor: number;
  retailPrice: number;
  message: string | null;
}

export type PriceTierProduct = Partial<Record<PriceKey, number | null>>;

/** Evaluates a unit sale price against the tier order: special → bulk → wholesale → half → retail. */
export function evaluatePriceTier(
  product: PriceTierProduct,
  currentPrice: number,
  factor = 1,
): PriceTierEvaluation {
  const safeFactor = Number.isFinite(factor) && factor > 0 ? factor : 1;
  const rawSpecial = Number(product.price_special ?? 0);
  const rawRetail = Number(product.price ?? 0);
  const specialFloor = Number.isFinite(rawSpecial) && rawSpecial > 0 ? rawSpecial * safeFactor : 0;
  const retailPrice = Number.isFinite(rawRetail) && rawRetail > 0 ? rawRetail * safeFactor : 0;

  if (specialFloor > 0 && currentPrice + 0.0001 < specialFloor) {
    return {
      status: "below_special",
      specialFloor,
      retailPrice,
      message: `أقل من الحد الأدنى (سعر خاص: ${specialFloor.toFixed(2)})`,
    };
  }

  if (retailPrice > 0 && currentPrice + 0.0001 < retailPrice) {
    const floorHint = specialFloor > 0 ? ` — فوق السعر الخاص (${specialFloor.toFixed(2)})` : "";
    return {
      status: "below_retail",
      specialFloor,
      retailPrice,
      message: `أقل من التجزئة (${retailPrice.toFixed(2)})${floorHint}`,
    };
  }

  return {
    status: "normal",
    specialFloor,
    retailPrice,
    message: null,
  };
}

export const PRICE_TIER_ORDER_LABEL = PRICE_TIERS.map((t) => t.label).join(" ← ");

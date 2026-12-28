import { describe, expect, it } from "vitest";
import {
  classifyPriceToTier,
  cyclePriceTier,
  evaluatePriceTier,
  getLowestConfiguredTier,
  negotiateCartFromReceivedAmount,
  resolveProductTierPrice,
} from "./price-tier";

const sampleProduct = {
  price: 100,
  price_half: 90,
  price_wholesale: 80,
  price_bulk: 70,
  price_special: 60,
  pack_capacity: 12,
  unit: "حبة",
};

describe("price-tier", () => {
  it("cycles descending retail-to-special and supports reverse", () => {
    expect(cyclePriceTier("price")).toBe("price_half");
    expect(cyclePriceTier("price_half")).toBe("price_wholesale");
    expect(cyclePriceTier("price_wholesale")).toBe("price_bulk");
    expect(cyclePriceTier("price_bulk")).toBe("price_special");
    expect(cyclePriceTier("price_special")).toBe("price");
    expect(cyclePriceTier("price", "prev")).toBe("price_special");
  });

  it("falls back to retail when a tier is unconfigured", () => {
    const partial = { price: 100, price_half: 0, price_wholesale: 80 };
    expect(resolveProductTierPrice(partial, "price_half")).toEqual({
      tier: "price",
      label: "تجزئة",
      unitPrice: 100,
    });
    expect(resolveProductTierPrice(partial, "price_wholesale")).toEqual({
      tier: "price_wholesale",
      label: "جملة",
      unitPrice: 80,
    });
  });

  it("respects unit scaling and unconfigured special tier", () => {
    expect(getLowestConfiguredTier(sampleProduct, "حبة").unitPrice).toBe(60);
    expect(getLowestConfiguredTier(sampleProduct, "درزن").unitPrice).toBe(720);

    const retailAndWholesaleOnly = { price: 100, price_wholesale: 75, price_special: 0 };
    expect(getLowestConfiguredTier(retailAndWholesaleOnly, "حبة")).toEqual({
      tier: "price_wholesale",
      label: "جملة",
      unitPrice: 75,
    });
  });

  it("identifies exact and intermediate tier brackets", () => {
    expect(classifyPriceToTier(sampleProduct, 80)).toEqual({
      tier: "price_wholesale",
      label: "جملة",
      exact: true,
    });
    expect(classifyPriceToTier(sampleProduct, 82)).toEqual({
      tier: "price_wholesale",
      label: "جملة",
      exact: false,
    });
    expect(classifyPriceToTier(sampleProduct, 85)).toEqual({
      tier: "price_wholesale",
      label: "جملة",
      exact: false,
    });
    expect(classifyPriceToTier(sampleProduct, 98)).toEqual({
      tier: "price",
      label: "تجزئة",
      exact: false,
    });
  });

  it("handles sufficient, adjusted, and below-min totals", () => {
    const cart = [
      {
        id: "l1",
        product: sampleProduct,
        qty: 2,
        price: 100,
        tier: "price" as const,
        unitName: "حبة",
      },
    ];

    // Below lowest tier (2 * 60 = 120) -> rejected
    const low = negotiateCartFromReceivedAmount(cart, { receivedAmount: 110 });
    expect(low.status).toBe("below_min");
    expect(low.minTotal).toBe(120);
    expect(low.shortfallToMin).toBe(10);

    // Exact match to wholesale (2 * 80 = 160) -> adjusted to price_wholesale
    const wholesale = negotiateCartFromReceivedAmount(cart, { receivedAmount: 160 });
    expect(wholesale.status).toBe("adjusted");
    expect(wholesale.effectiveTotal).toBe(160);
    expect(wholesale.lines[0]?.unitPrice).toBe(80);
    expect(wholesale.lines[0]?.tier).toBe("price_wholesale");
    expect(wholesale.lines[0]?.tierLabel).toBe("جملة");
    expect(wholesale.lines[0]?.exactTierMatch).toBe(true);

    // Intermediate amount (150 -> 75/unit, midpoint between 70 bulk and 80 wholesale)
    const mid = negotiateCartFromReceivedAmount(cart, { receivedAmount: 150 });
    expect(mid.status).toBe("adjusted");
    expect(mid.effectiveTotal).toBe(150);
    expect(mid.lines[0]?.unitPrice).toBe(75);
    expect(mid.lines[0]?.tier).toBe("price_bulk");

    // Closer to wholesale (166 -> 83/unit) -> assigned price_wholesale
    const nearWholesale = negotiateCartFromReceivedAmount(cart, { receivedAmount: 166 });
    expect(nearWholesale.status).toBe("adjusted");
    expect(nearWholesale.lines[0]?.unitPrice).toBe(83);
    expect(nearWholesale.lines[0]?.tier).toBe("price_wholesale");

    // Full/excess amount -> sufficient, no tier drop
    const excess = negotiateCartFromReceivedAmount(cart, { receivedAmount: 250 });
    expect(excess.status).toBe("sufficient");
    expect(excess.effectiveTotal).toBe(200);
    expect(excess.lines[0]?.tier).toBe("price");
  });

  it("keeps multi-item carts within each item's min floor", () => {
    const itemA = {
      id: "a",
      product: { price: 200, price_wholesale: 160, price_special: 120 },
      qty: 1,
      price: 200,
      tier: "price" as const,
      unitName: "حبة",
    };
    const itemB = {
      id: "b",
      product: { price: 100, price_wholesale: 80, price_special: 60 },
      qty: 1,
      price: 100,
      tier: "price" as const,
      unitName: "حبة",
    };

    // Base = 300, Min = 180, Received = 240 (50% of spread)
    const result = negotiateCartFromReceivedAmount([itemA, itemB], { receivedAmount: 240 });
    expect(result.status).toBe("adjusted");
    expect(result.minTotal).toBe(180);
    expect(result.effectiveTotal).toBe(240);
    expect(result.lines[0]?.unitPrice).toBe(160);
    expect(result.lines[0]?.tier).toBe("price_wholesale");
    expect(result.lines[1]?.unitPrice).toBe(80);
    expect(result.lines[1]?.tier).toBe("price_wholesale");
  });

  it("snaps to exact tier when override permission is absent", () => {
    const cart = [
      {
        id: "l1",
        product: sampleProduct,
        qty: 1,
        price: 100,
        tier: "price" as const,
        unitName: "حبة",
      },
    ];
    const res = negotiateCartFromReceivedAmount(cart, {
      receivedAmount: 85,
      canOverridePrice: false,
    });
    expect(res.status).toBe("adjusted");
    expect(res.lines[0]?.unitPrice).toBe(80);
    expect(res.lines[0]?.tier).toBe("price_wholesale");
    expect(res.effectiveTotal).toBe(80);
  });

  it("retains original threshold behavior", () => {
    expect(evaluatePriceTier(sampleProduct, 100).status).toBe("normal");
    expect(evaluatePriceTier(sampleProduct, 95).status).toBe("below_retail");
    expect(evaluatePriceTier(sampleProduct, 55).status).toBe("below_special");
  });
});

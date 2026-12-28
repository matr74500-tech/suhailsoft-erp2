import assert from "node:assert/strict";
import test from "node:test";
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

test("cyclePriceTier cycles descending retail-to-special and supports reverse", () => {
  assert.equal(cyclePriceTier("price"), "price_half");
  assert.equal(cyclePriceTier("price_half"), "price_wholesale");
  assert.equal(cyclePriceTier("price_wholesale"), "price_bulk");
  assert.equal(cyclePriceTier("price_bulk"), "price_special");
  assert.equal(cyclePriceTier("price_special"), "price");
  assert.equal(cyclePriceTier("price", "prev"), "price_special");
});

test("resolveProductTierPrice falls back to retail when a tier is unconfigured", () => {
  const partial = { price: 100, price_half: 0, price_wholesale: 80 };
  assert.deepEqual(resolveProductTierPrice(partial, "price_half"), {
    tier: "price",
    label: "تجزئة",
    unitPrice: 100,
  });
  assert.deepEqual(resolveProductTierPrice(partial, "price_wholesale"), {
    tier: "price_wholesale",
    label: "جملة",
    unitPrice: 80,
  });
});

test("getLowestConfiguredTier respects unit scaling and unconfigured special tier", () => {
  assert.equal(getLowestConfiguredTier(sampleProduct, "حبة").unitPrice, 60);
  assert.equal(getLowestConfiguredTier(sampleProduct, "درزن").unitPrice, 720);

  const retailAndWholesaleOnly = { price: 100, price_wholesale: 75, price_special: 0 };
  assert.deepEqual(getLowestConfiguredTier(retailAndWholesaleOnly, "حبة"), {
    tier: "price_wholesale",
    label: "جملة",
    unitPrice: 75,
  });
});

test("classifyPriceToTier identifies exact and intermediate tier brackets", () => {
  assert.deepEqual(classifyPriceToTier(sampleProduct, 80), {
    tier: "price_wholesale",
    label: "جملة",
    exact: true,
  });
  assert.deepEqual(classifyPriceToTier(sampleProduct, 82), {
    tier: "price_wholesale",
    label: "جملة",
    exact: false,
  });
  assert.deepEqual(classifyPriceToTier(sampleProduct, 85), {
    tier: "price_wholesale",
    label: "جملة",
    exact: false,
  });
  assert.deepEqual(classifyPriceToTier(sampleProduct, 98), {
    tier: "price",
    label: "تجزئة",
    exact: false,
  });
});

test("negotiateCartFromReceivedAmount handles sufficient, adjusted, and below-min totals", () => {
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
  assert.equal(low.status, "below_min");
  assert.equal(low.minTotal, 120);
  assert.equal(low.shortfallToMin, 10);

  // Exact match to wholesale (2 * 80 = 160) -> adjusted to price_wholesale
  const wholesale = negotiateCartFromReceivedAmount(cart, { receivedAmount: 160 });
  assert.equal(wholesale.status, "adjusted");
  assert.equal(wholesale.effectiveTotal, 160);
  assert.equal(wholesale.lines[0]?.unitPrice, 80);
  assert.equal(wholesale.lines[0]?.tier, "price_wholesale");
  assert.equal(wholesale.lines[0]?.tierLabel, "جملة");
  assert.equal(wholesale.lines[0]?.exactTierMatch, true);

  // Intermediate amount (150 -> 75/unit, midpoint between 70 bulk and 80 wholesale)
  const mid = negotiateCartFromReceivedAmount(cart, { receivedAmount: 150 });
  assert.equal(mid.status, "adjusted");
  assert.equal(mid.effectiveTotal, 150);
  assert.equal(mid.lines[0]?.unitPrice, 75);
  assert.equal(mid.lines[0]?.tier, "price_bulk");

  // Closer to wholesale (166 -> 83/unit) -> assigned price_wholesale
  const nearWholesale = negotiateCartFromReceivedAmount(cart, { receivedAmount: 166 });
  assert.equal(nearWholesale.status, "adjusted");
  assert.equal(nearWholesale.lines[0]?.unitPrice, 83);
  assert.equal(nearWholesale.lines[0]?.tier, "price_wholesale");

  // Full/excess amount -> sufficient, no tier drop
  const excess = negotiateCartFromReceivedAmount(cart, { receivedAmount: 250 });
  assert.equal(excess.status, "sufficient");
  assert.equal(excess.effectiveTotal, 200);
  assert.equal(excess.lines[0]?.tier, "price");
});

test("negotiateCartFromReceivedAmount keeps multi-item carts within each item's min floor", () => {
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
  assert.equal(result.status, "adjusted");
  assert.equal(result.minTotal, 180);
  assert.equal(result.effectiveTotal, 240);
  assert.equal(result.lines[0]?.unitPrice, 160);
  assert.equal(result.lines[0]?.tier, "price_wholesale");
  assert.equal(result.lines[1]?.unitPrice, 80);
  assert.equal(result.lines[1]?.tier, "price_wholesale");
});

test("negotiateCartFromReceivedAmount snaps to exact tier when override permission is absent", () => {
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
  assert.equal(res.status, "adjusted");
  assert.equal(res.lines[0]?.unitPrice, 80);
  assert.equal(res.lines[0]?.tier, "price_wholesale");
  assert.equal(res.effectiveTotal, 80);
});

test("evaluatePriceTier retains original threshold behavior", () => {
  assert.equal(evaluatePriceTier(sampleProduct, 100).status, "normal");
  assert.equal(evaluatePriceTier(sampleProduct, 95).status, "below_retail");
  assert.equal(evaluatePriceTier(sampleProduct, 55).status, "below_special");
});

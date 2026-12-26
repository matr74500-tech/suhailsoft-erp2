import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { evaluatePriceTier, PRICE_TIER_ORDER_LABEL } from "@/lib/price-tier";
import { PriceTierHint } from "./PriceTierHint";

describe("PriceTierHint", () => {
  const sampleProduct = {
    price_special: 80,
    price_bulk: 90,
    price_wholesale: 100,
    price_half: 110,
    price: 120,
  };

  it("displays exact tier order from special to retail", () => {
    expect(PRICE_TIER_ORDER_LABEL).toBe("سعر خاص ← جملة الجملة ← جملة ← نصف جملة ← تجزئة");
  });

  it("returns normal status at or above retail price", () => {
    const result = evaluatePriceTier(sampleProduct, 120);
    expect(result.status).toBe("normal");
    expect(result.message).toBeNull();
  });

  it("warns when price is below retail but at or above price_special", () => {
    const result = evaluatePriceTier(sampleProduct, 100);
    expect(result.status).toBe("below_retail");
    expect(result.message).toContain("أقل من التجزئة");
    expect(result.message).toContain("80.00");

    render(
      <PriceTierHint product={sampleProduct} currentPrice={100} activeTier="price_wholesale" />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("أقل من التجزئة");
  });

  it("alerts danger when price drops below pack-scaled price_special floor", () => {
    const result = evaluatePriceTier(sampleProduct, 950, 12);
    expect(result.status).toBe("below_special");
    expect(result.specialFloor).toBe(960);

    render(<PriceTierHint product={sampleProduct} currentPrice={950} factor={12} />);
    expect(screen.getByRole("alert")).toHaveTextContent("960.00");
  });
});

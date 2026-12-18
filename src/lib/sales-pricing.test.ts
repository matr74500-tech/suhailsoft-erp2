import { describe, expect, it, vi } from "vitest";
import { getMinimumSalePrice, type PriceKey } from "@/lib/inventory-utils";
import { salePaidAmount } from "@/lib/sales-documents";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

describe("sales pricing", () => {
  it("uses the lowest positive configured tier as the minimum sale price", () => {
    const prices: Pick<
      import("@/integrations/supabase/types").Tables<"products">,
      PriceKey | "pack_capacity"
    > = {
      price: 100,
      price_special: 80,
      price_half: 75,
      price_wholesale: 60,
      price_bulk: 0,
      pack_capacity: 12,
    };

    expect(getMinimumSalePrice(prices)).toBe(60);
    expect(getMinimumSalePrice(prices, "درزن")).toBe(720);
  });

  it("converts received YER into the invoice currency without capping overpayment", () => {
    expect(salePaidAmount(1_000, 100, false, 1_500)).toBe(15);
  });

  it("does not treat credit sales as collected income", () => {
    expect(salePaidAmount(1_000, 100, true, 1_500)).toBe(0);
  });
});

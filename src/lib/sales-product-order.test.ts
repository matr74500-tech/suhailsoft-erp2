import { describe, expect, it } from "vitest";
import { availableProductsFirst } from "./sales-product-order";

describe("sales product availability", () => {
  it("shows available products before the first page limit without hiding unavailable matches", () => {
    const out = Array.from({ length: 55 }, (_, i) => ({ id: `out-${i}`, quantity: 0 }));
    const available = [
      { id: "in-a", quantity: 2 },
      { id: "in-b", quantity: 1 },
    ];
    const negative = { id: "negative", quantity: -1 };
    const input = [...out, available[0]!, negative, available[1]!];
    const ordered = availableProductsFirst(input, (product) => product.quantity > 0);

    expect(ordered.slice(0, 2).map((p) => p.id)).toEqual(["in-a", "in-b"]);
    expect(ordered.slice(2).map((p) => p.id)).toEqual([...out, negative].map((p) => p.id));
    expect(input[0]?.id).toBe("out-0");
  });

  it("orders by the selected warehouse without treating stock elsewhere as available", () => {
    const products = [
      { id: "a", stock: { first: 0, second: 5 } },
      { id: "b", stock: { first: 3, second: 0 } },
    ];
    expect(availableProductsFirst(products, (p) => p.stock.first > 0).map((p) => p.id)).toEqual([
      "b",
      "a",
    ]);
    expect(availableProductsFirst(products, (p) => p.stock.second > 0).map((p) => p.id)).toEqual([
      "a",
      "b",
    ]);
  });
});

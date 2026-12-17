import { describe, expect, it } from "vitest";
import { shelfLocation } from "./shelf-location";

const product = { id: "p", warehouse_id: "a", shelf: "رف افتراضي" };
const shelves = [
  { product_id: "p", warehouse_id: "a", shelf: "رف 2", quantity: 3 },
  { product_id: "p", warehouse_id: "a", shelf: "رف 1", quantity: 2 },
  { product_id: "p", warehouse_id: "a", shelf: "فارغ", quantity: 0 },
  { product_id: "p", warehouse_id: "b", shelf: "رف آخر", quantity: 4 },
  { product_id: "other", warehouse_id: "a", shelf: "صنف آخر", quantity: 5 },
];

describe("invoice shelf locations", () => {
  it("shows only nonempty shelves for the line's warehouse", () => {
    expect(shelfLocation(product, "a", shelves, true, true)).toBe("رف 1، رف 2");
    expect(shelfLocation(product, "b", shelves, true, true)).toBe("رف آخر");
    expect(shelfLocation(product, "c", shelves, true, true)).toBeNull();
  });
  it("uses the product shelf only in its default warehouse", () => {
    expect(shelfLocation(product, "a", [], true, true)).toBe("رف افتراضي");
    expect(shelfLocation(product, "b", [], true, true)).toBeNull();
  });
  it("does not disclose locations without field permission or balances without quantity permission", () => {
    expect(shelfLocation(product, "a", shelves, false, true)).toBeNull();
    expect(shelfLocation(product, "b", shelves, true, false)).toBeNull();
    expect(shelfLocation(product, "a", shelves, true, false)).toBe("رف افتراضي");
  });
});

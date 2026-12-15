import { describe, expect, it } from "vitest";
import { quantitiesExceed } from "./compare-quantities";

describe("quantity totals", () => {
  it("compares decimal totals without floating-point rounding errors", () => {
    expect(quantitiesExceed([0.1, 0.2], [0.3])).toBe(false);
    expect(quantitiesExceed([0.1, 0.200000000000001], [0.3])).toBe(true);
  });
  it("handles quantities in scientific notation and invalid numbers", () => {
    expect(quantitiesExceed([1e-8, 2e-8], [3e-8])).toBe(false);
    expect(quantitiesExceed([1e-8, 3e-8], [3e-8])).toBe(true);
    expect(() => quantitiesExceed([Infinity], [1])).toThrow();
  });
});

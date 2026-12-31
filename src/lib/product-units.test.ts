import { describe, expect, it } from "vitest";
import {
  FIXED_UNITS,
  calculateAllUnitBalances,
  formatOfficialUnitBreakdown,
  isSystemUnitName,
  mergeSystemUnits,
  toBaseQuantity,
  unitFactor,
  unitsForProduct,
} from "./product-units";

describe("product units", () => {
  it("uses all 6 official fixed factors automatically", () => {
    const p = { pack_capacity: 1 };
    expect(FIXED_UNITS).toHaveLength(6);
    expect(unitFactor(p, "حبة")).toBe(1);
    expect(unitFactor(p, "نص شدة")).toBe(5);
    expect(unitFactor(p, "نص درزن")).toBe(6);
    expect(unitFactor(p, "شدة")).toBe(10);
    expect(unitFactor(p, "درزن")).toBe(12);
    expect(unitFactor(p, "باكت صغير")).toBe(10);
  });

  it("adds carton units only when pack size is greater than 1", () => {
    expect(unitsForProduct({ pack_capacity: 0 }).some((u) => u.name === "كرتون")).toBe(false);
    expect(unitsForProduct({ pack_capacity: null }).some((u) => u.name === "كرتون")).toBe(false);
    expect(unitsForProduct({ pack_capacity: 1 }).some((u) => u.name === "كرتون")).toBe(false);
    expect(unitFactor({ pack_capacity: 24 }, "كرتون")).toBe(24);
    expect(unitFactor({ pack_capacity: 24 }, "نص كرتون")).toBe(12);
  });

  it("merges system units first with authoritative factors and keeps custom units", () => {
    const merged = mergeSystemUnits([
      { id: "u-custom", name: "علبة خاصة", factor: 8, created_at: "2026-01-01" },
      { id: "u-dz", name: "درزن", factor: 1, created_at: "2026-01-01" },
    ]);

    expect(merged.slice(0, 6).map((u) => [u.name, u.factor])).toEqual([
      ["حبة", 1],
      ["نص شدة", 5],
      ["نص درزن", 6],
      ["شدة", 10],
      ["درزن", 12],
      ["باكت صغير", 10],
    ]);
    expect(merged[5]?.id).toBe("system:باكت صغير");
    expect(merged[6]?.name).toBe("علبة خاصة");
    expect(merged[6]?.factor).toBe(8);
  });

  it("converts entry quantities to base pieces and computes official unit breakdown", () => {
    expect(toBaseQuantity(2, 12)).toBe(24);
    expect(toBaseQuantity(1.5, 10)).toBe(15);
    expect(toBaseQuantity(0, 12)).toBe(0);

    const breakdown = formatOfficialUnitBreakdown(24, 24);
    expect(breakdown.map((b) => [b.name, b.formatted])).toEqual([
      ["حبة", "24"],
      ["نص شدة", "4.8"],
      ["نص درزن", "4"],
      ["شدة", "2.4"],
      ["درزن", "2"],
      ["باكت صغير", "2.4"],
      ["نص كرتون", "2"],
      ["كرتون", "1"],
    ]);
  });

  it("calculates opening balances across all official, carton, and custom units", () => {
    expect(isSystemUnitName("درزن")).toBe(true);
    expect(isSystemUnitName("كرتون")).toBe(true);
    expect(isSystemUnitName("صندوق خاص")).toBe(false);

    const result = calculateAllUnitBalances(
      3,
      "صندوق خاص",
      [{ name: "صندوق خاص", factor: 20 }],
      24,
    );

    expect(result.entry_unit).toBe("صندوق خاص");
    expect(result.entry_quantity).toBe(3);
    expect(result.entry_factor).toBe(20);
    expect(result.base_quantity).toBe(60);
    expect(result.units.find((u) => u.unit_name === "حبة")?.balance).toBe(60);
    expect(result.units.find((u) => u.unit_name === "درزن")?.balance).toBe(5);
    expect(result.units.find((u) => u.unit_name === "شدة")?.balance).toBe(6);
    expect(result.units.find((u) => u.unit_name === "كرتون")?.balance).toBe(2.5);
    expect(result.units.find((u) => u.unit_name === "صندوق خاص")?.is_entry).toBe(true);
    expect(result.units.find((u) => u.unit_name === "صندوق خاص")?.balance).toBe(3);
  });
});

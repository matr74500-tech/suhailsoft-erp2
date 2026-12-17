import { describe, expect, it } from "vitest";
import type { Tables } from "@/integrations/supabase/types";
import {
  assertCsvPreviewCurrent,
  formatInventoryCsv,
  parseInventoryCsv,
  prepareInventoryCsv,
} from "./admin-inventory-csv";

const existing = {
  id: "p1",
  name: "أرز",
  code: "0001",
  unit: "حبة",
  price: 20,
  cost: 8,
  category_id: "c1",
  warehouse_id: "w1",
  barcode: "987",
  updated_at: "2026-01-01",
} as Tables<"products">;
const headings = [
  "name",
  "code",
  "unit",
  "price",
  "category_id",
  "warehouse_id",
  "cost",
  "barcode",
  "stock",
];
const productRow = ["أرز، فاخر", "0001", "حبة", "25", "c1", "w1", "", "", "12"];
const all = (_key: string) => true;
const prepare = (text: string, products = [existing], canField = all, canAction = all) =>
  prepareInventoryCsv(text, products, new Set(["c1"]), new Set(["w1"]), canField, canAction);

describe("inventory CSV", () => {
  it("round trips quoted commas, double quotes, multiline text and leading-zero codes", () => {
    const rows = [headings, ['أرز, "فاخر"\nجديد', ...productRow.slice(1)]];
    const csv = "\uFEFF" + formatInventoryCsv(rows);
    expect(parseInventoryCsv(csv).map((row) => row.cells)).toEqual(rows);
    const plan = prepare(csv);
    expect(plan.entries[0]?.values.name).toBe('أرز, "فاخر"\nجديد');
    expect(plan.entries[0]?.values.code).toBe("0001");
    expect(plan.quantitiesIgnored).toBe(true);
  });

  it("previews only changed fields and leaves blank optional values untouched", () => {
    const { entries } = prepare(formatInventoryCsv([headings, productRow]));
    expect(entries[0]?.productId).toBe("p1");
    expect(entries[0]?.values).not.toHaveProperty("cost");
    expect(entries[0]?.values).not.toHaveProperty("barcode");
    expect(entries[0]?.changedFields).toEqual(["name", "price"]);
    const zeroCost = [...productRow];
    zeroCost[6] = "0";
    expect(prepare(formatInventoryCsv([headings, zeroCost])).entries[0]?.values.cost).toBe(0);
  });

  it("recognizes new and unchanged items", () => {
    const same = ["أرز", "0001", "حبة", "20", "c1", "w1", "", "", ""];
    const next = ["سكر", "0002", "حبة", "9", "c1", "w1", "", "", ""];
    const plan = prepare(formatInventoryCsv([headings, same, next]));
    expect(plan.entries[0]?.changedFields).toEqual([]);
    expect(plan.entries[1]?.productId).toBeUndefined();
  });

  it("rejects malformed quoting, duplicate codes and invalid numeric values before writes", () => {
    expect(() => parseInventoryCsv('name,code\n"unclosed')).toThrow("غير مغلقة");
    expect(() => parseInventoryCsv('name,code\n"x"oops,1')).toThrow("غير صالحة");
    expect(() => prepare(formatInventoryCsv([headings, productRow, productRow]))).toThrow("مكرر");
    expect(() =>
      prepare(
        formatInventoryCsv([headings, [...productRow.slice(0, 3), "NaN", ...productRow.slice(4)]]),
      ),
    ).toThrow("price");
    expect(() =>
      prepare(
        formatInventoryCsv([
          headings,
          [...productRow.slice(0, 4), "missing", ...productRow.slice(5)],
        ]),
      ),
    ).toThrow("الفئة");
  });

  it("rejects duplicate barcodes and unauthorized fields or price changes", () => {
    const duplicate = ["صنف آخر", "0002", "حبة", "25", "c1", "w1", "", "987", ""];
    expect(() => prepare(formatInventoryCsv([headings, duplicate]))).toThrow("الباركود مكرر");
    expect(() =>
      prepare(formatInventoryCsv([headings, productRow]), [existing], (field) => field !== "name"),
    ).toThrow("صلاحية الحقل");
    expect(() =>
      prepare(
        formatInventoryCsv([headings, productRow]),
        [existing],
        all,
        (action) => action !== "prices.update",
      ),
    ).toThrow("صلاحية تغيير الأسعار");
    expect(() =>
      prepare(formatInventoryCsv([headings, productRow]), [existing], (field) => field !== "code"),
    ).toThrow("صلاحية عرض الكود");
  });

  it("detects changes to imported fields even when updated_at has not changed", () => {
    const plan = prepare(formatInventoryCsv([headings, productRow]));
    expect(() => assertCsvPreviewCurrent(plan.entries, [existing])).not.toThrow();
    expect(() =>
      assertCsvPreviewCurrent(plan.entries, [{ ...existing, name: "تغيير آخر" }]),
    ).toThrow("تغير الصنف");
    expect(() => assertCsvPreviewCurrent(plan.entries, [])).toThrow("تغير الصنف");
    const newPlan = prepare(
      formatInventoryCsv([headings, ["سكر", "0002", "حبة", "9", "c1", "w1", "", "", ""]]),
    );
    expect(() =>
      assertCsvPreviewCurrent(newPlan.entries, [{ ...existing, id: "p2", code: "0002" }]),
    ).toThrow("تغير الصنف");
  });
});

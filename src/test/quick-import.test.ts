import { describe, expect, it } from "vitest";
import { buildInitialInventoryTemplateCsv, parsePastedInventoryTable } from "@/lib/quick-import";

describe("quick-import helpers", () => {
  it("generates an Arabic BOM-prefixed CSV template Excel opens properly", () => {
    const csv = buildInitialInventoryTemplateCsv({
      categoryName: "مواد غذائية",
      warehouseName: "الرئيسي",
      unitName: "كيس",
    });
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("الاسم");
    expect(csv).toContain("الرصيد_الافتتاحي");
    expect(csv).toContain("مواد غذائية");
  });

  it("parses pasted Excel TSV rows with Arabic headers, double-scan dedupe, and existing product matching", () => {
    const tsv = [
      "الاسم\tالباركود\tالفئة\tالتكلفة\tسعر_البيع\tالرف\tالرصيد_الافتتاحي",
      "حليب مراعي\t628500112233\tألبان\t120\t150\tC2\t١٥",
      "سكر قديم\t628100111222628100111222\t\t90\t110\tA1\t5",
    ].join("\n");

    const rows = parsePastedInventoryTable(tsv, {
      categories: [
        { id: "c-dairy", name: "ألبان" },
        { id: "c-default", name: "عام" },
      ],
      warehouses: [{ id: "w-main", name: "الرئيسي" }],
      products: [{ id: "prod-sugar", name: "سكر قديم", barcode: "628100111222" }],
      defaultCategoryId: "c-default",
      defaultWarehouseId: "w-main",
      defaultUnit: "حبة",
    });

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      name: "حليب مراعي",
      barcode: "628500112233",
      categoryId: "c-dairy",
      cost: 120,
      price: 150,
      shelf: "C2",
      openingQty: 15,
      error: undefined,
    });
    expect(rows[1]).toMatchObject({
      barcode: "628100111222",
      existingProductId: "prod-sugar",
      categoryId: "c-default",
      openingQty: 5,
      error: undefined,
    });
  });

  it("flags duplicate barcodes and missing required prices", () => {
    const tsv = ["صنف جديد\t628999000111\t\t\t10", "صنف مكرر\t628999000111\t100\t80\t5"].join("\n");

    const rows = parsePastedInventoryTable(tsv, {
      categories: [{ id: "c1", name: "عام" }],
      warehouses: [{ id: "w1", name: "الرئيسي" }],
      products: [],
      defaultCategoryId: "c1",
      defaultWarehouseId: "w1",
      defaultUnit: "حبة",
    });

    expect(rows[0]?.error).toContain("سعر البيع مطلوب");
    expect(rows[1]?.error).toContain("باركود مكرر");
  });
});

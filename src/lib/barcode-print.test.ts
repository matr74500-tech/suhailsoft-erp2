import { describe, expect, it } from "vitest";
import {
  buildDirectBarcodeLabelsHtml,
  clampLabelCount,
  getBarcodeSheetCount,
  isEan13CheckDigitValid,
  resolvePrintableProductCode,
} from "./barcode-print";

describe("barcode-print utilities", () => {
  it("clamps requested label count between 1 and 500", () => {
    expect(clampLabelCount(0)).toBe(1);
    expect(clampLabelCount(-10)).toBe(1);
    expect(clampLabelCount("abc")).toBe(1);
    expect(clampLabelCount(12.4)).toBe(12);
    expect(clampLabelCount(999)).toBe(500);
  });

  it("validates EAN-13 check digits accurately", () => {
    expect(isEan13CheckDigitValid("6281000000014")).toBe(true);
    expect(isEan13CheckDigitValid("6281000000019")).toBe(false);
    expect(isEan13CheckDigitValid("ABC-123")).toBe(false);
    expect(isEan13CheckDigitValid("123456")).toBe(false);
  });

  it("prioritizes custom_barcode, then factory barcode, then internal code", () => {
    expect(
      resolvePrintableProductCode({
        custom_barcode: "6281000000014",
        barcode: "9991112223334",
        code: "ELC-0001",
      }),
    ).toBe("6281000000014");

    expect(
      resolvePrintableProductCode({
        custom_barcode: "",
        barcode: "9991112223334",
        code: "ELC-0001",
      }),
    ).toBe("9991112223334");

    expect(
      resolvePrintableProductCode({
        custom_barcode: null,
        barcode: "   ",
        code: "ELC-0001",
      }),
    ).toBe("ELC-0001");
  });

  it("builds thermal label HTML with exact copy count and escaped values", () => {
    const html = buildDirectBarcodeLabelsHtml({
      name: "<script>alert(1)</script>شاحن",
      code: "6281000000014",
      price: 1500,
      shopName: "متجر النور",
      count: 4,
    });

    const occurrences = (html.match(/class="label-card"/g) ?? []).length;
    expect(occurrences).toBe(4);
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;شاحن");
    expect(html).toContain("1,500");
    expect(html).toContain("متجر النور");
  });

  it("chunks dense A4-40 labels into sheets of 40 (4x10)", () => {
    expect(getBarcodeSheetCount(40, "a4-40")).toBe(1);
    expect(getBarcodeSheetCount(45, "a4-40")).toBe(2);

    const html = buildDirectBarcodeLabelsHtml({
      name: "سماعة",
      code: "6281000000014",
      price: 25,
      count: 45,
      layout: "a4-40",
    });

    expect((html.match(/class="label-sheet"/g) ?? []).length).toBe(2);
    expect((html.match(/class="label-card"/g) ?? []).length).toBe(45);
    expect(html).toContain("size: A4 portrait;");
    expect(html).toContain("repeat(4, minmax(0, 1fr))");
    expect(html).toContain("repeat(10, minmax(0, 1fr))");
  });

  it("packs 65 labels onto a single A4-65 sheet (5x13)", () => {
    expect(getBarcodeSheetCount(65, "a4-65")).toBe(1);
    expect(getBarcodeSheetCount(66, "a4-65")).toBe(2);

    const html = buildDirectBarcodeLabelsHtml({
      name: "كابل شحن",
      code: "6281000000014",
      price: 10,
      count: 65,
      layout: "a4-65",
    });

    expect((html.match(/class="label-sheet"/g) ?? []).length).toBe(1);
    expect((html.match(/class="label-card"/g) ?? []).length).toBe(65);
    expect(html).toContain("repeat(5, minmax(0, 1fr))");
    expect(html).toContain("repeat(13, minmax(0, 1fr))");
  });

  it("renders optional phone line when provided and omits it when blank", () => {
    const withPhone = buildDirectBarcodeLabelsHtml({
      name: "شاحن",
      code: "6281000000014",
      shopName: "متجر النور",
      phone: "777-123-456",
      price: null,
      count: 2,
    });

    expect(withPhone).toContain('<div class="phone" dir="ltr">777-123-456</div>');
    expect(withPhone).not.toContain('class="price"');

    const withoutPhone = buildDirectBarcodeLabelsHtml({
      name: "شاحن",
      code: "6281000000014",
      phone: "   ",
      count: 1,
    });

    expect(withoutPhone).not.toContain('class="phone"');
  });
});

import { describe, expect, it } from "vitest";
import { dedupeDoubleBarcode, normalizeBarcodeScan } from "@/lib/barcode-dedupe";

describe("barcode deduplication", () => {
  it("trims whitespace and line endings", () => {
    expect(normalizeBarcodeScan("  6281000123456\r\n ")).toBe("6281000123456");
  });

  it("keeps a single barcode when scanned once", () => {
    expect(dedupeDoubleBarcode("6281000123456")).toBe("6281000123456");
    expect(dedupeDoubleBarcode("6281000123456", "6281000123456")).toBe("6281000123456");
  });

  it("collapses exact repeated concatenation against previously committed code", () => {
    expect(dedupeDoubleBarcode("12341234", "1234")).toBe("1234");
    expect(dedupeDoubleBarcode("AB-12AB-12", "AB-12")).toBe("AB-12");
  });

  it("collapses exact double-scanned barcode even without prior committed value when >= 8 chars", () => {
    expect(dedupeDoubleBarcode("62810001234566281000123456")).toBe("6281000123456");
    expect(dedupeDoubleBarcode("1234567812345678")).toBe("12345678");
  });

  it("does not alter distinct codes or short symmetric codes without prior commit", () => {
    expect(dedupeDoubleBarcode("1212")).toBe("1212");
    expect(dedupeDoubleBarcode("6281000123456", "6289999999999")).toBe("6281000123456");
    expect(dedupeDoubleBarcode("1234567890123")).toBe("1234567890123");
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { createInvoiceImage } from "@/lib/invoice-image";
import type { InvoicePdfData } from "@/lib/invoice-pdf";

const invoice: InvoicePdfData = {
  number: "42",
  date: "2026-12-15",
  customer: "أحمد",
  businessName: "المتجر",
  items: [
    {
      name: "حليب <script>",
      unit: "درزن",
      bonusQty: 2,
      note: "ملاحظة",
      quantity: 2,
      unitPrice: 5,
      total: 10,
      location: "مستودع / رف أ",
    },
  ],
  showLocation: true,
  subtotal: 10,
  discount: 0,
  tax: 0,
  total: 10,
};

describe("invoice image", () => {
  afterEach(() => vi.restoreAllMocks());
  it("renders invoice data and authorized shelf locations into a PNG", async () => {
    const fillText = vi.fn();
    const context = {
      fillText,
      fillRect: vi.fn(),
      measureText: (text: string) => ({ width: text.length * 12 }),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      context as unknown as CanvasRenderingContext2D,
    );
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) =>
      callback(new Blob(["image"], { type: "image/png" })),
    );
    const result = await createInvoiceImage(invoice);
    expect(result.type).toBe("image/png");
    expect(fillText).toHaveBeenCalledWith("مستودع / رف أ", expect.any(Number), expect.any(Number));
    expect(fillText).toHaveBeenCalledWith(
      "حليب <script> (درزن)",
      expect.any(Number),
      expect.any(Number),
    );
    expect(fillText).toHaveBeenCalledWith("مجاني: 2", expect.any(Number), expect.any(Number));
    expect(fillText).toHaveBeenCalledWith("ملاحظة", expect.any(Number), expect.any(Number));
    fillText.mockClear();
    await createInvoiceImage({ ...invoice, showLocation: false });
    expect(fillText).not.toHaveBeenCalledWith(
      "مستودع / رف أ",
      expect.any(Number),
      expect.any(Number),
    );
  });
  it("rejects an oversized invoice instead of silently truncating it", async () => {
    const context = { measureText: (text: string) => ({ width: text.length * 12 }) };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      context as unknown as CanvasRenderingContext2D,
    );
    await expect(
      createInvoiceImage({
        ...invoice,
        items: Array.from({ length: 300 }, () => invoice.items[0]!),
      }),
    ).rejects.toThrow("PDF");
  });
});

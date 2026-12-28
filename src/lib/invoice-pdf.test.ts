import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInvoicePdf } from "./invoice-pdf";

const rendered = vi.hoisted(() => ({ text: [] as string[] }));
vi.mock("@/assets/fonts/IBMPlexSansArabic-Regular.ttf?url", () => ({
  default: "/ibm-plex-regular.ttf",
}));
vi.mock("@/assets/fonts/IBMPlexSansArabic-Bold.ttf?url", () => ({
  default: "/ibm-plex-bold.ttf",
}));
vi.mock("jspdf", async (importOriginal) => {
  const original = await importOriginal<typeof import("jspdf")>();
  return {
    ...original,
    jsPDF: new Proxy(original.jsPDF, {
      construct(target, args, newTarget) {
        const document = Reflect.construct(target, args, newTarget);
        const text = document.text.bind(document);
        document.text = (...values: unknown[]) => {
          if (typeof values[0] === "string") rendered.text.push(values[0]);
          return text(...values);
        };
        return document;
      },
    }),
  };
});
afterEach(() => vi.unstubAllGlobals());

function readBlob(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

describe("invoice PDF", () => {
  it("embeds an Arabic font and paginates a long invoice", async () => {
    rendered.text.length = 0;
    const regularFont = await readFile(
      path.resolve("src/assets/fonts/IBMPlexSansArabic-Regular.ttf"),
    );
    const boldFont = await readFile(path.resolve("src/assets/fonts/IBMPlexSansArabic-Bold.ttf"));
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (input: string) => {
        const font = String(input).includes("bold") ? boldFont : regularFont;
        return {
          ok: true,
          arrayBuffer: async () =>
            font.buffer.slice(font.byteOffset, font.byteOffset + font.byteLength),
        };
      }),
    );
    const items = Array.from({ length: 80 }, (_, index) => ({
      name: `صنف ${index + 1} TEST`,
      location: index === 0 ? "مستودع أ / رف ١" : "مستودع ب / رف ٢",
      quantity: 2,
      unitPrice: 100,
      total: 200,
    }));
    const pdf = await createInvoicePdf({
      number: "INV-123",
      date: "11/12/2026",
      customer: "عميل تجريبي",
      businessName: "مؤسسة تجريبية",
      showLocation: true,
      items,
      subtotal: 16000,
      discount: 100,
      tax: 50,
      total: 15950,
    });
    const bytes = await readBlob(pdf);
    const raw = new TextDecoder("latin1").decode(bytes);
    expect(pdf.type).toBe("application/pdf");
    expect(raw.startsWith("%PDF-")).toBe(true);
    expect(Number(raw.match(/\/Count\s+(\d+)/)?.[1])).toBeGreaterThan(1);
    expect(raw).toContain("/FontFile2");
    expect(rendered.text).toContain("المستودع / الرف");
    expect(rendered.text).toContain("مستودع أ / رف ١");
    expect(rendered.text).toContain("مستودع ب / رف ٢");
  });

  it("does not render the location column when it is not enabled", async () => {
    rendered.text.length = 0;
    const regularFont = await readFile(
      path.resolve("src/assets/fonts/IBMPlexSansArabic-Regular.ttf"),
    );
    const boldFont = await readFile(path.resolve("src/assets/fonts/IBMPlexSansArabic-Bold.ttf"));
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (input: string) => {
        const font = String(input).includes("bold") ? boldFont : regularFont;
        return {
          ok: true,
          arrayBuffer: async () =>
            font.buffer.slice(font.byteOffset, font.byteOffset + font.byteLength),
        };
      }),
    );
    await createInvoicePdf({
      number: "1",
      date: "2026-12-15",
      documentStatus: "طلب عميل - غير مرحّل",
      customer: "نقدي",
      businessName: "منشأة",
      items: [
        {
          name: "صنف",
          unit: "درزن",
          bonusQty: 2,
          note: "ملاحظة",
          quantity: 1,
          unitPrice: 10,
          total: 10,
          location: "موقع خاص",
        },
      ],
      subtotal: 10,
      discount: 0,
      tax: 0,
      total: 10,
    });
    expect(rendered.text).not.toContain("المستودع / الرف");
    expect(rendered.text).not.toContain("موقع خاص");
    expect(rendered.text).toContain("صنف (درزن)");
    expect(rendered.text).toContain("مجاني: 2");
    expect(rendered.text).toContain("ملاحظة");
    expect(rendered.text).toContain("طلب عميل - غير مرحّل");
  });
});

import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDocumentsReviewPdf } from "./documents-review-pdf";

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

describe("documents review PDF", () => {
  it("embeds Arabic and keeps all displayed records across pages", async () => {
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
    const rows = Array.from({ length: 80 }, (_, index) => ({
      customer: `عميل ${index + 1}`,
      amount: index,
    }));
    const pdf = await createDocumentsReviewPdf(
      "فواتير المبيعات",
      [
        { key: "customer", label: "العميل" },
        { key: "amount", label: "المبلغ" },
      ],
      rows,
    );
    const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(pdf);
    });
    const raw = new TextDecoder("latin1").decode(bytes);
    expect(pdf.type).toBe("application/pdf");
    expect(raw.startsWith("%PDF-")).toBe(true);
    expect(raw).toContain("/FontFile2");
    expect(Number(raw.match(/\/Count\s+(\d+)/)?.[1])).toBeGreaterThan(1);
    expect(rendered.text).toContain("العميل: عميل 1");
    expect(rendered.text).toContain("العميل: عميل 80");
    expect(rendered.text).toContain("المبلغ: 0");
  });
});

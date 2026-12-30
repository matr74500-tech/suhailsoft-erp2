import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildEscPosTextBytes,
  buildStyledSalesDocumentHtml,
  buildStyledThermalReceiptHtml,
  executeDirectPrint,
  getDefaultScreenPrintConfig,
  getScreenPrintConfig,
  loadAllScreenPrintConfigs,
  resetScreenPrintConfig,
  SALES_SCREEN_KEYS,
  saveScreenPrintConfig,
} from "./direct-print";

describe("per-screen direct print engine", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("isolates settings independently per sales screen and user", () => {
    saveScreenPrintConfig("u1", "quick", {
      directPrintEnabled: true,
      autoPrint: false,
      paperFormat: "thermal_58",
      copies: 2,
    });
    saveScreenPrintConfig("u1", "invoice", {
      directPrintEnabled: true,
      autoPrint: true,
      paperFormat: "a5",
      copies: 3,
    });

    const all = loadAllScreenPrintConfigs("u1");
    expect(all.quick.paperFormat).toBe("thermal_58");
    expect(all.quick.autoPrint).toBe(false);
    expect(all.quick.copies).toBe(2);

    expect(all.invoice.paperFormat).toBe("a5");
    expect(all.invoice.autoPrint).toBe(true);
    expect(all.invoice.copies).toBe(3);

    // Other screens retain their defaults
    expect(all.pos.paperFormat).toBe("thermal_80");
    expect(all.returns.autoPrint).toBe(false);

    // Resetting one screen leaves others untouched
    resetScreenPrintConfig("u1", "quick");
    expect(getScreenPrintConfig("quick", "u1")).toEqual(getDefaultScreenPrintConfig("quick"));
    expect(getScreenPrintConfig("invoice", "u1").paperFormat).toBe("a5");
    expect(SALES_SCREEN_KEYS).toHaveLength(9);
  });

  it("applies 58mm width, copies, header/footer notes, and cashier visibility in thermal receipts", () => {
    const config = {
      ...getDefaultScreenPrintConfig("pos"),
      directPrintEnabled: true,
      paperFormat: "thermal_58" as const,
      copies: 2,
      showLogo: false,
      showBarcode: true,
      showCashier: true,
      showLocation: false,
      headerNote: "فرع صنعاء الرئيسي",
      footerNote: "تذييل مخصص لنقطة البيع",
    };

    const html = buildStyledThermalReceiptHtml(
      {
        title: "فاتورة مبيعات",
        number: "POS-1001",
        customer: "أحمد",
        branding: {
          businessName: "متجر الاختبار",
          businessActivity: null,
          address: null,
          phone: null,
          logoUrl: "https://example.com/logo.png",
          marketingSlogan: null,
        },
        items: [{ name: "صنف <تجريبي>", quantity: 2, total: 100, location: "رف A" }],
        totals: [{ label: "الإجمالي", value: "100.00", bold: true }],
      },
      config,
      "محمد الكاشير",
    );

    expect(html).toContain("54mm");
    expect(html).toContain("فرع صنعاء الرئيسي");
    expect(html).toContain("تذييل مخصص لنقطة البيع");
    expect(html).toContain("محمد الكاشير");
    expect(html).not.toContain("https://example.com/logo.png");
    expect(html).not.toContain("رف A");
    expect(html).toContain("dp-copy-break");
    expect(html).toContain("باركود المستند");
  });

  it("converts document screens to thermal receipt layout when user selects thermal_80 or thermal_58", () => {
    const config = {
      ...getDefaultScreenPrintConfig("returns"),
      directPrintEnabled: true,
      paperFormat: "thermal_80" as const,
    };

    const html = buildStyledSalesDocumentHtml(
      {
        title: "إشعار مرتجع مبيعات",
        number: "RET-44",
        branding: {
          businessName: "متجر الاختبار",
          businessActivity: null,
          address: null,
          phone: null,
          logoUrl: null,
          marketingSlogan: null,
        },
        metaItems: [{ label: "العميل", value: "شركة الأمل" }],
        columns: [{ label: "#" }, { label: "الصنف" }, { label: "الكمية" }, { label: "الإجمالي" }],
        rows: [[1, "بطارية", 1, "250.00"]],
        totals: [{ label: "إجمالي المرتجع", value: "250.00", highlight: true }],
      },
      config,
    );

    expect(html).toContain("76mm");
    expect(html).toContain("شركة الأمل");
    expect(html).toContain("RET-44");
  });

  it("builds valid ESC/POS thermal command bytes and chooses popup vs silent direct print by flag", async () => {
    const bytes = buildEscPosTextBytes({
      shopName: "Shop",
      title: "Receipt",
      number: "101",
      customer: "Cash",
      lines: [{ name: "Item", qty: 2, total: 25 }],
      totalLabel: "Total",
      totalValue: "25.00",
    });
    expect(bytes[0]).toBe(0x1b);
    expect(bytes[1]).toBe(0x40);

    const openSpy = vi.spyOn(window, "open").mockReturnValue({
      document: { write: vi.fn(), close: vi.fn() },
    } as unknown as Window);

    const offResult = await executeDirectPrint({
      config: { ...getDefaultScreenPrintConfig("quick"), directPrintEnabled: false },
      html: "<html><body>test</body></html>",
    });
    expect(offResult).toBe("popup");
    expect(openSpy).toHaveBeenCalledTimes(1);

    const onResult = await executeDirectPrint({
      config: {
        ...getDefaultScreenPrintConfig("quick"),
        directPrintEnabled: true,
        channel: "browser_silent",
      },
      html: "<html><body>direct</body></html>",
    });
    expect(onResult).toBe("silent");
    expect(openSpy).toHaveBeenCalledTimes(1);
  });
});

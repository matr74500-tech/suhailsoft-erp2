import { describe, expect, it } from "vitest";
import {
  buildDocumentShareText,
  extractDocumentBranding,
  renderBrandedA4DocumentHtml,
  renderBrandedThermalReceiptHtml,
  safeLogoUrl,
} from "@/lib/document-branding";

const sampleSettings = {
  shop_name: "المتجر القديم",
  business_name: "مؤسسة الأفق التجارية",
  business_activity: "تجارة المواد الكهربائية والصحية",
  address: "صنعاء - شارع حدة",
  contact_numbers: "777000111 / 01-223344",
  phone: "777000111",
  logo_url: "https://example.com/logo.png",
  marketing_slogans: ["أفضل جودة وأقل سعر", "ثقتكم سر نجاحنا"],
  active_marketing_slogan_index: 1,
};

describe("document branding helpers", () => {
  it("extracts full branding metadata and selects active marketing slogan", () => {
    const branding = extractDocumentBranding(sampleSettings);
    expect(branding).toEqual({
      businessName: "مؤسسة الأفق التجارية",
      businessActivity: "تجارة المواد الكهربائية والصحية",
      address: "صنعاء - شارع حدة",
      phone: "777000111 / 01-223344",
      logoUrl: "https://example.com/logo.png",
      marketingSlogan: "ثقتكم سر نجاحنا",
    });
  });

  it("validates logo URLs safely", () => {
    expect(safeLogoUrl("https://example.com/a.png")).toBe("https://example.com/a.png");
    expect(safeLogoUrl("data:image/png;base64,iVBORw0KGgo=")).toBe(
      "data:image/png;base64,iVBORw0KGgo=",
    );
    expect(safeLogoUrl("javascript:alert(1)")).toBeNull();
    expect(safeLogoUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
  });

  it("renders branded A4 HTML with escaping", () => {
    const branding = extractDocumentBranding(sampleSettings);
    const html = renderBrandedA4DocumentHtml({
      title: "عرض أسعار",
      number: "Q-100",
      accent: "violet",
      branding,
      metaItems: [{ label: "العميل", value: "أحمد <script>" }],
      columns: [
        { label: "#", align: "center" },
        { label: "الصنف", align: "right" },
        { label: "الإجمالي", align: "left" },
      ],
      rows: [[1, "كيبل نحاس <b>ممتاز</b>", "1500.00"]],
      totals: [{ label: "الإجمالي", value: "1500.00", highlight: true }],
      notes: "ملاحظة <img src=x onerror=alert(1)>",
    });

    expect(html).toContain("مؤسسة الأفق التجارية");
    expect(html).toContain("تجارة المواد الكهربائية والصحية");
    expect(html).toContain("صنعاء - شارع حدة");
    expect(html).toContain("777000111 / 01-223344");
    expect(html).toContain("https://example.com/logo.png");
    expect(html).toContain("ثقتكم سر نجاحنا");
    expect(html).toContain("عرض أسعار");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&lt;b&gt;ممتاز&lt;/b&gt;");
  });

  it("renders branded thermal receipt HTML safely", () => {
    const branding = extractDocumentBranding(sampleSettings);
    const html = renderBrandedThermalReceiptHtml({
      title: "فاتورة بيع سريع",
      number: "42",
      customer: "عميل نقدي",
      branding,
      items: [{ name: "مفتاح <x>", quantity: 2, total: 200 }],
      totals: [{ label: "الإجمالي", value: "200.00", bold: true }],
    });

    expect(html).toContain("مؤسسة الأفق التجارية");
    expect(html).toContain("تجارة المواد الكهربائية والصحية");
    expect(html).toContain("صنعاء - شارع حدة");
    expect(html).toContain("777000111 / 01-223344");
    expect(html).toContain("https://example.com/logo.png");
    expect(html).toContain("ثقتكم سر نجاحنا");
    expect(html).toContain("مفتاح &lt;x&gt;");
    expect(html).not.toContain("مفتاح <x>");
  });

  it("builds branded WhatsApp share text", () => {
    const branding = extractDocumentBranding(sampleSettings);
    const text = buildDocumentShareText(
      "عرض سعر #Q-100",
      ["العميل: أحمد", "الإجمالي: 1500 ر.ي"],
      branding,
    );

    expect(text).toContain("مؤسسة الأفق التجارية");
    expect(text).toContain("تجارة المواد الكهربائية والصحية");
    expect(text).toContain("عرض سعر #Q-100");
    expect(text).toContain("ثقتكم سر نجاحنا");
    expect(text).toContain("صنعاء - شارع حدة");
    expect(text).toContain("777000111 / 01-223344");
  });

  it("embeds unified Arabic & monospace print typography in A4 and thermal templates", () => {
    const branding = extractDocumentBranding(sampleSettings);
    const a4Default = renderBrandedA4DocumentHtml({
      title: "فاتورة مبيعات",
      number: "INV-90",
      branding,
      metaItems: [],
      columns: [{ label: "الصنف" }],
      rows: [["كيبل"]],
    });
    expect(a4Default).toContain("fonts.googleapis.com");
    expect(a4Default).toContain('"IBM Plex Sans Arabic"');
    expect(a4Default).toContain('"Cairo"');
    expect(a4Default).toContain('"IBM Plex Mono"');
    expect(a4Default).toContain("tabular-nums");

    const a4Formal = renderBrandedA4DocumentHtml({
      title: "عرض سعر",
      number: "Q-91",
      branding,
      fontFamily: "Amiri",
      metaItems: [],
      columns: [{ label: "الصنف" }],
      rows: [["كيبل"]],
    });
    expect(a4Formal).toContain('"Amiri"');

    const receipt = renderBrandedThermalReceiptHtml({
      title: "إيصال بيع",
      number: "44",
      customer: "عميل نقدي",
      branding,
      items: [{ name: "صنف", quantity: 1, total: 50 }],
      totals: [{ label: "الإجمالي", value: "50.00", bold: true }],
    });
    expect(receipt).toContain("fonts.googleapis.com");
    expect(receipt).toContain('"IBM Plex Sans Arabic"');
    expect(receipt).toContain('"IBM Plex Mono"');
  });
});

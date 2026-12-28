import {
  applyArabicPdfFonts,
  fetchLogoForPdf,
  loadArabicPdfFonts,
  PDF_FONT_FAMILY,
} from "@/lib/invoice-pdf";
import type { DocumentBranding } from "@/lib/document-branding";

export type ReviewPdfColumn = { key: string; label: string };

/** Export the displayed page as branded, readable RTL records with continuation pages and promotional footer. */
export async function createDocumentsReviewPdf(
  title: string,
  columns: ReviewPdfColumn[],
  rows: Record<string, unknown>[],
  branding?: DocumentBranding,
): Promise<Blob> {
  const [{ jsPDF }, fonts, logo] = await Promise.all([
    import("jspdf"),
    loadArabicPdfFonts(),
    branding?.logoUrl ? fetchLogoForPdf(branding.logoUrl) : Promise.resolve(null),
  ]);
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  applyArabicPdfFonts(doc, fonts);

  const pageWidth = 210;
  const pageHeight = 297;
  const left = 14;
  const right = 196;
  const contentWidth = right - left;
  const brandColor: [number, number, number] = [30, 58, 95];
  const softFill: [number, number, number] = [241, 245, 249];
  const borderColor: [number, number, number] = [203, 213, 225];
  let y = 14;

  const drawBrandHeader = () => {
    doc.setFillColor(...brandColor);
    doc.rect(0, 0, pageWidth, 3, "F");
    y = 14;
    if (logo) {
      try {
        const dims = doc.getImageProperties(logo);
        const scale = Math.min(24 / dims.width, 18 / dims.height);
        doc.addImage(logo, dims.fileType, left, 9, dims.width * scale, dims.height * scale);
      } catch {
        // Ignore unreadable logo data
      }
    }
    if (branding?.businessName) {
      doc.setTextColor(...brandColor);
      doc.setFont(PDF_FONT_FAMILY, "bold");
      doc.setFontSize(14);
      doc.text(branding.businessName, right, y, { align: "right" });
      doc.setFont(PDF_FONT_FAMILY, "normal");
      y += 5.5;
      if (branding.businessActivity) {
        doc.setTextColor(71, 85, 105);
        doc.setFontSize(9);
        doc.text(branding.businessActivity, right, y, { align: "right" });
        y += 4.5;
      }
      const contact = [branding.address, branding.phone].filter(Boolean).join("  •  ");
      if (contact) {
        doc.setTextColor(100, 116, 139);
        doc.setFontSize(8.5);
        doc.text(contact, right, y, { align: "right" });
        y += 4.5;
      }
      y = Math.max(y + 2, 30);
    }
    doc.setFillColor(...softFill);
    doc.rect(left, y - 4, contentWidth, 9, "F");
    doc.setTextColor(...brandColor);
    doc.setFont(PDF_FONT_FAMILY, "bold");
    doc.setFontSize(12);
    doc.text(title, right - 3, y + 2.2, { align: "right" });
    doc.setFont(PDF_FONT_FAMILY, "normal");
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(9.5);
    y += 10;
  };

  const heading = () => {
    doc.setFillColor(...brandColor);
    doc.rect(0, 0, pageWidth, 2.5, "F");
    doc.setTextColor(...brandColor);
    doc.setFont(PDF_FONT_FAMILY, "bold");
    doc.setFontSize(12);
    doc.text(`${title} - تابع`, right, y, { align: "right" });
    doc.setFont(PDF_FONT_FAMILY, "normal");
    doc.setTextColor(15, 23, 42);
    y += 8;
    doc.setFontSize(9.5);
  };

  drawBrandHeader();

  const line = (value: string, boldTint = false) => {
    for (const part of doc.splitTextToSize(value, contentWidth - 6) as string[]) {
      if (y > 266) {
        doc.addPage();
        y = 14;
        heading();
      }
      if (boldTint) {
        doc.setFillColor(...softFill);
        doc.rect(left, y - 4, contentWidth, 5.8, "F");
        doc.setTextColor(...brandColor);
        doc.setFont(PDF_FONT_FAMILY, "bold");
      } else {
        doc.setTextColor(30, 41, 59);
        doc.setFont(PDF_FONT_FAMILY, "normal");
      }
      doc.text(part, right - 3, y, { align: "right" });
      doc.setFont(PDF_FONT_FAMILY, "normal");
      y += 5.8;
    }
  };

  if (!rows.length) line("لا توجد مستندات في الصفحة الحالية");
  rows.forEach((row, index) => {
    line(`المستند ${index + 1}`, true);
    for (const column of columns) {
      const value = row[column.key];
      line(`${column.label}: ${value == null || value === "" ? "—" : String(value)}`);
    }
    y += 3;
  });

  // Footer with promotional slogan & contact on all pages
  const totalPages = doc.getNumberOfPages();
  const contactLine = [branding?.address, branding?.phone].filter(Boolean).join("  •  ");
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...borderColor);
    doc.line(left, pageHeight - 22, right, pageHeight - 22);
    if (branding?.marketingSlogan) {
      doc.setTextColor(...brandColor);
      doc.setFontSize(9);
      doc.text(branding.marketingSlogan, pageWidth / 2, pageHeight - 16, { align: "center" });
    }
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(8);
    if (contactLine) {
      doc.text(contactLine, pageWidth / 2, pageHeight - 10.5, { align: "center" });
    }
    doc.text(`صفحة ${p} من ${totalPages}`, pageWidth / 2, pageHeight - 6, { align: "center" });
  }

  return doc.output("blob");
}

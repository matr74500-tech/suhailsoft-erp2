import {
  applyArabicPdfFonts,
  fetchLogoForPdf,
  loadArabicPdfFonts,
  PDF_FONT_FAMILY,
} from "@/lib/invoice-pdf";
import type { DocumentBranding } from "@/lib/document-branding";
import { formatNumber as formatAppNumber } from "./money";

export type SharePayload = {
  title: string;
  text: string;
  url?: string;
  files?: File[];
};

export function buildWhatsAppUrl(text: string, phone?: string): string {
  const clean = (phone ?? "").replace(/[^\d+]/g, "");
  const num = clean.startsWith("+") ? clean.slice(1) : clean;
  const encoded = encodeURIComponent(text);
  if (num) return `https://wa.me/${num}?text=${encoded}`;
  return `https://wa.me/?text=${encoded}`;
}

export async function shareTextOrFile(
  payload: SharePayload,
): Promise<"shared" | "copied" | "opened"> {
  try {
    if (typeof navigator !== "undefined" && payload.files?.length && "canShare" in navigator) {
      const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
      if (nav.canShare?.({ files: payload.files })) {
        await navigator.share({
          title: payload.title,
          text: payload.text,
          files: payload.files,
          ...(payload.url === undefined ? {} : { url: payload.url }),
        });
        return "shared";
      }
    }
    if (typeof navigator !== "undefined" && "share" in navigator && payload.text) {
      await navigator.share({
        title: payload.title,
        text: payload.text,
        ...(payload.url === undefined ? {} : { url: payload.url }),
      });
      return "shared";
    }
  } catch {
    return "opened";
  }
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(
      `${payload.title}\n${payload.text}${payload.url ? `\n${payload.url}` : ""}`,
    );
    return "copied";
  }
  return "opened";
}

export async function generateStatementPDF(
  title: string,
  accountName: string,
  phone: string,
  rows: Array<{
    date: string;
    ref: string;
    description: string;
    debit: number;
    credit: number;
    balance: number;
  }>,
  totals: { debit: number; credit: number; final: number },
  currency: string = "ر.ي",
  shopName: string = "متجري",
  branding?: DocumentBranding,
): Promise<Blob> {
  const [{ jsPDF }, fonts, logo] = await Promise.all([
    import("jspdf"),
    loadArabicPdfFonts(),
    branding?.logoUrl ? fetchLogoForPdf(branding.logoUrl) : Promise.resolve(null),
  ]);
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  applyArabicPdfFonts(doc, fonts);

  const pageWidth = 210;
  const pageHeight = 297;
  const left = 14;
  const right = 196;
  const contentWidth = right - left;
  const brandColor: [number, number, number] = [30, 58, 95];
  const softFill: [number, number, number] = [241, 245, 249];
  const stripeFill: [number, number, number] = [248, 250, 252];
  const borderColor: [number, number, number] = [203, 213, 225];
  const resolvedShopName = branding?.businessName || shopName;
  let y = 14;

  // Top accent strip
  doc.setFillColor(...brandColor);
  doc.rect(0, 0, pageWidth, 3.5, "F");

  if (logo) {
    try {
      const dims = doc.getImageProperties(logo);
      const maxW = 28;
      const maxH = 22;
      const scale = Math.min(maxW / dims.width, maxH / dims.height);
      const w = dims.width * scale;
      const h = dims.height * scale;
      doc.setDrawColor(...borderColor);
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(left, 10, maxW + 4, maxH + 4, 2, 2, "FD");
      doc.addImage(logo, dims.fileType, left + 2 + (maxW - w) / 2, 12 + (maxH - h) / 2, w, h);
    } catch {
      // Skip invalid logo cleanly
    }
  }

  doc.setTextColor(...brandColor);
  doc.setFont(PDF_FONT_FAMILY, "bold");
  doc.setFontSize(16);
  doc.text(resolvedShopName, right, y, { align: "right" });
  doc.setFont(PDF_FONT_FAMILY, "normal");
  y += 6.2;

  if (branding?.businessActivity) {
    doc.setTextColor(71, 85, 105);
    doc.setFontSize(9.5);
    doc.text(branding.businessActivity, right, y, { align: "right" });
    y += 4.8;
  }

  doc.setTextColor(71, 85, 105);
  doc.setFontSize(9);
  for (const line of [
    branding?.address ? `الموقع: ${branding.address}` : "",
    branding?.phone ? `التواصل: ${branding.phone}` : "",
  ].filter(Boolean)) {
    doc.text(line, right, y, { align: "right" });
    y += 4.5;
  }

  y = Math.max(y + 4, logo ? 38 : y + 4);

  // Title banner
  doc.setFillColor(...softFill);
  doc.roundedRect(left, y, contentWidth, 12, 2, 2, "F");
  doc.setFillColor(...brandColor);
  doc.rect(right - 2, y, 2, 12, "F");
  doc.setTextColor(...brandColor);
  doc.setFont(PDF_FONT_FAMILY, "bold");
  doc.setFontSize(13);
  doc.text(title, right - 5, y + 7.8, { align: "right" });
  doc.setFont(PDF_FONT_FAMILY, "normal");
  doc.setTextColor(100, 116, 139);
  doc.setFontSize(9);
  doc.text(`تاريخ الطباعة: ${new Date().toLocaleString("ar-YE")}`, left + 5, y + 7.8, {
    align: "left",
  });
  y += 16;

  // Account card
  doc.setFillColor(...stripeFill);
  doc.setDrawColor(...borderColor);
  doc.roundedRect(left, y, contentWidth, 11, 2, 2, "FD");
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(`الحساب: ${accountName}${phone ? `  |  الهاتف: ${phone}` : ""}`, right - 4, y + 7, {
    align: "right",
  });
  y += 15;

  // RTL columns: right -> left
  const cols = [
    { label: "التاريخ", width: 25, align: "center" as const },
    { label: "المرجع", width: 25, align: "center" as const },
    { label: "البيان", width: 62, align: "right" as const },
    { label: "مدين", width: 23, align: "left" as const },
    { label: "دائن", width: 23, align: "left" as const },
    { label: "الرصيد", width: 24, align: "left" as const },
  ];

  const drawTableHeader = () => {
    doc.setFillColor(...brandColor);
    doc.rect(left, y, contentWidth, 8, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont(PDF_FONT_FAMILY, "bold");
    doc.setFontSize(9);
    let cursor = right;
    for (const col of cols) {
      doc.text(col.label, cursor - col.width / 2, y + 5.4, { align: "center" });
      cursor -= col.width;
    }
    doc.setFont(PDF_FONT_FAMILY, "normal");
    doc.setTextColor(15, 23, 42);
    y += 8;
  };

  drawTableHeader();
  doc.setFontSize(8.2);

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row) continue;
    if (y > 262) {
      doc.addPage();
      doc.setFillColor(...brandColor);
      doc.rect(0, 0, pageWidth, 2.5, "F");
      y = 14;
      doc.setTextColor(...brandColor);
      doc.setFontSize(11);
      doc.text(`${title} - ${accountName} (تابع)`, right, y, { align: "right" });
      y += 6;
      drawTableHeader();
      doc.setFontSize(8.2);
    }

    if (i % 2 === 1) {
      doc.setFillColor(...stripeFill);
      doc.rect(left, y, contentWidth, 7, "F");
    }

    const cells = [
      row.date,
      row.ref,
      row.description.slice(0, 38),
      row.debit ? formatNumber(row.debit) : "-",
      row.credit ? formatNumber(row.credit) : "-",
      formatNumber(row.balance),
    ];

    let cursor = right;
    cells.forEach((cell, j) => {
      const col = cols[j]!;
      const textX =
        col.align === "center"
          ? cursor - col.width / 2
          : col.align === "right"
            ? cursor - 2
            : cursor - col.width + 2;
      doc.text(cell, textX, y + 4.8, { align: col.align });
      cursor -= col.width;
    });
    doc.setDrawColor(226, 232, 240);
    doc.line(left, y + 7, right, y + 7);
    y += 7;
  }

  // Totals row
  if (y > 250) {
    doc.addPage();
    y = 16;
  }
  doc.setFillColor(...softFill);
  doc.setDrawColor(...brandColor);
  doc.rect(left, y, contentWidth, 9, "FD");
  doc.setTextColor(...brandColor);
  doc.setFont(PDF_FONT_FAMILY, "bold");
  doc.setFontSize(9.5);
  const totalCells = [
    "",
    "",
    `الإجماليات (${currency})`,
    formatNumber(totals.debit),
    formatNumber(totals.credit),
    formatNumber(totals.final),
  ];
  let cursor = right;
  totalCells.forEach((cell, j) => {
    const col = cols[j]!;
    const textX =
      col.align === "center"
        ? cursor - col.width / 2
        : col.align === "right"
          ? cursor - 2
          : cursor - col.width + 2;
    doc.text(cell, textX, y + 6, { align: col.align });
    cursor -= col.width;
  });

  // Branded footer on every page
  const totalPages = doc.getNumberOfPages();
  const contactLine = [branding?.address, branding?.phone].filter(Boolean).join("  •  ");
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...borderColor);
    doc.line(left, pageHeight - 25, right, pageHeight - 25);
    if (branding?.marketingSlogan) {
      doc.setFillColor(...softFill);
      doc.setDrawColor(...borderColor);
      doc.roundedRect(left, pageHeight - 23, contentWidth, 7.5, 1.5, 1.5, "FD");
      doc.setTextColor(...brandColor);
      doc.setFont(PDF_FONT_FAMILY, "bold");
      doc.setFontSize(9);
      doc.text(branding.marketingSlogan, pageWidth / 2, pageHeight - 18, { align: "center" });
      doc.setFont(PDF_FONT_FAMILY, "normal");
    }
    doc.setFont(PDF_FONT_FAMILY, "normal");
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(8);
    if (contactLine) {
      doc.text(contactLine, pageWidth / 2, pageHeight - 10.5, { align: "center" });
    }
    doc.text(`شكراً لتعاملكم معنا   |   صفحة ${p} من ${totalPages}`, pageWidth / 2, pageHeight - 6, {
      align: "center",
    });
  }

  return doc.output("blob");
}

export async function generateStatementImage(
  element: HTMLElement,
  filename: string,
): Promise<Blob> {
  await document.fonts?.ready;
  const { default: html2canvas } = await import("html2canvas");
  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    logging: false,
    backgroundColor: "#ffffff",
  });
  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        resolve(blob!);
      },
      "image/png",
      1.0,
    );
  });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function formatNumber(n: number): string {
  return Number.isFinite(n) ? formatAppNumber(n) : "0";
}

export async function shareStatementAsFile(
  title: string,
  accountName: string,
  phone: string,
  rows: Array<{
    date: string;
    ref: string;
    description: string;
    debit: number;
    credit: number;
    balance: number;
  }>,
  totals: { debit: number; credit: number; final: number },
  currency: string = "ر.ي",
  shopName: string = "متجري",
  asImage: boolean = false,
  element?: HTMLElement,
  branding?: DocumentBranding,
): Promise<"shared" | "copied" | "opened" | "downloaded"> {
  try {
    let file: File;
    let filename: string;

    if (asImage && element) {
      const blob = await generateStatementImage(element, `${title}-${accountName}.png`);
      file = new File([blob], `${title}-${accountName}.png`, { type: "image/png" });
      filename = `${title}-${accountName}.png`;
    } else {
      const blob = await generateStatementPDF(
        title,
        accountName,
        phone,
        rows,
        totals,
        currency,
        shopName,
        branding,
      );
      file = new File([blob], `${title}-${accountName}.pdf`, { type: "application/pdf" });
      filename = `${title}-${accountName}.pdf`;
    }

    // Try native share with file
    if (typeof navigator !== "undefined" && "canShare" in navigator) {
      const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
      if (nav.canShare?.({ files: [file] })) {
        await navigator.share({
          title: `${title} - ${accountName}`,
          text: `${title}: ${accountName}\nإجمالي مدين: ${formatNumber(totals.debit)} ${currency}\nإجمالي دائن: ${formatNumber(totals.credit)} ${currency}\nالرصيد الختامي: ${formatNumber(totals.final)} ${currency}`,
          files: [file],
        });
        return "shared";
      }
    }

    // Fallback: download
    downloadBlob(file, filename);
    return "downloaded";
  } catch (e) {
    console.error("Share/download failed:", e);
    return "opened";
  }
}

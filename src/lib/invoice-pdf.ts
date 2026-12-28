import regularFontUrl from "@/assets/fonts/IBMPlexSansArabic-Regular.ttf?url";
import boldFontUrl from "@/assets/fonts/IBMPlexSansArabic-Bold.ttf?url";

export const PDF_FONT_FAMILY = "IBMPlexSansArabic";

export type InvoicePdfData = {
  number: string;
  date: string;
  documentTitle?: string;
  documentStatus?: string;
  customer: string;
  businessName: string;
  businessActivity?: string | null;
  address?: string | null;
  phone?: string | null;
  logoUrl?: string | null;
  marketingSlogan?: string | null;
  currency?: string;
  paymentMethod?: string | null;
  terms?: string | null;
  notes?: string | null;
  fontFamily?: string | null;
  metadata?: Array<{ label: string; value: string }>;
  items: {
    name: string;
    quantity: number;
    unitPrice: number;
    total: number;
    location?: string | null;
    unit?: string | null;
    bonusQty?: number;
    note?: string | null;
  }[];
  showLocation?: boolean;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
};

export function invoiceItemDescription(item: InvoicePdfData["items"][number]): string {
  return [
    `${item.name}${item.unit ? ` (${item.unit})` : ""}`,
    item.bonusQty ? `مجاني: ${item.bonusQty}` : "",
    item.note?.trim() || "",
  ]
    .filter(Boolean)
    .join("\n");
}

async function fetchFontBase64(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error("تعذر تحميل الخط العربي للمستند");
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

export async function loadArabicPdfFont(): Promise<string> {
  return fetchFontBase64(regularFontUrl);
}

export async function loadArabicPdfFonts(): Promise<{ regular: string; bold: string }> {
  const regular = await fetchFontBase64(regularFontUrl);
  let bold = regular;
  try {
    bold = await fetchFontBase64(boldFontUrl);
  } catch {
    bold = regular;
  }
  return { regular, bold };
}

export function applyArabicPdfFonts(
  doc: {
    addFileToVFS: (filename: string, data: string) => unknown;
    addFont: (postScriptName: string, id: string, fontStyle: string) => unknown;
    setFont: (fontName: string, fontStyle?: string) => unknown;
  },
  fonts: { regular: string; bold: string },
): void {
  doc.addFileToVFS("IBMPlexSansArabic-Regular.ttf", fonts.regular);
  doc.addFont("IBMPlexSansArabic-Regular.ttf", PDF_FONT_FAMILY, "normal");
  doc.addFileToVFS("IBMPlexSansArabic-Bold.ttf", fonts.bold);
  doc.addFont("IBMPlexSansArabic-Bold.ttf", PDF_FONT_FAMILY, "bold");
  doc.setFont(PDF_FONT_FAMILY, "normal");
}

export async function fetchLogoForPdf(url: string): Promise<Uint8Array | null> {
  let parsed: URL;
  try {
    parsed = new URL(url, window.location.href);
  } catch {
    return null;
  }
  if (!["http:", "https:", "data:"].includes(parsed.protocol)) return null;
  try {
    const response = await fetch(parsed.href, { mode: "cors", credentials: "omit" });
    if (!response.ok) return null;
    const blob = await response.blob();
    if (!/^image\/(png|jpeg|webp)$/i.test(blob.type) || blob.size > 5 * 1024 * 1024) return null;
    return new Uint8Array(await blob.arrayBuffer());
  } catch {
    return null;
  }
}

/** Creates a styled, multipage Arabic PDF document with store logo, contact details, business activity, and promotional footer. */
export async function createInvoicePdf(invoice: InvoicePdfData): Promise<Blob> {
  const [{ jsPDF }, fonts, logo] = await Promise.all([
    import("jspdf"),
    loadArabicPdfFonts(),
    invoice.logoUrl ? fetchLogoForPdf(invoice.logoUrl) : Promise.resolve(null),
  ]);
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  applyArabicPdfFonts(doc, fonts);

  const pageWidth = 210;
  const pageHeight = 297;
  const left = 14;
  const right = 196;
  const contentWidth = right - left;
  const bottom = 266;
  const currencyLabel = invoice.currency?.trim() || "ر.ي";
  const docTitle = invoice.documentTitle?.trim() || "فاتورة مبيعات";
  const brandColor: [number, number, number] = [30, 58, 95]; // Navy #1e3a5f
  const softFill: [number, number, number] = [241, 245, 249]; // Slate-100
  const stripeFill: [number, number, number] = [248, 250, 252]; // Slate-50
  const borderColor: [number, number, number] = [203, 213, 225]; // Slate-300
  const money = (value: number) => value.toFixed(2);
  let y = 14;

  const textRight = (text: string, x: number, lineY: number) =>
    doc.text(text, x, lineY, { align: "right" });

  const textCenter = (text: string, x: number, lineY: number) =>
    doc.text(text, x, lineY, { align: "center" });

  const fitRight = (text: string, x: number, lineY: number, width: number) => {
    const fontSize = doc.getFontSize();
    const textWidth = doc.getTextWidth(text);
    if (textWidth > width && textWidth > 0) {
      doc.setFontSize((fontSize * width) / textWidth);
    }
    textRight(text, x, lineY);
    doc.setFontSize(fontSize);
  };

  const drawTableHeader = () => {
    doc.setFillColor(...brandColor);
    doc.rect(left, y, contentWidth, 8, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont(PDF_FONT_FAMILY, "bold");
    doc.setFontSize(9.5);
    const headerY = y + 5.5;
    textRight("الصنف", right - 2, headerY);
    if (invoice.showLocation) fitRight("المستودع / الرف", 142, headerY, 44);
    textRight("الكمية", 86, headerY);
    textRight("السعر", 60, headerY);
    textRight("الإجمالي", 34, headerY);
    doc.setFont(PDF_FONT_FAMILY, "normal");
    doc.setTextColor(15, 23, 42);
    y += 8;
  };

  const addPage = () => {
    doc.addPage();
    doc.setFillColor(...brandColor);
    doc.rect(0, 0, pageWidth, 3, "F");
    y = 14;
    doc.setTextColor(...brandColor);
    doc.setFont(PDF_FONT_FAMILY, "bold");
    doc.setFontSize(12);
    textRight(`${docTitle} #${invoice.number} - تابع`, right, y);
    doc.setFont(PDF_FONT_FAMILY, "normal");
    doc.setTextColor(15, 23, 42);
    y += 6;
    drawTableHeader();
  };

  const ensure = (height: number) => {
    if (y + height > bottom) addPage();
  };

  // Top brand accent strip
  doc.setFillColor(...brandColor);
  doc.rect(0, 0, pageWidth, 3.5, "F");

  // Brand logo frame on left
  let headerBottom = 38;
  if (logo) {
    try {
      const dimensions = doc.getImageProperties(logo);
      const maxW = 28;
      const maxH = 22;
      const scale = Math.min(maxW / dimensions.width, maxH / dimensions.height);
      const w = dimensions.width * scale;
      const h = dimensions.height * scale;
      doc.setDrawColor(...borderColor);
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(left, 10, maxW + 4, maxH + 4, 2, 2, "FD");
      doc.addImage(logo, dimensions.fileType, left + 2 + (maxW - w) / 2, 12 + (maxH - h) / 2, w, h);
      headerBottom = Math.max(headerBottom, 40);
    } catch {
      // Skip invalid logo data cleanly instead of failing document generation.
    }
  }

  // Brand text on right
  const infoMaxWidth = logo ? 138 : 178;
  doc.setTextColor(...brandColor);
  doc.setFont(PDF_FONT_FAMILY, "bold");
  doc.setFontSize(16);
  for (const part of doc.splitTextToSize(
    invoice.businessName || docTitle,
    infoMaxWidth,
  ) as string[]) {
    textRight(part, right, y);
    y += 6.8;
  }
  doc.setFont(PDF_FONT_FAMILY, "normal");

  if (invoice.businessActivity?.trim()) {
    doc.setTextColor(71, 85, 105);
    doc.setFontSize(9.5);
    for (const part of doc.splitTextToSize(
      invoice.businessActivity.trim(),
      infoMaxWidth,
    ) as string[]) {
      textRight(part, right, y);
      y += 4.8;
    }
  }

  doc.setTextColor(51, 65, 85);
  doc.setFontSize(9);
  for (const line of [
    invoice.address ? `الموقع: ${invoice.address}` : "",
    invoice.phone ? `التواصل: ${invoice.phone}` : "",
  ].filter(Boolean)) {
    for (const part of doc.splitTextToSize(line, infoMaxWidth) as string[]) {
      textRight(part, right, y);
      y += 4.5;
    }
  }

  y = Math.max(y + 3, headerBottom);
  doc.setDrawColor(...borderColor);
  doc.line(left, y, right, y);
  y += 5;

  // Document title banner
  doc.setFillColor(...softFill);
  doc.roundedRect(left, y, contentWidth, 12, 2, 2, "F");
  doc.setFillColor(...brandColor);
  doc.rect(right - 2, y, 2, 12, "F");
  doc.setTextColor(...brandColor);
  doc.setFont(PDF_FONT_FAMILY, "bold");
  doc.setFontSize(13.5);
  textRight(docTitle, right - 5, y + 7.8);
  doc.setTextColor(51, 65, 85);
  doc.setFontSize(10);
  doc.text(`#${invoice.number}`, left + 5, y + 7.8, { align: "left" });
  doc.setFont(PDF_FONT_FAMILY, "normal");
  y += 16;

  // Metadata box
  const metaRows: Array<[string, string]> = [
    ["رقم المستند:", invoice.number],
    ["التاريخ:", invoice.date],
    ["العميل:", invoice.customer],
    ...(invoice.paymentMethod ? [["طريقة الدفع:", invoice.paymentMethod] as [string, string]] : []),
    ...(invoice.metadata ?? []).map((m) => [`${m.label}:`, m.value] as [string, string]),
  ];
  const metaHeight = metaRows.length * 5.6 + 6;
  doc.setFillColor(...stripeFill);
  doc.setDrawColor(...borderColor);
  doc.roundedRect(left, y, contentWidth, metaHeight, 2, 2, "FD");
  let metaY = y + 6;
  doc.setFontSize(9.5);
  for (const [label, value] of metaRows) {
    doc.setTextColor(100, 116, 139);
    textRight(label, right - 4, metaY);
    doc.setTextColor(15, 23, 42);
    fitRight(value || "—", right - 34, metaY, 138);
    metaY += 5.6;
  }
  y += metaHeight + 4;

  if (invoice.documentStatus) {
    ensure(8);
    doc.setFillColor(254, 243, 199);
    doc.roundedRect(left, y, contentWidth, 7, 1.5, 1.5, "F");
    doc.setTextColor(146, 64, 14);
    doc.setFontSize(9.5);
    textCenter(invoice.documentStatus, pageWidth / 2, y + 4.8);
    doc.setTextColor(15, 23, 42);
    y += 10;
  }

  // Items table
  ensure(22);
  drawTableHeader();
  doc.setFontSize(9.5);
  invoice.items.forEach((item, index) => {
    const lines = doc.splitTextToSize(
      invoiceItemDescription(item),
      invoice.showLocation ? 46 : 104,
    ) as string[];
    const locations = invoice.showLocation
      ? (doc.splitTextToSize(item.location || "—", 44) as string[])
      : [];
    const lineCount = Math.max(lines.length, locations.length, 1);
    const rowHeight = lineCount * 5.4 + 3.6;
    ensure(rowHeight);
    if (index % 2 === 1) {
      doc.setFillColor(...stripeFill);
      doc.rect(left, y, contentWidth, rowHeight, "F");
    }
    doc.setDrawColor(226, 232, 240);
    doc.line(left, y + rowHeight, right, y + rowHeight);
    let lineY = y + 5.2;
    for (let i = 0; i < lineCount; i++) {
      if (lines[i]) textRight(lines[i]!, right - 2, lineY);
      if (locations[i]) textRight(locations[i]!, 142, lineY);
      if (i === 0) {
        fitRight(String(item.quantity), 86, lineY, 22);
        fitRight(money(item.unitPrice), 60, lineY, 23);
        fitRight(money(item.total), 34, lineY, 19);
      }
      lineY += 5.4;
    }
    y += rowHeight;
  });

  // Totals box aligned to left
  y += 6;
  const totalsRows: Array<{ label: string; value: number; highlight?: boolean }> = [
    { label: "المجموع", value: invoice.subtotal },
    { label: "الخصم", value: invoice.discount },
    { label: "الضريبة", value: invoice.tax },
    { label: "الإجمالي المستحق", value: invoice.total, highlight: true },
  ];
  const boxW = 84;
  const totalsH = totalsRows.length * 7.2 + 4;
  ensure(totalsH + 6);
  doc.setDrawColor(...borderColor);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(left, y, boxW, totalsH, 2, 2, "FD");
  let ty = y + 5.6;
  for (const row of totalsRows) {
    if (row.highlight) {
      doc.setFillColor(...softFill);
      doc.rect(left + 0.4, ty - 4.4, boxW - 0.8, 7.6, "F");
      doc.setTextColor(...brandColor);
      doc.setFont(PDF_FONT_FAMILY, "bold");
      doc.setFontSize(10.5);
    } else {
      doc.setTextColor(51, 65, 85);
      doc.setFont(PDF_FONT_FAMILY, "normal");
      doc.setFontSize(9.5);
    }
    textRight(row.label, left + boxW - 4, ty);
    doc.text(`${money(row.value)} ${currencyLabel}`, left + 4, ty, { align: "left" });
    ty += 7.2;
  }
  doc.setFont(PDF_FONT_FAMILY, "normal");
  doc.setTextColor(15, 23, 42);
  y += totalsH + 5;

  // Optional terms / notes
  for (const [label, content] of [
    ["الشروط والأحكام:", invoice.terms],
    ["ملاحظات:", invoice.notes],
  ] as const) {
    if (!content?.trim()) continue;
    const noteLines = doc.splitTextToSize(
      `${label} ${content.trim()}`,
      contentWidth - 8,
    ) as string[];
    const noteH = noteLines.length * 5 + 5;
    ensure(noteH + 2);
    doc.setFillColor(...stripeFill);
    doc.setDrawColor(...borderColor);
    doc.roundedRect(left, y, contentWidth, noteH, 1.5, 1.5, "FD");
    doc.setTextColor(51, 65, 85);
    doc.setFontSize(9);
    let ny = y + 5;
    for (const part of noteLines) {
      textRight(part, right - 4, ny);
      ny += 5;
    }
    y += noteH + 3;
  }

  // Branded footer on every page
  const totalPages = doc.getNumberOfPages();
  const contactLine = [invoice.address, invoice.phone].filter(Boolean).join("  •  ");
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...borderColor);
    doc.line(left, pageHeight - 26, right, pageHeight - 26);
    if (invoice.marketingSlogan?.trim()) {
      doc.setFillColor(...softFill);
      doc.setDrawColor(...borderColor);
      doc.roundedRect(left, pageHeight - 23.5, contentWidth, 8, 1.5, 1.5, "FD");
      doc.setTextColor(...brandColor);
      doc.setFont(PDF_FONT_FAMILY, "bold");
      doc.setFontSize(9.5);
      textCenter(invoice.marketingSlogan.trim(), pageWidth / 2, pageHeight - 18.2);
      doc.setFont(PDF_FONT_FAMILY, "normal");
    }
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(8);
    if (contactLine) {
      textCenter(contactLine, pageWidth / 2, pageHeight - 10.5);
    }
    textCenter(
      `شكراً لتعاملكم معنا   |   صفحة ${p} من ${totalPages}`,
      pageWidth / 2,
      pageHeight - 6,
    );
  }

  return doc.output("blob");
}

export async function shareInvoicePdf(
  invoice: InvoicePdfData,
): Promise<"shared" | "downloaded" | "cancelled"> {
  const blob = await createInvoicePdf(invoice);
  const filename = `invoice-${invoice.number.replace(/[^a-zA-Z0-9_-]/g, "_") || "sale"}.pdf`;
  return shareInvoiceFile(blob, filename, invoice.number);
}

export async function shareInvoiceFile(
  blob: Blob,
  filename: string,
  number: string,
): Promise<"shared" | "downloaded" | "cancelled"> {
  const file = new File([blob], filename, { type: blob.type });
  let canShare = false;
  try {
    canShare = Boolean(navigator.canShare?.({ files: [file] }) && navigator.share);
  } catch {
    canShare = false;
  }
  if (canShare) {
    try {
      await navigator.share({ title: `فاتورة ${number}`, files: [file] });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return "downloaded";
}

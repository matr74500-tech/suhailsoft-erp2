import fontUrl from "@/assets/fonts/DejaVuSans.ttf?url";

export type InvoicePdfData = {
  number: string;
  date: string;
  documentStatus?: string;
  customer: string;
  businessName: string;
  address?: string | null;
  phone?: string | null;
  logoUrl?: string | null;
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

export async function loadArabicPdfFont(): Promise<string> {
  const response = await fetch(fontUrl);
  if (!response.ok) throw new Error("تعذر تحميل الخط العربي للفاتورة");
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

async function fetchLogo(url: string): Promise<Uint8Array> {
  let parsed: URL;
  try {
    parsed = new URL(url, window.location.href);
  } catch {
    throw new Error("رابط الشعار غير صالح");
  }
  if (!["http:", "https:", "data:"].includes(parsed.protocol))
    throw new Error("رابط الشعار غير صالح");
  let response: Response;
  try {
    response = await fetch(parsed.href, { mode: "cors", credentials: "omit" });
  } catch {
    throw new Error("تعذر تحميل شعار المنشأة؛ تحقق من الرابط وصلاحية الوصول");
  }
  if (!response.ok) throw new Error("تعذر تحميل شعار المنشأة؛ تحقق من الرابط وصلاحية الوصول");
  const blob = await response.blob();
  if (!/^image\/(png|jpeg|webp)$/i.test(blob.type) || blob.size > 5 * 1024 * 1024) {
    throw new Error("يجب أن يكون الشعار صورة PNG أو JPEG أو WebP لا تتجاوز 5 ميجابايت");
  }
  return new Uint8Array(await blob.arrayBuffer());
}

/** Creates a multipage Arabic invoice without injecting invoice data into HTML. */
export async function createInvoicePdf(invoice: InvoicePdfData): Promise<Blob> {
  const [{ jsPDF }, font, logo] = await Promise.all([
    import("jspdf"),
    loadArabicPdfFont(),
    invoice.logoUrl ? fetchLogo(invoice.logoUrl) : Promise.resolve(null),
  ]);
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  doc.addFileToVFS("DejaVuSans.ttf", font);
  doc.addFont("DejaVuSans.ttf", "DejaVu", "normal");
  doc.setFont("DejaVu");
  const right = 196;
  const bottom = 278;
  const money = (value: number) => value.toFixed(2);
  let y = 18;
  const textRight = (text: string, x: number, lineY: number) =>
    doc.text(text, x, lineY, { align: "right" });
  const addPage = () => {
    doc.addPage();
    y = 18;
    doc.setFontSize(12);
    textRight("فاتورة مبيعات - تابع", right, y);
    y += 10;
    doc.setFontSize(10);
  };
  const ensure = (height: number) => {
    if (y + height > bottom) addPage();
  };
  const fitRight = (text: string, x: number, lineY: number, width: number) => {
    const fontSize = doc.getFontSize();
    const textWidth = doc.getTextWidth(text);
    if (textWidth > width) doc.setFontSize((fontSize * width) / textWidth);
    textRight(text, x, lineY);
    doc.setFontSize(fontSize);
  };

  if (logo) {
    try {
      const dimensions = doc.getImageProperties(logo);
      const scale = Math.min(30 / dimensions.width, 20 / dimensions.height);
      doc.addImage(
        logo,
        dimensions.fileType,
        15,
        12,
        dimensions.width * scale,
        dimensions.height * scale,
      );
    } catch {
      throw new Error("تعذر إدراج شعار المنشأة في الفاتورة");
    }
  }
  doc.setFontSize(16);
  for (const part of doc.splitTextToSize(
    invoice.businessName || "فاتورة مبيعات",
    130,
  ) as string[]) {
    ensure(7);
    doc.setFontSize(16);
    textRight(part, right, y);
    y += 7;
  }
  doc.setFontSize(10);
  for (const line of [invoice.address, invoice.phone].filter((value): value is string =>
    Boolean(value),
  )) {
    for (const part of doc.splitTextToSize(line, 130) as string[]) {
      ensure(5);
      textRight(part, right, y);
      y += 5;
    }
  }
  y = Math.max(y + 4, 37);
  ensure(20);
  textRight("رقم الفاتورة:", right, y);
  fitRight(invoice.number, right - 45, y, 125);
  y += 6;
  textRight("التاريخ:", right, y);
  fitRight(invoice.date, right - 45, y, 125);
  y += 6;
  for (const part of doc.splitTextToSize(`العميل: ${invoice.customer}`, 170) as string[]) {
    ensure(6);
    textRight(part, right, y);
    y += 5;
  }
  if (invoice.documentStatus) {
    ensure(8);
    doc.setTextColor(180, 83, 9);
    textRight(invoice.documentStatus, right, y);
    doc.setTextColor(0, 0, 0);
    y += 7;
  }
  y += 4;
  ensure(22);
  doc.line(15, y, right, y);
  y += 7;
  doc.setFontSize(10);
  textRight("الصنف", right, y);
  if (invoice.showLocation) fitRight("المستودع / الرف", 144, y, 45);
  textRight("الكمية", 87, y);
  textRight("السعر", 58, y);
  textRight("الإجمالي", 32, y);
  y += 5;
  doc.line(15, y, right, y);
  y += 6;
  for (const item of invoice.items) {
    const lines = doc.splitTextToSize(
      invoiceItemDescription(item),
      invoice.showLocation ? 45 : 102,
    ) as string[];
    const locations = invoice.showLocation
      ? (doc.splitTextToSize(item.location || "—", 45) as string[])
      : [];
    for (let i = 0; i < Math.max(lines.length, locations.length); i++) {
      ensure(7);
      if (lines[i]) textRight(lines[i]!, right, y);
      if (locations[i]) textRight(locations[i]!, 144, y);
      if (i === 0) {
        fitRight(String(item.quantity), 87, y, 24);
        fitRight(money(item.unitPrice), 58, y, 24);
        fitRight(money(item.total), 32, y, 17);
      }
      y += 6;
    }
    y += 2;
  }
  ensure(36);
  doc.line(15, y, right, y);
  y += 7;
  for (const [label, value] of [
    ["المجموع", invoice.subtotal],
    ["الخصم", invoice.discount],
    ["الضريبة", invoice.tax],
    ["الإجمالي المستحق", invoice.total],
  ] as const) {
    ensure(7);
    textRight(label, right, y);
    fitRight(`${money(value)} ر.ي`, 65, y, 50);
    y += 7;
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

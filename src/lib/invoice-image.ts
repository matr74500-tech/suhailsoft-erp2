import { invoiceItemDescription, shareInvoiceFile, type InvoicePdfData } from "@/lib/invoice-pdf";
import { safeLogoUrl } from "@/lib/document-branding";
import { resolveCanvasInvoiceFonts } from "@/lib/typography";

async function loadLogoImage(url: string): Promise<HTMLImageElement | null> {
  const safeUrl = safeLogoUrl(url);
  if (!safeUrl || typeof Image === "undefined") return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.referrerPolicy = "no-referrer";
    const timer = setTimeout(() => resolve(null), 4000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = safeUrl;
  });
}

/** Render a styled, branded PNG invoice/document without injecting text into HTML. */
export async function createInvoiceImage(invoice: InvoicePdfData): Promise<Blob> {
  if (typeof document.fonts?.load === "function") {
    await Promise.allSettled([
      document.fonts.load('500 22px "IBM Plex Sans Arabic"'),
      document.fonts.load('700 22px "IBM Plex Sans Arabic"'),
      document.fonts.load('800 30px "Cairo"'),
      document.fonts.load('600 21px "IBM Plex Mono"'),
    ]);
  }
  await document.fonts?.ready;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("تعذر تجهيز صورة الفاتورة على هذا الجهاز");

  const width = 1000;
  const pad = 42;
  const contentW = width - pad * 2;
  const right = width - pad;
  const fonts = resolveCanvasInvoiceFonts(invoice.fontFamily);
  const bodyFont = fonts.body;
  const boldFont = fonts.bold;
  const titleFont = fonts.title;
  const docTitle = invoice.documentTitle?.trim() || "فاتورة مبيعات";
  const currency = invoice.currency?.trim() || "ر.ي";
  ctx.font = bodyFont;

  const wrap = (text: string, maxWidth: number): string[] => {
    const lines: string[] = [];
    let line = "";
    // Work at character boundaries so long product codes cannot overflow the image.
    for (const character of Array.from(text || "—")) {
      if (character === "\n" || ctx.measureText(line + character).width > maxWidth) {
        if (line) lines.push(line);
        line = character === "\n" ? "" : character;
      } else line += character;
    }
    if (line) lines.push(line);
    return lines.length ? lines : ["—"];
  };

  const logo = invoice.logoUrl ? await loadLogoImage(invoice.logoUrl) : null;
  const brandLines = wrap(invoice.businessName || docTitle, logo ? 720 : contentW);
  const activityLines = invoice.businessActivity?.trim()
    ? wrap(invoice.businessActivity.trim(), logo ? 720 : contentW)
    : [];
  const addressLines = invoice.address?.trim()
    ? wrap(`الموقع: ${invoice.address.trim()}`, logo ? 720 : contentW)
    : [];
  const phoneLines = invoice.phone?.trim()
    ? wrap(`التواصل: ${invoice.phone.trim()}`, logo ? 720 : contentW)
    : [];

  const metaLines = [
    `رقم المستند: ${invoice.number}`,
    `التاريخ: ${invoice.date}`,
    `العميل: ${invoice.customer}`,
    invoice.paymentMethod ? `طريقة الدفع: ${invoice.paymentMethod}` : "",
    ...(invoice.metadata ?? []).map((m) => `${m.label}: ${m.value}`),
    invoice.documentStatus ? invoice.documentStatus : "",
  ]
    .filter(Boolean)
    .flatMap((line) => wrap(line, contentW - 40));

  const rows = invoice.items.map((item) => ({
    item,
    names: wrap(invoiceItemDescription(item), invoice.showLocation ? 265 : 460),
    locations: invoice.showLocation ? wrap(item.location || "—", 185) : [],
  }));

  const notesLines = [
    invoice.terms?.trim() ? `الشروط: ${invoice.terms.trim()}` : "",
    invoice.notes?.trim() ? `ملاحظات: ${invoice.notes.trim()}` : "",
  ]
    .filter(Boolean)
    .flatMap((line) => wrap(line, contentW - 40));

  const brandBlockHeight = Math.max(
    logo ? 120 : 0,
    brandLines.length * 40 +
      activityLines.length * 30 +
      addressLines.length * 28 +
      phoneLines.length * 28 +
      20,
  );
  const itemsHeight = rows.reduce(
    (sum, row) => sum + Math.max(row.names.length, row.locations.length, 1) * 32 + 20,
    0,
  );
  const footerHeight = invoice.marketingSlogan?.trim() ? 150 : 90;
  const height =
    26 +
    brandBlockHeight +
    28 +
    66 +
    metaLines.length * 32 +
    36 +
    56 +
    itemsHeight +
    200 +
    (notesLines.length ? notesLines.length * 30 + 36 : 0) +
    footerHeight;

  if (height > 12000) throw new Error("الفاتورة طويلة جداً للصورة؛ استخدم مشاركة PDF");

  canvas.width = width;
  canvas.height = height;

  // Helpers that stay safe on minimal canvas test doubles
  const drawRect = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const drawStrokeLine = (x1: number, y1: number, x2: number, y2: number, color = "#cbd5e1") => {
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };

  // Page background & top brand bar
  drawRect(0, 0, width, height, "#ffffff");
  drawRect(0, 0, width, 14, "#1e3a5f");

  ctx.textAlign = "right";
  ctx.direction = "rtl";

  // Framed logo on the left
  let y = 50;
  if (logo && typeof ctx.drawImage === "function") {
    const boxSize = 112;
    drawRect(pad, 36, boxSize, boxSize, "#f8fafc");
    const scale = Math.min((boxSize - 12) / logo.width, (boxSize - 12) / logo.height);
    const drawW = logo.width * scale;
    const drawH = logo.height * scale;
    ctx.drawImage(logo, pad + (boxSize - drawW) / 2, 36 + (boxSize - drawH) / 2, drawW, drawH);
  }

  // Brand name, business activity, location & contact info
  ctx.font = titleFont;
  ctx.fillStyle = "#1e3a5f";
  for (const line of brandLines) {
    ctx.fillText(line, right, y + 6);
    y += 40;
  }
  ctx.font = bodyFont;
  if (activityLines.length) {
    ctx.fillStyle = "#475569";
    for (const line of activityLines) {
      ctx.fillText(line, right, y);
      y += 30;
    }
  }
  ctx.fillStyle = "#334155";
  for (const line of [...addressLines, ...phoneLines]) {
    ctx.fillText(line, right, y);
    y += 28;
  }

  y = Math.max(y + 18, logo ? 168 : y + 18);
  drawStrokeLine(pad, y, right, y, "#cbd5e1");
  y += 18;

  // Document title banner
  drawRect(pad, y, contentW, 52, "#f1f5f9");
  drawRect(right - 8, y, 8, 52, "#1e3a5f");
  ctx.font = fonts.banner;
  ctx.fillStyle = "#1e3a5f";
  ctx.fillText(docTitle, right - 24, y + 34);
  ctx.textAlign = "left";
  ctx.font = boldFont;
  ctx.fillStyle = "#334155";
  ctx.fillText(`#${invoice.number}`, pad + 20, y + 34);
  ctx.textAlign = "right";
  y += 66;

  // Metadata card
  const metaH = metaLines.length * 32 + 24;
  drawRect(pad, y, contentW, metaH, "#f8fafc");
  ctx.font = bodyFont;
  ctx.fillStyle = "#0f172a";
  let metaY = y + 32;
  for (const line of metaLines) {
    ctx.fillText(line, right - 20, metaY);
    metaY += 32;
  }
  y += metaH + 20;

  // Table header
  drawRect(pad, y, contentW, 50, "#1e3a5f");
  ctx.font = boldFont;
  ctx.fillStyle = "#ffffff";
  const headerY = y + 33;
  ctx.fillText("الصنف", right - 14, headerY);
  if (invoice.showLocation) ctx.fillText("المستودع / الرف", 670, headerY);
  ctx.fillText("الكمية", 460, headerY);
  ctx.fillText("السعر", 325, headerY);
  ctx.fillText("الإجمالي", 170, headerY);
  y += 50;

  // Table rows
  ctx.font = bodyFont;
  rows.forEach(({ item, names, locations }, idx) => {
    const lineCount = Math.max(names.length, locations.length, 1);
    const rowH = lineCount * 32 + 20;
    if (idx % 2 === 1) drawRect(pad, y, contentW, rowH, "#f8fafc");
    ctx.fillStyle = "#0f172a";
    let lineY = y + 32;
    for (let i = 0; i < lineCount; i++) {
      if (names[i]) ctx.fillText(names[i]!, right - 14, lineY);
      if (locations[i]) ctx.fillText(locations[i]!, 670, lineY);
      if (i === 0) {
        ctx.fillText(String(item.quantity), 460, lineY, 110);
        ctx.fillText(item.unitPrice.toFixed(2), 325, lineY, 130);
        ctx.fillText(item.total.toFixed(2), 170, lineY, 120);
      }
      lineY += 32;
    }
    y += rowH;
    drawStrokeLine(pad, y, right, y, "#e2e8f0");
  });

  // Totals box aligned left
  y += 22;
  const totals: Array<[string, number, boolean]> = [
    ["المجموع", invoice.subtotal, false],
    ["الخصم", invoice.discount, false],
    ["الضريبة", invoice.tax, false],
    ["الإجمالي المستحق", invoice.total, true],
  ];
  const boxW = 420;
  drawRect(pad, y, boxW, totals.length * 42 + 12, "#f8fafc");
  let ty = y + 34;
  for (const [label, value, highlight] of totals) {
    if (highlight) {
      drawRect(pad, ty - 28, boxW, 44, "#e2e8f0");
      ctx.font = boldFont;
      ctx.fillStyle = "#1e3a5f";
    } else {
      ctx.font = bodyFont;
      ctx.fillStyle = "#334155";
    }
    ctx.textAlign = "right";
    ctx.fillText(label, pad + boxW - 18, ty);
    ctx.textAlign = "left";
    ctx.fillText(`${value.toFixed(2)} ${currency}`, pad + 18, ty);
    ty += 42;
  }
  ctx.textAlign = "right";
  y += totals.length * 42 + 30;

  // Optional notes/terms
  if (notesLines.length) {
    const notesH = notesLines.length * 30 + 26;
    drawRect(pad, y, contentW, notesH, "#f8fafc");
    ctx.font = bodyFont;
    ctx.fillStyle = "#334155";
    let ny = y + 30;
    for (const line of notesLines) {
      ctx.fillText(line, right - 18, ny);
      ny += 30;
    }
    y += notesH + 18;
  }

  // Branded footer & promotional slogan
  drawStrokeLine(pad, y, right, y, "#cbd5e1");
  y += 20;
  ctx.textAlign = "center";
  if (invoice.marketingSlogan?.trim()) {
    drawRect(pad, y, contentW, 48, "#f1f5f9");
    ctx.font = boldFont;
    ctx.fillStyle = "#1e3a5f";
    ctx.fillText(invoice.marketingSlogan.trim(), width / 2, y + 32, contentW - 32);
    y += 62;
  }
  ctx.font = fonts.footer;
  ctx.fillStyle = "#64748b";
  const footerContact = [invoice.address, invoice.phone].filter(Boolean).join("  •  ");
  if (footerContact) {
    ctx.fillText(footerContact, width / 2, y + 18, contentW);
    y += 28;
  }
  ctx.fillText("شكراً لتعاملكم معنا — نسعد بخدمتكم دائماً", width / 2, y + 20, contentW);

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("تعذر إنشاء صورة الفاتورة"))),
      "image/png",
    ),
  );
}

export async function shareInvoiceImage(
  invoice: InvoicePdfData,
): Promise<"shared" | "downloaded" | "cancelled"> {
  const blob = await createInvoiceImage(invoice);
  const filename = `invoice-${invoice.number.replace(/[^a-zA-Z0-9_-]/g, "_") || "sale"}.png`;
  return shareInvoiceFile(blob, filename, invoice.number);
}

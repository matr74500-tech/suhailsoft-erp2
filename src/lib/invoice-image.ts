import { invoiceItemDescription, shareInvoiceFile, type InvoicePdfData } from "@/lib/invoice-pdf";

/** Render the same confirmed invoice data as the PDF without inserting invoice text into HTML. */
export async function createInvoiceImage(invoice: InvoicePdfData): Promise<Blob> {
  await document.fonts?.ready;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("تعذر تجهيز صورة الفاتورة على هذا الجهاز");
  const width = 1000;
  const font = "24px sans-serif";
  ctx.font = font;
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
  const header = [
    invoice.businessName || "فاتورة مبيعات",
    invoice.address,
    invoice.phone,
    `رقم الفاتورة: ${invoice.number}`,
    `التاريخ: ${invoice.date}`,
    `العميل: ${invoice.customer}`,
    invoice.documentStatus,
  ]
    .filter((line): line is string => Boolean(line))
    .flatMap((line) => wrap(line, 920));
  const rows = invoice.items.map((item) => ({
    item,
    names: wrap(invoiceItemDescription(item), invoice.showLocation ? 265 : 470),
    locations: invoice.showLocation ? wrap(item.location || "—", 185) : [],
  }));
  const height =
    90 +
    header.length * 36 +
    70 +
    rows.reduce(
      (sum, row) => sum + Math.max(row.names.length, row.locations.length, 1) * 34 + 16,
      0,
    ) +
    220;
  if (height > 12000) throw new Error("الفاتورة طويلة جداً للصورة؛ استخدم مشاركة PDF");
  canvas.width = width;
  canvas.height = height;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#111111";
  ctx.textAlign = "right";
  ctx.direction = "rtl";
  ctx.font = font;
  let y = 45;
  for (const line of header) {
    ctx.fillText(line, 960, y);
    y += 36;
  }
  const rule = () => {
    ctx.strokeStyle = "#777777";
    ctx.beginPath();
    ctx.moveTo(40, y);
    ctx.lineTo(960, y);
    ctx.stroke();
    y += 35;
  };
  y += 10;
  rule();
  ctx.fillText("الصنف", 960, y);
  if (invoice.showLocation) ctx.fillText("المستودع / الرف", 675, y);
  ctx.fillText("الكمية", 465, y);
  ctx.fillText("السعر", 330, y);
  ctx.fillText("الإجمالي", 170, y);
  y += 20;
  rule();
  for (const { item, names, locations } of rows) {
    for (let i = 0; i < Math.max(names.length, locations.length); i++) {
      if (names[i]) ctx.fillText(names[i]!, 960, y);
      if (locations[i]) ctx.fillText(locations[i]!, 675, y);
      if (i === 0) {
        ctx.fillText(String(item.quantity), 465, y, 110);
        ctx.fillText(item.unitPrice.toFixed(2), 330, y, 130);
        ctx.fillText(item.total.toFixed(2), 170, y, 130);
      }
      y += 34;
    }
    y += 16;
  }
  rule();
  for (const [label, value] of [
    ["المجموع", invoice.subtotal],
    ["الخصم", invoice.discount],
    ["الضريبة", invoice.tax],
    ["الإجمالي المستحق", invoice.total],
  ] as const) {
    ctx.fillText(label, 960, y);
    ctx.fillText(`${value.toFixed(2)} ر.ي`, 430, y, 330);
    y += 36;
  }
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

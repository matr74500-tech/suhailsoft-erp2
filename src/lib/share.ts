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
): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 15;
  let y = 15;

  // Add Arabic font support - use built-in helvetica for now
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text(shopName, pageWidth / 2, y, { align: "center" });
  y += 8;

  doc.setFontSize(14);
  doc.setFont("helvetica", "normal");
  doc.text(title, pageWidth / 2, y, { align: "center" });
  y += 6;

  doc.setFontSize(10);
  doc.text(`${accountName} - ${phone}`, pageWidth / 2, y, { align: "center" });
  y += 5;

  doc.setFontSize(8);
  const now = new Date().toLocaleString("ar-YE");
  doc.text(`تاريخ الطباعة: ${now}`, pageWidth / 2, y, { align: "center" });
  y += 8;

  // Table header
  const colWidths = [25, 30, 60, 22, 22, 26];
  const headers = ["التاريخ", "المرجع", "البيان", "مدين", "دائن", "الرصيد"];
  const startX = margin;

  doc.setFillColor(240, 240, 240);
  doc.rect(startX, y, pageWidth - 2 * margin, 7, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);

  let x = startX;
  headers.forEach((h, i) => {
    const width = colWidths[i] ?? 0;
    doc.text(h, x + width / 2, y + 5, { align: "center" });
    x += width;
  });
  y += 7;

  // Table rows
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row) continue;
    if (y > 270) {
      doc.addPage();
      y = 15;
      // Re-draw header
      doc.setFillColor(240, 240, 240);
      doc.rect(startX, y, pageWidth - 2 * margin, 7, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      x = startX;
      headers.forEach((h, j) => {
        const width = colWidths[j] ?? 0;
        doc.text(h, x + width / 2, y + 5, { align: "center" });
        x += width;
      });
      y += 7;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
    }

    if (i % 2 === 0) {
      doc.setFillColor(248, 248, 248);
      doc.rect(startX, y, pageWidth - 2 * margin, 7, "F");
    }

    const cells = [
      row.date,
      row.ref,
      row.description.slice(0, 35),
      row.debit ? formatNumber(row.debit) : "-",
      row.credit ? formatNumber(row.credit) : "-",
      formatNumber(row.balance),
    ];

    x = startX;
    cells.forEach((cell, j) => {
      const width = colWidths[j] ?? 0;
      const align = j >= 3 ? "right" : j === 0 ? "center" : "left";
      const cellX = align === "center" ? x + width / 2 : align === "right" ? x + width - 2 : x + 2;
      doc.text(cell, cellX, y + 5, { align });
      x += width;
    });
    y += 7;
  }

  // Totals row
  if (y > 250) {
    doc.addPage();
    y = 15;
  }
  doc.setFillColor(230, 230, 230);
  doc.rect(startX, y, pageWidth - 2 * margin, 8, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  x = startX;
  const totalCells = [
    "",
    "",
    "الإجماليات",
    formatNumber(totals.debit),
    formatNumber(totals.credit),
    formatNumber(totals.final),
  ];
  totalCells.forEach((cell, j) => {
    const width = colWidths[j] ?? 0;
    const align = j >= 3 ? "right" : j === 0 ? "center" : "left";
    const cellX = align === "center" ? x + width / 2 : align === "right" ? x + width - 2 : x + 2;
    doc.text(cell, cellX, y + 6, { align });
    x += width;
  });

  const pdfBlob = doc.output("blob");
  return pdfBlob;
}

export async function generateStatementImage(
  element: HTMLElement,
  filename: string,
): Promise<Blob> {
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

import { formatNumber as formatAppNumber } from "./money";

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

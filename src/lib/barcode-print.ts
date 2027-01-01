import JsBarcode from "jsbarcode";
import { escapeDocumentHtml } from "./document-branding";

export const MIN_LABEL_COUNT = 1;
export const MAX_LABEL_COUNT = 500;

export function clampLabelCount(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return MIN_LABEL_COUNT;
  return Math.min(MAX_LABEL_COUNT, Math.max(MIN_LABEL_COUNT, Math.round(num)));
}

export function isEan13CheckDigitValid(code: string): boolean {
  if (!/^\d{13}$/.test(code)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(code[i]) * (i % 2 === 1 ? 3 : 1);
  }
  const check = (10 - (sum % 10)) % 10;
  return Number(code[12]) === check;
}

export function resolvePrintableProductCode(product: {
  custom_barcode?: string | null | undefined;
  barcode?: string | null | undefined;
  code?: string | null | undefined;
}): string {
  const custom = (product.custom_barcode ?? "").trim();
  if (custom) return custom;
  const factory = (product.barcode ?? "").trim();
  if (factory) return factory;
  return (product.code ?? "").trim();
}

export function renderBarcodeSvgMarkup(
  value: string,
  options?: { height?: number; width?: number; fontSize?: number; showText?: boolean },
): string {
  const clean = value.trim();
  if (!clean || typeof document === "undefined") return "";
  try {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    JsBarcode(svg, clean, {
      format: isEan13CheckDigitValid(clean) ? "EAN13" : "CODE128",
      height: options?.height ?? 32,
      width: options?.width ?? 1.4,
      fontSize: options?.fontSize ?? 10,
      displayValue: options?.showText ?? true,
      margin: 2,
      background: "#ffffff",
      lineColor: "#000000",
    });
    return svg.outerHTML;
  } catch {
    return "";
  }
}

export type BarcodePrintLayout = "thermal" | "a4-40" | "a4-65";

export type BarcodeLayoutMeta = {
  id: BarcodePrintLayout;
  label: string;
  perSheet: number;
  cols: number;
  rows: number;
};

export const BARCODE_PRINT_LAYOUTS: readonly BarcodeLayoutMeta[] = [
  { id: "a4-40", label: "A4 · 40 ملصق", perSheet: 40, cols: 4, rows: 10 },
  { id: "a4-65", label: "A4 · 65 ملصق", perSheet: 65, cols: 5, rows: 13 },
  { id: "thermal", label: "حراري 50×30", perSheet: 1, cols: 1, rows: 1 },
] as const;

export function getBarcodeSheetCount(
  count: number,
  layout: BarcodePrintLayout = "thermal",
): number {
  const safeCount = clampLabelCount(count);
  const meta = BARCODE_PRINT_LAYOUTS.find((l) => l.id === layout) ??
    BARCODE_PRINT_LAYOUTS[2] ?? { perSheet: 1 };
  return Math.ceil(safeCount / meta.perSheet);
}

export type DirectBarcodeLabelsParams = {
  name: string;
  code: string;
  price?: number | string | null | undefined;
  shopName?: string | null | undefined;
  phone?: string | null | undefined;
  count: number;
  svgMarkup?: string | undefined;
  widthMm?: number | undefined;
  heightMm?: number | undefined;
  priceLabel?: string | undefined;
  layout?: BarcodePrintLayout | undefined;
};

export function buildDirectBarcodeLabelsHtml(params: DirectBarcodeLabelsParams): string {
  const count = clampLabelCount(params.count);
  const layout: BarcodePrintLayout = params.layout ?? "thermal";
  const widthMm = params.widthMm && params.widthMm > 10 ? params.widthMm : 50;
  const heightMm = params.heightMm && params.heightMm > 10 ? params.heightMm : 30;
  const safeName = escapeDocumentHtml(params.name.trim() || "صنف");
  const safeCode = escapeDocumentHtml(params.code.trim());
  const safeShop = params.shopName?.trim() ? escapeDocumentHtml(params.shopName.trim()) : "";
  const safePhone = params.phone?.trim() ? escapeDocumentHtml(params.phone.trim()) : "";
  const numericPrice =
    params.price !== null && params.price !== undefined && params.price !== ""
      ? Number(params.price)
      : NaN;
  const hasPrice = Number.isFinite(numericPrice) && numericPrice > 0;
  const priceText = hasPrice ? escapeDocumentHtml(numericPrice.toLocaleString("en-US")) : "";
  const svgHtml =
    params.svgMarkup && params.svgMarkup.trim()
      ? params.svgMarkup
      : `<div class="code-fallback" dir="ltr">${safeCode}</div>`;

  const cardHtml = `
    <div class="label-card">
      ${safeShop ? `<div class="shop">${safeShop}</div>` : ""}
      ${safePhone ? `<div class="phone" dir="ltr">${safePhone}</div>` : ""}
      <div class="name">${safeName}</div>
      <div class="barcode">${svgHtml}</div>
      ${hasPrice ? `<div class="price">${priceText}${params.priceLabel ? ` ${escapeDocumentHtml(params.priceLabel)}` : ""}</div>` : ""}
    </div>`;

  if (layout === "a4-40" || layout === "a4-65") {
    const isDense = layout === "a4-65";
    const cols = isDense ? 5 : 4;
    const rows = isDense ? 13 : 10;
    const perSheet = cols * rows;
    const pageMarginMm = isDense ? 5 : 6;
    const sheetWidthMm = 210 - pageMarginMm * 2;
    const sheetHeightMm = 297 - pageMarginMm * 2;
    const gapMm = isDense ? 1 : 1.5;

    const sheets: string[] = [];
    for (let start = 0; start < count; start += perSheet) {
      const sliceCount = Math.min(perSheet, count - start);
      const cards = Array.from({ length: sliceCount }, () => cardHtml).join("\n");
      sheets.push(`<div class="label-sheet">${cards}</div>`);
    }

    return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>طباعة باركود A4 - ${safeName}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: ${pageMarginMm}mm;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    body {
      font-family: system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif;
      background: #ffffff;
      color: #000000;
    }
    .label-sheet {
      width: ${sheetWidthMm}mm;
      height: ${sheetHeightMm}mm;
      display: grid;
      grid-template-columns: repeat(${cols}, minmax(0, 1fr));
      grid-template-rows: repeat(${rows}, minmax(0, 1fr));
      gap: ${gapMm}mm;
      page-break-after: always;
      break-after: page;
    }
    .label-sheet:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .label-card {
      width: 100%;
      height: 100%;
      padding: ${isDense ? "0.7mm 1mm" : "1mm 1.5mm"};
      border: 0.2mm dashed #bbbbbb;
      border-radius: 0.8mm;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      text-align: center;
      overflow: hidden;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .shop {
      font-size: ${isDense ? "5.2pt" : "6pt"};
      font-weight: 700;
      max-width: 100%;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      border-bottom: 0.15mm solid #bbb;
      width: 100%;
      line-height: 1.1;
    }
    .phone {
      font-size: ${isDense ? "4.8pt" : "5.5pt"};
      font-weight: 600;
      max-width: 100%;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      line-height: 1.05;
      color: #222222;
    }
    .name {
      font-size: ${isDense ? "6.2pt" : "7.2pt"};
      font-weight: 700;
      max-width: 100%;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      line-height: 1.15;
    }
    .barcode {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      flex: 1;
      min-height: 0;
      overflow: hidden;
    }
    .barcode svg {
      max-width: 100%;
      max-height: 100%;
      width: auto;
      height: auto;
    }
    .code-fallback {
      font-family: monospace;
      font-size: ${isDense ? "6.5pt" : "7.5pt"};
      font-weight: 700;
      letter-spacing: 0.3px;
    }
    .price {
      font-size: ${isDense ? "6.8pt" : "8pt"};
      font-weight: 800;
      border-top: 0.15mm solid #bbb;
      width: 100%;
      padding-top: 0.2mm;
      line-height: 1.05;
    }
  </style>
</head>
<body>
${sheets.join("\n")}
</body>
</html>`;
  }

  const labelsMarkup = Array.from({ length: count }, () => cardHtml).join("\n");

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>طباعة باركود - ${safeName}</title>
  <style>
    @page {
      size: ${widthMm}mm ${heightMm}mm;
      margin: 0;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    body {
      font-family: system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif;
      background: #ffffff;
      color: #000000;
    }
    .label-card {
      width: ${widthMm}mm;
      height: ${heightMm}mm;
      padding: 1.5mm 2mm;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      text-align: center;
      overflow: hidden;
      page-break-inside: avoid;
      break-inside: avoid;
      page-break-after: always;
      break-after: page;
    }
    .label-card:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .shop {
      font-size: 7.5pt;
      font-weight: 700;
      max-width: 100%;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      border-bottom: 0.2mm solid #999;
      width: 100%;
      padding-bottom: 0.4mm;
    }
    .phone {
      font-size: 6.5pt;
      font-weight: 600;
      max-width: 100%;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      line-height: 1.1;
      color: #222222;
    }
    .name {
      font-size: 8.5pt;
      font-weight: 700;
      max-width: 100%;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      line-height: 1.2;
    }
    .barcode {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      flex: 1;
      min-height: 0;
    }
    .barcode svg {
      max-width: 100%;
      max-height: 100%;
      height: auto;
    }
    .code-fallback {
      font-family: monospace;
      font-size: 9pt;
      font-weight: 700;
      letter-spacing: 0.5px;
    }
    .price {
      font-size: 9.5pt;
      font-weight: 800;
      border-top: 0.2mm solid #999;
      width: 100%;
      padding-top: 0.4mm;
      line-height: 1.1;
    }
  </style>
</head>
<body>
${labelsMarkup}
</body>
</html>`;
}

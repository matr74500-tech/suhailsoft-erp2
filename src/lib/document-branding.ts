import type { Tables } from "@/integrations/supabase/types";
import { buildPrintFontHeadHtml, resolveDocumentFontStacks } from "@/lib/typography";

export type AppSettingsLike =
  | Partial<
      Pick<
        Tables<"app_settings">,
        | "shop_name"
        | "business_name"
        | "business_activity"
        | "address"
        | "contact_numbers"
        | "phone"
        | "logo_url"
        | "marketing_slogans"
        | "active_marketing_slogan_index"
      >
    >
  | null
  | undefined;

export type DocumentBranding = {
  businessName: string;
  businessActivity: string | null;
  address: string | null;
  phone: string | null;
  logoUrl: string | null;
  marketingSlogan: string | null;
};

export function escapeDocumentHtml(value: string | number | null | undefined): string {
  const str = value == null ? "" : String(value);
  return str.replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!,
  );
}

export function safeLogoUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) return trimmed;
  try {
    const base =
      typeof window !== "undefined" && window.location?.href
        ? window.location.href
        : "https://localhost";
    const parsed = new URL(trimmed, base);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") return parsed.href;
    return null;
  } catch {
    return null;
  }
}

export function resolveActiveSlogan(settings: AppSettingsLike): string | null {
  if (!settings || !Array.isArray(settings.marketing_slogans)) return null;
  const slogans = settings.marketing_slogans
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
  if (!slogans.length) return null;
  const rawIdx = Number(settings.active_marketing_slogan_index ?? 0);
  const idx = Number.isFinite(rawIdx)
    ? Math.min(Math.max(0, Math.floor(rawIdx)), slogans.length - 1)
    : 0;
  return slogans[idx] ?? slogans[0] ?? null;
}

export function extractDocumentBranding(
  settings: AppSettingsLike,
  fallbackName = "متجري",
): DocumentBranding {
  const businessName =
    settings?.business_name?.trim() || settings?.shop_name?.trim() || fallbackName;
  const businessActivity = settings?.business_activity?.trim() || null;
  const address = settings?.address?.trim() || null;
  const phone = settings?.contact_numbers?.trim() || settings?.phone?.trim() || null;
  const logoUrl = safeLogoUrl(settings?.logo_url);
  const marketingSlogan = resolveActiveSlogan(settings);
  return { businessName, businessActivity, address, phone, logoUrl, marketingSlogan };
}

export function buildDocumentShareText(
  title: string,
  bodyLines: Array<string | null | undefined | false>,
  branding: DocumentBranding,
): string {
  const headerLines = [
    `*${branding.businessName}*`,
    branding.businessActivity ? branding.businessActivity : "",
    "━━━━━━━━━━━━━━",
    title,
  ].filter(Boolean);

  const cleanBody = bodyLines
    .filter((line): line is string => typeof line === "string" && line.trim().length > 0)
    .map((line) => line.trim());

  const footerLines = [
    "━━━━━━━━━━━━━━",
    branding.marketingSlogan ? `✨ ${branding.marketingSlogan}` : "",
    branding.address ? `📍 ${branding.address}` : "",
    branding.phone ? `📞 ${branding.phone}` : "",
  ].filter(Boolean);

  return [...headerLines, ...cleanBody, ...footerLines].join("\n");
}

export type DocumentAccent = "navy" | "violet" | "blue" | "emerald" | "crimson" | "teal";

const ACCENT_PALETTES: Record<
  DocumentAccent,
  { main: string; soft: string; border: string; text: string }
> = {
  navy: { main: "#1e3a5f", soft: "#f1f5f9", border: "#cbd5e1", text: "#0f172a" },
  violet: { main: "#6d28d9", soft: "#f5f3ff", border: "#ddd6fe", text: "#4c1d95" },
  blue: { main: "#1d4ed8", soft: "#eff6ff", border: "#bfdbfe", text: "#1e3a8a" },
  emerald: { main: "#047857", soft: "#ecfdf5", border: "#a7f3d0", text: "#064e3b" },
  crimson: { main: "#b91c1c", soft: "#fef2f2", border: "#fecaca", text: "#7f1d1d" },
  teal: { main: "#0f766e", soft: "#f0fdfa", border: "#99f6e4", text: "#134e4a" },
};

export type BradedA4DocumentOptions = {
  title: string;
  number: string;
  statusLabel?: string | null;
  printedAt?: string;
  accent?: DocumentAccent;
  branding: DocumentBranding;
  metaItems: Array<{ label: string; value: string }>;
  columns: Array<{ label: string; align?: "right" | "center" | "left" }>;
  rows: Array<Array<string | number>>;
  totals?: Array<{ label: string; value: string; highlight?: boolean }>;
  terms?: string | null;
  notes?: string | null;
  extraSectionHtml?: string;
  footerNote?: string;
  signatures?: string[];
  fontFamily?: string | null;
  autoPrint?: boolean;
};

/** Generates a complete, escaped, executive RTL A4 printable HTML document with full store branding. */
export function renderBrandedA4DocumentHtml(options: BradedA4DocumentOptions): string {
  const palette = ACCENT_PALETTES[options.accent ?? "navy"];
  const fonts = resolveDocumentFontStacks(options.fontFamily);
  const { branding } = options;
  const printedAt = options.printedAt ?? new Date().toLocaleString("ar-YE");
  const logoHtml = branding.logoUrl
    ? `<div class="logo-box"><img src="${escapeDocumentHtml(branding.logoUrl)}" alt="${escapeDocumentHtml(branding.businessName)}" referrerpolicy="no-referrer" /></div>`
    : "";

  const metaHtml = options.metaItems
    .filter((item) => item.label)
    .map(
      (item) => `
      <div class="meta-item">
        <span class="meta-label">${escapeDocumentHtml(item.label)}</span>
        <span class="meta-value">${escapeDocumentHtml(item.value || "—")}</span>
      </div>`,
    )
    .join("");

  const headerCells = options.columns
    .map(
      (col) =>
        `<th style="text-align:${col.align ?? "right"}">${escapeDocumentHtml(col.label)}</th>`,
    )
    .join("");

  const bodyRows = options.rows
    .map(
      (cells) =>
        `<tr>${cells
          .map((cell, idx) => {
            const align = options.columns[idx]?.align ?? "right";
            const cellStr = String(cell ?? "");
            // Support single-line or safe pre-broken newline content via escaping then <br>
            const safeContent = escapeDocumentHtml(cellStr).replace(/\n/g, "<br>");
            return `<td style="text-align:${align}">${safeContent}</td>`;
          })
          .join("")}</tr>`,
    )
    .join("");

  const totalsHtml =
    options.totals && options.totals.length > 0
      ? `<div class="totals-wrap"><table class="totals">${options.totals
          .map(
            (row) =>
              `<tr class="${row.highlight ? "total-row" : ""}"><td>${escapeDocumentHtml(row.label)}</td><td class="num">${escapeDocumentHtml(row.value)}</td></tr>`,
          )
          .join("")}</table></div>`
      : "";

  const termsHtml = options.terms?.trim()
    ? `<div class="note-box"><strong>الشروط والأحكام:</strong> ${escapeDocumentHtml(options.terms.trim()).replace(/\n/g, "<br>")}</div>`
    : "";

  const notesHtml = options.notes?.trim()
    ? `<div class="note-box"><strong>ملاحظات:</strong> ${escapeDocumentHtml(options.notes.trim()).replace(/\n/g, "<br>")}</div>`
    : "";

  const signaturesHtml =
    options.signatures && options.signatures.length > 0
      ? `<div class="signatures">${options.signatures
          .map(
            (sig) =>
              `<div class="sig-item"><div class="sig-line"></div><div>${escapeDocumentHtml(sig)}</div></div>`,
          )
          .join("")}</div>`
      : "";

  const promoHtml = branding.marketingSlogan
    ? `<div class="promo-banner">✨ ${escapeDocumentHtml(branding.marketingSlogan)} ✨</div>`
    : "";

  const contactParts = [
    branding.address ? `📍 ${escapeDocumentHtml(branding.address)}` : "",
    branding.phone ? `📞 ${escapeDocumentHtml(branding.phone)}` : "",
  ].filter(Boolean);

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<title>${escapeDocumentHtml(options.title)} #${escapeDocumentHtml(options.number)}</title>
${buildPrintFontHeadHtml()}
<style>
  *{box-sizing:border-box}
  @page{size:A4;margin:10mm}
  body{
    font-family:${fonts.sans};
    font-size:12px;
    font-variant-numeric:tabular-nums;
    color:#0f172a;
    margin:0;
    padding:16px;
    background:#ffffff;
    line-height:1.55;
    -webkit-print-color-adjust:exact;
    print-color-adjust:exact;
  }
  .doc{max-width:790px;margin:0 auto;border:1px solid ${palette.border};border-radius:10px;overflow:hidden;background:#fff}
  .accent-bar{height:6px;background:${palette.main}}
  .content{padding:18px 22px}
  .brand-header{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding-bottom:14px;border-bottom:2px solid ${palette.soft}}
  .brand-info{flex:1;min-width:0}
  .brand-name{font-family:${fonts.display};font-size:21px;font-weight:800;color:${palette.text};margin:0 0 4px;line-height:1.3}
  .brand-activity{display:inline-block;background:${palette.soft};color:${palette.text};border:1px solid ${palette.border};padding:2px 10px;border-radius:999px;font-size:11px;font-weight:600;margin-bottom:6px}
  .brand-meta{font-size:11px;color:#475569;display:flex;flex-wrap:wrap;gap:4px 14px}
  .logo-box{width:84px;height:84px;flex-shrink:0;border:1px solid ${palette.border};border-radius:10px;padding:4px;display:flex;align-items:center;justify-content:center;background:#fff}
  .logo-box img{max-width:100%;max-height:100%;object-fit:contain}
  .doc-banner{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin:14px 0 12px;padding:10px 14px;background:${palette.soft};border-inline-start:4px solid ${palette.main};border-radius:8px}
  .doc-title{font-family:${fonts.display};font-size:18px;font-weight:800;color:${palette.main};margin:0;line-height:1.3}
  .doc-ref{display:flex;align-items:center;gap:8px;font-size:12px;color:#334155;font-weight:700;font-variant-numeric:tabular-nums}
  .doc-num{font-family:${fonts.mono};direction:ltr;unicode-bidi:isolate}
  .status-badge{background:${palette.main};color:#fff;padding:2px 10px;border-radius:999px;font-size:11px;font-weight:600}
  .meta-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-bottom:14px;padding:10px 12px;border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc}
  .meta-item{display:flex;flex-direction:column;gap:1px}
  .meta-label{font-size:10px;color:#64748b;font-weight:600}
  .meta-value{font-size:11.5px;color:#0f172a;font-weight:700}
  table.items{width:100%;border-collapse:collapse;margin-bottom:14px;font-size:11px}
  table.items thead th{background:${palette.main};color:#fff;padding:8px 7px;font-weight:700;border:1px solid ${palette.main};white-space:nowrap}
  table.items tbody td{padding:7px;border:1px solid #e2e8f0;vertical-align:top}
  table.items tbody tr:nth-child(even){background:#f8fafc}
  .totals-wrap{display:flex;justify-content:flex-end;margin-bottom:12px}
  table.totals{width:290px;border-collapse:collapse;border:1px solid ${palette.border};border-radius:8px;overflow:hidden;font-size:12px}
  table.totals td{padding:6px 10px;border-bottom:1px solid #e2e8f0}
  table.totals tr:last-child td{border-bottom:none}
  table.totals .num{text-align:left;font-family:${fonts.mono};font-weight:700;font-variant-numeric:tabular-nums;direction:ltr}
  table.totals .total-row{background:${palette.soft};color:${palette.main};font-size:14px;font-weight:800}
  table.totals .total-row td{border-top:2px solid ${palette.main}}
  .note-box{margin-top:8px;padding:8px 12px;border:1px dashed ${palette.border};border-radius:8px;background:#f8fafc;font-size:11px;color:#334155}
  .signatures{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:20px;margin:22px 0 6px;text-align:center;font-size:11px;color:#334155;font-weight:600}
  .sig-line{border-bottom:1px dashed #64748b;height:28px;margin-bottom:6px}
  .footer{margin-top:16px;padding:12px 22px;border-top:1px solid ${palette.border};background:#f8fafc;text-align:center}
  .promo-banner{display:inline-block;margin-bottom:6px;padding:5px 16px;border-radius:999px;background:${palette.soft};border:1px solid ${palette.border};color:${palette.main};font-weight:700;font-size:12px}
  .footer-contact{font-size:10.5px;color:#475569;margin-top:2px}
  .footer-thanks{font-size:10.5px;color:#64748b;margin-top:4px;font-weight:600}
  @media print{
    body{padding:0}
    .doc{border:none;border-radius:0;max-width:none}
    .no-print{display:none}
  }
</style>
</head>
<body${options.autoPrint === false ? "" : ' onload="window.print()"'}>
  <div class="doc">
    <div class="accent-bar"></div>
    <div class="content">
      <div class="brand-header">
        <div class="brand-info">
          <h1 class="brand-name">${escapeDocumentHtml(branding.businessName)}</h1>
          ${branding.businessActivity ? `<div class="brand-activity">${escapeDocumentHtml(branding.businessActivity)}</div>` : ""}
          ${
            contactParts.length
              ? `<div class="brand-meta">${contactParts.map((part) => `<span>${part}</span>`).join("")}</div>`
              : ""
          }
        </div>
        ${logoHtml}
      </div>

      <div class="doc-banner">
        <h2 class="doc-title">${escapeDocumentHtml(options.title)}</h2>
        <div class="doc-ref">
          <span class="doc-num">#${escapeDocumentHtml(options.number || "—")}</span>
          ${options.statusLabel ? `<span class="status-badge">${escapeDocumentHtml(options.statusLabel)}</span>` : ""}
          <span style="font-weight:500;color:#64748b;font-size:10.5px">${escapeDocumentHtml(printedAt)}</span>
        </div>
      </div>

      ${metaHtml ? `<div class="meta-grid">${metaHtml}</div>` : ""}
      ${options.extraSectionHtml ?? ""}

      <table class="items">
        <thead><tr>${headerCells}</tr></thead>
        <tbody>${bodyRows}</tbody>
      </table>

      ${totalsHtml}
      ${termsHtml}
      ${notesHtml}
      ${signaturesHtml}
    </div>
    <div class="footer">
      ${promoHtml}
      ${contactParts.length ? `<div class="footer-contact">${contactParts.join(" &nbsp;•&nbsp; ")}</div>` : ""}
      <div class="footer-thanks">${escapeDocumentHtml(options.footerNote ?? "شكراً لتعاملكم معنا — نسعد بخدمتكم دائماً")}</div>
    </div>
  </div>
</body>
</html>`;
}

export type BrandedThermalReceiptOptions = {
  title: string;
  number: string;
  date?: string;
  customer: string;
  branding: DocumentBranding;
  items: Array<{
    name: string;
    quantity: number;
    total: number;
    location?: string | null;
    discountNote?: string | null;
    note?: string | null;
  }>;
  totals: Array<{ label: string; value: string; bold?: boolean }>;
  paymentLines?: Array<{ label: string; value: string }>;
  notes?: string | null;
  footerNote?: string;
  fontFamily?: string | null;
};

/** Generates a crisp, branded 80mm thermal receipt HTML document with logo, activity, contact, location, and promotional slogan. */
export function renderBrandedThermalReceiptHtml(options: BrandedThermalReceiptOptions): string {
  const { branding } = options;
  const fonts = resolveDocumentFontStacks(options.fontFamily);
  const dateText = options.date ?? new Date().toLocaleString("ar-YE");
  const logoHtml = branding.logoUrl
    ? `<div class="logo"><img src="${escapeDocumentHtml(branding.logoUrl)}" alt="${escapeDocumentHtml(branding.businessName)}" referrerpolicy="no-referrer" /></div>`
    : "";

  const itemsHtml = options.items
    .map(
      (item) => `
      <div class="item">
        <div class="line bold-sm"><span>${escapeDocumentHtml(item.name)} × ${escapeDocumentHtml(item.quantity)}</span><span class="num">${escapeDocumentHtml(item.total.toFixed(2))}</span></div>
        ${item.location ? `<div class="sub">المستودع / الرف: ${escapeDocumentHtml(item.location)}</div>` : ""}
        ${item.discountNote ? `<div class="sub">${escapeDocumentHtml(item.discountNote)}</div>` : ""}
        ${item.note ? `<div class="sub">${escapeDocumentHtml(item.note)}</div>` : ""}
      </div>`,
    )
    .join("");

  const totalsHtml = options.totals
    .map(
      (row) =>
        `<div class="line ${row.bold ? "grand" : ""}"><span>${escapeDocumentHtml(row.label)}</span><span class="num">${escapeDocumentHtml(row.value)}</span></div>`,
    )
    .join("");

  const paymentHtml =
    options.paymentLines && options.paymentLines.length > 0
      ? `<hr>${options.paymentLines
          .map(
            (row) =>
              `<div class="line"><span>${escapeDocumentHtml(row.label)}</span><span class="num">${escapeDocumentHtml(row.value)}</span></div>`,
          )
          .join("")}`
      : "";

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
${buildPrintFontHeadHtml()}
<style>
  *{box-sizing:border-box}
  body{font-family:${fonts.sans};font-size:11px;font-variant-numeric:tabular-nums;color:#000;width:290px;margin:0 auto;padding:8px;line-height:1.45;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .c{text-align:center}.b{font-weight:800}.bold-sm{font-weight:700}
  .logo{text-align:center;margin-bottom:4px}
  .logo img{max-height:54px;max-width:140px;object-fit:contain}
  .shop{font-family:${fonts.display};font-size:15px;font-weight:800;margin:2px 0}
  .activity{font-size:10px;font-weight:600;border:1px solid #000;display:inline-block;padding:1px 8px;border-radius:999px;margin:2px 0 3px}
  .contact{font-size:10px;color:#111}
  .doc-title{font-family:${fonts.display};font-size:12px;font-weight:800;border-top:2px solid #000;border-bottom:2px solid #000;padding:3px 0;margin:6px 0 4px}
  .line{display:flex;justify-content:space-between;gap:6px;margin:2px 0}
  .num{direction:ltr;font-family:${fonts.mono};font-variant-numeric:tabular-nums;white-space:nowrap}
  .item{padding:2px 0;border-bottom:1px dotted #999}
  .item:last-child{border-bottom:none}
  .sub{font-size:9.5px;color:#333;padding-inline-start:6px}
  .grand{font-size:13px;font-weight:800;border-top:1px solid #000;border-bottom:1px solid #000;padding:3px 0;margin:4px 0}
  hr{border:none;border-top:1px dashed #000;margin:6px 0}
  .promo{margin-top:6px;padding:4px 6px;border:1px dashed #000;border-radius:4px;text-align:center;font-size:10.5px;font-weight:700}
  .notes{font-size:10px;text-align:center;margin-top:4px;padding:3px;background:#f4f4f4}
  @media print{body{width:76mm;margin:0;padding:2mm}}
</style>
</head>
<body onload="window.print();setTimeout(()=>window.close(),800)">
  ${logoHtml}
  <div class="c shop">${escapeDocumentHtml(branding.businessName)}</div>
  ${branding.businessActivity ? `<div class="c"><span class="activity">${escapeDocumentHtml(branding.businessActivity)}</span></div>` : ""}
  ${branding.address ? `<div class="c contact">📍 ${escapeDocumentHtml(branding.address)}</div>` : ""}
  ${branding.phone ? `<div class="c contact">📞 ${escapeDocumentHtml(branding.phone)}</div>` : ""}
  <div class="c doc-title">${escapeDocumentHtml(options.title)} <span dir="ltr" style="font-family:${fonts.mono}">#${escapeDocumentHtml(options.number)}</span></div>
  <div class="line"><span>التاريخ:</span><span class="num">${escapeDocumentHtml(dateText)}</span></div>
  <div class="line"><span>العميل:</span><span>${escapeDocumentHtml(options.customer)}</span></div>
  <hr>
  ${itemsHtml}
  <hr>
  ${totalsHtml}
  ${paymentHtml}
  ${options.notes?.trim() ? `<div class="notes">${escapeDocumentHtml(options.notes.trim())}</div>` : ""}
  ${branding.marketingSlogan ? `<div class="promo">✨ ${escapeDocumentHtml(branding.marketingSlogan)} ✨</div>` : ""}
  <hr>
  <div class="c contact">${escapeDocumentHtml(options.footerNote ?? "شكراً لتعاملكم معنا")}</div>
</body>
</html>`;
}

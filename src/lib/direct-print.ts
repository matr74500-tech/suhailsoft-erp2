import { useCallback, useEffect, useState } from "react";
import {
  escapeDocumentHtml,
  renderBrandedA4DocumentHtml,
  renderBrandedThermalReceiptHtml,
  type BradedA4DocumentOptions,
  type BrandedThermalReceiptOptions,
} from "@/lib/document-branding";

export const SALES_SCREEN_KEYS = [
  "quick",
  "pos",
  "invoice",
  "sales",
  "returns",
  "orders",
  "quotations",
  "delivery",
  "services",
] as const;

export type SalesScreenKey = (typeof SALES_SCREEN_KEYS)[number];

export type DirectPrintPaperFormat = "thermal_80" | "thermal_58" | "a4" | "a5";
export type DirectPrintChannel = "browser_silent" | "usb_serial" | "popup";
export type DirectPrintFontScale = "compact" | "normal" | "large";

export type ScreenPrintConfig = {
  directPrintEnabled: boolean;
  autoPrint: boolean;
  channel: DirectPrintChannel;
  paperFormat: DirectPrintPaperFormat;
  copies: number;
  showLogo: boolean;
  showBarcode: boolean;
  showCashier: boolean;
  showLocation: boolean;
  showNotes: boolean;
  fontScale: DirectPrintFontScale;
  headerNote: string;
  footerNote: string;
};

export type SalesScreenMeta = {
  key: SalesScreenKey;
  label: string;
  description: string;
  routePath: string;
  defaultPaper: DirectPrintPaperFormat;
  defaultAutoPrint: boolean;
};

export const SALES_SCREEN_CATALOG: Record<SalesScreenKey, SalesScreenMeta> = {
  quick: {
    key: "quick",
    label: "البيع السريع",
    description: "شاشة الكاشير السريع وإتمام الفواتير الفورية.",
    routePath: "/sales/quick",
    defaultPaper: "thermal_80",
    defaultAutoPrint: true,
  },
  pos: {
    key: "pos",
    label: "نقطة البيع (POS)",
    description: "نقطة البيع اللمسية وإيصالات الكاشير.",
    routePath: "/sales/pos",
    defaultPaper: "thermal_80",
    defaultAutoPrint: true,
  },
  invoice: {
    key: "invoice",
    label: "فاتورة المبيعات المفصّلة",
    description: "الفاتورة التفصيلية مع الشروط والمستودع والدفعات.",
    routePath: "/sales/invoice",
    defaultPaper: "a4",
    defaultAutoPrint: true,
  },
  sales: {
    key: "sales",
    label: "وحدة المبيعات والمسودات",
    description: "إدارة المسودات والفواتير السريعة من شاشة المبيعات الموحدة.",
    routePath: "/sales",
    defaultPaper: "thermal_80",
    defaultAutoPrint: false,
  },
  returns: {
    key: "returns",
    label: "مرتجعات المبيعات",
    description: "إشعارات مرتجع المبيعات وتسوية الأصناف المرتجعة.",
    routePath: "/sales/returns",
    defaultPaper: "a4",
    defaultAutoPrint: false,
  },
  orders: {
    key: "orders",
    label: "طلبات البيع",
    description: "أوامر وطلبات العملاء ومتابعة التنفيذ.",
    routePath: "/sales/orders",
    defaultPaper: "a4",
    defaultAutoPrint: false,
  },
  quotations: {
    key: "quotations",
    label: "عروض الأسعار",
    description: "عروض الأسعار المقدمة للعملاء.",
    routePath: "/sales/quotations",
    defaultPaper: "a4",
    defaultAutoPrint: false,
  },
  delivery: {
    key: "delivery",
    label: "أذونات التسليم",
    description: "سندات ومستندات تسليم البضاعة للعملاء.",
    routePath: "/sales/delivery",
    defaultPaper: "a4",
    defaultAutoPrint: false,
  },
  services: {
    key: "services",
    label: "الأعمال والخدمات",
    description: "إيصالات وأجور الأعمال والخدمات.",
    routePath: "/sales/services",
    defaultPaper: "thermal_80",
    defaultAutoPrint: false,
  },
};

export const DIRECT_PRINT_CHANGED_EVENT = "erp:direct-print-config-changed";
const STORAGE_PREFIX = "erp.direct-print.v1.";

export function getDefaultScreenPrintConfig(screen: SalesScreenKey): ScreenPrintConfig {
  const meta = SALES_SCREEN_CATALOG[screen];
  return {
    directPrintEnabled: false,
    autoPrint: meta.defaultAutoPrint,
    channel: "browser_silent",
    paperFormat: meta.defaultPaper,
    copies: 1,
    showLogo: true,
    showBarcode: true,
    showCashier: true,
    showLocation: true,
    showNotes: true,
    fontScale: "normal",
    headerNote: "",
    footerNote: "",
  };
}

function clampCopies(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 1;
  return Math.min(5, Math.max(1, Math.round(num)));
}

function normalizePaperFormat(
  raw: unknown,
  fallback: DirectPrintPaperFormat,
): DirectPrintPaperFormat {
  if (raw === "thermal_80" || raw === "thermal_58" || raw === "a4" || raw === "a5") return raw;
  return fallback;
}

function normalizeChannel(raw: unknown): DirectPrintChannel {
  if (raw === "browser_silent" || raw === "usb_serial" || raw === "popup") return raw;
  return "browser_silent";
}

function normalizeFontScale(raw: unknown): DirectPrintFontScale {
  if (raw === "compact" || raw === "normal" || raw === "large") return raw;
  return "normal";
}

export function normalizeScreenPrintConfig(
  screen: SalesScreenKey,
  raw: Partial<ScreenPrintConfig> | null | undefined,
): ScreenPrintConfig {
  const def = getDefaultScreenPrintConfig(screen);
  if (!raw || typeof raw !== "object") return def;
  return {
    directPrintEnabled:
      typeof raw.directPrintEnabled === "boolean" ? raw.directPrintEnabled : def.directPrintEnabled,
    autoPrint: typeof raw.autoPrint === "boolean" ? raw.autoPrint : def.autoPrint,
    channel: normalizeChannel(raw.channel),
    paperFormat: normalizePaperFormat(raw.paperFormat, def.paperFormat),
    copies: clampCopies(raw.copies),
    showLogo: typeof raw.showLogo === "boolean" ? raw.showLogo : def.showLogo,
    showBarcode: typeof raw.showBarcode === "boolean" ? raw.showBarcode : def.showBarcode,
    showCashier: typeof raw.showCashier === "boolean" ? raw.showCashier : def.showCashier,
    showLocation: typeof raw.showLocation === "boolean" ? raw.showLocation : def.showLocation,
    showNotes: typeof raw.showNotes === "boolean" ? raw.showNotes : def.showNotes,
    fontScale: normalizeFontScale(raw.fontScale),
    headerNote: typeof raw.headerNote === "string" ? raw.headerNote.slice(0, 140) : def.headerNote,
    footerNote: typeof raw.footerNote === "string" ? raw.footerNote.slice(0, 160) : def.footerNote,
  };
}

function storageKey(userId: string | null | undefined): string {
  return `${STORAGE_PREFIX}${userId?.trim() || "default"}`;
}

export function loadAllScreenPrintConfigs(
  userId?: string | null,
): Record<SalesScreenKey, ScreenPrintConfig> {
  const result = {} as Record<SalesScreenKey, ScreenPrintConfig>;
  let parsed: Record<string, Partial<ScreenPrintConfig>> = {};
  if (typeof localStorage !== "undefined") {
    try {
      const raw = localStorage.getItem(storageKey(userId));
      if (raw) {
        const obj = JSON.parse(raw) as unknown;
        if (obj && typeof obj === "object" && !Array.isArray(obj)) {
          parsed = obj as Record<string, Partial<ScreenPrintConfig>>;
        }
      }
    } catch {
      parsed = {};
    }
  }
  for (const key of SALES_SCREEN_KEYS) {
    result[key] = normalizeScreenPrintConfig(key, parsed[key]);
  }
  return result;
}

export function getScreenPrintConfig(
  screen: SalesScreenKey,
  userId?: string | null,
): ScreenPrintConfig {
  return loadAllScreenPrintConfigs(userId)[screen];
}

export function saveScreenPrintConfig(
  userId: string | null | undefined,
  screen: SalesScreenKey,
  patch: Partial<ScreenPrintConfig>,
): ScreenPrintConfig {
  const all = loadAllScreenPrintConfigs(userId);
  const next = normalizeScreenPrintConfig(screen, { ...all[screen], ...patch });
  all[screen] = next;
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(storageKey(userId), JSON.stringify(all));
    } catch {
      // Ignore storage quota errors cleanly.
    }
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(DIRECT_PRINT_CHANGED_EVENT, { detail: { screen, userId } }),
    );
  }
  return next;
}

export function resetScreenPrintConfig(
  userId: string | null | undefined,
  screen: SalesScreenKey,
): ScreenPrintConfig {
  return saveScreenPrintConfig(userId, screen, getDefaultScreenPrintConfig(screen));
}

export function labelForDirectPaper(paper: DirectPrintPaperFormat): string {
  switch (paper) {
    case "thermal_58":
      return "حراري 58 مم";
    case "thermal_80":
      return "حراري 80 مم";
    case "a5":
      return "A5";
    default:
      return "A4";
  }
}

export function labelForDirectChannel(channel: DirectPrintChannel): string {
  switch (channel) {
    case "browser_silent":
      return "طباعة مباشرة صامتة";
    case "usb_serial":
      return "طابعة حرارية USB / Serial";
    default:
      return "نافذة الطباعة القياسية";
  }
}

export function buildCompactCodeSvg(code: string): string {
  const clean = code.trim() || "000000";
  // Deterministic crisp bars representing the document reference for quick visual/receipt scan.
  const bars: string[] = [];
  let x = 4;
  for (let i = 0; i < clean.length; i++) {
    const charCode = clean.charCodeAt(i);
    for (let bit = 0; bit < 5; bit++) {
      const wide = ((charCode >> bit) & 1) === 1;
      const w = wide ? 3 : 1.5;
      if (bit % 2 === 0) {
        bars.push(`<rect x="${x}" y="2" width="${w}" height="28" fill="#000" />`);
      }
      x += w + 1.5;
    }
  }
  const width = Math.max(120, Math.ceil(x + 4));
  return `<div style="text-align:center;margin:6px 0 2px"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 34" width="${Math.min(200, width)}" height="30" role="img" aria-label="باركود المستند">${bars.join("")}</svg><div style="font-size:9.5px;font-family:monospace;direction:ltr">${escapeDocumentHtml(clean)}</div></div>`;
}

export function buildStyledThermalReceiptHtml(
  options: BrandedThermalReceiptOptions,
  config: ScreenPrintConfig,
  cashierName?: string | null,
): string {
  const filteredBranding = {
    ...options.branding,
    logoUrl: config.showLogo ? options.branding.logoUrl : null,
  };
  const filteredItems = options.items.map((item) => ({
    ...item,
    location: config.showLocation ? (item.location ?? null) : null,
  }));
  const resolvedFooter = config.footerNote.trim() || options.footerNote;
  const baseHtml = renderBrandedThermalReceiptHtml({
    ...options,
    branding: filteredBranding,
    items: filteredItems,
    notes: config.showNotes ? (options.notes ?? null) : null,
    ...(resolvedFooter ? { footerNote: resolvedFooter } : {}),
  });

  const widthMm = config.paperFormat === "thermal_58" ? "54mm" : "76mm";
  const bodyPx = config.paperFormat === "thermal_58" ? "204px" : "290px";
  const baseFontSize =
    config.fontScale === "compact" ? "10px" : config.fontScale === "large" ? "13px" : "11px";

  const extraHeadCss = `<style>
    body{width:${bodyPx} !important;font-size:${baseFontSize} !important;}
    @page{size:${config.paperFormat === "thermal_58" ? "58mm" : "80mm"} auto;margin:2mm;}
    @media print{body{width:${widthMm} !important;margin:0;padding:1.5mm;}}
    .dp-copy-break{page-break-after:always;break-after:page;}
  </style>`;

  const headerExtra = [
    config.headerNote.trim()
      ? `<div style="text-align:center;font-size:10px;font-weight:700;border-bottom:1px dashed #666;padding-bottom:4px;margin-bottom:4px">${escapeDocumentHtml(config.headerNote.trim())}</div>`
      : "",
    config.showCashier && cashierName?.trim()
      ? `<div class="line"><span>الكاشير:</span><span>${escapeDocumentHtml(cashierName.trim())}</span></div>`
      : "",
  ]
    .filter(Boolean)
    .join("");

  const barcodeHtml = config.showBarcode ? buildCompactCodeSvg(options.number) : "";
  let modified = baseHtml.replace("</head>", `${extraHeadCss}</head>`);
  if (headerExtra) {
    modified = modified.replace(
      '<div class="line"><span>التاريخ:',
      `${headerExtra}<div class="line"><span>التاريخ:`,
    );
  }
  if (barcodeHtml) {
    modified = modified.replace("</body>", `${barcodeHtml}</body>`);
  }

  if (config.copies <= 1) return modified;
  const bodyMatch = modified.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  if (!bodyMatch) return modified;
  const inner = bodyMatch[1] ?? "";
  const repeated = Array.from({ length: config.copies }, (_, idx) =>
    idx < config.copies - 1 ? `<div class="dp-copy-break">${inner}</div>` : `<div>${inner}</div>`,
  ).join("");
  return modified.replace(inner, repeated);
}

export function buildStyledSalesDocumentHtml(
  options: BradedA4DocumentOptions & {
    thermalItems?: BrandedThermalReceiptOptions["items"];
    thermalTotals?: BrandedThermalReceiptOptions["totals"];
    customerName?: string;
    cashierName?: string | null;
  },
  config: ScreenPrintConfig,
): string {
  // If user configured this document screen to thermal 58mm/80mm, render native thermal receipt format!
  if (config.paperFormat === "thermal_80" || config.paperFormat === "thermal_58") {
    const items =
      options.thermalItems ??
      options.rows.map((row) => ({
        name: String(row[1] ?? row[0] ?? "صنف"),
        quantity: Number(row[3] ?? row[2] ?? 1) || 1,
        total: Number(String(row[row.length - 1] ?? "0").replace(/[^\d.-]/g, "")) || 0,
      }));
    const totals =
      options.thermalTotals ??
      (options.totals ?? []).map((t) => ({
        label: t.label,
        value: t.value,
        bold: Boolean(t.highlight),
      }));
    return buildStyledThermalReceiptHtml(
      {
        title: options.title,
        number: options.number,
        customer:
          options.customerName ||
          options.metaItems.find((m) => m.label.includes("العميل"))?.value ||
          "نقدي",
        branding: options.branding,
        items,
        totals,
        notes: options.notes ?? null,
        ...(options.footerNote ? { footerNote: options.footerNote } : {}),
        ...(options.fontFamily !== undefined ? { fontFamily: options.fontFamily } : {}),
      },
      config,
      options.cashierName,
    );
  }

  const filteredBranding = {
    ...options.branding,
    logoUrl: config.showLogo ? options.branding.logoUrl : null,
  };
  const resolvedFooter = config.footerNote.trim() || options.footerNote;
  const baseHtml = renderBrandedA4DocumentHtml({
    ...options,
    branding: filteredBranding,
    notes: config.showNotes ? (options.notes ?? null) : null,
    ...(resolvedFooter ? { footerNote: resolvedFooter } : {}),
  });

  const pageSize = config.paperFormat === "a5" ? "A5" : "A4";
  const bodySize =
    config.fontScale === "compact" ? "10.5px" : config.fontScale === "large" ? "13.5px" : "12px";
  const extraCss = `<style>
    @page{size:${pageSize};margin:${config.paperFormat === "a5" ? "6mm" : "10mm"};}
    body{font-size:${bodySize} !important;}
    .dp-copy-break{page-break-after:always;break-after:page;}
  </style>`;

  let modified = baseHtml.replace("</head>", `${extraCss}</head>`);
  if (config.headerNote.trim()) {
    modified = modified.replace(
      '<div class="doc-banner">',
      `<div style="margin-bottom:8px;padding:6px 10px;border:1px dashed #cbd5e1;border-radius:6px;text-align:center;font-size:11px;font-weight:700">${escapeDocumentHtml(config.headerNote.trim())}</div><div class="doc-banner">`,
    );
  }
  if (config.showBarcode) {
    modified = modified.replace(
      "</div>\n  </div>\n</body>",
      `${buildCompactCodeSvg(options.number)}</div>\n  </div>\n</body>`,
    );
  }

  if (config.copies <= 1) return modified;
  const bodyMatch = modified.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  if (!bodyMatch) return modified;
  const inner = bodyMatch[1] ?? "";
  const repeated = Array.from({ length: config.copies }, (_, idx) =>
    idx < config.copies - 1 ? `<div class="dp-copy-break">${inner}</div>` : `<div>${inner}</div>`,
  ).join("");
  return modified.replace(inner, repeated);
}

// --- Web Serial ESC/POS Direct Thermal Printer Bridge ---
type SerialPortLike = {
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  writable: WritableStream<Uint8Array> | null;
  readable: unknown;
};

let activeSerialPort: SerialPortLike | null = null;

export function isWebSerialSupported(): boolean {
  return typeof navigator !== "undefined" && "serial" in navigator;
}

export function hasConnectedSerialPrinter(): boolean {
  return activeSerialPort !== null;
}

export async function connectDirectThermalPrinter(): Promise<boolean> {
  if (!isWebSerialSupported()) {
    throw new Error("المتصفح الحالي لا يدعم الاتصال المباشر بطابعات USB / Serial.");
  }
  const nav = navigator as unknown as {
    serial: { requestPort: () => Promise<SerialPortLike> };
  };
  const port = await nav.serial.requestPort();
  if (!port.writable) {
    await port.open({ baudRate: 9600 });
  }
  activeSerialPort = port;
  return true;
}

export async function disconnectDirectThermalPrinter(): Promise<void> {
  if (!activeSerialPort) return;
  try {
    await activeSerialPort.close();
  } catch {
    // Ignore already closed ports.
  } finally {
    activeSerialPort = null;
  }
}

export type EscPosReceiptPayload = {
  shopName: string;
  title: string;
  number: string;
  customer: string;
  lines: Array<{ name: string; qty: number; total: number }>;
  totalLabel: string;
  totalValue: string;
  footer?: string;
};

export function buildEscPosTextBytes(payload: EscPosReceiptPayload): Uint8Array {
  const escInit = [0x1b, 0x40]; // ESC @ initialize
  const escCut = [0x1d, 0x56, 0x42, 0x00]; // GS V B 0 partial cut
  const divider = "--------------------------------";
  const textLines = [
    payload.shopName,
    `${payload.title} #${payload.number}`,
    `Customer: ${payload.customer}`,
    divider,
    ...payload.lines.map((l) => `${l.name} x${l.qty}  ${l.total.toFixed(2)}`),
    divider,
    `${payload.totalLabel}: ${payload.totalValue}`,
    payload.footer ?? "Thank you",
    "\n\n\n",
  ].join("\n");
  const encoded = new TextEncoder().encode(textLines);
  const out = new Uint8Array(escInit.length + encoded.length + escCut.length);
  out.set(escInit, 0);
  out.set(encoded, escInit.length);
  out.set(escCut, escInit.length + encoded.length);
  return out;
}

async function sendBytesToSerialPrinter(bytes: Uint8Array): Promise<boolean> {
  if (!activeSerialPort?.writable) return false;
  const writer = activeSerialPort.writable.getWriter();
  try {
    await writer.write(bytes);
    return true;
  } finally {
    writer.releaseLock();
  }
}

export function silentPrintHtmlInIframe(html: string): boolean {
  if (typeof document === "undefined") return false;
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.right = "-9999px";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument ?? iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    return false;
  }

  // Strip body onload window.print/close so parent controls cleanup cleanly.
  const sanitizedHtml = html
    .replace(/onload="[^"]*window\.print\(\)[^"]*"/gi, "")
    .replace(/setTimeout\(\(\)=>window\.close\(\),\d+\)/gi, "");

  doc.open();
  doc.write(sanitizedHtml);
  doc.close();

  const win = iframe.contentWindow;
  const cleanup = () => {
    window.setTimeout(() => {
      iframe.remove();
    }, 800);
  };

  if (win) {
    win.addEventListener("afterprint", cleanup, { once: true });
    window.setTimeout(() => {
      try {
        win.focus();
        win.print();
      } catch {
        // Ignore print blocked errors in headless environments.
      }
      window.setTimeout(cleanup, 2500);
    }, 60);
  } else {
    cleanup();
  }

  return true;
}

export async function executeDirectPrint(params: {
  config: ScreenPrintConfig;
  html: string;
  escPos?: EscPosReceiptPayload;
  popupFeatures?: string;
  onPopupBlocked?: () => void;
}): Promise<"serial" | "silent" | "popup" | "blocked"> {
  const { config, html, escPos, onPopupBlocked } = params;

  if (config.directPrintEnabled) {
    if (config.channel === "usb_serial" && escPos && hasConnectedSerialPrinter()) {
      try {
        const bytes = buildEscPosTextBytes(escPos);
        for (let copy = 0; copy < config.copies; copy++) {
          await sendBytesToSerialPrinter(bytes);
        }
        return "serial";
      } catch {
        // Fall through seamlessly to browser silent print.
      }
    }

    if (config.channel === "browser_silent" || config.channel === "usb_serial") {
      if (silentPrintHtmlInIframe(html)) {
        return "silent";
      }
    }
  }

  const features =
    params.popupFeatures ??
    (config.paperFormat === "thermal_58"
      ? "width=260,height=620"
      : config.paperFormat === "thermal_80"
        ? "width=340,height=660"
        : "width=840,height=1020");

  const win = window.open("", "_blank", features);
  if (!win) {
    onPopupBlocked?.();
    return "blocked";
  }
  win.document.write(html);
  win.document.close();
  return "popup";
}

export function useScreenDirectPrint(screen: SalesScreenKey, userId?: string | null) {
  const [config, setConfig] = useState<ScreenPrintConfig>(() =>
    getScreenPrintConfig(screen, userId),
  );

  useEffect(() => {
    setConfig(getScreenPrintConfig(screen, userId));
    const onChange = () => {
      setConfig(getScreenPrintConfig(screen, userId));
    };
    window.addEventListener(DIRECT_PRINT_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(DIRECT_PRINT_CHANGED_EVENT, onChange);
  }, [screen, userId]);

  const updateConfig = useCallback(
    (patch: Partial<ScreenPrintConfig>) => {
      const next = saveScreenPrintConfig(userId, screen, patch);
      setConfig(next);
      return next;
    },
    [screen, userId],
  );

  const toggleAutoPrint = useCallback(() => {
    const next = saveScreenPrintConfig(userId, screen, { autoPrint: !config.autoPrint });
    setConfig(next);
    return next;
  }, [config.autoPrint, screen, userId]);

  const toggleDirectPrint = useCallback(() => {
    const next = saveScreenPrintConfig(userId, screen, {
      directPrintEnabled: !config.directPrintEnabled,
    });
    setConfig(next);
    return next;
  }, [config.directPrintEnabled, screen, userId]);

  const resetConfig = useCallback(() => {
    const next = resetScreenPrintConfig(userId, screen);
    setConfig(next);
    return next;
  }, [screen, userId]);

  return {
    config,
    meta: SALES_SCREEN_CATALOG[screen],
    updateConfig,
    toggleAutoPrint,
    toggleDirectPrint,
    resetConfig,
  };
}

export type AppFontPreset = {
  value: string;
  label: string;
  shortLabel: string;
  description: string;
  badge?: string;
  sans: string;
  display: string;
  mono: string;
};

export type UiFontSizeKey = "xs" | "small" | "medium" | "large" | "xl";

export type FontSizePreset = {
  value: UiFontSizeKey;
  label: string;
  shortLabel: string;
  px: string;
  numericPx: number;
  dbValue: "small" | "medium" | "large";
};

export type FontColorKey =
  "default" | "obsidian" | "slate" | "navy" | "emerald" | "sepia" | "plum" | "custom";

export type FontColorPreset = {
  value: FontColorKey;
  label: string;
  description: string;
  lightForeground: string;
  lightMuted: string;
  darkForeground: string;
  darkMuted: string;
  swatch: string;
};

export type PrintModelPreset = {
  id: string;
  name: string;
  subtitle: string;
  fontFamily: string;
  fontSize: number;
  paperSize: "a4" | "a5" | "receipt_80" | "receipt_58";
  orientation: "portrait" | "landscape";
  printerType: "thermal" | "a4" | "a5" | "pos";
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
};

export const DEFAULT_MONO_FONT =
  '"IBM Plex Mono", "IBM Plex Sans Arabic", ui-monospace, SFMono-Regular, monospace';

export const DEFAULT_FONT_KEY = "IBM Plex Sans Arabic";
export const DEFAULT_FONT_SIZE_KEY: UiFontSizeKey = "medium";
export const DEFAULT_FONT_COLOR_KEY: FontColorKey = "default";
export const DEFAULT_CUSTOM_FONT_COLOR = "#0f2942";

const PRESET_MAP: Record<string, AppFontPreset> = {
  "IBM Plex Sans Arabic": {
    value: "IBM Plex Sans Arabic",
    label: "IBM Plex Sans Arabic — عصري احترافي (الافتراضي)",
    shortLabel: "IBM Plex العربي",
    description: "متوازن وواضح للقوائم والأرقام المالية",
    badge: "الافتراضي",
    sans: '"IBM Plex Sans Arabic", "Cairo", "Tajawal", system-ui, sans-serif',
    display: '"Cairo", "IBM Plex Sans Arabic", system-ui, sans-serif',
    mono: DEFAULT_MONO_FONT,
  },
  Cairo: {
    value: "Cairo",
    label: "Cairo — كايرو الهندسي الواضح",
    shortLabel: "Cairo كايرو",
    description: "عناوين بارزة وحروف هندسية حديثة",
    badge: "الأكثر شعبية",
    sans: '"Cairo", "IBM Plex Sans Arabic", "Tajawal", system-ui, sans-serif',
    display: '"Cairo", "IBM Plex Sans Arabic", system-ui, sans-serif',
    mono: DEFAULT_MONO_FONT,
  },
  Almarai: {
    value: "Almarai",
    label: "Almarai — المراعي الفائق الوضوح",
    shortLabel: "Almarai المراعي",
    description: "مثالي لنقاط البيع والجداول السريعة",
    badge: "نقاط البيع",
    sans: '"Almarai", "IBM Plex Sans Arabic", "Cairo", system-ui, sans-serif',
    display: '"Almarai", "Cairo", system-ui, sans-serif',
    mono: DEFAULT_MONO_FONT,
  },
  Tajawal: {
    value: "Tajawal",
    label: "Tajawal — تجوال السلس المريح",
    shortLabel: "Tajawal تجوال",
    description: "خط ناعم مريح للعين في القراءة الطويلة",
    sans: '"Tajawal", "IBM Plex Sans Arabic", "Cairo", system-ui, sans-serif',
    display: '"Cairo", "Tajawal", system-ui, sans-serif',
    mono: DEFAULT_MONO_FONT,
  },
  "Readex Pro": {
    value: "Readex Pro",
    label: "Readex Pro — ريدكس برو المتوازن",
    shortLabel: "Readex Pro",
    description: "مقروئية عالية في التقارير والبيانات الكثيفة",
    sans: '"Readex Pro", "IBM Plex Sans Arabic", "Cairo", system-ui, sans-serif',
    display: '"Readex Pro", "Cairo", system-ui, sans-serif',
    mono: DEFAULT_MONO_FONT,
  },
  Alexandria: {
    value: "Alexandria",
    label: "Alexandria — الإسكندرية العصري",
    shortLabel: "Alexandria",
    description: "لمسة عصرية فاخرة للشركات واللوحات الإدارية",
    badge: "فاخر",
    sans: '"Alexandria", "IBM Plex Sans Arabic", "Cairo", system-ui, sans-serif',
    display: '"Alexandria", "Cairo", system-ui, sans-serif',
    mono: DEFAULT_MONO_FONT,
  },
  Amiri: {
    value: "Amiri",
    label: "Amiri — أميري الرسمي الأصيل",
    shortLabel: "Amiri أميري",
    description: "طابع نسخ عربي رسمي للعقود والخطابات",
    sans: '"Amiri", "IBM Plex Sans Arabic", serif',
    display: '"Amiri", "Cairo", serif',
    mono: DEFAULT_MONO_FONT,
  },
  TahomaClassic: {
    value: "TahomaClassic",
    label: "Tahoma — تاهوما الكلاسيكي",
    shortLabel: "Tahoma",
    description: "الخط المحاسبي التقليدي المألوف",
    sans: 'Tahoma, "Segoe UI", "IBM Plex Sans Arabic", sans-serif',
    display: 'Tahoma, "Segoe UI", sans-serif',
    mono: DEFAULT_MONO_FONT,
  },
  Arial: {
    value: "Arial",
    label: "Arial — أريال القياسي",
    shortLabel: "Arial",
    description: "خط نظام خفيف وسريع التوافق",
    sans: 'Arial, "Helvetica Neue", "IBM Plex Sans Arabic", sans-serif',
    display: '"Cairo", Arial, sans-serif',
    mono: DEFAULT_MONO_FONT,
  },
};

const DOCUMENT_ONLY_PRESET_MAP: Record<string, AppFontPreset> = {
  "Times New Roman": {
    value: "Times New Roman",
    label: "Times New Roman — كلاسيكي رسمي",
    shortLabel: "Times New Roman",
    description: "للمستندات الإنجليزية والخطابات الرسمية",
    sans: '"Times New Roman", "Amiri", serif',
    display: '"Times New Roman", "Amiri", serif',
    mono: DEFAULT_MONO_FONT,
  },
};

export const UI_FONT_PRESETS: ReadonlyArray<AppFontPreset> = [
  PRESET_MAP["IBM Plex Sans Arabic"]!,
  PRESET_MAP["Cairo"]!,
  PRESET_MAP["Almarai"]!,
  PRESET_MAP["Tajawal"]!,
  PRESET_MAP["Readex Pro"]!,
  PRESET_MAP["Alexandria"]!,
  PRESET_MAP["Amiri"]!,
  PRESET_MAP["TahomaClassic"]!,
  PRESET_MAP["Arial"]!,
];

export const DOCUMENT_FONT_PRESETS: ReadonlyArray<AppFontPreset> = [
  PRESET_MAP["IBM Plex Sans Arabic"]!,
  PRESET_MAP["Cairo"]!,
  PRESET_MAP["Almarai"]!,
  PRESET_MAP["Tajawal"]!,
  PRESET_MAP["Readex Pro"]!,
  PRESET_MAP["Alexandria"]!,
  PRESET_MAP["Amiri"]!,
  PRESET_MAP["TahomaClassic"]!,
  PRESET_MAP["Arial"]!,
  DOCUMENT_ONLY_PRESET_MAP["Times New Roman"]!,
];

export const UI_FONT_SIZE_PRESETS: ReadonlyArray<FontSizePreset> = [
  {
    value: "xs",
    label: "دقيق جداً (13px)",
    shortLabel: "دقيق",
    px: "13px",
    numericPx: 13,
    dbValue: "small",
  },
  {
    value: "small",
    label: "صغير مدمج (14.5px)",
    shortLabel: "صغير",
    px: "14.5px",
    numericPx: 14.5,
    dbValue: "small",
  },
  {
    value: "medium",
    label: "قياسي متوازن (16px)",
    shortLabel: "قياسي",
    px: "16px",
    numericPx: 16,
    dbValue: "medium",
  },
  {
    value: "large",
    label: "كبير واضح (17.5px)",
    shortLabel: "كبير",
    px: "17.5px",
    numericPx: 17.5,
    dbValue: "large",
  },
  {
    value: "xl",
    label: "كبير جداً (19px)",
    shortLabel: "عريض",
    px: "19px",
    numericPx: 19,
    dbValue: "large",
  },
];

export const FONT_COLOR_PRESETS: ReadonlyArray<FontColorPreset> = [
  {
    value: "default",
    label: "الافتراضي المتوازن",
    description: "أسود حبري في الفاتح وثلجي ناعم في الداكن",
    lightForeground: "#16202b",
    lightMuted: "#505963",
    darkForeground: "#eceff2",
    darkMuted: "#adb5be",
    swatch: "#16202b",
  },
  {
    value: "obsidian",
    label: "فحمي داكن (حبر حاد)",
    description: "تباين حاد لقراءة فائقة الوضوح للكاشير",
    lightForeground: "#090d16",
    lightMuted: "#3f4756",
    darkForeground: "#ffffff",
    darkMuted: "#cbd5e1",
    swatch: "#090d16",
  },
  {
    value: "slate",
    label: "رمادي فولاذي هادئ",
    description: "مريح في التقارير والجداول الطويلة",
    lightForeground: "#273444",
    lightMuted: "#58677a",
    darkForeground: "#e2e8f0",
    darkMuted: "#94a3b8",
    swatch: "#334155",
  },
  {
    value: "navy",
    label: "كحلي مؤسسي رسمي",
    description: "حبر أزرق عميق بطابع مكتبي فاخر",
    lightForeground: "#0c2340",
    lightMuted: "#3c5472",
    darkForeground: "#dbeafe",
    darkMuted: "#93b4dc",
    swatch: "#0c2340",
  },
  {
    value: "emerald",
    label: "زمردي عميق",
    description: "لمسة خضراء هادئة مريحة للأعصاب",
    lightForeground: "#063b2b",
    lightMuted: "#376857",
    darkForeground: "#d1fae5",
    darkMuted: "#86efac",
    swatch: "#064e3b",
  },
  {
    value: "sepia",
    label: "بني دافئ (حماية العين)",
    description: "دفء الحبر الكلاسيكي لتقليل وهج الشاشة",
    lightForeground: "#3b2618",
    lightMuted: "#6f5646",
    darkForeground: "#fef3c7",
    darkMuted: "#d6be9c",
    swatch: "#4a2c18",
  },
  {
    value: "plum",
    label: "برقوقي أنيق",
    description: "درجة داكنة راقية للنصوص الإدارية",
    lightForeground: "#2e1042",
    lightMuted: "#644478",
    darkForeground: "#f3e8ff",
    darkMuted: "#cbb0e8",
    swatch: "#3b1757",
  },
];

export const PRINT_MODEL_PRESETS: ReadonlyArray<PrintModelPreset> = [
  {
    id: "thermal-pos-crisp",
    name: "إيصال حراري 80مم حاد",
    subtitle: "خط Almarai واضح للمقاصف والسوبرماركت",
    fontFamily: "Almarai",
    fontSize: 12,
    paperSize: "receipt_80",
    orientation: "portrait",
    printerType: "thermal",
    primaryColor: "#0f172a",
    secondaryColor: "#334155",
    accentColor: "#0057a8",
  },
  {
    id: "a4-corporate-modern",
    name: "فاتورة A4 مؤسسية عصرية",
    subtitle: "تصميم IBM Plex بلون أزرق ملكي رسمي",
    fontFamily: "IBM Plex Sans Arabic",
    fontSize: 13,
    paperSize: "a4",
    orientation: "portrait",
    printerType: "a4",
    primaryColor: "#0a2540",
    secondaryColor: "#475569",
    accentColor: "#0057a8",
  },
  {
    id: "a4-classic-amiri",
    name: "مستند رسمي فاخر (أميري)",
    subtitle: "خط Amiri الكلاسيكي للعقود وسندات القبض",
    fontFamily: "Amiri",
    fontSize: 14,
    paperSize: "a4",
    orientation: "portrait",
    printerType: "a4",
    primaryColor: "#14332a",
    secondaryColor: "#4b5563",
    accentColor: "#087f5b",
  },
  {
    id: "a5-compact-voucher",
    name: "سند A5 اقتصادي سريع",
    subtitle: "خط Cairo مضغوط لطباعة السندات بنصف صفحة",
    fontFamily: "Cairo",
    fontSize: 11,
    paperSize: "a5",
    orientation: "portrait",
    printerType: "a5",
    primaryColor: "#1e293b",
    secondaryColor: "#64748b",
    accentColor: "#087e8b",
  },
];

/**
 * Normalizes legacy DB default ("Tahoma") or unknown font keys to the modern default
 * while preserving explicit user selections like "Cairo", "Almarai", "Alexandria", or "TahomaClassic".
 */
export function normalizeUiFontKey(raw: string | null | undefined): string {
  const key = raw?.trim() ?? "";
  if (!key || key === "Tahoma") return DEFAULT_FONT_KEY;
  if (Object.prototype.hasOwnProperty.call(PRESET_MAP, key)) return key;
  return DEFAULT_FONT_KEY;
}

export function normalizeDocumentFontKey(raw: string | null | undefined): string {
  const key = raw?.trim() ?? "";
  if (!key || key === "Tahoma") return DEFAULT_FONT_KEY;
  if (
    Object.prototype.hasOwnProperty.call(PRESET_MAP, key) ||
    Object.prototype.hasOwnProperty.call(DOCUMENT_ONLY_PRESET_MAP, key)
  ) {
    return key;
  }
  return DEFAULT_FONT_KEY;
}

export function resolveUiFontStacks(raw?: string | null): AppFontPreset {
  const key = normalizeUiFontKey(raw);
  return PRESET_MAP[key] ?? PRESET_MAP[DEFAULT_FONT_KEY]!;
}

export function resolveDocumentFontStacks(raw?: string | null): AppFontPreset {
  const key = normalizeDocumentFontKey(raw);
  return DOCUMENT_ONLY_PRESET_MAP[key] ?? PRESET_MAP[key] ?? PRESET_MAP[DEFAULT_FONT_KEY]!;
}

export function normalizeFontSizeKey(raw: unknown): UiFontSizeKey {
  if (typeof raw === "string") {
    const k = raw.trim();
    if (k === "xs" || k === "small" || k === "medium" || k === "large" || k === "xl") {
      return k;
    }
  }
  return DEFAULT_FONT_SIZE_KEY;
}

export function resolveFontSizePreset(raw: unknown): FontSizePreset {
  const key = normalizeFontSizeKey(raw);
  return UI_FONT_SIZE_PRESETS.find((s) => s.value === key) ?? UI_FONT_SIZE_PRESETS[2]!;
}

export function resolveFontSizePx(raw: unknown): string {
  return resolveFontSizePreset(raw).px;
}

export function toDbFontSize(raw: unknown): "small" | "medium" | "large" {
  return resolveFontSizePreset(raw).dbValue;
}

export function normalizeFontColorKey(raw: unknown): FontColorKey {
  if (typeof raw === "string") {
    const k = raw.trim();
    if (
      k === "default" ||
      k === "obsidian" ||
      k === "slate" ||
      k === "navy" ||
      k === "emerald" ||
      k === "sepia" ||
      k === "plum" ||
      k === "custom"
    ) {
      return k;
    }
  }
  return DEFAULT_FONT_COLOR_KEY;
}

export function normalizeHexColor(raw: unknown, fallback = DEFAULT_CUSTOM_FONT_COLOR): string {
  if (typeof raw !== "string") return fallback;
  const cleaned = raw.trim();
  const shortMatch = /^#?([0-9a-fA-F]{3})$/.exec(cleaned);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1]!.split("");
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  const fullMatch = /^#?([0-9a-fA-F]{6})$/.exec(cleaned);
  if (fullMatch) {
    return `#${fullMatch[1]!.toLowerCase()}`;
  }
  return fallback;
}

export function hexToRgbTuple(hex: string): [number, number, number] {
  const norm = normalizeHexColor(hex, "#16202b").slice(1);
  return [
    parseInt(norm.slice(0, 2), 16),
    parseInt(norm.slice(2, 4), 16),
    parseInt(norm.slice(4, 6), 16),
  ];
}

export function rgbTupleToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return "#" + [clamp(r), clamp(g), clamp(b)].map((c) => c.toString(16).padStart(2, "0")).join("");
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgbTuple(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function mixHex(hexA: string, hexB: string, ratioB: number): string {
  const [r1, g1, b1] = hexToRgbTuple(hexA);
  const [r2, g2, b2] = hexToRgbTuple(hexB);
  const t = Math.max(0, Math.min(1, ratioB));
  return rgbTupleToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

/**
 * Ensures any custom font ink color stays readable (>= 5.0:1 contrast) against both
 * light (#ffffff/#eef4fb) and dark (#121416/#1c2023) app surfaces while keeping its hue.
 */
export function resolveCustomFontInk(
  customHex: string,
  isDark: boolean,
): { foreground: string; muted: string; foregroundRgb: string; mutedRgb: string } {
  const normalized = normalizeHexColor(customHex, DEFAULT_CUSTOM_FONT_COLOR);
  const surface = isDark ? "#1c2023" : "#eef4fb";
  const targetAnchor = isDark ? "#f4f7fb" : "#0b1220";

  let foreground = normalized;
  if (contrastRatio(foreground, surface) < 5.5) {
    // Gradually blend toward crisp high-contrast anchor until WCAG AA/AAA readability holds.
    for (let step = 1; step <= 20; step += 1) {
      const candidate = mixHex(normalized, targetAnchor, step / 20);
      if (contrastRatio(candidate, surface) >= 6.8) {
        foreground = candidate;
        break;
      }
      foreground = candidate;
    }
  }

  let muted = mixHex(foreground, surface, 0.28);
  for (const ratio of [0.22, 0.16, 0.1, 0.04, 0]) {
    if (contrastRatio(muted, surface) >= 4.6) break;
    muted = mixHex(foreground, surface, ratio);
  }
  if (contrastRatio(muted, surface) < 4.6) {
    muted = foreground;
  }

  const [fr, fg, fb] = hexToRgbTuple(foreground);
  const [mr, mg, mb] = hexToRgbTuple(muted);

  return {
    foreground,
    muted,
    foregroundRgb: `${fr}, ${fg}, ${fb}`,
    mutedRgb: `${mr}, ${mg}, ${mb}`,
  };
}

export function resolveFontColorPreset(key: FontColorKey): FontColorPreset {
  return FONT_COLOR_PRESETS.find((c) => c.value === key) ?? FONT_COLOR_PRESETS[0]!;
}

export const GOOGLE_FONTS_STYLESHEET_URL =
  "https://fonts.googleapis.com/css2?family=Alexandria:wght@400;500;600;700&family=Almarai:wght@400;700;800&family=Amiri:wght@400;700&family=Cairo:wght@600;700;800&family=IBM+Plex+Mono:wght@500;600;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Readex+Pro:wght@400;600;700&family=Tajawal:wght@400;500;700&display=swap";

export function buildPrintFontHeadHtml(): string {
  return `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${GOOGLE_FONTS_STYLESHEET_URL}">`;
}

export type CanvasInvoiceFonts = {
  body: string;
  bold: string;
  title: string;
  banner: string;
  footer: string;
  mono: string;
};

export function resolveCanvasInvoiceFonts(raw?: string | null): CanvasInvoiceFonts {
  const stack = resolveDocumentFontStacks(raw);
  return {
    body: `500 22px ${stack.sans}`,
    bold: `700 22px ${stack.sans}`,
    title: `800 30px ${stack.display}`,
    banner: `700 26px ${stack.display}`,
    footer: `500 19px ${stack.sans}`,
    mono: `600 21px ${stack.mono}`,
  };
}

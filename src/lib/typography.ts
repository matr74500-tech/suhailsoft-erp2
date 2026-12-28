export type AppFontPreset = {
  value: string;
  label: string;
  badge?: string;
  sans: string;
  display: string;
  mono: string;
};

export const DEFAULT_MONO_FONT =
  '"IBM Plex Mono", "IBM Plex Sans Arabic", ui-monospace, SFMono-Regular, monospace';

export const DEFAULT_FONT_KEY = "IBM Plex Sans Arabic";

const PRESET_MAP: Record<string, AppFontPreset> = {
  "IBM Plex Sans Arabic": {
    value: "IBM Plex Sans Arabic",
    label: "IBM Plex Sans Arabic — عصري احترافي (الافتراضي)",
    badge: "الافتراضي",
    sans: '"IBM Plex Sans Arabic", "Cairo", "Tajawal", system-ui, sans-serif',
    display: '"Cairo", "IBM Plex Sans Arabic", system-ui, sans-serif',
    mono: DEFAULT_MONO_FONT,
  },
  Cairo: {
    value: "Cairo",
    label: "Cairo — كايرو الهندسي الواضح",
    sans: '"Cairo", "IBM Plex Sans Arabic", "Tajawal", system-ui, sans-serif',
    display: '"Cairo", "IBM Plex Sans Arabic", system-ui, sans-serif',
    mono: DEFAULT_MONO_FONT,
  },
  Tajawal: {
    value: "Tajawal",
    label: "Tajawal — تجوال السلس",
    sans: '"Tajawal", "IBM Plex Sans Arabic", "Cairo", system-ui, sans-serif',
    display: '"Cairo", "Tajawal", system-ui, sans-serif',
    mono: DEFAULT_MONO_FONT,
  },
  "Readex Pro": {
    value: "Readex Pro",
    label: "Readex Pro — ريدكس برو المتوازن",
    sans: '"Readex Pro", "IBM Plex Sans Arabic", "Cairo", system-ui, sans-serif',
    display: '"Readex Pro", "Cairo", system-ui, sans-serif',
    mono: DEFAULT_MONO_FONT,
  },
  TahomaClassic: {
    value: "TahomaClassic",
    label: "Tahoma — تاهوما الكلاسيكي",
    sans: 'Tahoma, "Segoe UI", "IBM Plex Sans Arabic", sans-serif',
    display: 'Tahoma, "Segoe UI", sans-serif',
    mono: DEFAULT_MONO_FONT,
  },
  Arial: {
    value: "Arial",
    label: "Arial — أريال القياسي",
    sans: 'Arial, "Helvetica Neue", "IBM Plex Sans Arabic", sans-serif',
    display: '"Cairo", Arial, sans-serif',
    mono: DEFAULT_MONO_FONT,
  },
};

const DOCUMENT_ONLY_PRESET_MAP: Record<string, AppFontPreset> = {
  Amiri: {
    value: "Amiri",
    label: "Amiri — أميري الرسمي للخطابات والعقود",
    sans: '"Amiri", "IBM Plex Sans Arabic", serif',
    display: '"Amiri", "Cairo", serif',
    mono: DEFAULT_MONO_FONT,
  },
  "Times New Roman": {
    value: "Times New Roman",
    label: "Times New Roman — كلاسيكي رسمي",
    sans: '"Times New Roman", "Amiri", serif',
    display: '"Times New Roman", "Amiri", serif',
    mono: DEFAULT_MONO_FONT,
  },
};

export const UI_FONT_PRESETS: ReadonlyArray<AppFontPreset> = [
  PRESET_MAP["IBM Plex Sans Arabic"]!,
  PRESET_MAP["Cairo"]!,
  PRESET_MAP["Tajawal"]!,
  PRESET_MAP["Readex Pro"]!,
  PRESET_MAP["TahomaClassic"]!,
  PRESET_MAP["Arial"]!,
];

export const DOCUMENT_FONT_PRESETS: ReadonlyArray<AppFontPreset> = [
  PRESET_MAP["IBM Plex Sans Arabic"]!,
  PRESET_MAP["Cairo"]!,
  PRESET_MAP["Tajawal"]!,
  PRESET_MAP["Readex Pro"]!,
  DOCUMENT_ONLY_PRESET_MAP["Amiri"]!,
  PRESET_MAP["TahomaClassic"]!,
  PRESET_MAP["Arial"]!,
  DOCUMENT_ONLY_PRESET_MAP["Times New Roman"]!,
];

/**
 * Normalizes legacy DB default ("Tahoma") or unknown font keys to the modern default
 * while preserving explicit user selections like "Cairo", "Tajawal", or "TahomaClassic".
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

export const GOOGLE_FONTS_STYLESHEET_URL =
  "https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Cairo:wght@600;700;800&family=IBM+Plex+Mono:wght@500;600;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Readex+Pro:wght@400;600;700&family=Tajawal:wght@400;500;700&display=swap";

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

export type AppLocale = "ar" | "en";

let locale: AppLocale = "ar";

/** Sets the locale used by every money/number formatter in the browser. */
export function configureAppLocale(next: string | null | undefined): void {
  locale = next === "en" ? "en" : "ar";
}

export function getAppLocale(): AppLocale {
  return locale;
}

const NUMBERING = { numberingSystem: "latn" } as const;

const numberLocale = (value: AppLocale) => (value === "en" ? "en-US" : "ar-EG");

const resolveNumber = (value: number) => (Number.isFinite(value) ? value : 0);

/** عرض رموز العملات الشائعة بجانب المبلغ (النظام يعتمد اللاتينية للأرقام). */
const CURRENCY_LABEL: Record<string, string> = {
  YER: "ر.ي",
  USD: "دولار",
  SAR: "ر.س",
  AED: "د.إ",
  EGP: "ج.م",
  GBP: "£",
  EUR: "€",
};

export type NumberOptions = {
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
};

function formatPlain(value: number, options: NumberOptions = {}): string {
  const amount = resolveNumber(Number(value));
  const minimum = options.minimumFractionDigits ?? 2;
  const maximum = options.maximumFractionDigits ?? minimum;
  return amount.toLocaleString(numberLocale(locale), {
    minimumFractionDigits: minimum,
    maximumFractionDigits: maximum,
    ...NUMBERING,
  });
}

export type MoneyOptions = NumberOptions & {
  /** Omits the currency symbol and returns a plain grouped number. */
  plain?: boolean;
};

/** Formats an amount with the app locale and the given ISO currency code. */
export function formatMoney(value: number, currency = "YER", options: MoneyOptions = {}): string {
  if (options.plain) return formatPlain(value, options);
  const amount = resolveNumber(Number(value));
  return `${formatPlain(amount, options)} ${CURRENCY_LABEL[currency] ?? currency}`;
}

/** Formats a plain number (quantities, counts, rates) with the app locale. */
export function formatNumber(value: number, options: NumberOptions = {}): string {
  return formatPlain(value, options);
}

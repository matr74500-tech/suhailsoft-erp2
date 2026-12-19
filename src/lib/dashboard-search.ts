import { normalizeArabic } from "@/lib/arabic";
import type { DashboardShortcut } from "@/lib/dashboard-shortcuts";
import type { Product } from "@/lib/inventory-utils";

export const SEARCH_CATEGORIES = [
  ["invoices", "الفواتير"],
  ["vouchers", "السندات"],
  ["customers", "العملاء"],
  ["products", "الأصناف"],
  ["suppliers", "الموردون"],
  ["pages", "صفحات التطبيق"],
] as const;

export type SearchCategory = (typeof SEARCH_CATEGORIES)[number][0];
export type RecordSource = "sales" | "purchases" | "vouchers" | "customers" | "suppliers";

export type SearchResult = {
  id: string;
  category: SearchCategory;
  title: string;
  detail?: string | undefined;
  identifiers?: (string | null | undefined)[];
  keywords?: (string | null | undefined)[];
} & (
  | { kind: "page"; shortcut: Pick<DashboardShortcut, "to" | "search"> }
  | { kind: "product"; lookup: string }
  | { kind: "sale" | "purchase" | "customer" | "supplier" }
  | { kind: "voucher"; voucherTab: "receipts" | "payments" }
);

export function standardizeSearchDigits(value: string) {
  return value
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0));
}

export function searchTerms(query: string) {
  return (
    standardizeSearchDigits(query)
      .match(/[\p{L}\p{M}\p{N}]+/gu)
      ?.slice(0, 8) ?? []
  );
}

function normalizeSpelling(value: string) {
  return normalizeArabic(value.replace(/ؤ/g, "و"));
}

function normalize(value: string) {
  return normalizeSpelling(searchTerms(value).join(" "));
}

/** All words must match; exact document numbers, codes and barcodes take precedence. */
export function rankSearchResults(results: SearchResult[], query: string) {
  const phrase = normalize(query);
  if (!phrase) return [];
  const terms = phrase.split(" ");
  return results
    .flatMap((result) => {
      const ids = (result.identifiers ?? []).map((value) => normalize(value ?? ""));
      const title = normalize(result.title);
      const words = [
        title,
        ...ids,
        normalize(result.detail ?? ""),
        ...(result.keywords ?? []).map((value) => normalize(value ?? "")),
      ];
      if (!terms.every((term) => words.some((value) => value.includes(term)))) return [];
      const score = ids.includes(phrase)
        ? 100
        : title === phrase
          ? 80
          : ids.some((id) => id.startsWith(phrase))
            ? 70
            : title.startsWith(phrase)
              ? 55
              : title.includes(phrase)
                ? 35
                : 15;
      return [{ result, score }];
    })
    .sort((a, b) => b.score - a.score)
    .map(({ result }) => result);
}

/** Only tokenized letters and digits reach PostgREST's OR grammar. */
export function recordSearchFilters(query: string, fields: string[], numericColumn = false) {
  return searchTerms(query).map((token) => {
    const normalized = normalizeSpelling(token);
    // PostgREST matches literal Arabic characters. Add common spelling variants with
    // a bounded number of patterns, then use normalized ranking on the received rows.
    const forms = new Set([token, normalized].filter(Boolean));
    const variants: Record<string, string[]> = {
      ا: ["أ", "إ", "آ"],
      ه: ["ة"],
      ي: ["ى", "ئ"],
      و: ["ؤ"],
    };
    for (const [index, char] of [...normalized].entries()) {
      for (const alternate of variants[char] ?? []) {
        if (forms.size >= 6) break;
        forms.add(normalized.slice(0, index) + alternate + normalized.slice(index + 1));
      }
    }
    const broad = normalized.replace(/[اهيو]/g, "_");
    if (broad !== normalized && broad.replaceAll("_", "").length >= 2) forms.add(broad);
    const clauses = fields.flatMap((field) => [...forms].map((form) => `${field}.ilike.*${form}*`));
    if (numericColumn && /^\d{1,18}$/.test(token)) clauses.unshift(`number.eq.${token}`);
    return clauses.join(",");
  });
}

const PAGE_ALIASES: Record<string, string[]> = {
  "/inventory": ["صنف", "منتج", "باركود", "بضاعة"],
  "/customers": ["عميل", "زبون", "زبائن", "ديون"],
  "/suppliers": ["مورد", "توريد", "مزود"],
  "/documents_review": ["فاتورة", "سند", "قبض", "صرف", "مستند"],
  "/sales/pos": ["كاشير", "POS"],
  "/labels": ["طباعة الباركود", "باركود", "ملصق"],
  "/cash": ["خزينة", "درج النقد", "صندوق"],
};

export function pageSearchResults(shortcuts: DashboardShortcut[]): SearchResult[] {
  return shortcuts.map((shortcut) => ({
    id: shortcut.id,
    category: "pages",
    kind: "page",
    title: shortcut.label,
    shortcut,
    keywords: [shortcut.to, ...(PAGE_ALIASES[shortcut.to] ?? [])],
  }));
}

export function productSearchResults(products: Product[]): SearchResult[] {
  return products.map((product) => ({
    id: product.id,
    kind: "product",
    category: "products",
    title: product.name,
    detail: product.code || product.barcode || product.custom_barcode || undefined,
    lookup: product.code || product.barcode || product.name,
    identifiers: [product.code, product.barcode, product.custom_barcode, product.model_no],
  }));
}

export function searchRecordId(value: unknown) {
  return typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)
    ? value
    : undefined;
}

const CATEGORY_PREFIXES: Record<string, SearchCategory> = {
  فاتوره: "invoices",
  فواتير: "invoices",
  سند: "vouchers",
  سندات: "vouchers",
  عميل: "customers",
  عملاء: "customers",
  زبون: "customers",
  صنف: "products",
  منتج: "products",
  باركود: "products",
  مورد: "suppliers",
  صفحه: "pages",
};

const DOCUMENT_MODES = {
  بيع: "sales",
  مبيعات: "sales",
  مشتريات: "purchases",
  شراء: "purchases",
  قبض: "receipt",
  صرف: "payment",
} as const;
export type DocumentMode = (typeof DOCUMENT_MODES)[keyof typeof DOCUMENT_MODES];

export function parseDashboardQuery(query: string, category: SearchCategory | "all") {
  const [first, ...rest] = searchTerms(query);
  const inferred = first && CATEGORY_PREFIXES[normalizeSpelling(first)];
  if (inferred && rest.length && (category === "all" || category === inferred)) {
    const mode = DOCUMENT_MODES[normalizeSpelling(rest[0]!) as keyof typeof DOCUMENT_MODES];
    if (
      rest.length > 1 &&
      ((inferred === "invoices" && (mode === "sales" || mode === "purchases")) ||
        (inferred === "vouchers" && (mode === "receipt" || mode === "payment")))
    ) {
      return { query: rest.slice(1).join(" "), category: inferred, mode };
    }
    return { query: rest.join(" "), category: inferred, mode: undefined };
  }
  return { query: [first, ...rest].filter(Boolean).join(" "), category, mode: undefined };
}

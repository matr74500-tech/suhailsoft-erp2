import type { Database } from "@/integrations/supabase/types";

export type BarcodeLabelSetting = Database["public"]["Tables"]["barcode_label_settings"]["Row"];
export type SaveBarcodeLabelSettingsArgs =
  Database["public"]["Functions"]["save_barcode_label_settings"]["Args"];

export const DEFAULT_BARCODE_LABEL_SETTING: BarcodeLabelSetting = {
  id: "",
  shop_name: "",
  phone: "",
  product_name_field: "name",
  price_source: "category",
  price_category: "price",
  custom_price: null,
  title: "",
  show_logo: true,
  show_barcode_image: true,
  show_qr_code: false,
  label_width_mm: 50,
  label_height_mm: 30,
  labels_per_page: 10,
  printer_type: null,
  created_at: "",
  updated_at: "",
};

const VALID_PRICE_CATEGORIES = new Set([
  "price_special",
  "price",
  "price_half",
  "price_wholesale",
  "price_bulk",
]);

const VALID_PRINTER_TYPES = new Set(["thermal", "a4", "a5", "pos", "none"]);
const VALID_NAME_FIELDS = new Set(["name", "code", "model_no"]);
const VALID_PRICE_SOURCES = new Set(["category", "manual", "none"]);

function normalizeOptionalString(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizeBarcodeLabelSetting(
  raw: Partial<BarcodeLabelSetting> | null | undefined,
): BarcodeLabelSetting {
  return {
    ...DEFAULT_BARCODE_LABEL_SETTING,
    ...(raw ?? {}),
    shop_name: raw?.shop_name ?? DEFAULT_BARCODE_LABEL_SETTING.shop_name,
    phone: raw?.phone ?? DEFAULT_BARCODE_LABEL_SETTING.phone,
    title: raw?.title ?? DEFAULT_BARCODE_LABEL_SETTING.title,
    price_category:
      raw?.price_category === undefined
        ? DEFAULT_BARCODE_LABEL_SETTING.price_category
        : raw.price_category,
    custom_price:
      raw?.custom_price === undefined || raw.custom_price === null
        ? null
        : Number(raw.custom_price),
    label_width_mm: Number(raw?.label_width_mm ?? DEFAULT_BARCODE_LABEL_SETTING.label_width_mm),
    label_height_mm: Number(raw?.label_height_mm ?? DEFAULT_BARCODE_LABEL_SETTING.label_height_mm),
    labels_per_page: Number(raw?.labels_per_page ?? DEFAULT_BARCODE_LABEL_SETTING.labels_per_page),
  };
}

export function buildSaveBarcodeLabelSettingsPayload(
  setting: BarcodeLabelSetting,
): SaveBarcodeLabelSettingsArgs {
  const productNameField = VALID_NAME_FIELDS.has(setting.product_name_field)
    ? setting.product_name_field
    : "name";
  const priceSource = VALID_PRICE_SOURCES.has(setting.price_source)
    ? setting.price_source
    : "category";

  const rawCategory = normalizeOptionalString(setting.price_category);
  const priceCategory =
    priceSource === "none"
      ? null
      : rawCategory && VALID_PRICE_CATEGORIES.has(rawCategory)
        ? rawCategory
        : null;

  const rawCustomPrice =
    setting.custom_price === null || setting.custom_price === undefined
      ? null
      : Number(setting.custom_price);
  const customPrice =
    priceSource === "none" || rawCustomPrice === null || !Number.isFinite(rawCustomPrice)
      ? null
      : Math.max(0, rawCustomPrice);

  const rawPrinterType = normalizeOptionalString(setting.printer_type);
  const printerType =
    rawPrinterType && VALID_PRINTER_TYPES.has(rawPrinterType) ? rawPrinterType : null;

  const widthMm = Number(setting.label_width_mm);
  const heightMm = Number(setting.label_height_mm);
  const labelsPerPage = Number(setting.labels_per_page);

  if (!Number.isFinite(widthMm) || widthMm <= 0) {
    throw new Error("عرض الملصق يجب أن يكون أكبر من صفر");
  }
  if (!Number.isFinite(heightMm) || heightMm <= 0) {
    throw new Error("ارتفاع الملصق يجب أن يكون أكبر من صفر");
  }
  if (!Number.isFinite(labelsPerPage) || labelsPerPage < 1 || labelsPerPage > 100) {
    throw new Error("عدد الملصقات في الصفحة يجب أن يكون بين 1 و 100");
  }

  return {
    _shop_name: setting.shop_name ?? "",
    _phone: (setting.phone ?? "").trim(),
    _product_name_field: productNameField,
    _price_source: priceSource,
    _price_category: priceCategory,
    _custom_price: customPrice,
    _title: setting.title ?? "",
    _show_logo: Boolean(setting.show_logo),
    _show_barcode_image: Boolean(setting.show_barcode_image),
    _show_qr_code: Boolean(setting.show_qr_code),
    _label_width_mm: widthMm,
    _label_height_mm: heightMm,
    _labels_per_page: Math.round(labelsPerPage),
    _printer_type: printerType,
  };
}

export function resolveBarcodeLabelPrice(
  setting: Pick<BarcodeLabelSetting, "price_source" | "price_category" | "custom_price"> | null,
  productPrices?: Partial<Record<string, number | string | null | undefined>> & {
    fallbackPrice?: number | string | null | undefined;
  },
): number | string | null | undefined {
  if (!setting) return productPrices?.fallbackPrice;
  if (setting.price_source === "none") return null;
  if (setting.price_source === "manual") {
    return setting.custom_price ?? null;
  }
  const categoryKey = setting.price_category || "price";
  return productPrices?.[categoryKey] ?? productPrices?.fallbackPrice ?? null;
}
